    // === EventLens Admin Console Live Preview Bridge (2026-02-17) ===
    (function() {
      const __ft = (typeof FORM_TYPE !== "undefined") ? FORM_TYPE : ((typeof FORM_TYPE_RAW !== "undefined") ? FORM_TYPE_RAW : "");
      const __cid = (qs("cid") || qs("collection_id") || qs("cid") || "").trim();

      function __applyPreview(payload) {
        try {
          const fb = window.__EL_PREVIEW_FALLBACKS || {};
          applyBrandingFromConfig(payload, __ft, fb.title || "", fb.subtitle || "", fb.tagline || "", fb.iconId || "default-icon");

          // Keep tagline visibility consistent
          const tg = document.getElementById("org-tagline");
          if (tg) {
            if ((tg.textContent || "").trim()) tg.classList.remove("hidden");
            else tg.classList.add("hidden");
          }
        } catch(e) {}
      }

      window.addEventListener("message", (ev) => {
        const d = ev && ev.data;
        if (!d || typeof d !== "object") return;
        if (d.type !== "EL_PREVIEW_SETTINGS") return;
        if (d.form_type && __ft && d.form_type !== __ft) return;
        if (d.cid && __cid && d.cid !== __cid) return;
        __applyPreview(d.payload || {});
      });

      try {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({ type: "EL_PREVIEW_READY", cid: __cid, form_type: __ft }, "*");
        }
      } catch(e) {}

      window.__EL_applyPreviewSettings = __applyPreview;
    })();
  
