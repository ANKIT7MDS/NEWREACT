// ═══════════════════════════════════════════
//  Gallery — Admin Console Module (v2)
// ═══════════════════════════════════════════
(function() {
  let photosData = [];
  let photosLastKey = null;
  let slideIdx = 0;

  function esc(s) { return String(s||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }

  async function adminApi(action, payload) {
    const cid = (window._adminState && window._adminState.cid)
      ? window._adminState.cid
      : (new URLSearchParams(window.location.search)).get("cid") || "";
    const fullPayload = { collection_id: cid, ...payload };
    if (window._adminApiCall) return window._adminApiCall(action, fullPayload);
    // fallback
    const API_ID = "vxid0yoovj", REGION = "ap-south-1";
    const url = `https://${API_ID}.execute-api.${REGION}.amazonaws.com/prod/political/forms`;
    const headers = { "Content-Type": "application/json" };
    const tok = localStorage.getItem("id_token") || "";
    if (tok) headers["Authorization"] = `Bearer ${tok}`;
    const resp = await fetch(url, { method:"POST", headers, body: JSON.stringify({ action, payload: fullPayload }) });
    return resp.json();
  }

  // ── Load Photos ──
  async function loadPhotos(reset = true) {
    if (reset) { photosData = []; photosLastKey = null; }
    const grid = document.getElementById("galleryGrid");
    if (!grid) return;

    const cid = (window._adminState && window._adminState.cid) || (new URLSearchParams(window.location.search)).get("cid") || "";
    if (!cid) {
      grid.innerHTML = '<div class="col-span-full text-amber-400 text-sm text-center py-8">⚠️ CID missing</div>';
      return;
    }

    if (reset) grid.innerHTML = '<div class="col-span-full text-slate-500 text-sm text-center py-8"><i class="fa-solid fa-circle-notch fa-spin mr-2"></i>Loading...</div>';

    try {
      const res = await adminApi("admin_list_photos", { limit: 100, last_key: photosLastKey || undefined });
      const newPhotos = (res.photos || []).filter(p => p.url);
      photosData = reset ? newPhotos : [...photosData, ...newPhotos];
      photosLastKey = res.last_key || null;

      renderPhotosGrid(reset);
      const tot = document.getElementById("photosTotal");
      if (tot) tot.textContent = `${photosData.length}${photosLastKey ? "+" : ""} photos`;
      const btn = document.getElementById("loadMorePhotosBtn");
      if (btn) btn.classList.toggle("hidden", !photosLastKey);
    } catch(e) {
      if (grid) grid.innerHTML = `<div class="col-span-full text-red-400 text-sm text-center py-8">Error: ${esc(e.message)}</div>`;
    }
  }

  function renderPhotosGrid(reset = true) {
    const grid = document.getElementById("galleryGrid");
    if (!grid) return;
    if (reset) grid.innerHTML = "";
    const startIdx = reset ? 0 : grid.children.length;

    photosData.slice(startIdx).forEach((photo, relIdx) => {
      const absIdx = startIdx + relIdx;
      const div = document.createElement("div");
      div.className = "relative aspect-square bg-slate-800 rounded overflow-hidden cursor-pointer group";

      const img = document.createElement("img");
      img.src = photo.url;
      img.loading = "lazy";
      img.className = "w-full h-full object-cover group-hover:scale-105 transition-transform duration-200";

      // Hover overlay with date
      const overlay = document.createElement("div");
      overlay.className = "absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-all flex flex-col justify-end p-1 opacity-0 group-hover:opacity-100";
      const dateStr = photo.form_date || (photo.created_at_iso || "").slice(0,10) || "";
      overlay.innerHTML = `<span class="text-[9px] text-white/90 leading-tight truncate">${esc(photo.program_name || photo.form_type || "")}</span>
        <span class="text-[8px] text-white/60">${esc(dateStr)}</span>`;

      div.appendChild(img);
      div.appendChild(overlay);
      div.addEventListener("click", () => openSlide(absIdx));
      grid.appendChild(div);
    });

    if (!photosData.length && reset) {
      grid.innerHTML = '<div class="col-span-full text-slate-500 text-sm text-center py-8">कोई photos नहीं मिले</div>';
    }
  }

  // ── Photo Slideshow ──
  function openSlide(idx) {
    slideIdx = idx;
    showSlide();
    document.getElementById("photoSlideOverlay").classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function closeSlide() {
    document.getElementById("photoSlideOverlay").classList.add("hidden");
    document.body.style.overflow = "";
  }

  function showSlide() {
    const photo = photosData[slideIdx];
    if (!photo) return;

    // Image
    document.getElementById("photoSlideImg").src = photo.url;
    document.getElementById("photoSlideCounter").textContent = `${slideIdx + 1} / ${photosData.length}`;
    document.getElementById("photoSlideTitle").textContent = photo.program_name || photo.form_type || "Photo";

    // Event Info (right panel)
    const info = document.getElementById("photoSlideEventInfo");
    const rows = [
      ["📅 दिनांक", photo.form_date || photo.created_at_iso?.slice(0,10)],
      ["🗺️ जिला", photo.district],
      ["📋 Form", photo.form_type],
      ["🏷️ Program", photo.program_name],
    ].filter(r => r[1]);

    info.innerHTML = rows.map(([k,v]) =>
      `<div class="flex gap-2"><span class="text-slate-500 text-xs shrink-0">${esc(k)}</span><span class="text-xs text-slate-200 break-words">${esc(v)}</span></div>`
    ).join("") || '<div class="text-slate-500 text-xs">कोई details नहीं</div>';

    // इस event की और photos (same entry_id या same form_date+district)
    const eventPhotos = photosData.filter((p, i) => i !== slideIdx && (
      (photo.entry_id && p.entry_id === photo.entry_id) ||
      (photo.form_date && p.form_date === photo.form_date && p.district === photo.district && p.form_type === photo.form_type)
    )).slice(0, 12);

    const epGrid = document.getElementById("photoSlideEventPhotos");
    if (eventPhotos.length) {
      epGrid.innerHTML = eventPhotos.map((p, i) =>
        `<img src="${esc(p.url)}" class="aspect-square object-cover rounded cursor-pointer hover:opacity-80 w-full"
              onclick="window._galleryGoTo(${photosData.indexOf(p)})" />`
      ).join("");
    } else {
      epGrid.innerHTML = '<div class="col-span-4 text-slate-600 text-[10px] text-center py-2">यही एक photo है इस event से</div>';
    }
  }

  window._galleryGoTo = function(idx) { slideIdx = idx; showSlide(); };

  // Navigation
  document.getElementById("photoSlidePrev")?.addEventListener("click", () => {
    slideIdx = (slideIdx - 1 + photosData.length) % photosData.length;
    showSlide();
  });
  document.getElementById("photoSlideNext")?.addEventListener("click", () => {
    slideIdx = (slideIdx + 1) % photosData.length;
    showSlide();
  });
  document.getElementById("photoSlideClose")?.addEventListener("click", closeSlide);
  document.addEventListener("keydown", e => {
    if (document.getElementById("photoSlideOverlay")?.classList.contains("hidden")) return;
    if (e.key === "ArrowLeft") { slideIdx = (slideIdx - 1 + photosData.length) % photosData.length; showSlide(); }
    if (e.key === "ArrowRight") { slideIdx = (slideIdx + 1) % photosData.length; showSlide(); }
    if (e.key === "Escape") closeSlide();
  });

  // Refresh + Load more
  document.getElementById("galleryRefreshBtn")?.addEventListener("click", () => loadPhotos(true));
  document.getElementById("loadMorePhotosBtn")?.addEventListener("click", () => loadPhotos(false));

  // Gallery tab click पर auto-load
  document.addEventListener("click", e => {
    const btn = e.target.closest("[data-tab]");
    if (btn && btn.dataset.tab === "gallery" && !photosData.length) {
      setTimeout(() => loadPhotos(true), 200);
    }
  });
})();
