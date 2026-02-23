    /* --- CONFIG & STATE --- */
    const API_BASE = "https://oel3deh9q3.execute-api.ap-south-1.amazonaws.com/prod";
    const GEMINI_API_KEY = "AIzaSyDxtYBRudlxLkQxpGrrc7v5uRuXtL6DMdc";

    const urlParams = new URLSearchParams(window.location.search);
    const linkId = urlParams.get('linkId');
    const urlCid = urlParams.get('cid'); 
    let currentCollectionId = urlCid || null; 
    let currentEventId = urlParams.get('eid');

    let allMatches = []; // Accumulate all loaded matches
    let filteredMatches = []; // Active list
    let displayedMatches = []; // Rendered list
    let selectedIndices = new Set();
    let favorites = new Set(); 
    let pendingSelfieBase64 = null;
    let isSelectMode = false;
    let currentViewIndex = -1; 
    let currentGuestName = ""; 
    let brandingData = null;
    
    // Pagination
    let currentPage = 1;
    let isLoading = false;
    let hasMore = true;
    let totalCount = 0;

    // UI State
    let gridTouchStartDist = 0;
    let gridCurrentCols = 1; 
    let renderedTimeLabels = new Set();
    let aggregatedTags = {}; 
    let aggregatedPeople = {}; 
    
    let activePersonFilter = null;
    let activeTagFilter = null;
    let activeFavFilter = false;

    // Friendly Tags Mapping
    const TAG_MAP = {
        'Suit': 'Formal', 'Tuxedo': 'Formal', 'Gown': 'Elegant', 'Dress': 'Outfit',
        'Smile': 'Happy', 'Laughing': 'Candid', 'Crowd': 'Group', 'Person': 'Solo',
        'Human': 'Portrait', 'Indoors': 'Inside', 'Outdoors': 'Outside', 'Face': 'Close-up'
    };

    function triggerHaptic() { if (navigator.vibrate) navigator.vibrate(10); }

    function showToast(msg, icon = 'fa-circle-info') {
        const container = document.getElementById('toastContainer');
        const el = document.createElement('div');
        el.className = 'toast';
        el.innerHTML = `<i class="fa-solid ${icon}"></i> ${msg}`;
        container.appendChild(el);
        triggerHaptic();
        setTimeout(() => {
            el.style.opacity = '0';
            el.style.transform = 'translateY(20px)';
            setTimeout(() => el.remove(), 300);
        }, 3000);
    }

    /* --- INIT --- */
    window.onload = async () => {
        // Default Grid: 3 cols for desktop, 1 for mobile
        gridCurrentCols = window.innerWidth > 768 ? 3 : 1;
        setGridColumns(gridCurrentCols, false);
        
        const storedFavs = localStorage.getItem('el_favs_' + (linkId || urlCid));
        if(storedFavs) favorites = new Set(JSON.parse(storedFavs));

        setupScrollDateIndicator();
        initGridZoom();
        setupInfiniteScroll();
        setupHistoryBack();

        // Branding Logic
        let brandingUrl = linkId ? `${API_BASE}/get-branding?linkId=${linkId}` : (urlCid ? `${API_BASE}/get-branding?cid=${urlCid}` : null);
        if(brandingUrl) {
            try {
                let res = await fetch(brandingUrl);
                if(res.ok) {
                    let d = await res.json();
                    brandingData = d;
                    if(d.collection_id) currentCollectionId = d.collection_id;
                    if(d.color) {
                        document.documentElement.style.setProperty('--accent', d.color);
                        document.documentElement.style.setProperty('--accent-soft', d.color + '26');
                        document.getElementById('pageLogo').style.borderColor = d.color;
                    }
                    if(d.overlay_opacity) document.documentElement.style.setProperty('--overlay-op', d.overlay_opacity);
                    
                    if(d.header_img) document.getElementById('pageHeader').style.backgroundImage = `url('${d.header_img}')`;
                    if(d.logo) {
                        const logo = document.getElementById('pageLogo');
                        logo.src = d.logo; logo.style.display = 'block';
                    }
                    if(d.welcome_msg) {
                        const el = document.getElementById('welcomeText');
                        el.innerText = d.welcome_msg; el.style.display = 'block';
                    }
                }
            } catch(e) { }
        }
    };

    /* --- HISTORY BACK SUPPORT --- */
    function setupHistoryBack() {
        window.onpopstate = function(event) {
            if(document.getElementById('viewer').classList.contains('open')) {
                document.getElementById('viewer').classList.remove('open');
            }
        };
    }

    /* --- ROTATING LOADER --- */
    const loaderTexts = ["Looking for your best moments…", "Matching faces, please wait…", "Almost there…", "Magic in progress ✨"];
    let loaderInterval;
    function startLoader() {
        let i = 0;
        document.getElementById('loaderText').innerText = loaderTexts[0];
        loaderInterval = setInterval(() => {
            i = (i + 1) % loaderTexts.length;
            document.getElementById('loaderText').innerText = loaderTexts[i];
        }, 1500);
    }
    function stopLoader() { clearInterval(loaderInterval); }

    /* --- HELPERS FOR IDS --- */
    function extractEventIdFromStr(pid) {
        // pid format: collections___CID___events___EID___photos___FILE
        if (!pid) return null;
        try {
            const parts = pid.split('___');
            const evtIdx = parts.indexOf('events');
            if (evtIdx !== -1 && evtIdx + 1 < parts.length) {
                return parts[evtIdx + 1];
            }
        } catch(e) {}
        return null;
    }

    /* --- DATA FETCHING --- */
    async function fetchSearchResults(page) {
        if(isLoading || !hasMore) return;
        isLoading = true;
        document.getElementById('pageLoader').classList.remove('hidden');

        try {
            const base64Clean = pendingSelfieBase64.split(',')[1];
            const res = await fetch(`${API_BASE}/search`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ 
                    linkId: linkId, 
                    collection_id: currentCollectionId, 
                    event_id: currentEventId,
                    selfie_image: base64Clean,
                    page: page,
                    page_size: 20
                })
            });
            const data = await res.json();
            
            isLoading = false;
            document.getElementById('pageLoader').classList.add('hidden');

            if (data.matches && data.matches.length > 0) {
                allMatches = [...allMatches, ...data.matches];
                totalCount = data.total;
                document.getElementById('matchCount').innerText = totalCount;
                document.getElementById('leadMatchCount').innerText = totalCount;
                
                // Re-apply filters if active
                if(activeFavFilter || activePersonFilter || activeTagFilter) {
                    refilterPhotos();
                } else {
                    filteredMatches = allMatches;
                    updateSmartFilters(data.matches); // Accumulate filters
                    renderTimeline(data.matches);
                }
                
                hasMore = data.has_more;
            } else {
                hasMore = false;
                if(page === 1) document.getElementById('noResultsMsg').classList.remove('hidden');
            }
        } catch(e) {
            console.error(e);
            isLoading = false;
            document.getElementById('pageLoader').classList.add('hidden');
            showToast("Error loading photos");
        }
    }

    async function handleSelfieSelect(file) {
        if(!file) return;
        
        // Reset State
        allMatches = []; filteredMatches = []; displayedMatches = [];
        renderedTimeLabels.clear();
        document.getElementById('timelineContainer').innerHTML = '';
        aggregatedTags = {}; aggregatedPeople = {};
        document.getElementById('smartFilters').innerHTML = '';
        currentPage = 1; hasMore = true; totalCount = 0;
        document.getElementById('noResultsMsg').classList.add('hidden');

        document.getElementById('loader').classList.remove('hidden');
        startLoader();
        
        try {
            pendingSelfieBase64 = await resizeImage(file, 800);
            document.getElementById('selfiePreviewImg').src = pendingSelfieBase64;
            document.getElementById('selfiePreviewContainer').classList.remove('hidden');
            document.getElementById('loader').classList.add('hidden');
            stopLoader();
            
            await fetchSearchResults(1);
            
            if(totalCount > 0) {
                document.getElementById('leadModal').classList.add('open');
                document.getElementById('popSound').play().catch(()=>{});
                confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 } });
            }
        } catch(e) { 
            console.error(e);
            stopLoader();
            document.getElementById('loader').classList.add('hidden');
        }
    }

    /* --- SMART FILTERS --- */
    function updateSmartFilters(newMatches) {
        newMatches.forEach(p => {
            if(p.ai_tags) p.ai_tags.forEach(t => { aggregatedTags[t] = (aggregatedTags[t] || 0) + 1; });
            if(p.person_ids) p.person_ids.forEach(pid => {
                if(!aggregatedPeople[pid]) aggregatedPeople[pid] = { count: 0, url: p.thumbnail_url || p.url, box: p.face_box };
                aggregatedPeople[pid].count++;
            });
        });
        
        const container = document.getElementById('smartFilters');
        container.innerHTML = '';
        
        // 0. Favorites Filter (If favs exist)
        if(favorites.size > 0) {
            const favPill = document.createElement('div');
            favPill.className = `filter-chip fav-chip ${activeFavFilter ? 'active' : ''}`;
            favPill.innerHTML = `<i class="fa-solid fa-heart"></i> Favorites`;
            favPill.onclick = () => toggleFavFilter(favPill);
            container.appendChild(favPill);
        }

        // 1. Person Bubbles
        const people = Object.entries(aggregatedPeople).sort((a,b) => b[1].count - a[1].count).slice(0, 5);
        people.forEach(([pid, data]) => {
            if(data.count > 0) {
                const bubble = document.createElement('div');
                bubble.className = `person-bubble ${activePersonFilter === pid ? 'active' : ''}`;
                let imgStyle = "";
                if(data.box) {
                    const cx = (data.box.Left + data.box.Width/2) * 100;
                    const cy = (data.box.Top + data.box.Height/2) * 100;
                    imgStyle = `object-position: ${cx}% ${cy}%; transform: scale(2.0);`; 
                }
                bubble.innerHTML = `<img src="${data.url}" style="${imgStyle}" loading="lazy">`;
                bubble.onclick = () => togglePersonFilter(pid, bubble);
                container.appendChild(bubble);
            }
        });

        // 2. Tag Chips
        const sortedTags = Object.entries(aggregatedTags).sort((a,b) => b[1]-a[1]).slice(0, 8);
        sortedTags.forEach(([tag, count]) => {
            // Friendly Name Mapping
            const displayTag = TAG_MAP[tag] || tag;
            const pill = document.createElement('div');
            pill.className = `filter-chip ${activeTagFilter === tag ? 'active' : ''}`;
            pill.innerHTML = `${displayTag} (${count})`;
            pill.onclick = () => toggleTagFilter(tag, pill);
            container.appendChild(pill);
        });
    }

    function toggleFavFilter(el) {
        activeFavFilter = !activeFavFilter;
        activePersonFilter = null; activeTagFilter = null; // Reset others
        el.classList.toggle('active');
        refilterPhotos();
    }
    function togglePersonFilter(pid, el) {
        activePersonFilter = activePersonFilter === pid ? null : pid;
        activeFavFilter = false; activeTagFilter = null;
        refilterPhotos();
    }
    function toggleTagFilter(tag, el) {
        activeTagFilter = activeTagFilter === tag ? null : tag;
        activeFavFilter = false; activePersonFilter = null;
        refilterPhotos();
    }

    function refilterPhotos() {
        let result = allMatches;
        
        if (activeFavFilter) {
            result = result.filter(p => favorites.has(p.photo_id));
        } else if (activePersonFilter) {
            result = result.filter(p => p.person_ids && p.person_ids.includes(activePersonFilter));
        } else if (activeTagFilter) {
            result = result.filter(p => p.ai_tags && p.ai_tags.includes(activeTagFilter));
        }
        
        filteredMatches = result;
        displayedMatches = []; 
        document.getElementById('timelineContainer').innerHTML = '';
        renderedTimeLabels.clear();
        renderTimeline(filteredMatches);
        updateSmartFilters([]); 
    }

    /* --- TIMELINE RENDERING --- */
    function renderTimeline(batch) {
        const container = document.getElementById('timelineContainer');
        if(batch.length === 0 && allMatches.length > 0) {
            container.innerHTML = `<div style="text-align:center; padding:40px; color:#aaa;">No photos match this filter</div>`;
            return;
        }

        batch.forEach(p => {
            const timeLabel = p.time_label || "Moments";
            
            if (!renderedTimeLabels.has(timeLabel)) {
                renderedTimeLabels.add(timeLabel);
                const header = document.createElement('div');
                header.className = 'timeline-header';
                header.innerHTML = `<i class="fa-regular fa-clock"></i> ${timeLabel}`;
                container.appendChild(header);
                
                const grid = document.createElement('div');
                grid.className = 'masonry-grid';
                grid.id = `grid-${timeLabel.replace(/\s+/g,'-')}`;
                grid.style.columnCount = gridCurrentCols;
                container.appendChild(grid);
            }
            
            const grid = document.getElementById(`grid-${timeLabel.replace(/\s+/g,'-')}`);
            const idx = displayedMatches.length;
            displayedMatches.push(p);
            
            const isFav = favorites.has(p.photo_id) ? 'active' : '';
            
            // FIXED: Fallback to full resolution image if thumbnail fails
            const html = `
            <div class="photo-item" id="pitem-${idx}" onclick="openViewer(${idx})" data-time="${timeLabel}">
                <img 
                    src="${p.thumbnail_url || p.url}" 
                    loading="lazy" 
                    onload="this.classList.add('loaded')" 
                    onerror="if(!this.dataset.retried){this.dataset.retried=true; this.src='${p.url}';} else {this.closest('.photo-item').style.display='none';}"
                >
                <div class="select-ring"></div>
                <button class="fav-btn ${isFav}" onclick="toggleFav(event, '${p.photo_id}', ${idx})">
                    <i class="${isFav?'fa-solid':'fa-regular'} fa-heart"></i>
                </button>
            </div>`;
            grid.insertAdjacentHTML('beforeend', html);
        });
    }

    function setupInfiniteScroll() {
        const sentinel = document.getElementById('sentinel');
        const observer = new IntersectionObserver((entries) => {
            if(entries[0].isIntersecting && !isLoading && hasMore && !document.getElementById('galleryContainer').classList.contains('hidden')) {
                // Only infinite scroll if no filters active
                if (!activeFavFilter && !activePersonFilter && !activeTagFilter) {
                    currentPage++;
                    fetchSearchResults(currentPage);
                }
            }
        }, { rootMargin: '400px' });
        observer.observe(sentinel);
    }

    /* --- VIEWER --- */
    function openViewer(idx) {
        currentViewIndex = idx;
        const p = displayedMatches[idx];
        const img = document.getElementById('viewerImg');
        img.style.opacity = '0.5';
        img.src = p.thumbnail_url || p.url;
        document.getElementById('viewer').classList.add('open');
        history.pushState({viewerOpen: true}, "Photo Viewer", "#viewer");
        
        const hd = new Image();
        hd.onload = () => { img.src = hd.src; img.style.opacity='1'; };
        hd.src = p.url;
        updateViewerFavState(p.photo_id);
    }
    
    function closeViewer() {
        if(document.getElementById('viewer').classList.contains('open')) {
            document.getElementById('viewer').classList.remove('open');
            if (history.state && history.state.viewerOpen) history.back();
        }
    }

    function updateViewerFavState(pid) {
        const isFav = favorites.has(pid);
        const btn = document.getElementById('viewerFavBtn');
        btn.innerHTML = `<i class="${isFav?'fa-solid':'fa-regular'} fa-heart"></i>`;
        if(isFav) btn.classList.add('active'); else btn.classList.remove('active');
    }

    async function toggleFav(e, pid, idx) {
        e.stopPropagation(); triggerHaptic();
        if(favorites.has(pid)) {
            favorites.delete(pid);
            showToast("Removed from favorites");
        } else {
            favorites.add(pid);
            showToast("Added to favorites");
        }
        localStorage.setItem('el_favs_' + (linkId || currentCollectionId), JSON.stringify([...favorites]));
        
        const btn = document.querySelector(`#pitem-${idx} .fav-btn`);
        if(btn) {
            const isFav = favorites.has(pid);
            btn.innerHTML = `<i class="${isFav?'fa-solid':'fa-regular'} fa-heart"></i>`;
            if(isFav) btn.classList.add('active'); else btn.classList.remove('active');
        }
        if(currentViewIndex === idx) updateViewerFavState(pid);
        
        // Update smart filter availability
        if(!activeFavFilter && !activePersonFilter && !activeTagFilter) updateSmartFilters([]);
        
        // --- FIX: DERIVE EVENT ID ---
        const photo = displayedMatches[idx] || allMatches.find(p => p.photo_id === pid);
        const derivedEventId = (photo && photo.event_id) ? photo.event_id : (extractEventIdFromStr(pid) || currentEventId);

        try {
            await fetch(`${API_BASE}/client-api`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: "update_selection",
                    payload: {
                        collection_id: currentCollectionId,
                        photo_id: pid,
                        fav: favorites.has(pid), 
                        guest_name: currentGuestName,
                        link_id: linkId,
                        event_id: derivedEventId // FIXED
                    }
                })
            });
        } catch (err) { console.error(err); }
    }

    function toggleFavFromViewer() {
        if(currentViewIndex >= 0) {
            const p = displayedMatches[currentViewIndex];
            toggleFav({stopPropagation:()=>{}}, p.photo_id, currentViewIndex);
        }
    }

    /* --- GEMINI --- */
    async function generateAICaption() {
        if(currentViewIndex < 0) return;
        const p = displayedMatches[currentViewIndex];
        const btn = document.getElementById('btnMagic');
        
        btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Writing...`;
        btn.disabled = true;
        
        try {
            // FIX: Use fetch with cache: no-store instead of query params to avoid 403 on S3
            const imgUrl = p.thumbnail_url || p.url;
            
            const response = await fetch(imgUrl, { cache: 'no-store', mode: 'cors' });
            if (!response.ok) throw new Error('Failed to fetch image');
            const blob = await response.blob();
            
            const base64 = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(reader.result.split(',')[1]);
                reader.onerror = reject;
                reader.readAsDataURL(blob);
            });

            const prompt = "Write a fun, short Instagram caption for this wedding photo with hashtags.";
            const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${GEMINI_API_KEY}`;
            
            const res = await fetch(apiUrl, {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ "contents": [{ "parts": [{ "text": prompt }, { "inline_data": { "mime_type": "image/jpeg", "data": base64 } }] }] })
            });
            const d = await res.json();
            const text = d.candidates?.[0]?.content?.parts?.[0]?.text || "Couldn't generate caption.";
            
            document.getElementById('captionResult').innerHTML = marked.parse(text);
            document.getElementById('captionModal').classList.add('open');
        } catch(e) {
            showToast("Failed to generate caption. " + e);
        } finally {
            btn.innerHTML = `<i class="fa-solid fa-wand-magic-sparkles"></i> Generate Caption`;
            btn.disabled = false;
        }
    }

    function copyCaption() {
        navigator.clipboard.writeText(document.getElementById('captionResult').innerText);
        showToast("Caption copied!", "fa-copy");
        document.getElementById('captionModal').classList.remove('open');
    }

    /* --- HELPERS --- */
    function resizeImage(file, max) {
        return new Promise(r => {
            const reader = new FileReader();
            reader.onload = e => {
                const img = new Image();
                img.onload = () => {
                    const c = document.createElement('canvas');
                    let w = img.width, h = img.height;
                    if(w>max) { h=Math.round(h*max/w); w=max; }
                    c.width=w; c.height=h;
                    c.getContext('2d').drawImage(img,0,0,w,h);
                    r(c.toDataURL('image/jpeg', 0.9));
                };
                img.src = e.target.result;
            };
            reader.readAsDataURL(file);
        });
    }

    function unlockGallery() {
        const name = document.getElementById('guestName').value;
        const mobile = document.getElementById('guestMobile').value;
        if(!name) return showToast("Name required", "fa-triangle-exclamation");
        
        currentGuestName = name;
        document.getElementById('leadModal').classList.remove('open');
        document.getElementById('searchContainer').classList.add('hidden');
        document.getElementById('galleryContainer').classList.remove('hidden');
        
        // Save Details Call
        try {
            // FIX: DERIVE EVENT ID FOR LEAD
            let payloadEventId = currentEventId;
            if (!payloadEventId && allMatches.length > 0) {
                // Try from object
                const matchWithEvent = allMatches.find(m => m.event_id);
                if (matchWithEvent) payloadEventId = matchWithEvent.event_id;
                // Fallback to string parse
                if (!payloadEventId) payloadEventId = extractEventIdFromStr(allMatches[0].photo_id);
            }

            const base64Clean = pendingSelfieBase64.split(',')[1];
            fetch(`${API_BASE}/save-details`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ 
                    mobile: mobile,
                    linkId: linkId, 
                    name: name, 
                    selfie_image: base64Clean, 
                    photo_count: totalCount, 
                    collection_id: currentCollectionId || linkId,
                    event_id: payloadEventId // FIXED
                })
            });
        } catch(e) { console.error(e); }
    }

    function toggleSelectionMode() {
        isSelectMode = !isSelectMode;
        document.body.classList.toggle('select-mode', isSelectMode);
        const btn = document.getElementById('btnToggleSelect');
        if(isSelectMode) { btn.classList.add('active'); btn.innerHTML = `<i class="fa-solid fa-xmark"></i> Cancel Selection`; showToast("Tap photos to select"); }
        else { btn.classList.remove('active'); btn.innerHTML = `<i class="fa-solid fa-check-double"></i> Select Photos`; selectedIndices.clear(); updateActionBar(); document.querySelectorAll('.photo-item.selected').forEach(el => el.classList.remove('selected')); }
    }

    function updateActionBar() {
        const bar = document.getElementById('actionBar');
        document.getElementById('selCount').innerText = selectedIndices.size;
        if(selectedIndices.size > 0) bar.classList.add('visible'); else bar.classList.remove('visible');
    }

    function toggleSelectAll() {
        const isAllSelected = selectedIndices.size === displayedMatches.length;
        if(isAllSelected) {
            selectedIndices.clear();
            document.querySelectorAll('.photo-item.selected').forEach(el => el.classList.remove('selected'));
        } else {
            displayedMatches.forEach((_, i) => {
                selectedIndices.add(i);
                const el = document.getElementById(`pitem-${i}`);
                if(el) el.classList.add('selected');
            });
        }
        updateActionBar();
    }

    function downloadSingle() {
        const p = displayedMatches[currentViewIndex];
        const btn = document.getElementById('viewerDlBtn');
        btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Downloading…`;
        btn.disabled = true;
        fetch(p.url).then(r=>r.blob()).then(b=>{ 
            saveAs(b, "photo.jpg"); 
            btn.innerHTML=`<i class="fa-solid fa-check"></i> Saved successfully`; 
            setTimeout(()=> { btn.innerHTML=`<i class="fa-solid fa-download"></i> Save HD Photo`; btn.disabled = false; }, 2000); 
        });
    }

    async function downloadSelectedItems() {
        if(selectedIndices.size === 0) return;
        const indices = Array.from(selectedIndices);
        const btn = document.querySelector('.act-btn.highlight');
        btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Saving…`;
        btn.disabled = true;
        showToast("Saving your photos…");
        for(let i of indices) {
            try {
                const p = displayedMatches[i];
                const r = await fetch(p.url);
                saveAs(await r.blob(), `photo_${i}.jpg`);
            } catch(e) { saveAs(displayedMatches[i].url, `photo_${i}.jpg`); }
            await new Promise(r => setTimeout(r, 300));
        }
        btn.innerHTML = `<i class="fa-solid fa-download"></i> Save`;
        btn.disabled = false;
        showToast("Saved to your gallery!", "fa-circle-check");
    }

    async function downloadAsZip() {
        if(selectedIndices.size === 0) return;
        const zip = new JSZip();
        const folder = zip.folder("Photos");
        const btn = document.querySelectorAll('.act-btn')[2];
        btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Preparing…`;
        btn.disabled = true;
        showToast("Preparing your zip…");
        const indices = Array.from(selectedIndices);
        await Promise.all(indices.map(async idx => {
            try {
                const p = displayedMatches[idx];
                const b = await fetch(p.url).then(r=>r.blob());
                folder.file(`photo_${idx}.jpg`, b);
            } catch(e){}
        }));
        const c = await zip.generateAsync({type:"blob"});
        saveAs(c, "EventLens_Photos.zip");
        btn.innerHTML = `<i class="fa-solid fa-file-zipper"></i> Download Zip`;
        btn.disabled = false;
        showToast("Zip downloaded successfully", "fa-circle-check");
    }

    async function shareNative() {
        if(navigator.share) { try { await navigator.share({title:'My Photos', url:window.location.href}); } catch(e){} }
        else { window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(window.location.href)}`, '_blank'); }
    }

    // Grid Zoom
    function initGridZoom() {
        const c = document.getElementById('timelineContainer');
        let start=0;
        c.addEventListener('touchstart', e => { if(e.touches.length==2) start = Math.hypot(e.touches[0].pageX-e.touches[1].pageX, e.touches[0].pageY-e.touches[1].pageY); }, {passive: true});
        c.addEventListener('touchmove', e => {
            if(e.touches.length==2) {
                const dist = Math.hypot(e.touches[0].pageX-e.touches[1].pageX, e.touches[0].pageY-e.touches[1].pageY);
                if(Math.abs(dist-start)>50) {
                    gridCurrentCols = dist>start ? 1 : 3;
                    setGridColumns(gridCurrentCols);
                    start=dist;
                }
            }
        }, {passive: true});
    }
    function setGridColumns(cols, animate = true) {
        if (gridCurrentCols !== cols || !animate) {
            gridCurrentCols = cols;
            document.querySelectorAll('.masonry-grid').forEach(grid => grid.style.columnCount = gridCurrentCols);
            if(animate) triggerHaptic();
        }
    }
    
    // Viewer Touch
    let touchStartX = 0, touchEndX = 0, lastTap = 0;
    const viewerEl = document.getElementById('viewer');
    viewerEl.addEventListener('touchstart', e => { touchStartX = e.changedTouches[0].screenX; }, {passive: true});
    viewerEl.addEventListener('touchend', e => {
        touchEndX = e.changedTouches[0].screenX;
        if (touchEndX < touchStartX - 50) changeViewerPhoto(1);
        if (touchEndX > touchStartX + 50) changeViewerPhoto(-1);
        const currentTime = new Date().getTime();
        if (currentTime - lastTap < 300) { e.preventDefault(); const img = document.getElementById('viewerImg'); img.style.transform = img.style.transform === "scale(1)" ? "scale(2.5)" : "scale(1)"; }
        lastTap = currentTime;
    }, {passive: false});

    function changeViewerPhoto(dir) {
        const newIndex = currentViewIndex + dir;
        if(newIndex >= 0 && newIndex < displayedMatches.length) openViewer(newIndex);
    }

    function setupScrollDateIndicator() {
        const ind = document.getElementById('dateIndicator');
        let t;
        window.addEventListener('scroll', () => {
            ind.classList.add('visible');
            const el = document.elementFromPoint(window.innerWidth/2, 200);
            const item = el?.closest('.photo-item');
            if(item) ind.innerText = item.getAttribute('data-time');
            clearTimeout(t); t = setTimeout(()=>ind.classList.remove('visible'), 1000);
        });
    }

    // Cam / Image Fix
    let mediaStream = null;
    async function openCamera() {
        const modal = document.getElementById('cameraModal');
        const video = document.getElementById('camFeed');
        modal.classList.add('active');
        try { mediaStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false }); video.srcObject = mediaStream; } 
        catch(e) { closeCamera(); document.getElementById('selfieInput').click(); }
    }
    function closeCamera() {
        const modal = document.getElementById('cameraModal');
        modal.classList.remove('active');
        if(mediaStream) { mediaStream.getTracks().forEach(track => track.stop()); mediaStream = null; }
        document.getElementById('camFeed').srcObject = null;
    }
    function capturePhoto() {
        const video = document.getElementById('camFeed');
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth; canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        ctx.translate(canvas.width, 0); ctx.scale(-1, 1);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(blob => { handleSelfieSelect(blob); closeCamera(); }, 'image/jpeg', 0.9);
    }

    (function(){ setInterval(()=>{ document.querySelectorAll('img').forEach(i=>{ if(!i.hasAttribute('referrerpolicy')) i.setAttribute('referrerpolicy','no-referrer'); }); },1000); })();
