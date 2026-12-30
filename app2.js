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
let modalLocked = false;
function modalOpen({ title, bodyHtml, actions, locked }){
  modalLocked = !!locked;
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
function closeModal(){ modalLocked = false; $('modal').classList.add('hidden'); }
function modalInfo(text, title, onDone){
  modalOpen({
    title: title || 'خلي بالك',
    bodyHtml: '<p class="tiny">' + esc(text) + '</p>',
    actions: [{ label: 'تمام', style: 'primary', onClick: onDone || null }]
  });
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
  const d = new Date(it.takenAt);
  const iso = new Date(it.takenAt - d.getTimezoneOffset()*60000).toISOString().slice(0,10);
  openSheet(`
    <h3>${it.kind === 'photo' ? 'الصورة' : 'الفيديو'}</h3>
    <p class="note">${esc(fullDate(it.takenAt))} · ${it.dateSource === 'exif' ? 'التاريخ من الملف نفسه' : it.dateSource === 'manual' ? 'تاريخ عدّلته انت' : 'التاريخ من الموبايل'}</p>
    <p class="note">الحجم: ${bytesLabel(it.size || 0)}${it.kind === 'photo' && it.origSize ? ' (الأصلي ' + bytesLabel(it.origSize) + ')' : ''}</p>
    <h3 style="margin-top:16px">التاريخ</h3>
    <input id="sheetDate" type="date" class="field center" value="${iso}">
    <div class="row" style="justify-content:space-between;margin-top:14px">
      <button class="btn outline" id="sheetReels">افتح في الريلز</button>
      <button class="btn danger" id="sheetDel">امسح</button>
    </div>
    <button class="btn quiet wide" style="margin-top:8px" id="sheetClose">قفل</button>
  `);
  const dateEl = $('sheetDate');
  if (dateEl) dateEl.onchange = async () => {
    const v = dateEl.value;
    if (!v) return;
    const old = new Date(it.takenAt);
    const parts = v.split('-').map(Number);
    it.takenAt = new Date(parts[0], parts[1] - 1, parts[2], old.getHours(), old.getMinutes(), old.getSeconds()).getTime();
    it.dateSource = 'manual';
    await dbPut('items', it);
    await loadData(); renderAll();
    toast('التاريخ اتعدل.');
  };
  $('sheetReels').onclick = () => { closeSheet(); openReels(itemsOfKind(it.kind), it.id); };
  $('sheetDel').onclick = () => {
    modalOpen({
      title: 'تمسح الحاجة دي؟',
      bodyHtml: '<p class="note">هتتشال من الألبوم خالص. النسخة الاحتياطية القديمة فيها نسخة منها لو عملت واحدة قبل كده.</p>',
      actions: [
        { label: 'امسح', style: 'danger', onClick: async () => { await dbDel('items', it.id); await loadData(); renderAll(); closeSheet(); toast('اتمسحت.'); } },
        { label: 'لا', style: 'ghost' }
      ]
    });
  };
  $('sheetClose').onclick = closeSheet;
}

/* ---------- reels ---------- */
/* info rows shown inside the viewer: date, place if the file carries it, kind and size */
function reelInfoRows(it){
  const rows = [];
  rows.push('<div class="ri-row"><svg class="ri-ic"><use href="#i-cal"/></svg><span>' +
    fullDate(it.takenAt) + '</span></div>');
  if (it.lat != null && it.lon != null) {
    rows.push('<div class="ri-row"><svg class="ri-ic"><use href="#i-pin"/></svg><span>' +
      Math.abs(it.lat).toFixed(3) + '° ' + (it.lat >= 0 ? 'ش' : 'ج') + ' · ' +
      Math.abs(it.lon).toFixed(3) + '° ' + (it.lon >= 0 ? 'ق' : 'غ') + '</span></div>');
  }
  rows.push('<div class="ri-row"><svg class="ri-ic"><use href="' +
    (it.kind === 'photo' ? '#i-photos' : '#i-play') + '"/></svg><span>' +
    (it.kind === 'photo' ? 'صورة' : 'فيديو') + ' · ' + bytesLabel(it.size || 0) + '</span></div>');
  return rows.join('');
}

/* the info bar is hidden until he asks for it: tap the photo, or pull up from the bottom.
   swiping down puts it away. every other vertical swipe still changes the item. */
function wireReelInfo(sec, info){
  let y0 = 0, x0 = 0, t0 = 0, consumed = false, pull = false, moved = false;
  const shown = () => info.classList.contains('show');
  const set = on => info.classList.toggle('show', on);
  sec.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    y0 = t.clientY; x0 = t.clientX; t0 = Date.now();
    consumed = false; moved = false;
    pull = !shown() && t.clientY > window.innerHeight * 0.68;
  }, { passive: true });
  sec.addEventListener('touchmove', e => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    const dy = y0 - t.clientY, dx = Math.abs(x0 - t.clientX);
    if (Math.abs(dy) > 10 || dx > 10) moved = true;
    if (Math.abs(dy) < Math.abs(dx)) return;
    if (!shown() && pull && dy > 14) { e.preventDefault(); consumed = true; }
    else if (shown() && dy < -14) { e.preventDefault(); consumed = true; }
  }, { passive: false });
  sec.addEventListener('touchend', e => {
    if (consumed) { set(!shown()); return; }
    if (moved || Date.now() - t0 > 400) return;
    if (e.target.closest && e.target.closest('.reel-info')) return;
    if (e.target.tagName === 'VIDEO') return;
    set(!shown());
  }, { passive: true });
}

/* a one-time hint so the first look is not a guessing game */
function maybeShowInfoHint(){
  let seen = true;
  try { seen = !!localStorage.getItem('albumna.hint.info'); } catch (e) { seen = true; }
  if (seen) return;
  try { localStorage.setItem('albumna.hint.info', '1'); } catch (e) {}
  const h = document.createElement('div');
  h.className = 'reel-hint';
  h.textContent = 'دوس على الصورة تشوف التاريخ';
  $('reelsView').appendChild(h);
  requestAnimationFrame(() => h.classList.add('in'));
  setTimeout(() => { h.classList.remove('in'); setTimeout(() => h.remove(), 400); }, 3200);
}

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
    const info = document.createElement('div');
    info.className = 'reel-info';
    info.innerHTML = '<div class="ri-sheet"><div class="ri-rows">' + reelInfoRows(it) + '</div>' +
      '<button class="ri-edit" type="button">تعديل التاريخ</button></div>';
    info.querySelector('.ri-edit').onclick = (e) => {
      e.stopPropagation();
      document.querySelectorAll('#reelsFeed video').forEach(v => v.pause());
      openItemSheet(it);
    };
    sec.appendChild(info);
    wireReelInfo(sec, info);
    feed.appendChild(sec);
  });
  $('reelsView').classList.remove('hidden');
  maybeShowInfoHint();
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
  document.querySelectorAll('#reelsView .reel-hint').forEach(h => h.remove());
  $('reelsView').classList.add('hidden');
}

/* save a built file from a real tap (iOS needs the gesture for the share sheet).
   critical = the backup: it can only be left by saying, in so many words, that nothing was saved. */
function saveModal(blob, filename, title, onDone, critical){
  const body = '<p class="note" id="saveBody">' + bytesLabel(blob.size) +
    ' — دوس «احفظ الملف» وهتفتحلك نافذة المشاركة تختار منها درايف أو الملفات.</p>';
  const actions = [
    { label: 'احفظ الملف', style: 'primary', keepOpen: true, onClick: async () => {
        let how = 'cancelled';
        try { how = await offerFile(blob, filename, title); }
        catch (e) { how = 'cancelled'; }
        if (how === 'cancelled') {
          const b = $('saveBody');
          if (b) b.textContent = 'الملف ما اتحفظش. النسخة دي لسه مش على درايف. دوس «احفظ الملف» تاني لو عايزها.';
          toast('الملف ما اتحفظش.');
          return;
        }
        closeModal();
        if (onDone) onDone(how);
    } }
  ];
  if (critical) {
    actions.push({ label: 'مش دلوقتي', style: 'ghost', onClick: () => {
      modalInfo('تمام، بس اعرف إن مفيش نسخة اتحفظت دلوقتي. آخر نسخة عندك هي اللي هتفضل، والشاشة الرئيسية بتقولك آخر نسخة كانت امتى.',
        'مفيش حاجة اتحفظت');
    } });
  } else {
    actions.push({ label: 'بعدين', style: 'ghost' });
  }
  modalOpen({ title: 'الملف جاهز', bodyHtml: body, actions, locked: !!critical });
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
  if ($('backupInfo')) $('backupInfo').textContent = 'النسخة بتطلع ملف ZIP واحد فيه الصور والفيديوهات، ومعاه ملف بيانات فيه تاريخ كل صورة وفيديو.';
}

/* the backup is offered after every import batch, not on a monthly clock */
function backupAfterImport(added){
  if (!added) return;
  setTimeout(() => {
    if (state.locked) return;
    const bytes = state.items.reduce((a, i) => a + (i.size || 0), 0);
    modalOpen({
      title: 'خد نسخة من اللي ضفته',
      bodyHtml: '<p class="tiny">ضفت ' + added + '. عايز أجهزلك نسخة واحدة فيها كل حاجتكم (' +
        bytesLabel(bytes) + ') تحفظها في درايف أو الملفات؟</p>' +
        '<p class="tiny">دي الحاجة الوحيدة اللي بتطلع من الموبايل، وانت اللي بتختار تحفظها فين.</p>',
      actions: [
        { label: 'اعمل النسخة', style: 'primary', onClick: () => runBackup() },
        { label: 'مش دلوقتي', style: 'ghost', onClick: () => {
            toast('مفيش نسخة اتحفظت.');
          } }
      ]
    });
  }, 800);
}

/* on open: only nags when there has never been a backup at all */
function maybeAutoBackup(){
  (async () => {
    const last = await metaGet('lastBackupAt', 0);
    if (last) return;
    if (!state.items.length) return;
    const bytes = state.items.reduce((a, i) => a + (i.size || 0), 0);
    modalOpen({
      title: 'لسه مفيش نسخة احتياطية',
      bodyHtml: '<p class="tiny">عندك ' + itemLabel(state.items.length) + ' بحجم ' + bytesLabel(bytes) +
        ' ومحصلش نسخة ولا مرة. هجهزلك ملف واحد فيه كل حاجتكم وتختار تحفظه في درايف أو الملفات.</p>' +
        '<p class="tiny">مفيش حاجة بتترفع لوحدها على النت. الملف بيتعمل على الموبايل وانت اللي بتختار فين يروح.</p>',
      actions: [
        { label: 'اعمل النسخة دلوقتي', style: 'primary', onClick: () => runBackup() },
        { label: 'مش دلوقتي', style: 'ghost' }
      ]
    });
  })();
}

/* the last-backup line on the main screen: a stale one is visible at a glance */
async function renderBackupChip(){
  const chip = $('backupChip');
  if (!chip) return;
  const n = state.items.length;
  chip.classList.toggle('hidden', n === 0);
  if (!n) return;
  const last = await metaGet('lastBackupAt', 0);
  const newest = state.items.reduce((a, i) => Math.max(a, i.createdAt || 0), 0);
  if (!last) {
    chip.textContent = 'مفيش نسخة احتياطية لسه · دوس هنا';
    chip.classList.add('warn');
    return;
  }
  const stale = newest > last;
  chip.classList.toggle('warn', stale);
  chip.textContent = 'آخر نسخة: ' + fullDate(last) + (stale ? ' · في حاجات جديدة مش في النسخة' : '');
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
        file: name,
        width: it.w || null, height: it.h || null, bytes: bytes.length
      });
      if (i % 3 === 0) await new Promise(r => setTimeout(r, 0));
    }
    const meta = {
      app: 'الألبوم', version: 1, createdAt: new Date().toISOString(),
      photos: index.filter(x => x.kind === 'photo').length,
      videos: index.filter(x => x.kind === 'video').length,
      items: index
    };
    entries.push({ name: 'data.json', data: new TextEncoder().encode(JSON.stringify(meta, null, 2)) });
    updateProgress(all.length, all.length, 'بضغط الملف...');
    const zip = await buildZip(entries);
    const d = new Date();
    const fname = 'album-' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '.zip';
    hideProgress();
    saveModal(zip, fname, 'نسخة الألبوم', async (how) => {
      await metaSet('lastBackupAt', Date.now());
      renderBackupLine();
      renderBackupChip();
      toast(how === 'shared' ? 'تم. الملف اتحفظ.' : 'تم. الملف نزل في التنزيلات.');
    }, true);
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
    const fname = 'album-' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '.pdf';
    saveModal(blob, fname, 'PDF الألبوم', () => {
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
    bodyHtml: '<p class="note">كل الصور والفيديوهات هتتشال من التطبيق. مفيش رجوع إلا من نسخة احتياطية عندك.</p>',
    actions: [
      { label: 'امسح كل حاجة', style: 'danger', onClick: async () => {
        await dbClear('items'); await metaSet('lastBackupAt', 0);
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

  $('themeBtn').onclick = async () => {
    await metaSet('theme', state.theme === 'dark' ? 'light' : 'dark');
    applyTheme(await metaGet('theme', 'light'));
  };
  $('backupNowBtn').onclick = runBackup;
  $('pdfBtn').onclick = exportPdf;
  $('changePassBtn').onclick = changePassword;
  $('changeWordBtn').onclick = changeRecovery;
  $('deleteAllBtn').onclick = deleteAll;

  $('backupChip').onclick = () => { state.tab = 'backup'; renderTabs(); renderBackupLine(); };
  $('sheet').onclick = (e) => { if (e.target.id === 'sheet') closeSheet(); };
  $('modal').onclick = (e) => { if (e.target.id === 'modal' && !modalLocked) closeModal(); };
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
