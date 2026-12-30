/* ================= app ================= */
const $ = (id) => document.getElementById(id);

const state = {
  items: [],
  albums: [],
  kind: 'photo',
  tab: 'lib',
  albumId: null,
  locked: true
};

/* ---------- password helpers ---------- */
async function sha(text){
  const buf = new TextEncoder().encode('albumna::' + text);
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
}

/* ---------- toast-ish error ---------- */
function setErr(id, msg){ const el = $(id); if (el) el.textContent = msg || ''; }

/* ---------- lock screen ---------- */
async function initLock(){
  const passHash = await metaGet('passHash', null);
  const wordHash = await metaGet('wordHash', null);
  $('lockScreen').classList.remove('hidden');
  $('appScreen').classList.add('hidden');
  if (!passHash) {
    $('lockSub').textContent = 'أول مرة. خلينا نظبط الباسورد.';
    $('setupBox').classList.remove('hidden');
    $('loginBox').classList.add('hidden');
    $('resetBox').classList.add('hidden');
  } else {
    $('lockSub').textContent = 'صورنا.. بينا إحنا الاتنين بس';
    $('loginBox').classList.remove('hidden');
    $('setupBox').classList.add('hidden');
    $('resetBox').classList.add('hidden');
    setTimeout(() => $('passInput').focus(), 200);
  }
  window.__hasWord = !!wordHash;
}

async function doSetup(){
  const p1 = $('newPass1').value.trim();
  const p2 = $('newPass2').value.trim();
  const w = $('recoveryWord').value.trim();
  setErr('setupErr', '');
  if (p1.length < 4) return setErr('setupErr', 'الباسورد لازم ٤ حروف على الأقل.');
  if (p1 !== p2) return setErr('setupErr', 'الباسوردين مش زي بعض.');
  if (w.length < 3) return setErr('setupErr', 'اكتب كلمة استعادة (٣ حروف على الأقل).');
  await metaSet('passHash', await sha(p1));
  await metaSet('wordHash', await sha('w:' + w));
  await metaSet('createdAt', Date.now());
  await unlockApp();
}

async function doUnlock(){
  const p = $('passInput').value;
  const hash = await metaGet('passHash', null);
  if (await sha(p) === hash) {
    $('passInput').value = '';
    setErr('loginErr', '');
    await unlockApp();
  } else {
    setErr('loginErr', 'الباسورد غلط.');
    $('passInput').value = '';
  }
}

async function doReset(){
  setErr('resetErr', '');
  const w = $('resetWord').value.trim();
  const p = $('resetPass1').value.trim();
  const wordHash = await metaGet('wordHash', null);
  if (!wordHash) return setErr('resetErr', 'مفيش كلمة استعادة محفوظة.');
  if (await sha('w:' + w) !== wordHash) return setErr('resetErr', 'كلمة الاستعادة غلط.');
  if (p.length < 4) return setErr('resetErr', 'الباسورد الجديد لازم ٤ حروف على الأقل.');
  await metaSet('passHash', await sha(p));
  $('resetWord').value = ''; $('resetPass1').value = '';
  await unlockApp();
}

async function unlockApp(){
  state.locked = false;
  $('lockScreen').classList.add('hidden');
  $('appScreen').classList.remove('hidden');
  if (navigator.storage && navigator.storage.persist) {
    try { await navigator.storage.persist(); } catch (e) {}
  }
  await loadData();
  renderAll();
  setTimeout(maybeAutoBackup, 900);
}

function lockApp(){
  state.locked = true;
  $('reelsView').classList.add('hidden');
  closeSheet(); closeModal();
  $('passInput').value = '';
  initLock();
}

/* auto-lock after 5 minutes in the background */
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); }
  else if (!state.locked && hiddenAt && Date.now() - hiddenAt > 5 * 60 * 1000) { lockApp(); }
});

/* ---------- data ---------- */
async function loadData(){
  const items = await dbAll('items');
  items.sort((a, b) => b.takenAt - a.takenAt);
  state.items = items;
  let albums = await dbAll('albums');
  if (!albums.length) {
    albums = [
      { id: 'us', name: 'أنا وهي', emoji: '❤️' },
      { id: 'portraits', name: 'بورتريهات', emoji: '🖼' },
      { id: 'designs', name: 'تصميمات', emoji: '🎨' }
    ];
    for (const a of albums) await dbPut('albums', a);
  }
  state.albums = albums;
}

function itemsOfKind(kind){
  return state.items.filter(i => i.kind === kind);
}

/* ---------- render ---------- */
function renderAll(){
  renderTimeline();
  renderAlbums();
  renderStorage();
  renderBackupLine();
  renderTabs();
}

function renderTabs(){
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === state.tab));
  $('libView').classList.toggle('hidden', state.tab !== 'lib');
  $('albumsView').classList.toggle('hidden', state.tab !== 'albums');
  $('albumDetailView').classList.add('hidden');
  $('backupView').classList.toggle('hidden', state.tab !== 'backup');
  $('settingsView').classList.toggle('hidden', state.tab !== 'settings');
  $('kindSeg').classList.toggle('hidden', state.tab !== 'lib');
  const titles = { lib: state.kind === 'photo' ? 'صورنا' : 'فيديوهاتنا', albums: 'ألبومات', backup: 'النسخ الاحتياطي', settings: 'إعدادات' };
  $('screenTitle').textContent = titles[state.tab] || 'ألبومنا';
}

function countLabel(n, kind){
  const one = kind === 'photo' ? 'صورة واحدة' : 'فيديو واحد';
  const two = kind === 'photo' ? 'صورتين' : 'فيديوهين';
  const few = kind === 'photo' ? 'صور' : 'فيديوهات';
  const many = kind === 'photo' ? 'صورة' : 'فيديو';
  if (n === 0) return 'مفيش';
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return n + ' ' + few;
  return n + ' ' + many;
}

function itemLabel(n){
  if (n === 0) return 'فاضي';
  if (n === 1) return 'عنصر واحد';
  if (n === 2) return 'عنصرين';
  if (n <= 10) return n + ' عناصر';
  return n + ' عنصر';
}

function renderTimeline(){
  const wrap = $('timeline');
  const list = itemsOfKind(state.kind);
  wrap.innerHTML = '';
  $('emptyState').classList.toggle('hidden', list.length > 0);
  $('importPhotoBtn').classList.toggle('hidden', state.kind !== 'photo');
  $('importVideoBtn').classList.toggle('hidden', state.kind !== 'video');
  const photos = itemsOfKind('photo').length, videos = itemsOfKind('video').length;
  $('countLine').textContent = countLabel(photos, 'photo') + ' · ' + countLabel(videos, 'video');

  let lastKey = null, grid = null;
  for (const it of list) {
    const d = new Date(it.takenAt);
    const key = d.getFullYear() + '-' + d.getMonth();
    if (key !== lastKey) {
      lastKey = key;
      const head = document.createElement('div');
      head.className = 'month-head';
      const b = document.createElement('b');
      b.textContent = monthLabel(d.getFullYear(), d.getMonth());
      const span = document.createElement('span');
      const cnt = list.filter(x => { const xd = new Date(x.takenAt); return xd.getFullYear() === d.getFullYear() && xd.getMonth() === d.getMonth(); }).length;
      span.textContent = countLabel(cnt, state.kind);
      head.append(b, span);
      wrap.appendChild(head);
      grid = document.createElement('div');
      grid.className = 'grid';
      wrap.appendChild(grid);
    }
    grid.appendChild(cellFor(it));
  }
}

function cellFor(it, list){
  const cell = document.createElement('div');
  cell.className = 'cell';
  const img = document.createElement('img');
  img.loading = 'lazy';
  img.alt = '';
  if (it.thumb) {
    img.src = URL.createObjectURL(it.thumb);
  } else if (it.kind === 'video' && it.poster) {
    img.src = URL.createObjectURL(it.poster);
  } else {
    img.style.background = 'linear-gradient(135deg,#4a2b3a,#2a1620)';
  }
  cell.appendChild(img);
  const db = document.createElement('div');
  db.className = 'datebadge';
  db.textContent = shortDate(it.takenAt);
  cell.appendChild(db);
  if (it.kind === 'video') {
    const vb = document.createElement('div');
    vb.className = 'vbadge';
    vb.textContent = '▶ فيديو';
    cell.appendChild(vb);
  }
  if (it.albums && it.albums.length) {
    const bd = document.createElement('div');
    bd.className = 'badge';
    const a = state.albums.find(x => x.id === it.albums[0]);
    bd.textContent = (a ? a.emoji : '') + ' ' + (a ? a.name : '');
    cell.appendChild(bd);
  }
  cell.onclick = () => openReels(list || state.items.filter(x => x.kind === it.kind), it.id);
  return cell;
}

function renderAlbums(){
  const wrap = $('albumList');
  wrap.innerHTML = '';
  for (const a of state.albums) {
    const items = state.items.filter(i => (i.albums || []).includes(a.id));
    const row = document.createElement('div');
    row.className = 'album-row';
    const th = document.createElement('div');
    th.className = 'album-thumb';
    const first = items.find(i => i.thumb || i.poster);
    if (first) {
      const im = document.createElement('img');
      im.src = URL.createObjectURL(first.thumb || first.poster);
      th.appendChild(im);
    }
    const meta = document.createElement('div');
    meta.className = 'album-meta';
    const b = document.createElement('b');
    b.textContent = a.emoji + ' ' + a.name;
    const s = document.createElement('span');
    s.textContent = itemLabel(items.length);
    meta.append(b, s);
    const del = document.createElement('button');
    del.className = 'album-del';
    del.textContent = '✕';
    del.onclick = (e) => { e.stopPropagation(); confirmDeleteAlbum(a); };
    row.append(th, meta, del);
    row.onclick = () => openAlbum(a.id);
    wrap.appendChild(row);
  }
}

function openAlbum(id){
  state.albumId = id;
  const a = state.albums.find(x => x.id === id);
  const items = state.items.filter(i => (i.albums || []).includes(id));
  $('albumTitle').textContent = (a ? a.emoji + ' ' + a.name : '') + ' — ' + itemLabel(items.length);
  const grid = $('albumGrid');
  grid.innerHTML = '';
  items.forEach(it => grid.appendChild(cellFor(it, items)));
  $('albumEmpty').classList.toggle('hidden', items.length > 0);
  $('albumsView').classList.add('hidden');
  $('albumDetailView').classList.remove('hidden');
  $('screenTitle').textContent = a ? a.name : 'ألبوم';
}

/* ---------- storage ---------- */
async function renderStorage(){
  let line = '—', pct = 0, hint = '';
  try {
    const est = await navigator.storage.estimate();
    const used = est.usage || 0, quota = est.quota || 0;
    pct = quota ? Math.min(100, Math.round(used / quota * 100)) : 0;
    const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
    line = 'مستخدم ' + bytesLabel(used) + ' من حوالي ' + bytesLabel(quota) + ' (' + pct + '٪).';
    hint = persisted
      ? 'المتصفح وعد إنه مايمسحش البيانات لوحده. بس مسح التطبيق أو مسح بيانات الموقع بيمسح كل حاجة.'
      : 'المتصفح لسه ماوعدش بحفظ دائم للبيانات. خلي النسخة الاحتياطية محدثة.';
    if (pct >= 85) {
      hint = 'المساحة قربت تخلص (' + pct + '٪). اعمل نسخة احتياطية دلوقتي، وامسح شوية فيديوهات كبيرة لو محتاج مساحة.';
    }
  } catch (e) {
    line = 'مش قادر أقرا المساحة على المتصفح ده.';
  }
  if ($('storageLine')) $('storageLine').textContent = line;
  if ($('storageHint')) $('storageHint').textContent = hint;
  if ($('storageMeter')) $('storageMeter').style.width = pct + '%';
  const banner = $('storageBanner');
  if (pct >= 70) {
    banner.textContent = pct >= 85
      ? 'المساحة قربت تخلص (' + pct + '٪). اعمل نسخة احتياطية وامسح فيديوهات كبيرة.'
      : 'المساحة بتتقل (' + pct + '٪). خلي النسخة الاحتياطية محدثة.';
    banner.classList.remove('hidden');
  } else {
    banner.classList.add('hidden');
  }
}

/* ---------- import ---------- */
function showProgress(label){
  $('progressLabel').textContent = label;
  $('progressBar').style.width = '0%';
  $('progressSub').textContent = '';
  $('progress').classList.remove('hidden');
}
function updateProgress(done, total, sub){
  $('progressBar').style.width = Math.round(done / Math.max(1, total) * 100) + '%';
  $('progressSub').textContent = sub || (done + ' من ' + total);
}
function hideProgress(){ $('progress').classList.add('hidden'); }

const MAX_VIDEO_BYTES = 300 * 1024 * 1024;

async function importPhotos(files){
  const list = Array.from(files).filter(f => f.type.startsWith('image/'));
  if (!list.length) return;
  showProgress('بضيف الصور...');
  let ok = 0, failed = 0;
  for (let i = 0; i < list.length; i++) {
    const f = list[i];
    try {
      const head = await f.slice(0, 128 * 1024).arrayBuffer();
      const exifTs = exifDateFromJpeg(head);
      const takenAt = exifTs || f.lastModified || Date.now();
      const c = await compressImage(f);
      await dbPut('items', {
        id: uid(), kind: 'photo', takenAt,
        dateSource: exifTs ? 'exif' : 'file',
        blob: c.blob, thumb: c.thumb, w: c.w, h: c.h,
        origW: c.origW, origH: c.origH,
        origSize: f.size, size: c.blob.size,
        albums: [], createdAt: Date.now(), name: f.name || ''
      });
      ok++;
    } catch (e) { failed++; }
    updateProgress(i + 1, list.length, (i + 1) + ' من ' + list.length + (failed ? ' · ' + failed + ' فشل' : ''));
  }
  hideProgress();
  await loadData();
  renderAll();
  if (ok) toast('تم ضيف ' + ok + ' صورة.');
  if (failed) modalInfo('فيه ' + failed + ' صورة مش اتقدرت تتقرا (صيغة مش مدعومة على المتصفح).');
}

async function videoPoster(file){
  return new Promise((res) => {
    try {
      const url = URL.createObjectURL(file);
      const v = document.createElement('video');
      v.preload = 'metadata';
      v.muted = true;
      v.playsInline = true;
      v.src = url;
      let finished = false;
      const done = (val) => { if (finished) return; finished = true; URL.revokeObjectURL(url); res(val); };
      v.onloadeddata = () => { try { v.currentTime = 0.1; } catch (e) { done(null); } };
      v.onseeked = () => {
        try {
          const c = document.createElement('canvas');
          const scale = Math.min(1, THUMB_EDGE / Math.max(v.videoWidth, v.videoHeight));
          c.width = Math.max(1, Math.round(v.videoWidth * scale));
          c.height = Math.max(1, Math.round(v.videoHeight * scale));
          c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
          c.toBlob(b => done(b), 'image/jpeg', 0.7);
        } catch (e) { done(null); }
      };
      v.onerror = () => done(null);
      setTimeout(() => done(null), 6000);
    } catch (e) { res(null); }
  });
}

async function importVideos(files){
  const list = Array.from(files).filter(f => f.type.startsWith('video/'));
  if (!list.length) return;
  showProgress('بضيف الفيديوهات...');
  let ok = 0, skipped = 0, failed = 0;
  for (let i = 0; i < list.length; i++) {
    const f = list[i];
    if (f.size > MAX_VIDEO_BYTES) { skipped++; updateProgress(i + 1, list.length); continue; }
    try {
      const poster = await videoPoster(f);
      await dbPut('items', {
        id: uid(), kind: 'video', takenAt: f.lastModified || Date.now(),
        dateSource: 'file',
        blob: f, poster, w: 0, h: 0,
        origSize: f.size, size: f.size,
        albums: [], createdAt: Date.now(), name: f.name || '', mime: f.type
      });
      ok++;
    } catch (e) { failed++; }
    updateProgress(i + 1, list.length, (i + 1) + ' من ' + list.length);
  }
  hideProgress();
  await loadData();
  renderAll();
  if (ok) toast('تم ضيف ' + ok + ' فيديو.');
  const notes = [];
  if (skipped) notes.push(skipped + ' فيديو أكبر من ٣٠٠ ميجا واتخطى، عشان مياكلش مساحة الموبايل.');
  if (failed) notes.push(failed + ' فيديو مش اتقدر يتحفظ.');
  if (notes.length) modalInfo(notes.join(' '));
}
