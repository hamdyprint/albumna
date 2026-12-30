/* ================= app part 2: viewer, sheet, backup, pdf, wiring ================= */

/* ---------- tiny toast ---------- */
let toastTimer = null;
function toast(msg){
  let el = $('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.style.cssText = 'position:fixed;bottom:calc(96px + env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);' +
      'background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.18);color:#fff;padding:10px 16px;' +
      'border-radius:14px;font-size:14px;z-index:99;backdrop-filter:blur(10px);max-width:86vw;text-align:center';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
}

/* ---------- modal ---------- */
function modalOpen({ title, bodyHtml, actions }){
  $('modalTitle').textContent = title || '';
  $('modalBody').innerHTML = bodyHtml || '';
  const wrap = $('modalActions');
  wrap.innerHTML = '';
  (actions || []).forEach(a => {
    const b = document.createElement('button');
    b.className = 'btn ' + (a.style || 'soft') + ' wide';
    b.textContent = a.label;
    b.onclick = () => { if (a.keepOpen !== true) closeModal(); a.onClick && a.onClick(); };
    wrap.appendChild(b);
  });
  $('modal').classList.remove('hidden');
}
function closeModal(){ $('modal').classList.add('hidden'); }
function modalInfo(text, title){
  modalOpen({ title: title || 'خلي بالك', bodyHtml: '<p class="tiny">' + esc(text) + '</p>', actions: [{ label: 'تمام', style: 'primary' }] });
}
function esc(s){
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* ---------- sheet ---------- */
function openSheet(html){
  $('sheetBody').innerHTML = html;
  $('sheet').classList.remove('hidden');
}
function closeSheet(){ $('sheet').classList.add('hidden'); }

function openItemSheet(it){
  const albumChips = state.albums.map(a =>
    '<button class="chip ' + ((it.albums || []).includes(a.id) ? 'on' : '') + '" data-album="' + a.id + '">' +
    a.emoji + ' ' + esc(a.name) + '</button>').join('');
  openSheet(`
    <h3>${it.kind === 'photo' ? 'صورة' : 'فيديو'}</h3>
    <p class="tiny">${esc(fullDate(it.takenAt))} · ${it.dateSource === 'exif' ? 'التاريخ من الصورة نفسها' : 'التاريخ من الموبايل'}</p>
    <p class="tiny">الحجم: ${bytesLabel(it.size || 0)}${it.kind === 'photo' && it.origSize ? ' (الأصلي ' + bytesLabel(it.origSize) + ')' : ''}</p>
    <h3 style="margin-top:14px">التاريخ</h3>
    <input id="sheetDate" type="date" class="pass-input" value="${new Date(it.takenAt - new Date(it.takenAt).getTimezoneOffset()*60000).toISOString().slice(0,10)}" style="text-align:center">
    <h3 style="margin-top:14px">الألبومات</h3>
    <div id="sheetChips">${albumChips}</div>
    <div class="row" style="justify-content:space-between">
      <button class="btn soft" id="sheetReels">افتح في الريلز</button>
      <button class="btn danger" id="sheetDel">امسح</button>
    </div>
    <button class="btn ghost wide" style="margin-top:10px" id="sheetClose">قفل</button>
  `);
  $('sheetChips').querySelectorAll('[data-album]').forEach(btn => {
    btn.onclick = async () => {
      const id = btn.dataset.album;
      it.albums = it.albums || [];
      if (it.albums.includes(id)) it.albums = it.albums.filter(x => x !== id);
      else it.albums.push(id);
      await dbPut('items', it);
      btn.classList.toggle('on');
      renderAlbums(); renderTimeline();
    };
  });
  const dateEl = $('sheetDate');
  if (dateEl) dateEl.onchange = async () => {
    const v = dateEl.value;
    if (!v) return;
    const old = new Date(it.takenAt);
    const parts = v.split('-').map(Number);
    const nd = new Date(parts[0], parts[1] - 1, parts[2], old.getHours(), old.getMinutes(), old.getSeconds());
    it.takenAt = nd.getTime();
    it.dateSource = 'manual';
    await dbPut('items', it);
    await loadData(); renderAll();
    toast('التاريخ اتعدل.');
  };
  $('sheetReels').onclick = () => { closeSheet(); openReels(itemsOfKind(it.kind), it.id); };
  $('sheetDel').onclick = () => {
    modalOpen({
      title: 'تمسح الحاجة دي؟',
      bodyHtml: '<p class="tiny">هتتشال من التطبيق خالص. النسخة الاحتياطية القديمة فيها نسخة منها لو عملت واحدة قبل كده.</p>',
      actions: [
        { label: 'امسح', style: 'danger', onClick: async () => { await dbDel('items', it.id); await loadData(); renderAll(); closeSheet(); toast('اتمسحت.'); } },
        { label: 'لا', style: 'ghost' }
      ]
    });
  };
  $('sheetClose').onclick = closeSheet;
}

/* ---------- reels ---------- */
function openReels(list, startId){
  if (!list || !list.length) return;
  const feed = $('reelsFeed');
  feed.innerHTML = '';
  list.forEach(it => {
    const sec = document.createElement('section');
    sec.className = 'reel';
    if (it.kind === 'photo') {
      const img = document.createElement('img');
      img.src = URL.createObjectURL(it.blob);
      img.alt = '';
      sec.appendChild(img);
    } else {
      const v = document.createElement('video');
      v.src = URL.createObjectURL(it.blob);
      v.controls = true;
      v.playsInline = true;
      v.setAttribute('playsinline', '');
      v.preload = 'metadata';
      if (it.poster) v.poster = URL.createObjectURL(it.poster);
      sec.appendChild(v);
    }
    const cap = document.createElement('div');
    cap.className = 'reel-caption';
    const b = document.createElement('b');
    b.textContent = fullDate(it.takenAt);
    const s = document.createElement('span');
    const names = (it.albums || []).map(id => (state.albums.find(a => a.id === id) || {}).name).filter(Boolean);
    s.textContent = names.length ? names.join(' · ') : (it.kind === 'photo' ? 'صورة' : 'فيديو');
    cap.append(b, s);
    const editBtn = document.createElement('button');
    editBtn.textContent = '✎ الألبوم والتاريخ';
    editBtn.style.cssText = 'margin-top:8px;border:1px solid rgba(255,255,255,.28);background:rgba(0,0,0,.35);' +
      'color:#fff;font-family:inherit;font-size:13px;padding:8px 12px;border-radius:12px';
    editBtn.onclick = () => { document.querySelectorAll('#reelsFeed video').forEach(v => v.pause()); openItemSheet(it); };
    cap.appendChild(editBtn);
    sec.appendChild(cap);
    feed.appendChild(sec);
  });
  $('reelsView').classList.remove('hidden');
  const idx = Math.max(0, list.findIndex(x => x.id === startId));
  requestAnimationFrame(() => {
    const el = feed.children[idx];
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' });
    updateCounter(idx, list.length);
  });
  feed.onscroll = () => {
    const h = (feed.children[0] && feed.children[0].offsetHeight) || feed.clientHeight;
    const i = Math.min(list.length - 1, Math.max(0, Math.round(feed.scrollTop / h)));
    updateCounter(i, list.length);
    document.querySelectorAll('#reelsFeed video').forEach((v, vi) => { if (vi !== i) v.pause(); });
  };
}
function updateCounter(i, n){ $('reelsCounter').textContent = (i + 1) + ' / ' + n; }
function closeReels(){
  document.querySelectorAll('#reelsFeed video').forEach(v => v.pause());
  $('reelsView').classList.add('hidden');
}

/* ---------- albums ---------- */
function addAlbum(){
  modalOpen({
    title: 'ألبوم جديد',
    bodyHtml: '<input id="albumName" class="pass-input" placeholder="اسم الألبوم" style="text-align:right">',
    actions: [
      { label: 'أضف', style: 'primary', onClick: async () => {
        const name = ($('albumName') && $('albumName').value || '').trim();
        if (!name) return;
        await dbPut('albums', { id: uid(), name, emoji: '📁' });
        await loadData(); renderAlbums(); toast('اتضاف.');
      } },
      { label: 'إلغاء', style: 'ghost' }
    ]
  });
}
function confirmDeleteAlbum(a){
  modalOpen({
    title: 'تمسح ألبوم «' + a.name + '»؟',
    bodyHtml: '<p class="tiny">الصور نفسها مش هتتمسح، بس هتخرج من الألبوم ده.</p>',
    actions: [
      { label: 'امسح الألبوم', style: 'danger', onClick: async () => {
        for (const it of state.items) {
          if ((it.albums || []).includes(a.id)) {
            it.albums = it.albums.filter(x => x !== a.id);
            await dbPut('items', it);
          }
        }
        await dbDel('albums', a.id);
        await loadData(); renderAll();
      } },
      { label: 'لا', style: 'ghost' }
    ]
  });
}


/* save a built file from a real tap (iOS needs the gesture for the share sheet) */
function saveModal(blob, filename, title, onDone){
  modalOpen({
    title: 'الملف جاهز',
    bodyHtml: '<p class="tiny">' + bytesLabel(blob.size) + ' — دوس «احفظ الملف» وهتفتحلك نافذة المشاركة تختار منها درايف أو الملفات.</p>',
    actions: [
      { label: 'احفظ الملف', style: 'primary', keepOpen: true, onClick: async () => {
          const how = await offerFile(blob, filename, title);
          if (how === 'cancelled') { toast('اتلغت.'); return; }
          closeModal();
          if (onDone) onDone(how);
      } },
      { label: 'بعدين', style: 'ghost' }
    ]
  });
}

/* ---------- backup ---------- */
const BACKUP_DAYS = 30;

async function renderBackupLine(){
  const last = await metaGet('lastBackupAt', 0);
  const n = state.items.length;
  const bytes = state.items.reduce((a, i) => a + (i.size || 0), 0);
  const line = last
    ? 'آخر نسخة: ' + fullDate(last) + ' · عندك ' + itemLabel(n) + ' بحجم ' + bytesLabel(bytes)
    : 'لسه محصلش نسخة. عندك ' + itemLabel(n) + ' بحجم ' + bytesLabel(bytes);
  if ($('lastBackupLine')) $('lastBackupLine').textContent = line;
  if ($('backupInfo')) $('backupInfo').textContent = 'النسخة بتطلع ملف ZIP واحد فيه الصور والفيديوهات وملف بيانات بالتواريخ والألبومات.';
}

function maybeAutoBackup(){
  (async () => {
    const last = await metaGet('lastBackupAt', 0);
    const age = Date.now() - last;
    if (last && age < BACKUP_DAYS * 24 * 3600 * 1000) return;
    if (!state.items.length) return;
    const bytes = state.items.reduce((a, i) => a + (i.size || 0), 0);
    modalOpen({
      title: 'وقت النسخة الاحتياطية',
      bodyHtml: '<p class="tiny">فوت ' + (last ? Math.floor(age / 86400000) + ' يوم' : 'وقت') + ' على آخر نسخة. ' +
        'هجهزلك ملف واحد فيه كل حاجتكم (' + bytesLabel(bytes) + ') وتختار تحفظه في درايف أو الملفات.</p>' +
        '<p class="tiny">مفيش حاجة بتترفع لوحدها على النت. الملف بيتعمل على الموبايل وانت اللي بتختار فين يروح.</p>',
      actions: [
        { label: 'اعمل النسخة دلوقتي', style: 'primary', onClick: () => runBackup() },
        { label: 'بعدين', style: 'ghost' }
      ]
    });
  })();
}

async function runBackup(){
  if (!state.items.length) return modalInfo('مفيش حاجة تتعملها نسخة لسه.');
  showProgress('بجهز النسخة...');
  try {
    const entries = [];
    const index = [];
    const all = state.items.slice().sort((a, b) => a.takenAt - b.takenAt);
    for (let i = 0; i < all.length; i++) {
      const it = all[i];
      updateProgress(i, all.length, 'بقرا ' + (i + 1) + ' من ' + all.length);
      const bytes = new Uint8Array(await it.blob.arrayBuffer());
      const d = new Date(it.takenAt);
      const stamp = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      const ext = it.kind === 'video' ? ((it.mime || '').includes('mp4') ? 'mp4' : 'mov') : 'jpg';
      const name = (it.kind === 'video' ? 'videos/' : 'photos/') + stamp + '_' + it.id.slice(-6) + '.' + ext;
      entries.push({ name, data: bytes });
      index.push({
        id: it.id, kind: it.kind, takenAt: new Date(it.takenAt).toISOString(),
        file: name, albums: (it.albums || []).map(id => (state.albums.find(a => a.id === id) || {}).name || id),
        width: it.w || null, height: it.h || null, bytes: bytes.length
      });
      if (i % 3 === 0) await new Promise(r => setTimeout(r, 0));
    }
    const meta = {
      app: 'ألبومنا', version: 1, createdAt: new Date().toISOString(),
      photos: index.filter(x => x.kind === 'photo').length,
      videos: index.filter(x => x.kind === 'video').length,
      albums: state.albums.map(a => a.name),
      items: index
    };
    entries.push({ name: 'data.json', data: new TextEncoder().encode(JSON.stringify(meta, null, 2)) });
    updateProgress(all.length, all.length, 'بضغط الملف...');
    const zip = await buildZip(entries);
    const d = new Date();
    const fname = 'albumna-' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '.zip';
    hideProgress();
    saveModal(zip, fname, 'نسخة ألبومنا', async (how) => {
      await metaSet('lastBackupAt', Date.now());
      renderBackupLine();
      toast(how === 'shared' ? 'تم. الملف اتحفظ.' : 'تم. الملف نزل في التنزيلات.');
    });
  } catch (e) {
    hideProgress();
    modalInfo('النسخة ماحصلتش: ' + (e && e.message ? e.message : 'خطأ غير متوقع') + '. جرّب تاني، ولو الفيديو كتير ممكن المساحة تكون قليلة.');
  }
}

/* ---------- PDF ---------- */
async function exportPdf(){
  const photos = itemsOfKind('photo').sort((a, b) => a.takenAt - b.takenAt);
  if (!photos.length) return modalInfo('مفيش صور تعملها PDF.');
  showProgress('بجهز الـ PDF...');
  try {
    const items = photos.map(p => ({
      blob: p.blob, w: p.w, h: p.h,
      dateText: new Date(p.takenAt).toISOString().slice(0, 10)
    }));
    const blob = await buildPdf(items, (done, total) => updateProgress(done, total, done + ' من ' + total));
    hideProgress();
    const d = new Date();
    const fname = 'albumna-' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '.pdf';
    saveModal(blob, fname, 'PDF ألبومنا', () => {
      if ($('pdfInfo')) $('pdfInfo').textContent = 'آخر PDF: ' + photos.length + ' صورة · ' + bytesLabel(blob.size);
      toast('تم الـ PDF (' + bytesLabel(blob.size) + ').');
    });
  } catch (e) {
    hideProgress();
    modalInfo('الـ PDF ماطلعش: ' + (e && e.message ? e.message : 'خطأ') + '.');
  }
}

/* ---------- settings actions ---------- */
function changePassword(){
  modalOpen({
    title: 'تغيير الباسورد',
    bodyHtml: '<input id="curPass" class="pass-input" type="password" placeholder="الباسورد الحالي" style="margin-bottom:8px">' +
              '<input id="nwPass" class="pass-input" type="password" placeholder="الباسورد الجديد">',
    actions: [
      { label: 'غيّر', style: 'primary', onClick: async () => {
        const cur = $('curPass').value, nw = $('nwPass').value.trim();
        const hash = await metaGet('passHash', null);
        if (await sha(cur) !== hash) return modalInfo('الباسورد الحالي غلط.');
        if (nw.length < 4) return modalInfo('الباسورد الجديد لازم ٤ حروف على الأقل.');
        await metaSet('passHash', await sha(nw));
        toast('اتغير.');
      } },
      { label: 'إلغاء', style: 'ghost' }
    ]
  });
}
function changeRecovery(){
  modalOpen({
    title: 'تغيير كلمة الاستعادة',
    bodyHtml: '<input id="curPass2" class="pass-input" type="password" placeholder="الباسورد الحالي" style="margin-bottom:8px">' +
              '<input id="nwWord" class="pass-input" type="text" placeholder="كلمة الاستعادة الجديدة">',
    actions: [
      { label: 'غيّر', style: 'primary', onClick: async () => {
        const cur = $('curPass2').value, w = $('nwWord').value.trim();
        const hash = await metaGet('passHash', null);
        if (await sha(cur) !== hash) return modalInfo('الباسورد الحالي غلط.');
        if (w.length < 3) return modalInfo('كلمة الاستعادة قصيرة.');
        await metaSet('wordHash', await sha('w:' + w));
        toast('اتغيرت.');
      } },
      { label: 'إلغاء', style: 'ghost' }
    ]
  });
}
function deleteAll(){
  modalOpen({
    title: 'تمسح كل حاجة؟',
    bodyHtml: '<p class="tiny">كل الصور والفيديوهات والألبومات هتتشال من التطبيق. مفيش رجوع إلا من نسخة احتياطية عندك.</p>',
    actions: [
      { label: 'امسح كل حاجة', style: 'danger', onClick: async () => {
        await dbClear('items'); await dbClear('albums'); await metaSet('lastBackupAt', 0);
        await loadData(); renderAll(); toast('اتمسح كله.');
      } },
      { label: 'لا', style: 'ghost' }
    ]
  });
}

/* ---------- wiring ---------- */
function wire(){
  $('unlockBtn').onclick = doUnlock;
  $('passInput').addEventListener('keydown', e => { if (e.key === 'Enter') doUnlock(); });
  $('setupBtn').onclick = doSetup;
  $('forgotBtn').onclick = () => {
    $('loginBox').classList.add('hidden');
    $('resetBox').classList.remove('hidden');
  };
  $('resetBack').onclick = () => { $('resetBox').classList.add('hidden'); $('loginBox').classList.remove('hidden'); };
  $('resetBtn').onclick = doReset;
  $('lockNowBtn').onclick = lockApp;

  document.querySelectorAll('.tab').forEach(b => b.onclick = () => {
    state.tab = b.dataset.tab;
    renderTabs();
    if (state.tab === 'backup') renderBackupLine();
    if (state.tab === 'settings') renderStorage();
  });
  document.querySelectorAll('.seg-btn').forEach(b => b.onclick = () => {
    state.kind = b.dataset.kind;
    document.querySelectorAll('.seg-btn').forEach(x => x.classList.toggle('active', x === b));
    renderTimeline(); renderTabs();
  });

  $('importPhotoBtn').onclick = () => $('photoInput').click();
  $('importVideoBtn').onclick = () => $('videoInput').click();
  $('photoInput').onchange = (e) => { const f = e.target.files; if (f && f.length) importPhotos(f); e.target.value = ''; };
  $('videoInput').onchange = (e) => { const f = e.target.files; if (f && f.length) importVideos(f); e.target.value = ''; };
  $('reelsBtn').onclick = () => openReels(itemsOfKind(state.kind), null);
  $('reelsClose').onclick = closeReels;

  $('newAlbumBtn').onclick = addAlbum;
  $('albumBackBtn').onclick = () => { $('albumDetailView').classList.add('hidden'); $('albumsView').classList.remove('hidden'); $('screenTitle').textContent = 'ألبومات'; };
  $('backupNowBtn').onclick = runBackup;
  $('pdfBtn').onclick = exportPdf;
  $('changePassBtn').onclick = changePassword;
  $('changeWordBtn').onclick = changeRecovery;
  $('deleteAllBtn').onclick = deleteAll;

  $('sheet').onclick = (e) => { if (e.target.id === 'sheet') closeSheet(); };
  $('modal').onclick = (e) => { if (e.target.id === 'modal') closeModal(); };
}

/* ---------- boot ---------- */
wire();
initLock();
renderTabs();

/* ---------- service worker (offline) ---------- */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}
