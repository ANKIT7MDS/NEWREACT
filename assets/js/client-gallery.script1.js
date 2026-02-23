        const API = "https://oel3deh9q3.execute-api.ap-south-1.amazonaws.com/prod/client-api";
        const params = new URLSearchParams(location.search);
        // FIX: Removed default collection ID to prevent accessing demo data accidentally
        let colId = params.get('cid') || params.get('collection_id');
        // FIX: Accept both linkId and id param from legacy links
        const linkId = (params.get('linkId') || params.get('id') || '').trim();
        // Support for manually passed event ID
        const urlEid = (params.get('eid') || params.get('event_id') || '').trim();
        
        let photos = [], selections = {}, nextToken = null, loading = false, idx = 0;
        let peopleMap = {}; 
        let activePersonFilter = null;
        let slideshowInterval = null;
        let pinRequired = false;
        
        // Anti-recursion brake
        let autoFetchCount = 0;

        // INIT
        window.onload = async () => {
            if(linkId) {
                try {
                    // Corrected fetch call using POST
                    const res = await fetch(API, {
                        method: 'POST',
                        body: JSON.stringify({
                            action: 'get_branding',
                            payload: { linkId: linkId }
                        })
                    });
                    const d = await res.json();
                    if(d.collection_id) colId = d.collection_id;
                    applyBranding(d);
                } catch(e){
                    console.error("Branding load failed:", e);
                }
            } else if(colId) {
                loadBranding();
            } else {
                document.body.innerHTML = "<div style='color:#fff;text-align:center;padding:50px;'>Invalid Link (Missing ID)</div>";
            }
        };

        // NEW: Real Login with PIN Verification
        async function tryLogin() {
            const pinVal = document.getElementById('pinInput').value;
            if(!pinVal) return alert("Please enter PIN");
            
            const btn = document.querySelector('.login-card button');
            const originalText = btn.innerText;
            btn.innerText = "Verifying...";
            btn.disabled = true;

            try {
                const res = await fetch(API, {
                    method: 'POST',
                    body: JSON.stringify({ 
                        action: "verify_pin", 
                        payload: { collection_id: colId, pin: pinVal } 
                    })
                });
                
                if(res.status === 200) {
                    document.getElementById('authView').style.display = 'none';
                    document.getElementById('galleryView').style.display = 'block';
                    loadPhotos(true);
                } else {
                    alert("Incorrect PIN. Please try again.");
                }
            } catch(e) {
                alert("Login Error: " + e.message);
            }
            
            btn.innerText = originalText;
            btn.disabled = false;
        }

        // LOAD PHOTOS (PAGINATION + FILTERS)
        async function loadPhotos(reset) {
            if(loading) return;
            loading = true;
            document.getElementById('loader').style.display = 'block';
            document.getElementById('loadMoreBtn').style.display = 'none';

            if(reset) { 
                photos = []; 
                document.getElementById('grid').innerHTML = ''; 
                nextToken = null; 
                peopleMap = {}; 
                autoFetchCount = 0; // Reset brake on fresh load
            }
            
            // --- CRITICAL FIX: INCREASED LIMIT TO 3000 & SEND LINK ID ---
            const payload = { 
                collection_id: colId, 
                limit: 3000, // Maximized scan limit to reduce requests
                next_token: nextToken,
                link_id: linkId // This is key for event filtering
            };
            
            // Pass event_id if present in URL
            if(urlEid) payload.event_id = urlEid;
            
            console.log("Sending Payload:", payload);

            const txt = document.getElementById('textFilter').value;
            const date = document.getElementById('dateInput').value;
            if(txt) payload.text_filter = txt;
            if(date) payload.date_filter = date;
            if(activePersonFilter) payload.person_filter = activePersonFilter;

            try {
                const res = await fetch(API, {
                    method: 'POST',
                    body: JSON.stringify({ action: "get_client_view", payload: payload })
                });
                const data = await res.json();
                
                const newP = data.photos || [];
                nextToken = data.next_token;
                
                newP.forEach(p => { 
                    if(p.status) selections[p.id] = p.status; 
                    if(p.person_id && p.person_id !== 'unknown') {
                        if(!peopleMap[p.person_id]) peopleMap[p.person_id] = { count: 0, thumb: p.thumb };
                        peopleMap[p.person_id].count++;
                    }
                });
                
                photos = [...photos, ...newP];
                render(newP, photos.length - newP.length);
                renderPeople();
                updateCounters();

                // RECURSION FIX WITH SAFETY BRAKE
                // If backend filters everything out (empty array) but says there's more data,
                // we auto-fetch. But only up to 25 times to prevent infinite loops.
                if (newP.length === 0 && nextToken) {
                    if(autoFetchCount < 25) {
                        console.log(`Empty page detected (${autoFetchCount+1}/25), fetching next page...`);
                        autoFetchCount++;
                        loading = false; 
                        await loadPhotos(false); 
                        return; 
                    } else {
                        console.warn("Max auto-fetch reached. Stopping to save browser.");
                        // Force show load more button even if empty so user can continue manually
                        if(nextToken) document.getElementById('loadMoreBtn').style.display = 'inline-block';
                    }
                } else {
                    // Reset count if we found photos
                    autoFetchCount = 0;
                }

                if(nextToken) document.getElementById('loadMoreBtn').style.display = 'inline-block';

            } catch(e) { console.error(e); }
            
            loading = false;
            document.getElementById('loader').style.display = 'none';
        }

        // RENDER GRID
        function render(list, offset) {
            const grid = document.getElementById('grid');
            if(list.length === 0 && offset === 0 && !loading) {
                grid.innerHTML = '<div style="padding:40px;text-align:center;color:#666;grid-column:1/-1;">No photos found</div>';
                return;
            }
            list.forEach((p, i) => {
                const d = document.createElement('div');
                d.className = 'ph-card';
                d.id = 'card-' + p.id;
                d.onclick = () => openLb(offset + i);
                
                // Smart Thumb Fallback
                let thumb = p.thumb || p.url;

                d.innerHTML = `
                    <img src="${thumb}" loading="lazy" onload="this.classList.add('loaded')" onerror="if(this.src!=='${p.url}') this.src='${p.url}'">
                    <div class="ph-actions" id="act-${p.id}"></div>
                `;
                grid.appendChild(d);
            });
            updateUI();
        }

        // RENDER PEOPLE BUBBLES
        function renderPeople() {
            const list = Object.entries(peopleMap).sort((a,b) => b[1].count - a[1].count);
            if(list.length === 0) return;
            
            document.getElementById('peopleBar').style.display = 'block';
            const cont = document.getElementById('peopleList');
            cont.innerHTML = '';
            
            if(activePersonFilter) {
                 const all = document.createElement('div');
                 all.className = 'person-bubble';
                 all.innerHTML = `<div class="person-img" style="display:flex;align-items:center;justify-content:center;background:#333;"><i class="fa-solid fa-xmark"></i></div><div class="person-count">Clear</div>`;
                 all.onclick = () => { activePersonFilter = null; loadPhotos(true); };
                 cont.appendChild(all);
            }

            list.slice(0, 15).forEach(([pid, data]) => {
                const div = document.createElement('div');
                div.className = `person-bubble ${activePersonFilter === pid ? 'active' : ''}`;
                div.onclick = () => { 
                    if(activePersonFilter === pid) activePersonFilter = null;
                    else activePersonFilter = pid;
                    loadPhotos(true); 
                };
                div.innerHTML = `<img src="${data.thumb}" class="person-img"><div class="person-count">${data.count}</div>`;
                cont.appendChild(div);
            });
        }

        // FILTER TABS
        function setTab(tab) {
            currentTab = tab;
            document.querySelectorAll('.chip').forEach(c=>c.classList.remove('active'));
            document.getElementById('filter-'+tab).classList.add('active');
            
            const grid = document.getElementById('grid');
            const cards = grid.children;
            for(let i=0; i<cards.length; i++) {
                const pid = cards[i].id.replace('card-', '');
                const s = selections[pid];
                if(tab==='all') cards[i].style.display = 'block';
                else if(tab==='selected') cards[i].style.display = s?.selected ? 'block' : 'none';
                else if(tab==='fav') cards[i].style.display = s?.fav ? 'block' : 'none';
            }
        }

        function applyFilters(reset) { loadPhotos(reset); }
        function openGuestSearch() { window.location.href = `index.html?cid=${colId}`; }

        // SELECTION ACTION
        async function toggleAction(type) {
            const p = photos[idx];
            const pid = p.id || p.photo_id;
            
            if(!selections[pid]) selections[pid] = {};
            selections[pid][type] = !selections[pid][type];
            
            updateUI();
            
            fetch(API, {
                method: 'POST',
                body: JSON.stringify({
                    action: "update_selection",
                    payload: { collection_id: colId, photo_id: pid, selection_type: type, value: selections[pid][type], user_type: "client" }
                })
            }).catch(e => console.error("Sync failed", e));
        }

        function updateUI() {
            let n = 0;
            Object.values(selections).forEach(s => { if(s.selected) n++; });
            document.getElementById('selCount').innerText = n;
            document.getElementById('submitBar').classList.toggle('show', n > 0);

            if(document.getElementById('lightbox').style.display === 'flex') {
                const s = selections[photos[idx].id] || {};
                document.getElementById('lbSel').className = s.selected ? 'lb-action active-sel' : 'lb-action';
                document.getElementById('lbFav').className = s.fav ? 'lb-action active-fav' : 'lb-action';
                document.getElementById('lbCount').innerText = `${idx+1} / ${photos.length}`;
            }
            
            photos.forEach(p => {
                const s = selections[p.id];
                const d = document.getElementById('act-'+p.id);
                const c = document.getElementById('card-'+p.id);
                if(d) {
                    let h = '';
                    if(s?.selected) h += `<div class="dot active"><i class="fa-solid fa-check"></i></div>`;
                    if(s?.fav) h += `<div class="dot fav-active"><i class="fa-solid fa-heart"></i></div>`;
                    d.innerHTML = h;
                    c.style.border = s?.selected ? '2px solid var(--primary)' : 'none';
                }
            });
        }
        
        // ZIP DOWNLOAD
        async function downloadZip() {
            const btn = document.querySelector('button[onclick="downloadZip()"]');
            const originalText = btn.innerHTML;
            btn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Zipping...`;
            
            const zip = new JSZip();
            const folder = zip.folder("Selected_Photos");
            const selectedPids = Object.keys(selections).filter(pid => selections[pid].selected);
            
            if(selectedPids.length === 0) {
                alert("No photos selected!");
                btn.innerHTML = originalText;
                return;
            }
            
            let count = 0;
            for(const pid of selectedPids) {
                const p = photos.find(x => (x.id || x.photo_id) === pid);
                if(p && p.url) {
                    try {
                        const blob = await fetch(p.url).then(r => r.blob());
                        folder.file(`photo_${count+1}.jpg`, blob);
                        count++;
                        btn.innerHTML = `Zipping ${count}/${selectedPids.length}...`;
                    } catch(e) {}
                }
            }
            
            if(count > 0) {
                const content = await zip.generateAsync({type:"blob"});
                saveAs(content, "My_Selection.zip");
            } else {
                alert("Could not download photos. Wait for loading.");
            }
            btn.innerHTML = originalText;
        }

        // SLIDESHOW
        function toggleSlideshow() {
            const btn = document.getElementById('slideshowBtn');
            if(slideshowInterval) {
                stopSlideshow();
            } else {
                btn.className = "fa-solid fa-pause lb-play-btn";
                slideshowInterval = setInterval(() => {
                    if(idx < photos.length - 1) navLb(1);
                    else stopSlideshow();
                }, 3000);
            }
        }

        function stopSlideshow() {
            if(slideshowInterval) {
                clearInterval(slideshowInterval);
                slideshowInterval = null;
                document.getElementById('slideshowBtn').className = "fa-solid fa-play lb-play-btn";
            }
        }

        // LIGHTBOX NAVIGATION
        function openLb(i) {
            idx = i;
            const p = photos[idx];
            document.getElementById('lbImg').src = p.url;
            document.getElementById('lightbox').style.display = 'flex';
            updateUI();
        }
        
        function closeLightbox() {
            document.getElementById('lightbox').style.display = 'none';
            stopSlideshow();
        }
        
        function navLb(d) {
            idx += d;
            if(idx < 0) idx = 0;
            if(idx >= photos.length) idx = photos.length - 1;
            openLb(idx);
        }

        // BRANDING
        async function loadBranding() {
            try {
                // Correctly use POST for get_branding as configured in API Gateway
                const res = await fetch(API, {
                    method: 'POST',
                    body: JSON.stringify({ 
                        action: 'get_branding', 
                        payload: { cid: colId }
                    })
                }); 
                applyBranding(await res.json());
            } catch(e) {}
        }

        function applyBranding(d) {
            if(d.color) document.documentElement.style.setProperty('--primary', d.color);
            if(d.collection_name) document.getElementById('brandName').innerText = d.collection_name;
            if(d.welcome_msg) document.getElementById('welcomeText').innerText = d.welcome_msg;
            
            if(d.header_img) document.getElementById('heroSec').style.backgroundImage = `url('${d.header_img}')`;
            if(d.logo) {
                const l = document.getElementById('brandLogo');
                l.src = d.logo; l.style.display = 'block';
            }

            // AUTO-LOGIN IF NO PIN REQUIRED
            if(d.pin_required === false) {
                document.getElementById('authView').style.display = 'none';
                document.getElementById('galleryView').style.display = 'block';
                loadPhotos(true);
            }
        }
        
        function submitFinal() { alert("Selections sent!"); }
        function showToast(m, t) {
            const el = document.getElementById('toast');
            el.innerText = m; el.style.display='block';
            setTimeout(()=>el.style.display='none', 3000);
        }
        
        // Counter update helper (missing in original)
        function updateCounters() {
             // implemented inside updateUI for simplicity
        }
    
