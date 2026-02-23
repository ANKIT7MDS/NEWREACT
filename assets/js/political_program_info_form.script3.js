    // ===============================
// COMMON CONFIG & UTILS
// ===============================
const API_ID = "vxid0yoovj";
const AWS_REGION = "ap-south-1";
const BASE_URL = "https://" + API_ID + ".execute-api." + AWS_REGION + ".amazonaws.com/prod";

const $ = (id) => document.getElementById(id);
const qs = (n) => { try { return (new URL(window.location.href)).searchParams.get(n) || ""; } catch (e) { return ""; } };

  // === Embed / Preview flags (2026-02-17) ===
  const __EL_PREVIEW_MODE = (qs("preview") === "1");
  const __EL_EMBED_MODE = (qs("embed") === "1") || (window.self !== window.top);
  const __EL_THEME_MODE = (qs("theme") || "").toLowerCase();
  try {
    if (__EL_EMBED_MODE) document.body.classList.add("el-embed");
    if (__EL_PREVIEW_MODE) document.body.classList.add("el-preview");
    if (__EL_THEME_MODE === "light") document.body.classList.add("el-light");
  } catch(e) {}


const token = (qs("token") || "").trim();
const cidParam = (qs("cid") || qs("collection_id") || qs("id") || "").trim();
const levelParam = (qs("level") || "").trim().toLowerCase(); // district | vidhansabha | mandal
const debug = (qs("debug") || "").trim() === "1";

function isPublicMode() { return !!token; }

function setThemeVars(c1, c2) {
  if (c1) document.documentElement.style.setProperty("--c1", c1);
  if (c2) document.documentElement.style.setProperty("--c2", c2);
}
function setBackgroundImage(url) {
  if (!url) return;
  document.documentElement.style.setProperty("--bgimg", "url('" + url + "')");
}

function showStatus(msg, isError) {
  const el = $("status");
  if (!el) return;
  el.classList.remove("hidden","text-green-400","text-red-400");
  el.classList.add(isError ? "text-red-400" : "text-green-400");
  el.textContent = msg || "";
  if (!msg) el.classList.add("hidden");
}

async function apiCall(action, payload) {
  const path = isPublicMode() ? "/political/public/forms" : "/political/forms";
  const url = BASE_URL + path;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, payload: payload || {} })
  });
  const text = await res.text();
  let data = {};
  try { data = JSON.parse(text); } catch(e) { data = { message: text || "Invalid JSON" }; }
  if (!res.ok) throw new Error(data.message || data.error || ("HTTP " + res.status));
  return data;
}

function safeStr(v) { return (v === null || v === undefined) ? "" : String(v); }

async function sha256Hex(file) {
  const buffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2,'0')).join('');
}

async function uploadToS3(url, file) {
  await fetch(url, { method: "PUT", body: file, headers: { "Content-Type": file.type || "application/octet-stream" } });
}

function mergeObj(a, b) {
  const out = Object.assign({}, a || {});
  Object.keys(b || {}).forEach(k => {
    if (b[k] && typeof b[k] === "object" && !Array.isArray(b[k])) out[k] = mergeObj(out[k], b[k]);
    else out[k] = b[k];
  });
  return out;
}

// ===============================
// BRANDING + PROGRAMS + FIXED LEVEL
// ===============================
async function loadRemoteConfig(formType) {
  // Returns { branding, programs, fixed_level } or null
  try {
    const payload = isPublicMode()
      ? { token, form_type: formType }
      : { collection_id: cidParam, form_type: formType };

    const action = isPublicMode() ? "public_get_config" : "admin_get_config";
    const res = await apiCall(action, payload);
    return res && (res.config || res.data || res);
  } catch (e) {
    if (debug) console.log("config load failed", e);
    return null;
  }
}

function applyBrandingFromConfig(cfg, formType, fallbackTitle, fallbackSubtitle, fallbackTagline, defaultIconId) {
  // Robust: supports legacy cfg.branding.* as well as new cfg.settings/defaults/forms shape
  const root = (cfg && (cfg.settings || cfg.config || cfg)) || {};
  const defaultsNode = (root.defaults || (root.settings && root.settings.defaults) || {}) || {};
  const formsNode = (root.forms || (root.settings && root.settings.forms) || {}) || {};

  const ftKey = formType || "";
  const ftAliasA = ftKey.replace(/_form$/, "");
  const ftAliasB = (typeof FORM_TYPE_ALIAS !== "undefined" && FORM_TYPE_ALIAS) ? FORM_TYPE_ALIAS : "";
  const perForm = (formsNode[ftKey] || formsNode[ftAliasB] || formsNode[ftAliasA] || {}) || {};

  // Legacy branding locations
  const legacyGlobal = (root.branding && root.branding.global) ? root.branding.global : {};
  const legacyPerForm = (root.branding && root.branding.forms && root.branding.forms[ftKey]) ? root.branding.forms[ftKey] : {};

  // Merge priority: defaults -> perForm -> legacyGlobal -> legacyPerForm (per-form wins)
  const brand = mergeObj(mergeObj(mergeObj(defaultsNode, perForm), legacyGlobal), legacyPerForm);

  const title = brand.title || fallbackTitle || "EventLens Form";
  const subtitle = brand.subtitle || fallbackSubtitle || "";
  const tagline = brand.tagline || fallbackTagline || "";

  const footerText = brand.footer_text || "";

  // URLs: try common keys (lambda uses *_url; older uses *_image_url)
  const logoUrl = brand.logo_url || (brand.logo && brand.logo.url) || "";
  const headerUrl = brand.header_url || brand.header_image_url || (brand.header && brand.header.url) || "";
  const bgUrl = brand.background_url || brand.background_image_url || (brand.background && brand.background.url) || "";

  if ($("org-name")) $("org-name").textContent = title;
  if ($("org-subtitle")) $("org-subtitle").textContent = subtitle;
  if ($("org-tagline")) $("org-tagline").textContent = tagline;
  if ($("footer-text")) $("footer-text").textContent = footerText;

  // Theme
  setThemeVars(brand.theme_primary, brand.theme_secondary);
  setBackgroundImage(bgUrl);

  // Logo (preload to avoid ORB showing broken images)
  if (logoUrl && $("custom-logo")) {
    const img = new Image();
    img.onload = function() {
      $("custom-logo").src = logoUrl;
      $("custom-logo").classList.remove("hidden");
      if (defaultIconId && $(defaultIconId)) $(defaultIconId).classList.add("hidden");
    };
    img.onerror = function() {
      // keep default icon
    };
    img.src = logoUrl;
  }

  // Header image: support both <img> and div background
  if (headerUrl && $("header-image")) {
    const h = $("header-image");
    const img = new Image();
    img.onload = function() {
      if (h.tagName && h.tagName.toLowerCase() === "img") {
        h.src = headerUrl;
      } else {
        h.style.backgroundImage = "url('" + headerUrl + "')";
      }
      h.classList.remove("hidden");
    };
    img.onerror = function() {};
    img.src = headerUrl;
  }
}

function fillProgramNames(cfg, selectId) {
  const sel = $(selectId);
  if (!sel) return;

  // Collect programs from multiple possible shapes (new + legacy)
  const formsNode = (cfg && (cfg.forms || (cfg.settings && cfg.settings.forms) || (cfg.config && cfg.config.forms))) || {};
  const defaultsNode = (cfg && (cfg.defaults || (cfg.settings && cfg.settings.defaults) || (cfg.config && cfg.config.defaults))) || {};
  const ftNode = (formsNode && (formsNode[FORM_TYPE] || formsNode[FORM_TYPE_ALIAS] || formsNode[FORM_TYPE.replace(/_form$/,'')] )) || {};

  const arrs = [];
  if (Array.isArray(ftNode.program_options)) arrs.push(ftNode.program_options);
  if (Array.isArray(ftNode.programs)) arrs.push(ftNode.programs);
  if (Array.isArray(defaultsNode.programs)) arrs.push(defaultsNode.programs);
  if (Array.isArray(cfg.programs)) arrs.push(cfg.programs);

  const programs = Array.from(new Set(arrs.flat().map(s => safeStr(s).trim()).filter(Boolean)));

  sel.innerHTML = '<option value="">— कार्यक्रम चुनें —</option>';

  if (!programs.length) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = "Admin में Program add करें (या typing allowed)";
    sel.appendChild(opt);
    // allow manual typing fallback if present
    const manual = $("program_name_manual");
    if (manual) manual.classList.remove("hidden");
    return;
  }

  programs.forEach((v) => {
    const opt = document.createElement("option");
    opt.value = v;
    opt.textContent = v;
    sel.appendChild(opt);
  });

  const manual = $("program_name_manual");
  if (manual) manual.classList.add("hidden");
}

function getFixedLevel(cfg, formType) {
  const fixed = (cfg && cfg.fixed_levels) ? cfg.fixed_levels : (cfg && cfg.data && cfg.data.fixed_levels) ? cfg.data.fixed_levels : {};
  if (fixed && fixed[formType]) return String(fixed[formType]).toLowerCase();
  return "";
}
    const FORM_TYPE = "program_info";
    const FIELD_IDS = ["level","program_name","district","vidhansabha","mandal","program_date","program_time","venue","details"];

    
    // ===============================
// LOCATION HELPERS (district -> vidhansabha -> mandal)
// ===============================
function initDistrictCascade() {
  const dEl = $("district");
  const vEl = $("vidhansabha");
  const mEl = $("mandal");
  if (!dEl || !vEl || !mEl) return;

  // Populate Districts
  dEl.innerHTML = '<option value="">— जिला चुनें —</option>';
  Object.keys(DISTRICT_DATA).sort((a,b)=>a.localeCompare(b,"hi")).forEach((d) => {
    const opt = document.createElement("option");
    opt.value = d;
    opt.textContent = d;
    dEl.appendChild(opt);
  });

  dEl.addEventListener("change", () => {
    const dVal = dEl.value;
    vEl.innerHTML = '<option value="">— विधानसभा चुनें —</option>';
    mEl.innerHTML = '<option value="">— पहले विधानसभा चुनें —</option>';
    vEl.disabled = !dVal;
    mEl.disabled = true;

    if (dVal && DISTRICT_DATA[dVal]) {
      Object.keys(DISTRICT_DATA[dVal]).sort((a,b)=>a.localeCompare(b,"hi")).forEach((v) => {
        const opt = document.createElement("option");
        opt.value = v;
        opt.textContent = v;
        vEl.appendChild(opt);
      });
    }
  });

  vEl.addEventListener("change", () => {
    const dVal = dEl.value;
    const vVal = vEl.value;
    mEl.innerHTML = '<option value="">— मंडल चुनें —</option>';
    mEl.disabled = !vVal;

    if (dVal && vVal && DISTRICT_DATA[dVal] && DISTRICT_DATA[dVal][vVal]) {
      DISTRICT_DATA[dVal][vVal].slice().sort((a,b)=>a.localeCompare(b,"hi")).forEach((m) => {
        const opt = document.createElement("option");
        opt.value = m;
        opt.textContent = m;
        mEl.appendChild(opt);
      });
    }
  });
}

function applyLocationAutofill(info) {
  // info: {district, vidhansabha, mandal}
  if (!info) return;
  const d = safeStr(info.district).trim();
  const v = safeStr(info.vidhansabha).trim();
  const m = safeStr(info.mandal).trim();

  if (d && $("district")) {
    $("district").value = d;
    $("district").dispatchEvent(new Event("change"));
    setTimeout(() => {
      if (v && $("vidhansabha")) {
        $("vidhansabha").value = v;
        $("vidhansabha").dispatchEvent(new Event("change"));
        setTimeout(() => {
          if (m && $("mandal")) $("mandal").value = m;
        }, 120);
      }
    }, 120);
  }
}
    // ===============================
// LEVEL (optional fixed)
// ===============================
const LEVELS = ["district","vidhansabha","mandal"];

function setLocationVisibility(level) {
  const dWrap = $("wrap-district");
  const vWrap = $("wrap-vidhansabha");
  const mWrap = $("wrap-mandal");
  if (!dWrap || !vWrap || !mWrap) return;
  // Always show all three dropdowns; we only disable based on selection.
  dWrap.classList.remove("hidden");
  vWrap.classList.remove("hidden");
  mWrap.classList.remove("hidden");
}

function initLevelControl(cfg, formType) {
  const levelEl = $("level");
  if (!levelEl) return;

  // decide fixed: url param > config fixed > none
  const fixedFromCfg = getFixedLevel(cfg, formType);
  const fixed = (LEVELS.includes(levelParam) ? levelParam : "") || (LEVELS.includes(fixedFromCfg) ? fixedFromCfg : "");

  if (fixed) {
    levelEl.value = fixed;
    levelEl.disabled = true;
    if ($("level-note")) $("level-note").textContent = "Level locked: " + fixed;
  } else {
    levelEl.disabled = false;
    if ($("level-note")) $("level-note").textContent = "Level: आप बदल सकते हैं";
  }

  setLocationVisibility(levelEl.value);

  levelEl.addEventListener("change", () => {
    setLocationVisibility(levelEl.value);
  });
}
    // ===============================
// MULTI-PHOTO (optional)
// ===============================
let selectedFiles = [];

function refreshPhotoUI() {
  const grid = $("photo-grid");
  const hint = $("photo-hint");
  if (!grid) return;

  grid.innerHTML = "";
  if (!selectedFiles.length) {
    if (hint) hint.classList.remove("hidden");
    return;
  }
  if (hint) hint.classList.add("hidden");

  selectedFiles.forEach((f, idx) => {
    const url = URL.createObjectURL(f);
    const card = document.createElement("div");
    card.className = "relative overflow-hidden rounded-xl border border-white/10 bg-white/5";
    const img = document.createElement("img");
    img.src = url; img.className = "w-full h-24 object-cover"; img.alt = "photo-" + idx;
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "absolute top-2 right-2 bg-black/60 hover:bg-black/70 text-white rounded-full w-7 h-7 flex items-center justify-center border border-white/10";
    btn.innerHTML = '<i class="fa-solid fa-xmark text-xs"></i>';
    card.appendChild(img); card.appendChild(btn);
    btn.addEventListener("click", () => {
      selectedFiles.splice(idx, 1);
      refreshPhotoUI();
    });
    grid.appendChild(card);
  });
}

function onPhotosSelected(ev, maxFiles=10) {
  const files = Array.from((ev.target.files || []));
  if (!files.length) return;

  const next = selectedFiles.concat(files);
  selectedFiles = next.slice(0, maxFiles);
  $("photos").value = "";
  refreshPhotoUI();
}

    let remoteCfg = null;

    async function initAll() {
      initDistrictCascade();

      remoteCfg = await loadRemoteConfig(FORM_TYPE);
      applyBrandingFromConfig(remoteCfg, FORM_TYPE, "प्रोग्राम इन्फो", "Program Information", "", "default-icon");
      // === Admin Console iframe live preview fallback snapshot (2026-02-17)
      try {
        window.__EL_PREVIEW_FALLBACKS = {
          title: (document.getElementById("org-name")?.textContent || "").trim(),
          subtitle: (document.getElementById("org-subtitle")?.textContent || "").trim(),
          tagline: (document.getElementById("org-tagline")?.textContent || "").trim(),
          iconId: "default-icon"
        };
      } catch(e) {}



      if ($("org-tagline") && $("org-tagline").textContent.trim()) $("org-tagline").classList.remove("hidden");
      if ($("footer-text") && $("footer-text").textContent.trim() === "") $("footer-text").textContent = "Powered by EventLens";

      fillProgramNames(remoteCfg, "program_name");
      initLevelControl(remoteCfg, FORM_TYPE);

      // Photo upload removed - no file event listeners needed
      refreshPhotoUI();
    }

    document.addEventListener("DOMContentLoaded", initAll);

    function validateLocation(level, data) {
      if (level === "district") {
        if (!data.district) throw new Error("कृपया जिला चुनें");
      } else if (level === "vidhansabha") {
        if (!data.district) throw new Error("कृपया जिला चुनें");
        if (!data.vidhansabha) throw new Error("कृपया विधानसभा चुनें");
      } else {
        if (!data.district) throw new Error("कृपया जिला चुनें");
        if (!data.vidhansabha) throw new Error("कृपया विधानसभा चुनें");
        if (!data.mandal) throw new Error("कृपया मंडल चुनें");
      }
    }

    async function submitWithFiles(data) {
      // Photo upload removed - always submit without files
      const res = isPublicMode()
        ? await apiCall("public_create_entry", { token, form_type: FORM_TYPE, no_photo: true, payload: data })
        : await apiCall("create_entry", { collection_id: cidParam, form_type: FORM_TYPE, no_photo: true, payload: data });

      const finalizeAction = isPublicMode() ? "public_finalize_entry" : "finalize_entry";
      await apiCall(finalizeAction, { finalize_token: res.finalize_token, entry_id: res.entry_id });
      return;
    }

    $("f").addEventListener("submit", async (e) => {
      e.preventDefault();
        if (typeof __EL_PREVIEW_MODE !== "undefined" && __EL_PREVIEW_MODE) {
          try { showStatus("🔎 Preview Mode: submit disabled", false); } catch(e) {}
          return;
        }

      const btn = $("submitBtn");
      const old = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Processing...';
      showStatus("", false);

      try {
        const data = {};
        FIELD_IDS.forEach((id) => {
          const el = $(id);
          if (el) data[id] = (el.value || "").trim();
        });

        if (!data.program_name) throw new Error("कृपया कार्यक्रम चुनें");
        if (!data.program_date) throw new Error("कृपया तारीख चुनें");
        if (!data.venue) throw new Error("कृपया स्थान भरें");
        if (!data.details) throw new Error("कृपया विवरण लिखें");

        const level = (data.level || "mandal").toLowerCase();
        validateLocation(level, data);

        if (!isPublicMode() && !cidParam) throw new Error("Missing Collection ID (cid)");

        await submitWithFiles(data);

        $("main-container").classList.add("hidden");
        $("success-screen").classList.remove("hidden");
      } catch (err) {
        showStatus("❌ " + (err.message || "Error"), true);
        btn.disabled = false;
        btn.innerHTML = old;
      }
    });
    
