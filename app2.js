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

/* deleting a single item: long-press it in the grid */
function openDeleteModal(it){
  modalOpen({
    title: it.kind === 'photo' ? 'تمسح الصورة دي؟' : 'تمسح الفيديو ده؟',
    bodyHtml: '<p class="note">هتتشال من الألبوم خالص. لو عندك نسخة احتياطية قديمة، فيها نسخة منها.</p>',
    actions: [
      { label: 'امسح', style: 'danger', onClick: async () => {
          await dbDel('items', it.id);
          await loadData(); renderAll(); toast('اتمسحت.');
      } },
      { label: 'لا', style: 'ghost' }
    ]
  });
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
    bindReelTap(sec);
    feed.appendChild(sec);
  });
  $('reelsView').classList.remove('hidden');
  showControls(true);
  const idx = Math.max(0, list.findIndex(x => x.id === startId));
  requestAnimationFrame(() => {
    feed.scrollLeft = idx * feed.clientWidth;
    updateCounter(idx, list.length);
  });
  feed.onscroll = () => {
    const w = feed.clientWidth || 1;
    const i = Math.min(list.length - 1, Math.max(0, Math.round(feed.scrollLeft / w)));
    updateCounter(i, list.length);
    document.querySelectorAll('#reelsFeed video').forEach((v, vi) => { if (vi !== i) v.pause(); });
  };
  bindReelDrag(feed);
}
function updateCounter(i, n){ $('reelsCounter').textContent = (i + 1) + ' / ' + n; }

/* the photo is the screen. one tap brings the close button and counter back for a moment,
   a double tap switches between filling the screen and showing the whole photo */
let reelsHideTimer = null, reelsLastTap = 0, reelsTapTimer = null;
function showControls(on){
  const rv = $('reelsView');
  rv.classList.toggle('controls-on', !!on);
  clearTimeout(reelsHideTimer);
  if (on) reelsHideTimer = setTimeout(() => rv.classList.remove('controls-on'), 2800);
}
function bindReelTap(sec){
  let downX = 0, downY = 0;
  sec.addEventListener('pointerdown', (e) => { downX = e.clientX; downY = e.clientY; });
  sec.addEventListener('click', (e) => {
    if (Math.abs(e.clientX - downX) > 12 || Math.abs(e.clientY - downY) > 12) return;
    const now = Date.now();
    if (now - reelsLastTap < 320) {
      clearTimeout(reelsTapTimer);
      reelsLastTap = 0;
      sec.classList.toggle('fit');
      showControls(false);
      return;
    }
    reelsLastTap = now;
    clearTimeout(reelsTapTimer);
    reelsTapTimer = setTimeout(() => {
      reelsLastTap = 0;
      showControls(!$('reelsView').classList.contains('controls-on'));
    }, 320);
  });
}
/* dragging down (or right, when already on the first photo) lets go of the photo and closes,
   the way the iPhone does it. On any other photo, left and right keep paging. */
function bindReelDrag(feed){
  if (feed.dataset.dragBound) return;
  feed.dataset.dragBound = '1';
  let el = null, sx = 0, sy = 0, dx = 0, dy = 0, axis = null, moved = false;
  const view = $('reelsView');
  const reset = () => { view.style.background = ''; };
  feed.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    el = e.target.closest('.reel');
    if (!el) return;
    sx = e.clientX; sy = e.clientY; dx = 0; dy = 0; axis = null; moved = false;
    el.style.transition = 'none';
    view.style.transition = 'none';
  });
  feed.addEventListener('pointermove', (e) => {
    if (!el) return;
    dx = e.clientX - sx; dy = e.clientY - sy;
    if (!axis) {
      if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) axis = 'y';
      else if (Math.abs(dx) > 8) axis = 'x';
      else return;
    }
    if (axis === 'y') {
      moved = true;
      const d = Math.max(0, dy);
      el.style.transform = 'translateY(' + d + 'px) scale(' + (1 - Math.min(d, 700) / 1800) + ')';
      view.style.background = 'rgba(11,8,7,' + Math.max(.12, 1 - d / 520) + ')';
    } else if (axis === 'x' && feed.scrollLeft <= 2 && dx > 0) {
      moved = true;
      el.style.transform = 'translateX(' + dx + 'px) scale(' + (1 - Math.min(dx, 500) / 2200) + ')';
      view.style.background = 'rgba(11,8,7,' + Math.max(.12, 1 - dx / 520) + ')';
    }
  });
  const end = () => {
    if (!el) return;
    const node = el; el = null;
    node.style.transition = 'transform .26s cubic-bezier(.22,.61,.36,1)';
    view.style.transition = 'background .26s ease';
    const far = (axis === 'y' && dy > 110) || (axis === 'x' && dx > 110);
    if (far && moved) {
      node.style.transform = axis === 'y'
        ? 'translateY(70vh) scale(.82)'
        : 'translateX(90vw) scale(.82)';
      view.style.background = 'rgba(11,8,7,.1)';
      setTimeout(closeReels, 170);
    } else {
      node.style.transform = '';
      reset();
    }
    setTimeout(() => { node.style.transition = ''; view.style.transition = ''; }, 300);
    axis = null;
  };
  feed.addEventListener('pointerup', end);
  feed.addEventListener('pointercancel', end);
}

function closeReels(){
  document.querySelectorAll('#reelsFeed video').forEach(v => v.pause());
  showControls(false);
  clearTimeout(reelsHideTimer);
  document.querySelectorAll('#reelsFeed .reel').forEach(r => { r.style.transform = ''; r.classList.remove('fit'); });
  $('reelsView').style.background = '';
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
  if ($('backupInfo')) $('backupInfo').textContent = 'النسخة بتطلع ملف ZIP واحد فيه الصور والفيديوهات، ومعاه ملف بيانات فيه تفاصيل كل صورة وفيديو.';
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

/* ---------- his own background photo ---------- */
async function applyBackground(){
  let blob = null;
  try { blob = await metaGet('bgPhoto', null); } catch (e) { blob = null; }
  const el = $('bgLayer');
  if (el) { el.classList.add('hidden'); el.style.backgroundImage = ''; }
  if (!blob) {
    document.body.style.backgroundImage = '';
    document.body.classList.remove('has-bg');
    return;
  }
  const dark = document.body.classList.contains('theme-dark');
  const scrim = dark
    ? 'linear-gradient(rgba(14,8,12,.58), rgba(24,12,22,.66))'
    : 'linear-gradient(rgba(255,247,243,.34), rgba(255,238,245,.44))';
  document.body.style.backgroundImage = scrim + ', url(' + URL.createObjectURL(blob) + ')';
  document.body.classList.add('has-bg');
}

/* a soft blurred copy so his photo reads as a background, not as noise behind text */
async function blurredBackground(file){
  const img = await loadImage(file);
  const W = 1080, H = Math.max(1, Math.round(W * img.height / img.width));
  const small = document.createElement('canvas');
  const sw = 110, sh = Math.max(1, Math.round(sw * img.height / img.width));
  small.width = sw; small.height = sh;
  small.getContext('2d').drawImage(img, 0, 0, sw, sh);
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const c = out.getContext('2d');
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  c.drawImage(small, 0, 0, W, H);
  return await new Promise(res => out.toBlob(res, 'image/jpeg', 0.82));
}

async function setBackgroundFromFile(file){
  if (!file || !file.type || !file.type.startsWith('image/')) return;
  showProgress('بحط الخلفية...');
  try {
    const blob = await blurredBackground(file);
    await metaSet('bgPhoto', blob);
    await applyBackground();
    hideProgress();
    toast('الخلفية اتغيرت.');
  } catch (e) {
    hideProgress();
    modalInfo('الخلفية ماقدرتش تتحمل. جرّب صورة تانية.');
  }
}

async function resetBackground(){
  await metaSet('bgPhoto', null);
  await applyBackground();
  toast('رجعت للخلفية الأصلية.');
}

/* ---------- PDF ---------- */
async function exportPdf(){
  const photos = itemsOfKind('photo').sort((a, b) => a.takenAt - b.takenAt);
  if (!photos.length) return modalInfo('مفيش صور تعملها PDF.');
  showProgress('بجهز الـ PDF...');
  try {
    const items = photos.map(p => ({
      blob: p.blob, w: p.w, h: p.h,
      dateText: ''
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
    applyBackground();
  };
  $('bgPickBtn').onclick = () => $('bgInput').click();
  $('bgInput').onchange = (e) => { const f = e.target.files && e.target.files[0]; if (f) setBackgroundFromFile(f); e.target.value = ''; };
  $('bgResetBtn').onclick = resetBackground;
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
