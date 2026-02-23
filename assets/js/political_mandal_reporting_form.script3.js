    // ===============================
// COMMON CONFIG & UTILS
// ===============================
const API_ID = "vxid0yoovj";
const AWS_REGION = "ap-south-1";
const BASE_URL = `https://${API_ID}.execute-api.${AWS_REGION}.amazonaws.com/prod`;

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




function showStatus(msg, isError) {
  const el = $("status");
  if (!el) return;
  el.classList.remove("hidden","text-green-400","text-red-400");
  el.classList.add(isError ? "text-red-400" : "text-green-400");
  el.textContent = msg || "";
  if (!msg) el.classList.add("hidden");
}

async function apiCall(action, payload) {
  // IMPORTANT: use same endpoint as admin to avoid CORS/preflight issues
  const url = `${BASE_URL}/political/forms`;
  const res = await fetch(url, {
    method: "POST",
    cache: "no-store",
    body: JSON.stringify({ action, payload: payload || {} })
  });
  const text = await res.text();
  let data = {};
  try { data = JSON.parse(text); } catch (e) { data = { message: text || "Invalid JSON" }; }
  if (!res.ok) throw new Error(data.message || data.error || `HTTP ${res.status}`);
  return data;
}

function safeStr(v) { return (v === null || v === undefined) ? "" : String(v); }



function isPresignedUrl(u) {
  // AWS S3 presigned URLs include X-Amz-* query params; adding our own query breaks the signature
  return /[?&]x-amz-/i.test(u) || /[?&]X-Amz-/i.test(u) || /X-Amz-Signature/i.test(u) || /X-Amz-Algorithm/i.test(u) || /X-Amz-Credential/i.test(u);
}

function cacheBust(url, ver) {
  const u = safeStr(url || "").trim();
  if (!u) return "";
  // Never append cache-bust to presigned URLs (it invalidates the signature and causes ORB/403 XML)
  if (isPresignedUrl(u)) return u;
  const v = safeStr(ver || "").trim();
  if (!v) return u;
  const sep = u.includes("?") ? "&" : "?";
  return u + sep + "v=" + encodeURIComponent(v);
}

function setThemeVars(c1, c2) {
  if (c1) document.documentElement.style.setProperty("--c1", c1);
  if (c2) document.documentElement.style.setProperty("--c2", c2);
}

function setBackgroundImage(url, ver) {
  const finalUrl = cacheBust(url, ver);
  if (!finalUrl) {
    document.documentElement.style.setProperty("--bgimg", "none");
    document.body.style.backgroundImage = "none";
    return;
  }
  const testImg = new Image();
  testImg.onload = () => {
    document.documentElement.style.setProperty("--bgimg", `url('${finalUrl}')`);
    document.body.style.backgroundImage = `url('${finalUrl}')`;
    document.body.style.backgroundSize = "cover";
    document.body.style.backgroundPosition = "center";
    document.body.style.backgroundAttachment = "fixed";
  };
  testImg.onerror = () => {
    document.documentElement.style.setProperty("--bgimg", "none");
    document.body.style.backgroundImage = "none";
  };
  testImg.src = finalUrl;
}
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
  try {
    const payload = isPublicMode()
      ? { cid: cidParam, collection_id: cidParam, token, form_type: formType, _ts: Date.now() }
      : { collection_id: cidParam, form_type: formType, _ts: Date.now() };

    const action = isPublicMode() ? "public_get_config" : "admin_get_config";
    const res = await apiCall(action, payload);
    return res || null; // keep full response (settings/config/form)
  } catch (e) {
    if (debug) console.log("config load failed", e);
    return null;
  }
}

function applyBrandingFromConfig(cfgOrResp, formType, fallbackTitle, fallbackSubtitle, fallbackTagline, defaultIconId) {
  const obj = cfgOrResp || {};

  // -------- NEW response shape support (preferred) --------
  const defaultsNode = (obj.settings && obj.settings.defaults) || (obj.config && obj.config.defaults) || null;
  const globalNode = (obj.settings && obj.settings.global) || (obj.config && obj.config.global) || null;

  // Form node
  const ft = formType || obj.form_type || (typeof FORM_TYPE !== "undefined" ? FORM_TYPE : "");
  const formNode =
    (obj.form && typeof obj.form === "object" && (!obj.form_type || obj.form_type === ft)) ? obj.form :
    (obj.settings && obj.settings.forms && obj.settings.forms[ft]) ? obj.settings.forms[ft] :
    (obj.config && obj.config.forms && obj.config.forms[ft]) ? obj.config.forms[ft] :
    null;

  // If we have new nodes, apply using them
  if (defaultsNode || globalNode || formNode) {
    const branding = (formNode && formNode.branding) || (defaultsNode && defaultsNode.branding) || {};
    const theme = (globalNode && globalNode.theme) || {};

    const title = safeStr((formNode && formNode.title) || fallbackTitle || "EventLens Form");
    const subtitle = safeStr((formNode && formNode.subtitle) || fallbackSubtitle || "");
    const tagline = safeStr((formNode && formNode.tagline) || branding.tagline || fallbackTagline || "");
    const footerText = safeStr((globalNode && globalNode.tagline) || branding.footer_text || "Powered by EventLens");

    // Signed URLs from backend (preferred)
    const logoUrl = safeStr((formNode && formNode.logo_url) || (branding.logo && branding.logo.url) || branding.logo_url || "");
    const headerUrl = safeStr((formNode && formNode.header_url) || (branding.header && branding.header.url) || branding.header_image_url || "");
    const bgUrl = safeStr((formNode && formNode.background_url) || (branding.background && branding.background.url) || branding.background_image_url || "");

    // Cache bust (use updated_at if present, else Date.now)
    const ver = safeStr(obj.updated_at_ms || (globalNode && globalNode.updated_at_ms) || Date.now());

    if ($("org-name")) $("org-name").textContent = title;
    if ($("org-subtitle")) $("org-subtitle").textContent = subtitle;
    if ($("org-tagline")) $("org-tagline").textContent = tagline;
    if ($("footer-text")) $("footer-text").textContent = footerText;

    // Theme colors -> our CSS uses --c1/--c2
    const primary = safeStr(branding.color1 || theme.primary || "#f97316");
    const secondary = safeStr(branding.color2 || theme.secondary || "#ef4444");
    setThemeVars(primary, secondary);
    setBackgroundImage(bgUrl, ver);

    // Logo
    const logoEl = $("custom-logo");
    const iconEl = $(defaultIconId);
    const logoFinal = cacheBust(logoUrl, ver);
    if (logoEl && logoFinal) {
      logoEl.src = logoFinal;
      logoEl.classList.remove("hidden");
      if (iconEl) iconEl.classList.add("hidden");
      try { logoEl.onerror = () => { logoEl.classList.add("hidden"); if (iconEl) iconEl.classList.remove("hidden"); }; } catch(e) {}
    } else {
      if (logoEl) logoEl.classList.add("hidden");
      if (iconEl) iconEl.classList.remove("hidden");
    }

    // Header
    const headerWrap = $("header-wrap");
    const headerEl = $("header-image");
    const headerFinal = cacheBust(headerUrl, ver);
    if (headerWrap && headerEl && headerFinal) {
      headerEl.src = headerFinal;
      headerWrap.classList.remove("hidden");
      try { headerEl.onerror = () => { headerWrap.classList.add("hidden"); }; } catch(e) {}
    } else if (headerWrap) {
      headerWrap.classList.add("hidden");
    }

    return;
  }

  // -------- OLD config shape fallback --------
  const globalBrand = (obj && obj.branding && obj.branding.global) ? obj.branding.global : {};
  const perForm = (obj && obj.branding && obj.branding.forms && obj.branding.forms[formType]) ? obj.branding.forms[formType] : {};
  const brand = mergeObj(globalBrand, perForm);

  const title = brand.title || fallbackTitle || "EventLens Form";
  const subtitle = brand.subtitle || fallbackSubtitle || "";
  const tagline = brand.tagline || fallbackTagline || "";
  const logoUrl = brand.logo_url || "";
  const headerImg = brand.header_image_url || "";
  const footerText = brand.footer_text || "";
  const bgImg = brand.background_image_url || "";
  const ver = (obj && (obj.updated_at_ms || obj.updatedAtMs || obj.updated_at_iso)) || Date.now();

  if ($("org-name")) $("org-name").textContent = title;
  if ($("org-subtitle")) $("org-subtitle").textContent = subtitle;
  if ($("org-tagline")) $("org-tagline").textContent = tagline;
  if ($("footer-text")) $("footer-text").textContent = footerText;

  setThemeVars(brand.theme_primary, brand.theme_secondary);
  setBackgroundImage(bgImg, ver);

  const logoEl = $("custom-logo");
  const iconEl = $(defaultIconId);
  const logoFinal = cacheBust(logoUrl, ver);
  if (logoEl && logoFinal) {
    logoEl.src = logoFinal;
    logoEl.classList.remove("hidden");
    if (iconEl) iconEl.classList.add("hidden");
    try { logoEl.onerror = () => { logoEl.classList.add("hidden"); if (iconEl) iconEl.classList.remove("hidden"); }; } catch(e) {}
  } else {
    if (logoEl) logoEl.classList.add("hidden");
    if (iconEl) iconEl.classList.remove("hidden");
  }
  const headerWrap = $("header-wrap");
  const headerEl = $("header-image");
  const headerFinal = cacheBust(headerImg, ver);
  if (headerWrap && headerEl && headerFinal) {
    headerEl.src = headerFinal;
    headerWrap.classList.remove("hidden");
    try { headerEl.onerror = () => { headerWrap.classList.add("hidden"); }; } catch(e) {}
  } else if (headerWrap) {
    headerWrap.classList.add("hidden");
  }
}

function fillProgramNames(cfg, selectId) {
  const sel = $(selectId);
  if (!sel) return;
  const list = (cfg && (cfg.programs || (cfg.data && cfg.data.programs))) || [];
  const programs = Array.isArray(list) ? list : [];
  if (!programs.length) return;

  sel.innerHTML = '<option value="">— कार्यक्रम चुनें —</option>';
  programs.forEach((p) => {
    const v = safeStr(p).trim();
    if (!v) return;
    const opt = document.createElement("option");
    opt.value = v;
    opt.textContent = v;
    sel.appendChild(opt);
  });
}

function getFixedLevel(cfg, formType) {
  const fixed = (cfg && cfg.fixed_levels) ? cfg.fixed_levels : (cfg && cfg.data && cfg.data.fixed_levels) ? cfg.data.fixed_levels : {};
  if (fixed && fixed[formType]) return String(fixed[formType]).toLowerCase();
  return "";
}
    const FORM_TYPE = "mandal_reporting";
    const FIELD_IDS = ["level","program_name","district","vidhansabha","mandal","reporter_name","reporter_mobile","report_date","attendance_count","report_summary"];

    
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

  // default show all
  dWrap.classList.remove("hidden");
  vWrap.classList.remove("hidden");
  mWrap.classList.remove("hidden");

  if (level === "district") {
    vWrap.classList.add("hidden");
    mWrap.classList.add("hidden");
  } else if (level === "vidhansabha") {
    mWrap.classList.add("hidden");
  }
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
    if ($("level-note")) $("level-note").textContent = `Level locked: ${fixed}`;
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
    card.innerHTML = `
      <img src="${url}" class="w-full h-24 object-cover" alt="photo-${idx}">
      <button type="button" class="absolute top-2 right-2 bg-black/60 hover:bg-black/70 text-white rounded-full w-7 h-7 flex items-center justify-center border border-white/10" data-idx="${idx}">
        <i class="fa-solid fa-xmark text-xs"></i>
      </button>
    `;
    card.querySelector("button").addEventListener("click", () => {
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
      applyBrandingFromConfig(remoteCfg, FORM_TYPE, "कार्यक्रम रिपोर्टिंग", "Program Reporting", "", "default-icon");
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

      // Multi-photo events
      $("add-photo-btn").addEventListener("click", () => $("photos").click());
      $("photos").addEventListener("change", (ev) => onPhotosSelected(ev, 10));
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
      const files = selectedFiles.slice();
      const count = files.length;

      // 0 file -> file_kind none
      if (count === 0) {
        const res = isPublicMode()
          ? await apiCall("public_create_entry", { token, form_type: FORM_TYPE, file_kind: "none", payload: data })
          : await apiCall("create_entry", { collection_id: cidParam, form_type: FORM_TYPE, file_kind: "none", payload: data });

        const finalizeAction = isPublicMode() ? "public_finalize_entry" : "finalize_entry";
        await apiCall(finalizeAction, { finalize_token: res.finalize_token, entry_id: res.entry_id });
        return;
      }

      // 1 file -> single upload
      if (count === 1) {
        const file = files[0];
        const sha = await sha256Hex(file);
        const fileName = `${crypto.randomUUID()}.jpg`;

        const res = isPublicMode()
          ? await apiCall("public_create_entry", { token, form_type: FORM_TYPE, sha256: sha, file_name: fileName, mime_type: file.type || "image/jpeg", payload: data })
          : await apiCall("create_entry", { collection_id: cidParam, form_type: FORM_TYPE, sha256: sha, file_name: fileName, mime_type: file.type || "image/jpeg", payload: data });

        if (res.upload_url) await uploadToS3(res.upload_url, file);

        const finalizeAction = isPublicMode() ? "public_finalize_entry" : "finalize_entry";
        await apiCall(finalizeAction, { finalize_token: res.finalize_token, entry_id: res.entry_id });
        return;
      }

      // Multi upload (President form style): upload + finalize each photo as separate entry (backend unchanged)
      const btnEl = $("submitBtn");
      for (let idx = 0; idx < files.length; idx++) {
        const f = files[idx];
        if (btnEl) btnEl.innerHTML = `<i class=\"fa-solid fa-spinner fa-spin\"></i> Uploading ${idx + 1}/${files.length}...`;
        const sha = await sha256Hex(f);
        const fileExt = (f.type && f.type.includes("png")) ? "png" : "jpg";
        const fileName = `${crypto.randomUUID()}.${fileExt}`;

        // Optional: store photo index in payload (non-breaking)
        const payloadWithIdx = Object.assign({}, data, { photo_index: idx + 1, photo_total: files.length });

        const res = isPublicMode()
          ? await apiCall("public_create_entry", { token, form_type: FORM_TYPE, sha256: sha, file_name: fileName, mime_type: f.type || "image/jpeg", payload: payloadWithIdx })
          : await apiCall("create_entry", { collection_id: cidParam, form_type: FORM_TYPE, sha256: sha, file_name: fileName, mime_type: f.type || "image/jpeg", payload: payloadWithIdx });

        if (res && res.upload_url) await uploadToS3(res.upload_url, f);

        const finalizeAction = isPublicMode() ? "public_finalize_entry" : "finalize_entry";
        await apiCall(finalizeAction, { finalize_token: res.finalize_token, entry_id: res.entry_id });
      }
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
        if (!data.reporter_name) throw new Error("कृपया रिपोर्टर नाम भरें");
        if (!data.report_date) throw new Error("कृपया तारीख चुनें");
        if (!data.report_summary) throw new Error("कृपया रिपोर्ट लिखें");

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
    
