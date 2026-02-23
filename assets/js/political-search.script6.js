  (function(){
    // ── Service Worker ──
    if ('serviceWorker' in navigator) {
      try {
        const sw = 'self.addEventListener("install",e=>{self.skipWaiting();});self.addEventListener("fetch",e=>{e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)));});';
        const blob = new Blob([sw], {type:'text/javascript'});
        navigator.serviceWorker.register(URL.createObjectURL(blob)).catch(()=>{});
      } catch(e) {}
    }
    // ── Android Install Prompt ──
    let _dp = null;
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault(); _dp = e; _showPWABanner();
    });
    function _showPWABanner() {
      if (document.getElementById('pwaBanner')) return;
      const b = document.createElement('div');
      b.id = 'pwaBanner'; b.className = 'pwa-banner';
      const ic = document.createElement('div'); ic.className = 'pwa-icon-box';
      ic.innerHTML = '<i class="fa-solid fa-bolt" style="color:#02050A;font-size:20px;"></i>';
      const tx = document.createElement('div'); tx.style.cssText = 'flex:1;min-width:0;';
      tx.innerHTML = '<div style="font-family:Outfit,sans-serif;font-weight:800;color:#fff;font-size:14px;margin-bottom:3px;">EventLens AI Install करें</div><div style="font-family:Outfit,sans-serif;color:#94a3b8;font-size:11px;">Home Screen पर add करें — faster access</div>';
      const bts = document.createElement('div'); bts.style.cssText='display:flex;gap:8px;flex-shrink:0;';
      const ib = document.createElement('button'); ib.className='pwa-install-btn'; ib.textContent='Install';
      const db = document.createElement('button'); db.className='pwa-dismiss-btn'; db.textContent='✕';
      bts.appendChild(ib); bts.appendChild(db);
      b.appendChild(ic); b.appendChild(tx); b.appendChild(bts);
      document.body.appendChild(b);
      ib.onclick = async () => { if(_dp){_dp.prompt();const r=await _dp.userChoice;if(r.outcome==='accepted'){b.style.opacity='0';setTimeout(()=>b.remove(),300);}_dp=null;}};
      db.onclick = () => { b.style.transition='all 0.3s';b.style.opacity='0';setTimeout(()=>b.remove(),300); };
    }
    // ── iOS Safari Hint ──
    if (/iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream && !navigator.standalone && !sessionStorage.getItem('el_ios')) {
      sessionStorage.setItem('el_ios','1');
      setTimeout(() => {
        if (document.getElementById('pwaBanner')) return;
        const h = document.createElement('div'); h.className = 'pwa-hint';
        const hr = document.createElement('div'); hr.className = 'pwa-hint-row';
        const ic2 = document.createElement('div'); ic2.className = 'pwa-icon-box';
        ic2.innerHTML = '<i class="fa-solid fa-bolt" style="color:#02050A;font-size:18px;"></i>';
        const tt = document.createElement('div'); tt.style.cssText='flex:1;font-family:Outfit,sans-serif;font-weight:800;color:#fff;font-size:13px;';
        tt.textContent = 'Home Screen पर Install करें';
        const cl = document.createElement('button'); cl.style.cssText='background:none;border:none;color:#64748b;font-size:18px;cursor:pointer;flex-shrink:0;line-height:1;';
        cl.innerHTML='&times;'; cl.onclick=()=>h.remove();
        hr.appendChild(ic2); hr.appendChild(tt); hr.appendChild(cl);
        const ins = document.createElement('div'); ins.className = 'pwa-hint-text';
        ins.innerHTML = 'Safari में <b style="color:#D4A017;">Share ↑</b> tap करें → <b style="color:#D4A017;">"Add to Home Screen"</b> चुनें';
        h.appendChild(hr); h.appendChild(ins);
        document.body.appendChild(h);
        setTimeout(()=>{ if(h.parentNode){h.style.transition='all 0.4s';h.style.opacity='0';setTimeout(()=>h.remove(),400);} }, 8000);
      }, 3000);
    }
  })();
  
