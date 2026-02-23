// ═══════════════════════════════
// CONFIG
// ═══════════════════════════════
const API_ID  = "vxid0yoovj";
const REGION  = "ap-south-1";
const BASE    = `https://${API_ID}.execute-api.${REGION}.amazonaws.com/prod`;
const FTYPE   = "party_attendance";
const SURL    = "political-search.html";

const _qs = k => { try { return new URLSearchParams(location.search).get(k)||""; } catch(e){return "";} };
const _$  = id => document.getElementById(id);
const DBG = _qs("debug")==="1";

const TOK = _qs("token");
let   CID = (_qs("cid")||_qs("collection_id")).trim();

function isPub(){ return !!TOK; }

// ═══════════════════════════════
// STATE
// ═══════════════════════════════
let camFile=null, searchResp=null;
let entryId=null, finalTok=null, upUrl=null, s3k=null, faceS3k=null;
let facingMode="user", mobTimer=null, remoteCfg=null;

// ═══════════════════════════════
// API
// ═══════════════════════════════
async function api(action, payload){
  const r = await fetch(`${BASE}/political/forms`,{
    method:"POST",cache:"no-store",
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify({action, payload:payload||{}})
  });
  const txt = await r.text();
  let d={}; try{d=JSON.parse(txt);}catch(e){d={message:txt};}
  if(!r.ok) throw new Error(d.message||d.error||`HTTP ${r.status}`);
  return d;
}
async function sha256(file){
  const b=await file.arrayBuffer();
  const h=await crypto.subtle.digest("SHA-256",b);
  return [...new Uint8Array(h)].map(x=>x.toString(16).padStart(2,"0")).join("");
}

// ═══════════════════════════════
// RESOLVE CID FROM TOKEN
// ═══════════════════════════════
async function resolveCid(){
  if(CID||!TOK) return;
  try{
    const r = await api("public_get_config",{token:TOK, form_type:FTYPE});
    const c = r.collection_id||r.cid||
      (r.config&&(r.config.collection_id||r.config.cid))||
      (r.settings&&(r.settings.collection_id||r.settings.cid))||"";
    if(c){ CID=c.trim(); if(DBG) console.log("✅ CID:",CID); }
  }catch(e){ if(DBG) console.warn("resolveCid fail",e); }
}

// ═══════════════════════════════
// BRANDING
// ═══════════════════════════════
async function loadBranding(){
  try{
    const payload = TOK ? {token:TOK,form_type:FTYPE} : {collection_id:CID,form_type:FTYPE};
    const action  = TOK ? "public_get_config" : "admin_get_config";
    const res = await api(action, payload);

    // Extract CID if missing
    if(!CID){
      const c=res.collection_id||res.cid||
        (res.config&&(res.config.collection_id||res.config.cid))||
        (res.settings&&(res.settings.collection_id||res.settings.cid))||"";
      if(c) CID=c.trim();
    }

    const cfg = res.config||res.settings||res.data||res;
    remoteCfg=cfg;

    const forms=cfg.forms||{}; const ft=forms[FTYPE]||forms["party_attendance"]||{};
    const def=cfg.defaults||cfg.branding||{}; const gl=cfg.global||{};

    const title=ft.title||def.title||gl.title||"";
    const sub=ft.subtitle||def.subtitle||"";
    const logo=(ft.branding&&ft.branding.logo&&ft.branding.logo.url)||(def.logo_url)||"";
    const hdr=ft.header_url||"";
    const c1=(ft.branding&&ft.branding.color1)||(def.color1)||"";
    const c2=(ft.branding&&ft.branding.color2)||(def.color2)||"";
    const foot=gl.tagline||"Powered by EventLens";

    if(title) _$("org-name").textContent=title;
    if(sub) _$("org-sub").textContent=sub;
    _$("footer-cam").textContent=foot; _$("footer-form").textContent=foot;
    if(c1) document.documentElement.style.setProperty("--o1",c1);
    if(c2) document.documentElement.style.setProperty("--o2",c2);
    if(logo){ _$("logo-img").src=logo; _$("logo-img").style.display="block"; _$("default-icon").style.display="none"; }
    if(hdr){
      _$("hdr-cam-img").src=hdr; _$("hdr-cam-img-wrap").style.display="block";
      _$("form-hdr-img").src=hdr; _$("form-hdr-img-wrap").style.display="block";
    }

    // Fill program names from config
    fillProgramNames(cfg);
  }catch(e){ if(DBG) console.warn("branding fail",e); }
}

function fillProgramNames(cfg){
  const sel=_$("f-program"); if(!sel) return;
  const forms=cfg.forms||{}; const ft=forms[FTYPE]||forms["party_attendance"]||{};
  const programs = ft.programs || ft.program_names || ft.program_list ||
    (cfg.global && cfg.global.programs) || [];
  if(programs && programs.length){
    sel.innerHTML='<option value="">— कार्यक्रम चुनें —</option>';
    programs.forEach(p=>{
      const o=document.createElement("option");
      o.value=typeof p==="string"?p:(p.value||p.name||p);
      o.textContent=typeof p==="string"?p:(p.label||p.name||p);
      sel.appendChild(o);
    });
  }
}

// ═══════════════════════════════
// CAMERA
// ═══════════════════════════════
async function startCam(mode="user"){
  facingMode=mode;
  setChip("idle","कैमरा खुल रहा है...");
  try{
    const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:mode,width:{ideal:720},height:{ideal:720}}});
    _$("cam-video").srcObject=stream;
    _$("cam-video").onloadedmetadata=()=>{ _$("cam-video").play(); setChip("idle","चेहरा oval में रखें — 📸 दबाएं"); };
  }catch(e){
    _$("cam-box").innerHTML=`<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;padding:24px;gap:10px;"><i class="fa-solid fa-camera-slash" style="font-size:48px;color:rgba(234,88,12,.35);"></i><p style="font-size:13px;font-weight:700;color:#fff;">कैमरा उपलब्ध नहीं</p><p style="font-size:11px;color:var(--muted);">नीचे से गैलरी से फोटो चुनें</p></div>`;
    _$("cap-btn").style.display="none";
  }
}
function flipCam(){
  const v=_$("cam-video"); if(v.srcObject) v.srcObject.getTracks().forEach(t=>t.stop());
  startCam(facingMode==="user"?"environment":"user");
}
function setChip(type,txt){
  _$("chip-txt").textContent=txt;
  const dot=_$("chip-dot"); dot.className="";
  const oval=_$("oval-el"); oval.className="";
  if(type==="scanning"){dot.className="s";oval.className="s";}
  else if(type==="match"){dot.className="m";oval.className="m";}
}
function setPill(html){
  const p=_$("proc-pill"); if(!html){p.style.display="none";p.innerHTML="";return;}
  p.style.display="block"; p.innerHTML=html;
}
function pill(icon,text,bg,cl){
  return `<div style="display:flex;align-items:center;gap:8px;padding:9px 14px;border-radius:11px;background:${bg};font-size:12px;font-weight:700;color:${cl};"><i class="${icon}"></i><span class="deva">${text}</span></div>`;
}

// ═══════════════════════════════
// CAPTURE
// ═══════════════════════════════
async function doCapture(){
  const v=_$("cam-video"),cnv=_$("cam-canvas");
  const w=v.videoWidth||640,h=v.videoHeight||640;
  cnv.width=w; cnv.height=h;
  const ctx=cnv.getContext("2d");
  if(facingMode==="user"){ctx.translate(w,0);ctx.scale(-1,1);}
  ctx.drawImage(v,0,0,w,h);
  if(v.srcObject) v.srcObject.getTracks().forEach(t=>t.stop());
  cnv.toBlob(async blob=>{
    const file=new File([blob],"selfie.jpg",{type:"image/jpeg"});
    camFile=file;
    _$("prev-img").src=URL.createObjectURL(blob);
    _$("cam-box").style.display="none";
    _$("prev-box").style.display="block";
    _$("cam-hint").style.display="none";
    await runMatch(file);
  },"image/jpeg",.88);
}
async function galUpload(e){
  const file=e.target.files&&e.target.files[0]; if(!file) return;
  camFile=file;
  _$("prev-img").src=URL.createObjectURL(file);
  _$("cam-box").style.display="none";
  _$("prev-box").style.display="block";
  _$("cam-hint").style.display="none";
  await runMatch(file);
}
function doRetake(){
  camFile=null; searchResp=null; entryId=null; finalTok=null; upUrl=null; s3k=null; faceS3k=null;
  _$("prev-box").style.display="none";
  _$("cam-box").style.display="block";
  _$("cam-hint").style.display="block";
  _$("proceed-wrap").style.display="none";
  setPill("");
  setChip("idle","चेहरा oval में रखें — 📸 दबाएं");
  startCam(facingMode);
}

// ═══════════════════════════════
// FACE MATCH
// ═══════════════════════════════
async function runMatch(file){
  setChip("scanning","पहचाना जा रहा है...");
  setPill(pill("fa-solid fa-circle-notch spin","चेहरा पहचाना जा रहा है...","rgba(234,88,12,.1)","var(--o3)"));
  try{
    if(!CID && TOK) await resolveCid();
    const sha=await sha256(file);
    const cp={form_type:FTYPE,sha256:sha,file_name:"selfie.jpg",mime_type:"image/jpeg",payload:{}};
    if(TOK) cp.token=TOK;
    if(CID) cp.collection_id=CID;
    if(DBG) console.log("📤 create payload:",JSON.stringify(cp));
    const cr=await api(isPub()?"public_create_entry":"create_entry",cp);
    entryId=cr.entry_id; finalTok=cr.finalize_token; upUrl=cr.upload_url;
    s3k=cr.s3_key; faceS3k=cr.s3_key;
    if(DBG) console.log("📥 create resp:",JSON.stringify(cr));
    if(upUrl&&!cr.duplicate) await fetch(upUrl,{method:"PUT",body:file,headers:{"Content-Type":"image/jpeg"}});

    const sp={s3_key:s3k,days:730};
    if(TOK) sp.token=TOK;
    if(CID) sp.collection_id=CID;
    const sr=await fetch(`${BASE}/political/search`,{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"public_search",payload:sp})});
    const sd=await sr.json();
    if(DBG) console.log("🟢 SEARCH RESPONSE:",JSON.stringify(sd));

    if(sd.message==="OK"&&(sd.face_id||sd.matched)){
      searchResp=sd; onMatch(sd);
    }else{ onNoMatch(); }
  }catch(err){
    if(DBG) console.error("Match error:",err);
    setChip("idle","Error — फिर try करें");
    setPill(pill("fa-solid fa-triangle-exclamation",err.message||"Server Error","rgba(239,68,68,.1)","#f87171"));
    _$("proceed-wrap").style.display="block";
    _$("proceed-msg").textContent="Error — फिर भी फॉर्म भरें";
  }
}
function onMatch(sd){
  setChip("match",`✅ पहचाना गया! ${Math.round(sd.similarity||0)}%`);
  setPill(pill("fa-solid fa-user-check",`मैच मिला — ${Math.round(sd.similarity||0)}%`,"rgba(96,165,250,.1)","#7db4f8"));
  openPopup(sd);
}
function onNoMatch(){
  setChip("idle","नया Visitor");
  setPill(pill("fa-solid fa-user-plus","पहचाना नहीं गया — नया visitor","rgba(16,185,129,.1)","#34d399"));
  _$("proceed-wrap").style.display="block";
  _$("proceed-msg").textContent="पहचाना नहीं गया — विवरण भरें";
}

// ═══════════════════════════════
// EXTRACT PROFILE — searches all possible locations
// ═══════════════════════════════
function extractProfile(sd){
  if(!sd) return {};
  if(DBG) console.log("🔎 extractProfile from:",JSON.stringify(sd));
  const cands=[];
  if(sd.profile) cands.push(sd.profile);
  if(sd.identity) cands.push(sd.identity);
  if(sd.data) cands.push(sd.data);
  const evs=sd.events||sd.timeline||[];
  // Prioritize party_attendance events
  [...evs].sort((a,b)=>{
    const at=(a.form_type||"").includes("attendance")?0:1;
    const bt=(b.form_type||"").includes("attendance")?0:1;
    return at-bt;
  }).forEach(ev=>{ if(ev.data&&typeof ev.data==="object") cands.push(ev.data); if(ev.profile) cands.push(ev.profile); cands.push(ev); });
  cands.push(sd);
  const g=(obj,...keys)=>{ for(const k of keys){ if(!obj) continue; const v=obj[k]; if(v&&typeof v==="string"&&v.trim()) return v.trim(); } return ""; };
  const p={};
  for(const c of cands){
    if(!c||typeof c!=="object") continue;
    if(!p.name)    p.name    = g(c,"name","नाम","full_name","visitor_name","person_name");
    if(!p.mobile)  p.mobile  = g(c,"mobile","phone","mobile_no","मोबाइल","contact");
    if(!p.desig)   p.desig   = g(c,"designation","पद","post","role","position","desg");
    if(!p.dist)    p.dist    = g(c,"district","जिला","dist","district_name");
    if(!p.vidhan)  p.vidhan  = g(c,"vidhansabha","विधानसभा","vidhan_sabha","constituency");
    if(!p.mandal)  p.mandal  = g(c,"mandal","मंडल","mandal_name");
    if(!p.addr)    p.addr    = g(c,"address","पता","ward","booth","addr");
    if(!p.program) p.program = g(c,"program_name","कार्यक्रम","program","event_name");
  }
  if(DBG) console.log("✅ Extracted:",JSON.stringify(p));
  return p;
}

// ═══════════════════════════════
// MATCH POPUP
// ═══════════════════════════════
function openPopup(sd){
  const p=extractProfile(sd);
  _$("pp-name").textContent=p.name||"पहचाना गया";
  _$("pp-mob").textContent=p.mobile?`📱 ${p.mobile}`:"";
  _$("pp-loc").textContent=[p.dist,p.vidhan].filter(Boolean).join(" › ");
  _$("pp-sim").textContent=`${Math.round(sd.similarity||0)}%`;
  const evs=sd.events||sd.timeline||[];
  _$("pp-ev").textContent=evs.length;
  _$("pp-vi").textContent=evs.filter(e=>(e.form_type||"").includes("attendance")).length;
  _$("pp-ph").textContent=(sd.photo_urls||[]).length;
  const fl=[];
  if(p.name)    fl.push(`<div>• नाम: <b>${p.name}</b></div>`);
  if(p.mobile)  fl.push(`<div>• मोबाइल: <b>${p.mobile}</b></div>`);
  if(p.desig)   fl.push(`<div>• पद: <b>${p.desig}</b></div>`);
  if(p.dist)    fl.push(`<div>• जिला: <b>${p.dist}</b></div>`);
  if(p.vidhan)  fl.push(`<div>• विधानसभा: <b>${p.vidhan}</b></div>`);
  if(p.mandal)  fl.push(`<div>• मंडल: <b>${p.mandal}</b></div>`);
  if(fl.length){ _$("pp-fill-wrap").style.display="block"; _$("pp-fill-list").innerHTML=fl.join(""); }
  _$("popup-bg").classList.add("open");
}
function closePopup(){ _$("popup-bg").classList.remove("open"); }
function acceptMatch(){ closePopup(); if(searchResp) window._autofill=extractProfile(searchResp); gotoForm(); }
function skipMatch(){ closePopup(); window._autofill=null; gotoForm(); }

// ═══════════════════════════════
// FORM
// ═══════════════════════════════
function gotoForm(){
  _$("scr-cam").style.display="none";
  _$("scr-form").style.display="block";
  // Set today's date and current time
  const now=new Date();
  if(!_$("f-date").value) _$("f-date").value=now.toISOString().split("T")[0];
  if(!_$("f-time").value) _$("f-time").value=now.toTimeString().slice(0,5);
  initCascade();
  setupMobLookup();
  setTimeout(()=>{ if(window._autofill){ fillForm(window._autofill); window._autofill=null; } },200);
}
function goCam(){
  _$("scr-form").style.display="none";
  _$("scr-cam").style.display="block";
  startCam(facingMode);
}

function fillForm(p){
  if(!p) return;
  if(DBG) console.log("📝 fillForm:",JSON.stringify(p));
  if(p.name)    _$("f-name").value    = p.name;
  if(p.mobile)  _$("f-mobile").value  = p.mobile;
  if(p.desig)   _$("f-desig").value   = p.desig;
  // Try to select program if it matches
  if(p.program){
    const ps=_$("f-program");
    const found=[...ps.options].find(o=>o.value===p.program||o.textContent===p.program);
    if(found) ps.value=found.value;
  }
  const filled=[]; if(p.name) filled.push("नाम"); if(p.mobile) filled.push("मोबाइल");
  if(p.desig) filled.push("पद"); if(p.dist) filled.push("जिला");
  if(filled.length){
    _$("match-badge").style.display="block";
    _$("autofill-strip").style.display="flex";
    _$("autofill-txt").textContent=`Auto-fill: ${filled.join(", ")}${p.dist?" + Location":""}`;
  }
  fillLocation(p);
}

function fillLocation(p){
  const d=(p.dist||"").trim(),v=(p.vidhan||"").trim(),m=(p.mandal||"").trim();
  if(DBG) console.log("📍 fillLocation:",d,v,m);
  if(!d) return;
  const dSel=_$("f-dist");
  dSel.value=d; dSel.dispatchEvent(new Event("change"));
  if(v){
    setTimeout(()=>{
      const vSel=_$("f-vidhan"); vSel.value=v; vSel.dispatchEvent(new Event("change"));
      if(m){ setTimeout(()=>{ _$("f-mandal").value=m; },250); }
    },250);
  }
}

// ═══════════════════════════════
// CASCADE
// ═══════════════════════════════
function initCascade(){
  const d=_$("f-dist"),v=_$("f-vidhan"),m=_$("f-mandal");
  if(!d||d.options.length>2) return;
  d.innerHTML='<option value="">— जिला चुनें —</option>';
  Object.keys(DISTRICT_DATA).sort((a,b)=>a.localeCompare(b,"hi")).forEach(k=>{
    const o=document.createElement("option"); o.value=k; o.textContent=k; d.appendChild(o);
  });
  d.addEventListener("change",()=>{
    v.innerHTML='<option value="">— विधानसभा चुनें —</option>'; m.innerHTML='<option value="">— मंडल चुनें —</option>';
    v.disabled=!d.value; m.disabled=true;
    if(d.value) Object.keys(DISTRICT_DATA[d.value]||{}).sort((a,b)=>a.localeCompare(b,"hi")).forEach(k=>{
      const o=document.createElement("option"); o.value=k; o.textContent=k; v.appendChild(o);
    });
  });
  v.addEventListener("change",()=>{
    m.innerHTML='<option value="">— मंडल चुनें —</option>'; m.disabled=true;
    const ms=(DISTRICT_DATA[d.value]||{})[v.value]||[];
    if(ms.length){ m.disabled=false; ms.sort((a,b)=>a.localeCompare(b,"hi")).forEach(k=>{const o=document.createElement("option");o.value=k;o.textContent=k;m.appendChild(o);}); }
  });
}

// ═══════════════════════════════
// MOBILE LOOKUP
// ═══════════════════════════════
function setupMobLookup(){
  const mob=_$("f-mobile"); if(!mob||mob._ls) return; mob._ls=true;
  mob.addEventListener("input",()=>{
    clearTimeout(mobTimer); _$("mob-found").style.display="none";
    if((mob.value||"").trim().length===10) mobTimer=setTimeout(doMobLookup,700);
  });
}
async function doMobLookup(){
  const mobile=(_$("f-mobile").value||"").trim(); if(mobile.length!==10) return;
  _$("mob-spin").style.display="block";
  try{
    const pl={form_type:FTYPE,mobile};
    if(TOK) pl.token=TOK; if(CID) pl.collection_id=CID;
    const res=await api(isPub()?"public_lookup_mobile":"lookup_mobile",pl);
    if(DBG) console.log("📱 mob lookup:",JSON.stringify(res));
    const p=extractProfile({profile:res.profile,data:res.data,events:res.events,...res});
    if(p.name||p.dist){ fillForm(p); _$("mob-found").style.display="block"; }
  }catch(e){ if(DBG) console.warn("mob lookup fail",e); }
  finally{ _$("mob-spin").style.display="none"; }
}

// ═══════════════════════════════
// SUBMIT
// ═══════════════════════════════
async function doSubmit(e){
  e.preventDefault();
  if(!camFile){ showFStatus("❌ फोटो जरूरी है",true); return; }
  const btn=_$("submit-btn"); const old=btn.innerHTML;
  btn.disabled=true; btn.innerHTML='<i class="fa-solid fa-spinner spin"></i><span class="deva">सेव हो रहा है...</span>';
  showFStatus("",false);
  try{
    if(!CID) await resolveCid();
    if(!CID) throw new Error("Collection ID नहीं मिली — URL में ?cid= या ?token= जोड़ें");
    const fd={
      mobile:(_$("f-mobile").value||"").trim(),
      name:(_$("f-name").value||"").trim(),
      designation:(_$("f-desig").value||"").trim(),
      program_name:(_$("f-program").value||"").trim(),
      district:(_$("f-dist").value||"").trim(),
      vidhansabha:(_$("f-vidhan").value||"").trim(),
      mandal:(_$("f-mandal").value||"").trim(),
      attendance_date:(_$("f-date").value||"").trim(),
      attendance_time:(_$("f-time").value||"").trim(),
      remarks:(_$("f-remarks").value||"").trim(),
    };
    await doSave(fd, camFile);
    showSuccess(fd);
  }catch(err){ showFStatus("❌ "+(err.message||"Error"),true); btn.disabled=false; btn.innerHTML=old; }
}

async function doSave(formData, file){
  const sha=await sha256(file);
  if(!entryId||!finalTok){
    const cp={form_type:FTYPE,sha256:sha,file_name:"selfie.jpg",mime_type:"image/jpeg",payload:formData};
    if(TOK) cp.token=TOK; if(CID) cp.collection_id=CID;
    const cr=await api(isPub()?"public_create_entry":"create_entry",cp);
    entryId=cr.entry_id; finalTok=cr.finalize_token; upUrl=cr.upload_url; s3k=cr.s3_key;
    if(upUrl&&!cr.duplicate) await fetch(upUrl,{method:"PUT",body:file,headers:{"Content-Type":"image/jpeg"}});
  }else{
    // Update existing entry with form data
    const up={form_type:FTYPE,sha256:sha,file_name:"selfie.jpg",mime_type:"image/jpeg",payload:formData};
    if(TOK) up.token=TOK; if(CID) up.collection_id=CID;
    const ur=await api(isPub()?"public_create_entry":"create_entry",up);
    finalTok=ur.finalize_token; entryId=ur.entry_id;
    if(ur.upload_url&&!ur.duplicate) await fetch(ur.upload_url,{method:"PUT",body:file,headers:{"Content-Type":"image/jpeg"}});
  }
  await api(isPub()?"public_finalize_entry":"finalize_entry",{finalize_token:finalTok,entry_id:entryId});
}

function showFStatus(msg,isErr){
  const el=_$("f-status");
  if(!msg){el.style.display="none";return;}
  el.style.display="block";
  el.style.background=isErr?"rgba(239,68,68,.1)":"rgba(16,185,129,.1)";
  el.style.border=isErr?"1px solid rgba(239,68,68,.3)":"1px solid rgba(16,185,129,.3)";
  el.style.color=isErr?"#f87171":"#34d399";
  el.textContent=msg;
}

// ═══════════════════════════════
// SUCCESS
// ═══════════════════════════════
function showSuccess(fd){
  _$("scr-form").style.display="none";
  _$("scr-ok").style.display="block";
  _$("ok-msg").textContent=`${fd.name||"आपकी"} की उपस्थिति दर्ज हो गई।`;
}
function doNewEntry(){
  camFile=null; searchResp=null; entryId=null; finalTok=null; upUrl=null; s3k=null; faceS3k=null;
  window._autofill=null;
  _$("scr-ok").style.display="none";
  _$("scr-cam").style.display="block";
  if(_$("vform")) _$("vform").reset();
  _$("autofill-strip").style.display="none";
  _$("match-badge").style.display="none";
  _$("prev-box").style.display="none";
  _$("cam-box").style.display="block";
  _$("cam-hint").style.display="block";
  _$("proceed-wrap").style.display="none";
  _$("pp-fill-wrap").style.display="none";
  _$("pp-ev-wrap") && (_$("pp-ev-wrap").style.display="none");
  setPill("");
  startCam(facingMode);
}

window.addEventListener("offline",()=>_$("offline-banner").classList.add("on"));
window.addEventListener("online", ()=>_$("offline-banner").classList.remove("on"));



// ═══════════════════════════════
// INIT
// ═══════════════════════════════
(async()=>{
  await loadBranding();
  await startCam("user");
})();
