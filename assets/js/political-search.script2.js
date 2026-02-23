    // JS Logic remains strictly the same
    function previewImage(inputEl) {
      try {
        const file = inputEl && inputEl.files && inputEl.files[0];
        const preview = document.getElementById("preview");
        const placeholder = document.getElementById("uploadPlaceholder");
        const scanLine = document.getElementById("scanLine");
        if (!preview) return;
        if (!file) {
          preview.src = ""; preview.classList.add("hidden");
          if (placeholder) placeholder.classList.remove("hidden");
          if (scanLine) scanLine.classList.add("hidden");
          return;
        }
        const url = URL.createObjectURL(file);
        preview.src = url; preview.classList.remove("hidden");
        if (placeholder) placeholder.classList.add("hidden");
        if (scanLine) scanLine.classList.remove("hidden");
        // Also set as profile avatar thumbnail
        const avatarImg = document.getElementById('profileAvatarImg');
        const avatarPlaceholder = document.getElementById('profileAvatarPlaceholder');
        if (avatarImg) {
          avatarImg.src = url;
          avatarImg.classList.remove('hidden');
          if (avatarPlaceholder) avatarPlaceholder.classList.add('hidden');
        }
        // On mobile: if selfieInput (camera zone), auto-submit after short delay
        if (inputEl.id === 'selfieInput') {
          // Only auto-submit on actual mobile devices, not desktop
          const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
          if (isMobile) {
            setTimeout(() => {
              const searchBtn = document.getElementById('searchBtn');
              if (searchBtn && !searchBtn.disabled) searchBtn.click();
            }, 500);
          }
        }
      } catch (e) { console.error(e); }
    }

    function setImgSrcWithRetry(imgEl, url, maxRetries = 2) {
      if (!imgEl) return;
      let attempt = 0;
      imgEl.referrerPolicy = "no-referrer";
      const load = () => { imgEl.src = url; };
      imgEl.onerror = () => {
        if (attempt < maxRetries) { attempt++; setTimeout(load, 350 * attempt); return; }
        imgEl.src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40' viewBox='0 0 24 24' fill='none' stroke='%23475569' stroke-width='1.5'%3E%3Crect x='3' y='3' width='18' height='18' rx='2'/%3E%3Ccircle cx='8.5' cy='8.5' r='1.5'/%3E%3Cpolyline points='21 15 16 10 5 21'/%3E%3C/svg%3E";
      };
      load();
    }
    function getBestThumbUrl(obj, fallbackUrl) {
      if (!obj) return fallbackUrl;
      return obj.thumb_url || obj.thumbUrl || obj.thumbnail_url || obj.thumbnailUrl || fallbackUrl;
    }
  
