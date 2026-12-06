// Uji otomatis tambah / hapus / geser foto (data-af-wadah) memakai index.html
// asli ketiga website di folder lokal. Tidak ada yang ditulis ke GitHub.
//   node dev/uji-wadah.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const AKAR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOK = path.resolve(AKAR, '..');
const REPO = {
  'AlfalahRumbia/alfalah.website': [process.env.AF_WEB_PESANTREN, path.join(DOK, 'Website', 'alfalah.website-v2'), path.join(DOK, 'Website', 'alfalah.website')].find(p => p && fs.existsSync(p)),
  'smp-alfalahrumbia/smp.alfalah': path.join(DOK, 'smp.alfalah'),
  'AlfalahRumbia/smk.alfalah': path.join(DOK, 'smk.alfalah'),
};
let pohonTerakhir = null, htmlGanti = null; // htmlGanti: pakai HTML ini, bukan file di disk
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url);
  const m = url.pathname.match(/^\/repos\/([^/]+)\/([^/]+)(\/.*)?$/);
  const repo = m && REPO[m[1] + '/' + m[2]];
  const j = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json' } });
  if (!repo) return j({ message: 'Not Found' }, 404);
  const sisa = m[3] || '', metode = init.method || 'GET';
  if (!sisa) return j({ permissions: { push: true } });
  if (sisa.startsWith('/git/ref/')) return j({ object: { sha: 'a'.repeat(40) } });
  if (sisa.startsWith('/git/commits/') && metode === 'GET') return j({ sha: 'a'.repeat(40), tree: { sha: 'b'.repeat(40) } });
  if (sisa.startsWith('/contents/') && htmlGanti) return new Response(htmlGanti);
  if (sisa.startsWith('/contents/')) return new Response(fs.readFileSync(path.join(repo, decodeURIComponent(sisa.slice(10).split('?')[0])), 'utf8'));
  if (sisa === '/git/trees' && metode === 'POST') pohonTerakhir = JSON.parse(init.body);
  return j({ sha: 'c'.repeat(40), object: { sha: 'c'.repeat(40) } }, 201);
};

const worker = (await import(pathToFileURL(path.join(AKAR, 'worker.js')).href)).default;
const kv = new Map();
const env = {
  RIWAYAT: {
    async get(k, o) { const v = kv.get(k); if (!v) return null; return (o === 'json' || (o && o.type === 'json')) ? JSON.parse(v.value) : v.value; },
    async put(k, value, o = {}) { kv.set(k, { value, metadata: o.metadata }); },
    async list({ prefix = '' } = {}) { return { keys: [...kv.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name, metadata: kv.get(name).metadata })), list_complete: true }; }
  },
  SESSION_SECRET: 'rahasia-uji-0123456789abcdef', GH_TOKEN: 'x', GH_TOKEN_SMP: 'x',
  ADMINS: JSON.stringify([{ user: 'kepala', pass: 'Darurat123', situs: '*' }])
};
async function api(p, body, token) {
  const h = { 'Content-Type': 'application/json' }; if (token) h.Authorization = 'Bearer ' + token;
  const r = await worker.fetch(new Request('http://x/api/' + p, { method: body ? 'POST' : 'GET', headers: h, body: body ? JSON.stringify(body) : undefined }), env, { waitUntil() { } });
  return { status: r.status, j: await r.json() };
}
let gagal = 0, lulus = 0;
const cek = (nama, kondisi, info = '') => { if (kondisi) lulus++; else { gagal++; console.log('GAGAL:', nama, info); } };

/* isi wadah: daftar id data-af anak langsung, dibaca dengan DOM sederhana (regex per tag pembuka) */
function idsWadah(html, nama) {
  const a = html.indexOf(`data-af-wadah="${nama}"`); if (a < 0) return null;
  const buka = html.lastIndexOf('<', a), tag = html.slice(buka + 1).match(/^[a-z0-9]+/i)[0];
  // cari penutup yang seimbang
  const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi'); re.lastIndex = buka; let d = 0, akhir = -1, x;
  while ((x = re.exec(html))) { d += x[1] ? -1 : 1; if (!d) { akhir = x.index; break; } }
  return [...html.slice(buka, akhir).matchAll(/\sdata-af="([^"]+)"/g)].map(m => m[1]);
}
const sha = 'd'.repeat(40);
const foto = (bag, n) => ({ path: `foto/${bag}/2026-12-06-uji-${n}.webp`, sha });

const token = (await api('login', { user: 'kepala', pass: 'Darurat123' })).j.token;
cek('login', !!token);

for (const situs of ['smk', 'smp', 'pesantren']) {
  const pg = await api('page?site=' + situs, undefined, token);
  cek(situs + ': baca halaman', pg.status === 200, JSON.stringify(pg.j).slice(0, 200));
  const html = pg.j.html;
  // setiap nama posisi hanya boleh muncul sekali (termasuk di komentar/skrip), kalau tidak server menolak menyimpan
  const ganda = Object.entries([...html.matchAll(/\sdata-af(?:-t|-k|-k2)?="([^"]+)"/g)].reduce((a, m) => (a[m[0]] = (a[m[0]] || 0) + 1, a), {})).filter(([, n]) => n > 1).map(([k]) => k.trim());
  cek(situs + ': tidak ada tanda data-af ganda', !ganda.length, ganda.join(', '));
  const wadah = [...html.matchAll(/data-af-wadah="([^"]+)"/g)].map(m => m[1]);
  cek(situs + ': ada wadah', wadah.length >= 2, wadah.join());

  for (const w of wadah) {
    const asli = idsWadah(html, w);
    cek(`${situs}/${w}: wadah berisi foto`, asli && asli.length >= 2, String(asli));
    const pre = asli[0].replace(/-\d+$/, ''), idB = pre + '-99';
    // tambah 1 di depan, hapus yang kedua, balik sisanya
    const ids = [idB, asli[0], ...asli.slice(2).reverse()];
    const f = foto(w, 1);
    const r = await api('simpan?site=' + situs, {
      message: 'uji', files: [f], susunan: [{ wadah: w, ids }],
      // seperti dashboard: hanya kolom teks yang ada di pola (foto terakhir)
      edits: [Object.assign({ id: idB, foto: f.path }, ...[['t', 'judul', 'Judul Baru Uji'], ['k', 'k', 'Ket uji'], ['k2', 'k2', 'Ket2 uji']]
        .filter(([a]) => html.includes(`data-af-${a}="${asli[asli.length - 1]}"`)).map(([, k, v]) => ({ [k]: v })))]
    }, token);
    cek(`${situs}/${w}: simpan berhasil`, r.status === 200, JSON.stringify(r.j).slice(0, 300));
    if (r.status !== 200) continue;
    const h = r.j.html;
    cek(`${situs}/${w}: urutan baru benar`, JSON.stringify(idsWadah(h, w)) === JSON.stringify(ids), idsWadah(h, w) + ' vs ' + ids);
    cek(`${situs}/${w}: foto baru terpasang`, new RegExp(`data-af="${idB}"[^>]*${f.path.replace(/\./g, '\\.')}|${f.path.replace(/\./g, '\\.')}[^>]*data-af="${idB}"`).test(h));
    if (/data-af-t="/.test(html.slice(html.indexOf(`data-af-wadah="${w}"`)))) cek(`${situs}/${w}: judul baru`, h.includes(`data-af-t="${idB}">Judul Baru Uji<`) || !html.includes(`data-af-t="${asli[0]}"`));
    cek(`${situs}/${w}: posisi yang dihapus hilang`, !h.includes(`data-af="${asli[1]}"`));
    cek(`${situs}/${w}: id lama tidak tersalin ganda`, (h.match(new RegExp(`data-af="${asli[asli.length - 1]}"`, 'g')) || []).length === 1);
    cek(`${situs}/${w}: bagian lain utuh`, h.length > html.length * 0.9 && h.includes('</html>'));
    cek(`${situs}/${w}: index.html dikirim`, pohonTerakhir && pohonTerakhir.tree.some(t => t.path.endsWith('index.html')));

    // penolakan
    const tolak = async (nama, body, kode) => { const x = await api('simpan?site=' + situs, Object.assign({ message: 'uji', edits: [], files: [] }, body), token); cek(`${situs}/${w}: tolak ${nama}`, x.status === kode, x.status + ' ' + JSON.stringify(x.j)); };
    await tolak('foto baru tanpa foto', { susunan: [{ wadah: w, ids: [...asli, idB] }] }, 400);
    await tolak('ganda', { susunan: [{ wadah: w, ids: [asli[0], asli[0]] }] }, 400);
    await tolak('melebihi batas', { susunan: [{ wadah: w, ids: [...asli, ...Array.from({ length: 70 }, (_, i) => pre + '-x' + i)] }] }, 400);
    await tolak('kosong semua', { susunan: [{ wadah: w, ids: [] }] }, 400);
    const lain = wadah.find(x => x !== w), idLain = idsWadah(html, lain)[0];
    await tolak('id yang dipakai bagian lain', { files: [f], susunan: [{ wadah: w, ids: [...asli, idLain] }], edits: [{ id: idLain, foto: f.path }] }, 400);
    await tolak('wadah tidak ada', { susunan: [{ wadah: 'tidak-ada', ids: ['a-1'] }] }, 409);
  }
  // hanya mengubah urutan (tanpa edit)
  const w0 = wadah[0], a0 = idsWadah(html, w0);
  const r2 = await api('simpan?site=' + situs, { message: 'uji', susunan: [{ wadah: w0, ids: [...a0].reverse() }] }, token);
  cek(`${situs}: hanya geser`, r2.status === 200 && JSON.stringify(idsWadah(r2.j.html, w0)) === JSON.stringify([...a0].reverse()), JSON.stringify(r2.j).slice(0, 200));
}
/* ---------- beberapa foto dalam satu kotak (data-af-lain) ---------- */
{
  const situs = 'pesantren', html = (await api('page?site=' + situs, undefined, token)).j.html;
  const w = 'kegiatan', asli = idsWadah(html, w), id = asli[asli.length - 1]; // kotak terakhir = pola foto baru
  const tagDari = (h, i) => (h.match(new RegExp(`<img\\b[^>]*\\sdata-af="${i}"[^>]*>`)) || [''])[0];
  const lainDari = (h, i) => ((tagDari(h, i).match(/\sdata-af-lain="([^"]*)"/) || [])[1] || '').split('|').filter(Boolean);
  const dihapus = () => (pohonTerakhir ? pohonTerakhir.tree : []).filter(t => t.sha === null).map(t => t.path);
  const f1 = foto('lain', 1), f2 = foto('lain', 2), f3 = foto('lain', 3);
  const simpan = (body) => api('simpan?site=' + situs, Object.assign({ message: 'uji', files: [], edits: [] }, body), token);

  // A) isi 2 foto lain
  const A = await simpan({ files: [f1, f2], edits: [{ id, lain: [f1.path, f2.path] }] });
  cek('lain: simpan 2 foto', A.status === 200, JSON.stringify(A.j).slice(0, 300));
  cek('lain: urutan tersimpan', JSON.stringify(lainDari(A.j.html, id)) === JSON.stringify([f1.path, f2.path]), lainDari(A.j.html, id));
  cek('lain: file baru dikirim', pohonTerakhir.tree.filter(t => t.sha === sha).length === 2);
  const hA = A.j.html;

  htmlGanti = hA;
  // B) buang f1, tambah f3 di depan
  const B = await simpan({ files: [f3], edits: [{ id, lain: [f3.path, f2.path] }] });
  cek('lain: ubah isi', B.status === 200 && JSON.stringify(lainDari(B.j.html, id)) === JSON.stringify([f3.path, f2.path]), JSON.stringify(B.j).slice(0, 200));
  cek('lain: foto yang dibuang ikut dihapus', dihapus().includes(f1.path) && !dihapus().includes(f2.path), dihapus());
  // C) kosongkan
  const C = await simpan({ edits: [{ id, lain: [] }] });
  cek('lain: kosongkan', C.status === 200 && !/data-af-lain/.test(tagDari(C.j.html, id)));
  cek('lain: semua foto lain dihapus', dihapus().includes(f1.path) && dihapus().includes(f2.path), dihapus());
  // D) foto baru meniru kotak terakhir tanpa membawa foto lainnya
  const idB = id.replace(/-\d+$/, '') + '-98', fb = foto('lain', 9);
  const D = await simpan({ files: [fb], susunan: [{ wadah: w, ids: [...asli, idB] }], edits: [{ id: idB, foto: fb.path, judul: 'Uji' }] });
  cek('lain: kotak baru tanpa foto lain', D.status === 200 && !/data-af-lain/.test(tagDari(D.j.html, idB)) && lainDari(D.j.html, id).length === 2, JSON.stringify(D.j).slice(0, 200));
  // E) kotak dihapus → foto lainnya ikut dihapus
  const E = await simpan({ susunan: [{ wadah: w, ids: asli.slice(0, -1) }] });
  cek('lain: hapus kotak ikut hapus foto lain', E.status === 200 && dihapus().includes(f1.path) && dihapus().includes(f2.path), dihapus());
  // F) penolakan
  const tolak = async (nama, lain) => { const x = await simpan({ edits: [{ id, lain }] }); cek('lain: tolak ' + nama, x.status === 400, x.status + ' ' + JSON.stringify(x.j)); };
  await tolak('path keluar folder', ['../rahasia.jpg']);
  await tolak('path berisi pemisah', ['foto/a.webp|foto/b.webp']);
  await tolak('logo', ['assets/images/Logo/SMP.jpg']);
  await tolak('bukan gambar', ['index.html']);
  await tolak('terlalu banyak', Array.from({ length: 16 }, (_, i) => `foto/x/${i}.webp`));
  await tolak('bukan daftar', 'foto/a.webp');
  htmlGanti = null;
}
/* ---------- beberapa foto dalam kotak <div class="photo" style="--img:…"> (SMP & SMK) ---------- */
for (const situs of ['smk', 'smp']) {
  const html = (await api('page?site=' + situs, undefined, token)).j.html;
  for (const w of ['fasilitas', 'berita']) {
    const asli = idsWadah(html, w), id = asli[asli.length - 1];
    const tagDari = (h, i) => (h.match(new RegExp(`<[a-z]+\\b[^>]*\\sdata-af="${i}"[^>]*>`)) || [''])[0];
    const lainDari = (h, i) => ((tagDari(h, i).match(/\sdata-af-lain="([^"]*)"/) || [])[1] || '').split('|').filter(Boolean);
    const dihapus = () => (pohonTerakhir ? pohonTerakhir.tree : []).filter(t => t.sha === null).map(t => t.path);
    const simpan = body => api('simpan?site=' + situs, Object.assign({ message: 'uji', files: [], edits: [] }, body), token);
    const f0 = foto(w, 20), f1 = foto(w, 21), f2 = foto(w, 22), nm = `${situs}/${w} lain`;
    cek(nm + ': bagian ber-data-af-multi', new RegExp(`data-af-bagian="[^"]*"[^>]*data-af-multi="8"[\\s\\S]*?data-af-wadah="${w}"`).test(html));
    // foto utama + 2 foto lain sekaligus
    const A = await simpan({ files: [f0, f1, f2], edits: [{ id, foto: f0.path, lain: [f1.path, f2.path] }] });
    cek(nm + ': simpan', A.status === 200, JSON.stringify(A.j).slice(0, 300));
    if (A.status !== 200) continue;
    cek(nm + ': di <div> + --img', /^<div\b/.test(tagDari(A.j.html, id)) && tagDari(A.j.html, id).includes(f0.path), tagDari(A.j.html, id));
    cek(nm + ': urutan foto lain', JSON.stringify(lainDari(A.j.html, id)) === JSON.stringify([f1.path, f2.path]), lainDari(A.j.html, id));
    htmlGanti = A.j.html;
    const idB = id.replace(/-\d+$/, '') + '-97', fb = foto(w, 29);
    const D = await simpan({ files: [fb], susunan: [{ wadah: w, ids: [...asli, idB] }], edits: [{ id: idB, foto: fb.path }] });
    cek(nm + ': kotak baru tanpa foto lain', D.status === 200 && !/data-af-lain/.test(tagDari(D.j.html, idB)) && lainDari(D.j.html, id).length === 2, JSON.stringify(D.j).slice(0, 200));
    const E = await simpan({ susunan: [{ wadah: w, ids: asli.slice(0, -1) }] });
    cek(nm + ': hapus kotak ikut hapus fotonya', E.status === 200 && [f0, f1, f2].every(f => dihapus().includes(f.path)), dihapus());
    htmlGanti = null;
  }
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
