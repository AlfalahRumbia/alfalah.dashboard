/* =====================================================================
   Worker Dashboard Foto Al-Falah Rumbia
   - Melayani dashboard (index.html) dan API /api/*
   - Token GitHub disimpan sebagai SECRET di Cloudflare, tidak pernah
     dikirim ke browser admin.

   Posisi foto ditandai langsung di index.html tiap website:
     <section data-af-bagian="Fasilitas">       → satu bagian di peta halaman
     <img data-af="fasilitas-1">                → foto yang bisa diganti
     <h4 data-af-t="fasilitas-1">               → teks judul (opsional)
     data-af-k / data-af-k2                     → teks tambahan (opsional)
     data-af-lain="foto/a.webp|foto/b.webp"     → foto tambahan dalam kotak yang sama
       (hanya di bagian ber-data-af-multi; diatur dashboard)
     <img data-af-kunci="Logo header">          → dikunci, tidak bisa diubah

   SECRET yang harus diisi di Cloudflare (Settings → Variables and Secrets):
     GH_TOKEN        token GitHub akun AlfalahRumbia (pesantren + SMK)
     GH_TOKEN_SMP    token GitHub akun smp-alfalahrumbia (SMP)
     SESSION_SECRET  teks acak panjang (min. 32 karakter)
     ADMINS          daftar akun admin (JSON), contoh:
       [{"user":"toha","pass":"PasswordKuat123","situs":"*"},
        {"user":"operator.smp","pass":"RahasiaSMP2026","situs":["smp"]},
        {"user":"operator.smk","pass":"RahasiaSMK2026","situs":["smk"]}]
     situs "*" = admin utama (semua website + boleh hapus file lama).
   ===================================================================== */

const SITES = {
  pesantren: {
    nama: 'Pondok Pesantren Al-Falah', singkat: 'Pesantren',
    owner: 'AlfalahRumbia', repo: 'alfalah.website', branch: 'main', akar: '',
    token: 'GH_TOKEN', url: 'https://alfalahrumbia.com',
    w1: '#28443F', w2: '#D4AF37'
  },
  smp: {
    nama: 'SMP Al Falah Rumbia', singkat: 'SMP',
    owner: 'smp-alfalahrumbia', repo: 'smp.alfalah', branch: 'main', akar: '',
    token: 'GH_TOKEN_SMP', url: 'https://smp-alfalahrumbia.github.io/smp.alfalah/',
    w1: '#1F4E9A', w2: '#2E9E5B'
  },
  smk: {
    nama: 'SMK Al Falah Rumbia', singkat: 'SMK',
    owner: 'AlfalahRumbia', repo: 'smk.alfalah', branch: 'main', akar: '',
    token: 'GH_TOKEN', url: 'https://alfalahrumbia.github.io/smk.alfalah/',
    w1: '#B3261E', w2: '#2E8B57'
  }
};

const HALAMAN = 'index.html';            // halaman yang dikelola di tiap repo
const SESSION_JAM = 12;
const IMG_EXT = /\.(jpe?g|png|webp|gif|avif|svg)$/i;
const NEW_FILE = /^foto\/[a-z0-9][a-z0-9-]{0,40}\/[a-z0-9][a-z0-9._-]{0,150}\.(webp|jpe?g|png|gif|avif)$/;
const SLOT_ID = /^[a-z0-9][a-z0-9-]{0,40}$/;
const LAIN_MAKS = 15;                     // foto tambahan per kotak (data-af-lain)
// File dengan nama seperti ini TIDAK PERNAH bisa dihapus/diganti lewat dashboard
const DILINDUNGI = /(logo|favicon|icon|apple-touch|og-image)/i;

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) {
      return env.ASSETS ? env.ASSETS.fetch(req) : new Response('Not found', { status: 404 });
    }
    try {
      return await route(req, env, url, ctx);
    } catch (e) {
      return json({ error: e.message || 'Terjadi kesalahan di server.' }, e.status || 500);
    }
  }
};

/* ---------------- router ---------------- */
async function route(req, env, url, ctx) {
  const p = url.pathname, m = req.method;
  const log = data => catat(env, ctx, req, data);
  if (p === '/api/login' && m === 'POST') return login(req, env, log);

  const sesi = await auth(req, env);
  if (p === '/api/me' && m === 'GET') return json(profil(sesi));
  if (p === '/api/logout' && m === 'POST') { const b = await req.json().catch(() => ({})); log({ u: sesi.u, a: b.otomatis ? 'keluar-otomatis' : 'keluar' }); return json({ ok: true }); }
  if (p === '/api/password' && m === 'POST') return gantiPassword(req, env, sesi, log);
  // password sementara wajib diganti dulu sebelum fitur lain bisa dipakai
  if (sesi.wajibGanti) throw err(403, 'Ganti password sementara Anda terlebih dahulu.');
  if (p === '/api/riwayat' && m === 'GET') return getRiwayat(env, sesi, url);
  if (p === '/api/pengguna' && m === 'GET') {
    if (sesi.s !== '*') throw err(403, 'Hanya Admin Utama yang bisa mengelola pengguna.');
    return json({ akun: await daftarPengguna(env), sites: Object.entries(SITES).map(([id, s]) => ({ id, nama: s.nama, singkat: s.singkat })) });
  }
  if (p === '/api/pengguna' && m === 'POST') return kelolaPengguna(req, env, sesi, log);

  const id = url.searchParams.get('site') || '';
  const site = SITES[id];
  if (!site) throw err(400, 'Website tidak dikenal.');
  if (!boleh(sesi, id)) throw err(403, 'Akun Anda tidak punya akses ke website ini.');

  if (p === '/api/page' && m === 'GET') return getPage(env, site);
  if (p === '/api/blob' && m === 'POST') return putBlob(req, env, site);
  if (p === '/api/simpan' && m === 'POST') return catatHasil(await simpan(req, env, site, sesi), log, sesi, id, 'terbit');
  throw err(404, 'Alamat API tidak ditemukan.');
}

/* ---------------- akun pengguna ----------------
   Akun disimpan di KV (binding RIWAYAT) dengan kunci "akun:<username>".
   Password TIDAK disimpan; yang disimpan hash PBKDF2-SHA256 + salt acak.
   Secret ADMINS sekarang hanya KUNCI DARURAT:
     - akun di ADMINS yang belum ada di KV otomatis dipindah ke KV saat
       pertama kali login (password-nya ikut di-hash);
     - bila password KV lupa / akun terkunci, login dengan password di
       ADMINS tetap bisa dan memulihkan akses akun itu.                     */
const USER_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/;
const PBKDF2_ITER = 100000;   // batas maksimum PBKDF2 di Cloudflare Workers
const PW_MIN = 8;

function akunDarurat(env) {
  if (!env.ADMINS) return [];
  try { const a = JSON.parse(env.ADMINS); return Array.isArray(a) ? a : []; } catch (e) { return []; }
}
function secret(env) {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 16) throw err(500, 'Secret SESSION_SECRET belum diisi (minimal 16 karakter).');
  return env.SESSION_SECRET;
}
function wajibKV(env) {
  if (!env.RIWAYAT) throw err(500, 'Penyimpanan KV (binding RIWAYAT) belum terpasang. Lihat README langkah 9.');
}
const normSitus = s => s === '*' ? [] : Array.isArray(s) ? [...new Set(s.filter(x => SITES[x]))] : [];
async function bacaAkun(env, user) {
  if (!env.RIWAYAT || !USER_RE.test(user)) return null;
  return env.RIWAYAT.get('akun:' + user, { type: 'json', cacheTtl: 60 });
}
async function tulisAkun(env, a) { await env.RIWAYAT.put('akun:' + a.user, JSON.stringify(a)); }
async function buatHash(pass, saltB64) {
  const salt = saltB64 ? Uint8Array.from(atob(saltB64), c => c.charCodeAt(0)) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', te.encode(pass), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ITER }, key, 256);
  return { salt: btoa(String.fromCharCode(...salt)), hash: btoa(String.fromCharCode(...new Uint8Array(bits))), iter: PBKDF2_ITER };
}
async function cocokPw(pass, akun) {
  if (!akun || !akun.hash || !akun.salt) { await buatHash(pass); return false; } // waktu proses tetap sama
  const h = await buatHash(pass, akun.salt);
  return samaRahasia(h.hash, akun.hash);
}
function passwordSementara() {
  const abjad = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const r = crypto.getRandomValues(new Uint8Array(10));
  const s = [...r].map(b => abjad[b % abjad.length]).join('');
  return s.slice(0, 5) + '-' + s.slice(5);
}
function cekPasswordBaru(baru) {
  if (typeof baru !== 'string' || baru.length < PW_MIN) throw err(400, `Password baru minimal ${PW_MIN} karakter.`);
  if (baru.length > 200) throw err(400, 'Password terlalu panjang.');
  if (!/[a-zA-Z]/.test(baru) || !/[0-9]/.test(baru)) throw err(400, 'Password baru harus berisi huruf dan angka.');
}
/* akun → data sesi yang dipakai seluruh kode di bawah (s = '*' atau daftar situs) */
const keSesi = (a, exp) => ({ u: a.user, nama: a.nama || a.user, s: a.peran === 'utama' ? '*' : normSitus(a.situs), exp, wajibGanti: !!a.wajibGanti });
const publik = a => ({ user: a.user, nama: a.nama || a.user, peran: a.peran, situs: a.peran === 'utama' ? [] : normSitus(a.situs), aktif: a.aktif !== false, wajibGanti: !!a.wajibGanti, dibuat: a.dibuat || null, loginTerakhir: a.loginTerakhir || null, perangkat: a.perangkat || '' });

async function login(req, env, log) {
  wajibKV(env);
  const body = await req.json().catch(() => ({}));
  const user = String(body.user || '').trim().toLowerCase();
  const pass = String(body.pass || '');
  const akun = await bacaAkun(env, user);
  const darurat = akunDarurat(env).find(a => String(a.user || '').toLowerCase() === user);
  let ok = akun ? await cocokPw(pass, akun) : false, lewatDarurat = false;
  if (!ok && darurat && await samaRahasia(pass, String(darurat.pass || ''))) { ok = true; lewatDarurat = true; }
  if (!akun && !darurat) await cocokPw(pass, null);
  if (!ok) {
    log({ u: user.slice(0, 40) || '(kosong)', a: 'gagal', k: akun || darurat ? 'Password salah' : 'Username tidak terdaftar' });
    await new Promise(r => setTimeout(r, 900)); // perlambat tebak-tebakan password
    throw err(401, 'Username atau password salah.');
  }
  let a = akun;
  if (!a) {
    // pindahkan akun dari secret ADMINS ke KV (sekali saja)
    a = { user, nama: String(darurat.nama || darurat.user || user).slice(0, 60), peran: darurat.situs === '*' ? 'utama' : 'operator', situs: normSitus(darurat.situs), aktif: true, wajibGanti: false, ver: 1, dibuat: Date.now(), ...await buatHash(pass) };
  } else if (lewatDarurat) {
    // kunci darurat: pulihkan akses akun ini sesuai isi ADMINS
    a.aktif = true;
    if (darurat.situs === '*') a.peran = 'utama'; else { a.peran = a.peran || 'operator'; a.situs = normSitus(darurat.situs); }
  }
  if (a.aktif === false) {
    log({ u: user, a: 'gagal', k: 'Akun dinonaktifkan' });
    throw err(403, 'Akun ini sudah dinonaktifkan. Hubungi Admin Utama.');
  }
  a.loginTerakhir = Date.now();
  a.perangkat = ringkasUA(req.headers.get('User-Agent') || '');
  a.ver = a.ver || 1;
  await tulisAkun(env, a);
  const exp = Date.now() + SESSION_JAM * 3600e3;
  const token = await tandatangan({ u: a.user, v: a.ver, exp }, secret(env));
  log({ u: a.user, a: 'login', k: !akun ? 'Akun dipindah dari ADMINS ke daftar pengguna' : lewatDarurat ? 'Lewat kunci darurat (ADMINS)' : '' });
  return json({ token, ...profil(keSesi(a, exp)), riwayat: true });
}
function profil(sesi) {
  const sites = Object.entries(SITES)
    .filter(([id]) => boleh(sesi, id))
    .map(([id, s]) => ({ id, nama: s.nama, singkat: s.singkat, owner: s.owner, repo: s.repo, branch: s.branch, akar: s.akar, url: s.url, w1: s.w1, w2: s.w2 }));
  return { user: sesi.u, nama: sesi.nama, utama: sesi.s === '*', exp: sesi.exp, wajibGanti: !!sesi.wajibGanti, sites };
}
const boleh = (sesi, id) => sesi.s === '*' || (Array.isArray(sesi.s) && sesi.s.includes(id));

async function auth(req, env) {
  wajibKV(env);
  const h = req.headers.get('Authorization') || '';
  const t = h.startsWith('Bearer ') ? h.slice(7) : '';
  const tk = t ? await periksa(t, secret(env)) : null;
  if (!tk || tk.exp < Date.now()) throw err(401, 'Sesi berakhir. Silakan masuk lagi.');
  // data akun dibaca ulang setiap permintaan: peran/website yang diubah
  // langsung berlaku, akun nonaktif / password di-reset langsung keluar
  const a = await bacaAkun(env, String(tk.u || ''));
  if (!a || a.aktif === false) throw err(401, 'Akun tidak aktif lagi.');
  if ((a.ver || 1) !== tk.v) throw err(401, 'Password akun ini sudah diganti. Silakan masuk lagi.');
  return { ...keSesi(a, tk.exp), akun: a };
}

/* ---------------- ganti password sendiri ---------------- */
async function gantiPassword(req, env, sesi, log) {
  const b = await req.json().catch(() => ({}));
  const a = sesi.akun;
  if (!await cocokPw(String(b.lama || ''), a)) throw err(400, 'Password lama salah.');
  cekPasswordBaru(b.baru);
  if (b.baru === b.lama) throw err(400, 'Password baru harus berbeda dari password lama.');
  Object.assign(a, await buatHash(b.baru), { wajibGanti: false, ver: (a.ver || 1) + 1 });
  await tulisAkun(env, a);
  log({ u: a.user, a: 'ganti-password' });
  const token = await tandatangan({ u: a.user, v: a.ver, exp: sesi.exp }, secret(env));
  return json({ ok: true, token, ...profil(keSesi(a, sesi.exp)) });
}

/* ---------------- kelola pengguna (khusus Admin Utama) ---------------- */
async function daftarPengguna(env) {
  const out = [];
  let cursor;
  do {
    const r = await env.RIWAYAT.list({ prefix: 'akun:', limit: 1000, cursor });
    const isi = await Promise.all(r.keys.map(k => env.RIWAYAT.get(k.name, 'json')));
    isi.filter(Boolean).forEach(a => out.push(publik(a)));
    cursor = r.list_complete ? null : r.cursor;
  } while (cursor);
  return out.sort((x, y) => (y.peran === 'utama') - (x.peran === 'utama') || x.user.localeCompare(y.user));
}
async function kelolaPengguna(req, env, sesi, log) {
  if (sesi.s !== '*') throw err(403, 'Hanya Admin Utama yang bisa mengelola pengguna.');
  const b = await req.json().catch(() => ({}));
  const aksi = b.aksi, user = String(b.user || '').trim().toLowerCase();
  if (!USER_RE.test(user)) throw err(400, 'Username 3–32 karakter: huruf kecil, angka, titik, garis bawah, atau tanda minus. Diawali huruf/angka.');
  const nama = teks(b.nama, 60) || user;
  const peran = b.peran === 'utama' ? 'utama' : 'operator';
  const situs = normSitus(b.situs);
  const lama = await bacaAkun(env, user);
  const diriSendiri = user === sesi.u;

  if (aksi === 'tambah') {
    if (lama) throw err(409, `Username "${user}" sudah dipakai.`);
    if (peran === 'operator' && !situs.length) throw err(400, 'Pilih minimal satu website untuk Operator.');
    const sementara = passwordSementara();
    const a = { user, nama, peran, situs, aktif: true, wajibGanti: true, ver: 1, dibuat: Date.now(), dibuatOleh: sesi.u, ...await buatHash(sementara) };
    await tulisAkun(env, a);
    log({ u: sesi.u, a: 'pengguna', k: `Menambah akun ${user} (${peran === 'utama' ? 'Admin Utama' : 'Operator'})` });
    return json({ ok: true, akun: publik(a), sementara });
  }
  if (!lama) throw err(404, `Akun "${user}" tidak ditemukan.`);

  if (aksi === 'ubah') {
    const aktif = b.aktif !== false;
    if (diriSendiri && (!aktif || peran !== 'utama')) throw err(400, 'Anda tidak bisa menonaktifkan atau menurunkan peran akun Anda sendiri.');
    if (peran === 'operator' && !situs.length) throw err(400, 'Pilih minimal satu website untuk Operator.');
    if (lama.peran === 'utama' && (peran !== 'utama' || !aktif)) {
      const utamaAktif = (await daftarPengguna(env)).filter(x => x.peran === 'utama' && x.aktif && x.user !== user);
      if (!utamaAktif.length) throw err(400, 'Harus ada minimal satu Admin Utama yang aktif.');
    }
    const berubah = [];
    if (lama.nama !== nama) berubah.push('nama');
    if (lama.peran !== peran) berubah.push('peran');
    if (JSON.stringify(normSitus(lama.situs)) !== JSON.stringify(situs)) berubah.push('website');
    if ((lama.aktif !== false) !== aktif) berubah.push(aktif ? 'diaktifkan' : 'dinonaktifkan');
    Object.assign(lama, { nama, peran, situs, aktif });
    if (!aktif) lama.ver = (lama.ver || 1) + 1; // keluarkan dari semua perangkat
    await tulisAkun(env, lama);
    if (berubah.length) log({ u: sesi.u, a: 'pengguna', k: `Mengubah akun ${user}: ${berubah.join(', ')}` });
    return json({ ok: true, akun: publik(lama) });
  }
  if (aksi === 'reset') {
    if (diriSendiri) throw err(400, 'Untuk akun sendiri, pakai menu Ganti Password.');
    const sementara = passwordSementara();
    Object.assign(lama, await buatHash(sementara), { wajibGanti: true, ver: (lama.ver || 1) + 1 });
    await tulisAkun(env, lama);
    log({ u: sesi.u, a: 'pengguna', k: `Reset password akun ${user}` });
    return json({ ok: true, akun: publik(lama), sementara });
  }
  throw err(400, 'Aksi tidak dikenal.');
}

const te = new TextEncoder();
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => atob(s.replace(/-/g, '+').replace(/_/g, '/'));
async function hmacKey(k) {
  return crypto.subtle.importKey('raw', te.encode(k), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
async function tandatangan(obj, k) {
  const isi = b64u(te.encode(JSON.stringify(obj)));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(k), te.encode(isi));
  return isi + '.' + b64u(sig);
}
async function periksa(token, k) {
  const [isi, sig] = token.split('.');
  if (!isi || !sig) return null;
  try {
    const raw = Uint8Array.from(unb64u(sig), c => c.charCodeAt(0));
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(k), raw, te.encode(isi));
    return ok ? JSON.parse(new TextDecoder().decode(Uint8Array.from(unb64u(isi), c => c.charCodeAt(0)))) : null;
  } catch (e) { return null; }
}
async function samaRahasia(a, b) {
  const [x, y] = await Promise.all([a, b].map(s => crypto.subtle.digest('SHA-256', te.encode(s))));
  const A = new Uint8Array(x), B = new Uint8Array(y);
  let d = 0;
  for (let i = 0; i < A.length; i++) d |= A[i] ^ B[i];
  return d === 0;
}

/* ---------------- GitHub ---------------- */
const full = (site, rel) => (site.akar ? site.akar.replace(/^\/+|\/+$/g, '') + '/' : '') + rel.replace(/^\/+/, '');
const encPath = p => p.split('/').map(encodeURIComponent).join('/');
const repoPath = s => `/repos/${encodeURIComponent(s.owner)}/${encodeURIComponent(s.repo)}`;

async function gh(env, site, path, init = {}) {
  const token = env[site.token];
  if (!token) throw err(500, `Secret ${site.token} belum diisi di Cloudflare.`);
  const headers = {
    'Authorization': 'Bearer ' + token,
    'Accept': init.accept || 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'alfalah-dashboard-worker'
  };
  if (init.body) headers['Content-Type'] = 'application/json';
  const r = await fetch('https://api.github.com' + path, {
    method: init.method || 'GET', headers,
    body: init.body == null ? undefined : (typeof init.body === 'string' || init.body instanceof ArrayBuffer ? init.body : JSON.stringify(init.body))
  });
  if (!r.ok) {
    let m = r.statusText;
    try { m = (await r.json()).message || m; } catch (e) { }
    throw err(r.status === 401 ? 502 : r.status, ghPesan(r.status, m, site), r.status);
  }
  if (r.status === 204) return null;
  return init.raw ? r.text() : r.json();
}
function ghPesan(st, m, site) {
  if (st === 401) return `Token GitHub untuk ${site.singkat} tidak valid atau kedaluwarsa (secret ${site.token}). Hubungi admin utama.`;
  if (st === 403 && /rate limit/i.test(m)) return 'Batas permintaan GitHub tercapai. Coba lagi beberapa menit lagi.';
  if (st === 403) return `Token ${site.token} tidak punya izin menulis ke repo ${site.repo} (butuh Contents: Read and write).`;
  if (st === 404) return `Repo ${site.owner}/${site.repo} atau branch ${site.branch} tidak ditemukan, atau token belum diberi akses.`;
  if (st === 409) return 'Repo masih kosong atau sedang berubah. Coba lagi.';
  if (st === 422) return 'GitHub menolak perubahan: ' + m;
  return `GitHub: ${m} (${st})`;
}

async function bacaHtml(env, site, ref) {
  return gh(env, site, `${repoPath(site)}/contents/${encPath(full(site, HALAMAN))}?ref=${encodeURIComponent(ref)}`, { accept: 'application/vnd.github.raw+json', raw: true });
}

async function getPage(env, site) {
  const info = await gh(env, site, repoPath(site));
  const ref = await gh(env, site, `${repoPath(site)}/git/ref/heads/${encodeURIComponent(site.branch)}`);
  const html = await bacaHtml(env, site, ref.object.sha);
  return json({ html, commit: ref.object.sha, repo: { private: !!info.private, push: !!(info.permissions && info.permissions.push) } });
}


/* Unggah 1 foto. Isi permintaan diteruskan apa adanya (tanpa diurai) ke GitHub
   ({"content":"<base64>","encoding":"base64"}) supaya Worker hemat CPU. */
async function putBlob(req, env, site) {
  const len = +req.headers.get('Content-Length') || 0;
  if (len > 30 * 1024 * 1024) throw err(413, 'Foto terlalu besar.');
  const r = await gh(env, site, `${repoPath(site)}/git/blobs`, { method: 'POST', body: await req.arrayBuffer() });
  return json({ sha: r.sha });
}

/* Simpan perubahan foto/teks per posisi. Perubahan diterapkan ke index.html
   versi TERBARU di GitHub, jadi suntingan lain di file itu tidak tertimpa. */
async function simpan(req, env, site, sesi) {
  const b = await req.json().catch(() => null);
  if (b && !Array.isArray(b.edits)) b.edits = [];
  const susunan = b && Array.isArray(b.susunan) ? b.susunan : [];
  if (!b || (!b.edits.length && !susunan.length)) throw err(400, 'Tidak ada perubahan untuk disimpan.');
  if (b.edits.length > 100 || susunan.length > 20) throw err(400, 'Terlalu banyak perubahan sekaligus (maks. 100).');
  for (const s of susunan) {
    if (!s || !SLOT_ID.test(s.wadah) || !Array.isArray(s.ids) || s.ids.length > 60 || !s.ids.every(i => SLOT_ID.test(i))) throw err(400, 'Susunan foto tidak valid.');
  }
  const files = Array.isArray(b.files) ? b.files : [];
  for (const f of files) {
    if (!f || !NEW_FILE.test(f.path) || !/^[0-9a-f]{40}$/.test(f.sha)) throw err(400, 'Nama file foto tidak diizinkan: ' + (f && f.path));
  }
  const fotoBaru = new Set(files.map(f => f.path));
  for (const e of b.edits) {
    if (!e || !SLOT_ID.test(e.id)) throw err(400, 'Posisi foto tidak valid.');
    if (e.foto != null && !fotoBaru.has(e.foto) && !(typeof e.foto === 'string' && e.pakaiLagi)) throw err(400, 'Foto untuk posisi ' + e.id + ' belum diunggah.');
    if (e.foto != null && e.pakaiLagi && (!amanPath(e.foto) || !IMG_EXT.test(e.foto) || DILINDUNGI.test(e.foto))) throw err(400, 'Foto tidak valid: ' + e.foto);
    if (e.foto != null && e.kosong) throw err(400, 'Posisi ' + e.id + ' tidak bisa diganti dan dikosongkan sekaligus.');
    if (e.lain != null) {
      if (!Array.isArray(e.lain) || e.lain.length > LAIN_MAKS) throw err(400, 'Daftar foto lain untuk posisi ' + e.id + ' tidak valid (maks. ' + LAIN_MAKS + ').');
      for (const p of e.lain) {
        if (typeof p !== 'string' || p.includes('|') || (!fotoBaru.has(p) && (!amanPath(p) || !IMG_EXT.test(p) || DILINDUNGI.test(p)))) throw err(400, 'Foto tidak valid: ' + p);
      }
    }
  }
  const pesan = String(b.message || 'Dashboard: perbarui foto').slice(0, 120) + ` — oleh ${sesi.u}`;

  return commitHtml(env, site, pesan, html => {
    const lama = [];
    let h = html;
    // 1) tambah / hapus / urutkan foto di wadah (data-af-wadah)
    for (const s of susunan) {
      const r = susunWadah(h, s.wadah, s.ids, lama);
      h = r.html;
      for (const id of r.baru) {
        const e = b.edits.find(x => x.id === id);
        if (!e || e.foto == null) throw err(400, 'Foto baru (' + id + ') belum dipilih.');
      }
    }
    // 2) ganti foto & teks per posisi
    for (const e of b.edits) {
      if (e.foto != null) h = setFoto(h, e.id, e.foto, lama);
      if (e.kosong === true) h = kosongkanFoto(h, e.id, lama);
      if (Array.isArray(e.lain)) h = setLain(h, e.id, e.lain, lama);
      if (typeof e.judul === 'string') { h = setTeks(h, 'data-af-t', e.id, teks(e.judul, 150)); h = setAlt(h, e.id, teks(e.judul, 150)); }
      if (typeof e.k === 'string') h = setTeks(h, 'data-af-k', e.id, teks(e.k, 300));
      if (typeof e.k2 === 'string') h = setTeks(h, 'data-af-k2', e.id, teks(e.k2, 150));
    }
    // foto lama yang sudah tidak dipakai ikut dihapus (kecuali logo / file lama untuk operator)
    const dels = [...new Set(lama.map(srcKePath).filter(Boolean))].filter(p => !dipakai(h, p) && bolehHapus(p, sesi, h));
    return { html: h, files, dels };
  });
}


async function commitHtml(env, site, pesan, ubah) {
  const R = repoPath(site), br = encodeURIComponent(site.branch);
  for (let coba = 0; coba < 2; coba++) {
    const ref = await gh(env, site, `${R}/git/ref/heads/${br}`);
    const head = await gh(env, site, `${R}/git/commits/${ref.object.sha}`);
    const html = await bacaHtml(env, site, ref.object.sha);
    const r = ubah(html);
    const entri = r.files.map(f => ({ path: full(site, f.path), mode: '100644', type: 'blob', sha: f.sha }));
    if (r.html != null) entri.push({ path: full(site, HALAMAN), mode: '100644', type: 'blob', content: r.html });
    const hapus = r.dels.map(d => ({ path: full(site, d), mode: '100644', type: 'blob', sha: null }));
    let tree;
    try {
      tree = await gh(env, site, `${R}/git/trees`, { method: 'POST', body: { base_tree: head.tree.sha, tree: entri.concat(hapus) } });
    } catch (e) {
      if (e.gh === 422 && hapus.length && !r.wajibHapus) tree = await gh(env, site, `${R}/git/trees`, { method: 'POST', body: { base_tree: head.tree.sha, tree: entri } });
      else throw e.gh === 422 && r.wajibHapus ? err(404, 'Sebagian file sudah tidak ada di repo. Muat ulang daftar.') : e;
    }
    const c = await gh(env, site, `${R}/git/commits`, { method: 'POST', body: { message: pesan, tree: tree.sha, parents: [ref.object.sha] } });
    try {
      await gh(env, site, `${R}/git/refs/heads/${br}`, { method: 'PATCH', body: { sha: c.sha } });
      return json({ ok: true, commit: c.html_url || null, html: r.html != null ? r.html : html, terhapus: r.dels, pesan: pesan.replace(/ — oleh .*$/, '').replace(/^Dashboard: /, '') });
    } catch (e) {
      if (e.gh !== 422 || coba) throw e; // ada perubahan lain bersamaan → ulangi sekali
    }
  }
}

/* ---------------- penyuntingan HTML per posisi ---------------- */
const escHtml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = s => escHtml(s).replace(/"/g, '&quot;');
const unEnt = s => String(s).replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

function cariSatu(html, re, apa) {
  const all = [...html.matchAll(re)];
  if (all.length !== 1) throw err(409, `Posisi "${apa}" tidak ditemukan (atau ganda) di ${HALAMAN}. Muat ulang dashboard; jika tetap, tanda data-af di HTML perlu diperiksa.`);
  return all[0];
}
function getAttr(tag, name) {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'));
  return m ? unEnt(m[1] != null ? m[1] : m[2]) : null;
}
function setAttr(tag, name, valEsc) {
  const re = new RegExp(`(\\s${name}\\s*=\\s*)(?:"[^"]*"|'[^']*')`, 'i');
  if (re.test(tag)) return tag.replace(re, (_, a) => `${a}"${valEsc}"`);
  return tag.replace(/\s*(\/?)>$/, (_, sl) => ` ${name}="${valEsc}"${sl}>`);
}
function delAttr(tag, name) { return tag.replace(new RegExp(`\\s${name}\\s*=\\s*(?:"[^"]*"|'[^']*')`, 'i'), ''); }

function setFoto(html, id, path, lama) {
  const m = cariSatu(html, new RegExp(`<([a-zA-Z][\\w-]*)\\b[^>]*?\\sdata-af="${id}"[^>]*>`, 'g'), id);
  let tag = m[0];
  if (/data-af-kunci/.test(tag)) throw err(403, 'Posisi ini dikunci.');
  if (m[1].toLowerCase() === 'img') {
    const old = getAttr(tag, 'src'); if (old) lama.push(old);
    tag = delAttr(delAttr(setAttr(tag, 'src', escAttr(path)), 'srcset'), 'data-af-kosong');
  } else {
    const style = getAttr(tag, 'style') || '';
    const u = style.match(/--img\s*:\s*url\(\s*(['"]?)([^'")]+)\1\s*\)/);
    if (u) lama.push(u[2]);
    const sisa = style.replace(/--img\s*:\s*url\([^)]*\)\s*;?/g, '').trim().replace(/^;+/, '');
    tag = setAttr(tag, 'style', escAttr(`--img:url('${path}')` + (sisa ? ';' + sisa : '')));
  }
  return html.slice(0, m.index) + tag + html.slice(m.index + m[0].length);
}
const GIF_KOSONG = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
/* src / url foto pada tag pembuka elemen bertanda data-af */
function fotoDariTag(tag) {
  if (/^<img\b/i.test(tag)) return getAttr(tag, 'src');
  const u = (getAttr(tag, 'style') || '').match(/--img\s*:\s*url\(\s*(['"]?)([^'")]+)\1\s*\)/);
  return u ? u[2] : null;
}

/* ---------- wadah foto: tambah / hapus / urutkan ----------
   <div class="fas-grid" data-af-wadah="fasilitas" data-af-maks="12">
     <figure>…<img data-af="fasilitas-1">…</figure>   ← satu "anak" = satu foto
   Foto baru = salinan anak terakhir dengan id baru (data-af, -t, -k, -k2). */
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
function cariWadah(html, nama) {
  const m = cariSatu(html, new RegExp(`<([a-zA-Z][\\w-]*)\\b[^>]*?\\sdata-af-wadah="${nama}"[^>]*>`, 'g'), 'wadah ' + nama);
  const isiMulai = m.index + m[0].length, anak = [];
  const TAG = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w:-]*)\b(?:[^>"']|"[^"]*"|'[^']*')*?(\/?)>/g;
  TAG.lastIndex = isiMulai;
  let depth = 0, mulai = -1, t;
  while ((t = TAG.exec(html))) {
    if (t[0].startsWith('<!--')) continue;
    const nm = t[2].toLowerCase();
    if (t[1] === '/') {
      if (depth === 0) {
        return { tag: m[0], isiMulai, isiAkhir: t.index, anak, maks: Math.min(60, +getAttr(m[0], 'data-af-maks') || 12), min: Math.max(1, +getAttr(m[0], 'data-af-min') || 1) };
      }
      depth--;
      if (depth === 0) anak.push({ a: mulai, b: t.index + t[0].length });
    } else if (t[3] === '/' || VOID.has(nm)) {
      if (depth === 0) anak.push({ a: t.index, b: t.index + t[0].length });
    } else {
      if (depth === 0) mulai = t.index;
      depth++;
    }
  }
  throw err(409, `Wadah foto "${nama}" tidak tertutup dengan benar di ${HALAMAN}.`);
}
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function susunWadah(html, nama, ids, lama) {
  const W = cariWadah(html, nama);
  if (!W.anak.length) throw err(409, `Wadah foto "${nama}" kosong; tidak ada pola untuk foto baru.`);
  const items = W.anak.map(c => {
    const s = html.slice(c.a, c.b), m = s.match(/<[a-zA-Z][\w-]*\b[^>]*?\sdata-af="([^"]+)"[^>]*>/);
    if (!m) throw err(409, `Ada isi wadah "${nama}" yang bukan foto bertanda data-af.`);
    return { s, id: m[1], tag: m[0] };
  });
  if (new Set(ids).size !== ids.length) throw err(400, 'Ada foto ganda di susunan.');
  if (ids.length < W.min) throw err(400, `Bagian ini minimal berisi ${W.min} foto.`);
  if (ids.length > W.maks) throw err(400, `Bagian ini maksimal berisi ${W.maks} foto.`);
  const ada = new Map(items.map(i => [i.id, i])), pola = items[items.length - 1], baru = [];
  const out = ids.map(id => {
    if (ada.has(id)) return ada.get(id).s;
    if (new RegExp(`\\sdata-af(?:-t|-k|-k2)?="${escRe(id)}"`).test(html) || baru.includes(id)) throw err(400, 'Nama posisi foto baru sudah dipakai: ' + id);
    baru.push(id);
    // foto baru meniru kotak terakhir, tapi tanpa foto-foto lain milik kotak itu
    return pola.s.replace(new RegExp(`(\\sdata-af(?:-t|-k|-k2)?=")${escRe(pola.id)}"`, 'g'), `$1${id}"`).replace(/\sdata-af-lain\s*=\s*(?:"[^"]*"|'[^']*')/g, '');
  });
  for (const i of items) if (!ids.includes(i.id)) { const f = fotoDariTag(i.tag); if (f) lama.push(f); lama.push(...lainDariTag(i.tag)); }
  const pemisah = W.anak.length > 1 ? html.slice(W.anak[0].b, W.anak[1].a) : '\n';
  const awal = html.slice(W.isiMulai, W.anak[0].a), akhir = html.slice(W.anak[W.anak.length - 1].b, W.isiAkhir);
  return { html: html.slice(0, W.isiMulai) + awal + out.join(pemisah) + akhir + html.slice(W.isiAkhir), baru };
}

/* foto tambahan dalam satu kotak: <img data-af="x-1" data-af-lain="a.webp|b.webp"> */
function lainDariTag(tag) { return (getAttr(tag, 'data-af-lain') || '').split('|').map(s => s.trim()).filter(Boolean); }
function setLain(html, id, list, lama) {
  const m = cariSatu(html, new RegExp(`<([a-zA-Z][\\w-]*)\\b[^>]*?\\sdata-af="${id}"[^>]*>`, 'g'), id);
  let tag = m[0];
  if (/data-af-kunci/.test(tag)) throw err(403, 'Posisi ini dikunci.');
  if (m[1].toLowerCase() !== 'img') throw err(400, 'Posisi ' + id + ' tidak bisa berisi beberapa foto.');
  const baru = [...new Set(list)];
  for (const p of lainDariTag(tag)) if (!baru.includes(p)) lama.push(p);
  tag = baru.length ? setAttr(tag, 'data-af-lain', escAttr(baru.join('|'))) : delAttr(tag, 'data-af-lain');
  return html.slice(0, m.index) + tag + html.slice(m.index + m[0].length);
}

function kosongkanFoto(html, id, lama = []) {
  const m = cariSatu(html, new RegExp(`<([a-zA-Z][\\w-]*)\\b[^>]*?\\sdata-af="${id}"[^>]*>`, 'g'), id);
  let tag = m[0];
  if (/data-af-kunci/.test(tag)) throw err(403, 'Posisi ini dikunci.');
  const f = fotoDariTag(tag); if (f) lama.push(f);
  if (m[1].toLowerCase() === 'img') {
    tag = setAttr(delAttr(setAttr(tag, 'src', GIF_KOSONG), 'srcset'), 'data-af-kosong', '');
  } else {
    const sisa = (getAttr(tag, 'style') || '').replace(/--img\s*:\s*url\([^)]*\)\s*;?/g, '').trim().replace(/^;+/, '');
    tag = sisa ? setAttr(tag, 'style', escAttr(sisa)) : delAttr(tag, 'style');
  }
  return html.slice(0, m.index) + tag + html.slice(m.index + m[0].length);
}
function setAlt(html, id, judul) {
  const all = [...html.matchAll(new RegExp(`<img\\b[^>]*?\\sdata-af="${id}"[^>]*>`, 'g'))];
  if (all.length !== 1) return html;
  const m = all[0];
  return html.slice(0, m.index) + setAttr(m[0], 'alt', escAttr(judul)) + html.slice(m.index + m[0].length);
}
function setTeks(html, attr, id, isi) {
  const m = cariSatu(html, new RegExp(`(<([a-zA-Z][\\w-]*)\\b[^>]*?\\s${attr}="${id}"[^>]*>)([^<]*)(</\\2\\s*>)`, 'g'), id + ' (teks)');
  const baru = m[1] + escHtml(isi) + m[4];
  return html.slice(0, m.index) + baru + html.slice(m.index + m[0].length);
}
function srcKePath(src) {
  let p = unEnt(String(src || '')).trim().split(/[?#]/)[0];
  if (!p || /^(https?:|data:|blob:|\/\/)/i.test(p)) return null;
  try { p = decodeURI(p); } catch (e) { }
  p = p.replace(/^\.\//, '').replace(/^\/+/, '');
  return amanPath(p) && IMG_EXT.test(p) ? p : null;
}
function dipakai(html, path) {
  return [path, escAttr(path), encodeURI(path), path.replace(/'/g, '&#39;')].some(v => html.includes(v));
}
function kunciPaths(html) {
  return [...html.matchAll(/<[a-zA-Z][\w-]*\b[^>]*\sdata-af-kunci=[^>]*>/g)].map(m => srcKePath(getAttr(m[0], 'src'))).filter(Boolean);
}
function bolehHapus(path, sesi, html) {
  if (DILINDUNGI.test(path) || kunciPaths(html).includes(path)) return false;
  return sesi.s === '*' || path.startsWith('foto/');
}

function amanPath(p) {
  return typeof p === 'string' && p.length > 0 && p.length < 400 && !p.startsWith('/') && !p.split('/').some(s => s === '..' || s === '.' || s === '') && !/[\u0000-\u001f\\]/.test(p);
}
function teks(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max); }

/* ---------------- riwayat login & aktivitas (Cloudflare KV) ----------------
   Binding KV bernama RIWAYAT (lihat wrangler.jsonc). Tanpa binding, fitur
   riwayat nonaktif dan dashboard tetap berjalan normal.
   Setiap catatan disimpan di metadata kunci, berlaku 180 hari.                */
const RIWAYAT_HARI = 180;
function catat(env, ctx, req, d) {
  if (!env.RIWAYAT) return;
  const cf = req.cf || {};
  const e = {
    w: Date.now(), u: String(d.u || '').slice(0, 40), a: d.a,
    s: d.s ? String(d.s).slice(0, 20) : undefined,
    k: d.k ? String(d.k).slice(0, 160) : undefined,
    ip: (req.headers.get('CF-Connecting-IP') || '').slice(0, 45),
    l: [cf.city, cf.region, cf.country].filter(Boolean).join(', ').slice(0, 80),
    ua: ringkasUA(req.headers.get('User-Agent') || '')
  };
  const key = 'log:' + String(9e15 - e.w).padStart(16, '0') + ':' + Math.random().toString(36).slice(2, 8);
  const tugas = env.RIWAYAT.put(key, '', { metadata: e, expirationTtl: RIWAYAT_HARI * 86400 }).catch(() => { });
  if (ctx && ctx.waitUntil) ctx.waitUntil(tugas);
}
async function catatHasil(res, log, sesi, situs, aksi) {
  try { const j = await res.clone().json(); if (j && j.ok) log({ u: sesi.u, a: aksi, s: situs, k: j.pesan || '' }); } catch (e) { }
  return res;
}
function ringkasUA(ua) {
  const b = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
    : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser lain';
  const o = /Android/.test(ua) ? 'Android' : /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : '';
  return o ? `${b} · ${o}` : b;
}
async function getRiwayat(env, sesi, url) {
  if (!env.RIWAYAT) return json({ aktif: false, entries: [] });
  const cursor = url.searchParams.get('cursor') || undefined;
  const r = await env.RIWAYAT.list({ prefix: 'log:', limit: 500, cursor });
  let entries = r.keys.map(k => k.metadata).filter(Boolean);
  if (sesi.s !== '*') entries = entries.filter(e => String(e.u).toLowerCase() === String(sesi.u).toLowerCase()).map(e => ({ ...e, ip: undefined }));
  return json({ aktif: true, utama: sesi.s === '*', entries, cursor: r.list_complete ? null : r.cursor, hari: RIWAYAT_HARI });
}

/* ---------------- util ---------------- */
function err(status, message, ghStatus) { const e = new Error(message); e.status = status; if (ghStatus) e.gh = ghStatus; return e; }
function json(o, status = 200) {
  return new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
}