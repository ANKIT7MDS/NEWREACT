(() => {
  // --- Constants & Utils ---
  const API_ID = "vxid0yoovj"; // Replace if needed
  const REGION = "ap-south-1";
  const BASE_URL = `https://${API_ID}.execute-api.${REGION}.amazonaws.com/prod`;
  const FORMS_URL = `${BASE_URL}/political/forms`;

  const FORM_META = {
    __defaults__: { file: "political_visitor_form.html" },
    visitor_form: { file: "political_visitor_form.html" },
    party_attendance: { file: "political_party_attendance_form.html" },
    president_tour_form: { file: "political_president_tour_form.html" },
    mandal_reporting: { file: "political_mandal_reporting_form.html" },
    coordinator_form: { file: "political_coordinator_entry_form.html" },
    program_info: { file: "political_program_info_form.html" },
  };

  const $ = (id) => document.getElementById(id);
  const qs = (n) => { try { return (new URL(window.location.href)).searchParams.get(n) || ""; } catch(e){ return ""; } };

  function getIdToken(){ return localStorage.getItem("id_token") || localStorage.getItem("idToken") || ""; }
  function extFromMime(m){ if(!m) return "jpg"; if(m.includes("png")) return "png"; if(m.includes("webp")) return "webp"; return "jpg"; }
  async function sha256Hex(file){
    const buffer = await file.arrayBuffer();
    const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
    return Array.from(new Uint8Array(hashBuffer)).map(b=>b.toString(16).padStart(2,"0")).join("");
  }
  function fileToDataUrl(file){
    return new Promise((resolve,reject)=>{
      const r = new FileReader();
      r.onload = ()=>resolve(String(r.result||""));
      r.onerror = reject;
      r.readAsDataURL(file);
    });
  }

  // --- UI Helpers ---
  function showToast(msg, type = 'info') {
    const container = $('toastContainer');
    const el = document.createElement('div');
    
    let icon = 'fa-info-circle';
    let colors = 'bg-slate-800 border-slate-700 text-white';
    
    if(type === 'success') { icon = 'fa-circle-check'; colors = 'bg-emerald-900/90 border-emerald-500/30 text-emerald-100'; }
    if(type === 'error') { icon = 'fa-circle-exclamation'; colors = 'bg-red-900/90 border-red-500/30 text-red-100'; }
    if(type === 'loading') { icon = 'fa-circle-notch fa-spin'; colors = 'bg-blue-900/90 border-blue-500/30 text-blue-100'; }

    el.className = `toast flex items-center gap-3 px-4 py-3 rounded-xl border shadow-xl min-w-[300px] ${colors}`;
    el.innerHTML = `<i class="fa-solid ${icon}"></i> <span class="text-sm font-medium">${msg}</span>`;
    
    container.appendChild(el);

    if(type !== 'loading') {
      setTimeout(() => {
        el.style.opacity = '0';
        el.style.transform = 'translateY(10px)';
        setTimeout(() => el.remove(), 300);
      }, 3000);
    }
    return el;
  }

  function openAuthModal() {
      const modal = $('authModal');
      if(modal) {
          modal.classList.remove('hidden');
          modal.classList.add('flex');
          $('authTokenInput').focus();
      }
  }

  // --- State & Config ---
  const DEFAULT_CONFIG = {
    defaults: {
      branding: { title: "Political Forms", subtitle: "Visitor Entry System", tagline: "", color1: "#f97316", color2: "#ef4444", logo: { kind: "none" }, header: { kind: "none" }, background: { kind: "none" } },
      programs: ["मंडल बैठक","कार्यकर्ता सम्मेलन","जनसंपर्क","बूथ मीटिंग"],
      fixed_levels: {}
    },
    forms: { visitor_form: {}, party_attendance: {}, president_tour_form: {}, mandal_reporting: {}, coordinator_form: {}, program_info: {} }
  };

  let state = {
    cid: (qs("cid") || qs("collection_id") || "").trim(),
    target: "visitor_form",
    config: JSON.parse(JSON.stringify(DEFAULT_CONFIG)),
    pendingAssets: {},
    cacheBust: Date.now(),
    lastPreviewDoc: "",
    allItems: [],
    viewItems: [],
    nextToken: null,
    prevStack: [],
    sort: { key: "created_at", dir: "desc" },
    charts: { byForm: null, byDay: null, byDistrict: null }
  };

  // --- Core Logic ---
  function ensureFormObj(ft){ if (!state.config.forms[ft]) state.config.forms[ft] = {}; }
  function deepMerge(base, override){
    if (!override || typeof override !== "object") return base;
    const out = Array.isArray(base) ? [...base] : { ...base };
    Object.keys(override).forEach(k=>{
      const bv = out[k], ov = override[k];
      if (Array.isArray(ov)) out[k] = ov;
      else if (ov && typeof ov === "object" && bv && typeof bv === "object" && !Array.isArray(bv)) out[k] = deepMerge(bv, ov);
      else out[k] = ov;
    });
    return out;
  }

  function getEffectiveBranding(ft) {
    const d = state.config.defaults.branding;
    const o = (ft !== "__defaults__") ? (state.config.forms[ft]?.branding || {}) : {};
    return { ...d, ...o };
  }

  
function srcdocSafeUrl(url) {
  if (!url) return "";
  if (String(url).startsWith("blob:")) return "";
  return url;
}

function withCacheBust(url) {
  if (!url) return "";
  const u = String(url);
  const lower = u.toLowerCase();
  // Don't alter blob/data URLs (breaks), and don't alter S3 pre-signed URLs (breaks signature).
  if (lower.startsWith("blob:") || lower.startsWith("data:")) return u;
  if (/X-Amz-(Signature|Credential|Algorithm)=/i.test(u)) return u;
  const sep = u.includes("?") ? "&" : "?";
  return u + sep + "cb=" + String(state.cacheBust || Date.now());
}

function escHtml(v) {
  const s = (v === null || v === undefined) ? "" : String(v);
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Collect current branding fields from UI into state.config (defaults or specific form)
function collectBrandFromUI() {
  if (!state.config) return;
  const target = state.target || "__defaults__";

  const title = ($("b_title") && $("b_title").value !== undefined) ? $("b_title").value.trim() : "";
  const subtitle = ($("b_subtitle") && $("b_subtitle").value !== undefined) ? $("b_subtitle").value.trim() : "";
  const tagline = ($("b_tagline") && $("b_tagline").value !== undefined) ? $("b_tagline").value.trim() : "";
  const color1 = ($("b_c1") && $("b_c1").value) ? $("b_c1").value.trim() : "#f97316";
  const color2 = ($("b_c2") && $("b_c2").value) ? $("b_c2").value.trim() : "#ef4444";

  if (!state.config.defaults) state.config.defaults = {};
  if (!state.config.defaults.branding) state.config.defaults.branding = {};
  if (!state.config.forms) state.config.forms = {};
  if (!state.config.global) state.config.global = { tagline: "Powered by EventLens" };

  if (target === "__defaults__") {
    // Defaults live in defaults.branding (getEffectiveForm reads from branding.*)
    const b = state.config.defaults.branding;
    b.title = title;
    b.subtitle = subtitle;
    b.tagline = tagline;
    b.color1 = color1;
    b.color2 = color2;
  } else {
    // Per-form text is stored at the form root, but colors live in form.branding
    if (!state.config.forms[target]) state.config.forms[target] = {};
    const f = state.config.forms[target];
    f.title = title;
    f.subtitle = subtitle;
    f.tagline = tagline;
    if (!f.branding) f.branding = {};
    f.branding.color1 = color1;
    f.branding.color2 = color2;
  }

  return { color1, color2 };
}


function getEffectiveForm(ft) {
  const cfg = state.config || {};
  const forms = cfg.forms || {};
  const defaults = cfg.defaults || {};
  const global = cfg.global || {};
  const form = (ft && ft !== "__defaults__") ? (forms[ft] || {}) : {};
  const brandingDefaults = (defaults.branding || {});
  const brandingForm = (form.branding || {});
  const branding = deepMerge(brandingDefaults, brandingForm);

  const title = form.title || cfg.form?.title || branding.title || "Form";
  const subtitle = form.subtitle || cfg.form?.subtitle || branding.subtitle || "";
  const tagline = (form.tagline ?? cfg.form?.tagline ?? branding.tagline ?? global.tagline ?? "");

  const pend = (state.pendingAssets?.[ft] || {});
  const logoUrl = pend.logo?.previewUrl || form.logo_url || branding.logo?.url || (typeof branding.logo?.value === "string" && branding.logo.value.startsWith("http") ? branding.logo.value : "");
  const headerUrl = pend.header?.previewUrl || form.header_url || branding.header?.url || (typeof branding.header?.value === "string" && branding.header.value.startsWith("http") ? branding.header.value : "");
  const bgUrl = pend.background?.previewUrl || form.background_url || branding.background?.url || (typeof branding.background?.value === "string" && branding.background.value.startsWith("http") ? branding.background.value : "");

  const color1 = branding.color1 || "#f97316";
  const color2 = branding.color2 || "#ef4444";

  return { ft, form, branding, title, subtitle, tagline, logoUrl, headerUrl, bgUrl, color1, color2 };
}


function renderBrandInputsFromConfig() {
  if(!state.config) return;
  const ft = state.target || "visitor_form";
  const eff = getEffectiveForm(ft);

  // Title/Sub/Tagline inputs (users expect these to change form heading)
  if($("b_title")) $("b_title").value = eff.title || "";
  if($("b_subtitle")) $("b_subtitle").value = eff.subtitle || "";
  if($("b_tagline")) $("b_tagline").value = eff.tagline || "";

  // Colors
  if($("b_c1")) $("b_c1").value = eff.color1 || "#f97316";
  if($("b_c2")) $("b_c2").value = eff.color2 || "#ef4444";

  // Current images previews
  if($("prev_logo")) $("prev_logo").src = eff.logoUrl ? withCacheBust(eff.logoUrl) : "";
  if($("prev_header")) $("prev_header").src = eff.headerUrl ? withCacheBust(eff.headerUrl) : "";
  if($("prev_bg")) $("prev_bg").src = eff.bgUrl ? withCacheBust(eff.bgUrl) : "";
}

function renderBrandPreview() {
  if(!state.config) return;

  const liveOn = $("livePreviewToggle") ? $("livePreviewToggle").checked : true;
  const overlay = $("customPreviewOverlay");
  if (overlay) overlay.style.opacity = liveOn ? "1" : "0";

  const eff = getEffectiveForm(state.target || "visitor_form");

  // Text
  const titleEl = $("previewTitle");
  const subtitleEl = $("previewSubtitle");
  const taglineEl = $("previewTagline");
  if(titleEl) titleEl.textContent = eff.title || "";
  if(subtitleEl) subtitleEl.textContent = eff.subtitle || "";
  if(taglineEl) taglineEl.textContent = eff.tagline || "";

  // Gradient + swatches
  const headerBar = $("previewHeaderBar");
  if(headerBar) headerBar.style.backgroundImage = `linear-gradient(90deg, ${eff.color1}, ${eff.color2})`;
  const sw1 = $("sw1"); const sw2 = $("sw2");
  if(sw1) sw1.style.backgroundColor = eff.color1;
  if(sw2) sw2.style.backgroundColor = eff.color2;

  // Background image (previewBg is a DIV, not an IMG)
  const bgEl = $("previewBg");
  const bg = eff.bgUrl ? withCacheBust(eff.bgUrl) : "";
  if(bgEl) bgEl.style.backgroundImage = bg ? `url("${bg}")` : "";

  // Header image
  const headerWrap = $("previewHeaderImgWrap");
  const headerImg = $("previewHeaderImg");
  const header = eff.headerUrl ? withCacheBust(eff.headerUrl) : "";
  if(headerWrap) headerWrap.classList.remove("hidden");
  if(headerImg) {
    if(header) headerImg.src = header;
    else {
      const c1 = (eff.color1 || "#0f172a").replace("#","%23");
      const c2 = (eff.color2 || "#111827").replace("#","%23");
      headerImg.src = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='600' height='240'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0' stop-color='${c1}'/%3E%3Cstop offset='1' stop-color='${c2}'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='100%25' height='100%25' fill='url(%23g)'/%3E%3C/svg%3E`;
    }
  }

  // Logo
  const logoImg = $("previewLogo");
  const logoIcon = $("previewLogoIcon");
  const logo = eff.logoUrl ? withCacheBust(eff.logoUrl) : "";
  if(logoImg) {
    if(logo) {
      logoImg.src = logo;
      logoImg.classList.remove("hidden");
      if(logoIcon) logoIcon.classList.add("hidden");
    } else {
      logoImg.classList.add("hidden");
      if(logoIcon) logoIcon.classList.remove("hidden");
    }
  }

  renderPreviewTabs();
}


function buildPreviewSrcDoc(ft) {
  const eff = getEffectiveForm(ft || "visitor_form");
  const c1 = eff.color1 || "#f97316";
  const c2 = eff.color2 || "#ef4444";
  const bg = eff.bgUrl ? withCacheBust(eff.bgUrl) : "";
  const header = eff.headerUrl ? withCacheBust(eff.headerUrl) : "";
  const logo = eff.logoUrl ? withCacheBust(eff.logoUrl) : "";

  const rawPrograms =
    eff.form?.program_options ||
    eff.form?.programs ||
    state.config?.defaults?.programs ||
    [];

  const programs = Array.isArray(rawPrograms) ? rawPrograms : [];
  const optionsHtml = programs.slice(0, 40).map(p => `<option>${escHtml(p)}</option>`).join("");

  const headerBlock = header
    ? `<img class="header-img" src="${escHtml(header)}" alt="header" />`
    : `<div class="header-grad"></div>`;

  const logoBlock = logo
    ? `<img class="logo" src="${escHtml(logo)}" alt="logo" />`
    : `<div class="logo ph">LOGO</div>`;

  const bgStyle = bg ? `background-image:url('${escHtml(bg)}');` : "";

  return `<!doctype html>
<html lang="hi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Preview</title>
    <link rel="stylesheet" href="assets/css/political-admin-console.style2.css?v=20260222_2"/>

</head>
<body>
  <div class="overlay">
    <div class="wrap">
      <div class="card">
        <div class="header">
          ${headerBlock}
          ${logoBlock}
        </div>
        <div class="content">
          <h1 class="title">${escHtml(eff.title || "")}</h1>
          ${eff.subtitle ? `<div class="sub">${escHtml(eff.subtitle)}</div>` : ``}
          ${eff.tagline ? `<div class="tag">${escHtml(eff.tagline)}</div>` : ``}

          <div class="field">
            <label>नाम / Name</label>
            <input placeholder="अपना नाम लिखें" />
          </div>

          <div class="row">
            <div class="field">
              <label>मोबाइल</label>
              <input placeholder="10 अंकों का" />
            </div>
            <div class="field">
              <label>जिला</label>
              <input placeholder="जिला" />
            </div>
          </div>

          ${optionsHtml ? `
          <div class="field">
            <label>कार्यक्रम / Program</label>
            <select>
              <option value="">Select</option>
              ${optionsHtml}
            </select>
          </div>` : ``}

          <div class="field">
            <label>टिप्पणी</label>
            <input placeholder="Optional" />
          </div>

          <button class="btn">Submit</button>
          <div class="note">Admin Preview • Live Branding</div>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

function renderFormPreviewIframe() {
  const iframe = $("formPreviewIframe");
  if (!iframe) return;
  const doc = buildPreviewSrcDoc(state.target || "visitor_form");
  state.lastPreviewDoc = doc;

  // Use a Blob URL (same-origin) instead of srcdoc so blob: preview images also work reliably.
  try{
    if (state._previewBlobUrl) URL.revokeObjectURL(state._previewBlobUrl);
  }catch(e){}
  try{
    const blob = new Blob([doc], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    state._previewBlobUrl = url;
    iframe.removeAttribute("srcdoc");
    iframe.src = url;
  }catch(e){
    // Fallback
    iframe.srcdoc = doc;
  }
}

function openCurrentPreviewInNewTab() {
  const doc = state.lastPreviewDoc || buildPreviewSrcDoc(state.target || "visitor_form");
  const blob = new Blob([doc], { type: "text/html" });
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function renderPreviewTabs() {
  const wrap = $("previewTabs");
  if(!wrap || !state.config) return;
  const forms = state.config.forms || {};
  const keys = Object.keys(forms);

  wrap.innerHTML = "";
  const makeBtn = (ft, label) => {
    const b = document.createElement("button");
    const active = (ft === state.target);
    b.className = "px-3 py-2 text-xs rounded-lg border " + (active
      ? "bg-white/15 border-white/25 text-white"
      : "bg-white/5 border-white/10 text-slate-300 hover:bg-white/10");
    b.textContent = label;
    b.addEventListener("click", () => {
      state.target = ft;
      const sel = $("targetFormSel");
      if(sel) sel.value = ft;
      renderAll();
      renderFormPreviewIframe();
      renderBrandPreview();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    return b;
  };

  wrap.appendChild(makeBtn("__defaults__", "Defaults"));

  keys.forEach(ft => {
    const label = (forms[ft]?.title || ft).toString().slice(0, 22);
    wrap.appendChild(makeBtn(ft, label));
  });
}

function renderAllFormsGrid() {
  const grid = $("allFormsGrid");
  if(!grid || !state.config) return;

  const forms = state.config.forms || {};
  const keys = Object.keys(forms);

  grid.innerHTML = "";

  const addCard = (ft, eff) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "text-left rounded-2xl overflow-hidden border " + (ft === state.target
      ? "border-white/25 bg-white/10"
      : "border-white/10 bg-white/5 hover:bg-white/10");

    const header = eff.headerUrl ? withCacheBust(eff.headerUrl) : "";
    const logo = eff.logoUrl ? withCacheBust(eff.logoUrl) : "";

    const headerEl = header
      ? `<img src="${escHtml(header)}" class="w-full h-24 object-cover" />`
      : `<div class="w-full h-24" style="background:linear-gradient(135deg,${escHtml(eff.color1)},${escHtml(eff.color2)})"></div>`;

    const logoEl = logo
      ? `<img src="${escHtml(logo)}" class="w-10 h-10 rounded-xl object-cover border border-white/25 bg-slate-900" />`
      : `<div class="w-10 h-10 rounded-xl flex items-center justify-center text-[10px] font-extrabold border border-white/15 bg-slate-900 text-slate-400">LOGO</div>`;

    btn.innerHTML = `
      ${headerEl}
      <div class="p-3">
        <div class="flex items-start gap-3">
          ${logoEl}
          <div class="min-w-0">
            <div class="font-bold text-slate-100 truncate">${escHtml(eff.title || ft)}</div>
            <div class="text-xs text-slate-400 truncate">${escHtml(eff.subtitle || ft)}</div>
          </div>
        </div>
        <div class="mt-3">
          <div class="h-2 rounded-full" style="background:linear-gradient(90deg,${escHtml(eff.color1)},${escHtml(eff.color2)})"></div>
        </div>
      </div>
    `;

    btn.addEventListener("click", () => {
      state.target = ft;
      const sel = $("targetFormSel");
      if(sel) sel.value = ft;
      renderAll();
      renderFormPreviewIframe();
      renderBrandPreview();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    grid.appendChild(btn);
  };

  // Defaults card
  addCard("__defaults__", getEffectiveForm("__defaults__"));

  keys.forEach(ft => addCard(ft, getEffectiveForm(ft)));
}

function setPending(kind, file, uiKey) {
    uiKey = uiKey || kind;

    // Ensure container exists
    if (!state.pendingAssets) state.pendingAssets = {};
    if (!state.pendingAssets[state.target]) state.pendingAssets[state.target] = {};

    const nameEl = $(`name_${uiKey}`);
    const prevImg = $(`prev_${uiKey}`);
    const iconEl = $(`icon_${uiKey}`);

    // Clear
    if (!file) {
      try {
        if (state.pendingAssets[state.target]?.[kind]?.previewUrl) {
          URL.revokeObjectURL(state.pendingAssets[state.target][kind].previewUrl);
        }
      } catch(e){}
      if (state.pendingAssets[state.target]) delete state.pendingAssets[state.target][kind];

      if (nameEl) nameEl.textContent = "No file selected";
      if (prevImg) { prevImg.src = ""; prevImg.classList.add("hidden"); }
      if (iconEl) iconEl.classList.remove("hidden");

      renderBrandPreview();
      renderFormPreviewIframe();
      return;
    }

    // Set
    const previewUrl = URL.createObjectURL(file);
    state.pendingAssets[state.target][kind] = { file, previewUrl };

    if (nameEl) nameEl.textContent = file.name;

    // Immediate preview in thumbnail
    if (prevImg) {
      prevImg.src = previewUrl;
      prevImg.classList.remove('hidden');
    }
    if (iconEl) iconEl.classList.add('hidden');

    renderBrandPreview();
    renderFormPreviewIframe();
  }

// --- API Calls (Restored Robust Logic) (Restored Robust Logic) ---
  async function apiCall(action, payload){
    const token = (getIdToken() || "").trim();
    const headers = { "Content-Type": "application/json" };
    if (token) headers["Authorization"] = `Bearer ${token}`;

    let resp;
    try{
      resp = await fetch(FORMS_URL, {
        method: "POST",
        cache: "no-store",
        headers,
        body: JSON.stringify({ action, payload })
      });
    }catch(e){
      throw new Error("Network error calling API. Check internet / CORS.");
    }

    if (resp.status === 401) {
      openAuthModal();
      throw new Error("Unauthorized: Session Expired. Use the Key icon to update token.");
    }

    const txt = await resp.text();
    let json = {};
    try { json = JSON.parse(txt); } catch(e) { json = { message: txt || "Invalid JSON" }; }

    if (!resp.ok) throw new Error(json.message || json.error || `HTTP ${resp.status}`);
    return json;
  }
  
  // Gallery module के लिए expose करो
  window._adminApiCall = apiCall;
  window._adminState = state;

  
  async function apiCallCandidates(actions, payload){
    let lastErr = null;
    for (const a of actions){
      try { return await apiCall(a, payload); } catch(e){ lastErr = e; }
    }
    throw lastErr || new Error("API call failed");
  }

  function guessMimeFromName(name){
    const n = (name || "").toLowerCase();
    if (n.endsWith(".png")) return "image/png";
    if (n.endsWith(".webp")) return "image/webp";
    if (n.endsWith(".jpg") || n.endsWith(".jpeg")) return "image/jpeg";
    return "";
  }

  async function initAssetUpload(assetKind, ft, file){
    const mime = (file && file.type) ? file.type : (guessMimeFromName(file?.name) || "image/jpeg");
    const fileName = `${crypto.randomUUID()}.${extFromMime(mime)}`;
    const payload = {
      collection_id: state.cid,
      form_type: ft === "__defaults__" ? "visitor_form" : ft,
      asset_kind: assetKind,
      file_name: fileName,
      mime_type: mime
    };

    const res = await apiCallCandidates(["admin_init_asset_upload","admin_get_upload_url","admin_upload_init"], payload);
    const uploadUrl = res.upload_url || res.url;
    if (!uploadUrl) throw new Error("Upload URL missing from backend");

    let putResp;
    try{
      putResp = await fetch(uploadUrl, { method:"PUT", body: file, headers: { "Content-Type": mime } });
    } catch(e){
      throw new Error("S3 upload blocked (CORS). S3 bucket CORS में PUT allow करो.");
    }

    if (!putResp.ok){
      let t = "";
      try{ t = await putResp.text(); }catch(e){}
      throw new Error(`S3 upload failed: HTTP ${putResp.status} ${t ? ("- " + t.slice(0,120)) : ""}`);
    }

    const previewUrl = res.preview_url || res.public_url || res.asset_url || res.url_public || "";
    const key = res.s3_key || res.asset_key || res.key || "";
    if (!key) throw new Error("S3 key missing from backend");
    return { kind: "s3", key, previewUrl };
  }

  async function saveConfig() {
    if(!state.cid) { showToast("CID missing","error"); return; }
    if(!state.config) { showToast("Config not loaded","error"); return; }

    const btn = $("btnSave");
    const toast = showToast("Saving...","info",0);
    if(btn){ btn.disabled = true; btn.textContent = "Saving..."; }

    try {
      const ft = state.target || "visitor_form";

      // Users expect Title/Sub/Tagline to change the actual form heading.
      const meta = {
        title: ($("b_title")?.value || "").trim(),
        subtitle: ($("b_subtitle")?.value || "").trim(),
        tagline: ($("b_tagline")?.value || "").trim(),
      };

      const brand = collectBrandFromUI();

      // Apply local changes into state.config
      state.config.defaults = state.config.defaults || {};
      state.config.defaults.branding = state.config.defaults.branding || {};
      state.config.forms = state.config.forms || {};

      if(ft === "__defaults__") {
        state.config.defaults.branding = deepMerge(state.config.defaults.branding, brand);
        if(meta.title) state.config.defaults.branding.title = meta.title;
        if(meta.subtitle) state.config.defaults.branding.subtitle = meta.subtitle;
        if(meta.tagline) state.config.defaults.branding.tagline = meta.tagline;

        state.config.global = state.config.global || {};
        if(meta.tagline) state.config.global.tagline = meta.tagline;
      } else {
        const f = state.config.forms[ft] || (state.config.forms[ft] = {});
        f.title = meta.title || f.title || "";
        f.subtitle = meta.subtitle || f.subtitle || "";
        f.tagline = meta.tagline || f.tagline || "";

        f.branding = deepMerge(f.branding || {}, brand);

        const pending = (state.pendingAssets?.[ft] || {});
        // Upload any pending asset files now (so backend gets NEW keys)
        for (const kind of ["logo","header","background"]) {
          if (pending[kind]?.file && !pending[kind]?.key) {
            const up = await initAssetUpload(kind, ft, pending[kind].file);
            if (up && up.key) {
              pending[kind].key = up.key;
              if (up.previewUrl) {
                pending[kind].previewUrl = up.previewUrl;
                // show immediately in admin preview
                if (kind === "logo") f.logo_url = up.previewUrl;
                if (kind === "header") f.header_url = up.previewUrl;
                if (kind === "background") f.background_url = up.previewUrl;
              }
            }
          }
        }

        if(pending.logo?.key) f.logo_key = pending.logo.key;
        if(pending.header?.key) f.header_key = pending.header.key;
        if(pending.background?.key) f.background_key = pending.background.key;
      }

      // Save to backend (political module)
      await apiCall("admin_save_config", {
          collection_id: state.cid,
          config_type: "political_forms",
          config: state.config
        });

      toast.remove?.();
      showToast("Saved","success");
      // Reload from backend to confirm persisted + refresh signed URLs
      await loadConfig({ allowFallback: false, silent: true });
      // Clear pending for this form (uploaded already)
      if(state.pendingAssets?.[ft]) delete state.pendingAssets[ft];

      // Update local cache + notify open form tabs to refresh branding
      try{ localStorage.setItem(`EL_CFG_${state.cid}`, JSON.stringify(state.config)); }catch(e){}
      try{ localStorage.setItem(`EL_BRAND_PING_${state.cid}`, String(Date.now())); }catch(e){}

      // Note: we do not auto-reload from backend here (prevents preview reverting to older cached config).
      // If you need fresh signed URLs later, use "Refresh Signed URLs".

    } catch(e) {
      console.error("Save failed:", e);
      toast.remove?.();
      showToast("Save failed: " + (e?.message || e),"error");
    } finally {
      if(btn){ btn.disabled = false; btn.textContent = "Save Config"; }
      state.cacheBust = Date.now();
      renderBrandInputsFromConfig();
      renderAll();
      renderFormPreviewIframe();
    }
  }

  async function loadConfig(opts = {}) {
     const allowFallback = (opts.allowFallback !== false);
     const silent = !!opts.silent;

     if(!state.cid) { $('cidPill').classList.add('hidden'); return; }
     $('cidPill').classList.remove('hidden');
     $('cidVal').textContent = state.cid;

     const t = silent ? null : showToast("Loading configuration...", "loading");
     let cfg = null;

     try {
        // Ask backend for latest config; use current target as form_type so shortcut `form` matches.
        const res = await apiCallCandidates(["admin_get_config","admin_get_settings","get_admin_config"], { 
            collection_id: state.cid,
            form_type: (state.target && state.target !== "__defaults__") ? state.target : "visitor_form"
        });
        cfg = res.config || res.data || res.item || null;
     } catch(e) {
        console.error('admin_get_config failed', e);
     }

     // Fallback to local cache ONLY when allowed (otherwise keep current state.config to avoid reverting after save)
     if (!cfg && allowFallback){
        const local = localStorage.getItem(`EL_CFG_${state.cid}`);
        if(local) {
          try{ cfg = JSON.parse(local); } catch(e){}
        }
     }

     if (cfg){
        state.config = deepMerge(JSON.parse(JSON.stringify(DEFAULT_CONFIG)), cfg);
        try{ localStorage.setItem(`EL_CFG_${state.cid}`, JSON.stringify(cfg)); }catch(e){}
     }

     if(t) t.remove?.();
     renderAll();
     renderBrandInputsFromConfig();
     renderFormPreviewIframe();
  }

  // --- Rendering & Logic ---

  function renderAll() {
     renderBrandPreview();
     renderPrograms();
     renderLevels();
  }

  function renderPrograms() {
     const ft = state.target === "__defaults__" ? "__defaults__" : state.target;
     const scope = $('progScopeSel').value;
     let list = [];
     
     if(scope === 'defaults') list = state.config.defaults.programs || [];
     else {
        // Per-form: prefer program_options if present, else programs, else fallback to defaults
        const node = state.config.forms[ft] || {};
        const specific =
          (Array.isArray(node.program_options) && node.program_options.length ? node.program_options :
           (Array.isArray(node.programs) && node.programs.length ? node.programs : null));
        list = specific || state.config.defaults.programs || [];
     }

     const container = $('progList');
     container.innerHTML = '';
     list.forEach((p, idx) => {
        const el = document.createElement('div');
        el.className = "flex items-center justify-between bg-slate-900/50 border border-slate-800 rounded-lg px-3 py-2";
        el.innerHTML = `<span class="text-sm font-medium text-slate-300 truncate">${p}</span> 
                        <button class="text-slate-500 hover:text-red-400 p-1" onclick="deleteProg(${idx})"><i class="fa-solid fa-trash"></i></button>`;
        container.appendChild(el);
     });
     
     window.deleteProg = (idx) => {
         const newList = [...list];
         newList.splice(idx, 1);
         if(scope === 'defaults') state.config.defaults.programs = newList;
         else {
             ensureFormObj(ft);
             state.config.forms[ft].programs = newList;
             state.config.forms[ft].program_options = newList;
         }
         renderPrograms();
     };
  }
  
  function renderLevels() {
      const ft = state.target === "__defaults__" ? "__defaults__" : state.target;
      const src = (ft === "__defaults__") ? state.config.defaults.fixed_levels : (state.config.forms[ft]?.fixed_levels || state.config.defaults.fixed_levels);
      
      $('lvl_mandal_reporting').value = src?.mandal_reporting || "";
      $('lvl_coordinator').value = src?.coordinator || "";
      $('lvl_program_info').value = src?.program_info || "";
  }

  // --- Data Loading (Restored Real Logic) ---
  function normalizeItem(it){
    const payload = it.payload || it.data || it.fields || {};
    const createdAt = it.created_at || it.createdAt || it.ts || 0;
    const ft = it.form_type || it.formType || payload.form_type || "";
    return {
      entry_id: it.entry_id || it.id || "",
      created_at: createdAt,
      form_type: ft,
      payload,
      mobile: payload.mobile || payload.phone || "",
      name: payload.name || payload.full_name || "",
      district: payload.district || "",
      program_name: payload.program_name || payload.program || payload.karyakram || ""
    };
  }
  function dateKeyFromMs(ms){
    if (!ms) return "";
    const x = new Date(Number(ms));
    return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,"0")}-${String(x.getDate()).padStart(2,"0")}`;
  }

  async function loadData(direction="fresh") {
     if(!state.cid) return showToast("CID Required", "error");
     const t = showToast("Fetching records...", "loading");
     
     let next_token = null;
     if (direction === "next") next_token = state.nextToken || null;
     if (direction === "prev"){ const prev = state.prevStack.pop() || null; next_token = prev; }

     const payload = {
       collection_id: state.cid,
       form_type: $('dataFormSel').value,
       filters: { q: ($('dataSearch').value||"").trim(), date_from: $('dateFrom').value||"", date_to: $('dateTo').value||"" },
       limit: 200,
       next_token
     };

     let res = null;
     try{
       res = await apiCallCandidates(["admin_list_entries","admin_query_entries","list_entries_admin","admin_list_data"], payload);
       state.allItems = (res.items || res.data || res.rows || []).map(normalizeItem);
       state.nextToken = res.next_token || res.nextToken || null;
       try{ localStorage.setItem(`EL_POLITICAL_DATA_CACHE::${state.cid}`, JSON.stringify(state.allItems)); }catch(_){}
       t.remove(); showToast(`Loaded ${state.allItems.length} items`, "success");
     } catch(e){
        // Cache fallback
        try{
            const raw = localStorage.getItem(`EL_POLITICAL_DATA_CACHE::${state.cid}`);
            if(raw){ state.allItems = JSON.parse(raw).map(normalizeItem); t.remove(); showToast("Loaded from cache (Offline)", "info"); }
            else { t.remove(); showToast("Failed to load data", "error"); }
        }catch(_){ t.remove(); showToast("Failed to load data", "error"); }
     }
     
     state.viewItems = state.allItems;
     populateFilterOptions();
     applyClientFilters();
  }

  
  function getVal(obj, paths){
     for(const p of paths){
        const parts = p.split('.');
        let cur = obj;
        let ok = true;
        for(const part of parts){
           if(cur && Object.prototype.hasOwnProperty.call(cur, part)) cur = cur[part];
           else { ok = false; break; }
        }
        if(ok && cur !== undefined && cur !== null && String(cur).trim() !== "") return cur;
     }
     return "";
  }

  function populateFilterOptions(){
     const items = state.allItems || [];
     const dSet = new Set(), aSet = new Set(), mSet = new Set(), pSet = new Set();
     items.forEach(it=>{
        const pl = it.payload || it;
        const d = getVal(pl, ["district","jila","जिला"]);
        const a = getVal(pl, ["vidhansabha","assembly","विधानसभा"]);
        const m = getVal(pl, ["mandal","मंडल"]);
        const pr = getVal(pl, ["program_name","program","कार्यक्रम","कार्यक्रम_नाम"]);
        if(d) dSet.add(d);
        if(a) aSet.add(a);
        if(m) mSet.add(m);
        if(pr) pSet.add(pr);
     });

     function fill(selId, set){
        const sel = $(selId);
        if(!sel) return;
        const cur = sel.value;
        const first = sel.options[0]; // keep "All"
        sel.innerHTML = "";
        sel.appendChild(first);
        Array.from(set).sort((x,y)=>String(x).localeCompare(String(y), 'hi')).forEach(v=>{
           const opt = document.createElement('option');
           opt.value = v;
           opt.textContent = v;
           sel.appendChild(opt);
        });
        sel.value = cur || "";
     }
     fill("filterDistrict", dSet);
     fill("filterAssembly", aSet);
     fill("filterMandal", mSet);
     fill("filterProgram", pSet);
  }

  function applyClientFilters(){
     const ftSel = $('filterFormType');
     const d = ($('filterDistrict')?.value || "").trim();
     const a = ($('filterAssembly')?.value || "").trim();
     const m = ($('filterMandal')?.value || "").trim();
     const pr = ($('filterProgram')?.value || "").trim();
     const ft = ftSel ? ftSel.value : "__all__";

     const from = $('dateFrom')?.value ? new Date($('dateFrom').value + "T00:00:00") : null;
     const to = $('dateTo')?.value ? new Date($('dateTo').value + "T23:59:59") : null;

     const out = (state.allItems || []).filter(it=>{
        if(ft && ft !== "__all__" && it.form_type !== ft) return false;
        const pl = it.payload || it;
        const dd = getVal(pl, ["district","jila","जिला"]);
        const aa = getVal(pl, ["vidhansabha","assembly","विधानसभा"]);
        const mm = getVal(pl, ["mandal","मंडल"]);
        const pp = getVal(pl, ["program_name","program","कार्यक्रम","कार्यक्रम_नाम"]);

        if(d && dd !== d) return false;
        if(a && aa !== a) return false;
        if(m && mm !== m) return false;
        if(pr && pp !== pr) return false;

        if(from || to){
          const t = new Date(it.created_at);
          if(from && t < from) return false;
          if(to && t > to) return false;
        }
        return true;
     });

     state.viewItems = out;
     renderTable();
     updateStats();
  }
function renderTable() {
      // ── Sort ──
      const sortVal = ($('dataSort') || {}).value || "created_at_desc";
      let items = [...state.viewItems];
      if (sortVal === "created_at_desc") items.sort((a,b) => b.created_at - a.created_at);
      else if (sortVal === "created_at_asc") items.sort((a,b) => a.created_at - b.created_at);
      else if (sortVal === "name_asc") items.sort((a,b) => (a.payload.name||"").localeCompare(b.payload.name||""));
      else if (sortVal === "mobile_asc") items.sort((a,b) => (a.payload.mobile||"").localeCompare(b.payload.mobile||""));

      $('loadedCount').textContent = items.length;

      // Form badge colors
      const formColors = {
        visitor_form: "bg-blue-900/50 text-blue-300 border-blue-800",
        party_attendance: "bg-green-900/50 text-green-300 border-green-800",
        president_tour_form: "bg-purple-900/50 text-purple-300 border-purple-800",
        mandal_reporting: "bg-amber-900/50 text-amber-300 border-amber-800",
        coordinator_form: "bg-pink-900/50 text-pink-300 border-pink-800",
        program_info: "bg-cyan-900/50 text-cyan-300 border-cyan-800",
      };
      const formShort = {
        visitor_form: "Visitor", party_attendance: "Attendance",
        president_tour_form: "Tour", mandal_reporting: "Report",
        coordinator_form: "Coord", program_info: "Program",
      };

      // ── Desktop Table ──
      const tbody = $('dataTbody');
      tbody.innerHTML = '';
      if (!items.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="px-4 py-10 text-center text-slate-500 italic">कोई entries नहीं मिली</td></tr>';
      }
      items.slice(0, 100).forEach(item => {
        const p = item.payload || {};
        const d = new Date(item.created_at);
        const dateStr = isNaN(d) ? "-" : d.toLocaleDateString("hi-IN", {day:"2-digit", month:"short", year:"2-digit"});
        const timeStr = isNaN(d) ? "" : d.toLocaleTimeString("en-IN", {hour:"2-digit", minute:"2-digit"});
        const fc = formColors[item.form_type] || "bg-slate-800 text-slate-300 border-slate-700";
        const fs = formShort[item.form_type] || (item.form_type||"").slice(0,8);
        const name = p.name || p["नाम"] || "-";
        const mobile = p.mobile || p["mobile"] || "-";
        const district = p.district || p["जिला"] || p["district"] || "-";
        const program = p.program_name || p["कार्यक्रम_का_नाम"] || "";
        const assembly = p.assembly || p["विधानसभा"] || "";
        const photoUrl = item.photo_url || "";

        const row = document.createElement('tr');
        row.className = "hover:bg-slate-800/40 transition-colors";
        row.innerHTML = `
          <td class="px-3 py-2.5">
            <div class="text-xs text-slate-300 font-medium">${dateStr}</div>
            <div class="text-[10px] text-slate-500">${timeStr}</div>
          </td>
          <td class="px-3 py-2.5">
            <span class="px-1.5 py-0.5 rounded text-[10px] border ${fc} font-medium whitespace-nowrap">${fs}</span>
          </td>
          <td class="px-3 py-2.5 max-w-[160px]">
            <div class="text-sm text-white font-medium truncate">${name}</div>
            ${program ? `<div class="text-[10px] text-slate-500 truncate">${program}</div>` : ''}
          </td>
          <td class="px-3 py-2.5">
            <span class="text-slate-300 font-mono text-xs whitespace-nowrap">${mobile}</span>
          </td>
          <td class="px-3 py-2.5 max-w-[120px]">
            <div class="text-slate-400 text-xs truncate">${district}</div>
            ${assembly ? `<div class="text-[10px] text-slate-600 truncate">${assembly}</div>` : ''}
          </td>
          <td class="px-2 py-2">
            ${photoUrl
              ? `<img src="${photoUrl}" class="w-9 h-9 rounded object-cover cursor-pointer hover:scale-110 transition ring-1 ring-slate-700" onclick='window.open("${photoUrl}","_blank")' />`
              : (item.s3_key ? '<i class="fa-solid fa-image text-slate-600 text-xs"></i>' : '')}
          </td>
          <td class="px-3 py-2.5">
            <button class="text-orange-400 hover:text-orange-300 text-xs font-bold px-2 py-1 rounded hover:bg-orange-500/10 transition whitespace-nowrap"
                    onclick='openModal(${JSON.stringify(item).replace(/'/g, "&#39;")})'>View →</button>
          </td>
        `;
        tbody.appendChild(row);
      });

      // ── Mobile Cards (improved) ──
      const mobileDiv = $('dataMobileCards');
      if (mobileDiv) {
        mobileDiv.innerHTML = '';
        if (!items.length) {
          mobileDiv.innerHTML = '<div class="text-slate-500 text-sm text-center py-8">कोई entries नहीं</div>';
        }
        items.slice(0, 100).forEach(item => {
          const p = item.payload || {};
          const d = new Date(item.created_at);
          const dateStr = isNaN(d) ? "-" : d.toLocaleDateString("hi-IN", {day:"2-digit", month:"short"});
          const timeStr = isNaN(d) ? "" : d.toLocaleTimeString("en-IN", {hour:"2-digit", minute:"2-digit"});
          const fc = formColors[item.form_type] || "bg-slate-800 text-slate-300 border-slate-700";
          const fs = formShort[item.form_type] || (item.form_type||"");
          const name = p.name || p["नाम"] || "अज्ञात";
          const mobile = p.mobile || "-";
          const district = p.district || p["जिला"] || "";
          const program = p.program_name || p["कार्यक्रम_का_नाम"] || "";
          const photoUrl = item.photo_url || "";

          const card = document.createElement('div');
          card.className = "bg-slate-900/60 rounded-xl border border-slate-800 p-3 flex gap-3 hover:border-slate-700 active:border-orange-500/50 transition cursor-pointer";
          card.innerHTML = `
            ${photoUrl
              ? `<img src="${photoUrl}" class="w-14 h-14 rounded-lg object-cover shrink-0 ring-1 ring-slate-700" />`
              : `<div class="w-14 h-14 rounded-lg bg-slate-800 border border-slate-700 shrink-0 flex items-center justify-center"><i class="fa-solid fa-user text-slate-600"></i></div>`}
            <div class="flex-1 min-w-0">
              <div class="flex items-start justify-between gap-1 mb-0.5">
                <span class="text-sm font-bold text-white truncate">${name}</span>
                <span class="px-1.5 py-0.5 rounded text-[9px] border ${fc} shrink-0">${fs}</span>
              </div>
              <div class="text-xs text-orange-300/80 font-mono">${mobile}</div>
              ${district ? `<div class="text-[10px] text-slate-500 truncate">${district}</div>` : ''}
              ${program ? `<div class="text-[10px] text-slate-500 truncate">${program}</div>` : ''}
              <div class="text-[10px] text-slate-600 mt-1">${dateStr} ${timeStr}</div>
            </div>
          `;
          card.addEventListener('click', () => openModal(item));
          mobileDiv.appendChild(card);
        });
      }
  }

  function updateStats() {
      $('kpiTotal').textContent = state.allItems.length;
      $('kpiUnique').textContent = new Set(state.allItems.map(i => i.payload.mobile).filter(Boolean)).size;
      const photosCount = state.allItems.filter(i => i.s3_key).length;
      if ($('kpiPhotos')) $('kpiPhotos').textContent = photosCount;
      buildCharts();
  }

  window.openModal = (item) => {
      $('modal').classList.remove('hidden');
      $('modal').classList.add('flex');
      $('modalJson').textContent = JSON.stringify(item, null, 2);
  };
  $('btnCloseModal').onclick = () => { $('modal').classList.add('hidden'); $('modal').classList.remove('flex'); };
  $('modalBackdrop').onclick = $('btnCloseModal').onclick;

  // Auth Button Handlers
  $('btnAuth').onclick = openAuthModal;
  $('btnCancelAuth').onclick = () => { $('authModal').classList.remove('flex'); $('authModal').classList.add('hidden'); };
  $('btnSaveAuth').onclick = () => {
      const t = $('authTokenInput').value.trim();
      if(t) {
          localStorage.setItem("id_token", t);
          showToast("Token updated! Reloading...", "success");
          setTimeout(() => location.reload(), 800);
      }
  };

  // --- Charts ---
  function buildCharts() {
     const items = state.viewItems.length ? state.viewItems : state.allItems;

     const byForm = {}; items.forEach(x=>{ const k=x.form_type||"unknown"; byForm[k]=(byForm[k]||0)+1; });
     const formLabels = Object.keys(byForm); const formVals = formLabels.map(k=>byForm[k]);

     const dayMap = {}; items.forEach(x=>{ const k=dateKeyFromMs(x.created_at); if(!k) return; dayMap[k]=(dayMap[k]||0)+1; });
     const days = Object.keys(dayMap).sort(); const last14 = days.slice(-14); const dayVals = last14.map(k=>dayMap[k]);

     const dist = {}; items.forEach(x=>{ const k=(x.district||"").trim()||"Unknown"; dist[k]=(dist[k]||0)+1; });
     const distPairs = Object.entries(dist).sort((a,b)=>b[1]-a[1]).slice(0,10);
     const distLabels = distPairs.map(p=>p[0]); const distVals = distPairs.map(p=>p[1]);

     if(state.charts.byDay) state.charts.byDay.destroy();
     if(state.charts.byForm) state.charts.byForm.destroy();
     if(state.charts.district) state.charts.district.destroy();

     const common = { responsive: true, maintainAspectRatio: false, plugins: { legend: {display: false} }, scales: { x: { display: false }, y: { display: false } } };

     state.charts.byDay = new Chart($('chartByDay'), { type: 'line', data: { labels: last14, datasets: [{ data: dayVals, borderColor: '#f97316', tension: 0.4 }] }, options: common });
     state.charts.byForm = new Chart($('chartByForm'), { type: 'bar', data: { labels: formLabels, datasets: [{ data: formVals, backgroundColor: '#3b82f6' }] }, options: common });
     state.charts.district = new Chart($('chartDistrict'), { type: 'bar', data: { labels: distLabels, datasets: [{ data: distVals, backgroundColor: '#a855f7' }] }, options: common });
  }

  // --- Event Listeners ---
  $('btnSave').onclick = saveConfig;

  // Preview controls
  if($('btnLoadFormPreview')) $('btnLoadFormPreview').onclick = () => { state.cacheBust = Date.now(); renderBrandPreview(); renderFormPreviewIframe(); };
  if($('btnOpenFormPreview')) $('btnOpenFormPreview').onclick = () => { state.cacheBust = Date.now(); openCurrentPreviewInNewTab(); };
  if($('btnRefreshSignedUrls')) $('btnRefreshSignedUrls').onclick = () => { state.cacheBust = Date.now(); loadConfig(); };
  $('btnReload').onclick = loadConfig;
  $('btnApplyCid').onclick = () => { state.cid = $('cidInput').value; loadConfig(); };
  
  // Tab Switching
  document.querySelectorAll('.nav-btn').forEach(btn => {
      btn.onclick = () => {
          document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          document.querySelectorAll('.tab-content').forEach(t => t.classList.add('hidden'));
          $(`tab-${btn.dataset.tab}`).classList.remove('hidden');
      };
  });

  // Target Change
  $('targetFormSel').onchange = () => {
      state.target = $('targetFormSel').value;
      renderBrandInputsFromConfig();
      renderAll();
      renderFormPreviewIframe();
  };
  // Client-side filters (no backend change)
  ['filterDistrict','filterAssembly','filterMandal','filterProgram'].forEach(id=>{
     const el = $(id);
     if(el) el.onchange = applyClientFilters;
  });
  { const el = $('filterFormType'); if(el) el.onchange = applyClientFilters; }


  // Asset Inputs

  // --- Image Fit / Crop (Client-side, does NOT change backend logic) ---
  let __cropper = null;
  let __cropCtx = null; // { kind, uiKey, fileName, mime }
  function openCropperModal(kind, file, uiKey){
     uiKey = uiKey || kind;
     if(!file) return;
     const modal = $('cropModal');
     const img = $('cropImage');
     const hint = $('cropHint');

     // Decide preset
     const preset = {
       logo: { aspect: 1, outW: 512, outH: 512, mime: "image/png", quality: 0.92, hint: "Logo: square crop (drag + zoom)" },
       header: { aspect: 16/5, outW: 1600, outH: 500, mime: "image/jpeg", quality: 0.9, hint: "Header: wide crop (drag + zoom)" },
       background: { aspect: 16/9, outW: 1920, outH: 1080, mime: "image/jpeg", quality: 0.88, hint: "Background: 16:9 crop (drag + zoom)" },
     }[kind] || { aspect: NaN, outW: 1400, outH: 800, mime: "image/jpeg", quality: 0.9, hint: "Drag + zoom" };

     hint.textContent = preset.hint;

     // Build image URL
     const url = URL.createObjectURL(file);
     img.src = url;
     __cropCtx = { kind, uiKey, fileName: file.name || (kind + ".jpg"), preset };

     modal.classList.remove("hidden");

     // Initialize cropper after image load
     img.onload = () => {
        try{ if(__cropper){ __cropper.destroy(); __cropper = null; } }catch(_){}
        const aspectSel = $('cropAspect');
        aspectSel.value = "preset";
        __cropper = new Cropper(img, {
           viewMode: 1,
           dragMode: "move",
           autoCropArea: 1,
           movable: true,
           zoomable: true,
           scalable: false,
           rotatable: false,
           responsive: true,
           background: false,
           aspectRatio: preset.aspect,
           checkOrientation: true,
        });
     };

     // Close handlers
     $('btnCropClose').onclick = closeCropperModal;
     $('btnCropCancel').onclick = closeCropperModal;

     // Tools
     $('btnZoomIn').onclick = () => __cropper && __cropper.zoom(0.1);
     $('btnZoomOut').onclick = () => __cropper && __cropper.zoom(-0.1);
     $('btnMoveLeft').onclick = () => __cropper && __cropper.move(-10, 0);
     $('btnMoveRight').onclick = () => __cropper && __cropper.move(10, 0);
     $('btnMoveUp').onclick = () => __cropper && __cropper.move(0, -10);
     $('btnMoveDown').onclick = () => __cropper && __cropper.move(0, 10);

     // Aspect toggle
     $('cropAspect').onchange = (e) => {
        if(!__cropper) return;
        const v = e.target.value;
        if(v === "free") __cropper.setAspectRatio(NaN);
        else __cropper.setAspectRatio(preset.aspect);
     };

     $('btnCropApply').onclick = async () => {
        if(!__cropper || !__cropCtx) return;
        const { preset } = __cropCtx;
        const canvas = __cropper.getCroppedCanvas({ width: preset.outW, height: preset.outH, imageSmoothingEnabled: true, imageSmoothingQuality: "high" });
        if(!canvas){ showToast("Crop failed", "error"); return; }

        const blob = await new Promise(res => canvas.toBlob(res, preset.mime, preset.quality));
        if(!blob){ showToast("Crop failed", "error"); return; }

        // Create a new File so existing upload logic stays same
        const safeName = (__cropCtx.fileName || (kind + ".jpg")).replace(/\s+/g,'_');
        const newFile = new File([blob], safeName, { type: preset.mime });

        // push into pending assets (existing logic)
        setPending(kind, newFile, uiKey);

        closeCropperModal();
     };
  }

  function closeCropperModal(){
     const modal = $('cropModal');
     const img = $('cropImage');
     try{ if(__cropper){ __cropper.destroy(); __cropper = null; } }catch(_){}
     try{ if(img && img.src && img.src.startsWith("blob:")) URL.revokeObjectURL(img.src); }catch(_){}
     if(modal) modal.classList.add("hidden");
     __cropCtx = null;
  }

// UI keys: logo, header, bg
// Backend keys: logo, header, background (IMPORTANT!)
[
  { ui: "logo", kind: "logo" },
  { ui: "header", kind: "header" },
  { ui: "bg", kind: "background" },
].forEach(({ui, kind}) => {
   const inp = $(`file_${ui}`);
   if (inp){
     inp.onchange = (e) => {
       const f = e?.target?.files?.[0];
       if (f) { openCropperModal(kind, f, ui); e.target.value=''; }
     };
   }

   const clearBtn = document.querySelector(`[data-clear="${ui}"]`);
   if(clearBtn) clearBtn.onclick = (e) => {
      e.stopPropagation();
      if (inp) inp.value = "";
      setPending(kind, null, ui);
   };
});

  // Input Live Sync
  ['input','change'].forEach(ev => {
      $('b_title').addEventListener(ev, renderBrandPreview);
      $('b_subtitle').addEventListener(ev, renderBrandPreview);
      $('b_tagline').addEventListener(ev, renderBrandPreview);
      $('b_c1').addEventListener(ev, renderBrandPreview);
      $('b_c2').addEventListener(ev, renderBrandPreview);
  });

  $('btnAddProg').onclick = () => {
      const v = $('progInput').value.trim();
      if(!v) return;
      const ft = state.target === "__defaults__" ? "__defaults__" : state.target;
      const scope = $('progScopeSel').value;
      if(scope === 'defaults') {
          state.config.defaults.programs = [v, ...(state.config.defaults.programs||[])];
      } else {
          ensureFormObj(ft);
          const base = (state.config.forms[ft].program_options || state.config.forms[ft].programs || []);
          const arr = [v, ...base];
          state.config.forms[ft].program_options = arr;
          state.config.forms[ft].programs = arr;
      }
      $('progInput').value = "";
      renderPrograms();
      showToast("Program Added", "success");
  };

  $('btnLoadData').onclick = () => loadData("fresh");
  if ($('btnApplyFilter')) $('btnApplyFilter').onclick = async () => { await loadData("fresh"); populateFilterOptions(); applyClientFilters(); };
  if ($('dataSort')) $('dataSort').onchange = () => { applyClientFilters(); };
  $('btnNextPage').onclick = () => loadData("next");
  $('btnPrevPage').onclick = () => loadData("prev");
  $('btnExportCsv').onclick = () => {
     const rows = (state.viewItems || []).map(e => (e.payload || e));
     if(!rows.length){ showToast("No rows to export", "info"); return; }
     const colsSet = new Set();
     rows.forEach(r => Object.keys(r||{}).forEach(k=>colsSet.add(k)));
     const cols = Array.from(colsSet);

     function esc(v){
       const x = (v===undefined||v===null) ? "" : String(v).replace(/\r?\n/g, " ");
       return '"' + x.replace(/"/g,'""') + '"';
     }

     const lines = [];
     lines.push(cols.map(esc).join(","));
     rows.forEach(r => {
        lines.push(cols.map(k => esc(r[k])).join(","));
     });

     const csvContent = "data:text/csv;charset=utf-8," + lines.join("\n");
     const encodedUri = encodeURI(csvContent);
     const link = document.createElement("a");
     link.setAttribute("href", encodedUri);
     link.setAttribute("download", `data_${state.cid || "export"}_${Date.now()}.csv`);
     document.body.appendChild(link);
     link.click();
     document.body.removeChild(link);
  };

  // Init
  loadConfig();
  renderFormPreviewIframe();

})();
