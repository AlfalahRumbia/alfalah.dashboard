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
  if (p === '/api/riwayat' && m === 'GET') return getRiwayat(env, sesi, url);

  const id = url.searchParams.get('site') || '';
  const site = SITES[id];
  if (!site) throw err(400, 'Website tidak dikenal.');
  if (!boleh(sesi, id)) throw err(403, 'Akun Anda tidak punya akses ke website ini.');

  if (p === '/api/page' && m === 'GET') return getPage(env, site);
  if (p === '/api/files' && m === 'GET') return getFiles(env, site);
  if (p === '/api/blob' && m === 'POST') return putBlob(req, env, site);
  if (p === '/api/simpan' && m === 'POST') return catatHasil(await simpan(req, env, site, sesi), log, sesi, id, 'terbit');
  if (p === '/api/hapus' && m === 'POST') return catatHasil(await hapusFile(req, env, site, sesi), log, sesi, id, 'hapus');
  throw err(404, 'Alamat API tidak ditemukan.');
}

/* ---------------- login & sesi ---------------- */
function akunList(env) {
  if (!env.ADMINS) throw err(500, 'Secret ADMINS belum diisi di Cloudflare.');
  try {
    const a = JSON.parse(env.ADMINS);
    if (!Array.isArray(a)) throw 0;
    return a;
  } catch (e) {
    throw err(500, 'Secret ADMINS bukan JSON yang valid. Periksa tanda kutip dan koma.');
  }
}
function secret(env) {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 16) throw err(500, 'Secret SESSION_SECRET belum diisi (minimal 16 karakter).');
  return env.SESSION_SECRET;
}
async function login(req, env, log) {
  const body = await req.json().catch(() => ({}));
  const user = String(body.user || '').trim().toLowerCase();
  const pass = String(body.pass || '');
  const akun = akunList(env).find(a => String(a.user || '').toLowerCase() === user);
  const ok = akun ? await samaRahasia(pass, String(akun.pass || '')) : await samaRahasia(pass, 'x'.repeat(24));
  if (!akun || !ok) {
    log({ u: user.slice(0, 40) || '(kosong)', a: 'gagal', k: akun ? 'Password salah' : 'Username tidak terdaftar' });
    await new Promise(r => setTimeout(r, 900)); // perlambat tebak-tebakan password
    throw err(401, 'Username atau password salah.');
  }
  const situs = akun.situs === '*' ? '*' : (Array.isArray(akun.situs) ? akun.situs.filter(s => SITES[s]) : []);
  const sesi = { u: akun.user, s: situs, exp: Date.now() + SESSION_JAM * 3600e3 };
  const token = await tandatangan(sesi, secret(env));
  log({ u: akun.user, a: 'login' });
  return json({ token, ...profil(sesi), riwayat: !!env.RIWAYAT });
}
function profil(sesi) {
  const sites = Object.entries(SITES)
    .filter(([id]) => boleh(sesi, id))
    .map(([id, s]) => ({ id, nama: s.nama, singkat: s.singkat, owner: s.owner, repo: s.repo, branch: s.branch, akar: s.akar, url: s.url, w1: s.w1, w2: s.w2 }));
  return { user: sesi.u, utama: sesi.s === '*', exp: sesi.exp, sites };
}
const boleh = (sesi, id) => sesi.s === '*' || (Array.isArray(sesi.s) && sesi.s.includes(id));

async function auth(req, env) {
  const h = req.headers.get('Authorization') || '';
  const t = h.startsWith('Bearer ') ? h.slice(7) : '';
  const sesi = t ? await periksa(t, secret(env)) : null;
  if (!sesi || sesi.exp < Date.now()) throw err(401, 'Sesi berakhir. Silakan masuk lagi.');
  // akun yang sudah dihapus dari ADMINS langsung tidak bisa dipakai
  if (!akunList(env).some(a => String(a.user || '').toLowerCase() === String(sesi.u).toLowerCase())) throw err(401, 'Akun tidak aktif lagi.');
  return sesi;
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

async function getFiles(env, site) {
  const t = await gh(env, site, `${repoPath(site)}/git/trees/${encodeURIComponent(site.branch)}?recursive=1`);
  const a = site.akar ? site.akar.replace(/^\/+|\/+$/g, '') + '/' : '';
  const files = t.tree
    .filter(x => x.type === 'blob' && IMG_EXT.test(x.path) && (!a || x.path.startsWith(a)))
    .map(x => { const rel = a ? x.path.slice(a.length) : x.path; return { rel, size: x.size || 0, kunci: DILINDUNGI.test(rel) }; });
  return json({ truncated: !!t.truncated, files });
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
  if (!b || !Array.isArray(b.edits) || !b.edits.length) throw err(400, 'Tidak ada perubahan untuk disimpan.');
  if (b.edits.length > 100) throw err(400, 'Terlalu banyak perubahan sekaligus (maks. 100).');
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
  }
  const pesan = String(b.message || 'Dashboard: perbarui foto').slice(0, 120) + ` — oleh ${sesi.u}`;

  return commitHtml(env, site, pesan, html => {
    const lama = [];
    let h = html;
    for (const e of b.edits) {
      if (e.foto != null) h = setFoto(h, e.id, e.foto, lama);
      if (e.kosong === true) h = kosongkanFoto(h, e.id); // foto lama TIDAK dihapus → masuk "Foto Tidak Terpakai"
      if (typeof e.judul === 'string') { h = setTeks(h, 'data-af-t', e.id, teks(e.judul, 150)); h = setAlt(h, e.id, teks(e.judul, 150)); }
      if (typeof e.k === 'string') h = setTeks(h, 'data-af-k', e.id, teks(e.k, 300));
      if (typeof e.k2 === 'string') h = setTeks(h, 'data-af-k2', e.id, teks(e.k2, 150));
    }
    // foto lama yang sudah tidak dipakai ikut dihapus (kecuali logo / file lama untuk operator)
    const dels = [...new Set(lama.map(srcKePath).filter(Boolean))].filter(p => !dipakai(h, p) && bolehHapus(p, sesi, h));
    return { html: h, files, dels };
  });
}

async function hapusFile(req, env, site, sesi) {
  const b = await req.json().catch(() => null);
  const paths = b && Array.isArray(b.paths) ? [...new Set(b.paths)] : [];
  if (!paths.length || paths.length > 200) throw err(400, 'Pilih 1–200 file.');
  for (const p of paths) if (!amanPath(p) || !IMG_EXT.test(p)) throw err(400, 'File tidak valid: ' + p);
  return commitHtml(env, site, `Dashboard: hapus ${paths.length} foto tidak terpakai — oleh ${sesi.u}`, html => {
    for (const p of paths) {
      if (dipakai(html, p)) throw err(409, 'Foto masih dipakai di halaman: ' + p);
      if (!bolehHapus(p, sesi, html)) throw err(403, DILINDUNGI.test(p) ? 'Logo/ikon dilindungi dan tidak bisa dihapus: ' + p : 'Hanya admin utama yang boleh menghapus file lama di luar folder foto/: ' + p);
    }
    return { html: null, files: [], dels: paths, wajibHapus: true };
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
function kosongkanFoto(html, id) {
  const m = cariSatu(html, new RegExp(`<([a-zA-Z][\\w-]*)\\b[^>]*?\\sdata-af="${id}"[^>]*>`, 'g'), id);
  let tag = m[0];
  if (/data-af-kunci/.test(tag)) throw err(403, 'Posisi ini dikunci.');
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