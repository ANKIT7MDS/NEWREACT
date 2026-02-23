// ── Timeline Grouping Patch ──
let globalTimelineGroups = [];
function buildTimelineGroups(timelineArr) {
  const timeline = Array.isArray(timelineArr) ? timelineArr : [];
  const map = new Map();
  for (const it of timeline) {
    if (!it||typeof it!=='object') continue;
    const eid = (it.event_id||it.eventId||it.event_key||it.eventKey||it.entry_id||it.entryId||'').toString().trim();
    const gid = eid||(it.entry_id||it.entryId||'').toString().trim()||Math.random().toString(36).slice(2);
    if (!map.has(gid)) { map.set(gid,{group_id:gid,event_id:eid||gid,form_type:it.form_type||it.ft||'unknown',created_at:it.created_at||'0',created_at_iso:it.created_at_iso||'',with_label:it.with_label||'',face_count:it.face_count||0,district:it.district||(it.data||{}).district||'',vidhansabha:it.vidhansabha||(it.data||{}).vidhansabha||'',mandal:it.mandal||(it.data||{}).mandal||'',items:[it]}); }
    else { const g=map.get(gid); g.items.push(it); const ca=Number(it.created_at||0),ga=Number(g.created_at||0); if (ca>ga){g.created_at=it.created_at||g.created_at;g.created_at_iso=it.created_at_iso||g.created_at_iso;g.district=it.district||g.district;g.vidhansabha=it.vidhansabha||g.vidhansabha;g.mandal=it.mandal||g.mandal;g.form_type=it.form_type||it.ft||g.form_type;} }
  }
  const groups = Array.from(map.values()); groups.sort((a,b)=>Number(b.created_at||0)-Number(a.created_at||0)); return groups;
}
function renderTimelineGroups(groups) {
  const grid=document.getElementById("viewTimeline"); if(!grid)return; grid.innerHTML="";
  if(!Array.isArray(groups)||groups.length===0){grid.innerHTML='<div class="text-center py-16 text-sm font-bold tracking-widest uppercase text-slate-500 bg-white/5 rounded-3xl border border-white/5">No timeline entries.</div>';return;}
  const repItems=groups.map(g=>{const rep=(g.items&&g.items[0])?g.items[0]:{};return Object.assign({},rep,{_groupPhotos:g.items,_itemCount:g.items.length});});
  // Use renderTimeline directly since _renderTimelineMain is not defined
  if(typeof window.renderTimeline==='function'){
    window.renderTimeline(repItems, window._globalPhotoMap||window.globalPhotoMap||new Map());
  } else if(typeof window._renderTimelineMain==='function'){
    window._renderTimelineMain(repItems,window._globalPhotoMap||new Map());
  }
}
function applyFilter() {
  const groups=Array.isArray(globalTimelineGroups)?globalTimelineGroups:[];
  if(window.currentFilter==='all'){renderTimelineGroups(groups);return;}
  const filtered=groups.filter(g=>{const ft=(g.form_type||'').toString();return ft===window.currentFilter;});
  renderTimelineGroups(filtered);
}
(function patchSearchSubmitHook() {
  const _orig=window.renderPhotos;
  window.renderPhotos=function(photoUrls,timeline){
    try{globalTimelineGroups=buildTimelineGroups(window.globalTimelineData||timeline||[]);const scoreEl=document.getElementById("scoreVal");const sim=scoreEl?Number(scoreEl.textContent.replace('%','')||0).toFixed(0):'0';}catch(e){console.warn('timeline grouping patch failed',e);}
    return _orig?_orig(photoUrls,timeline):undefined;
  };
})();
