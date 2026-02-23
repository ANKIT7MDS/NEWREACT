(() => {
  const API_ID = "vxid0yoovj";
  const REGION = "ap-south-1";
  const BASE_URL = `https://${API_ID}.execute-api.${REGION}.amazonaws.com/prod`;
  const apiKey = "";

  const qs = new URLSearchParams(window.location.search);
  const token = qs.get("token") || "";
  let resolvedCid = qs.get("cid") || qs.get("collection_id") || ""; 

  let galleryImages = [];
  let currentGalleryIndex = 0;
  let globalTimelineData = [];
  let globalPhotoMap = new Map();
  let currentFilter = 'all';
  let pendingSearchRes = null;

  const el = {
    selfieInput: document.getElementById("selfieInput"),
    preview: document.getElementById("preview"),
    statusBox: document.getElementById("statusBox"),
    emptyState: document.getElementById("emptyState"),
    statsDashboard: document.getElementById("statsDashboard"),
    resultsContainer: document.getElementById("resultsContainer"),
    skeletonLoader: document.getElementById("skeletonLoader"),
    scoreVal: document.getElementById("scoreVal"),
    scoreBar: document.getElementById("scoreBar"),
    eventCountVal: document.getElementById("eventCountVal"),
    photoCountVal: document.getElementById("photoCountVal"),
    btnTabTimeline: document.getElementById("btnTabTimeline"),
    btnTabPhotos: document.getElementById("btnTabPhotos"),
    viewTimeline: document.getElementById("viewTimeline"),
    viewPhotos: document.getElementById("viewPhotos"),
    photosGrid: document.getElementById("photosGrid"),
    timelineFilters: document.getElementById("timelineFilters"),
    searchBtn: document.getElementById("searchBtn"),
    copySummaryBtn: document.getElementById("copySummaryBtn"),
    copySummaryBtnMobile: document.getElementById("copySummaryBtnMobile"),
    btnAiReport: document.getElementById("btnAiReport"),
    btnAiReportTimeline: document.getElementById("btnAiReportTimeline"),
    step1Card: document.getElementById("step1Card"),
    step2Card: document.getElementById("step2Card"),
    uploadInput: document.getElementById("uploadInput"),
    matchTitle: document.getElementById("matchTitle"),
    matchSubtitle: document.getElementById("matchSubtitle"),
    matchPills: document.getElementById("matchPills"),
    confirmBtn: document.getElementById("confirmBtn"),
    newSearchBtn: document.getElementById("newSearchBtn"),
    nameInput: document.getElementById("nameInput"),
    mobileInput: document.getElementById("mobileInput"),
    mobileError: document.getElementById("mobileError"),
    btnAllSlideshow: document.getElementById("btnAllSlideshow"),
    similarityText: document.getElementById("similarityText"),
    timelineCount: document.getElementById("timelineCount"),
    photoCount: document.getElementById("photoCount"),
  };

  function setStep(n) {
    const nums = [document.getElementById("step1Num"), document.getElementById("step2Num"), document.getElementById("step3Num")];
    const lines = [document.getElementById("stepLine1"), document.getElementById("stepLine2")];
    const labels = [null, document.getElementById("step2Label"), document.getElementById("step3Label")];
    nums.forEach((el, i) => {
      if (i + 1 < n) { el.className = "step-num done"; el.innerHTML = '<i class="fa-solid fa-check text-sm"></i>'; }
      else if (i + 1 === n) { el.className = "step-num active"; el.textContent = i + 1; }
      else { el.className = "step-num pending"; el.textContent = i + 1; }
    });
    lines.forEach((el, i) => {
      if (el) el.className = "step-line" + (i + 1 < n ? " done" : "");
    });
    labels.forEach((el, i) => {
      if (!el) return;
      el.style.color = (i + 1 <= n) ? "#fff" : "#64748b";
    });
  }

  function validateStep2() {
    let ok = true;
    const name = el.nameInput.value.trim();
    const mobile = el.mobileInput.value.trim();
    if (!name) { el.nameInput.classList.add("has-error"); ok = false; } else { el.nameInput.classList.remove("has-error"); }
    if (!mobile || !/^\d{10}$/.test(mobile)) {
      el.mobileInput.classList.add("has-error");
      el.mobileError.classList.remove("hidden");
      ok = false;
    } else { el.mobileInput.classList.remove("has-error"); el.mobileError.classList.add("hidden"); }
    return ok;
  }

  el.nameInput && el.nameInput.addEventListener("input", () => el.nameInput.classList.remove("has-error"));
  el.mobileInput && el.mobileInput.addEventListener("input", () => { el.mobileInput.classList.remove("has-error"); el.mobileError.classList.add("hidden"); });

  if (el.newSearchBtn) {
    el.newSearchBtn.addEventListener("click", () => {
      el.step2Card.classList.add("hidden");
      el.step1Card.classList.remove("hidden");
      el.statsDashboard.classList.add("hidden");
      el.resultsContainer.classList.add("hidden");
      el.emptyState.classList.remove("hidden");
      el.skeletonLoader.classList.add("hidden");
      if (el.selfieInput) { el.selfieInput.value = ""; previewImage(el.selfieInput); }
      if (el.nameInput) el.nameInput.value = "";
      if (el.mobileInput) el.mobileInput.value = "";
      pendingSearchRes = null;
      setStep(1);
    });
  }

  // New search button visible after results
  const newSearchFromResults = document.getElementById('newSearchFromResults');
  if (newSearchFromResults) {
    newSearchFromResults.addEventListener('click', () => {
      el.step1Card.classList.remove("hidden");
      el.step2Card.classList.add("hidden");
      el.statsDashboard.classList.add("hidden");
      el.resultsContainer.classList.add("hidden");
      el.emptyState.classList.remove("hidden");
      el.skeletonLoader.classList.add("hidden");
      if (el.selfieInput) { el.selfieInput.value = ""; previewImage(el.selfieInput); }
      if (el.nameInput) el.nameInput.value = "";
      if (el.mobileInput) el.mobileInput.value = "";
      pendingSearchRes = null;
      setStep(1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  function switchTab(tab) {
    const tActive = "tab-btn tab-active flex-shrink-0 px-4 py-3 text-xs gap-2 whitespace-nowrap";
    const tInactive = "tab-btn flex-shrink-0 px-4 py-3 text-xs gap-2 whitespace-nowrap";
    if (tab === 'timeline') {
      el.viewTimeline.classList.remove('hidden');
      if (el.timelineFilters) { el.timelineFilters.classList.remove('hidden'); el.timelineFilters.classList.add('flex'); }
      el.viewPhotos.classList.add('hidden');
      if (el.btnTabTimeline) el.btnTabTimeline.className = tActive;
      if (el.btnTabPhotos) el.btnTabPhotos.className = tInactive;
      // Sync globalPhotoMap to window so renderTimelineGroups can use it
      window._globalPhotoMap = globalPhotoMap;
      window.globalPhotoMap = globalPhotoMap;
    } else {
      el.viewTimeline.classList.add('hidden');
      if (el.timelineFilters) { el.timelineFilters.classList.add('hidden'); el.timelineFilters.classList.remove('flex'); }
      el.viewPhotos.classList.remove('hidden');
      if (el.btnTabTimeline) el.btnTabTimeline.className = tInactive;
      if (el.btnTabPhotos) el.btnTabPhotos.className = tActive;
    }
  }
  if (el.btnTabTimeline) el.btnTabTimeline.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    switchTab('timeline');
  });
  if (el.btnTabPhotos) el.btnTabPhotos.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    switchTab('photos');
  });

  function initFilters() {
    const btns = el.timelineFilters.querySelectorAll('.filter-btn');
    btns.forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        btns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentFilter = btn.dataset.filter;
        window.currentFilter = currentFilter;
        applyFilter();
      });
    });
    const fromEl = document.getElementById("tlFromDate");
    const toEl = document.getElementById("tlToDate");
    if (fromEl) fromEl.addEventListener("change", applyFilter);
    if (toEl) toEl.addEventListener("change", applyFilter);
    const dlBtn = document.getElementById("btnDownloadTimeline");
    if (dlBtn) dlBtn.addEventListener("click", downloadTimelineHtml);
  }
  function applyFilter() {
    if (!globalTimelineData.length) return;
    if (window.currentFilter !== undefined) currentFilter = window.currentFilter;
    let filtered = globalTimelineData;
    if (currentFilter !== 'all') {
      filtered = filtered.filter(item => {
        const type = (item.form_type || item.ft || "").toString().toLowerCase().trim();
        const target = currentFilter.toLowerCase().trim();
        return type === target || type.replace('_form','') === target.replace('_form','') || type.includes(target.replace('_form',''));
      });
    }
    const fromEl = document.getElementById("tlFromDate");
    const toEl = document.getElementById("tlToDate");
    if (fromEl && fromEl.value) {
      const fromMs = new Date(fromEl.value + "T00:00:00").getTime();
      filtered = filtered.filter(item => {
        const ms = new Date(item.created_at_iso || item.created_at || 0).getTime();
        return ms >= fromMs;
      });
    }
    if (toEl && toEl.value) {
      const toMs = new Date(toEl.value + "T23:59:59").getTime();
      filtered = filtered.filter(item => {
        const ms = new Date(item.created_at_iso || item.created_at || 0).getTime();
        return ms <= toMs;
      });
    }
    renderTimeline(filtered, globalPhotoMap);
  }

  function downloadTimelineHtml() {
    if (!globalTimelineData.length) return;
    const name = (document.getElementById("nameInput") || {}).value || "कार्यकर्ता";
    const rows = globalTimelineData.map(item => {
      const ft = item.form_type || "";
      const d = item.data || {};
      const date = item.created_at_iso ? item.created_at_iso.slice(0,10) : "";
      const prog = d.program_name || d.program_type || ft;
      const dist = d.district || "";
      const vidhan = d.vidhansabha || "";
      return `<tr style="border-bottom:1px solid #e2e8f0"><td style="padding:6px 10px">${date}</td><td style="padding:6px 10px">${ft}</td><td style="padding:6px 10px">${prog}</td><td style="padding:6px 10px">${dist}</td><td style="padding:6px 10px">${vidhan}</td></tr>`;
    }).join("");
    const html = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + name + ' - Timeline<\/title>' + '<style>body{font-family:sans-serif;padding:20px;color:#1e293b}h2{color:#f97316}table{width:100%;border-collapse:collapse}' + 'th{background:#f97316;color:white;padding:8px 10px;text-align:left}tr:nth-child(even){background:#f8fafc}@media print{body{padding:0}}<\/style><\/head>' + '<body><h2>📋 ' + name + ' — Activity Timeline<\/h2>' + '<p style="color:#64748b">Total Events: ' + globalTimelineData.length + ' | Generated: ' + new Date().toLocaleDateString("hi-IN") + '<\/p>' + '<table><tr><th>दिनांक<\/th><th>Form Type<\/th><th>कार्यक्रम<\/th><th>जिला<\/th><th>विधानसभा<\/th><\/tr>' + rows + '<\/table><\/body><\/html>';
    const blob = new Blob([html], {type:"text/html"});
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${name}_timeline.html`;
    a.click();
  }

  function doCopy() {
    const score = el.scoreVal.textContent, events = el.eventCountVal.textContent, photos = el.photoCountVal.textContent;
    const text = `*EventLens Search Result*\nSimilarity: ${score}\nEvents Found: ${events}\nPhotos Found: ${photos}\n\nGenerated by EventLens AI`;
    navigator.clipboard.writeText(text).then(() => {
      [el.copySummaryBtn, el.copySummaryBtnMobile].forEach(b => { if (!b) return; const o = b.innerHTML; b.innerHTML = '<i class="fa-solid fa-check mr-2"></i> Copied!'; setTimeout(() => b.innerHTML = o, 2000); });
      if (typeof showToast === 'function') showToast('Report copied to clipboard!', 'success');
    });
  }
  if (el.copySummaryBtn) el.copySummaryBtn.addEventListener('click', doCopy);
  if (el.copySummaryBtnMobile) el.copySummaryBtnMobile.addEventListener('click', doCopy);

  const modal = (() => {
    const wrap = document.getElementById("detailModal"), backdrop = document.getElementById("modalBackdrop"),
          panel = document.getElementById("modalPanel"), titleEl = document.getElementById("detailModalTitle"),
          bodyEl = document.getElementById("detailModalBody"), closeBtn = document.getElementById("detailModalClose"),
          controls = document.getElementById("carouselControls"), prevBtn = document.getElementById("prevBtn"), nextBtn = document.getElementById("nextBtn");
    function open(title, bodyNode, isGallery = false) {
      titleEl.textContent = title || "Details"; bodyEl.innerHTML = "";
      if (bodyNode) bodyEl.appendChild(bodyNode);
      if (isGallery && galleryImages.length > 1) controls.classList.remove("hidden"); else controls.classList.add("hidden");
      wrap.classList.remove("hidden");
      requestAnimationFrame(() => { backdrop.classList.remove("opacity-0"); panel.classList.remove("opacity-0","scale-95"); panel.classList.add("opacity-100","scale-100"); });
      document.body.classList.add("overflow-hidden");
    }
    function close() {
      backdrop.classList.add("opacity-0"); panel.classList.remove("opacity-100","scale-100"); panel.classList.add("opacity-0","scale-95");
      setTimeout(() => { wrap.classList.add("hidden"); document.body.classList.remove("overflow-hidden"); }, 300);
    }
    function showGalleryImage(index) {
      if (index < 0) index = galleryImages.length - 1;
      if (index >= galleryImages.length) index = 0;
      currentGalleryIndex = index;
      const item = galleryImages[index];
      titleEl.textContent = `${item.title} (${index+1}/${galleryImages.length})`;
      const body = document.createElement("div"); body.className = "h-full flex flex-col"; body.style.background = "transparent";
      const imgCont = document.createElement("div"); imgCont.className = "flex-1 flex items-center justify-center p-6";
      const img = document.createElement("img"); img.src = item.url; img.className = "max-w-full max-h-full object-contain rounded-2xl shadow-2xl"; imgCont.appendChild(img);
      const actions = document.createElement("div"); actions.className = "p-6 flex justify-between items-center bg-black/50 border-t border-white/10 backdrop-blur-xl";
      const dlBtn = document.createElement("a"); dlBtn.href = item.url; dlBtn.download = `event_photo_${index}.jpg`; dlBtn.className = "px-6 py-3 rounded-2xl text-sm font-bold uppercase tracking-widest flex items-center gap-3 text-navy-950 bg-gold-400 hover:bg-gold-300 transition-all shadow-[0_0_20px_rgba(212,160,23,0.4)]"; dlBtn.innerHTML = '<i class="fa-solid fa-download"></i> Download'; actions.appendChild(dlBtn);
      body.appendChild(imgCont); body.appendChild(actions); bodyEl.innerHTML = ""; bodyEl.appendChild(body);
    }
    closeBtn.addEventListener("click", close);
    backdrop.addEventListener("click", e => { if (e.target === backdrop) close(); });
    prevBtn.addEventListener("click", e => { e.stopPropagation(); showGalleryImage(currentGalleryIndex - 1); });
    nextBtn.addEventListener("click", e => { e.stopPropagation(); showGalleryImage(currentGalleryIndex + 1); });
    document.addEventListener('keydown', e => {
      if (wrap.classList.contains('hidden')) return;
      if (e.key === 'ArrowLeft') showGalleryImage(currentGalleryIndex - 1);
      if (e.key === 'ArrowRight') showGalleryImage(currentGalleryIndex + 1);
      if (e.key === 'Escape') close();
    });
    return { open, close, showGalleryImage };
  })();

  function isNonEmpty(v) { return v !== null && v !== undefined && String(v).trim() !== ""; }
  function escapeHtml(s) { if (s === null || s === undefined) return ""; return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;"); }
  function prettyIso(iso) { if (!isNonEmpty(iso)) return ""; const d = new Date(iso); return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); }
  function setStatus(msg, type = "info") {
    if (!el.statusBox) return;
    if (msg) {
      el.statusBox.classList.remove("hidden");
      const colors = { error: 'bg-red-500/10 border-red-500/30 text-red-400', success: 'bg-teal-400/10 border-teal-400/30 text-teal-400', loading: 'bg-gold-400/10 border-gold-400/30 text-gold-400' };
      const style = colors[type] || 'bg-white/5 border-white/10 text-slate-300';
      el.statusBox.innerHTML = `<div class="inline-flex items-center gap-3 px-6 py-3 rounded-2xl text-sm font-bold border ${style} backdrop-blur-md shadow-xl">${type==='loading'?'<i class="fa-solid fa-circle-notch fa-spin"></i>':''}${escapeHtml(msg)}</div>`;
      // Show toast for error/success
      if (typeof showToast === 'function') {
        if (type === 'error' && msg) showToast(msg, 'error');
        else if (type === 'success' && msg) showToast(msg, 'success');
      }
    } else {
      el.statusBox.classList.add("hidden");
      el.statusBox.innerHTML = "";
    }
  }

  function updateDashboard(sim, events, photos) {
    el.emptyState.classList.add("hidden");
    el.skeletonLoader.classList.add("hidden");
    el.statsDashboard.classList.remove("hidden");
    el.resultsContainer.classList.remove("hidden");
    el.copySummaryBtn && el.copySummaryBtn.classList.remove("hidden");
    el.copySummaryBtn && el.copySummaryBtn.classList.add("flex");
    initFilters();
    const simNum = Number(sim);
    el.scoreVal.textContent = `${simNum.toFixed(0)}%`;
    el.scoreBar.style.width = `${Math.min(simNum,100)}%`;
    el.scoreBar.style.background = simNum > 80 ? 'linear-gradient(90deg,#2AB89C,#3ECFB2)' : simNum > 50 ? 'linear-gradient(90deg,#D4A017,#EFC24A)' : 'linear-gradient(90deg,#C41E37,#E63950)';
    // Animated counters
    if (typeof animateCounter === 'function') {
      animateCounter(el.eventCountVal, String(events));
      animateCounter(el.photoCountVal, String(photos));
    } else {
      el.eventCountVal.textContent = events;
      el.photoCountVal.textContent = photos;
    }
    // Arc charts
    if (typeof updateArc === 'function') {
      updateArc('arcMatch', simNum);
      updateArc('arcEvents', Math.min((parseInt(events)||0)/50*100, 100));
      updateArc('arcPhotos', Math.min((parseInt(photos)||0)/100*100, 100));
    }
    // Profile hero
    const nameVal = el.nameInput?.value || '';
    const mobileVal = el.mobileInput?.value || '';
    if (nameVal && typeof updateProfileHero === 'function') updateProfileHero(nameVal, mobileVal, '');
    // Filter count badges
    updateFilterCounts(window.globalTimelineData || []);
    setStep(3);
    // Toast on success
  }

  function updateFilterCounts(timeline) {
    const tl = Array.isArray(timeline) ? timeline : [];
    const counts = { all: tl.length, visitor_form: 0, president_tour_form: 0, party_attendance: 0, mandal_reporting_form: 0 };
    tl.forEach(item => {
      const ft = (item.form_type || item.ft || '').toString().toLowerCase();
      if (ft === 'visitor_form' || ft.includes('visitor')) counts.visitor_form++;
      if (ft === 'president_tour_form' || ft.includes('president') || ft.includes('tour')) counts.president_tour_form++;
      if (ft === 'party_attendance' || ft.includes('attendance')) counts.party_attendance++;
      if (ft === 'mandal_reporting_form' || ft === 'mandal_reporting' || ft.includes('mandal')) counts.mandal_reporting_form++;
    });
    const idMap = { all: 'countAll', visitor_form: 'countVisitor', president_tour_form: 'countTour', party_attendance: 'countAttendance', mandal_reporting_form: 'countMandal' };
    Object.entries(idMap).forEach(([key, id]) => {
      const el2 = document.getElementById(id);
      if (el2) el2.textContent = counts[key] || 0;
    });
  }

  function get(obj, key, fallback = "") { if (!obj) return fallback; const v = obj[key]; return isNonEmpty(v) ? v : fallback; }
  function getFormTypeLabel(ft) {
    const map = {
      president_tour_form: "जिला अध्यक्ष जी का प्रवास कार्यक्रम",
      mandal_reporting: "मंडल कार्यक्रम",
      mandal_reporting_form: "मंडल कार्यक्रम",
      visitor_form: "कार्यालय आगन्तुक",
      party_attendance: "कार्यक्रम उपस्थिति",
      coordinator_entry: "समन्वयक प्रविष्टि",
      coordinator_form: "समन्वयक प्रविष्टि",
    };
    return map[ft] || (ft ? ft.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : "कार्यक्रम");
  }

  function buildEventSummary(item) {
    const form = get(item,"form_type",""), data = item.data || {};
    const district = get(item,"district",get(data,"district","")), vidhansabha = get(item,"vidhansabha",get(data,"vidhansabha",""));
    const createdAtIso = prettyIso(get(item,"created_at_iso","")), withLabel = get(item,"with_label","");
    const faceCount = Number(get(item,"face_count",0)||0);
    let title = form || "Event", icon = "fa-calendar-check";
    const highlights = [], footer = [];
    function getFormDate(form, data) {
      const pick = (...keys) => { for (const k of keys) { if (data && data[k] && String(data[k]).trim()) return String(data[k]).trim(); } return ""; };
      const universalKeys = ["tour_date","report_date","attendance_date","event_date","program_date","date","दिनांक","कार्यक्रम_दिनांक","तारीख","दिनाँक","karyakram_date","form_date"];
      if (form === "president_tour_form") return pick("tour_date","दिनांक","program_date","कार्यक्रम_दिनांक","date","event_date") || pick(...universalKeys);
      if (form === "mandal_reporting" || form === "mandal_reporting_form") return pick("report_date","event_date","program_date","दिनांक","date") || pick(...universalKeys);
      if (form === "party_attendance") return pick("attendance_date","event_date","program_date","दिनांक","date") || pick(...universalKeys);
      return pick(...universalKeys);
    }
    const formDate = getFormDate(form, data), displayDate = isNonEmpty(formDate) ? formDate : createdAtIso;
    if (withLabel) highlights.push(withLabel);
    if (faceCount) highlights.push(`${faceCount} faces`);
    const bsPName = data.program_name || data["कार्यक्रम_का_नाम"] || data.name_of_program || "";
    const bsPType = data.program_type || data["कार्यक्रम_का_प्रकार"] || "";
    if (form === "president_tour_form") { title = bsPName||bsPType||data.tour_title||"जिला अध्यक्ष जी का प्रवास कार्यक्रम"; icon = "fa-plane-departure"; const venue = data.tour_location||data.tour_venue||data.venue||data["स्थान"]||""; subtitle=[formDate,venue].filter(isNonEmpty).join(" • "); if (isNonEmpty(get(data,"guests",""))) highlights.push(["Guests",get(data,"guests","")]); }
    else if (form === "mandal_reporting" || form === "mandal_reporting_form") { title = bsPName||data.venue||data["स्थान"]||"मंडल कार्यक्रम"; icon = "fa-clipboard-list"; if (isNonEmpty(get(data,"guests",""))) highlights.push(["Guests",get(data,"guests","")]); }
    else if (form === "visitor_form") { title = get(item,"name",get(data,"name",data["नाम"]||"कार्यालय आगन्तुक")); icon = "fa-user-clock"; }
    else if (form === "party_attendance") { title = bsPName||bsPType||"कार्यक्रम उपस्थिति"; icon = "fa-users-line"; }
    else if (form === "coordinator_entry" || form === "coordinator_form") { title = get(data,"name",data["नाम"]||bsPName||"समन्वयक प्रविष्टि"); icon = "fa-id-badge"; }
    else if (bsPName) { title = bsPName; }
    const locBits = [district,vidhansabha].filter(isNonEmpty);
    if (locBits.length) footer.push(locBits.join(", "));
    if (isNonEmpty(displayDate)) footer.push(displayDate);
    const details = [];
    const pushD = (k,v) => { if (isNonEmpty(v)) details.push([k,String(v)]); };
    pushD("Form Type",form); pushD("District",district); pushD("Vidhansabha",vidhansabha);
    pushD("दिनांक (Form)", isNonEmpty(formDate)?formDate:"—"); pushD("Entry Date",createdAtIso);
    Object.keys(data).forEach(k => { if (typeof data[k] !== 'object') pushD(k,data[k]); });
    return { title, subtitle: displayDate, highlights, footer, details, rawData: data, icon };
  }

  function makeKVTable(rows) {
    const div = document.createElement("div"); div.className = "space-y-2 p-8";
    rows.forEach(([k,v]) => {
      const row = document.createElement("div"); row.className = "flex flex-col sm:flex-row sm:justify-between py-4 border-b border-white/5 last:border-0";
      row.innerHTML = `<span class="text-xs font-bold uppercase tracking-widest mb-1 text-slate-400 w-1/3">${k}</span><span class="text-base font-medium sm:text-right break-words text-white flex-1">${v}</span>`;
      div.appendChild(row);
    });
    return div;
  }

  function parseS3KeyFromUrl(url) { try { const u = new URL(url), p = u.pathname||""; return p.startsWith("/") ? p.slice(1) : p; } catch(e) { return ""; } }

  function getEventFormDate(formType, data) {
    if (!data) return "";
    const pick = (...keys) => {
      for (const k of keys) {
        const v = data[k];
        if (v && String(v).trim() !== "") return String(v).trim();
      }
      return "";
    };
    const universalDateKeys = ["tour_date","report_date","attendance_date","event_date","program_date","date","दिनांक","कार्यक्रम_दिनांक","program_date","तारीख","दिनाँक","karyakram_date","karykram_date","form_date","entry_date","submission_date"];
    if (formType === "president_tour_form") return pick("tour_date","दिनांक","program_date","कार्यक्रम_दिनांक","date","event_date") || pick(...universalDateKeys);
    if (formType === "mandal_reporting" || formType === "mandal_reporting_form") return pick("report_date","event_date","program_date","दिनांक","कार्यक्रम_दिनांक","date") || pick(...universalDateKeys);
    if (formType === "party_attendance") return pick("attendance_date","event_date","program_date","दिनांक","date") || pick(...universalDateKeys);
    if (formType === "coordinator_entry" || formType === "coordinator_form") return pick("event_date","program_date","date","दिनांक") || pick(...universalDateKeys);
    if (formType === "visitor_form") return pick("visit_date","event_date","date","दिनांक") || pick(...universalDateKeys);
    return pick(...universalDateKeys);
  }

  function getEventPhotos(item, photoUrlByKey) {
    if (Array.isArray(item.photos) && item.photos.length) return item.photos;
    if (Array.isArray(item.photo_urls) && item.photo_urls.length) return item.photo_urls;
    const s3Key = item.s3_key || "";
    if (isNonEmpty(s3Key) && photoUrlByKey) { const u = photoUrlByKey.get(s3Key); if (u) return [u]; }
    return [];
  }

  const iconColorMap = { 'fa-plane-departure':'#3ECFB2','fa-clipboard-list':'#D4A017','fa-user-clock':'#A78BFA','fa-users-line':'#60A5FA','fa-id-badge':'#F97316','fa-calendar-check':'#D4A017' };

  function renderTimeline(timeline, photoUrlByKey) {
    el.viewTimeline.innerHTML = "";
    if (!Array.isArray(timeline) || timeline.length === 0) {
      el.viewTimeline.innerHTML = `<div class="text-center py-16 text-sm font-bold tracking-widest uppercase text-slate-500 bg-white/5 rounded-3xl border border-white/5">इस फ़िल्टर में कोई इवेंट नहीं: ${currentFilter}</div>`;
      return;
    }
    const sorted = [...timeline].sort((a,b) => {
      const pd = item => { const fd = getEventFormDate(item.form_type||item.ft||"",item.data||{}); if (fd) { const ps = fd.split(/[-/]/); if (ps.length===3) { const d = ps[0].length===4 ? new Date(ps[0],ps[1]-1,ps[2]) : new Date(ps[2],ps[1]-1,ps[0]); if (!isNaN(d)) return d.getTime(); } } return parseInt(item.created_at||"0",10); };
      return pd(b)-pd(a);
    });
    sorted.forEach((item, index) => {
      const form = item.form_type||item.ft||"", data = item.data||{};
      const formDate = getEventFormDate(form,data);
      const displayDate = formDate || prettyIso(item.created_at_iso||"");
      const pName = data.program_name||data["कार्यक्रम_का_नाम"]||data.name_of_program||data.karyakram_name||"";
      const pType = data.program_type||data["कार्यक्रम_का_प्रकार"]||data.type||"";
      let title = form||"Event", icon = "fa-calendar-check";
      if (form==="president_tour_form") { title=pName||pType||data.tour_title||"जिला अध्यक्ष जी का प्रवास कार्यक्रम"; icon="fa-plane-departure"; }
      else if (form==="mandal_reporting"||form==="mandal_reporting_form") { title=pName||data.venue||data["स्थान"]||"मंडल कार्यक्रम"; icon="fa-clipboard-list"; }
      else if (form==="visitor_form") { title=item.name||data.name||data["नाम"]||"कार्यालय आगन्तुक"; icon="fa-user-clock"; }
      else if (form==="party_attendance") { title=pName||pType||"कार्यक्रम उपस्थिति"; icon="fa-users-line"; }
      else if (form==="coordinator_entry"||form==="coordinator_form") { title=data.name||data["नाम"]||pName||"समन्वयक प्रविष्टि"; icon="fa-id-badge"; }
      else if (pName) { title=pName; }
      const district=item.district||data.district||"", vidhansabha=item.vidhansabha||data.vidhansabha||"";
      const locStr=[district,vidhansabha].filter(Boolean).join(", ");
      const eventPhotos=getEventPhotos(item,photoUrlByKey);
      const withLabel=item.with_label||"", faceCount=Number(item.face_count||0);
      const iconColor=iconColorMap[icon]||'#D4A017';

      const wrapper = document.createElement("div"); wrapper.className = "relative pl-4 sm:pl-6 timeline-item stagger-item"; wrapper.style.animationDelay = `${index*60}ms`;
      const dot = document.createElement("div"); dot.className = "timeline-dot absolute w-5 h-5 rounded-full z-10"; dot.style.cssText = "left:-36px; top:24px;"; wrapper.appendChild(dot);
      const card = document.createElement("div");
      const cardClass = form === 'president_tour_form' ? 'tour' : form === 'party_attendance' ? 'attendance' : form === 'mandal_reporting_form' || form === 'mandal_reporting' ? 'mandal' : form === 'visitor_form' ? 'visitor' : '';
      card.className = `timeline-card-premium cursor-pointer ${cardClass}`;

      const mandal = item.mandal || data.mandal || "";
      const guests = data.guests || data["अतिथि"] || "";
      const venueStr = data.tour_location || data.venue || data.tour_venue || data["स्थान"] || "";
      const totalAtt = data.total_attendance || data.attendance_count || data["उपस्थिति"] || "";
      const designation = data.designation || data["पदनाम"] || "";
      const level = data.level || data.program_level || data["स्तर"] || "";
      const reportSummary = data.report_summary || data.program_details || data["विवरण"] || "";
      const speakers = data.other_speakers || data["वक्ता"] || "";

      let html = `<div class="flex items-start sm:items-center justify-between gap-4 mb-4 flex-col sm:flex-row">
        <div class="flex items-center gap-4 min-w-0 w-full sm:w-auto">
          <span class="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style="background:${iconColor}15;border:1px solid ${iconColor}40;box-shadow:0 0 15px ${iconColor}20;">
            <i class="fa-solid ${icon} text-base" style="color:${iconColor}"></i>
          </span>
          <h3 class="font-display font-bold text-base sm:text-lg leading-snug text-white tracking-wide" style="overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;">${escapeHtml(title)}</h3>
        </div>
        ${displayDate ? `<span class="px-3 py-1.5 rounded-lg flex-shrink-0 text-[11px] font-extrabold uppercase tracking-widest whitespace-nowrap self-start sm:self-auto bg-gold-400/10 border border-gold-400/30 text-gold-400">${escapeHtml(displayDate)}</span>` : ""}
      </div>`;

      const infoChips = [];
      if (locStr) infoChips.push(`<span class="text-slate-300 font-medium"><i class="fa-solid fa-location-dot text-[10px] mr-1.5 text-gold-400/60"></i>${escapeHtml(locStr)}</span>`);
      if (mandal) infoChips.push(`<span class="text-slate-300 font-medium"><i class="fa-solid fa-sitemap text-[10px] mr-1.5 text-gold-400/60"></i>${escapeHtml(mandal)}</span>`);
      if (venueStr) infoChips.push(`<span class="text-slate-300 font-medium"><i class="fa-solid fa-map-pin text-[10px] mr-1.5 text-gold-400/60"></i>${escapeHtml(venueStr)}</span>`);
      if (pType && form !== "president_tour_form") infoChips.push(`<span class="text-slate-300 font-medium">${escapeHtml(pType)}</span>`);
      if (infoChips.length) {
        html += `<div class="flex flex-wrap gap-x-5 gap-y-2 mb-4 text-xs">${infoChips.join("")}</div>`;
      }

      const pills = [];
      if (pType && form === "president_tour_form") pills.push({ text: pType, style: "background:rgba(62,207,178,0.1);border:1px solid rgba(62,207,178,0.3);color:#3ECFB2;" });
      if (totalAtt) pills.push({ text: `👥 ${String(totalAtt)} उपस्थित`, style: "background:rgba(96,165,250,0.1);border:1px solid rgba(96,165,250,0.3);color:#60A5FA;" });
      if (level) pills.push({ text: level, style: "background:rgba(167,139,250,0.1);border:1px solid rgba(167,139,250,0.3);color:#A78BFA;" });
      if (designation) pills.push({ text: designation, style: "background:rgba(249,115,22,0.1);border:1px solid rgba(249,115,22,0.3);color:#F97316;" });
      if (withLabel) pills.push({ text: `✓ ${withLabel.split(',')[0].trim()}`, style: "background:rgba(62,207,178,0.1);border:1px solid rgba(62,207,178,0.3);color:#3ECFB2;" });
      if (guests) pills.push({ text: `अतिथि: ${String(guests).slice(0, 28)}`, style: "background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);color:#94a3b8;" });
      if (speakers) pills.push({ text: `वक्ता: ${String(speakers).slice(0, 28)}`, style: "background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);color:#94a3b8;" });
      if (pills.length) {
        html += `<div class="flex flex-wrap gap-2.5 mb-4">${pills.map(p => `<span class="text-[10px] px-2.5 py-1 rounded-lg font-bold tracking-wide" style="${p.style}">${escapeHtml(p.text)}</span>`).join("")}</div>`;
      }

      if (reportSummary) {
        html += `<div class="text-xs mb-4 italic text-slate-300 bg-black/30 p-3 rounded-xl border border-white/5 leading-relaxed" style="overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;">"${escapeHtml(String(reportSummary))}"</div>`;
      }

      card.innerHTML = html;

      if (eventPhotos.length > 0) {
        const photoSection = document.createElement("div");
        photoSection.style.cssText = "margin-bottom:16px;";

        const allNames = [];
        const addName = (n) => { const t = String(n||"").trim(); if (t && t.length > 1 && !allNames.includes(t)) allNames.push(t); };

        if (Array.isArray(item.with_names)) {
          item.with_names.forEach(n => {
            if (typeof n === 'string') addName(n);
            else if (n && typeof n === 'object') addName(n.name || n.label || n.display_name || "");
          });
        }
        if (allNames.length === 0 && withLabel && withLabel.trim()) {
          const raw = withLabel.replace(/\bwith\b/gi, ',').replace(/\band\b/gi, ',').replace(/\bएंड\b/g, ',').replace(/\bऔर\b/g, ',').replace(/\bतथा\b/g, ',');
          raw.split(',').forEach(n => addName(n));
        }
        const faceSources = [item.faces, item.matched_faces, item.identified_faces];
        faceSources.forEach(arr => {
          if (!Array.isArray(arr)) return;
          arr.forEach(f => { if (!f) return; addName(f.name || f.Name || f.label || f.person_name || f.matched_name || ""); });
        });
        if (Array.isArray(item.photos)) {
          item.photos.forEach(p => { if (p && typeof p === 'object') addName(p.name || p.person_name || p.label || ""); });
        }
        if (form === "visitor_form") addName(item.name || data.name || data["नाम"]);

        const withMore = Number(item.with_more || 0);

        const strip = document.createElement("div");
        strip.style.cssText = "display:flex;gap:10px;overflow-x:auto;padding-bottom:8px;";
        const maxShow = 5;
        eventPhotos.slice(0, maxShow).forEach((u, pi) => {
          const thumb = document.createElement("div");
          thumb.style.cssText = "display:flex;flex-direction:column;align-items:center;gap:6px;flex-shrink:0;";

          const im = document.createElement("img"); setImgSrcWithRetry(im, u);
          im.style.cssText = "width:72px;height:72px;border-radius:16px;object-fit:cover;border:2px solid rgba(255,255,255,0.1);flex-shrink:0;transition:all 0.3s cubic-bezier(0.16, 1, 0.3, 1);display:block;box-shadow:0 4px 10px rgba(0,0,0,0.3);";
          im.onmouseenter = () => { im.style.borderColor = "var(--gold-400)"; im.style.transform = "scale(1.1) translateY(-4px)"; im.style.boxShadow = "0 10px 20px rgba(212,160,23,0.3)"; };
          im.onmouseleave = () => { im.style.borderColor = "rgba(255,255,255,0.1)"; im.style.transform = "scale(1)"; im.style.boxShadow = "0 4px 10px rgba(0,0,0,0.3)"; };

          if (allNames[pi]) {
            const nameEl = document.createElement("div");
            const firstName = allNames[pi].split(' ')[0]; 
            nameEl.style.cssText = "font-size:10px;font-weight:800;color:#cbd5e1;text-align:center;max-width:72px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:1.2;";
            nameEl.title = allNames[pi]; 
            nameEl.textContent = firstName;
            thumb.appendChild(im);
            thumb.appendChild(nameEl);
          } else {
            thumb.appendChild(im);
          }
          strip.appendChild(thumb);
        });

        if (eventPhotos.length > maxShow) {
          const more = document.createElement("div");
          more.style.cssText = "width:72px;height:72px;border-radius:16px;display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:16px;font-weight:800;background:rgba(212,160,23,0.1);border:2px dashed rgba(212,160,23,0.4);color:var(--gold-400);gap:4px;flex-shrink:0;box-shadow:inset 0 0 20px rgba(212,160,23,0.05);";
          more.innerHTML = `<i class="fa-solid fa-images"></i><span class="text-[11px]">+${eventPhotos.length - maxShow}</span>`;
          strip.appendChild(more);
        }

        photoSection.appendChild(strip);

        if (allNames.length > 0) {
          const nameRow = document.createElement("div");
          nameRow.style.cssText = "margin-top:8px;padding:10px 14px;border-radius:12px;background:rgba(212,160,23,0.08);border:1px solid rgba(212,160,23,0.2);backdrop-filter:blur(10px);";
          const maxShow = 3;
          const shown = allNames.slice(0, maxShow);
          const remaining = (allNames.length - shown.length) + withMore;
          let nameText = shown.map(n => `<span style="color:#F5D78A;font-weight:800;">${escapeHtml(n)}</span>`).join(' <span style="color:#64748b;margin:0 4px;">•</span> ');
          if (remaining > 0) nameText += ` <span style="color:#94a3b8;font-size:11px;font-weight:700;">& ${remaining} अन्य</span>`;
          nameRow.innerHTML = `<div style="display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-users text-[11px]" style="color:#D4A017;flex-shrink:0;"></i><span style="font-size:12px;color:#f1f5f9;line-height:1.5;">${nameText}</span></div>`;
          photoSection.appendChild(nameRow);
        } else if (withMore > 0) {
          const nameRow = document.createElement("div");
          nameRow.style.cssText = "margin-top:8px;font-size:12px;font-weight:700;color:#cbd5e1;display:flex;align-items:center;gap:8px;background:rgba(255,255,255,0.05);padding:8px 12px;border-radius:10px;";
          nameRow.innerHTML = `<i class="fa-solid fa-users text-[11px]"></i><span>${withMore} अन्य लोग भी उपस्थित</span>`;
          photoSection.appendChild(nameRow);
        } else if (faceCount > 1) {
          const nameRow = document.createElement("div");
          nameRow.style.cssText = "margin-top:8px;font-size:12px;font-weight:700;color:#cbd5e1;display:flex;align-items:center;gap:8px;background:rgba(255,255,255,0.05);padding:8px 12px;border-radius:10px;";
          nameRow.innerHTML = `<i class="fa-solid fa-users text-[11px]"></i><span>${faceCount} लोग पहचाने गए</span>`;
          photoSection.appendChild(nameRow);
        }

        card.appendChild(photoSection);
      }

      const footer = document.createElement("div");
      footer.style.cssText = "padding-top:16px;border-top:1px dashed rgba(255,255,255,0.1);display:flex;align-items:center;justify-content:space-between;";
      footer.innerHTML = `<span class="text-[11px] font-extrabold tracking-widest uppercase text-slate-500">${escapeHtml(getFormTypeLabel(form))}</span><span class="text-xs flex items-center gap-2 font-bold text-gold-400 bg-gold-400/10 px-4 py-2 rounded-full hover:bg-gold-400/20 hover:scale-105 transition-all duration-300"><i class="fa-solid fa-expand text-[10px]"></i> View Full Report</span>`;
      card.appendChild(footer);
      card.addEventListener("click", () => openEventSlideshow(item, { title, icon, details: buildEventDetails(item,form,data,displayDate,formDate) }));
      wrapper.appendChild(card);
      el.viewTimeline.appendChild(wrapper);
    });
  }

  function buildEventDetails(item, form, data, displayDate, formDate) {
    const details = [], push = (k, v) => { if (v && String(v).trim()) details.push([k, String(v).trim()]); };
    push("📅 दिनांक", formDate || displayDate);
    push("📝 फॉर्म प्रकार", getFormTypeLabel(form));
    push("📍 जिला", item.district || data.district);
    push("🗳️ विधानसभा", item.vidhansabha || data.vidhansabha);
    push("🕌 मंडल", item.mandal || data.mandal);
    push("🏛️ कार्यक्रम", data.program_name || data["कार्यक्रम_का_नाम"] || data.name_of_program);
    push("🎯 प्रकार", data.program_type || data["कार्यक्रम_का_प्रकार"]);
    push("⭐ स्तर", data.level || data.program_level || data["स्तर"]);
    push("📌 स्थान", data.tour_location || data.venue || data.tour_venue || data["स्थान"]);
    push("👥 उपस्थिति", data.total_attendance || data.attendance_count || data["उपस्थिति"]);
    push("🎤 वक्ता", data.other_speakers || data["वक्ता"]);
    push("🏷️ पदनाम", data.designation || data["पदनाम"]);
    if (item.with_label) push("🤝 साथ में", item.with_label);
    if (Array.isArray(item.with_names) && item.with_names.length > 0) {
      const nameStr = item.with_names.join(", ") + (item.with_more > 0 ? ` & ${item.with_more} अन्य` : "");
      push("👥 पहचाने गए लोग", nameStr);
    }
    push("📄 विवरण", data.program_details || data.report_summary || data["विवरण"]);
    push("👤 अतिथि", data.guests || data["अतिथि"]);
    push("📞 मोबाइल", data.mobile || data["मोबाइल"]);
    const skip = new Set(["district","vidhansabha","mandal","program_name","कार्यक्रम_का_नाम","name_of_program","program_type","कार्यक्रम_का_प्रकार","level","program_level","स्तर","tour_location","venue","tour_venue","स्थान","total_attendance","attendance_count","उपस्थिति","other_speakers","वक्ता","program_details","report_summary","विवरण","tour_date","report_date","attendance_date","event_date","name","mobile","designation","पदनाम","guests","अतिथि","मोबाइल"]);
    Object.keys(data).forEach(k => {
      if (!skip.has(k) && typeof data[k] !== "object" && isNonEmpty(data[k])) push(k, data[k]);
    });
    return details;
  }

  const SS = (() => {
    let photos = [], idx = 0, autoTimer = null, isPlaying = false, currentDetails = [];
    const overlay = document.getElementById("slideshowOverlay");
    const img = document.getElementById("slideshowImg");
    const counter = document.getElementById("slideshowCounter");
    const titleEl = document.getElementById("slideshowTitle");
    const detailTitle = document.getElementById("ssDetailTitle");
    const detailBadges = document.getElementById("ssDetailBadges");
    const detailScroll = document.getElementById("ssDetailScroll");
    const thumbRow = document.getElementById("ssThumbRow");
    const progBar = document.getElementById("slideshowProgressBar");
    const autoBtn = document.getElementById("ssAutoplay");

    function renderDetailPanel(photoObj) {
      if (!photoObj) return;
      detailTitle.textContent = photoObj.eventTitle || "Event Photo";
      detailBadges.innerHTML = "";
      if (photoObj.formType) {
        const b = document.createElement("span"); b.className = "px-3 py-1 rounded-lg text-[10px] font-extrabold uppercase tracking-widest bg-gold-400/10 border border-gold-400/30 text-gold-400"; b.textContent = photoObj.formType; detailBadges.appendChild(b);
      }
      detailScroll.innerHTML = "";
      const rows = (photoObj.details && photoObj.details.length) ? photoObj.details : currentDetails;
      if (rows && rows.length) {
        rows.forEach(([k, v]) => {
          if (!v || !String(v).trim()) return;
          const row = document.createElement("div"); row.className = "ss-detail-row";
          row.innerHTML = `<div class="ss-detail-key">${escapeHtml(String(k))}</div><div class="ss-detail-val">${escapeHtml(String(v))}</div>`;
          detailScroll.appendChild(row);
        });
      } else {
        detailScroll.innerHTML = `<div class="text-sm pt-6 text-slate-500 font-medium tracking-wide">कोई विवरण उपलब्ध नहीं</div>`;
      }
    }

    function goTo(i, animate = true) {
      if (!photos.length) return;
      idx = ((i % photos.length) + photos.length) % photos.length;
      progBar.style.width = `${((idx+1)/photos.length)*100}%`;
      counter.textContent = `${idx+1} / ${photos.length}`;
      if (animate) { img.classList.add("fading"); setTimeout(() => { img.src = photos[idx].url; img.onload = () => img.classList.remove("fading"); img.onerror = () => img.classList.remove("fading"); }, 220); }
      else { img.src = photos[idx].url; }
      thumbRow.querySelectorAll(".ss-thumb").forEach((t,ti) => t.classList.toggle("active", ti===idx));
      if (thumbRow.children[idx]) thumbRow.children[idx].scrollIntoView({ behavior:"smooth", block:"nearest", inline:"center" });
      renderDetailPanel(photos[idx]);
    }

    function stopAuto() { clearInterval(autoTimer); autoTimer = null; isPlaying = false; autoBtn.innerHTML = '<i class="fa-solid fa-play"></i>'; }
    function startAuto() { isPlaying = true; autoBtn.innerHTML = '<i class="fa-solid fa-pause"></i>'; autoTimer = setInterval(() => goTo(idx+1), 3500); }

    document.getElementById("ssPrev").addEventListener("click", () => { stopAuto(); goTo(idx-1); });
    document.getElementById("ssNext").addEventListener("click", () => { stopAuto(); goTo(idx+1); });
    document.getElementById("ssClose").addEventListener("click", close);
    autoBtn.addEventListener("click", () => { isPlaying ? stopAuto() : startAuto(); });
    document.addEventListener("keydown", e => {
      if (!overlay.classList.contains("active")) return;
      if (e.key==="ArrowLeft") { stopAuto(); goTo(idx-1); }
      if (e.key==="ArrowRight") { stopAuto(); goTo(idx+1); }
      if (e.key==="Escape") close();
      if (e.key===" ") { isPlaying ? stopAuto() : startAuto(); e.preventDefault(); }
    });

    let touchX = null;
    overlay.addEventListener("touchstart", e => { touchX = e.changedTouches[0].screenX; }, { passive: true });
    overlay.addEventListener("touchend", e => {
      if (touchX === null) return;
      const dx = e.changedTouches[0].screenX - touchX;
      if (Math.abs(dx) > 50) { stopAuto(); goTo(dx < 0 ? idx+1 : idx-1); }
      touchX = null;
    }, { passive: true });

    function open(title, photoList, details, eventTitle, formType) {
      photos = photoList || []; if (!photos.length) return;
      currentDetails = details || [];
      titleEl.textContent = title || "Event";
      thumbRow.innerHTML = "";
      photos.forEach((p,i) => {
        const t = document.createElement("img"); t.src = p.url; t.className = "ss-thumb"; t.alt = "";
        t.addEventListener("click", () => { stopAuto(); goTo(i); }); thumbRow.appendChild(t);
      });
      overlay.classList.add("active");
      document.body.classList.add("overflow-hidden");
      goTo(0, false);
    }
    function close() { stopAuto(); overlay.classList.remove("active"); img.src = ""; document.body.classList.remove("overflow-hidden"); }
    return { open, close };
  })();

  function openEventSlideshow(item, sum) {
    const form = item.form_type||item.ft||"", data = item.data||{};
    const eventPhotos = getEventPhotos(item, globalPhotoMap);
    if (eventPhotos.length === 0) {
      const body = document.createElement("div");
      const det = sum.details||buildEventDetails(item,form,data,getEventFormDate(form,data)||prettyIso(item.created_at_iso||""),getEventFormDate(form,data));
      body.appendChild(makeKVTable(det)); modal.open(sum.title||"Event", body, false); return;
    }
    const formDate = getEventFormDate(form,data), displayDate = formDate||prettyIso(item.created_at_iso||"");
    const details = sum.details||buildEventDetails(item,form,data,displayDate,formDate);
    const enrichedPhotos = eventPhotos.map(u => ({ url:u, eventTitle: sum.title, formType: getFormTypeLabel(form), details }));
    SS.open(sum.title||"Event", enrichedPhotos, details, sum.title, getFormTypeLabel(form));
  }

  function renderPhotos(photoUrls, timeline) {
    el.photosGrid.innerHTML = "";
    galleryImages = [];
    if (!Array.isArray(photoUrls)||photoUrls.length===0) {
      el.photosGrid.innerHTML = `<div class="col-span-full text-center py-16 text-sm font-bold tracking-widest uppercase text-slate-500 bg-white/5 rounded-3xl border border-white/5">कोई फोटो नहीं मिली</div>`;
      return;
    }
    const byKey = new Map();
    photoUrls.forEach(u => { const k = parseS3KeyFromUrl(u); if (isNonEmpty(k)&&!byKey.has(k)) byKey.set(k,u); });
    const labelByKey = new Map();
    (timeline||[]).forEach(t => { if (isNonEmpty(t.s3_key)) labelByKey.set(t.s3_key,buildEventSummary(t).title); });
    Array.from(byKey.entries()).forEach(([k,url],idx) => {
      galleryImages.push({ url, title: labelByKey.get(k)||"Event Photo", id: k });
      const wrapper = document.createElement("div"); wrapper.className = "photo-item";
      const img = document.createElement("img"); setImgSrcWithRetry(img,url); img.loading = "lazy"; img.className = "w-full h-full object-cover";
      const playIcon = document.createElement("div"); playIcon.className = "play-icon"; playIcon.innerHTML = '<div style="width:56px;height:56px;border-radius:50%;background:rgba(212,160,23,0.9);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;box-shadow:0 10px 25px rgba(0,0,0,0.5)"><i class="fa-solid fa-play text-navy-950 text-xl" style="margin-left:4px;"></i></div>';
      wrapper.appendChild(img); wrapper.appendChild(playIcon);
      wrapper.addEventListener("click", () => { modal.open("Gallery",null,true); modal.showGalleryImage(idx); });
      el.photosGrid.appendChild(wrapper);
    });
  }

  async function apiCall(action, payload, tokenOpt) {
    const isPublic = !!tokenOpt;
    const url = isPublic ? `${BASE_URL}/political/public/search` : `${BASE_URL}/political/search`;
    const body = { action, payload: payload||{} }; if (isPublic) body.token = tokenOpt;
    const headers = { "Content-Type":"application/json" };
    if (!isPublic) { const idToken = localStorage.getItem("id_token")||localStorage.getItem("idToken")||""; if (idToken) headers["Authorization"] = `Bearer ${idToken}`; }
    const resp = await fetch(url, { method:"POST", headers, body:JSON.stringify(body) });
    const txt = await resp.text(); let json = {};
    try { json = JSON.parse(txt); } catch(e) { json = { message: txt||"Invalid JSON" }; }
    if (!resp.ok) throw new Error(json.message||`HTTP ${resp.status}`);
    return json;
  }

  async function loadSearchBranding() {
    try {
      const isPublic = !!token;
      const brandPayload = isPublic
        ? { token, form_type:"search" }
        : { collection_id: (qs.get("cid")||qs.get("collection_id")||""), form_type:"search" };
      const brandAction = isPublic ? "public_get_config" : "admin_get_config";
      const brandUrl = isPublic ? `${BASE_URL}/political/public/forms` : `${BASE_URL}/political/forms`;
      const bRes = await fetch(brandUrl, {
        method:"POST", cache:"no-store",
        body:JSON.stringify({ action:brandAction, payload:brandPayload })
      });
      const bData = await bRes.json();
      const cfg = bData && (bData.config || bData.settings || bData.data || bData);
      if (!resolvedCid) {
        const cid = bData.collection_id || bData.cid ||
          (bData.config && (bData.config.collection_id || bData.config.cid)) ||
          (bData.settings && (bData.settings.collection_id || bData.settings.cid)) || "";
        if (cid) resolvedCid = cid.trim();
      }
      if (!cfg) return;

      const defaults = cfg.defaults || {};
      const branding = (defaults.branding) || {};
      const forms = cfg.forms || {};
      const ft = forms["search"] || forms["search_form"] || {};
      const ftBrand = ft.branding || {};

      const c1 = ft.primary_color || ftBrand.color1 || branding.color1 || (cfg.global && cfg.global.theme && cfg.global.theme.primary) || "#D4A017";
      const c2 = ft.secondary_color || ftBrand.color2 || branding.color2 || (cfg.global && cfg.global.theme && cfg.global.theme.secondary) || "#E63950";
      const root = document.documentElement;
      if (c1 && c1 !== "#D4A017") {
        root.style.setProperty("--gold-400", c1);
        root.style.setProperty("--gold-500", c1);
        const styleEl = document.createElement("style");
        styleEl.id = "el-brand-override";
        styleEl.textContent = `
          :root{--gold-400:${c1};--gold-500:${c1};--crimson-500:${c2};}
          .brand-bg-search { background:linear-gradient(135deg,${c1},${c2}) !important; }
          .logo-icon { background:linear-gradient(135deg,${c1},${c2}) !important; }
        `;
        document.head.appendChild(styleEl);
      }

      const logoUrl = ft.logo_url || ftBrand.logo_url || (ftBrand.logo && ftBrand.logo.url) || (branding.logo && branding.logo.url) || "";
      if (logoUrl) {
        const logoWrap = document.querySelector(".logo-icon");
        if (logoWrap) {
          logoWrap.innerHTML = `<img src="${logoUrl}" alt="logo" style="width:100%;height:100%;object-fit:contain;border-radius:10px;" onerror="this.parentElement.innerHTML='<i class=\\'fa-solid fa-bolt text-lg\\' style=\\'color:#02050A\\'></i>'">`;
        }
      }

      const title = ft.title || ftBrand.title || branding.title || "";
      if (title) {
        const nameEl = document.querySelector(".font-display.text-white");
        if (nameEl) nameEl.textContent = title;
      }

      const bgUrl = ft.background_url || (ftBrand.background && ftBrand.background.url) || (branding.background && branding.background.url) || "";
      if (bgUrl) {
        const bgImg = new Image();
        bgImg.onload = () => {
          document.body.style.backgroundImage = `url('${bgUrl}')`;
          document.body.style.backgroundSize = "cover";
          document.body.style.backgroundAttachment = "fixed";
          document.body.style.backgroundPosition = "center";
        };
        bgImg.src = bgUrl;
      }
    } catch(e) {
      console.log("Search branding load skipped:", e.message);
    }
  }

  window.addEventListener("message", ev => {
    const d = ev && ev.data;
    if (!d || typeof d !== "object" || d.type !== "EL_PREVIEW_SETTINGS") return;
    loadSearchBranding();
  });
  try {
    if (window.parent && window.parent !== window) {
      const cid = qs.get("cid") || qs.get("collection_id") || "";
      window.parent.postMessage({ type:"EL_PREVIEW_READY", cid, form_type:"search" }, "*");
    }
  } catch(e) {}

  loadSearchBranding();

  if (el.uploadInput) {
    el.uploadInput.addEventListener("change", function() {
      if (this.files&&this.files[0]&&el.selfieInput) {
        try { const dt = new DataTransfer(); dt.items.add(this.files[0]); el.selfieInput.files = dt.files; } catch(e) {}
        previewImage(this);
      }
    });
  }

  async function doFaceSearch() {
    const file = (el.selfieInput&&el.selfieInput.files&&el.selfieInput.files[0])||(el.uploadInput&&el.uploadInput.files&&el.uploadInput.files[0]);
    if (!file) { setStatus("कृपया पहले सेल्फी लें या फोटो चुनें","error"); return; }
    el.searchBtn.disabled = true;
    el.searchBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin mr-2"></i>खोज रहे हैं...';
    setStatus("चेहरा पहचान हो रहा है...","loading");
    el.emptyState.classList.add("hidden");
    el.statsDashboard.classList.add("hidden");
    el.resultsContainer.classList.add("hidden");
    el.skeletonLoader.classList.remove("hidden");
    try {
      let photoSha256 = "";
      try { const buf = await file.arrayBuffer(); const hb = await crypto.subtle.digest("SHA-256",buf); photoSha256 = Array.from(new Uint8Array(hb)).map(b=>b.toString(16).padStart(2,"0")).join(""); } catch(e) {}
      const init = await apiCall("init_search",{mime_type:file.type||"image/jpeg",sha256:photoSha256},token);
      const uploadUrl = init.upload_url||init.url, searchId = init.search_id||init.searchId;
      if (!init.cache_hit) { await fetch(uploadUrl,{method:"PUT",body:file,headers:{"Content-Type":file.type}}); }
      setStatus("डेटाबेस में खोज हो रही है...","loading");
      const res = await apiCall("run_search",{search_id:searchId},token);
      el.skeletonLoader.classList.add("hidden");
      const tCount = Array.isArray(res.events||res.timeline) ? (res.events||res.timeline).length : 0;
      const pCount = Array.isArray(res.photo_urls) ? res.photo_urls.length : 0;
      if (res.message==="NO_MATCH"||tCount===0) {
        setStatus("कोई मैच नहीं मिला","error");
        el.emptyState.classList.remove("hidden");
        el.emptyState.querySelector("h3").textContent = "कोई मैच नहीं मिला";
        el.emptyState.querySelector("p").textContent = "इस चेहरे का कोई रिकॉर्ड डेटाबेस में नहीं है।";
      } else {
        pendingSearchRes = res;
        setStatus("","info");
        const sim = isNonEmpty(res.similarity) ? Number(res.similarity).toFixed(0) : "0";
        if (el.matchPills) {
          el.matchPills.innerHTML = `<span class="px-4 py-2 rounded-xl text-xs font-extrabold uppercase tracking-widest bg-gold-400/10 border border-gold-400/30 text-gold-400 shadow-md">${pCount} फोटो</span><span class="px-4 py-2 rounded-xl text-xs font-extrabold uppercase tracking-widest bg-teal-400/10 border border-teal-400/30 text-teal-400 shadow-md">${tCount} इवेंट</span><span class="px-4 py-2 rounded-xl text-xs font-extrabold uppercase tracking-widest bg-teal-400/20 border border-teal-400/50 text-teal-400 shadow-[0_0_15px_rgba(62,207,178,0.3)]">${sim}% मैच</span>`;
        }
        if (el.matchTitle) el.matchTitle.textContent = "✅ मैच मिल गया!";
        if (el.matchSubtitle) el.matchSubtitle.textContent = "डेटा देखने के लिए विवरण भरें";
        const profile = res.profile||{};
        if (el.nameInput&&profile.name) el.nameInput.value = profile.name;
        if (el.mobileInput&&profile.mobile) el.mobileInput.value = profile.mobile;
        if (el.step1Card) el.step1Card.classList.add("hidden");
        if (el.step2Card) el.step2Card.classList.remove("hidden");
        setStep(2);
        if (window.innerWidth < 1024) el.step2Card.scrollIntoView({ behavior:"smooth", block:"start" });
      }
    } catch(err) {
      console.error(err);
      setStatus(err.message||"Connection Error","error");
      el.skeletonLoader.classList.add("hidden");
    } finally {
      el.searchBtn.disabled = false;
      el.searchBtn.innerHTML = '<i class="fa-solid fa-magnifying-glass mr-2"></i>चेहरा खोजें';
    }
  }

  function showResults(name, mobile) {
    if (!pendingSearchRes) return;
    const res = pendingSearchRes;
    const sim = isNonEmpty(res.similarity) ? Number(res.similarity).toFixed(0) : "0";
    const timeline = (res.events&&Array.isArray(res.events)&&res.events.length) ? res.events : (res.timeline||[]);
    const tCount = timeline.length, pCount = Array.isArray(res.photo_urls) ? res.photo_urls.length : 0;
    globalTimelineData = timeline;
    window.globalTimelineData = timeline;
    globalPhotoMap = new Map();
    (res.photo_urls||[]).forEach(u => { const k = parseS3KeyFromUrl(u); if (isNonEmpty(k)) globalPhotoMap.set(k,u); });
    if (el.step2Card) el.step2Card.classList.add("hidden");
    if (el.step1Card) el.step1Card.classList.add("hidden");
    currentFilter = "all";
    window.currentFilter = "all";
    updateDashboard(sim, tCount, pCount);
    updateFilterCounts(timeline);
    applyFilter();
    renderPhotos(res.photo_urls||[], timeline);
    switchTab("photos");
    if (window.innerWidth < 1024) el.resultsContainer.scrollIntoView({ behavior:"smooth", block:"start" });
  }

  function openAllSlideshow() {
    const allPhotos = [];
    const seen = new Set();
    const urlToEvent = new Map();
    (globalTimelineData || []).forEach(item => {
      const form = item.form_type || item.ft || "";
      const data = item.data || {};
      const formDate = getEventFormDate(form, data);
      const displayDate = formDate || prettyIso(item.created_at_iso || "");
      const pName = data.program_name || data["कार्यक्रम_का_नाम"] || data.name_of_program || "";
      const pType = data.program_type || data["कार्यक्रम_का_प्रकार"] || "";
      let title = pName || pType || form || "Event";
      if (form === "president_tour_form") title = pName || pType || data.tour_title || "जिला अध्यक्ष जी का प्रवास कार्यक्रम";
      else if (form === "mandal_reporting" || form === "mandal_reporting_form") title = pName || data.venue || data["स्थान"] || "मंडल कार्यक्रम";
      else if (form === "visitor_form") title = item.name || data.name || data["नाम"] || "कार्यालय आगन्तुक";
      else if (form === "party_attendance") title = pName || pType || "कार्यक्रम उपस्थिति";
      else if (form === "coordinator_entry" || form === "coordinator_form") title = data.name || data["नाम"] || pName || "समन्वयक प्रविष्टि";
      const details = buildEventDetails(item, form, data, displayDate, formDate);
      const eventPhotos = getEventPhotos(item, globalPhotoMap);
      eventPhotos.forEach(u => { urlToEvent.set(u, { title, formType: getFormTypeLabel(form), details }); });
    });

    (globalTimelineData || []).forEach(item => {
      const ps = getEventPhotos(item, globalPhotoMap);
      ps.forEach(u => {
        if (!seen.has(u)) {
          seen.add(u);
          const ev = urlToEvent.get(u) || {};
          allPhotos.push({ url: u, eventTitle: ev.title || "Event Photo", formType: ev.formType || "", details: ev.details || [] });
        }
      });
    });
    globalPhotoMap.forEach(u => {
      if (!seen.has(u)) {
        seen.add(u);
        allPhotos.push({ url: u, eventTitle: "Event Photo", formType: "", details: [] });
      }
    });
    if (allPhotos.length) SS.open("सभी फोटो", allPhotos, []);
  }

  if (el.searchBtn) el.searchBtn.addEventListener("click", doFaceSearch);
  if (el.confirmBtn) el.confirmBtn.addEventListener("click", () => {
    if (!validateStep2()) return;
    showResults(el.nameInput?el.nameInput.value.trim():"", el.mobileInput?el.mobileInput.value.trim():"");
  });
  if (el.btnAllSlideshow) el.btnAllSlideshow.addEventListener("click", openAllSlideshow);

  const autoName = qs.get("autosearch_name") || "";
  const autoMobile = qs.get("autosearch_mobile") || "";
  const autoS3Key = qs.get("autosearch_s3key") || "";

  if (autoName || autoMobile || autoS3Key) {
    if (el.nameInput && autoName) el.nameInput.value = autoName;
    if (el.mobileInput && autoMobile) el.mobileInput.value = autoMobile;
    if (autoS3Key) {
      (async () => {
        if (!resolvedCid && token) {
          try {
            const r = await fetch(`${BASE_URL}/political/forms`, {
              method: "POST", cache: "no-store",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "public_get_config", payload: { token, form_type: "visitor_form" } })
            });
            const d = await r.json().catch(() => ({}));
            const cid = d.collection_id || d.cid ||
              (d.config && (d.config.collection_id || d.config.cid)) ||
              (d.settings && (d.settings.collection_id || d.settings.cid)) || "";
            if (cid) resolvedCid = cid.trim();
          } catch(e) { console.warn("CID resolve failed:", e); }
        }
        doAutoS3Search(autoS3Key, autoName, autoMobile);
      })();
    }
  }

  async function doAutoS3Search(s3key, nameVal, mobileVal) {
    el.emptyState.classList.add("hidden");
    el.skeletonLoader.classList.remove("hidden");
    el.resultsContainer.classList.add("hidden");
    el.statsDashboard.classList.add("hidden");
    setStatus("चेहरे से रिकॉर्ड खोजा जा रहा है...", "loading");

    try {
      const searchPayload = { s3_key: s3key, days: 730 };
      if (token)       searchPayload.token = token;
      if (resolvedCid) searchPayload.collection_id = resolvedCid;

      const url2 = `${BASE_URL}/political/search`;
      const body = { action: "public_search", payload: searchPayload };
      if (token) body.token = token;

      const res2 = await fetch(url2, {
        method: "POST", cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const data = await res2.json().catch(() => ({}));

      const timeline = data.events || data.timeline || [];
      const photoUrls = data.photo_urls || [];

      el.skeletonLoader.classList.add("hidden");

      if (!timeline.length) {
        setStatus("कोई रिकॉर्ड नहीं मिला", "error");
        el.emptyState.classList.remove("hidden");
        try { el.emptyState.querySelector("h3").textContent = "कोई रिकॉर्ड नहीं मिला"; } catch(e){}
        try { el.emptyState.querySelector("p").textContent = "इस visitor का कोई पुराना रिकॉर्ड नहीं है।"; } catch(e){}
        return;
      }

      globalTimelineData = timeline;
      globalPhotoMap = new Map();
      photoUrls.forEach(u => { const k = parseS3KeyFromUrl(u); if (k) globalPhotoMap.set(k, u); });

      const profile = data.profile || (data.events && data.events[0] && data.events[0].data) || {};
      if (el.nameInput)   el.nameInput.value   = profile.name   || nameVal  || "";
      if (el.mobileInput) el.mobileInput.value = profile.mobile || mobileVal || "";

      if (el.step1Card) el.step1Card.classList.add("hidden");
      if (el.step2Card) el.step2Card.classList.add("hidden");
      const sim = data.similarity ? Number(data.similarity).toFixed(0) : "—";
      globalTimelineData = timeline;
      window.globalTimelineData = timeline;
      updateDashboard(sim, timeline.length, photoUrls.length);
      updateFilterCounts(timeline);
      applyFilter();
      renderPhotos(photoUrls, timeline);
      switchTab("photos");
      setStatus("", "info");
    } catch(e) {
      el.skeletonLoader.classList.add("hidden");
      el.emptyState.classList.remove("hidden");
      try { el.emptyState.querySelector("h3").textContent = "Error"; } catch(err){}
      try { el.emptyState.querySelector("p").textContent = e.message || "कुछ गलत हुआ"; } catch(err){}
      setStatus(e.message || "Error", "error");
    }
  }

  // Expose internal functions to window so external patches can access them
  window.renderTimeline = function(timeline, photoUrlByKey) { return renderTimeline(timeline, photoUrlByKey || globalPhotoMap); };
  window.globalPhotoMap = globalPhotoMap;
  window._globalPhotoMap = globalPhotoMap;

})();
