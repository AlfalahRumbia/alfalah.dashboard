/* =====================================================================
   Worker Dashboard Foto Al-Falah Rumbia
   - Melayani dashboard (index.html) dan API /api/*
   - Token GitHub disimpan sebagai SECRET di Cloudflare, tidak pernah
     dikirim ke browser admin.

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

const PATH_DATA = 'data/galeri.json';
const SESSION_JAM = 12;
const IMG_EXT = /\.(jpe?g|png|webp|gif|avif|svg)$/i;
const NEW_FILE = /^foto\/(banner|galeri)\/[a-z0-9][a-z0-9._-]{0,150}\.(webp|jpe?g|png|gif|avif|svg)$/;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) {
      return env.ASSETS ? env.ASSETS.fetch(req) : new Response('Not found', { status: 404 });
    }
    try {
      return await route(req, env, url);
    } catch (e) {
      return json({ error: e.message || 'Terjadi kesalahan di server.' }, e.status || 500);
    }
  }
};

/* ---------------- router ---------------- */
async function route(req, env, url) {
  const p = url.pathname, m = req.method;
  if (p === '/api/login' && m === 'POST') return login(req, env);

  const sesi = await auth(req, env);
  if (p === '/api/me' && m === 'GET') return json(profil(sesi));

  const id = url.searchParams.get('site') || '';
  const site = SITES[id];
  if (!site) throw err(400, 'Website tidak dikenal.');
  if (!boleh(sesi, id)) throw err(403, 'Akun Anda tidak punya akses ke website ini.');

  if (p === '/api/data' && m === 'GET') return getData(env, site);
  if (p === '/api/files' && m === 'GET') return getFiles(env, site);
  if (p === '/api/blob' && m === 'POST') return putBlob(req, env, site);
  if (p === '/api/commit' && m === 'POST') return doCommit(req, env, site, sesi);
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
async function login(req, env) {
  const body = await req.json().catch(() => ({}));
  const user = String(body.user || '').trim().toLowerCase();
  const pass = String(body.pass || '');
  const akun = akunList(env).find(a => String(a.user || '').toLowerCase() === user);
  const ok = akun ? await samaRahasia(pass, String(akun.pass || '')) : await samaRahasia(pass, 'x'.repeat(24));
  if (!akun || !ok) {
    await new Promise(r => setTimeout(r, 900)); // perlambat tebak-tebakan password
    throw err(401, 'Username atau password salah.');
  }
  const situs = akun.situs === '*' ? '*' : (Array.isArray(akun.situs) ? akun.situs.filter(s => SITES[s]) : []);
  const sesi = { u: akun.user, s: situs, exp: Date.now() + SESSION_JAM * 3600e3 };
  const token = await tandatangan(sesi, secret(env));
  return json({ token, ...profil(sesi) });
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
    try { m = (await r.json()).message || m; } catch (e) {}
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

async function getData(env, site) {
  const info = await gh(env, site, repoPath(site));
  let data;
  try {
    const txt = await gh(env, site, `${repoPath(site)}/contents/${encPath(full(site, PATH_DATA))}?ref=${encodeURIComponent(site.branch)}`, { accept: 'application/vnd.github.raw+json', raw: true });
    data = JSON.parse(txt);
  } catch (e) {
    if (e.gh === 404) data = { banner: [], galeri: [], baru: true };
    else if (e instanceof SyntaxError) throw err(500, 'File data/galeri.json rusak (bukan JSON yang valid).');
    else throw e;
  }
  return json({
    data: { banner: Array.isArray(data.banner) ? data.banner : [], galeri: Array.isArray(data.galeri) ? data.galeri : [], diperbarui: data.diperbarui || null, baru: !!data.baru },
    repo: { private: !!info.private, push: !!(info.permissions && info.permissions.push) }
  });
}

async function getFiles(env, site) {
  const t = await gh(env, site, `${repoPath(site)}/git/trees/${encodeURIComponent(site.branch)}?recursive=1`);
  const a = site.akar ? site.akar.replace(/^\/+|\/+$/g, '') + '/' : '';
  const files = t.tree
    .filter(x => x.type === 'blob' && IMG_EXT.test(x.path) && (!a || x.path.startsWith(a)))
    .map(x => ({ rel: a ? x.path.slice(a.length) : x.path, size: x.size || 0 }));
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

async function doCommit(req, env, site, sesi) {
  const b = await req.json().catch(() => null);
  if (!b) throw err(400, 'Data tidak valid.');
  const files = Array.isArray(b.files) ? b.files : [];
  const dels = [...new Set(Array.isArray(b.dels) ? b.dels : [])];
  for (const f of files) {
    if (!f || !NEW_FILE.test(f.path) || !/^[0-9a-f]{40}$/.test(f.sha)) throw err(400, 'Nama file foto tidak diizinkan: ' + (f && f.path));
  }
  for (const d of dels) {
    if (!amanPath(d) || !IMG_EXT.test(d)) throw err(400, 'File ini tidak boleh dihapus: ' + d);
    if (!d.startsWith('foto/') && sesi.s !== '*') throw err(403, 'Hanya admin utama yang boleh menghapus file lama di luar folder foto/.');
  }
  const data = bersihkanData(b.data);
  data.diperbarui = new Date().toISOString();
  const pesan = String(b.message || 'Dashboard: perbarui foto').slice(0, 120) + ` — oleh ${sesi.u}`;

  const isiData = JSON.stringify(data, null, 2) + '\n';
  const entri = files.map(f => ({ path: full(site, f.path), mode: '100644', type: 'blob', sha: f.sha }))
    .concat([{ path: full(site, PATH_DATA), mode: '100644', type: 'blob', content: isiData }]);
  const hapus = dels.map(d => ({ path: full(site, d), mode: '100644', type: 'blob', sha: null }));

  const R = repoPath(site), br = encodeURIComponent(site.branch);
  for (let coba = 0; coba < 2; coba++) {
    const ref = await gh(env, site, `${R}/git/ref/heads/${br}`);
    const head = await gh(env, site, `${R}/git/commits/${ref.object.sha}`);
    let tree;
    try {
      tree = await gh(env, site, `${R}/git/trees`, { method: 'POST', body: { base_tree: head.tree.sha, tree: entri.concat(hapus) } });
    } catch (e) {
      if (e.gh === 422 && hapus.length) tree = await gh(env, site, `${R}/git/trees`, { method: 'POST', body: { base_tree: head.tree.sha, tree: entri } });
      else throw e;
    }
    const c = await gh(env, site, `${R}/git/commits`, { method: 'POST', body: { message: pesan, tree: tree.sha, parents: [ref.object.sha] } });
    try {
      await gh(env, site, `${R}/git/refs/heads/${br}`, { method: 'PATCH', body: { sha: c.sha } });
      return json({ ok: true, commit: c.html_url || null, data });
    } catch (e) {
      if (e.gh !== 422 || coba) throw e; // ada perubahan lain bersamaan → ulangi sekali
    }
  }
}

function amanPath(p) {
  return typeof p === 'string' && p.length > 0 && p.length < 400 && !p.startsWith('/') && !p.split('/').some(s => s === '..' || s === '.' || s === '') && !/[\u0000-\u001f\\]/.test(p);
}
function teks(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max); }
function bersihkanData(d) {
  if (!d || typeof d !== 'object') throw err(400, 'Data galeri tidak valid.');
  const item = (x, jenis) => {
    if (!x || !amanPath(x.src) || !IMG_EXT.test(x.src)) throw err(400, 'Alamat foto tidak valid: ' + (x && x.src));
    const o = { id: teks(x.id, 40) || Math.random().toString(36).slice(2, 10), src: x.src, judul: teks(x.judul, 150), ket: teks(x.ket, 300) };
    if (jenis === 'banner') {
      const l = teks(x.link, 300);
      o.link = /^(javascript|data|vbscript):/i.test(l) ? '' : l;
    } else {
      o.kategori = teks(x.kategori, 60);
      o.tanggal = /^\d{4}-\d{2}-\d{2}$/.test(x.tanggal || '') ? x.tanggal : new Date().toISOString().slice(0, 10);
    }
    return o;
  };
  const banner = (Array.isArray(d.banner) ? d.banner : []).slice(0, 30).map(x => item(x, 'banner'));
  const galeri = (Array.isArray(d.galeri) ? d.galeri : []).slice(0, 3000).map(x => item(x, 'galeri'));
  return { banner, galeri };
}

/* ---------------- util ---------------- */
function err(status, message, ghStatus) { const e = new Error(message); e.status = status; if (ghStatus) e.gh = ghStatus; return e; }
function json(o, status = 200) {
  return new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
}
