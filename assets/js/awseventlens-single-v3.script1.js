  /* ================= CONFIGURATION ================= */
  const API_BASE = "https://oel3deh9q3.execute-api.ap-south-1.amazonaws.com/prod";
  
  // Political HTTP API (stage-less uses $default; fallback tries /prod)
  const POLITICAL_API_BASE = 'https://vxid0yoovj.execute-api.ap-south-1.amazonaws.com';
const COGNITO_DOMAIN = "https://ap-south-1mva8s6f3w.auth.ap-south-1.amazoncognito.com";
  const CLIENT_ID = "6j3gec3kk0q0ktkals8cr8s367";
  const HOSTED_UI = `${COGNITO_DOMAIN}/login?client_id=${CLIENT_ID}&response_type=code&scope=email+openid+profile&redirect_uri=${encodeURIComponent(window.location.origin + window.location.pathname)}`;

  
  /* ================= PLAN LABEL HELPERS ================= */
  function prettyPlan(p){
    const x = String(p||"").toLowerCase();
    if(x==="trial"||x==="free") return "Trial (2GB/14D)";
    if(x==="starter") return "Starter (50GB)";
    if(x==="basic") return "Basic (200GB)";
    if(x==="pro") return "Pro (1TB)";
    if(x==="studio"||x==="enterprise") return "Studio (5TB)";
    return p || "-";
  }

/* ================= AUTH TOKEN PICKER ================= */
  function parseJwtPayload(jwt){
    try{
      const part = jwt.split('.')[1];
      const base = part.replace(/-/g,'+').replace(/_/g,'/');
      const json = decodeURIComponent(atob(base).split('').map(c => '%' + ('00'+c.charCodeAt(0).toString(16)).slice(-2)).join(''));
      return JSON.parse(json);
    }catch(e){ return null; }
  }
  function pickJwtForApi(){
    const idT = localStorage.getItem('idToken');
    const accT = localStorage.getItem('accessToken');
    // Prefer ID token for API Gateway JWT authorizers (aud = client_id)
    if(idT) return idT;
    return accT || null;
  }

/* ================= STATE MANAGEMENT ================= */
  let idToken = localStorage.getItem('idToken');
  let accessToken = localStorage.getItem('accessToken');
  let jwtToken = pickJwtForApi();
  let curCol = null;
  let allCols = [];
  let curEvents = [];
  let uploadQueue = [];
  let currentPhotos = [];
  let currentPhotoIndex = -1;
  let previewMode = 'mobile';

  // LINK HISTORY PERSISTENCE
  let linkHistory = JSON.parse(localStorage.getItem(getLinksStorageKey())) || [];
  let isSingleView = false;

  // SUPER ADMIN FLAG
  let isSuperAdmin = false;

  // IMPERSONATION STATE
  let impersonationInfo = JSON.parse(localStorage.getItem('impersonationInfo') || 'null');

  // SUPER ADMIN DATA CACHE
  let photographersCache = [];

  /* ================= API HELPERS ================= */
  const $ = (s) => document.querySelector(s);

  const showToast = (msg, type='success') => {
    const t = $('#toast');
    const icon = (type === 'error')
      ? '<i class="fa-solid fa-triangle-exclamation"></i>'
      : (type === 'info' ? '<i class="fa-solid fa-circle-info"></i>' : '<i class="fa-solid fa-check-circle"></i>');
    t.innerHTML = `${icon} ${msg}`;
    t.className = `show ${type}`;
    setTimeout(() => t.className = '', 3500);
  };

  function parseJwt (token) {
    try {
      var base64Url = token.split('.')[1];
      var base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
      var jsonPayload = decodeURIComponent(window.atob(base64).split('').map(function(c) {
          return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
      }).join(''));
      return JSON.parse(jsonPayload);
    } catch(e) { return {}; }
  }

  function escJsSingle(str) {
    return String(str ?? '')
      .replace(/\\/g, '\\\\')
      .replace(/'/g, "\\'")
      .replace(/\r/g, '\\r')
      .replace(/\n/g, '\\n');
  }

  /* ================= AUTHENTICATION ================= */
  window.addEventListener('load', async () => {
    const params = new URLSearchParams(location.search);
    if(params.has('code')){
      await exchangeCode(params.get('code'));
      return;
    }

    if(!idToken && !accessToken) {
      showView('vLogin');
    } else {
      $('#btnLogout').classList.remove('hidden');

      // impersonation UI
      const impUserId = localStorage.getItem('impersonateUserId');
      if(impUserId) {
        $('#btnBackToSuperAdmin').classList.remove('hidden');
        $('#impBadge').classList.remove('hidden');
        $('#impName').textContent = localStorage.getItem('impersonateStudioName') || localStorage.getItem('impersonateEmail') || impUserId || '-';
      }

      // Check if Super Admin (groups/email)  // FIX: groups claim is in Access Token
      const payloadId = parseJwt(idToken || '');
      const payloadAcc = parseJwt(accessToken || idToken || '');
      const groups = payloadAcc['cognito:groups'] || payloadAcc['groups'] || payloadId['cognito:groups'] || payloadId['groups'] || [];
      const email = (payloadId.email || payloadAcc.email || '').toLowerCase();
      try{ if(email) localStorage.setItem('meEmail', email); }catch(e){}

      // Basic Super Admin Detection
      const gArr = Array.isArray(groups) ? groups : (typeof groups === 'string' ? groups.split(',') : []);
      const ok = gArr.some(g => String(g).toLowerCase().includes('master') || String(g).toLowerCase().includes('admin')) || ['admin@eventlens.com','anusonimds@gmail.com'].includes(email);
      if(ok) {
        isSuperAdmin = true;
        $('#saBadge').classList.remove('hidden');
        $('#userBadge').textContent = 'Super Admin';
      } else {
        $('#userBadge').textContent = 'Photographer';
      }

      if (impUserId) {
        $('#userBadge').textContent = 'Photographer (Read-Only)';
      }

      $('#btnLogin').classList.add('hidden');
      route('dashboard');
    }

    document.addEventListener('keydown', (e) => {
      if(!$('#lightbox').classList.contains('open')) return;
      if(e.key === 'Escape') closeLightbox();
      if(!isSingleView) {
        if(e.key === 'ArrowLeft') navLightbox(-1);
        if(e.key === 'ArrowRight') navLightbox(1);
      }
    });
  });

  async function exchangeCode(code){
    showToast('Authenticating...', 'info');
    try {
      const res = await fetch(`${COGNITO_DOMAIN}/oauth2/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: CLIENT_ID,
          code: code,
          redirect_uri: window.location.origin + window.location.pathname
        })
      });
      const data = await res.json();
      if(data.id_token){
        localStorage.setItem('idToken', data.id_token);
        if(data.access_token) localStorage.setItem('accessToken', data.access_token);
        jwtToken = pickJwtForApi();
        // clear impersonation on fresh login
        localStorage.removeItem('impersonateUserId');
        localStorage.removeItem('impersonateStudioName');
        localStorage.removeItem('impersonateEmail');
        localStorage.removeItem('impersonateDetails');
        window.location.href = window.location.origin + window.location.pathname;
      } else {
        showToast('Login Failed', 'error');
      }
    } catch(e) { showToast(e.message, 'error');
          // Fallback: Try to compute from cached list
          updateSuperAdminCardsFromCache(); }
  }

  function doLogin(){ location.href = HOSTED_UI; }
  function doLogout() { localStorage.clear(); location.reload(); }

  /* ================= IMPROVED API HELPER ================= */
  async function api(path, body){
    // STANDARD BEHAVIOR: Use ID token for JWT authorizers
    jwtToken = pickJwtForApi();
    const tokenToUse = jwtToken;

    const opts = {
      method: 'POST',
      headers: (() => { const h = { 'Content-Type': 'application/json' }; if(tokenToUse) h['Authorization'] = `Bearer ${tokenToUse}`; return h; })()
    };

    // Known GET endpoints (no body)
    if(!body && (
      path.includes('account-status') ||
      path.includes('get-collections') ||
      path.includes('get-branding')
    )) {
      opts.method = 'GET';
    } else if (body) {
      opts.method = 'POST';
      opts.body = JSON.stringify(body);
    }

    const r = await fetch(`${API_BASE}${path}`, opts);

    if(!r.ok) {
      let errorDetail = `API Error ${r.status}`;
      try {
        const errData = await r.json();
        const backendMsg = errData.message || errData.error;
        if(backendMsg) errorDetail += `: ${backendMsg}`;
      } catch(e) {
        try {
          const txt = await r.text();
          if(txt && txt.length < 200) errorDetail += `: ${txt}`;
        } catch(ex){}
      }
      throw new Error(errorDetail);
    }
    return r.json();
  }

  /* ================= POLITICAL API HELPER (HTTP API STAGE SAFE) ================= */
  async function politicalApi(path, body){
    jwtToken = pickJwtForApi();
    const tokenToUse = jwtToken;
    const opts = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    };
    if(tokenToUse) opts.headers['Authorization'] = `Bearer ${tokenToUse}`;
    if(body) opts.body = JSON.stringify(body);

    const bases = [POLITICAL_API_BASE, POLITICAL_API_BASE + '/prod'];
    let lastErr = null;

    for(const base of bases){
      try{
        const r = await fetch(`${base}${path}`, opts);
        if(!r.ok){
          let errorDetail = `API Error ${r.status}`;
          try {
            const errData = await r.json();
            const backendMsg = errData.message || errData.error;
            if(backendMsg) errorDetail += `: ${backendMsg}`;
          } catch(e) {
            try { const txt = await r.text(); if(txt && txt.length < 200) errorDetail += `: ${txt}`; } catch(ex){}
          }
          throw new Error(errorDetail);
        }
        return r.json();
      } catch(e){
        lastErr = e;
      }
    }

    throw lastErr || new Error('Political API failed');
  }


  /* ================= MASTER ADMIN API (FIXED: POST ONLY) ================= */
  async function masterApi(action, payload = {}) {
    // FIX: Always use POST /master/photographer for all admin actions
    const url = `${API_BASE}/master/photographer`;
    
    // Construct the body for the Python Lambda
    let body = {
        action: action,
        payload: payload
    };

    // Fallback: Map UI actions to Backend Actions
    if (action === 'get_photographer_details') {
        // This is supported by backend now
    } else if (action === 'global_stats') {
        body.action = 'global_stats';
    }
    // Try ID token first (best for API Gateway JWT authorizer), then fallback to Access token if needed
    const primaryToken = idToken || accessToken || "";
    const fallbackToken = (accessToken && accessToken !== primaryToken) ? accessToken : (idToken && idToken !== primaryToken ? idToken : "");

    async function _doFetch(tokenStr){
        const hdrs = { 'Content-Type': 'application/json' };
        if(tokenStr) hdrs['Authorization'] = `Bearer ${tokenStr}`;
        return fetch(url, { method: 'POST', headers: hdrs, body: JSON.stringify(body) });
    }

    let res = await _doFetch(primaryToken);

    // If authorizer rejects token type/audience, retry once with fallback token
    if(res.status === 401 && fallbackToken){
        res = await _doFetch(fallbackToken);
    }

    if(!res.ok) {
        let msg = res.statusText;
        try { const err = await res.json(); msg = err.message || err.error || msg; } catch(e){}
        throw new Error(`API Error (${res.status}): ${msg}`);
    }

    const data = await res.json();
    return data;
  }

  /* ================= ROUTING ================= */
  function route(dest){
    if(dest === 'dashboard'){
      loadDashboard();
      showView('vDash');
    }
  }

  function showView(id){
    document.querySelectorAll('.view').forEach(e => e.classList.remove('show'));
    const target = $(`#${id}`);
    if(target) target.classList.add('show');
    window.scrollTo(0,0);
  }

  function setTab(id){
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));

    const tabBtn = document.querySelector(`.tab[onclick*="'${id}'"]`);
    if(tabBtn) tabBtn.classList.add('active');

    const content = $(`#${id}`);
    if(content) content.classList.add('active');

    if(curCol) {
      if(id === 'tGal') loadPhotos(true);
      if(id === 'tLeads') loadLeads();
      
      if(id === 'tPol') { try{ updatePoliticalLinkUI(); }catch(e){} }
if(id === 'tClient') loadClientSelections();
      if(id === 'tLink') renderLinkHistory();
      try{ updatePoliticalLinkUI(); }catch(e){}
      if(id === 'tSettings') loadSettings();
      if(id === 'tEvents') loadEvents();
    }
  }

  /* ================= DASHBOARD & COLLECTIONS ================= */
  async function loadDashboard(){
    const impUserId = localStorage.getItem('impersonateUserId');

    // --- CASE 1: STRICT SUPER ADMIN (Not Impersonating) ---
    // Added strict check: If Super Admin AND NOT Impersonating, HIDE photographer UI completely.
    if (isSuperAdmin && !impUserId) {
      // Show Admin UI
      $('#saSection').classList.remove('hidden');
      
      // Hide Photographer UI (Collections, Personal KPIs)
      $('#phStatsGrid').classList.add('hidden');
      $('#phCollectionsCard').classList.add('hidden');
      
      // Load Admin Data
      loadSuperAdminStats(); // No await to parallel load
      loadPhotographers();
      return; 
    }

    // --- CASE 2: PHOTOGRAPHER OR IMPERSONATION ---
    // Hide Admin UI
    $('#saSection').classList.add('hidden');
    
    // Show Photographer UI
    $('#phStatsGrid').classList.remove('hidden');
    $('#phCollectionsCard').classList.remove('hidden');

    // IMPERSONATION MODE: Strictly use Summary (Read-Only) to avoid 401s
    if (impUserId) {
       await loadImpersonatedDashboard(impUserId);
       return;
    }

    // REGULAR PHOTOGRAPHER MODE
    $('#btnCreateCol').disabled = false; // Enable create button for owner
    
    try {
      const [cData, sData] = await Promise.all([
        api('/get-collections'),
        api('/account-status').catch(()=>({}))
      ]);
      // POLITICAL ACCOUNTS: stay on the SAME common dashboard (no redirect)
      if (sData.account_type === 'political' || (sData.studio_name && sData.studio_name.toLowerCase().includes('bjp'))) {
        try { showToast('Political account detected — staying in common dashboard.', 'info'); } catch(e) {}
        try {
          // Open Unified Link Generator tab (includes Political Public Link Generator)
          setTimeout(() => { try { setTab('tLink'); document.getElementById('polCid')?.focus(); } catch(e) {} }, 50);
        } catch(e) {}
      }
            // Robust parse: API may return Items/items/collections
      const _items = (cData && (cData.Items || cData.items || cData.collections || cData.data)) || [];
      allCols = (Array.isArray(_items) ? _items : []).sort((a,b) => new Date((b||{}).created_at || 0) - new Date((a||{}).created_at || 0));

      let realTotalPhotos = allCols.reduce((sum, c) => sum + (Number(c.total_photo_count || c.photo_count || c.totalPhotos || c.photos) || 0), 0);
      let realTotalStorage = allCols.reduce((sum, c) => sum + (Number(c.storage_bytes || c.storageBytes || c.bytes) || 0), 0);

      $('#dCols').textContent = allCols.length;
      $('#dPhotos').textContent = realTotalPhotos > 0 ? realTotalPhotos.toLocaleString() : "0";
      $('#dStorage').textContent = realTotalStorage > 0 ? formatBytes(realTotalStorage) : "0 B";
      $('#dStatus').textContent = (sData && (sData.status || sData.account_status)) ? (sData.status || sData.account_status) : 'Active';

      // Deep compute per collection from events (non-breaking)
      if (allCols.length > 0) {
        (async () => {
          let updatedP = 0;
          let updatedS = 0;

          const promises = allCols.map(async (col) => {
            try {
              const evData = await api('/get-events', { collection_id: col.collection_id });
              const evs = evData.events || [];
              let cP = 0, cS = 0;
              evs.forEach(e => { cP += (Number(e.photo_count)||0); cS += (Number(e.storage_bytes)||0); });
              col.total_photo_count = cP;
              col.storage_bytes = cS;
              return { p: cP, s: cS };
            } catch(e) { return { p: 0, s: 0 }; }
          });

          const results = await Promise.all(promises);
          results.forEach(r => { updatedP += r.p; updatedS += r.s; });

          $('#dPhotos').textContent = updatedP.toLocaleString();
          $('#dStorage').textContent = formatBytes(updatedS);
          renderCollectionList();
        })();
      }

      renderCollectionList();
    } catch(e) {
      // If API fails (e.g. 403 because Admin tried to call get-collections directly), show error but keep UI clean
      if(isSuperAdmin) {
          // Double check safety net
           $('#phStatsGrid').classList.add('hidden');
           $('#phCollectionsCard').classList.add('hidden');
           $('#saSection').classList.remove('hidden');
      } else {
        showToast(e.message, 'error');
          // Fallback: Try to compute from cached list
          updateSuperAdminCardsFromCache();
      }
    }
  }

  async function loadImpersonatedDashboard(userId) {
    try {
      let details = null;
      
      // Try to load cached data first for instant UI
      try {
        const cached = localStorage.getItem('impersonateDetails');
        if (cached) details = JSON.parse(cached);
      } catch (e) {}

      // If missing data, fetch from backend
      if (!details || !details.collections) {
        details = await masterApi('get_photographer_details', { user_id: userId });
        localStorage.setItem('impersonateDetails', JSON.stringify(details || {}));
      }

      // FIX: Force update KPIs immediately from admin data
      if (details) {
          const pCount = details.photos_uploaded || 0;
          const sBytes = details.used_data_bytes || details.used_storage_bytes || 0;
          const statusStr = (details.status || details.account_status || 'Active');

          $('#dPhotos').textContent = Number(pCount).toLocaleString();
          $('#dStorage').textContent = formatBytes(sBytes);
          $('#dStatus').textContent = statusStr;
      }

      // Render Collection List from the Array returned by 'get_photographer_details'
      if (details && Array.isArray(details.collections)) {
          const collections = details.collections;
          $('#dCols').textContent = collections.length;
          
          allCols = collections.map(c => ({
            collection_id: c.collection_id,
            name: c.name,
            created_at: c.created_at,
            total_photo_count: c.total_photo_count || 0,
            storage_bytes: c.storage_bytes || c.total_storage_bytes || 0,
            branding: c.branding || null
          }));

          renderCollectionList();
          
          // Disable creation in Read-Only mode
          $('#btnCreateCol').disabled = true;
          showToast('Viewing as Admin (Read-Only)', 'info');
      } else {
          // If no collection array, show empty state
          $('#dCols').textContent = "0";
          $('#colList').innerHTML = `<div style="text-align:center; padding:20px; color:#666;">No collections found for this user.</div>`;
      }

    } catch (e) {
      console.error("Impersonation Load Error:", e);
      $('#dPhotos').textContent = "0";
      $('#dStorage').textContent = "0 B";
      showToast('Failed to load photographer details', 'error');
    }
  }

  function renderCollectionList() {
    const colList = $('#colList');
    if(!allCols || allCols.length === 0) {
      colList.innerHTML = `<div style="text-align:center; padding: 40px; color:#555;">No collections found. Create one!</div>`;
      return;
    }

    colList.innerHTML = allCols.map((c, i) => `
      <div class="col-card" onclick="openCol(${i})">
        <div class="col-title">${escapeHtml(c.name)}</div>
        <div class="col-meta">
          <span><i class="fa-regular fa-calendar"></i> ${c.created_at ? new Date(c.created_at).toLocaleDateString() : '-'}</span>
          <span><i class="fa-solid fa-images"></i> ${Number(c.total_photo_count||0)} Photos</span>
          <span><i class="fa-solid fa-database"></i> ${formatBytes(Number(c.storage_bytes||0))}</span>
        </div>
        <div class="col-actions">
          <button class="btn secondary" style="padding: 8px 16px; font-size: 12px;">Manage</button>
          <button class="btn danger" onclick="event.stopPropagation(); delCol('${escJsSingle(c.collection_id)}')"><i class="fa-solid fa-trash"></i></button>
        </div>
      </div>
    `).join('');
  }

  function toggleNewCol(show){ show ? $('#newColBox').classList.remove('hidden') : $('#newColBox').classList.add('hidden'); }

  async function createCollection(){
    if (localStorage.getItem('impersonateUserId')) { showToast('Read-only in Super Admin view', 'info'); return; }

    const name = $('#ncName').value;
    if(!name) return;
    showToast('Creating...', 'info');
    await api('/upsert-collection', { name });
    toggleNewCol(false); $('#ncName').value = '';
    loadDashboard();
  }

  async function delCol(id){
    if (localStorage.getItem('impersonateUserId')) { showToast('Read-only in Super Admin view', 'info'); return; }

    if(confirm("Permanently delete this collection?")){
      try {
        await api('/delete-collection', { collection_id: id });
        loadDashboard();
        showToast("Collection Deleted Successfully");
      } catch (e) {
        console.error("Delete failed:", e);
        showToast(e.message, 'error');
          // Fallback: Try to compute from cached list
          updateSuperAdminCardsFromCache();
      }
    }
  }

  async function openCol(index){
    curCol = allCols[index];
    if (curCol) {
      showView('vCol');
      $('#cdTitle').textContent = curCol.name;
      $('#cdId').textContent = `ID: ${curCol.collection_id}`;
      setTab('tGal');
      
      // If impersonating, we can try to fetch events via read-only flow if supported, 
      // otherwise events table will just be empty or fail gracefully
      await loadEvents();
    }
  }

  /* ================= SUPER ADMIN: KPIs ================= */
  async function loadSuperAdminStats(){
    try {
      const r = await masterApi('global_stats', {});
      // FIX: Improved Stats Parsing & Default Handling
      $('#saTotalPhotographers').textContent = (r.total_photographers ?? '-');
      $('#saTotalCollections').textContent = (r.total_collections ?? '-');
      $('#saTotalUploads').textContent = (r.total_photos_uploaded ?? '-');
      $('#saTotalGuestSearch').textContent = (r.total_guest_searches ?? '-');
      $('#saTotalSearchResults').textContent = (r.total_search_results ?? '-');
      
      // Ensure bytes are parsed correctly even if string
      const usedBytes = parseInt(r.used_data_bytes || r.total_storage_used || 0, 10);
      const approxBill = computeApproxBillINR(usedBytes, Number(r.total_photos_uploaded||0), Number(r.total_guest_searches||0));
      $('#saTotalUsedData').textContent = `${formatBytes(usedBytes)} | ₹${approxBill.toFixed(2)}`;

      $('#saTotalPoliticalEntries').textContent = String(r.total_political_entries || 0);
      $('#saTotalPoliticalFaces').textContent = String(r.total_political_faces || 0);
    } catch(e) {
      if(e.message.includes("AccessDenied")) {
          console.warn("Permission Error on Backend:", e);
          // Fallback: Try to compute from cached list
          updateSuperAdminCardsFromCache();
      } else {
          showToast(e.message, 'error');
          // Fallback: Try to compute from cached list
          updateSuperAdminCardsFromCache();
      }
    }
  }

  /* ================= SUPER ADMIN: PHOTOGRAPHERS ================= */
  function toggleNewUser(show) { 
      show ? $('#newUserBox').classList.remove('hidden') : $('#newUserBox').classList.add('hidden');
      if(show) toggleAccountTypeUI(); // Trigger UI update on open
  }

  // FIX 1: Dynamic Label Change
  function toggleAccountTypeUI() {
      const type = document.getElementById('nuType').value;
      const label = document.getElementById('lblName');
      const input = document.getElementById('nuName');
      
      if(type === 'political') {
          label.innerText = 'Organization Name';
          input.placeholder = 'e.g. BJP Mandsaur';
      } else {
          label.innerText = 'Studio Name';
          input.placeholder = 'e.g. Rahul Photography';
      }
  }

  async function loadPhotographers() {
    if(!isSuperAdmin) return;
    $('#tblPhotographers').innerHTML = `<tr><td colspan="7" align="center" class="text-muted">Loading accounts...</td></tr>`;
    try {
      const data = await masterApi('list_photographers', {});
      photographersCache = data.photographers || [];
      renderPhotographersTable();
      // NEW: Fill Super Admin cards from table data (fallback)
      updateSuperAdminCardsFromCache();
      // NEW: Background refresh for accurate counts (sync with Photographer dashboard)
      enrichPhotographersCacheStats();
    } catch(e) {
      if(e.message.includes("AccessDenied")) {
          // Graceful degradation: show partial data if backend permission fails
          $('#tblPhotographers').innerHTML = `<tr><td colspan="7" align="center" class="text-danger">Backend Permission Error: AdminGetUser access denied. Please fix IAM Role.</td></tr>`;
      } else {
          $('#tblPhotographers').innerHTML = `<tr><td colspan="7" align="center" class="text-muted">Error: ${escapeHtml(e.message)}</td></tr>`;
      }
    }
  }

  // ================= SUPER ADMIN: STATS FALLBACK + AUTO SYNC =================
  function updateSuperAdminCardsFromCache(){
    try{
      const rows = (photographersCache || []);
      if(!rows || rows.length === 0) return;

      // Compute totals from loaded list (fallback if global_stats fails)
      const totalPhotographers = rows.length;
      let totalCollections = 0;
      let totalUploads = 0;
      let totalUsedBytes = 0;
      let totalGuestSearch = 0;
      let totalSearchResults = 0;

      const safeNum = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
      const safeCount = (v) => Array.isArray(v) ? v.length : safeNum(v);

      for(const u of rows){
        totalCollections += safeCount(u.collections);
        totalUploads += safeNum(u.photos_uploaded);
        totalUsedBytes += safeNum(u.used_data_bytes);
        totalGuestSearch += safeNum(u.guest_searches);
        totalSearchResults += safeNum(u.search_results);
      }

      // Update cards (only if elements exist)
      if($('#saTotalPhotographers')) $('#saTotalPhotographers').textContent = totalPhotographers.toLocaleString();
      if($('#saTotalCollections')) $('#saTotalCollections').textContent = totalCollections.toLocaleString();
      if($('#saTotalUploads')) $('#saTotalUploads').textContent = totalUploads.toLocaleString();
      if($('#saTotalGuestSearch')) $('#saTotalGuestSearch').textContent = totalGuestSearch.toLocaleString();
      if($('#saTotalSearchResults')) $('#saTotalSearchResults').textContent = totalSearchResults.toLocaleString();
      if($('#saTotalUsedData')) $('#saTotalUsedData').textContent = formatBytes(totalUsedBytes);

      // If Approx Bill card exists (in extended versions), update it too
      if($('#saApproxBill') && typeof computeApproxBillINR === 'function'){
        const est = computeApproxBillINR({ usedBytes: totalUsedBytes, photosUploaded: totalUploads, guestSearches: totalGuestSearch });
        $('#saApproxBill').textContent = formatINR(est.totalINR);
      }
    } catch(err){
      console.warn("updateSuperAdminCardsFromCache failed:", err);
    }
  }

  async function enrichPhotographersCacheStats(){
    try{
      // Prevent double-run
      if(window.__saEnrichRunning) return;
      window.__saEnrichRunning = true;

      const rows = (photographersCache || []).slice();
      if(rows.length === 0) { window.__saEnrichRunning = false; return; }

      // Concurrency limit (safe for Lambda/API)
      const BATCH = 3;

      for(let i=0;i<rows.length;i+=BATCH){
        const batch = rows.slice(i, i+BATCH);

        await Promise.all(batch.map(async (u) => {
          try{
            // Deep stats (same logic as Photographer dashboard, server-side)
            const det = await masterApi('get_photographer_details', { user_id: u.user_id });

            // Merge ONLY stats fields (do not overwrite UI-critical fields)
            if(det && typeof det === 'object'){
              if(det.collections !== undefined) {
                // NOTE: get_photographer_details returns 'collections' as an ARRAY (collection_list_full)
                // We ONLY need the COUNT for the Super Admin table/cards.
                if (Array.isArray(det.collections)) u.collections = det.collections.length;
                else u.collections = det.collections;
              }
              // Prefer explicit list field if present
              if (det.collection_list_full !== undefined && Array.isArray(det.collection_list_full)) {
                u.collections = det.collection_list_full.length;
              }
              if(det.photos_uploaded !== undefined) u.photos_uploaded = det.photos_uploaded;
              if(det.used_data_bytes !== undefined) u.used_data_bytes = det.used_data_bytes;
              if(det.limit_bytes !== undefined) u.limit_bytes = det.limit_bytes;
              if(det.guest_searches !== undefined) u.guest_searches = det.guest_searches;
              if(det.search_results !== undefined) u.search_results = det.search_results;
            }
          } catch(e){
            // Ignore per-user errors to keep dashboard usable
            console.warn("enrichPhotographersCacheStats user failed:", u.user_id, e.message || e);
          }
        }));

        // Re-render to reflect updated stats gradually (keeps UI same)
        renderPhotographersTable();
        updateSuperAdminCardsFromCache();
      }

      window.__saEnrichRunning = false;
    } catch(err){
      window.__saEnrichRunning = false;
      console.warn("enrichPhotographersCacheStats failed:", err);
    }
  }

  function renderPhotographersTable(){
    const q = ($('#saSearch').value || '').toLowerCase().trim();
    const st = ($('#saFilterStatus').value || '').toLowerCase().trim();

    let rows = (photographersCache || []).slice();
    if(q) rows = rows.filter(u => (u.studio_name||'').toLowerCase().includes(q) || (u.email||'').toLowerCase().includes(q) || (u.user_id||'').toLowerCase().includes(q));
    if(st) rows = rows.filter(u => String(u.account_status||'').toLowerCase() === st);

    const tbody = $('#tblPhotographers');
    if(rows.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" align="center" class="text-muted">No accounts found.</td></tr>`;
      return;
    }

    tbody.innerHTML = rows.map(u => {
      const enabledFlag = (u.enabled === undefined) ? true : !!u.enabled;
      const statusVal = String(u.account_status || 'active').toLowerCase();
      const isActive = (statusVal === 'active') && enabledFlag;
      const statusClass = isActive ? 'status-active' : 'status-disabled';
      const statusTxt = isActive ? 'Active' : 'Disabled';
      const plan = (u.plan || 'basic').toUpperCase();

      // Check account type
      // FIXED LOGIC: if account_type isn't explicitly set, default to photographer.
      const rawType = (u.account_type || '').toLowerCase();
      const isPolitical = (rawType === 'political' || (u.studio_name && u.studio_name.toLowerCase().includes('bjp')));
      
      const typeBadge = isPolitical 
        ? `<span class="tag-pill" style="border-color:#ff9800; color:#ff9800; background:rgba(255,106,0,0.1);"><i class="fa-solid fa-flag"></i> BJP / Political</span>` 
        : `<span class="tag-pill"><i class="fa-solid fa-camera"></i> Photo Studio</span>`;

      const usage = `${formatBytes(u.used_data_bytes||0)} / ${formatBytes(u.limit_bytes||0)}`;

      const colCount = Array.isArray(u.collections) ? u.collections.length : (Number.isFinite(Number(u.collections)) ? Number(u.collections) : 0);
      const photoCount = Number.isFinite(Number(u.photos_uploaded)) ? Number(u.photos_uploaded) : 0;

      const usedRowBytes = Number(u.used_data_bytes || u.used_storage_bytes || 0);
      const rowBill = computeApproxBillINR(usedRowBytes, photoCount, Number(u.guest_searches||0));

      const counts = `
        <span class="tag-pill"><i class="fa-solid fa-layer-group"></i> ${colCount||0}</span>
        <span class="tag-pill"><i class="fa-solid fa-images"></i> ${photoCount||0}</span>
        <span class="tag-pill" style="border-color:#00e676; color:#00e676;"><i class="fa-solid fa-indian-rupee-sign"></i> ${ (rowBill||0).toFixed(2) }</span>
      `;

      // Conditional Login Button
      const loginBtn = isPolitical
         ? `<button class="btn secondary" style="padding:6px 12px; font-size:11px; color:#ff9800; border-color:#ff9800;" onclick="loginAs('${escJsSingle(u.user_id)}', '${escJsSingle(u.studio_name||'')}', '${escJsSingle(u.email||'')}', 'political')"><i class="fa-solid fa-arrow-up-right-from-square"></i> Open Panel</button>`
         : `<button class="btn primary" style="padding:6px 12px; font-size:11px;" onclick="loginAs('${escJsSingle(u.user_id)}', '${escJsSingle(u.studio_name||'')}', '${escJsSingle(u.email||'')}', 'photographer')"><i class="fa-solid fa-right-to-bracket"></i> Login As</button>`;


      return `
        <tr>
          <td>
            <div style="font-weight:800;">${escapeHtml(u.studio_name || '-')}</div>
            <div class="text-sm text-muted">Expiry: ${escapeHtml(u.expiry_date || '-')}</div>
          </td>
          <td style="font-size:12px;">
            <div>${escapeHtml(u.email || '-')}</div>
            <div class="text-sm text-muted" style="font-family:monospace;">${escapeHtml(u.user_id || '')}</div>
          </td>
          <td>${typeBadge}</td>
          <td><span class="status-badge ${statusClass}">${statusTxt}</span></td>
          <td style="font-size:12px;">${usage}</td>
          <td style="font-size:12px;">${counts}</td>
          <td>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              ${loginBtn}
              <button class="btn secondary" style="padding:6px 12px; font-size:11px;" onclick="openEditModal('${escJsSingle(u.user_id)}', '${escJsSingle(u.plan||'basic')}', '${escJsSingle(u.account_status||'active')}', '${escJsSingle(u.expiry_date||'')}')">
                <i class="fa-solid fa-pen"></i> Edit
              </button>
              ${
                isActive
                ? `<button class="btn danger" style="padding:6px 12px; font-size:11px;" onclick="disableUser('${escJsSingle(u.user_id)}')"><i class="fa-solid fa-ban"></i></button>`
                : `<button class="btn secondary" style="padding:6px 12px; font-size:11px;" onclick="enableUser('${escJsSingle(u.user_id)}')"><i class="fa-solid fa-check"></i></button>`
              }
              <!-- NEW Delete Trigger -->
              <button class="btn danger" style="padding:6px 12px; font-size:11px; background:#ef4444; color:#fff;" onclick="openDeleteModal('${escJsSingle(u.user_id)}')">
                  <i class="fa-solid fa-trash"></i> Delete
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  async function createPhotographer() {
    const email = $('#nuEmail').value.trim();
    const studio_name = $('#nuName').value.trim();
    const plan = $('#nuPlan').value;
    const type = $('#nuType').value; 
    // Added Temp Password for faster onboarding
    const tempPass = $('#nuPass').value.trim();

    if(!email || !studio_name) return showToast("Details required", "error");

    try {
      showToast("Creating Account...", "info");
      
      const payload = { 
          email, 
          name: studio_name,        
          studio_name: studio_name, 
          plan, 
          account_type: type
      };
      
      // If temp password provided, send it (Backend needs to support it)
      if(tempPass) payload.password = tempPass;

      await masterApi('create_photographer', payload);
      
      showToast("Account Created");
      toggleNewUser(false);
      $('#nuEmail').value = '';
      $('#nuName').value = '';
      $('#nuPass').value = '';
      await loadPhotographers();
      await loadSuperAdminStats();
    } catch(e) {
      if(e.message.includes('custom:studio_name') || e.message.includes('custom:plan') || e.message.includes('Attributes did not conform')) {
          alert("⚠️ AWS COGNITO CONFIGURATION ERROR\n\nYour Backend requires 'studio_name' and 'plan' attributes, but they are missing in Cognito User Pool.\n\nPLEASE FIX THIS IN AWS CONSOLE:\n1. Go to Cognito > User Pools > Select Pool\n2. Click 'Sign-up experience' tab\n3. Add Custom Attribute: 'studio_name' (String, Mutable)\n4. Add Custom Attribute: 'plan' (String, Mutable)\n5. Save.");
      } else if (e.message.includes("AccessDenied")) {
          alert("⚠️ AWS PERMISSION ERROR\n\nThe Lambda function 'master-admin-api' does not have permission to fetch user details.\n\nPLEASE ADD THIS POLICY TO LAMBDA ROLE:\n{\n  'Effect': 'Allow',\n  'Action': 'cognito-idp:AdminGetUser',\n  'Resource': '*'\n}");
      } else {
          showToast(e.message, 'error');
          // Fallback: Try to compute from cached list
          updateSuperAdminCardsFromCache();
      }
    }
  }

  // --- NEW EDIT MODAL FUNCTIONS ---
  function openEditModal(uid, plan, status, expiry) {
      document.getElementById('eduId').value = uid;
      document.getElementById('eduPlan').value = plan || 'basic';
      document.getElementById('eduStatus').value = status || 'active';
      document.getElementById('eduExpiry').value = expiry || '';
      document.getElementById('editUserModal').classList.remove('hidden');
  }

  function closeEditModal() {
      document.getElementById('editUserModal').classList.add('hidden');
  }

  async function saveEditUser() {
      const user_id = document.getElementById('eduId').value;
      const plan = document.getElementById('eduPlan').value;
      const account_status = document.getElementById('eduStatus').value;
      const expiry_date = document.getElementById('eduExpiry').value;

      try {
          showToast("Updating...", "info");
          await masterApi('update_photographer', { user_id, plan, account_status, expiry_date });
          showToast("Updated Successfully");
          closeEditModal();
          loadPhotographers();
          loadSuperAdminStats();
      } catch (e) {
          showToast(e.message, 'error');
          // Fallback: Try to compute from cached list
          updateSuperAdminCardsFromCache();
      }
  }

  // --- FIX 2: DELETE MODAL WITH OPTIONS ---
  function openDeleteModal(uid) {
      document.getElementById('delUserId').value = uid;
      document.getElementById('deleteUserModal').classList.remove('hidden');
  }

  function closeDeleteModal() {
      document.getElementById('deleteUserModal').classList.add('hidden');
  }

  async function confirmDeleteUser() {
      const uid = document.getElementById('delUserId').value;
      const deleteType = document.querySelector('input[name="delType"]:checked').value;
      
      // Safety confirmation if "Delete All" is selected
      if (deleteType === 'delete_all') {
          const confirmText = prompt("WARNING: This will delete ALL photos and data for this user. Type 'DELETE' to confirm:");
          if (confirmText !== 'DELETE') return showToast("Delete cancelled", "error");
      }

      try {
          showToast("Processing Delete...", "info");
          // Sending delete_data flag to backend (backend needs to support 'cascade' delete)
          await masterApi('delete_photographer', { 
              user_id: uid,
              delete_data: (deleteType === 'delete_all') 
          });
          
          showToast("User Deleted");
          closeDeleteModal();
          await loadPhotographers();
          await loadSuperAdminStats();
      } catch(e){
          showToast(e.message, 'error');
          // Fallback: Try to compute from cached list
          updateSuperAdminCardsFromCache();
      }
  }

  // Legacy delete kept just in case, but unused
  async function deleteUser(uid) {
      openDeleteModal(uid);
  }

  async function disableUser(uid){
    if(!confirm("Disable this photographer account?")) return;
    try {
      showToast("Disabling...", "info");
      await masterApi('disable_photographer', { user_id: uid, account_status: 'disabled' });
      showToast("Disabled");
      await loadPhotographers();
      await loadSuperAdminStats();
    } catch(e){ showToast(e.message,'error'); }
  }

  async function enableUser(uid){
    if(!confirm("Enable this photographer account?")) return;
    try {
      showToast("Enabling...", "info");
      await masterApi('enable_photographer', { user_id: uid, account_status: 'active' });
      showToast("Enabled");
      await loadPhotographers();
      await loadSuperAdminStats();
    } catch(e){ showToast(e.message,'error'); }
  }

  /* ================= SUPER ADMIN -> IMPERSONATION (READ-ONLY) ================= */
  async function loginAs(uid, studioName, email, type) {
    // POLITICAL ACCOUNTS: open inside SAME dashboard (no bjp-admin redirect)
    if(type === 'political') {
      try {
        showToast('Opening political view...', 'info');

        localStorage.setItem('impersonateUserId', uid);
        localStorage.setItem('impersonateStudioName', studioName || '');
        localStorage.setItem('impersonateEmail', email || '');
        localStorage.setItem('impersonateAccountType', 'political');

        $('#btnBackToSuperAdmin').classList.remove('hidden');
        $('#impBadge').classList.remove('hidden');
        $('#impName').textContent = (studioName || email || uid || '-');

        route('dashboard');
        await loadDashboard();

        // Open Political Public Link Generator (inside Unified Link Generator tab)
        setTimeout(() => {
          try { setTab('tLink'); } catch(e) {}
          try { document.getElementById('polCid')?.focus(); } catch(e) {}
        }, 80);

        showToast('Political tools ready', 'success');
      } catch (e) {
        showToast(e.message || 'Failed to open political view', 'error');
      }
      return;
    }

    // EXISTING LOGIC FOR PHOTOGRAPHERS

    try {
      showToast('Opening photographer view...', 'info');
      
      localStorage.setItem('impersonateUserId', uid);
      localStorage.setItem('impersonateStudioName', studioName || '');
      localStorage.setItem('impersonateEmail', email || '');
      
      const details = await masterApi('get_photographer_details', { user_id: uid });
      localStorage.setItem('impersonateDetails', JSON.stringify(details || {}));

      $('#btnBackToSuperAdmin').classList.remove('hidden');
      $('#impBadge').classList.remove('hidden');
      $('#impName').textContent = studioName || email || uid || '-';

      showToast('View Active (Read-Only)', 'success');
      route('dashboard');
      await loadDashboard();
    } catch (e) {
      if(e.message.includes("AccessDenied")) {
          alert("⚠️ AWS PERMISSION ERROR\n\nLambda Role missing 'cognito-idp:AdminGetUser'. Cannot fetch user details for impersonation.");
      }
      showToast(e.message || 'Failed to load details', 'error');
    }
  }

  function stopImpersonation() {
    localStorage.removeItem('impersonateUserId');
    localStorage.removeItem('impersonateStudioName');
    localStorage.removeItem('impersonateEmail');
    localStorage.removeItem('impersonateDetails');

    $('#btnBackToSuperAdmin').classList.add('hidden');
    $('#impBadge').classList.add('hidden');

    showToast('Exited photographer view', 'info');
    route('dashboard');
    loadDashboard();
  }

  /* ================= EVENT MANAGEMENT ================= */
  async function loadEvents() {
    // Read-only mode: use cached details if present
    const impUserId = localStorage.getItem('impersonateUserId');
    if (impUserId) {
      try {
        const details = JSON.parse(localStorage.getItem('impersonateDetails') || '{}');
        const all = Array.isArray(details.events) ? details.events : [];
        const cid = curCol ? curCol.collection_id : null;
        curEvents = cid ? all.filter(e => e.collection_id === cid) : all;
        renderEventsTableAndSelects();
        return;
      } catch (e) {}
    }

    if(!curCol) return;
    try {
      const data = await api('/get-events', { collection_id: curCol.collection_id });
      curEvents = data.events || [];
      renderEventsTableAndSelects();
    } catch(e) {
      console.error("Error loading events", e);
    }
  }

  function renderEventsTableAndSelects() {
    const tbl = $('#tblEvents');
    if (!tbl) return;

    tbl.innerHTML = (curEvents || []).map(e => `
      <tr>
        <td><b>${escapeHtml(e.name)}</b></td>
        <td>${e.event_date || '-'}</td>
        <td>${e.photo_count || 0}</td>
        <td>${formatBytes(e.storage_bytes || 0)}</td>
        <td>
          <button class="btn secondary" style="padding:6px 12px;" onclick="editEvent('${escJsSingle(e.event_id)}', '${escJsSingle(e.name)}', '${escJsSingle(e.event_date||'')}')"><i class="fa-solid fa-pen"></i></button>
          <button class="btn danger" style="padding:6px 12px;" onclick="delEvent('${escJsSingle(e.event_id)}')"><i class="fa-solid fa-trash"></i></button>
        </td>
      </tr>
    `).join('');

    const opts = `<option value="">Select Event</option>` + (curEvents || []).map(e => `<option value="${escapeHtml(e.event_id)}">${escapeHtml(e.name)}</option>`).join('');
    $('#galEventFilter').innerHTML = opts;
    $('#upEventSel').innerHTML = opts;
    $('#linkEventSel').innerHTML = `<option value="">Entire Collection</option>` + (curEvents || []).map(e => `<option value="${escapeHtml(e.event_id)}">${escapeHtml(e.name)}</option>`).join('');
  }

  async function createNewEvent(){
    if (localStorage.getItem('impersonateUserId')) { showToast('Read-only in Super Admin view', 'info'); return; }

    const name = $('#neName').value;
    const date = $('#neDate').value;
    if(!name) return showToast('Name required', 'error');
    await api('/upsert-event', { collection_id: curCol.collection_id, name, event_date: date });
    $('#neName').value = '';
    await loadEvents();
    showToast('Event Added');
  }

  async function delEvent(eid){
    if (localStorage.getItem('impersonateUserId')) { showToast('Read-only in Super Admin view', 'info'); return; }

    if(confirm('Delete event?')) {
      await api('/delete-event', { collection_id: curCol.collection_id, event_id: eid });
      await loadEvents();
    }
  }

  function editEvent(id, name, date){
    $('#eeId').value = id;
    $('#eeName').value = name;
    $('#eeDate').value = date;
    $('#evEditForm').classList.remove('hidden');
    $('#evAddForm').classList.add('hidden');
  }

  function cancelEditEvent(){
    $('#evEditForm').classList.add('hidden');
    $('#evAddForm').classList.remove('hidden');
  }

  async function updateEvent(){
    if (localStorage.getItem('impersonateUserId')) { showToast('Read-only in Super Admin view', 'info'); return; }

    const id = $('#eeId').value;
    const name = $('#eeName').value;
    const date = $('#eeDate').value;
    if(!name) return;
    await api('/upsert-event', { collection_id: curCol.collection_id, event_id: id, name, event_date: date });
    cancelEditEvent();
    await loadEvents();
    showToast('Event Updated');
  }

  /* ================= GALLERY ================= */
  let photosNext = null;
  let isLoadingPhotos = false;

  function clearFilters() {
    $('#galEventFilter').value = '';
    $('#galDateFilter').value = '';
    $('#galTextFilter').value = '';
    loadPhotos(true);
  }

  async function loadPhotos(reset=false, loadMore=false){
    if(!curCol) return;
    if(isLoadingPhotos && !reset) return;

    if(reset) {
      photosNext = null;
      $('#galGrid').innerHTML = '';
      currentPhotos = [];
      $('#galCount').textContent = "Loading...";
    }

    if(loadMore && !photosNext) return;

    isLoadingPhotos = true;
    $('#galLoading').classList.remove('hidden');
    if(loadMore) $('#btnLoadMore').disabled = true;

    const eid = $('#galEventFilter').value;
    const dateF = $('#galDateFilter').value;
    const textF = $('#galTextFilter').value;

    const payload = { collection_id: curCol.collection_id };
    if(eid) payload.event_id = eid;
    if(dateF) payload.date_filter = dateF;
    if(textF) payload.text_filter = textF;
    if(photosNext) payload.next_token = photosNext;

    try {
      const res = await api('/get-photos', payload);
      const photos = res.items || res.photos || [];
      photosNext = res.next_token;

      if(photos.length > 0) {
        currentPhotos = reset ? photos : currentPhotos.concat(photos);
        $('#galCount').textContent = `${currentPhotos.length} Photos Shown`;

        const html = photos.map((p, idx) => {
          const globalIdx = reset ? idx : (currentPhotos.length - photos.length + idx);
          let thumbUrl = p.thumbnail_url || p.thumb;
          if (!thumbUrl && p.url && String(p.url).includes('/photos/')) {
            thumbUrl = String(p.url).replace('/photos/', '/thumbnails/');
          }
          if(!thumbUrl) thumbUrl = p.url;

          const safeThumb = escapeHtml(thumbUrl || '');
          const safeFull = escapeHtml(p.url || '');

          return `
            <div class="ph-card" onclick="openLightbox(${globalIdx})">
              <img src="${safeThumb}" loading="lazy" decoding="async"
                   onload="this.classList.add('loaded')"
                   onerror="if(this.src !== '${safeFull}') this.src='${safeFull}'; else this.style.display='none';">
            </div>
          `;
        }).join('');

        $('#galGrid').insertAdjacentHTML('beforeend', html);
      } else if (photosNext) {
        await loadPhotos(false, true);
        return;
      }

      if(photosNext) {
        $('#btnLoadMore').classList.remove('hidden');
        $('#btnLoadMore').disabled = false;
      } else {
        $('#btnLoadMore').classList.add('hidden');
      }

      if(currentPhotos.length === 0 && !photosNext) {
        $('#galGrid').innerHTML = '<div style="text-align:center; padding:20px; color:#666; grid-column: 1/-1;">No photos found.</div>';
        $('#galCount').textContent = "0 Photos";
      }

    } catch(e) {
      console.error(e);
      showToast("Failed to load photos: " + (e.message || ''), "error");
    } finally {
      isLoadingPhotos = false;
      $('#galLoading').classList.add('hidden');
    }
  }

  function openLightbox(index) {
    currentPhotoIndex = index;
    isSingleView = false;
    const p = currentPhotos[index];
    if(p) {
      $('#lbImage').src = p.url;
      document.querySelectorAll('.lb-nav-btn').forEach(btn => btn.classList.remove('hidden'));
      $('#lbDeleteBtn').classList.remove('hidden');
      $('#lightbox').classList.add('open');
    }
  }

  function openSelectionLightbox(index) {
    if (!window.allSelections || !window.allSelections[index]) return;
    const s = window.allSelections[index];
    const fullUrl = s.url || s.thumbnail_url;
    if (!fullUrl) return showToast("Image URL invalid", "error");

    isSingleView = true;
    $('#lbImage').src = fullUrl;
    document.querySelectorAll('.lb-nav-btn').forEach(btn => btn.classList.add('hidden'));
    $('#lbDeleteBtn').classList.add('hidden');
    $('#lbMeta').style.display = 'none';
    currentPhotos[9999] = { url: fullUrl };
    currentPhotoIndex = 9999;
    $('#lightbox').classList.add('open');
  }

  function closeLightbox() { $('#lightbox').classList.remove('open'); }
  function navLightbox(dir) {
    if(isSingleView) return;
    let newIndex = currentPhotoIndex + dir;
    if(newIndex < 0) newIndex = currentPhotos.length - 1;
    if(newIndex >= currentPhotos.length) newIndex = 0;
    openLightbox(newIndex);
  }

  async function downloadCurrentPhoto() {
    let url = $('#lbImage').src;
    const p = currentPhotos[currentPhotoIndex];
    if(p && p.url) url = p.url;

    try {
      const response = await fetch(url);
      if(!response.ok) throw new Error("Fetch Failed");
      const blob = await response.blob();
      saveAs(blob, 'photo.jpg');
    } catch(e) {
      console.warn("CORS Download blocked, opening in new tab:", e);
      window.open(url, '_blank');
    }
  }

  async function deleteCurrentPhoto() {
    if (localStorage.getItem('impersonateUserId')) { showToast('Read-only in Super Admin view', 'info'); return; }
    if(isSingleView) return;

    if(!confirm("Delete?")) return;
    const p = currentPhotos[currentPhotoIndex];
    try {
      await api('/delete-photo', { photo_id: p.photo_id, collection_id: curCol.collection_id });
      currentPhotos.splice(currentPhotoIndex, 1);
      if(currentPhotos.length === 0) closeLightbox(); else navLightbox(0);
      loadPhotos(true);
      showToast('Deleted');
    } catch(e) { console.error(e); showToast(e.message, 'error');
          // Fallback: Try to compute from cached list
          updateSuperAdminCardsFromCache(); }
  }

  /* ================= UPLOAD LOGIC ================= */
  function queueFiles(fileList){
    if (localStorage.getItem('impersonateUserId')) { showToast('Read-only in Super Admin view', 'info'); return; }

    const files = Array.from(fileList);
    if(!files.length) return;
    files.forEach(f => { uploadQueue.push(f); });
    renderQueue();
  }

  function renderQueue(){
    $('#uploadQueueBox').classList.remove('hidden');
    $('#queueCount').textContent = uploadQueue.length;
    $('#queueList').innerHTML = uploadQueue.map(f => `<div style="font-size:12px; border-bottom:1px solid #333; padding:4px;">${escapeHtml(f.name)} <span class="text-muted">(${formatBytes(f.size)})</span></div>`).join('');
  }

  async function startUploadProcess(){
    if (localStorage.getItem('impersonateUserId')) { showToast('Read-only in Super Admin view', 'info'); return; }

    const eventId = $('#upEventSel').value;
    if(!eventId) return showToast('Select Event!', 'error');
    if(uploadQueue.length === 0) return showToast('No files', 'error');

    $('#btnStartUpload').disabled = true;
    $('#btnStartUpload').textContent = 'Uploading...';
    $('#upProgress').classList.remove('hidden');

    const BATCH_SIZE = 50;
    let processedCount = 0;
    const total = uploadQueue.length;

    for (let i = 0; i < total; i += BATCH_SIZE) {
      const chunk = uploadQueue.slice(i, i + BATCH_SIZE);
      $('#upStatusText').textContent = `Uploading Batch ${Math.ceil((i+1)/BATCH_SIZE)}/${Math.ceil(total/BATCH_SIZE)}`;
      $('#upPct').textContent = `${Math.round((processedCount / total) * 100)}%`;
      await processBatch(chunk, eventId);
      processedCount += chunk.length;
      $('#upBar').style.width = `${Math.round((processedCount / total) * 100)}%`;
    }

    showToast('Done!');
    $('#upStatusText').textContent = 'Done!';
    uploadQueue = [];
    renderQueue();
    $('#uploadQueueBox').classList.add('hidden');
    $('#btnStartUpload').disabled = false;
    $('#btnStartUpload').textContent = 'Start Upload';
    loadPhotos(true);
  }

  async function processBatch(files, eventId){
    const metaList = await Promise.all(files.map(async f => {
      let procFile = f;
      if(String(f.name||'').toLowerCase().endsWith('.heic')){
        try {
          const blob = await heic2any({ blob: f, toType: "image/jpeg", quality: 0.8 });
          procFile = new File([blob], f.name.replace(/\.heic$/i, ".jpg"), { type: "image/jpeg" });
        } catch(e) {}
      }
      const hash = await computeHash(procFile);
      const cleanName = String(procFile.name||'').replace(/[^a-zA-Z0-9.]/g, '_');
      return { name: cleanName, type: 'image/jpeg', size: procFile.size, hash: hash, fileObj: procFile };
    }));

    const payload = { collection_id: curCol.collection_id, event_id: eventId, files: metaList.map(m => ({ name: m.name, type: m.type, size: m.size, hash: m.hash })) };

    try {
      const res = await api('/generate-upload-urls', payload);
      const uploadPromises = (res.urls || []).map(u => {
        const original = metaList.find(m => m.hash === u.hash);
        if(!original) return null;
        return fetch(u.uploadURL, {
          method: 'PUT', body: original.fileObj,
          headers: { 'Content-Type': 'image/jpeg', 'x-amz-meta-original-hash': u.hash }
        });
      }).filter(Boolean);

      await Promise.all(uploadPromises);
    } catch(e) { console.error(e); showToast(e.message, 'error');
          // Fallback: Try to compute from cached list
          updateSuperAdminCardsFromCache(); }
  }

  async function computeHash(file) {
    const buf = await file.arrayBuffer();
    const hash = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  /* ================= LINKS ================= */
  function updateLinkUI() {
    const type = $('#linkType').value;
    const scopeWrapper = $('#linkScopeWrapper');
    scopeWrapper.style.opacity = '1';
    if(type === 'client') {
      // keep as-is
    }
  }

  async function generateUnifiedLink() {
    const type = $('#linkType').value;
    const eid = $('#linkEventSel').value;
    const expiry = $('#linkExpiry').value;
    const pin = $('#linkPin').value;

    let finalUrl = "";

    if(type === 'staff') {
      const baseUrl = `${window.location.origin}/staff-upload.html`;
      finalUrl = `${baseUrl}?cid=${curCol.collection_id}`;
      if(eid) finalUrl += `&eid=${eid}`;
      if(pin) finalUrl += `&pin=${pin}`;
      // No-login staff upload: attach dashboard token to the link
      const _staffIdToken = localStorage.getItem('idToken') || '';
      if(_staffIdToken) finalUrl += `&id_token=${encodeURIComponent(_staffIdToken)}`;

      $('#finalLink').value = finalUrl;
      $('#finalLinkBtn').href = finalUrl;
      $('#linkRes').classList.remove('hidden');
      addToLinkHistory('Staff Upload', finalUrl, pin, expiry);
      showToast('Staff Link Generated!');
      return;
    }

    try {
      const payload = {
        collection_id: curCol.collection_id,
        event_ids: eid ? [eid] : [],
        expiry_hours: parseInt(expiry, 10),
        password: pin
      };
      if(type === 'client') payload.type = 'client';

      const res = await api('/generate-search-link', payload);
      let linkId = res.link_id || res.id;

      if(!linkId && res.searchUrl) {
        try {
          const url = new URL(res.searchUrl);
          linkId = url.searchParams.get('linkId') || url.searchParams.get('id');
        } catch(e) {}
      }

      if(!linkId) throw new Error("No Link ID returned");

      if(type === 'client') {
        finalUrl = `${window.location.origin}/client-gallery.html?id=${linkId}&cid=${curCol.collection_id}`;
      } else {
        finalUrl = `${window.location.origin}/index.html?linkId=${linkId}&cid=${curCol.collection_id}`;
        if(eid) finalUrl += `&eid=${eid}`;
      }

      $('#finalLink').value = finalUrl;
      $('#finalLinkBtn').href = finalUrl;
      $('#linkRes').classList.remove('hidden');

      addToLinkHistory(type === 'client' ? 'Client Gallery' : 'Guest Search', finalUrl, pin, expiry);
      showToast('Link Generated!');
    } catch(e) { console.error(e); showToast(e.message, 'error');
          // Fallback: Try to compute from cached list
          updateSuperAdminCardsFromCache(); }
  }

  function copyLink(){
    const el = $('#finalLink');
    el.select();
    document.execCommand('copy');
    showToast('Copied');
  }

function openPoliticalAdminConsole(){
  try{
    let cid = '';
    if(typeof curCol !== 'undefined' && curCol && curCol.collection_id) cid = String(curCol.collection_id||'').trim();
    if(!cid){
      const inp = document.getElementById('polCid');
      if(inp && inp.value) cid = String(inp.value).trim();
    }
    if(!cid){
      const cdIdEl = document.getElementById('cdId');
      if(cdIdEl && cdIdEl.textContent) cid = String(cdIdEl.textContent).replace('ID:','').trim();
      if(cid === '-' || cid.toLowerCase() === 'id:') cid = '';
    }
    if(!cid){
      const u = new URL(window.location.href);
      cid = (u.searchParams.get('collection_id') || u.searchParams.get('cid') || '').trim();
    }
    if(!cid){
      cid = prompt('Collection ID नहीं मिला. कृपया CID डालें:');
      if(!cid) return;
      cid = String(cid).trim();
    }
    const url = `political-admin-console.html?cid=${encodeURIComponent(cid)}`;
    window.open(url, '_blank');
  }catch(e){
    alert('Failed to open admin console: ' + (e && e.message ? e.message : e));
  }
}

function updatePoliticalLinkUI(){
  // show/hide "Form Type" field based on Link Category
  const kind = ($('#polLinkKind')?.value) || 'political_search';
  const wrap = $('#polFormWrap');
  if(wrap){
    if(kind === 'political_form') wrap.style.display = '';
    else wrap.style.display = 'none';
  }

  // Prefill Collection ID automatically from current Collection view (so user doesn't type it)
  try{
    const cdIdEl = document.getElementById('cdId');
    let cid = '';
    if(cdIdEl && cdIdEl.textContent){
      cid = cdIdEl.textContent.replace('ID:','').trim();
      if(cid === '-' || cid.toLowerCase() === 'id:') cid = '';
    }
    // fallback: URL params
    if(!cid){
      const u = new URL(window.location.href);
      cid = (u.searchParams.get('collection_id') || u.searchParams.get('cid') || u.searchParams.get('id') || '').trim();
    }
    const inp = document.getElementById('polCid');
    if(inp && cid) inp.value = cid;
  }catch(e){}
}

function copyPoliticalLink(){
  const el = $('#polFinalLink');
  if(!el) return;
  el.select();
  document.execCommand('copy');
  showToast('Copied');
}

async function generatePoliticalPublicLink(){
  try{
    let cid = ($('#polCid')?.value || '').trim();
    if(!cid && curCol && curCol.collection_id) cid = curCol.collection_id;
    if(!cid) return showToast('Collection ID required', 'error');

    const kind = ($('#polLinkKind')?.value) || 'political_search';
    const days = parseInt(($('#polDays')?.value || '30'), 10) || 30;

    let token = '';
    let finalUrl = '';
    let label = '';

    if(kind === 'political_search'){
      const r = await politicalApi('/political/public/forms', { action: 'generate_search_link', payload: { collection_id: cid, days_valid: days } });
      token = r.token;
      finalUrl = `${window.location.origin}/political-search.html?token=${encodeURIComponent(token)}`;
      label = `Search link • CID: ${cid} • ${days} days`;
      addToLinkHistory('POLITICAL_SEARCH', finalUrl, '-', days * 24);
    } else if(kind === 'political_dashboard'){
      const r = await politicalApi('/political/public/forms', { action: 'generate_form_link', payload: { collection_id: cid, form_type: 'president_tour_form', days_valid: days } });
      token = r.token;
      finalUrl = `${window.location.origin}/political_president_tour_dashboard.html?token=${encodeURIComponent(token)}&cid=${encodeURIComponent(cid)}`;
      label = `Dashboard link • CID: ${cid} • ${days} days`;
      addToLinkHistory('POLITICAL_DASHBOARD', finalUrl, '-', days * 24);
    } else if(kind === 'political_admin'){
      finalUrl = `${window.location.origin}/political-admin-console.html?cid=${encodeURIComponent(cid)}`;
      label = `Admin Console • CID: ${cid}`;
      addToLinkHistory('POLITICAL_ADMIN', finalUrl, '-', days * 24);
    } else {
      const formType = ($('#polFormType')?.value) || 'visitor_form';
      const r = await politicalApi('/political/public/forms', { action: 'generate_form_link', payload: { collection_id: cid, form_type: formType, days_valid: days } });
      token = r.token;

      const fileMap = {
        visitor_form: 'political_visitor_form.html',
        party_attendance: 'political_party_attendance_form.html',
        president_tour_form: 'political_president_tour_form.html',
        mandal_reporting: 'political_mandal_reporting_form.html',
        coordinator_entry: 'political_coordinator_entry_form.html',
        program_info: 'political_program_info_form.html'
      };
      const file = fileMap[formType] || 'political_visitor_form.html';
      finalUrl = `${window.location.origin}/${file}?token=${encodeURIComponent(token)}`;
      label = `Form: ${formType} • CID: ${cid} • ${days} days`;
      addToLinkHistory(`POLITICAL_FORM:${formType}`, finalUrl, '-', days * 24);
    }

    $('#polFinalLink').value = finalUrl;
    $('#polLinkMeta').textContent = label;
    $('#polLinkRes').classList.remove('hidden');
    showToast('Political link generated');
  } catch(e){
    showToast(e.message || 'Failed', 'error');
  }
}



  /* ================= LINK HISTORY ================= */

function getCurrentUserEmailKey(){
  try{
    const imp = (localStorage.getItem('impersonateEmail') || '').trim().toLowerCase();
    if(imp) return imp.replace(/[^a-z0-9@._-]/g,'_');
    const payloadId = parseJwt(idToken || '');
    const payloadAcc = parseJwt(accessToken || idToken || '');
    const em = (payloadId.email || payloadAcc.email || localStorage.getItem('meEmail') || '').toLowerCase();
    return (em || 'unknown').replace(/[^a-z0-9@._-]/g,'_');
  } catch(e){ return 'unknown'; }
}
function getLinksStorageKey(){
  return `eventlens_links_${getCurrentUserEmailKey()}`;
}


  function addToLinkHistory(type, url, pin, expiryHours) {
    let currentHistory = JSON.parse(localStorage.getItem(getLinksStorageKey())) || [];

    const newEntry = {
      id: Date.now(),
      type: type,
      created: new Date().toISOString(),
      expiry: new Date(Date.now() + Number(expiryHours) * 3600 * 1000).toISOString(),
      pin: pin || '-',
      url: url,
      active: true,
      collection_id: curCol ? curCol.collection_id : null,
      collection_name: curCol ? curCol.name : 'Unknown'
    };

    currentHistory.unshift(newEntry);

    localStorage.setItem(getLinksStorageKey(), JSON.stringify(currentHistory));
    linkHistory = currentHistory;

    renderLinkHistory();
  }

  function renderLinkHistory() {
    linkHistory = JSON.parse(localStorage.getItem(getLinksStorageKey())) || [];

    const tbody = $('#tblLinkHistory');
    if(linkHistory.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" align="center" class="text-muted">No links generated yet.</td></tr>`;
      return;
    }

    tbody.innerHTML = linkHistory.map(link => {
      const isExpired = new Date() > new Date(link.expiry);
      const statusClass = (!link.active || isExpired) ? 'status-disabled' : 'status-active';

      return `
        <tr style="opacity: ${!link.active ? 0.6 : 1}">
          <td>
            <div style="font-weight:600">${escapeHtml(link.type)}</div>
            <div style="font-size:10px; color:#666;">${escapeHtml(link.collection_name || '')}</div>
          </td>
          <td style="font-size:12px">${new Date(link.created).toLocaleDateString()}</td>
          <td style="font-size:12px">${Math.round((new Date(link.expiry) - new Date(link.created))/3600000)}h</td>
          <td style="font-family:monospace">${escapeHtml(link.pin)}</td>
          <td><span class="status-badge ${statusClass}">${!link.active ? 'Disabled' : (isExpired ? 'Expired' : 'Active')}</span></td>
          <td>
            <div style="display:flex; gap:6px;">
              <button class="btn secondary" style="padding:4px 8px; font-size:11px;" onclick="copyToClip('${escJsSingle(link.url)}')"><i class="fa-regular fa-copy"></i></button>
              <button class="btn danger" style="padding:4px 8px; font-size:11px;" onclick="removeLink(${link.id})"><i class="fa-solid fa-trash"></i></button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  function removeLink(id) {
    if(!confirm("Remove this link from history list? (The link itself may still work until expiry)")) return;

    let currentHistory = JSON.parse(localStorage.getItem(getLinksStorageKey())) || [];
    currentHistory = currentHistory.filter(l => l.id !== id);

    localStorage.setItem(getLinksStorageKey(), JSON.stringify(currentHistory));
    linkHistory = currentHistory;

    renderLinkHistory();
    showToast("Removed from list");
  }

  function copyToClip(text) {
    const temp = document.createElement("input");
    temp.value = text;
    document.body.appendChild(temp);
    temp.select();
    document.execCommand("copy");
    document.body.removeChild(temp);
    showToast('Copied!');
  }

  /* ================= CLIENT SELECTIONS ================= */
  async function loadClientSelections() {
    if(!curCol) return;

    $('#tblSelections').innerHTML = `<tr><td colspan="3" align="center">Loading selections...</td></tr>`;

    try {
      const data = await api('/client-api', {
        action: "get_selections",
        payload: { collection_id: curCol.collection_id }
      });

      const selections = data.selections || [];
      window.allSelections = selections;

      if(selections.length === 0) {
        $('#tblSelections').innerHTML = `<tr><td colspan="3" align="center" class="text-muted">No photos selected yet.</td></tr>`;
        return;
      }

      const rows = selections.map((s, index) => {
        let thumbUrl = s.thumbnail_url || s.url || '';
        
        // Thumbnail generation logic same as gallery
        if (!s.thumbnail_url && s.url && String(s.url).includes('/photos/')) {
           thumbUrl = String(s.url).replace('/photos/', '/thumbnails/');
        }

        const safeThumb = escapeHtml(thumbUrl);
        const safeFull = escapeHtml(s.url || '');

        const thumbHtml = `
          <div class="photo-thumb-cell" onclick="openSelectionLightbox(${index})">
            <img src="${safeThumb}" loading="lazy" 
                 onerror="if(this.src !== '${safeFull}') this.src='${safeFull}'; else this.parentNode.innerHTML='<span class=\'text-muted text-sm\'>No Img</span>'">
          </div>`;

        const userBadges = (s.selectors || []).map(u => {
          const icon = u.type === 'client' ? 'fa-crown' : 'fa-user';
          const color = u.type === 'client' ? '#fbbf24' : '#fff';
          let acts = [];
          if(u.actions && u.actions.selected) acts.push('<span style="color:#00e676">Selected</span>');
          if(u.actions && u.actions.fav) acts.push('<span style="color:#ff4081">Fav</span>');
          if(u.actions && u.actions.delete_req) acts.push('<span style="color:red">Delete</span>');

          let delBtn = '';
          if(u.item_type) {
            delBtn = `<i class="fa-solid fa-trash" style="color:#ef4444; cursor:pointer; margin-left:8px;" onclick="deleteEntry('${escJsSingle(u.item_type)}')" title="Remove Entry"></i>`;
          }

          return `
            <div style="font-size:12px; margin-bottom:4px; display:flex; align-items:center; gap:6px;">
              <i class="fa-solid ${icon}" style="color:${color}; width:16px;"></i>
              <span style="font-weight:600; color:#ddd;">${escapeHtml(u.name)}</span>
              <span style="color:#666; font-size:10px;">• ${acts.join(', ')}</span>
              ${delBtn}
            </div>`;
        }).join('');

        const btnDownload = `<button class="btn secondary" onclick="directDownload('${escJsSingle(s.url||'')}', 'photo_${index}.jpg', event)" style="padding:6px 12px; font-size:11px;"><i class="fa-solid fa-download"></i> HD</button>`;
        const btnDone = `<button class="btn primary" onclick="this.closest('tr').style.opacity='0.3'" style="padding:6px 12px; font-size:11px;"><i class="fa-solid fa-check"></i> Done</button>`;

        return `
          <tr>
            <td style="width:100px;">${thumbHtml}</td>
            <td>${userBadges}</td>
            <td>
              <div style="display:flex; gap:8px;">
                ${btnDownload}
                ${btnDone}
              </div>
            </td>
          </tr>
        `;
      }).join('');

      $('#tblSelections').innerHTML = rows;
    } catch(e) {
      console.error("Selection Load Error:", e);
      $('#tblSelections').innerHTML = `<tr><td colspan="3" align="center" class="text-danger">Error: ${escapeHtml(e.message)}</td></tr>`;
    }
  }

  async function deleteEntry(sk) {
    if (localStorage.getItem('impersonateUserId')) { showToast('Read-only in Super Admin view', 'info'); return; }

    if(!confirm("Delete this selection entry?")) return;
    try {
      await api('/client-api', {
        action: 'admin_delete_item',
        payload: { collection_id: curCol.collection_id, item_type: sk }
      });
      loadClientSelections();
      showToast('Entry deleted');
    } catch(e) { showToast(e.message, 'error');
          // Fallback: Try to compute from cached list
          updateSuperAdminCardsFromCache(); }
  }

  async function directDownload(url, filename, event) {
    const btn = event.currentTarget;
    const icon = btn.querySelector('i');
    const oldClass = icon.className;
    icon.className = "fa-solid fa-spinner fa-spin";

    try {
      const res = await fetch(url);
      if(!res.ok) throw new Error("Fetch Failed");
      const blob = await res.blob();
      saveAs(blob, filename || "photo.jpg");
    } catch(e) {
      console.warn("CORS Download blocked, opening in new tab:", e);
      window.open(url, '_blank');
    } finally {
      icon.className = oldClass;
    }
  }

  /* ================= LEADS ================= */
  async function loadLeads(){
    $('#tblLeads').innerHTML = `<tr><td colspan="4" align="center">Loading...</td></tr>`;
    try {
      const res = await api('/save-details', { action: 'list', collection_id: curCol.collection_id });
      const leads = Array.isArray(res) ? res : (res.items || res.leads || []);
      if(leads.length === 0) {
        $('#tblLeads').innerHTML = `<tr><td colspan="4" align="center" class="text-muted">No guest searches yet.</td></tr>`;
        return;
      }

      const grouped = {};
      leads.forEach(l => {
        const key = l.mobile || 'Unknown';
        if(!grouped[key]) grouped[key] = { ...l, history: [] };
        grouped[key].history.push(l);
      });

      const rows = Object.values(grouped).sort((a,b) => new Date(b.timestamp) - new Date(a.timestamp));

      $('#tblLeads').innerHTML = rows.map((l, i) => {
        const sk = `LEAD#${l.mobile}`;
        return `
          <tr class="lead-row" onclick="toggleLead(${i})">
            <td>
              <div style="font-weight:700">${escapeHtml(l.name || 'Unknown')}</div>
              <div class="text-sm text-muted">Latest: ${new Date(l.timestamp).toLocaleString()}</div>
            </td>
            <td>${escapeHtml(l.mobile || '-')}</td>
            <td><span class="tag-pill">${l.history.length} Searches</span> <i class="fa-solid fa-chevron-down" style="font-size:10px;"></i></td>
            <td>
              <div style="display:flex; gap:10px; align-items:center;">
                <a href="${escapeHtml(l.selfie_url || '#')}" target="_blank"><img src="${escapeHtml(l.selfie_url || '')}" style="width:36px; height:36px; border-radius:50%; border:1px solid #444; object-fit:cover;"></a>
                <button class="btn danger" style="padding:4px 8px;" onclick="event.stopPropagation(); deleteLead('${escJsSingle(sk)}')"><i class="fa-solid fa-trash"></i></button>
              </div>
            </td>
          </tr>
          <tr id="hist-${i}" class="lead-history" style="background: rgba(255,255,255,0.02);">
            <td colspan="4" style="padding: 10px;">
              <div style="font-size:11px; color:#aaa; margin-bottom:5px;">HISTORY:</div>
              <div style="display:flex; flex-wrap:wrap; gap:8px;">
                ${l.history.map(h => `
                  <div class="hist-item">
                    <img src="${escapeHtml(h.selfie_url || '')}" style="width:30px; height:30px; border-radius:4px; object-fit:cover;">
                    <div>
                      <div style="font-weight:600; color:#fff;">${h.match_count} Matches</div>
                      <div style="font-size:10px;">${new Date(h.timestamp).toLocaleTimeString()}</div>
                    </div>
                  </div>
                `).join('')}
              </div>
            </td>
          </tr>
        `;
      }).join('');
    } catch(e) {
      $('#tblLeads').innerHTML = `<tr><td colspan="4" align="center" class="text-muted">Error: ${escapeHtml(e.message || 'Error loading')}</td></tr>`;
    }
  }

  function toggleLead(index) {
    const row = document.getElementById(`hist-${index}`);
    if (row) row.classList.toggle('open');
  }

  async function deleteLead(sk) {
    if (localStorage.getItem('impersonateUserId')) { showToast('Read-only in Super Admin view', 'info'); return; }

    if(!confirm("Delete this guest record?")) return;
    try {
      await api('/client-api', {
        action: 'admin_delete_item',
        payload: { collection_id: curCol.collection_id, item_type: sk }
      });
      loadLeads();
      showToast('Guest deleted');
    } catch(e) { showToast(e.message, 'error');
          // Fallback: Try to compute from cached list
          updateSuperAdminCardsFromCache(); }
  }

  /* ================= LIVE PREVIEW & SETTINGS ================= */
  function setPreviewMode(mode) {
    previewMode = mode;
    const frame = $('#previewFrame');
    if(mode === 'mobile') {
      frame.className = 'preview-frame mobile';
      $('#btnPrevMob').style.background = 'var(--primary)'; $('#btnPrevMob').style.color='#000';
      $('#btnPrevDesk').style.background = 'transparent'; $('#btnPrevDesk').style.color='#fff';
    } else {
      frame.className = 'preview-frame desktop';
      $('#btnPrevDesk').style.background = 'var(--primary)'; $('#btnPrevDesk').style.color='#000';
      $('#btnPrevMob').style.background = 'transparent'; $('#btnPrevMob').style.color='#fff';
    }
    updatePreview();
  }

  function updatePreview() {
    $('#prevTitle').textContent = $('#setColName').value || 'Event Title';
    $('#prevWelcome').textContent = $('#setWelcome').value || '';

    const headImgSrc = $('#setHeadImg').dataset.localPreview || $('#setHeadImg').dataset.signedUrl;
    const logoImgSrc = $('#setLogo').dataset.localPreview || $('#setLogo').dataset.signedUrl;

    if(headImgSrc) $('#prevHeader').style.backgroundImage = `url('${headImgSrc}')`;

    const prevLogo = $('#prevLogo');
    if(logoImgSrc) {
      prevLogo.src = logoImgSrc;
      prevLogo.style.display = 'block';
      prevLogo.onerror = function() { this.src = ""; };
    } else prevLogo.style.display = 'none';

    if(previewMode === 'mobile') {
      $('#prevLogo').style.width = '80px'; $('#prevLogo').style.height = '80px';
      $('#prevHeader').style.height = '200px';
    } else {
      $('#prevLogo').style.width = '120px'; $('#prevLogo').style.height = '120px';
      $('#prevHeader').style.height = '350px';
    }
  }

  function manualUpdate(targetId) {
    const input = document.getElementById(targetId);
    delete input.dataset.localPreview; delete input.dataset.signedUrl;
    updatePreview();
  }

  async function loadSettings(){
    if(!curCol) return;

    $('#setColName').value = curCol.name || '';
    if(curCol.branding) {
      const b = curCol.branding;
      $('#setHeadImg').value = b.header_img || '';
      $('#setLogo').value = b.logo || '';
      $('#setFooter').value = b.footer || '';
      $('#setWelcome').value = b.welcome_msg || '';
      $('#setColor').value = b.color || '#00e676';
      $('#setColorPicker').value = b.color || '#00e676';
      $('#setLayout').value = b.layout || 'grid';
      $('#setOpacity').value = b.overlay_opacity || 0.3;
      $('#opacityVal').innerText = b.overlay_opacity || 0.3;

      try {
        const res = await api(`/get-branding?cid=${curCol.collection_id}`);
        if(res.header_img) document.getElementById('setHeadImg').dataset.signedUrl = res.header_img;
        if(res.logo) document.getElementById('setLogo').dataset.signedUrl = res.logo;
      } catch(e) {}
      updatePreview();
    } else {
      // still update preview for title
      updatePreview();
    }
  }

  async function saveSettings() {
    if (localStorage.getItem('impersonateUserId')) { showToast('Read-only in Super Admin view', 'info'); return; }

    const newName = $('#setColName').value;
    const branding = {
      header_img: $('#setHeadImg').value, logo: $('#setLogo').value, footer: $('#setFooter').value,
      welcome_msg: $('#setWelcome').value, color: $('#setColor').value, layout: $('#setLayout').value,
      overlay_opacity: $('#setOpacity').value
    };

    showToast('Saving...', 'info');
    try {
      await api('/upsert-collection', { collection_id: curCol.collection_id, name: newName, branding: branding });
      curCol.name = newName; curCol.branding = branding;
      $('#cdTitle').textContent = newName;
      showToast('Saved!');
    } catch(e) { showToast(e.message, 'error');
          // Fallback: Try to compute from cached list
          updateSuperAdminCardsFromCache(); }
  }

  async function uploadAsset(input, targetId) {
    if (localStorage.getItem('impersonateUserId')) { showToast('Read-only in Super Admin view', 'info'); return; }

    const file = input.files[0];
    if(!file) return;

    const localUrl = URL.createObjectURL(file);
    const targetInput = document.getElementById(targetId);
    targetInput.dataset.localPreview = localUrl; delete targetInput.dataset.signedUrl;
    updatePreview();

    let eventIdToUse = null;
    if(!curEvents || curEvents.length === 0) {
      try { const data = await api('/get-events', { collection_id: curCol.collection_id }); curEvents = data.events || []; } catch(e) {}
    }
    if(curEvents.length > 0) eventIdToUse = curEvents[0].event_id;
    else return showToast('Create event first', 'error');

    showToast('Uploading...', 'info');
    try {
      const cleanName = String(file.name||'').replace(/[^a-zA-Z0-9.]/g, '_');
      const hash = 'branding_' + Date.now();
      const res = await api('/generate-upload-urls', {
        collection_id: curCol.collection_id, event_id: eventIdToUse,
        files: [{ name: "branding_"+cleanName, type: file.type, size: file.size, hash: hash }]
      });

      if(res.urls && res.urls.length > 0) {
        const u = res.urls[0];
        await fetch(u.uploadURL, { method: 'PUT', body: file, headers: { 'Content-Type': 'image/jpeg', 'x-amz-meta-original-hash': u.hash } });
        targetInput.value = u.uploadURL.split('?')[0];
        showToast('Uploaded!');
      }
    } catch(e) { console.error(e); showToast('Upload failed: ' + (e.message||''), 'error'); }
  }

  /* ================= UTILS ================= */
  function escapeHtml(text) { if (text === undefined || text === null) return ''; return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }

  function formatBytes(bytes=0){
    bytes = Number(bytes||0);
    if(!bytes) return '0 B';
    const k=1024, sizes=['Bytes','KB','MB','GB','TB'];
    const i=Math.floor(Math.log(bytes)/Math.log(k));
    return `${parseFloat((bytes/Math.pow(k,i)).toFixed(2))} ${sizes[i]}`;
  }

  function computeApproxBillINR(usedBytes=0, uploads=0, searches=0){
    // Very rough estimate for safety-checking profitability (NOT an AWS invoice)
    usedBytes = Number(usedBytes||0);
    uploads = Number(uploads||0);
    searches = Number(searches||0);

    const gb = usedBytes / (1024*1024*1024);

    // S3 Standard (approx) per GB-month in INR (Mumbai region varies; keep approx)
    const INR_PER_GB_MONTH = 2.10; // ~ $0.025/GB-month * 84 INR/USD

    // Request estimates (approx)
    const PUT_1000_INR = 0.42; // ~ $0.005/1000 * 84
    const GET_1000_INR = 0.03; // ~ $0.0004/1000 * 84

    const storageCost = gb * INR_PER_GB_MONTH;

    // Assume 1 PUT per photo upload, and ~20 GETs per guest search (thumbs, zips etc.)
    const putCost = (uploads/1000) * PUT_1000_INR;
    const getCost = ((searches*20)/1000) * GET_1000_INR;

    const total = storageCost + putCost + getCost;
    return isFinite(total) ? Math.max(0, total) : 0;
  }
  
