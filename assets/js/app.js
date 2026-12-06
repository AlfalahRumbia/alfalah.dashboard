"use strict";
/* =====================================================================
   Dashboard Foto Al-Falah Rumbia — Peta Halaman
   Posisi foto dibaca dari tanda di index.html tiap website:
     data-af-bagian  = satu bagian (Fasilitas, Kegiatan Harian, …)
     data-af         = foto yang bisa diganti
     data-af-t/k/k2  = teks yang bisa diubah
     data-af-kunci   = dikunci (logo) — tidak bisa diubah
   Semua penyimpanan lewat /api (worker.js). Token GitHub ada di server.
   ===================================================================== */

const KEY_SESI = 'afdash_sesi_v2', KEY_UKURAN = 'afdash_ukuran_v2';
const IDLE_MIN = 30;

const S = {
  sesi: null, sites: [], ukuran: { kualitas: 0.82, lebarGaleri: 1600, lebarBanner: 1920 },
  si: 0, tab: 'beranda', loadedId: null, pengguna: null, html: null, peta: null, repo: null, files: null, loadErr: null,
  pending: new Map(), localPrev: new Map(), selFile: new Set(), lastAct: Date.now(), ver: Date.now()
};

/* ---------------- utilitas ---------------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function bufToB64(buf) { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); }
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const fmtKB = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
function slug(s) { return String(s || 'foto').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'foto'; }
const encPath = p => p.split('/').map(encodeURIComponent).join('/');
const site = () => S.sites[S.si];
const full = (rel, s = site()) => (s.akar ? s.akar.replace(/^\/+|\/+$/g, '') + '/' : '') + rel.replace(/^\/+/, '');
function srcKePath(src) {
  let p = String(src || '').trim().split(/[?#]/)[0];
  if (!p || /^(https?:|data:|blob:|\/\/)/i.test(p)) return null;
  try { p = decodeURI(p); } catch (e) { }
  return p.replace(/^\.\//, '').replace(/^\/+/, '');
}
function imgUrl(src, s = site()) {
  if (!src) return null;
  if (/^(https?:|data:|blob:)/i.test(src)) return src;
  const p = srcKePath(src); if (!p) return null;
  if (S.localPrev.has(s.id + '|' + p)) return S.localPrev.get(s.id + '|' + p);
  return `https://raw.githubusercontent.com/${encodeURIComponent(s.owner)}/${encodeURIComponent(s.repo)}/${encodeURIComponent(s.branch)}/${encPath(full(p, s))}?v=${S.ver}`;
}
const ICON = {
  lock: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  edit: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 20h4L19 9l-4-4L4 16v4z"/></svg>',
  trash: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  img: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/></svg>',
  eye: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  warn: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:26px;height:26px"><path d="M12 3l10 18H2L12 3z"/><path d="M12 10v5M12 18v.5"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="3"><path d="M5 12l5 5 9-10"/></svg>',
  x: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  arrow: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  pc: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
  hp: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/></svg>'
};
function toast(msg, type = '', ms = 4200) { const t = document.createElement('div'); t.className = 'toast ' + type; t.innerHTML = msg; $('#toasts').appendChild(t); setTimeout(() => t.remove(), ms); }
function busy(on, t = 'Memproses…', s = '') { $('#busy').classList.toggle('hidden', !on); $('#busyT').textContent = t; $('#busyS').textContent = s; }
const step = s => { $('#busyS').textContent = s; };

/* ---------------- API ke Worker ---------------- */
async function api(path, opt = {}) {
  const headers = {};
  if (S.sesi) headers['Authorization'] = 'Bearer ' + S.sesi.token;
  let body = opt.body;
  if (body !== undefined && typeof body !== 'string') body = JSON.stringify(body);
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let r;
  try { r = await fetch('/api/' + path, { method: body !== undefined ? 'POST' : 'GET', headers, body, cache: 'no-store' }); }
  catch (e) { throw Object.assign(new Error('Tidak bisa terhubung ke server. Periksa koneksi internet.'), { status: 0 }); }
  let j = null; try { j = await r.json(); } catch (e) { }
  if (!r.ok) {
    const e = new Error((j && j.error) || ('Kesalahan server (' + r.status + ')')); e.status = r.status;
    if (r.status === 401 && path !== 'login') keluar(e.message);
    throw e;
  }
  return j;
}
const qs = () => 'site=' + encodeURIComponent(site().id);

/* ---------------- baca peta halaman dari HTML ---------------- */
function bacaPeta(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const items = [], semuaSlot = new Map();
  $$('[data-af-kunci],[data-af-bagian]', doc).forEach(el => {
    if (el.hasAttribute('data-af-kunci')) {
      items.push({ jenis: 'kunci', nama: el.getAttribute('data-af-kunci'), src: el.getAttribute('src') || bgDari(el) });
      return;
    }
    const sec = {
      jenis: 'bagian', nama: el.getAttribute('data-af-bagian'), anchor: el.id || '',
      rasio: el.getAttribute('data-af-rasio') || '4/3', catatan: el.getAttribute('data-af-catatan') || '',
      label: { t: el.getAttribute('data-af-label-t') || 'Judul', k: el.getAttribute('data-af-label-k') || 'Keterangan', k2: el.getAttribute('data-af-label-k2') || 'Keterangan 2' },
      slots: []
    };
    const seen = new Set();
    $$('[data-af]', el).forEach(f => {
      const id = f.getAttribute('data-af'); if (seen.has(id)) return; seen.add(id);
      const tx = a => { const t = el.querySelector(`[${a}="${CSS.escape(id)}"]`); return t ? t.textContent.trim() : null; };
      const slot = {
        id, sec, jenisFoto: f.tagName === 'IMG' ? 'img' : 'bg',
        src: f.tagName === 'IMG' ? (f.hasAttribute('data-af-kosong') ? null : f.getAttribute('src')) : bgDari(f),
        judul: tx('data-af-t'), k: tx('data-af-k'), k2: tx('data-af-k2')
      };
      sec.slots.push(slot); semuaSlot.set(id, slot);
    });
    items.push(sec);
  });
  return { items, slots: semuaSlot, bagian: items.filter(i => i.jenis === 'bagian') };
}
function bgDari(el) { const st = el.getAttribute('style') || ''; const m = st.match(/--img\s*:\s*url\(\s*(['"]?)([^'")]+)\1\s*\)/); return m ? m[2] : null; }
function semuaSrc(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html'), set = new Set();
  $$('img[src]', doc).forEach(i => { const p = srcKePath(i.getAttribute('src')); if (p) set.add(p); });
  $$('[style]', doc).forEach(e => { const b = bgDari(e); const p = b && srcKePath(b); if (p) set.add(p); });
  $$('link[href]', doc).forEach(l => { const p = srcKePath(l.getAttribute('href')); if (p) set.add(p); });
  return set;
}

/* ---------------- olah gambar ---------------- */
async function decodeImg(file) {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch (e) { return await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('Format foto tidak didukung: ' + file.name + '. Gunakan JPG/PNG/WebP.')); im.src = URL.createObjectURL(file); }); }
}
async function olahGambar(file, maxW) {
  if (/gif/.test(file.type)) return { b64: bufToB64(await file.arrayBuffer()), url: URL.createObjectURL(file), ext: 'gif', mime: 'image/gif', size: file.size, orig: file.size, w: 0, h: 0 };
  const img = await decodeImg(file);
  const W = img.width, H = img.height, sc = Math.min(1, maxW / W);
  const w = Math.round(W * sc), h = Math.round(H * sc);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const cx = cv.getContext('2d'); cx.imageSmoothingQuality = 'high'; cx.drawImage(img, 0, 0, w, h);
  const q = S.ukuran.kualitas;
  let blob = await new Promise(r => cv.toBlob(r, 'image/webp', q)), ext = 'webp';
  if (!blob || blob.type !== 'image/webp') { blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', q)); ext = 'jpg'; }
  if (sc === 1 && blob.size > file.size && /jpeg|webp/.test(file.type)) { blob = file; ext = file.type.includes('webp') ? 'webp' : 'jpg'; }
  return { b64: bufToB64(await blob.arrayBuffer()), url: URL.createObjectURL(blob), ext, mime: ext === 'jpg' ? 'image/jpeg' : 'image/' + ext, size: blob.size, orig: file.size, w, h };
}
function pickFile() { return new Promise(res => { const inp = $('#filePick'); inp.multiple = false; inp.value = ''; inp.onchange = () => res(inp.files[0] || null); inp.click(); }); }

/* ---------------- login & sesi ---------------- */
function show(id) { ['scrLogin', 'scrGanti', 'scrApp'].forEach(x => $('#' + x).classList.toggle('hidden', x !== id)); }
function simpanSesi(r) { S.sesi = r; try { localStorage.setItem(KEY_SESI, JSON.stringify(r)); } catch (e) { } }
function boot() {
  try { const u = JSON.parse(localStorage.getItem(KEY_UKURAN)); if (u) Object.assign(S.ukuran, u); } catch (e) { }
  let sesi = null; try { sesi = JSON.parse(localStorage.getItem(KEY_SESI)); } catch (e) { }
  if (sesi && sesi.exp > Date.now()) {
    S.sesi = sesi;
    // perbarui peran / website / status password dari server (bisa berubah sejak login)
    api('me').then(r => { simpanSesi({ ...S.sesi, ...r }); masuk(); }).catch(e => { if (e.status !== 401) masuk(); });
  } else {
    try { localStorage.removeItem(KEY_SESI); } catch (e) { }
    show('scrLogin'); setTimeout(() => $('#lgUser').focus(), 50);
  }
}
$$('.pw-eye').forEach(b => b.onclick = () => {
  const inp = b.previousElementSibling, tampil = inp.type === 'password';
  inp.type = tampil ? 'text' : 'password';
  b.classList.toggle('on', tampil); b.setAttribute('aria-pressed', tampil);
  const t = tampil ? 'Sembunyikan password' : 'Perlihatkan password'; b.title = t; b.setAttribute('aria-label', t);
  inp.focus();
});
$('#loginForm').onsubmit = async e => {
  e.preventDefault();
  const user = $('#lgUser').value.trim(), pass = $('#lgPw').value, err = $('#lgErr');
  err.textContent = '';
  if (!user || !pass) return err.textContent = 'Isi username dan password.';
  busy(true, 'Masuk…');
  try { const r = await api('login', { body: { user, pass } }); simpanSesi(r); $('#lgPw').value = ''; $('#lgPw').type = 'password'; busy(false); masuk(); }
  catch (x) { busy(false); err.textContent = x.message; $('#lgPw').select(); }
};
/* password sementara wajib diganti sebelum masuk */
$('#gantiForm').onsubmit = async e => {
  e.preventDefault();
  if (await kirimGantiPw($('#gLama'), $('#gBaru'), $('#gUlang'), $('#gErr'))) masuk();
};
$('#gKeluar').onclick = () => keluar('', 'manual');
async function kirimGantiPw(lama, baru, ulang, err) {
  err.textContent = '';
  if (!lama.value || !baru.value) { err.textContent = 'Isi semua kolom.'; return false; }
  if (baru.value !== ulang.value) { err.textContent = 'Ulangi password baru belum sama.'; ulang.focus(); return false; }
  busy(true, 'Menyimpan password…');
  try {
    const r = await api('password', { body: { lama: lama.value, baru: baru.value } });
    simpanSesi({ ...S.sesi, ...r }); busy(false);
    [lama, baru, ulang].forEach(x => x.value = '');
    toast('<b>Password diganti.</b> Perangkat lain yang memakai akun ini akan diminta masuk lagi.', 'ok', 6000);
    return true;
  } catch (x) { busy(false); err.textContent = x.message; return false; }
}

function masuk() {
  if (S.sesi.wajibGanti) {
    show('scrGanti'); $('#gNama').textContent = S.sesi.nama || S.sesi.user;
    setTimeout(() => $('#gLama').focus(), 50); return;
  }
  S.sites = S.sesi.sites || [];
  show('scrApp');
  renderTopbar();
  S.lastAct = Date.now();
  if (!location.hash || location.hash === '#') history.replaceState(null, '', '#beranda');
  route();
}
function keluar(msg, catat) {
  if (catat && S.sesi) { try { fetch('/api/logout', { method: 'POST', keepalive: true, headers: { 'Authorization': 'Bearer ' + S.sesi.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ otomatis: catat === 'otomatis' }) }); } catch (e) { } }
  S.sesi = null; S.riwayat = null; S.pengguna = null; S.html = null; S.peta = null; S.files = null; S.loadedId = null; S.pending.clear();
  try { localStorage.removeItem(KEY_SESI); } catch (e) { }
  $('#modalRoot').innerHTML = ''; busy(false); renderPending(); show('scrLogin');
  $('#lgErr').textContent = msg || '';
  setTimeout(() => $('#lgUser').value ? $('#lgPw').focus() : $('#lgUser').focus(), 50);
}
const adaPending = () => S.pending.size > 0;
const konfirmasiBuang = aksi => !adaPending() || confirm(`Ada ${S.pending.size} perubahan yang belum diterbitkan. ${aksi} akan membuangnya. Lanjutkan?`);
['click', 'keydown', 'pointermove', 'touchstart'].forEach(ev => addEventListener(ev, () => S.lastAct = Date.now(), { passive: true }));
setInterval(() => {
  if (!S.sesi) return;
  if (Date.now() - S.lastAct > IDLE_MIN * 60000) keluar('Anda keluar otomatis karena tidak aktif ' + IDLE_MIN + ' menit.', 'otomatis');
  else if (S.sesi.exp < Date.now()) keluar('Sesi berakhir. Silakan masuk lagi.');
}, 30000);

/* ---------------- tema terang / gelap ---------------- */
const temaAktif = () => document.documentElement.getAttribute('data-tema') === 'gelap' ? 'gelap' : 'terang';
function setTema(t) { document.documentElement.setAttribute('data-tema', t); try { localStorage.setItem('afdash-tema', t); } catch (e) { } }

/* ---------------- navigasi (sidebar seperti Arsip Digital) ---------------- */
const IKON = {
  rumah: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  riwayat: '<path d="M3 12a9 9 0 1 0 2.6-6.4L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
  atur: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  kunci: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  bantuan: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 0 1 4.9.8c0 1.7-2.4 2.2-2.4 3.7M12 17h.01"/>',
  keluar: '<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H3"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  bulan: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  matahari: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  tambah: '<path d="M12 5v14M5 12h14"/>',
  web: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>',
  foto: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 8"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  salin: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'
};
const ikon = (n, ukuran = 20) => `<svg width="${ukuran}" height="${ukuran}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IKON[n] || ''}</svg>`;
const HALAMAN = {
  beranda: { judul: 'Beranda' },
  riwayat: { judul: 'Riwayat Aktivitas' },
  pengguna: { judul: 'Kelola Pengguna', utama: true },
  pengaturan: { judul: 'Pengaturan' },
  password: { judul: 'Ganti Password' },
  bantuan: { judul: 'Bantuan' }
};
const diSitus = () => S.tab === 'peta' || S.tab === 'file';
const kunciAktif = () => diSitus() ? 'situs/' + site().id : S.tab;

function renderNav() {
  const grup = [
    ['Utama', [{ id: 'beranda', label: 'Beranda', ikon: 'rumah' }]],
    ['Website', S.sites.map(s => ({ id: 'situs/' + s.id, label: s.nama, warna: s.w1, angka: S.loadedId === s.id ? S.pending.size : 0 }))],
    ['Aktivitas', [{ id: 'riwayat', label: 'Riwayat Aktivitas', ikon: 'riwayat' }]],
    ['Administrasi', [S.sesi.utama && { id: 'pengguna', label: 'Kelola Pengguna', ikon: 'users' }, { id: 'pengaturan', label: 'Pengaturan', ikon: 'atur' }].filter(Boolean)],
    ['Akun', [{ id: 'password', label: 'Ganti Password', ikon: 'kunci' }, { id: 'bantuan', label: 'Bantuan', ikon: 'bantuan' }]]
  ];
  const aktif = kunciAktif();
  $('#sidebar').innerHTML = `
    <div class="sidebar-brand"><span class="logo-teks">AF</span><div><strong>Dashboard Website</strong><small>Al-Falah Rumbia</small></div></div>
    <nav class="sidebar-nav" aria-label="Menu utama">${grup.filter(([, it]) => it.length).map(([g, it]) => `
      <div class="nav-grup">${esc(g)}</div>${it.map(m => `
      <a class="nav-link" href="#${esc(m.id)}" ${m.id === aktif ? 'aria-current="page"' : ''}>
        ${m.warna ? `<i class="titik-web" style="background:${esc(m.warna)}"></i>` : ikon(m.ikon)}
        <span>${esc(m.label)}</span>${m.angka ? `<em class="nav-angka" title="Perubahan belum terbit">${m.angka}</em>` : ''}
      </a>`).join('')}`).join('')}
    </nav>
    <div class="sidebar-kaki">alfalahrumbia.com</div>`;
}
function bukaSidebar() { document.body.classList.add('sidebar-terbuka'); $('.tombol-menu').setAttribute('aria-expanded', 'true'); }
function tutupSidebar() { document.body.classList.remove('sidebar-terbuka'); const b = $('.tombol-menu'); if (b) b.setAttribute('aria-expanded', 'false'); }
$('#sidebar-overlay').onclick = tutupSidebar;
addEventListener('keydown', e => { if (e.key === 'Escape') tutupSidebar(); });

function renderTopbar() {
  const u = S.sesi, nama = u.nama || u.user;
  $('#topbar').innerHTML = `
    <button class="tombol-menu" type="button" aria-label="Buka menu" aria-controls="sidebar" aria-expanded="false">${ikon('menu')}</button>
    <div class="topbar-judul" id="topJudul"></div>
    <button class="ikon-btn" type="button" id="btnTema"></button>
    <div class="pengguna">
      <span class="avatar" aria-hidden="true">${esc(inisial(nama))}</span>
      <div class="pengguna-info"><strong>${esc(nama)}</strong><span>${u.utama ? 'Admin Utama' : 'Operator'}</span></div>
      <button class="ikon-btn" type="button" id="btnLogout" title="Keluar" aria-label="Keluar">${ikon('keluar')}</button>
    </div>`;
  $('.tombol-menu').onclick = () => document.body.classList.contains('sidebar-terbuka') ? tutupSidebar() : bukaSidebar();
  const aturTema = () => { const g = temaAktif() === 'gelap'; const t = g ? 'Ganti ke tampilan terang' : 'Ganti ke tampilan gelap'; $('#btnTema').innerHTML = ikon(g ? 'matahari' : 'bulan'); $('#btnTema').title = t; $('#btnTema').setAttribute('aria-label', t); };
  $('#btnTema').onclick = () => { setTema(temaAktif() === 'gelap' ? 'terang' : 'gelap'); aturTema(); };
  aturTema();
  $('#btnLogout').onclick = () => { if (konfirmasiBuang('Keluar')) keluar('', 'manual'); };
}
const inisial = s => String(s || 'A').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();

/* ---------------- routing lewat #alamat (tombol kembali di HP berfungsi) ---------------- */
function route() {
  if (!S.sesi || S.sesi.wajibGanti) return;
  const [a, b, c] = location.hash.replace(/^#\/?/, '').split('/');
  tutupSidebar();
  if (a === 'situs') {
    const i = S.sites.findIndex(s => s.id === b);
    if (i < 0) return history.replaceState(null, '', '#beranda'), route();
    const tab = c === 'file' ? 'file' : 'peta';
    if (S.loadedId && S.sites[i].id !== S.loadedId && !konfirmasiBuang('Pindah website')) {
      history.replaceState(null, '', '#situs/' + S.loadedId + '/' + (S.tab === 'file' ? 'file' : 'peta')); return;
    }
    S.si = i; S.tab = tab;
    try { localStorage.setItem('afdash_site', site().id); } catch (e) { }
    renderNav();
    if (S.loadedId !== site().id) loadSite(); else render();
  } else {
    const h = HALAMAN[a] && (!HALAMAN[a].utama || S.sesi.utama) ? a : 'beranda';
    if (h !== a) return history.replaceState(null, '', '#' + h), route();
    S.tab = h; renderNav(); render();
  }
  scrollTo(0, 0);
}
addEventListener('hashchange', route);

async function loadSite() {
  const s = site();
  S.html = null; S.peta = null; S.files = null; S.repo = null; S.loadErr = null; S.loadedId = s.id; S.pending.clear(); S.selFile.clear(); renderPending();
  renderHead(); $('#view').innerHTML = '<div class="loading"><div class="spin"></div>Membaca halaman website…</div>';
  try { const r = await api('page?' + qs()); if (s !== site()) return; setHtml(r.html); S.repo = r.repo; }
  catch (e) { if (s !== site() || e.status === 401) return; S.loadErr = e.message; }
  if (diSitus()) render(); else renderHead();
}
function setHtml(html) { S.html = html; S.peta = bacaPeta(html); }
const IKON_BUKA = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
const IKON_ULANG = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg>';
function salam() { const j = new Date().getHours(); return j < 11 ? 'Selamat pagi' : j < 15 ? 'Selamat siang' : j < 18 ? 'Selamat sore' : 'Selamat malam'; }
function renderHead() {
  const s = site(), m = $('#siteMeta'), act = $('#headAct');
  $('#subTabs').classList.toggle('hidden', !diSitus());
  let judul;
  if (diSitus() && s) {
    judul = s.nama;
    let h = '';
    if (S.loadErr) h += '<span><i class="st-dot bad"></i>Tidak terhubung</span>';
    else if (S.repo && !S.repo.push) h += '<span><i class="st-dot bad"></i>Hanya bisa membaca</span>';
    else if (S.repo) h += '<span><i class="st-dot"></i>Terhubung</span>';
    else h += '<span>Memuat…</span>';
    h += `<span class="hide-m">${esc(s.owner)}/${esc(s.repo)}</span>`;
    m.innerHTML = h;
    act.innerHTML = (s.url ? `<a class="btn sm" href="${esc(s.url)}" target="_blank" rel="noopener" title="Buka website" aria-label="Buka website">${IKON_BUKA}<span>Buka website</span></a>` : '') +
      `<button class="btn sm" id="btnReload" title="Muat ulang" aria-label="Muat ulang">${IKON_ULANG}<span>Muat ulang</span></button>`;
    $('#btnReload').onclick = () => { if (!konfirmasiBuang('Muat ulang')) return; S.ver = Date.now(); loadSite(); };
    $$('#subTabs button').forEach(t => { t.classList.toggle('on', t.dataset.tab === S.tab); t.onclick = () => { location.hash = 'situs/' + site().id + (t.dataset.tab === 'file' ? '/file' : ''); }; });
    $('#nPos').textContent = S.peta ? S.peta.slots.size : '–';
  } else {
    judul = HALAMAN[S.tab].judul; act.innerHTML = '';
    const ket = {
      beranda: `${salam()}, <b>${esc(S.sesi.nama || S.sesi.user)}</b> · ${esc(new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}`,
      riwayat: S.sesi.utama ? 'Login, perubahan foto, dan pengelolaan akun di semua website' : 'Aktivitas akun Anda',
      pengguna: 'Tambah akun, atur peran dan website, nonaktifkan, atau reset password',
      pengaturan: 'Ukuran foto dan daftar website',
      password: 'Ganti password akun Anda sendiri',
      bantuan: 'Cara memakai dashboard'
    }[S.tab];
    m.innerHTML = `<span>${ket}</span>`;
    if (S.tab === 'pengguna') { act.innerHTML = `<button class="btn primary" id="btnTambahUser">${ikon('tambah', 18)}<span>Tambah pengguna</span></button>`; $('#btnTambahUser').onclick = () => formPengguna(null); }
  }
  $('#pageTitle').textContent = judul;
  $('#topJudul').textContent = judul;
  document.title = judul + ' · Dashboard Website Al-Falah';
}

/* ---------------- render ---------------- */
function render() {
  renderHead(); renderPending();
  const v = $('#view');
  if (S.tab === 'beranda') return renderBeranda(v);
  if (S.tab === 'pengaturan') return renderAtur(v);
  if (S.tab === 'riwayat') return renderRiwayat(v);
  if (S.tab === 'pengguna') return renderPengguna(v);
  if (S.tab === 'password') return renderPassword(v);
  if (S.tab === 'bantuan') return renderBantuan(v);
  if (S.loadErr) { v.innerHTML = emptyBox(ICON.warn, 'Website tidak bisa dibaca', esc(S.loadErr), '<button class="btn" id="goRetry">Coba lagi</button>'); $('#goRetry').onclick = loadSite; return; }
  if (!S.peta) return;
  if (S.tab === 'file') return renderFile(v);
  renderPeta(v);
}
const emptyBox = (ico, t, p, actions = '') => `<div class="empty"><div class="ico">${ico}</div><h3>${t}</h3><p>${p}</p>${actions}</div>`;
/* foto yang filenya tidak ada → tampilkan keterangan, bukan ikon gambar rusak */
document.addEventListener('error', e => {
  const im = e.target;
  if (!(im instanceof HTMLImageElement) || im.dataset.hilang) return;
  const box = im.closest('.slot-th, .ba-th, .pm-lock-th, .th');
  if (!box) return;
  im.dataset.hilang = '1'; im.style.display = 'none';
  if (box.classList.contains('pm-lock-th')) return;
  const d = document.createElement('div'); d.className = 'slot-empty hilang';
  d.innerHTML = ICON.warn.replace('width:26px;height:26px', 'width:20px;height:20px') + '<span>Foto hilang — ganti foto</span>';
  box.appendChild(d);
}, true);
function lightbox(src, cap) {
  const d = document.createElement('div'); d.className = 'lb';
  d.innerHTML = `<img src="${esc(src)}" alt="">${cap ? `<p>${esc(cap)}</p>` : ''}`;
  const k = e => { if (e.key === 'Escape') tutup(); };
  const tutup = () => { d.remove(); removeEventListener('keydown', k); };
  d.onclick = tutup; addEventListener('keydown', k); document.body.appendChild(d);
}

/* ---------- PETA HALAMAN ---------- */
function nilaiSlot(slot) {
  const p = S.pending.get(slot.id) || {};
  return { src: p.foto ? p.foto.url : p.pakai ? imgUrl(p.pakai) : p.kosong ? null : imgUrl(slot.src), judul: p.judul ?? slot.judul, k: p.k ?? slot.k, k2: p.k2 ?? slot.k2, diubah: !!S.pending.get(slot.id) };
}
function renderPeta(v) {
  const P = S.peta;
  if (!P.bagian.length) {
    v.innerHTML = emptyBox(ICON.warn, 'Posisi foto belum ditandai di website ini',
      `File <code class="i">index.html</code> di repo <b>${esc(site().repo)}</b> belum memakai tanda <code class="i">data-af-bagian</code> / <code class="i">data-af</code>. Pasang <code class="i">index.html</code> versi bertanda yang sudah disiapkan, lalu klik Muat ulang.`);
    return;
  }
  let no = 0;
  v.innerHTML = `
<p class="pm-intro">Urutan sama seperti halaman website. Ketuk foto untuk menggantinya, lalu tekan <b>Terbitkan</b>.</p>
<div class="pm">${P.items.map(it => {
    if (it.jenis === 'kunci') return `
    <div class="pm-lock">
      <div class="pm-lock-th">${it.src ? `<img src="${esc(imgUrl(it.src))}" alt="">` : ''}</div>
      <div class="grow"><b>${esc(it.nama)}</b><small>Tidak bisa diubah dari dashboard</small></div>
      <span class="badge">${ICON.lock}Terkunci</span>
    </div>`;
    no++;
    const nPend = it.slots.filter(s => S.pending.has(s.id)).length;
    return `
    <section class="pm-sec" data-bagian="${esc(it.nama)}">
      <div class="pm-head">
        <span class="pm-no">${no}</span>
        <div class="grow"><h3>${esc(it.nama)}</h3><small>${it.slots.length} foto${it.slots.some(s => s.judul != null) ? ' · foto &amp; teks bisa diganti' : ' · foto bisa diganti'}</small></div>
        ${nPend ? `<span class="badge warn">${nPend} diubah</span>` : ''}
        <button class="btn sm" data-prev="${esc(it.nama)}" title="Lihat di website" aria-label="Lihat di website">${ICON.eye}<span>Lihat di website</span></button>
      </div>
      ${it.catatan ? `<p class="pm-note">${esc(it.catatan)}</p>` : ''}
      <div class="pm-grid ${it.slots.length === 1 ? 'one' : ''}">${it.slots.map((s, i) => {
      const n = nilaiSlot(s);
      return `
        <button class="slot ${n.diubah ? 'chg' : ''}" data-slot="${esc(s.id)}" title="Ganti foto / teks">
          <div class="slot-th" style="aspect-ratio:${esc(it.rasio)}">
            ${n.src ? `<img src="${esc(n.src)}" alt="" loading="lazy">` : `<div class="slot-empty">${ICON.img}<span>Belum ada foto</span></div>`}
            <span class="slot-no">${i + 1}</span>
            ${n.diubah ? '<span class="slot-flag">Diubah</span>' : ''}
            <span class="slot-hover">${ICON.edit}Ganti</span>
          </div>
          ${(n.judul != null || n.k != null || n.k2 != null) ? `<div class="slot-tx">
            ${n.judul != null ? `<b>${esc(n.judul) || '<i class="muted">(kosong)</i>'}</b>` : ''}
            ${(n.k != null || n.k2 != null) ? `<small>${esc([n.k, n.k2].filter(x => x != null && x !== '').join(' '))}</small>` : ''}
          </div>` : ''}
        </button>`;
    }).join('')}</div>
    </section>`;
  }).join('')}</div>`;
  $$('[data-slot]', v).forEach(b => b.onclick = () => editSlot(S.peta.slots.get(b.dataset.slot)));
  $$('[data-prev]', v).forEach(b => b.onclick = () => pratinjau(b.dataset.prev));
}

/* ---------- UBAH SATU POSISI ---------- */
function editSlot(slot) {
  const sec = slot.sec, old = S.pending.get(slot.id) || {};
  const draft = { foto: old.foto || null, pakai: old.pakai || null, kosong: !!old.kosong, judul: old.judul ?? slot.judul, k: old.k ?? slot.k, k2: old.k2 ?? slot.k2 };
  const isHero = /beranda|hero|banner/i.test(sec.nama + ' ' + sec.anchor);
  const nomor = sec.slots.indexOf(slot) + 1;
  const m = openModal(`
<div class="modal-h"><div class="grow"><small class="muted">${esc(sec.nama)} · posisi ${nomor} dari ${sec.slots.length}</small><h2>${esc(slot.judul || 'Ganti foto')}</h2></div><button class="btn sm ghost" data-close>${ICON.x}</button></div>
<div class="modal-b">
  <div class="ba">
    <figure><figcaption>Sekarang</figcaption><div class="ba-th" style="aspect-ratio:${esc(sec.rasio)}">${slot.src ? `<img src="${esc(imgUrl(slot.src))}" alt="">` : `<div class="slot-empty">${ICON.img}<span>Belum ada foto</span></div>`}</div></figure>
    <div class="ba-arrow">${ICON.arrow}</div>
    <figure><figcaption>Sesudah</figcaption><div class="ba-th" id="baNew" style="aspect-ratio:${esc(sec.rasio)}"></div><div class="sz" id="baSz"></div></figure>
  </div>
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin:14px 0 18px">
    <button class="btn" id="pick">${ICON.img}Unggah foto baru</button>
    <button class="btn" id="repo">${ICON.img}Pakai foto dari repo</button>
    ${slot.src ? `<button class="btn danger" id="empty">${ICON.trash}Kosongkan foto</button>` : ''}
    <button class="btn ghost hidden" id="unpick">Batalkan, pakai foto sekarang</button>
  </div>
  ${slot.judul != null ? `<div class="field"><label class="f">${esc(sec.label.t)}</label><input class="in" id="fT" maxlength="150" value="${esc(draft.judul)}"></div>` : ''}
  ${(slot.k != null || slot.k2 != null) ? `<div class="row">
    ${slot.k != null ? `<div class="field"><label class="f">${esc(sec.label.k)}</label><input class="in" id="fK" maxlength="300" value="${esc(draft.k)}"></div>` : ''}
    ${slot.k2 != null ? `<div class="field"><label class="f">${esc(sec.label.k2)}</label><input class="in" id="fK2" maxlength="150" value="${esc(draft.k2)}"></div>` : ''}
  </div>` : ''}
  <p class="muted" style="font-size:13px;margin:4px 0 0">Ukuran &amp; bentuk kotak mengikuti desain website. Foto otomatis dipotong rapi di tengah.</p>
</div>
<div class="modal-f">
  ${S.pending.has(slot.id) ? '<button class="btn danger" id="reset" style="margin-right:auto">Batalkan perubahan posisi ini</button>' : '<div class="grow"></div>'}
  <button class="btn" data-close>Tutup</button>
  <button class="btn primary" id="ok">Simpan ke daftar perubahan</button>
</div>`);
  const drawNew = () => {
    const box = $('#baNew', m), sz = $('#baSz', m), berubah = draft.foto || draft.pakai || draft.kosong;
    if (draft.foto) { box.innerHTML = `<img src="${draft.foto.url}" alt="">`; sz.innerHTML = `${draft.foto.w ? `${draft.foto.w}×${draft.foto.h}px · ` : ''}${fmtKB(draft.foto.orig)} → <b>${fmtKB(draft.foto.size)}</b>`; }
    else if (draft.pakai) { box.innerHTML = `<img src="${esc(imgUrl(draft.pakai))}" alt="">`; sz.textContent = 'Foto dari repo: ' + draft.pakai.split('/').pop(); }
    else if (draft.kosong) { box.innerHTML = `<div class="slot-empty">${ICON.img}<span>Foto dikosongkan</span></div>`; sz.innerHTML = 'Foto sekarang dipindah ke tab <b>Foto Tidak Terpakai</b> (tidak langsung dihapus).'; }
    else { box.innerHTML = slot.src ? `<img src="${esc(imgUrl(slot.src))}" alt="" style="opacity:.45">` : `<div class="slot-empty">${ICON.img}<span>Belum ada foto</span></div>`; sz.textContent = 'Foto tidak diganti'; }
    $('#unpick', m).classList.toggle('hidden', !berubah);
  };
  drawNew();
  $('#pick', m).onclick = async () => {
    const f = await pickFile(); if (!f) return;
    busy(true, 'Memperkecil foto…');
    try { draft.foto = await olahGambar(f, isHero ? S.ukuran.lebarBanner : S.ukuran.lebarGaleri); draft.pakai = null; draft.kosong = false; }
    catch (e) { toast(esc(e.message), 'bad', 7000); }
    busy(false); drawNew();
  };
  $('#unpick', m).onclick = () => { draft.foto = null; draft.pakai = null; draft.kosong = false; drawNew(); };
  $('#repo', m).onclick = async () => { const p = await pilihDariRepo(sec.rasio); if (p) { draft.pakai = p; draft.foto = null; draft.kosong = false; drawNew(); } };
  if ($('#empty', m)) $('#empty', m).onclick = () => { draft.kosong = true; draft.foto = null; draft.pakai = null; drawNew(); };
  if ($('#reset', m)) $('#reset', m).onclick = () => { S.pending.delete(slot.id); closeModal(); render(); renderPending(); };
  $('#ok', m).onclick = () => {
    const ch = {};
    if (draft.foto) ch.foto = draft.foto;
    else if (draft.pakai) ch.pakai = draft.pakai;
    else if (draft.kosong && slot.src) ch.kosong = true;
    const t = $('#fT', m), k = $('#fK', m), k2 = $('#fK2', m);
    if (t && t.value.trim() !== (slot.judul || '')) ch.judul = t.value.trim();
    if (k && k.value.trim() !== (slot.k || '')) ch.k = k.value.trim();
    if (k2 && k2.value.trim() !== (slot.k2 || '')) ch.k2 = k2.value.trim();
    if (t && !t.value.trim() && !confirm(sec.label.t + ' dikosongkan. Lanjutkan?')) return;
    if (Object.keys(ch).length) S.pending.set(slot.id, ch); else S.pending.delete(slot.id);
    closeModal(); renderNav(); render();
    if (Object.keys(ch).length) toast('Masuk daftar perubahan. Klik <b>Terbitkan</b> agar tampil di website.', '', 2500);
  };
}

/* ---------- BILAH PERUBAHAN ---------- */
function renderPending() {
  const bar = $('#pendingBar'), n = S.pending.size, tampil = !!n && diSitus();
  bar.classList.toggle('hidden', !tampil);
  document.body.classList.toggle('has-pending', tampil);
  if (!tampil) return;
  const bagian = [...new Set([...S.pending.keys()].map(id => S.peta && S.peta.slots.get(id)?.sec.nama).filter(Boolean))];
  bar.innerHTML = `<div class="pending-in">
<div class="grow"><b>${n} perubahan belum diterbitkan</b><small>${esc(bagian.join(' · '))}</small></div>
<button class="btn sm ghost-light" id="pbCancel">Batalkan semua</button>
<button class="btn sm light" id="pbPrev">${ICON.eye}Pratinjau</button>
<button class="btn sm gold" id="pbPub">Terbitkan</button></div>`;
  $('#pbCancel').onclick = () => { if (confirm('Batalkan semua perubahan yang belum diterbitkan?')) { S.pending.clear(); renderNav(); render(); } };
  $('#pbPrev').onclick = () => pratinjau(null, true);
  $('#pbPub').onclick = terbitkan;
}

/* ---------- PRATINJAU WEBSITE ASLI ---------- */
function buatPratinjau(fokusBagian) {
  const doc = new DOMParser().parseFromString(S.html, 'text/html');
  S.pending.forEach((p, id) => {
    const el = doc.querySelector(`[data-af="${CSS.escape(id)}"]`); if (!el) return;
    if (p.foto) {
      const data = `data:${p.foto.mime};base64,${p.foto.b64}`;
      if (el.tagName === 'IMG') { el.setAttribute('src', data); el.removeAttribute('srcset'); el.removeAttribute('loading'); }
      else { const st = (el.getAttribute('style') || '').replace(/--img\s*:\s*url\([^)]*\)\s*;?/g, ''); el.setAttribute('style', `--img:url('${data}');` + st); }
    }
    for (const [a, key] of [['data-af-t', 'judul'], ['data-af-k', 'k'], ['data-af-k2', 'k2']]) {
      if (typeof p[key] === 'string') { const t = doc.querySelector(`[${a}="${CSS.escape(id)}"]`); if (t) t.textContent = p[key]; }
    }
    if (p.pakai || p.kosong) {
      const src = p.pakai || '';
      if (el.tagName === 'IMG') { el.setAttribute('src', src || 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'); el.removeAttribute('srcset'); }
      else { const st = (el.getAttribute('style') || '').replace(/--img\s*:\s*url\([^)]*\)\s*;?/g, ''); el.setAttribute('style', (src ? `--img:url('${src}');` : '') + st); }
    }
    el.setAttribute('data-af-pratinjau', '');
  });
  const base = doc.createElement('base'); base.href = site().url || ''; base.target = '_blank';
  doc.head.prepend(base);
  const st = doc.createElement('style');
  st.textContent = '.reveal{opacity:1!important;transform:none!important}[data-af-pratinjau]{outline:4px solid #F5B50A!important;outline-offset:-4px;box-shadow:0 0 0 6px rgba(245,181,10,.35)!important}';
  doc.head.appendChild(st);
  const sc = doc.createElement('script');
  sc.textContent = "addEventListener('load',function(){setTimeout(function(){var f=" + JSON.stringify(fokusBagian || '').replace(/</g, '\\u003c') +
    ",t=null,a=document.querySelectorAll('[data-af-bagian]');for(var i=0;i<a.length;i++)if(a[i].getAttribute('data-af-bagian')===f)t=a[i];t=t||document.querySelector('[data-af-pratinjau]');if(t)t.scrollIntoView({block:'start'});},300);});";
  doc.body.appendChild(sc);
  return '<!DOCTYPE html>\n' + doc.documentElement.outerHTML;
}
function pratinjau(bagian, semua) {
  const n = S.pending.size;
  const m = openModal(`
<div class="modal-h"><div class="grow"><h2>Pratinjau ${esc(site().singkat)}${bagian ? ' — ' + esc(bagian) : ''}</h2>
  <small class="muted">${n ? `Ini tampilan website <b>setelah</b> ${n} perubahan diterbitkan. Bagian yang berubah diberi garis kuning.` : 'Belum ada perubahan — ini tampilan website saat ini.'}</small></div>
  <div class="seg"><button class="on" data-w="pc">${ICON.pc}Komputer</button><button data-w="hp">${ICON.hp}HP</button></div>
  <button class="btn sm ghost" data-close>${ICON.x}</button></div>
<div class="modal-b prev-b"><div class="prev-frame" id="pfw"><iframe id="pf" sandbox="allow-scripts" title="Pratinjau website"></iframe></div></div>
<div class="modal-f"><div class="grow">Tautan di dalam pratinjau dinonaktifkan.</div>
  <button class="btn" data-close>Tutup</button>
  ${n ? '<button class="btn primary" id="pvPub">Terbitkan sekarang</button>' : ''}</div>`, 'full');
  $('#pf', m).srcdoc = buatPratinjau(bagian);
  $$('.seg button', m).forEach(b => b.onclick = () => { $$('.seg button', m).forEach(x => x.classList.toggle('on', x === b)); $('#pfw', m).classList.toggle('hp', b.dataset.w === 'hp'); });
  if ($('#pvPub', m)) $('#pvPub', m).onclick = () => { closeModal(); terbitkan(); };
}

/* ---------- TERBITKAN ---------- */
async function terbitkan() {
  if (!adaPending()) return;
  const s = site(), edits = [], uploads = [];
  S.pending.forEach((p, id) => {
    const slot = S.peta.slots.get(id); if (!slot) return;
    const e = { id };
    if (p.foto) {
      const path = `foto/${slug(slot.sec.nama)}/${today()}-${slug(p.judul ?? slot.judul ?? id)}-${uid()}.${p.foto.ext}`;
      uploads.push({ path, foto: p.foto }); e.foto = path;
    } else if (p.pakai) { e.foto = p.pakai; e.pakaiLagi = true; }
    else if (p.kosong) e.kosong = true;
    for (const k of ['judul', 'k', 'k2']) if (typeof p[k] === 'string') e[k] = p[k];
    edits.push(e);
  });
  const bagian = [...new Set(edits.map(e => S.peta.slots.get(e.id).sec.nama))];
  const nFoto = edits.filter(e => e.foto).length, nKos = edits.filter(e => e.kosong).length, nTeks = edits.filter(e => 'judul' in e || 'k' in e || 'k2' in e).length;
  const bag = [nFoto && `ganti ${nFoto} foto`, nKos && `kosongkan ${nKos} foto`, nTeks && `ubah ${nTeks} teks`].filter(Boolean).join(', ');
  const message = `Dashboard: ${bag} (${bagian.join(', ')})`.slice(0, 120);
  busy(true, 'Menerbitkan…', '');
  try {
    const files = [];
    for (let i = 0; i < uploads.length; i++) {
      step(`Mengunggah foto ${i + 1} dari ${uploads.length}…`);
      const r = await api('blob?' + qs(), { body: '{"content":"' + uploads[i].foto.b64 + '","encoding":"base64"}' });
      files.push({ path: uploads[i].path, sha: r.sha });
    }
    step('Menyimpan ke website…');
    const r = await api('simpan?' + qs(), { body: { message, edits, files } });
    uploads.forEach(u => S.localPrev.set(s.id + '|' + u.path, u.foto.url));
    setHtml(r.html); S.pending.clear(); S.files = null; S.riwayat = null;
    busy(false); renderNav(); render();
    const link = r.commit ? ` <a href="${esc(r.commit)}" target="_blank" rel="noopener">Lihat perubahan</a>` : '';
    const hapus = r.terhapus && r.terhapus.length ? ` ${r.terhapus.length} foto lama dihapus.` : '';
    toast(`<b>Terbit.</b> Website diperbarui dalam ±1–2 menit.${hapus}${link}`, 'ok', 7000);
  } catch (e) {
    busy(false);
    if (e.status !== 401) toast('<b>Gagal menerbitkan.</b> ' + esc(e.message) + ' Perubahan Anda masih tersimpan di daftar.', 'bad', 9000);
  }
}

/* ---------- PILIH FOTO DARI REPO ---------- */
function daftarTakTerpakai() {
  const dipakai = semuaSrc(S.html);
  return S.files.files.filter(f => !f.kunci && !dipakai.has(f.rel) && !S.html.includes(f.rel));
}
async function pilihDariRepo(rasio) {
  if (!S.files) {
    busy(true, 'Membaca foto di repo…');
    try { S.files = await api('files?' + qs()); } catch (e) { busy(false); toast(esc(e.message), 'bad'); return null; }
    busy(false);
  }
  const list = daftarTakTerpakai();
  return new Promise(res => {
    const d = document.createElement('div'); d.className = 'modal'; d.style.zIndex = 55;
    d.innerHTML = `<div class="modal-box xl"><div class="modal-h"><div class="grow"><h2>Pakai foto dari repo</h2><small class="muted">Foto yang sudah ada di repo tapi tidak sedang tampil di halaman.</small></div><button class="btn sm ghost" data-x>${ICON.x}</button></div>
  <div class="modal-b">${list.length ? `<div class="grid">${list.map(f => `
    <button class="slot" data-p="${esc(f.rel)}"><div class="slot-th" style="aspect-ratio:${esc(rasio)}"><img src="${esc(imgUrl(f.rel))}" alt="" loading="lazy"></div>
    <div class="slot-tx"><b>${esc(f.rel.split('/').pop())}</b><small>${esc(f.rel.split('/').slice(0, -1).join('/'))}</small></div></button>`).join('')}</div>`
        : emptyBox(ICON.img, 'Tidak ada foto tersedia', 'Semua foto di repo sedang dipakai. Gunakan <b>Unggah foto baru</b>.')}</div></div>`;
    const tutup = v => { d.remove(); res(v); };
    d.querySelector('[data-x]').onclick = () => tutup(null);
    d.addEventListener('mousedown', e => { if (e.target === d) tutup(null); });
    d.querySelectorAll('[data-p]').forEach(b => b.onclick = () => tutup(b.dataset.p));
    document.body.appendChild(d);
  });
}

/* ---------- FOTO TIDAK TERPAKAI ---------- */
async function renderFile(v) {
  if (!S.files) {
    v.innerHTML = '<div class="loading"><div class="spin"></div>Membaca daftar file di repo…</div>';
    const s = site();
    try { const r = await api('files?' + qs()); if (s !== site()) return; S.files = r; }
    catch (e) { if (s === site() && S.tab === 'file') v.innerHTML = emptyBox(ICON.warn, 'Daftar file tidak bisa dibaca', esc(e.message)); return; }
    if (S.tab !== 'file') return;
  }
  const unused = daftarTakTerpakai();
  const bisa = f => S.sesi.utama || f.rel.startsWith('foto/');
  const total = unused.reduce((a, f) => a + f.size, 0);
  [...S.selFile].forEach(p => { if (!unused.some(f => f.rel === p && bisa(f))) S.selFile.delete(p); });
  const nSel = S.selFile.size;
  v.innerHTML = `
<div class="panel" style="margin-bottom:16px"><h3>Foto yang tidak dipakai di halaman</h3>
  <p class="d" style="margin:0">Daftar foto di repo yang tidak muncul di halaman website, termasuk foto yang Anda <b>kosongkan</b> dari posisinya. Foto di sini bisa dipasang lagi lewat tombol <b>Pakai foto dari repo</b> saat mengubah posisi, atau dihapus agar repo lebih ringan. Logo &amp; ikon tidak pernah ditampilkan di sini.${S.sesi.utama ? '' : ' Akun Anda hanya bisa menghapus foto yang diunggah lewat dashboard (folder <code class="i">foto/</code>).'}</p></div>
${unused.length ? `
<div class="bar"><b>${unused.length} foto · ${fmtKB(total)}</b><div class="grow"></div>
  ${nSel ? `<button class="btn sm" id="fNone">Batal pilih</button><button class="btn sm danger" id="fDel">${ICON.trash}Hapus ${nSel} foto</button>` : `<button class="btn sm" id="fAll">Pilih semua</button>`}
  <button class="btn sm" id="fRe">Muat ulang daftar</button></div>
${S.files.truncated ? '<p class="badge warn" style="margin-bottom:12px">Repo sangat besar, sebagian file mungkin tidak tercantum.</p>' : ''}
<div class="grid">${unused.map(f => `
  <div class="card ${S.selFile.has(f.rel) ? 'sel' : ''}">
    ${bisa(f) ? `<button class="chk" data-sel="${esc(f.rel)}" aria-label="Pilih">${ICON.check}</button>` : ''}
    <div class="th" data-zoom="${esc(imgUrl(f.rel))}" data-cap="${esc(f.rel)}"><img src="${esc(imgUrl(f.rel))}" alt="" loading="lazy"></div>
    <div class="bd"><b title="${esc(f.rel)}">${esc(f.rel.split('/').pop())}</b><small>${esc(f.rel.split('/').slice(0, -1).join('/'))} · ${fmtKB(f.size)}</small></div>
  </div>`).join('')}</div>` : emptyBox(ICON.check, 'Semua foto di repo sedang dipakai', 'Tidak ada foto lama yang perlu dibersihkan.', '<button class="btn sm" id="fRe">Muat ulang daftar</button>')}`;
  $$('[data-zoom]', v).forEach(el => el.onclick = () => lightbox(el.dataset.zoom, el.dataset.cap));
  $('#fRe').onclick = () => { S.files = null; render(); };
  $$('[data-sel]', v).forEach(c => c.onclick = () => { const p = c.dataset.sel; S.selFile.has(p) ? S.selFile.delete(p) : S.selFile.add(p); render(); });
  if ($('#fAll')) $('#fAll').onclick = () => { unused.filter(bisa).forEach(f => S.selFile.add(f.rel)); render(); };
  if ($('#fNone')) $('#fNone').onclick = () => { S.selFile.clear(); render(); };
  if ($('#fDel')) $('#fDel').onclick = () => {
    const paths = [...S.selFile];
    confirmBox({
      title: `Hapus ${paths.length} foto dari repo?`, ok: 'Hapus', danger: true,
      body: `<div class="confirm-thumbs">${paths.slice(0, 12).map(p => `<img src="${esc(imgUrl(p))}" alt="">`).join('')}${paths.length > 12 ? `<span class="muted">+${paths.length - 12} lagi</span>` : ''}</div><p style="margin:0">Foto-foto ini tidak dipakai di halaman. Setelah dihapus masih bisa dikembalikan dari riwayat GitHub bila perlu.</p>`,
      onOk: async () => {
        busy(true, 'Menghapus foto…');
        try { const r = await api('hapus?' + qs(), { body: { paths } }); setHtml(r.html); S.files = null; S.riwayat = null; S.selFile.clear(); busy(false); render(); toast(`<b>${paths.length} foto dihapus.</b>`, 'ok'); }
        catch (e) { busy(false); if (e.status !== 401) toast('<b>Gagal menghapus.</b> ' + esc(e.message), 'bad', 8000); }
      }
    });
  };
}

/* ---------- RIWAYAT LOGIN ---------- */
const AKSI = {
  'login': ['Login berhasil', 'ok'], 'gagal': ['Login gagal', 'bad'], 'keluar': ['Keluar', ''],
  'keluar-otomatis': ['Keluar otomatis', ''], 'terbit': ['Menerbitkan perubahan', 'info'], 'hapus': ['Menghapus foto', 'warn'],
  'pengguna': ['Kelola pengguna', 'info'], 'ganti-password': ['Ganti password', '']
};
const KELOMPOK = { semua: () => true, login: a => a === 'login' || a.startsWith('keluar'), gagal: a => a === 'gagal', ubah: a => a === 'terbit' || a === 'hapus', akun: a => a === 'pengguna' || a === 'ganti-password' };
function waktuRelatif(t) {
  const d = (Date.now() - t) / 1000;
  if (d < 60) return 'baru saja';
  if (d < 3600) return Math.floor(d / 60) + ' menit lalu';
  if (d < 86400) return Math.floor(d / 3600) + ' jam lalu';
  if (d < 7 * 86400) return Math.floor(d / 86400) + ' hari lalu';
  return new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}
async function muatRiwayat(lanjut) {
  const q = lanjut && S.riwayat && S.riwayat.cursor ? '?cursor=' + encodeURIComponent(S.riwayat.cursor) : '';
  const r = await api('riwayat' + q);
  if (lanjut && S.riwayat) { S.riwayat.entries = S.riwayat.entries.concat(r.entries); S.riwayat.cursor = r.cursor; }
  else { const pr = S.rwPref || {}; S.riwayat = { ...r, filter: pr.filter || 'semua', akun: pr.akun || '' }; }
}
async function renderRiwayat(v) {
  if (!S.riwayat) {
    v.innerHTML = '<div class="loading"><div class="spin"></div>Membaca riwayat…</div>';
    try { await muatRiwayat(false); } catch (e) { if (S.tab === 'riwayat' && e.status !== 401) v.innerHTML = emptyBox(ICON.warn, 'Riwayat tidak bisa dibaca', esc(e.message)); return; }
    if (S.tab !== 'riwayat') return;
  }
  const R = S.riwayat;
  if (!R.aktif) {
    v.innerHTML = emptyBox(ICON.warn, 'Riwayat login belum diaktifkan',
      S.sesi.utama ? 'Buat penyimpanan KV bernama <b>alfalah-riwayat</b> di Cloudflare (Storage &amp; Databases → KV), lalu isi ID-nya di <code class="i">wrangler.jsonc</code> repo dashboard dan push. Langkah lengkap ada di README.' : 'Hubungi admin utama untuk mengaktifkan fitur ini.');
    return;
  }
  const minggu = Date.now() - 7 * 86400e3;
  const e7 = R.entries.filter(e => e.w >= minggu);
  const nLogin = e7.filter(e => e.a === 'login').length, nGagal = e7.filter(e => e.a === 'gagal').length;
  const akunAktif = [...new Set(e7.filter(e => e.a === 'login').map(e => e.u))];
  const semuaAkun = [...new Set(R.entries.map(e => e.u))].sort();
  const list = R.entries.filter(e => KELOMPOK[R.filter](e.a) && (!R.akun || e.u === R.akun));
  v.innerHTML = `
<div class="rw-stats">
  <div class="rw-stat"><small>Login berhasil · 7 hari</small><b>${nLogin}</b></div>
  <div class="rw-stat ${nGagal ? 'bad' : ''}"><small>Login gagal · 7 hari</small><b>${nGagal}</b></div>
  <div class="rw-stat"><small>Akun aktif · 7 hari</small><b>${akunAktif.length}</b><span>${esc(akunAktif.slice(0, 4).join(', '))}${akunAktif.length > 4 ? '…' : ''}</span></div>
</div>
${nGagal >= 5 ? `<p class="pm-note" style="margin:0 0 14px">Ada ${nGagal} percobaan login gagal dalam 7 hari terakhir. Jika bukan dari admin Anda, ganti password akun yang dicoba dan pertimbangkan username yang tidak mudah ditebak.</p>` : ''}
<div class="bar">
  <div class="chips">${[['semua', 'Semua'], ['login', 'Login & keluar'], ['gagal', 'Login gagal'], ['ubah', 'Perubahan foto'], ['akun', 'Akun']].map(([k, t]) => `<button class="chip ${R.filter === k ? 'on' : ''}" data-f="${k}">${t}</button>`).join('')}</div>
  <div class="grow"></div>
  ${R.utama && semuaAkun.length > 1 ? `<select class="in" id="rwAkun" style="width:auto;padding:7px 10px"><option value="">Semua akun</option>${semuaAkun.map(u => `<option ${R.akun === u ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select>` : ''}
  <button class="btn sm" id="rwRe">Muat ulang</button>
</div>
${list.length ? `<div class="tbl-wrap"><table class="files rw kartu-hp"><thead><tr><th>Waktu</th><th>Akun</th><th>Aktivitas</th><th class="hide-m">Perangkat</th><th class="hide-m">Lokasi${R.utama ? ' / IP' : ''}</th></tr></thead><tbody>
  ${list.map(e => {
    const [nm, cls] = AKSI[e.a] || [e.a, '']; const site = e.s && S.sites.find(x => x.id === e.s);
    return `<tr>
    <td title="${esc(new Date(e.w).toLocaleString('id-ID'))}"><b class="rw-t">${esc(waktuRelatif(e.w))}</b><small class="muted">${esc(new Date(e.w).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</small></td>
    <td><b>${esc(e.u)}</b></td>
    <td><span class="badge ${cls}">${esc(nm)}</span>${site ? ` <small class="muted">${esc(site.singkat)}</small>` : ''}${e.k ? `<small class="muted rw-k">${esc(e.k)}</small>` : ''}</td>
    <td class="hide-m">${esc(e.ua || '—')}</td>
    <td class="hide-m">${esc(e.l || '—')}${R.utama && e.ip ? `<small class="muted rw-k">${esc(e.ip)}</small>` : ''}</td>
  </tr>`;
  }).join('')}
</tbody></table></div>` : emptyBox(ICON.check, 'Belum ada catatan', 'Belum ada aktivitas yang cocok dengan filter ini.')}
${R.cursor ? '<div style="text-align:center;margin-top:16px"><button class="btn" id="rwMore">Muat lebih banyak</button></div>' : ''}
<p class="muted" style="font-size:12px;margin:14px 0 0">${R.utama ? 'Admin utama melihat aktivitas semua akun.' : 'Anda hanya melihat aktivitas akun Anda sendiri.'} Catatan disimpan ${R.hari || 180} hari, lalu terhapus otomatis.</p>`;
  $$('[data-f]', v).forEach(c => c.onclick = () => { R.filter = c.dataset.f; S.rwPref = { filter: R.filter, akun: R.akun }; render(); });
  if ($('#rwAkun')) $('#rwAkun').onchange = e => { R.akun = e.target.value; S.rwPref = { filter: R.filter, akun: R.akun }; render(); };
  $('#rwRe').onclick = () => { S.rwPref = { filter: R.filter, akun: R.akun }; S.riwayat = null; render(); };
  if ($('#rwMore')) $('#rwMore').onclick = async () => { busy(true, 'Memuat…'); try { await muatRiwayat(true); } catch (e) { toast(esc(e.message), 'bad'); } busy(false); render(); };
}

/* ---------- PENGATURAN ---------- */
function renderAtur(v) {
  const U = S.ukuran;
  v.innerHTML = `
<div class="panel"><h3>Ukuran foto</h3>
  <p class="d">Foto diperkecil otomatis sebelum diunggah agar website cepat dibuka, termasuk di HP. Pengaturan ini hanya berlaku di perangkat ini.</p>
  <div class="row">
    <div class="field"><label class="f">Lebar maks. foto biasa (px)</label><input class="in" type="number" id="lgW" min="600" max="4000" step="100" value="${U.lebarGaleri}"></div>
    <div class="field"><label class="f">Lebar maks. foto utama/hero (px)</label><input class="in" type="number" id="lbW" min="800" max="4000" step="100" value="${U.lebarBanner}"></div>
    <div class="field"><label class="f" id="kqL">Kualitas (${Math.round(U.kualitas * 100)}%)</label><input type="range" id="kq" min="0.5" max="0.95" step="0.01" value="${U.kualitas}" style="width:100%;accent-color:var(--site)"></div>
  </div>
  <button class="btn" id="saveImg">Simpan ukuran foto</button>
</div>
<div class="panel"><h3>Akun</h3>
  <p class="d">Masuk sebagai <b>${esc(S.sesi.user)}</b>${S.sesi.utama ? ' (admin utama)' : ''}. Akses ke: ${S.sites.map(s => esc(s.singkat)).join(', ')}.</p>
  <p class="d" style="margin-bottom:0">${S.sesi.utama
      ? 'Akun dan password dikelola lewat menu <a href="#pengguna">Kelola Pengguna</a>. Secret <code class="i">ADMINS</code> di Cloudflare hanya dipakai sebagai kunci darurat bila semua Admin Utama tidak bisa masuk. Token GitHub tetap disimpan sebagai secret di Cloudflare.'
      : 'Ganti password lewat menu <a href="#password">Ganti Password</a>. Untuk menambah akses website, hubungi Admin Utama.'}</p>
</div>
<div class="panel"><h3>Website yang dikelola</h3>
  <div class="tbl-wrap"><table class="files"><thead><tr><th>Website</th><th>Repo GitHub</th><th class="hide-m">Alamat</th></tr></thead><tbody>
  ${S.sites.map(s => `<tr><td><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${esc(s.w1)};margin-right:6px"></span>${esc(s.nama)}</td><td class="p">${esc(s.owner)}/${esc(s.repo)} · ${esc(s.branch)}</td><td class="hide-m">${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.url.replace(/^https?:\/\//, ''))}</a>` : '—'}</td></tr>`).join('')}
  </tbody></table></div>
</div>`;
  $('#kq').oninput = e => { $('#kqL').textContent = `Kualitas (${Math.round(e.target.value * 100)}%)`; };
  $('#saveImg').onclick = () => {
    U.lebarGaleri = Math.min(4000, Math.max(600, +$('#lgW').value || 1600));
    U.lebarBanner = Math.min(4000, Math.max(800, +$('#lbW').value || 1920));
    U.kualitas = +$('#kq').value;
    try { localStorage.setItem(KEY_UKURAN, JSON.stringify(U)); } catch (e) { }
    toast('Ukuran foto disimpan.', 'ok');
  };
}

/* ---------- BERANDA ---------- */
function renderBeranda(v) {
  const nPend = S.pending.size, sPend = S.loadedId && S.sites.find(s => s.id === S.loadedId);
  v.innerHTML = `
  <section class="grid-statistik" aria-label="Ringkasan">
    <div class="stat"><span class="ikon">${ikon('web')}</span><div><small>Website yang Anda kelola</small><b>${S.sites.length}</b></div></div>
    <div class="stat ${nPend ? 'kuning' : 'hijau'}"><span class="ikon">${ikon('foto')}</span><div><small>Perubahan belum terbit</small><b>${nPend}</b>${nPend && sPend ? `<small><a href="#situs/${esc(sPend.id)}">${esc(sPend.singkat)} → terbitkan</a></small>` : ''}</div></div>
    <div class="stat"><span class="ikon">${ikon(S.sesi.utama ? 'users' : 'kunci')}</span><div><small>Peran Anda</small><b style="font-size:18px">${S.sesi.utama ? 'Admin Utama' : 'Operator'}</b></div></div>
  </section>
  <div class="grid-dua">
    <section class="kartu" aria-labelledby="jWeb">
      <div class="kartu-kepala"><h2 id="jWeb">Website Anda</h2></div>
      <div class="web-list">${S.sites.map(s => `
        <div class="web">
          <span class="warna" style="background:${esc(s.w1)}">${esc(s.singkat.slice(0, 3))}</span>
          <div class="grow"><b>${esc(s.nama)}</b><small>${esc((s.url || '').replace(/^https?:\/\//, '').replace(/\/$/, '') || s.owner + '/' + s.repo)}</small></div>
          <div class="aksi">
            <a class="btn sm primary" href="#situs/${esc(s.id)}">${ikon('foto', 16)}Atur foto</a>
            ${s.url ? `<a class="btn sm" href="${esc(s.url)}" target="_blank" rel="noopener">${IKON_BUKA}Buka</a>` : ''}
          </div>
        </div>`).join('') || '<p class="muted">Akun ini belum diberi akses website. Hubungi Admin Utama.</p>'}
      </div>
    </section>
    <section class="kartu" aria-labelledby="jAkt">
      <div class="kartu-kepala"><h2 id="jAkt">Aktivitas terakhir</h2><a href="#riwayat">Lihat semua</a></div>
      <div id="berAkt"><div class="loading"><div class="spin"></div></div></div>
    </section>
  </div>`;
  (async () => {
    try { if (!S.riwayat) await muatRiwayat(false); } catch (e) { if (S.tab === 'beranda' && e.status !== 401) $('#berAkt').innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
    if (S.tab !== 'beranda') return;
    const list = (S.riwayat.entries || []).slice(0, 6);
    $('#berAkt').innerHTML = list.length ? list.map(e => {
      const [nm, cls] = AKSI[e.a] || [e.a, '']; const st = e.s && S.sites.find(x => x.id === e.s);
      return `<div class="akt"><i class="dot ${cls}"></i><div class="grow"><b>${esc(e.u)}</b> · ${esc(nm)}${st ? ` · ${esc(st.singkat)}` : ''}${e.k ? `<small>${esc(e.k)}</small>` : ''}<small>${esc(waktuRelatif(e.w))}${e.ua ? ' · ' + esc(e.ua) : ''}</small></div></div>`;
    }).join('') : '<p class="muted">Belum ada aktivitas.</p>';
  })();
}

/* ---------- KELOLA PENGGUNA (Admin Utama) ---------- */
async function renderPengguna(v) {
  if (!S.pengguna) {
    v.innerHTML = '<div class="loading"><div class="spin"></div>Membaca daftar pengguna…</div>';
    try { S.pengguna = await api('pengguna'); } catch (e) { if (S.tab === 'pengguna' && e.status !== 401) v.innerHTML = emptyBox(ICON.warn, 'Daftar pengguna tidak bisa dibaca', esc(e.message)); return; }
    if (S.tab !== 'pengguna') return;
  }
  const P = S.pengguna, namaWeb = id => (P.sites.find(s => s.id === id) || {}).singkat || id;
  const nAktif = P.akun.filter(a => a.aktif).length;
  v.innerHTML = `
  <section class="grid-statistik" aria-label="Ringkasan pengguna">
    <div class="stat"><span class="ikon">${ikon('users')}</span><div><small>Total akun</small><b>${P.akun.length}</b></div></div>
    <div class="stat hijau"><span class="ikon">${ikon('kunci')}</span><div><small>Akun aktif</small><b>${nAktif}</b></div></div>
    <div class="stat kuning"><span class="ikon">${ikon('riwayat')}</span><div><small>Belum ganti password sementara</small><b>${P.akun.filter(a => a.wajibGanti && a.aktif).length}</b></div></div>
  </section>
  <div class="tbl-wrap"><table class="files kartu-hp"><thead><tr><th>Pengguna</th><th>Peran</th><th>Website</th><th>Status</th><th>Login terakhir</th><th></th></tr></thead><tbody>
  ${P.akun.map(a => `
    <tr class="${a.aktif ? '' : 'nonaktif'}">
      <td><div class="user-cell"><span class="avatar" aria-hidden="true">${esc(inisial(a.nama))}</span><div><b>${esc(a.nama)}${a.user === S.sesi.user ? ' <small class="muted" style="display:inline">(Anda)</small>' : ''}</b><small>@${esc(a.user)}</small></div></div></td>
      <td><span class="badge ${a.peran === 'utama' ? 'info' : ''}">${a.peran === 'utama' ? 'Admin Utama' : 'Operator'}</span></td>
      <td>${a.peran === 'utama' ? '<small class="muted">Semua website</small>' : a.situs.map(id => `<span class="badge">${esc(namaWeb(id))}</span>`).join(' ')}</td>
      <td>${!a.aktif ? '<span class="badge bad">Nonaktif</span>' : a.wajibGanti ? '<span class="badge warn">Menunggu ganti password</span>' : '<span class="badge ok">Aktif</span>'}</td>
      <td>${a.loginTerakhir ? `<b class="rw-t">${esc(waktuRelatif(a.loginTerakhir))}</b><small class="muted">${esc(a.perangkat || '')}</small>` : '<small class="muted">Belum pernah</small>'}</td>
      <td><div class="chips" style="justify-content:flex-end">
        <button class="btn sm" data-ubah="${esc(a.user)}">${ikon('edit', 16)}Ubah</button>
        ${a.user !== S.sesi.user ? `<button class="btn sm" data-reset="${esc(a.user)}">${ikon('kunci', 16)}Reset password</button>` : ''}
      </div></td>
    </tr>`).join('')}
  </tbody></table></div>
  <p class="bantu" style="margin-top:12px">Pengguna yang keluar dari tim sebaiknya <b>dinonaktifkan</b>, bukan dihapus, agar riwayatnya tetap tercatat. Perubahan peran dan website langsung berlaku; akun yang dinonaktifkan langsung keluar dari semua perangkat (paling lama ±1 menit).</p>`;
  $$('[data-ubah]', v).forEach(b => b.onclick = () => formPengguna(P.akun.find(a => a.user === b.dataset.ubah)));
  $$('[data-reset]', v).forEach(b => b.onclick = () => {
    const a = P.akun.find(x => x.user === b.dataset.reset);
    confirmBox({
      title: `Reset password ${a.nama}?`, ok: 'Reset password',
      body: `<p style="margin:0">Password lama <b>@${esc(a.user)}</b> langsung tidak berlaku dan akun ini keluar dari semua perangkat. Anda akan mendapat <b>password sementara</b> untuk diberikan kepadanya; ia wajib menggantinya saat masuk.</p>`,
      onOk: async () => {
        busy(true, 'Membuat password sementara…');
        try { const r = await api('pengguna', { body: { aksi: 'reset', user: a.user } }); busy(false); simpanAkunLokal(r.akun); tampilSementara(r.akun, r.sementara, 'Password berhasil di-reset'); }
        catch (e) { busy(false); if (e.status !== 401) toast('<b>Gagal.</b> ' + esc(e.message), 'bad', 7000); }
      }
    });
  });
}
function simpanAkunLokal(a) {
  if (!S.pengguna) return;
  const i = S.pengguna.akun.findIndex(x => x.user === a.user);
  if (i >= 0) S.pengguna.akun[i] = a; else S.pengguna.akun.push(a);
  S.riwayat = null;
  if (S.tab === 'pengguna') render();
}
function formPengguna(a) {
  const baru = !a, P = S.pengguna, diri = a && a.user === S.sesi.user;
  const m = openModal(`
  <div class="modal-h"><div class="grow"><h2>${baru ? 'Tambah pengguna' : 'Ubah pengguna'}</h2><small class="muted">${baru ? 'Password sementara dibuat otomatis setelah disimpan.' : '@' + esc(a.user)}</small></div><button class="btn sm ghost" data-close aria-label="Tutup">${ICON.x}</button></div>
  <form class="modal-b" id="fpForm" autocomplete="off">
    <div class="field"><label class="f" for="fpNama">Nama lengkap</label><input class="in" id="fpNama" maxlength="60" value="${esc(a ? a.nama : '')}" placeholder="Contoh: Ahmad Fauzi"></div>
    ${baru ? `<div class="field"><label class="f" for="fpUser">Username (untuk masuk)</label><input class="in" id="fpUser" maxlength="32" autocapitalize="none" spellcheck="false" placeholder="contoh: operator.smp"><p class="bantu">Huruf kecil, angka, titik, garis bawah, atau minus. Tidak bisa diubah setelah dibuat.</p></div>` : ''}
    <div class="field"><span class="f">Peran</span>
      <div class="pilihan">
        <label><input type="radio" name="fpPeran" value="operator" ${!a || a.peran !== 'utama' ? 'checked' : ''} ${diri ? 'disabled' : ''}>Operator</label>
        <label><input type="radio" name="fpPeran" value="utama" ${a && a.peran === 'utama' ? 'checked' : ''} ${diri ? 'disabled' : ''}>Admin Utama</label>
      </div>
      <p class="bantu">Operator hanya bisa mengatur foto website yang dipilih. Admin Utama bisa semua website dan mengelola pengguna.</p>
    </div>
    <div class="field" id="fpWebWrap"><span class="f">Website yang boleh diatur</span>
      <div class="pilihan">${P.sites.map(s => `<label><input type="checkbox" name="fpWeb" value="${esc(s.id)}" ${a && a.situs.includes(s.id) ? 'checked' : ''}>${esc(s.singkat)}</label>`).join('')}</div>
    </div>
    ${baru ? '' : `<div class="field"><span class="f">Status</span>
      <div class="pilihan"><label><input type="checkbox" id="fpAktif" ${a.aktif ? 'checked' : ''} ${diri ? 'disabled' : ''}>Akun aktif (boleh masuk)</label></div>
      ${diri ? '<p class="bantu">Peran dan status akun Anda sendiri tidak bisa diubah dari sini.</p>' : ''}</div>`}
    <div class="err" id="fpErr"></div>
  </form>
  <div class="modal-f"><button class="btn" data-close>Batal</button><button class="btn primary" id="fpOk">${baru ? 'Tambah pengguna' : 'Simpan'}</button></div>`);
  const peran = () => ($('input[name="fpPeran"]:checked', m) || {}).value;
  const aturWeb = () => $('#fpWebWrap', m).classList.toggle('hidden', peran() === 'utama');
  $$('input[name="fpPeran"]', m).forEach(r => r.onchange = aturWeb); aturWeb();
  $('#fpForm', m).onsubmit = e => { e.preventDefault(); $('#fpOk', m).click(); };
  setTimeout(() => $('#fpNama', m).focus(), 50);
  $('#fpOk', m).onclick = async () => {
    const err = $('#fpErr', m); err.textContent = '';
    const data = {
      aksi: baru ? 'tambah' : 'ubah', user: baru ? $('#fpUser', m).value.trim().toLowerCase() : a.user,
      nama: $('#fpNama', m).value.trim(), peran: peran(),
      situs: $$('input[name="fpWeb"]:checked', m).map(x => x.value), aktif: baru ? true : $('#fpAktif', m).checked
    };
    if (!data.nama) { err.textContent = 'Isi nama lengkap.'; return; }
    if (baru && !data.user) { err.textContent = 'Isi username.'; return; }
    if (data.peran === 'operator' && !data.situs.length) { err.textContent = 'Pilih minimal satu website.'; return; }
    busy(true, 'Menyimpan…');
    try {
      const r = await api('pengguna', { body: data }); busy(false); closeModal(); simpanAkunLokal(r.akun);
      if (r.sementara) tampilSementara(r.akun, r.sementara, 'Pengguna ditambahkan');
      else toast('<b>Tersimpan.</b>', 'ok');
    } catch (e) { busy(false); err.textContent = e.message; }
  };
}
function tampilSementara(a, pw, judul) {
  const m = openModal(`
  <div class="modal-h"><div class="grow"><h2>${esc(judul)}</h2><small class="muted">${esc(a.nama)} · @${esc(a.user)}</small></div></div>
  <div class="modal-b">
    <p style="margin:0">Berikan data masuk ini kepada <b>${esc(a.nama)}</b>:</p>
    <p style="margin:10px 0 0">Username: <b>${esc(a.user)}</b></p>
    <div class="pw-tampil"><code id="pwSem">${esc(pw)}</code><button class="btn sm" id="pwSalin">${ikon('salin', 16)}Salin</button></div>
    <p class="pm-note" style="margin:0">Password sementara ini <b>hanya tampil sekali</b>. Saat masuk pertama kali, ${esc(a.nama)} wajib menggantinya dengan password sendiri.</p>
  </div>
  <div class="modal-f"><button class="btn primary" data-close>Sudah saya catat</button></div>`);
  $('#pwSalin', m).onclick = async () => {
    try { await navigator.clipboard.writeText(`Username: ${a.user}\nPassword sementara: ${pw}`); toast('Disalin. Kirim lewat pesan pribadi, bukan grup.', 'ok'); }
    catch (e) { toast('Tidak bisa menyalin otomatis. Catat password secara manual.', 'bad'); }
  };
}

/* ---------- GANTI PASSWORD ---------- */
function renderPassword(v) {
  const kolom = (id, label, ac) => `<div class="field"><label class="f" for="${id}">${label}</label><div class="pw-wrap"><input class="in" id="${id}" type="password" autocomplete="${ac}"><button type="button" class="pw-eye" aria-label="Perlihatkan password"></button></div></div>`;
  v.innerHTML = `
  <div class="panel" style="max-width:560px">
    <h3>Password akun @${esc(S.sesi.user)}</h3>
    <p class="d">Minimal 8 karakter, berisi huruf dan angka. Setelah diganti, perangkat lain yang memakai akun ini akan diminta masuk lagi.</p>
    <form id="pwForm">
      ${kolom('pLama', 'Password sekarang', 'current-password')}
      ${kolom('pBaru', 'Password baru', 'new-password')}
      ${kolom('pUlang', 'Ulangi password baru', 'new-password')}
      <div class="err" id="pErr"></div>
      <button class="btn primary" style="margin-top:6px">Simpan password</button>
    </form>
  </div>`;
  $$('.pw-eye', v).forEach(b => { b.innerHTML = $('#lgEye').innerHTML; b.onclick = () => { const i = b.previousElementSibling, t = i.type === 'password'; i.type = t ? 'text' : 'password'; b.classList.toggle('on', t); }; });
  $('#pwForm').onsubmit = async e => { e.preventDefault(); await kirimGantiPw($('#pLama'), $('#pBaru'), $('#pUlang'), $('#pErr')); };
}

/* ---------- BANTUAN ---------- */
function renderBantuan(v) {
  const blok = (judul, langkah) => `<div class="panel"><h3>${judul}</h3><ol style="margin:8px 0 0;padding-left:20px;color:var(--teks-2);line-height:1.7">${langkah.map(l => `<li>${l}</li>`).join('')}</ol></div>`;
  v.innerHTML = [
    blok('Mengganti foto atau teks di website', [
      'Buka menu <b>Website</b> lalu pilih websitenya (Pesantren, SMP, atau SMK).',
      'Bagian halaman tampil berurutan sama seperti di website. Ketuk foto yang ingin diganti.',
      'Pilih <b>Unggah foto baru</b> (dari kamera/galeri HP) atau <b>Pakai foto dari repo</b>. Foto otomatis diperkecil.',
      'Ubah judul/keterangan bila perlu, lalu tekan <b>Simpan ke daftar perubahan</b>.',
      'Setelah semua selesai, tekan <b>Terbitkan</b> di bilah hijau bawah. Website berubah dalam ±1–2 menit.'
    ]),
    blok('Sebelum menerbitkan', [
      'Tekan <b>Pratinjau</b> pada bilah hijau untuk melihat tampilan website setelah perubahan (bagian yang berubah diberi garis kuning).',
      'Perubahan yang belum diterbitkan hilang bila halaman ditutup, jadi terbitkan setelah selesai.',
      'Tekan <b>Batalkan semua</b> bila ingin membuang semua perubahan.'
    ]),
    blok('Foto tidak terpakai', [
      'Foto yang dikosongkan atau diganti tidak langsung hilang: foto pindah ke tab <b>Foto Tidak Terpakai</b>.',
      'Dari sana foto bisa dipasang lagi lewat <b>Pakai foto dari repo</b>, atau dihapus agar website lebih ringan.',
      'Logo dan ikon tidak pernah bisa dihapus.'
    ]),
    S.sesi.utama ? blok('Kelola pengguna (Admin Utama)', [
      'Buka <b>Kelola Pengguna</b> → <b>Tambah pengguna</b>. Isi nama, username, peran, dan website.',
      'Setelah disimpan muncul <b>password sementara</b>. Berikan secara pribadi kepada pengguna; ia wajib menggantinya saat masuk.',
      'Lupa password? Tekan <b>Reset password</b> pada akunnya untuk membuat password sementara baru.',
      'Pengguna yang keluar dari tim: tekan <b>Ubah</b> → hilangkan centang <b>Akun aktif</b>.'
    ]) : '',
    blok('Akun & keamanan', [
      'Ganti password lewat menu <b>Ganti Password</b>. Jangan memakai password yang sama dengan akun lain.',
      'Dashboard keluar otomatis setelah ' + IDLE_MIN + ' menit tidak dipakai.',
      'Lupa password? Hubungi Admin Utama untuk reset.'
    ])
  ].join('');
}

/* ---------- modal ---------- */
function openModal(html, size = '') {
  const root = $('#modalRoot'); $('#toasts').innerHTML = '';
  root.innerHTML = `<div class="modal"><div class="modal-box ${size === 'full' ? 'full' : size ? 'xl' : ''}" role="dialog" aria-modal="true">${html}</div></div>`;
  const m = root.firstChild;
  $$('[data-close]', m).forEach(b => b.onclick = closeModal);
  m.addEventListener('mousedown', e => { if (e.target === m) closeModal(); });
  return m;
}
function closeModal() { $('#modalRoot').innerHTML = ''; }
addEventListener('keydown', e => { if (e.key === 'Escape' && $('#modalRoot').firstChild && !$('.lb')) closeModal(); });
function confirmBox({ title, body, ok = 'OK', danger = false, onOk }) {
  const m = openModal(`<div class="modal-h"><h2>${esc(title)}</h2></div><div class="modal-b">${body}</div>
<div class="modal-f"><button class="btn" data-close>Batal</button><button class="btn ${danger ? 'danger solid' : 'primary'}" id="cfOk">${esc(ok)}</button></div>`);
  $('#cfOk', m).onclick = () => { closeModal(); onOk && onOk(m); };
}
addEventListener('beforeunload', e => { if (adaPending()) { e.preventDefault(); e.returnValue = ''; } });


boot();
