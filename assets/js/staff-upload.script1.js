        const API_BASE = "https://oel3deh9q3.execute-api.ap-south-1.amazonaws.com/prod"; 
        const COGNITO_DOMAIN = "https://ap-south-1mva8s6f3w.auth.ap-south-1.amazoncognito.com";
        const CLIENT_ID = "6j3gec3kk0q0ktkals8cr8s367";
        const REDIRECT_URI = window.location.origin + window.location.pathname;

        const qs = new URLSearchParams(window.location.search);
        const PREFILL_CID = (qs.get('cid') || qs.get('collection_id') || '').trim();
        const PREFILL_EID = (qs.get('eid') || qs.get('event_id') || '').trim();
        const LINK_TOKEN_RAW = (qs.get('id_token') || qs.get('idToken') || qs.get('token') || qs.get('t') || '').trim();

        function stripSensitiveParams() {
          try {
            const u = new URL(window.location.href);
            ['id_token','idToken','token','t','code','state'].forEach(p => u.searchParams.delete(p));
            history.replaceState({}, '', u.toString());
          } catch (e) {}
        }

        let idToken = localStorage.getItem('idToken') || '';

        if (!idToken && LINK_TOKEN_RAW) {
          idToken = LINK_TOKEN_RAW.startsWith('Bearer ') ? LINK_TOKEN_RAW.slice(7).trim() : LINK_TOKEN_RAW;
          localStorage.setItem('idToken', idToken);
          try {
            const u = new URL(window.location.href);
            ['id_token','idToken','token','t'].forEach(k => u.searchParams.delete(k));
            history.replaceState({}, '', u.toString());
          } catch(e) {}
        }
        let uploadQueue = [];
        let isUploading = false;
        let isPaused = false;
        let currentBatchIndex = 0;
        let processedCount = 0;
        let failedCount = 0;
        let skippedCount = 0;
        let BATCH_SIZE = 5; // Reduced batch size slightly since we do duplicate uploads now
        let wakeLock = null;

        async function exchangeCode(code) {
          const tokenEndpoint = `${COGNITO_DOMAIN}/oauth2/token`;
          const params = new URLSearchParams();
          params.set('grant_type', 'authorization_code');
          params.set('client_id', CLIENT_ID);
          params.set('code', code);
          params.set('redirect_uri', REDIRECT_URI);

          const resp = await fetch(tokenEndpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: params.toString()
          });

          if (!resp.ok) {
            const txt = await resp.text().catch(() => '');
            throw new Error(`Token exchange failed (${resp.status}) ${txt}`);
          }
          const data = await resp.json();
          if (data.id_token) {
            idToken = data.id_token;
            localStorage.setItem('idToken', idToken);
          }
        }

        async function initMainAfterAuth() {
          document.getElementById('userInfo').classList.remove('hidden');
          if (PREFILL_CID) {
            const colSelect = document.getElementById('colSelect');
            colSelect.innerHTML = `<option value="${PREFILL_CID}">${PREFILL_CID}</option>`;
            colSelect.value = PREFILL_CID;
            colSelect.disabled = true;
            await loadEvents();
            if (PREFILL_EID) {
              const eventSelect = document.getElementById('eventSelect');
              const opt = Array.from(eventSelect.options).find(o => o.value === PREFILL_EID);
              if (opt) eventSelect.value = PREFILL_EID;
            }
            return;
          }
          await loadCollections();
        }

        window.onload = async () => {
            const params = new URLSearchParams(window.location.search);
            const code = params.get('code');
            if (code) {
                try {
                    await exchangeCode(code);
                } catch (e) {
                    showView('viewLogin');
                    log('Login failed: ' + (e?.message || e), 'error');
                    return;
                }
                stripSensitiveParams();
            }
            if (!idToken) {
                showView('viewLogin');
                return;
            }
            showView('viewMain');
            await initMainAfterAuth();
        };

        const requestWakeLock = async () => {
            if ('wakeLock' in navigator) {
                try {
                    wakeLock = await navigator.wakeLock.request('screen');
                    document.getElementById('wakeLockStatus').classList.remove('hidden');
                    document.getElementById('wakeLockStatus').classList.add('flex');
                    wakeLock.addEventListener('release', () => {
                        document.getElementById('wakeLockStatus').classList.add('hidden');
                        document.getElementById('wakeLockStatus').classList.remove('flex');
                    });
                } catch (err) {}
            }
        };

        const releaseWakeLock = () => {
            if (wakeLock !== null) {
                wakeLock.release();
                wakeLock = null;
            }
        };

        async function api(path, method = 'GET', body = null, retries = 5) {
            const headers = { 'Authorization': idToken, 'Content-Type': 'application/json' };
            const opts = { method, headers };
            if(body) opts.body = JSON.stringify(body);

            for (let i = 0; i < retries; i++) {
                try {
                    const res = await fetch(`${API_BASE}${path}`, opts);
                    if (res.status === 500) throw new Error("Internal Server Error");
                    if (!res.ok) throw new Error(await res.text());
                    return await res.json();
                } catch (err) {
                    if (i === retries - 1) throw err;
                    await new Promise(r => setTimeout(r, Math.pow(2, i) * 1000));
                }
            }
        }

        async function loadCollections() {
            try {
                const data = await api('/get-collections');
                const list = data.Items || data;
                document.getElementById('colSelect').innerHTML = '<option value="">Select Collection</option>' + list.map(c => `<option value="${c.collection_id}">${c.name}</option>`).join('');
            } catch(e) { log("Col Load Error: " + e.message, "error"); }
        }

        async function loadEvents() {
            const cid = document.getElementById('colSelect').value;
            if(!cid) return;
            try {
                const data = await api('/get-events', 'POST', { collection_id: cid });
                const events = data.events || data.Items || [];
                document.getElementById('evSelect').innerHTML = '<option value="">Select Event</option>' + events.map(e => `<option value="${e.event_id}">${e.name}</option>`).join('');
            } catch(e) { log("Event Load Error: " + e.message, "error"); }
        }

        function handleFiles(files) {
            if(isUploading) return;
            const validFiles = Array.from(files).filter(f => f.name.match(/\.(jpg|jpeg|png|heic)$/i));
            if(validFiles.length === 0) {
                log("RED ALERT: No valid image files!", "error");
                return;
            }
            uploadQueue = validFiles; 
            currentBatchIndex = 0;
            processedCount = 0; 
            failedCount = 0;
            skippedCount = 0;
            document.getElementById('statsText').innerText = `${validFiles.length} files selected. Ready.`;
            document.getElementById('progressBox').classList.remove('hidden');
            document.getElementById('btnStart').disabled = false;
            document.getElementById('btnPause').classList.add('hidden');
            updateUIProgress();
        }

        function togglePause() {
            isPaused = !isPaused;
            document.getElementById('btnPause').innerHTML = isPaused ? '<i class="fa-solid fa-play"></i> Resume' : '<i class="fa-solid fa-pause"></i> Pause';
            if(!isPaused) {
                requestWakeLock();
                startUpload();
            } else {
                releaseWakeLock();
            }
        }

        // --- NEW: Helper to resize image on client side for thumbnail ---
        function createThumbnail(file, maxWidth = 400) {
            return new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = (e) => {
                    const img = new Image();
                    img.onload = () => {
                        const canvas = document.createElement('canvas');
                        let width = img.width;
                        let height = img.height;
                        if (width > maxWidth) {
                            height = Math.round(height * (maxWidth / width));
                            width = maxWidth;
                        }
                        canvas.width = width;
                        canvas.height = height;
                        const ctx = canvas.getContext('2d');
                        ctx.drawImage(img, 0, 0, width, height);
                        canvas.toBlob((blob) => {
                            if (blob) resolve(blob);
                            else reject(new Error("Thumbnail generation failed"));
                        }, 'image/jpeg', 0.8);
                    };
                    img.onerror = reject;
                    img.src = e.target.result;
                };
                reader.onerror = reject;
                reader.readAsDataURL(file);
            });
        }

        async function startUpload() {
            const cid = document.getElementById('colSelect').value;
            const eid = document.getElementById('evSelect').value;
            if(!cid || !eid) {
                showToast("Select Collection & Event!", "error");
                return;
            }
            isUploading = true;
            isPaused = false;
            document.getElementById('btnStart').disabled = true;
            document.getElementById('btnPause').classList.remove('hidden');
            document.getElementById('btnPause').disabled = false;
            document.getElementById('uploadTitle').innerText = "Bulk Upload in Progress...";
            await requestWakeLock();

            for (let i = currentBatchIndex; i < uploadQueue.length; i += BATCH_SIZE) {
                if(isPaused || !isUploading) { currentBatchIndex = i; return; }
                const batch = uploadQueue.slice(i, i + BATCH_SIZE);
                log(`Batch [${Math.ceil((i+1)/BATCH_SIZE)}]: Processing ${batch.length} files...`);
                await processBatch(batch, cid, eid);
                currentBatchIndex = i + BATCH_SIZE;
                await new Promise(r => setTimeout(r, 1000));
            }
            isUploading = false;
            releaseWakeLock();
            document.getElementById('btnPause').classList.add('hidden');
            document.getElementById('uploadTitle').innerText = "Tasks Complete";
            showToast("Bulk upload finished successfully.");
            log("FINAL STATUS: All photos processed.", "success");
        }

        async function processBatch(files, cid, eid) {
            const fileMetas = [];
            for(const file of files) {
                const hash = await computeHash(file);
                fileMetas.push({ 
                    name: file.name.replace(/[^a-zA-Z0-9.]/g, '_'), 
                    size: file.size, 
                    hash, 
                    fileObj: file 
                });
            }

            try {
                // Get upload URLs for both main photo AND thumbnail
                const res = await api('/generate-upload-urls', 'POST', { 
                    collection_id: cid, 
                    event_id: eid, 
                    files: fileMetas.map(m => ({ name: m.name, hash: m.hash, size: m.size })) 
                });
                
                const urls = res.urls || [];
                const skippedBatchCount = fileMetas.length - urls.length;
                skippedCount += skippedBatchCount;
                if(skippedBatchCount > 0) log(`Info: ${skippedBatchCount} skipped (duplicates).`, "info");

                // Execute uploads in parallel
                await Promise.all(urls.map(async u => {
                    const meta = fileMetas.find(m => m.hash === u.hash);
                    if(!meta) return;

                    try {
                        // 1. Upload Original High-Res Photo
                        const uploadMain = fetch(u.uploadURL, { 
                            method: 'PUT', 
                            body: meta.fileObj, 
                            headers: { 'Content-Type': 'image/jpeg', 'x-amz-meta-original-hash': meta.hash } 
                        });

                        // 2. Generate & Upload Thumbnail
                        let uploadThumb = Promise.resolve(); // Default to resolved if no url
                        if (u.thumbnailUploadURL) {
                            // Create thumbnail locally
                            const thumbBlob = await createThumbnail(meta.fileObj, 300); // 300px width
                            uploadThumb = fetch(u.thumbnailUploadURL, {
                                method: 'PUT',
                                body: thumbBlob,
                                headers: { 'Content-Type': 'image/jpeg' }
                            });
                        }

                        // Wait for both to complete
                        const [resMain, resThumb] = await Promise.all([uploadMain, uploadThumb]);

                        if(resMain.ok) {
                            if(u.thumbnailUploadURL && !resThumb.ok) {
                                log(`Warning: Thumbnail failed for ${meta.name}`, "error");
                                // We count it as success if main photo uploaded, but warn about thumbnail
                            }
                            processedCount++;
                            log(`Success: ${meta.name} + Thumbnail uploaded.`, "success");
                        } else {
                            failedCount++;
                            log(`Error: S3 rejected ${meta.name}`, "error");
                        }
                    } catch(e) { 
                        failedCount++; 
                        log(`Upload Error ${meta.name}: ${e.message}`, "error");
                    }
                    updateUIProgress();
                }));
            } catch(e) { 
                log(`Batch Failed: ${e.message}`, "error");
                failedCount += files.length; 
                updateUIProgress(); 
            }
        }

        async function computeHash(file) {
            const buffer = await file.arrayBuffer();
            const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
            return Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, '0')).join('');
        }

        function updateUIProgress() {
            const total = uploadQueue.length;
            const current = processedCount + failedCount + skippedCount;
            const pct = total > 0 ? Math.round((current / total) * 100) : 0;
            document.getElementById('totalPct').innerText = `${pct}%`;
            document.getElementById('progressBar').style.width = `${pct}%`;
            document.getElementById('countUploaded').innerText = processedCount;
            document.getElementById('countFailed').innerText = failedCount;
            document.getElementById('countSkipped').innerText = skippedCount;
            document.getElementById('statsText').innerText = `${current} of ${total} files processed.`;
        }

        function log(msg, type = 'info') {
            const list = document.getElementById('logList');
            const el = document.createElement('div');
            el.className = type === 'error' ? 'text-red-500 font-bold' : (type === 'success' ? 'text-emerald-500' : 'text-zinc-500');
            el.innerHTML = `[${new Date().toLocaleTimeString()}] > ${msg}`;
            list.prepend(el);
            if(list.children.length > 200) list.removeChild(list.lastChild); 
        }

        function copyLogs() {
            const list = document.getElementById('logList');
            const text = Array.from(list.children).map(el => el.innerText).join('\n');
            const temp = document.createElement("textarea");
            temp.value = text;
            document.body.appendChild(temp);
            temp.select();
            document.execCommand("copy");
            document.body.removeChild(temp);
            showToast("Full logs copied to clipboard!");
        }

        function showView(id) {
            document.getElementById('viewLogin').classList.add('hidden');
            document.getElementById('viewMain').classList.add('hidden');
            document.getElementById(id).classList.remove('hidden');
        }

        function doLogin() { window.location.href = `${COGNITO_DOMAIN}/login?client_id=${CLIENT_ID}&response_type=code&scope=email+openid+profile&redirect_uri=${encodeURIComponent(REDIRECT_URI)}`; }

        function doLogout() {
            localStorage.clear();
            window.location.href = window.location.pathname;
        }

        function showToast(msg, type = "success") {
            const t = document.getElementById('toast');
            document.getElementById('toastMsg').innerText = msg;
            t.classList.remove('hidden', 'translate-x-full');
            if(type === "error") t.style.borderColor = "#ef4444"; else t.style.borderColor = "#27272a";
            setTimeout(() => t.classList.add('translate-x-full'), 3000);
        }
    
