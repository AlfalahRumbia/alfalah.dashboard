// =====================================================================
// server-lokal.mjs — Menjalankan worker.js di komputer sendiri untuk uji
// tampilan, TANPA Cloudflare dan TANPA token GitHub.
//
//   node dev/server-lokal.mjs        → http://localhost:8787
//
// - KV (akun & riwayat) disimulasikan di memori (hilang saat dimatikan).
// - Permintaan ke GitHub dijawab dari folder website lokal
//   (../Website/alfalah.website, ../smp.alfalah, ../smk.alfalah).
//   Menerbitkan / menghapus TIDAK menulis apa pun: hanya pura-pura sukses.
// - Akun uji ada di ADMINS di bawah (hanya untuk lokal, bukan akun asli).
// =====================================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const AKAR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOKUMEN = path.resolve(AKAR, '..');
const PORT = Number(process.env.PORT || 8787);
const REPO_LOKAL = {
  // pakai worktree cabang dashboard-v2 bila ada (berisi tanda data-af-wadah)
  'AlfalahRumbia/alfalah.website': [process.env.AF_WEB_PESANTREN, path.join(DOKUMEN, 'Website', 'alfalah.website-v2'), path.join(DOKUMEN, 'Website', 'alfalah.website')].find(p => p && fs.existsSync(p)),
  'smp-alfalahrumbia/smp.alfalah': path.join(DOKUMEN, 'smp.alfalah'),
  'AlfalahRumbia/smk.alfalah': path.join(DOKUMEN, 'smk.alfalah'),
};

/* ---------- KV tiruan ---------- */
const kv = new Map();
const KV = {
  async get(k, opt) { const v = kv.get(k); if (!v) return null; const t = typeof opt === 'string' ? opt : opt && opt.type; return t === 'json' ? JSON.parse(v.value) : v.value; },
  async put(k, value, opt = {}) { kv.set(k, { value, metadata: opt.metadata }); },
  async list({ prefix = '', limit = 1000 } = {}) {
    const keys = [...kv.keys()].filter(k => k.startsWith(prefix)).sort().slice(0, limit).map(name => ({ name, metadata: kv.get(name).metadata }));
    return { keys, list_complete: true, cursor: null };
  },
};

/* ---------- aset statis ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.json': 'application/json' };
const ASSETS = {
  async fetch(req) {
    let p = decodeURIComponent(new URL(req.url).pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(AKAR, p);
    if (!f.startsWith(AKAR) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return new Response('Not found', { status: 404 });
    return new Response(fs.readFileSync(f), { headers: { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' } });
  },
};

/* ---------- GitHub tiruan (baca dari folder lokal) ---------- */
const fetchAsli = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url);
  if (url.hostname !== 'api.github.com') return fetchAsli(input, init);
  const m = url.pathname.match(/^\/repos\/([^/]+)\/([^/]+)(\/.*)?$/);
  const repo = m && REPO_LOKAL[decodeURIComponent(m[1]) + '/' + decodeURIComponent(m[2])];
  const j = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json' } });
  if (!repo || !fs.existsSync(repo)) return j({ message: 'Not Found' }, 404);
  const sisa = m[3] || '', metode = init.method || 'GET';
  if (!sisa) return j({ private: false, permissions: { push: true } });
  if (sisa.startsWith('/git/ref/')) return j({ object: { sha: 'lokal000' } });
  if (sisa.startsWith('/git/commits/') && metode === 'GET') return j({ sha: 'lokal000', tree: { sha: 'pohon000' } });
  if (sisa.startsWith('/contents/') && metode === 'GET') {
    const f = path.join(repo, decodeURIComponent(sisa.slice(10)));
    return fs.existsSync(f) ? new Response(fs.readFileSync(f, 'utf8')) : j({ message: 'Not Found' }, 404);
  }
  if (sisa.startsWith('/git/trees/') && metode === 'GET') {
    const files = [];
    const jalan = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => {
      if (e.name === '.git' || e.name === 'node_modules') return;
      const p = path.join(d, e.name);
      e.isDirectory() ? jalan(p) : files.push({ path: path.relative(repo, p).split(path.sep).join('/'), type: 'blob', size: fs.statSync(p).size });
    });
    jalan(repo);
    return j({ truncated: false, tree: files });
  }
  // semua penulisan: pura-pura sukses, tidak menyentuh file
  console.log('[github tiruan] ' + metode + ' ' + sisa + ' (tidak ditulis)');
  const sha = [...crypto.getRandomValues(new Uint8Array(20))].map(b => b.toString(16).padStart(2, '0')).join('');
  return j({ sha, html_url: null, object: { sha } }, 201);
};

const worker = (await import(pathToFileURL(path.join(AKAR, 'worker.js')).href)).default;
const env = {
  ASSETS, RIWAYAT: KV,
  SESSION_SECRET: 'rahasia-lokal-hanya-untuk-uji-0123456789',
  GH_TOKEN: 'token-tiruan', GH_TOKEN_SMP: 'token-tiruan',
  // akun uji lokal (bukan akun asli)
  ADMINS: JSON.stringify([{ user: 'admin.uji', pass: 'UjiLokal123', situs: '*' }, { user: 'operator.uji', pass: 'UjiLokal123', situs: ['smp'] }]),
};

http.createServer(async (rq, rs) => {
  const body = await new Promise(r => { const c = []; rq.on('data', d => c.push(d)); rq.on('end', () => r(Buffer.concat(c))); });
  const req = new Request('http://localhost:' + PORT + rq.url, { method: rq.method, headers: rq.headers, body: ['GET', 'HEAD'].includes(rq.method) ? undefined : body });
  const tunggu = [];
  const res = await worker.fetch(req, env, { waitUntil: p => tunggu.push(p) });
  rs.writeHead(res.status, Object.fromEntries(res.headers));
  rs.end(Buffer.from(await res.arrayBuffer()));
}).listen(PORT, () => console.log('Dashboard lokal: http://localhost:' + PORT + '  (akun uji: admin.uji / operator.uji, password UjiLokal123)'));
