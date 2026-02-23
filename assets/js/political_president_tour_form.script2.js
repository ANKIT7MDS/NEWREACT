// ═══════════════════════════════════
//  CONFIG & UTILS
// ═══════════════════════════════════
const API_ID = "vxid0yoovj";
const AWS_REGION = "ap-south-1";
const BASE_URL = `https://${API_ID}.execute-api.${AWS_REGION}.amazonaws.com/prod`;
const FORM_TYPE_RAW = "president_tour_form";

const $ = id => document.getElementById(id);
const qs = n => { try { return (new URL(location.href)).searchParams.get(n)||""; } catch(e){ return ""; } };

const __EL_PREVIEW_MODE = qs("preview")==="1";
const __EL_EMBED_MODE   = qs("embed")==="1" || window.self!==window.top;
const __EL_THEME_MODE   = (qs("theme")||"").toLowerCase();
if(__EL_EMBED_MODE) document.body.classList.add("el-embed");
if(__EL_THEME_MODE==="light") document.body.classList.add("el-light");

const token    = qs("token").trim();
const cidParam = (qs("cid")||qs("collection_id")||qs("id")).trim();
const debug    = qs("debug")==="1";

function isPublicMode(){ return !!token; }
function safeStr(v){ return (v===null||v===undefined) ? "" : String(v); }

function showStatus(msg, isErr){
  const el = $("status-msg");
  if(!el) return;
  if(!msg){ el.style.display="none"; el.className=""; return; }
  el.style.display="block";
  el.className = isErr ? "error" : "success";
  el.textContent = msg;
}

// ═══════════════════════════════════
//  API
// ═══════════════════════════════════
async function apiCall(action, payload){
  const url = `${BASE_URL}/political/forms`;
  const res = await fetch(url, { method:"POST", cache:"no-store", body: JSON.stringify({action, payload: payload||{}}) });
  const text = await res.text();
  let data={};
  try{ data=JSON.parse(text); }catch(e){ data={message:text||"Invalid JSON"}; }
  if(!res.ok) throw new Error(data.message||data.error||`HTTP ${res.status}`);
  return data;
}

async function uploadToS3(url, file, mime){
  const res = await fetch(url, { method:"PUT", body:file, headers:{"Content-Type": mime||file.type||"image/jpeg"} });
  if(!res.ok) throw new Error(`S3 upload failed: HTTP ${res.status}`);
}

async function sha256Hex(file){
  const buf = await file.arrayBuffer();
  const hash = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(hash)).map(b=>b.toString(16).padStart(2,"0")).join("");
}

// ═══════════════════════════════════
//  BRANDING
// ═══════════════════════════════════
function mergeObj(a,b){
  const out=Object.assign({},a||{});
  Object.keys(b||{}).forEach(k=>{
    if(b[k]&&typeof b[k]==="object"&&!Array.isArray(b[k])) out[k]=mergeObj(out[k],b[k]);
    else out[k]=b[k];
  });
  return out;
}

async function loadRemoteConfig(ft){
  try{
    const p = isPublicMode() ? {token,form_type:ft} : {collection_id:cidParam,form_type:ft};
    const a = isPublicMode() ? "public_get_config" : "admin_get_config";
    const res = await apiCall(a,p);
    return res&&(res.config||res.settings||res.data||res);
  }catch(e){
    if(debug) console.log("config load failed",e);
    return null;
  }
}

function applyBrandingFromConfig(cfg, ft, fallTitle, fallSub, fallTag, iconId){
  const root = cfg||{};
  const settings = root.settings||root.config||root.data||root;
  const defaults = settings.defaults||settings.default||settings.branding||{};
  const formsNode = settings.forms||(settings.branding&&settings.branding.forms)||{};
  const formNode  = formsNode[ft]||(formsNode[ft?.toLowerCase?.()||""]||{})||{};
  const legacyG   = (settings.branding&&settings.branding.global)?settings.branding.global:{};
  const legacyP   = (settings.branding&&settings.branding.forms&&settings.branding.forms[ft])?settings.branding.forms[ft]:{};
  const brand     = mergeObj(mergeObj(defaults,legacyG),mergeObj(formNode,legacyP));

  const title    = brand.title    || formNode.title    || fallTitle  || "जिला अध्यक्ष जी का प्रवास";
  const subtitle = brand.subtitle || formNode.subtitle || fallSub    || "कार्यक्रम पंजीयन";
  const tagline  = brand.tagline  || formNode.tagline  || fallTag    || "";
  const logoUrl  = brand.logo_url ||(brand.logo&&brand.logo.url)    || "";
  const headerImg= brand.header_url||brand.header_image_url||(brand.header&&brand.header.url)||"";
  const bgImg    = brand.background_url||brand.background_image_url||(brand.background&&brand.background.url)||"";
  const footerTxt= brand.footer_text||"";

  if($("org-name"))    $("org-name").textContent    = title;
  if($("org-subtitle"))$("org-subtitle").textContent= subtitle;
  if($("org-tagline")){ $("org-tagline").textContent=tagline; $("org-tagline").style.display=tagline?"":"none"; }
  if($("footer-text") && footerTxt) $("footer-text").textContent=footerTxt;
  document.title = title + " - EventLens";

  const c1 = brand.primary_color||brand.color_primary||brand.c1||brand.color1||"";
  const c2 = brand.secondary_color||brand.color_secondary||brand.c2||brand.color2||"";
  if(c1) document.documentElement.style.setProperty("--c1",c1);
  if(c2) document.documentElement.style.setProperty("--c2",c2);

  const setImg = (elId, url, isBg) => {
    const el=$(elId); if(!el) return;
    if(!url){ el.style.display="none"; return; }
    const img=new Image();
    img.onload=()=>{ if(isBg){ el.style.backgroundImage=`url('${url}')`; el.style.backgroundSize="cover"; el.style.display="block"; } else { el.src=url; el.style.display="block"; } };
    img.onerror=()=>{ el.style.display="none"; };
    img.src=url;
  };

  // Logo
  if(logoUrl){
    const logoEl=$("custom-logo");
    if(logoEl){ logoEl.style.display="block"; logoEl.src=logoUrl; }
    if($(iconId)) $(iconId).style.display="none";
  }

  // Header banner
  if(headerImg){
    const hi=$("brand-header-img");
    if(hi){ hi.src=headerImg; hi.style.display="block"; }
  }

  // Background
  if(bgImg){
    const bg=new Image();
    bg.onload=()=>{
      document.documentElement.style.setProperty("--bgimg",`url('${bgImg}')`);
      document.body.classList.add("has-brand-bg");
    };
    bg.src=bgImg;
  }
}

// Program names fill
function fillProgramNames(cfg, selectId){
  const sel=$(selectId); if(!sel) return;
  const list=(cfg&&(cfg.programs||(cfg.data&&cfg.data.programs)))||[];
  if(!Array.isArray(list)||!list.length) return;
  sel.innerHTML='<option value="">— कार्यक्रम चुनें —</option>';
  list.forEach(p=>{ const v=safeStr(p).trim(); if(!v) return; const o=document.createElement("option"); o.value=v; o.textContent=v; sel.appendChild(o); });
}

function normalizeFormType(ft){
  ft=(ft||"").toString().trim().toLowerCase();
  if(!ft) return "president_tour_form";
  ft=ft.replace(/^political_/,"");
  return ft;
}
const FT_FROM_QS = (qs("ft")||qs("form_type")||"").trim();
const FORM_TYPE  = normalizeFormType(FT_FROM_QS||FORM_TYPE_RAW);
const FIELD_IDS  = ["program_level","program_type","program_name","district","vidhansabha","mandal","tour_date","tour_location","total_attendance","other_speakers","program_details"];

// ═══════════════════════════════════
//  DISTRICT DATA
// ═══════════════════════════════════
    


// ═══════════════════════════════════
//  DISTRICT CASCADE
// ═══════════════════════════════════
function initDistrictCascade(){
  const dEl=$("district"), vEl=$("vidhansabha"), mEl=$("mandal");
  if(!dEl||!vEl||!mEl) return;

  Object.keys(DISTRICT_DATA).sort((a,b)=>a.localeCompare(b,"hi")).forEach(d=>{
    const o=document.createElement("option"); o.value=d; o.textContent=d; dEl.appendChild(o);
  });

  dEl.addEventListener("change",()=>{
    const dv=dEl.value;
    vEl.innerHTML='<option value="">— विधानसभा —</option>';
    mEl.innerHTML='<option value="">— मंडल —</option>';
    vEl.disabled=!dv; mEl.disabled=true;
    if(!dv||!DISTRICT_DATA[dv]) return;
    Object.keys(DISTRICT_DATA[dv]).sort((a,b)=>a.localeCompare(b,"hi")).forEach(vs=>{
      const o=document.createElement("option"); o.value=vs; o.textContent=vs; vEl.appendChild(o);
    });
  });

  vEl.addEventListener("change",()=>{
    const dv=dEl.value, vv=vEl.value;
    mEl.innerHTML='<option value="">— मंडल —</option>';
    mEl.disabled=!vv;
    if(!dv||!vv||!DISTRICT_DATA[dv]||!DISTRICT_DATA[dv][vv]) return;
    DISTRICT_DATA[dv][vv].slice().sort((a,b)=>a.localeCompare(b,"hi")).forEach(m=>{
      const o=document.createElement("option"); o.value=m; o.textContent=m; mEl.appendChild(o);
    });
  });
}

function setupLevelLock(){
  const lvl=$("program_level"), d=$("district"), v=$("vidhansabha"), m=$("mandal");
  if(!lvl||!d||!v||!m) return;
  const setReq=(el,on)=>{ if(!el) return; on?el.setAttribute("required",""):el.removeAttribute("required"); };
  const apply=()=>{
    const val=(lvl.value||"").trim();
    d.disabled=false; setReq(d,true);
    if(val==="जिला"){ v.value=""; m.value=""; v.disabled=true; m.disabled=true; setReq(v,false); setReq(m,false); }
    else if(val==="विधानसभा"){ v.disabled=false; m.value=""; m.disabled=true; setReq(v,true); setReq(m,false); }
    else if(val==="मंडल"){ v.disabled=false; m.disabled=false; setReq(v,true); setReq(m,true); }
    else { v.value=""; m.value=""; v.disabled=true; m.disabled=true; setReq(v,false); setReq(m,false); }
  };
  lvl.addEventListener("change",apply); apply();
}

// ═══════════════════════════════════
//  PHOTO UPLOAD ENGINE
// ═══════════════════════════════════
let photoFiles = []; // { file, previewUrl, thumbBlob, mime, status }

function triggerFileInput(){
  const inp=$("photo"); if(inp) inp.click();
}

// Convert HEIC/HEIF to JPEG using canvas + OffscreenCanvas approach
async function convertHeicToJpeg(file){
  // Use createImageBitmap which supports HEIC in modern Safari/iOS
  try {
    const bitmap = await createImageBitmap(file);
    // Max dimension for output: 2048px
    let w=bitmap.width, h=bitmap.height;
    const MAX=2048;
    if(w>MAX||h>MAX){ const s=Math.min(MAX/w,MAX/h); w=Math.round(w*s); h=Math.round(h*s); }
    const canvas=document.createElement("canvas"); canvas.width=w; canvas.height=h;
    const ctx=canvas.getContext("2d");
    ctx.drawImage(bitmap,0,0,w,h);
    bitmap.close();
    return await new Promise((res,rej)=>canvas.toBlob(b=>b?res(b):rej(new Error("toBlob failed")),"image/jpeg",0.88));
  } catch(e){
    throw new Error("HEIC convert failed: "+e.message);
  }
}

// Compress + resize image to max 1600px on longest side, max ~800KB
async function compressImage(file, maxDim=1600, quality=0.86){
  return new Promise((resolve, reject)=>{
    const url=URL.createObjectURL(file);
    const img=new Image();
    img.onload=()=>{
      URL.revokeObjectURL(url);
      let w=img.naturalWidth||img.width, h=img.naturalHeight||img.height;
      if(!w||!h){ resolve(file); return; }
      if(w<=maxDim&&h<=maxDim&&file.size<900*1024){ resolve(file); return; } // Already small enough
      const s=Math.min(1, maxDim/Math.max(w,h));
      w=Math.round(w*s); h=Math.round(h*s);
      const canvas=document.createElement("canvas"); canvas.width=w; canvas.height=h;
      const ctx=canvas.getContext("2d");
      ctx.drawImage(img,0,0,w,h);
      canvas.toBlob(blob=>{
        if(blob) resolve(new File([blob], file.name.replace(/\.[^.]+$/, ".jpg"), {type:"image/jpeg"}));
        else resolve(file);
      }, "image/jpeg", quality);
    };
    img.onerror=()=>{ URL.revokeObjectURL(url); resolve(file); };
    img.src=url;
  });
}

// Create thumbnail (120x120)
async function makeThumbnail(file){
  return new Promise(resolve=>{
    const url=URL.createObjectURL(file);
    const img=new Image();
    img.onload=()=>{
      URL.revokeObjectURL(url);
      const SIZE=120;
      const canvas=document.createElement("canvas"); canvas.width=SIZE; canvas.height=SIZE;
      const ctx=canvas.getContext("2d");
      const aspect=img.width/img.height;
      let sx=0,sy=0,sw=img.width,sh=img.height;
      if(aspect>1){ sw=img.height; sx=(img.width-sw)/2; }
      else if(aspect<1){ sh=img.width; sy=(img.height-sh)/2; }
      ctx.drawImage(img,sx,sy,sw,sh,0,0,SIZE,SIZE);
      canvas.toBlob(b=>resolve(b?URL.createObjectURL(b):url),"image/jpeg",0.75);
    };
    img.onerror=()=>{ URL.revokeObjectURL(url); resolve(null); };
    img.src=url;
  });
}

function formatBytes(b){ if(b<1024) return b+"B"; if(b<1024*1024) return (b/1024).toFixed(0)+"KB"; return (b/1024/1024).toFixed(1)+"MB"; }

async function processAndAddFiles(rawFiles){
  const grid=$("photo-grid"), dz=$("photo-drop-zone");
  grid.style.display="grid";
  dz.classList.add("has-photos");
  $("dz-empty").style.display="none";
  $("photo-count-bar").style.display="flex";

  for(let i=0; i<rawFiles.length; i++){
    let f=rawFiles[i];
    const idx=photoFiles.length;
    const isHeic=/heic|heif/i.test(f.type)||/\.(heic|heif)$/i.test(f.name);

    photoFiles.push({ file:f, previewUrl:null, thumbUrl:null, mime:"image/jpeg", status:"pending", isHeic, origSize:f.size });

    // Create placeholder thumb card
    const card=document.createElement("div"); card.className="photo-thumb"; card.id=`thumb-${idx}`;
    const statusBar=document.createElement("div"); statusBar.className="status-bar s-pending"; card.appendChild(statusBar);
    const rmBtn=document.createElement("button"); rmBtn.className="remove-btn"; rmBtn.type="button";
    rmBtn.innerHTML='<i class="fa-solid fa-xmark"></i>'; rmBtn.onclick=(e)=>{ e.stopPropagation(); removePhoto(idx); };
    card.appendChild(rmBtn);
    grid.appendChild(card);

    updateCountBar();

    // Process async
    (async (fi, fIdx)=>{
      try{
        const bar=document.querySelector(`#thumb-${fIdx} .status-bar`);
        if(bar) bar.className="status-bar s-converting";

        let processed=fi;
        let mime="image/jpeg";

        // HEIC → JPEG
        if(/heic|heif/i.test(fi.type)||/\.(heic|heif)$/i.test(fi.name)){
          setConvertingIndicator(true, `HEIC convert हो रहा... (${fIdx+1}/${photoFiles.length})`);
          try{ const blob=await convertHeicToJpeg(fi); processed=new File([blob],fi.name.replace(/\.[^.]+$/,".jpg"),{type:"image/jpeg"}); mime="image/jpeg"; }
          catch(e){ console.warn("HEIC convert failed, using original",e); processed=fi; mime=fi.type||"image/jpeg"; }
        } else {
          mime=fi.type||"image/jpeg";
        }

        // Compress
        processed=await compressImage(processed, 1600, 0.86);

        // Thumbnail
        const thumbUrl=await makeThumbnail(processed);

        photoFiles[fIdx].file=processed;
        photoFiles[fIdx].thumbUrl=thumbUrl;
        photoFiles[fIdx].mime=mime;
        photoFiles[fIdx].status="ready";

        // Render thumb
        const card2=document.getElementById(`thumb-${fIdx}`);
        if(card2){
          const img=document.createElement("img"); img.src=thumbUrl||""; img.loading="lazy"; img.alt="";
          card2.insertBefore(img,card2.firstChild);
          const b2=card2.querySelector(".status-bar"); if(b2) b2.className="status-bar s-pending";
        }
        updateCountBar();
        setConvertingIndicator(false);
      }catch(err){
        photoFiles[fIdx].status="error";
        const b=document.querySelector(`#thumb-${fIdx} .status-bar`); if(b) b.className="status-bar s-error";
        console.error("process error",err);
      }
    })(f, idx);
  }
}

function setConvertingIndicator(on, text){
  const el=$("converting-indicator");
  if(!el) return;
  if(on){ el.style.display="flex"; $("converting-text").textContent=text||"HEIC convert हो रहा है..."; }
  else   { el.style.display="none"; }
}

function updateCountBar(){
  const total=photoFiles.length;
  $("photo-count-num").textContent=total;
  const totalSize=photoFiles.reduce((s,p)=>s+(p.file?p.file.size:p.origSize||0),0);
  $("photo-size-total").textContent=total>0?"("+formatBytes(totalSize)+")":"";
  $("photo-count-bar").style.display=total>0?"flex":"none";
  $("dz-empty").style.display=total>0?"none":"block";
  if(total>0) $("photo-grid").style.display="grid"; else $("photo-grid").style.display="none";
  if(total===0) $("photo-drop-zone").classList.remove("has-photos");
}

function removePhoto(idx){
  if(photoFiles[idx]&&photoFiles[idx].thumbUrl) URL.revokeObjectURL(photoFiles[idx].thumbUrl);
  photoFiles.splice(idx,1);
  // Re-render entire grid
  renderPhotoGrid();
  updateCountBar();
}

function renderPhotoGrid(){
  const grid=$("photo-grid"); grid.innerHTML="";
  photoFiles.forEach((p,idx)=>{
    const card=document.createElement("div"); card.className="photo-thumb"; card.id=`thumb-${idx}`;
    if(p.thumbUrl){ const img=document.createElement("img"); img.src=p.thumbUrl; img.alt=""; card.appendChild(img); }
    const bar=document.createElement("div"); bar.className="status-bar s-"+p.status; card.appendChild(bar);
    const rmBtn=document.createElement("button"); rmBtn.className="remove-btn"; rmBtn.type="button";
    rmBtn.innerHTML='<i class="fa-solid fa-xmark"></i>'; rmBtn.onclick=(e)=>{ e.stopPropagation(); removePhoto(idx); };
    card.appendChild(rmBtn);
    grid.appendChild(card);
  });
}

function clearAllPhotos(){
  photoFiles.forEach(p=>{ if(p.thumbUrl) URL.revokeObjectURL(p.thumbUrl); });
  photoFiles=[];
  $("photo-grid").innerHTML="";
  $("photo").value="";
  updateCountBar();
  $("photo-drop-zone").classList.remove("has-photos");
}

// File input change
$("photo").addEventListener("change", async(e)=>{
  const files=Array.from(e.target.files||[]); e.target.value="";
  if(!files.length) return;
  await processAndAddFiles(files);
});

// Drag & drop
const dz=$("photo-drop-zone");
dz.addEventListener("dragover",e=>{ e.preventDefault(); dz.classList.add("dragover"); });
dz.addEventListener("dragleave",()=>dz.classList.remove("dragover"));
dz.addEventListener("drop",async(e)=>{ e.preventDefault(); dz.classList.remove("dragover"); const files=Array.from(e.dataTransfer.files); if(files.length) await processAndAddFiles(files); });

// ═══════════════════════════════════
//  FORM SUBMIT
// ═══════════════════════════════════
$("f").addEventListener("submit", async(e)=>{
  e.preventDefault();
  if(__EL_PREVIEW_MODE){ showStatus("🔎 Preview Mode: submit disabled",false); return; }

  const btn=$("submitBtn"); btn.disabled=true;
  const setBtnText=(t)=>{ $("submitBtnText").textContent=t; };
  const oldText="सबमिट करें";

  showStatus("","");

  try{
    // Validate fields
    const data={};
    FIELD_IDS.forEach(id=>{ const el=$(id); if(el) data[id]=(el.value||"").trim(); });

    if(!data.program_level) throw new Error("कृपया कार्यक्रम का Level चुनें");
    if(!data.program_type)  throw new Error("कृपया कार्यक्रम का प्रकार भरें");
    if(!data.program_name)  throw new Error("कृपया कार्यक्रम का नाम भरें");
    if(!data.tour_date)     throw new Error("कृपया दिनांक चुनें");
    if(!data.tour_location) throw new Error("कृपया स्थान भरें");
    if(!data.district)      throw new Error("कृपया जिला चुनें");

    if(data.program_level==="विधानसभा" && !data.vidhansabha) throw new Error("कृपया विधानसभा चुनें");
    if(data.program_level==="मंडल" && (!data.vidhansabha||!data.mandal)) throw new Error("कृपया विधानसभा और मंडल चुनें");

    const readyFiles=photoFiles.filter(p=>p.file&&p.status!=="error");
    if(!readyFiles.length) throw new Error("कृपया कम से कम 1 फोटो चुनें");

    // Wait for any still-converting
    setBtnText("Photos तैयार हो रही हैं...");
    let waited=0;
    while(photoFiles.some(p=>p.status==="pending"&&p.file)&&waited<30000){
      await new Promise(r=>setTimeout(r,300)); waited+=300;
    }

    // Show progress
    $("upload-progress-wrap").style.display="block";
    const total=readyFiles.length;
    let done=0;

    const updateProgress=(label, detail)=>{
      const pct=Math.round((done/total)*100);
      $("upload-progress-bar").style.width=pct+"%";
      $("progress-count").textContent=`${done}/${total}`;
      $("progress-label").textContent=label||"Uploading...";
      if($("progress-detail")&&detail) $("progress-detail").textContent=detail;
    };
    updateProgress("शुरू हो रहा है...");

    for(let idx=0; idx<readyFiles.length; idx++){
      const pObj=readyFiles[idx];
      const file=pObj.file;
      const mime=pObj.mime||file.type||"image/jpeg";
      const ext=mime.includes("png")?"png":"jpg";
      const fileName=`${crypto.randomUUID()}.${ext}`;

      // Mark as uploading
      pObj.status="uploading";
      const origIdx=photoFiles.indexOf(pObj);
      if(origIdx>=0){ const b=document.querySelector(`#thumb-${origIdx} .status-bar`); if(b) b.className="status-bar s-uploading"; }

      updateProgress(`Uploading... (${idx+1}/${total})`, file.name);

      const sha=await sha256Hex(file);

      let res;
      if(isPublicMode()){
        res=await apiCall("public_create_entry",{ token, form_type:FORM_TYPE, sha256:sha, file_name:fileName, mime_type:mime, payload:data });
      } else {
        if(!cidParam) throw new Error("Missing Collection ID (cid) in URL");
        res=await apiCall("create_entry",{ collection_id:cidParam, form_type:FORM_TYPE, sha256:sha, file_name:fileName, mime_type:mime, payload:data });
      }

      if(res&&res.upload_url) await uploadToS3(res.upload_url, file, mime);

      const finAction=isPublicMode()?"public_finalize_entry":"finalize_entry";
      await apiCall(finAction,{ finalize_token:res.finalize_token, entry_id:res.entry_id });

      pObj.status="done"; done++;
      if(origIdx>=0){ const b=document.querySelector(`#thumb-${origIdx} .status-bar`); if(b) b.className="status-bar s-done"; }
      updateProgress(`अपलोड हो रहा है...`);
    }

    // Success
    $("success-photo-count")&&($("success-photo-count").textContent=total+" photos");
    const ss=$("success-stats");
    if(ss) ss.innerHTML=`
      <div style="background:rgba(249,115,22,.1);border:1px solid rgba(249,115,22,.2);border-radius:10px;padding:10px 16px;text-align:center;">
        <div style="font-size:20px;font-weight:800;color:var(--c1);">${total}</div>
        <div style="font-size:11px;color:rgba(148,163,184,.7);margin-top:2px;">Photos</div>
      </div>
      <div style="background:rgba(16,185,129,.08);border:1px solid rgba(16,185,129,.2);border-radius:10px;padding:10px 16px;text-align:center;">
        <div style="font-size:14px;font-weight:800;color:#34d399;">${data.program_name.slice(0,20)||"—"}</div>
        <div style="font-size:11px;color:rgba(148,163,184,.7);margin-top:2px;">कार्यक्रम</div>
      </div>
    `;

    $("main-card").style.display="none";
    $("success-screen").style.display="block";

  }catch(err){
    showStatus("❌ "+(err.message||"Error"), true);
    btn.disabled=false;
    setBtnText(oldText);
    $("upload-progress-wrap").style.display="none";
  }
});

function resetForm(){
  $("f").reset();
  clearAllPhotos();
  showStatus("","");
  $("upload-progress-wrap").style.display="none";
  $("upload-progress-bar").style.width="0%";
  $("success-screen").style.display="none";
  $("main-card").style.display="block";
  initDistrictCascade && initDistrictCascade();
  setupLevelLock && setupLevelLock();
  window.scrollTo({top:0, behavior:"smooth"});
}

// ═══════════════════════════════════
//  INIT
// ═══════════════════════════════════
async function initAll(){
  initDistrictCascade();
  setupLevelLock();

  // Set today as default date
  const today=new Date().toISOString().split("T")[0];
  const dateEl=$("tour_date"); if(dateEl&&!dateEl.value) dateEl.value=today;

  // Load branding
  const remoteCfg=await loadRemoteConfig(FORM_TYPE);
  applyBrandingFromConfig(remoteCfg, FORM_TYPE, "जिला अध्यक्ष जी का प्रवास", "कार्यक्रम पंजीयन", "", "default-icon");

  // Admin Console iframe preview bridge
  try{
    window.__EL_PREVIEW_FALLBACKS={
      title: ($("org-name")?.textContent||"").trim(),
      subtitle: ($("org-subtitle")?.textContent||"").trim(),
      tagline: ($("org-tagline")?.textContent||"").trim(),
      iconId: "default-icon"
    };
  }catch(e){}

  // Live preview message listener (from admin console)
  window.addEventListener("message",(ev)=>{
    const d=ev&&ev.data;
    if(!d||typeof d!=="object"||d.type!=="EL_PREVIEW_SETTINGS") return;
    applyBrandingFromConfig(d.payload||{}, FORM_TYPE, "", "", "", "default-icon");
  });
  try{
    if(window.parent&&window.parent!==window)
      window.parent.postMessage({type:"EL_PREVIEW_READY",cid:cidParam,form_type:FORM_TYPE},"*");
  }catch(e){}
}
document.addEventListener("DOMContentLoaded", initAll);
