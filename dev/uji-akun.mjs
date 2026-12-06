// Uji otomatis aturan akun di worker.js (tanpa jaringan, KV di memori).
//   node dev/uji-akun.mjs
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const AKAR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const worker = (await import(pathToFileURL(path.join(AKAR, 'worker.js')).href)).default;
const kv = new Map();
const env = {
  RIWAYAT: {
    async get(k, o) { const v = kv.get(k); if (!v) return null; return (o === 'json' || (o && o.type === 'json')) ? JSON.parse(v.value) : v.value; },
    async put(k, value, o = {}) { kv.set(k, { value, metadata: o.metadata }); },
    async list({ prefix = '' } = {}) { return { keys: [...kv.keys()].filter(k => k.startsWith(prefix)).sort().map(name => ({ name, metadata: kv.get(name).metadata })), list_complete: true }; }
  },
  SESSION_SECRET: 'rahasia-uji-0123456789abcdef',
  ADMINS: JSON.stringify([{ user: 'kepala', pass: 'Darurat123', situs: '*' }])
};
const ctx = { waitUntil() { } };
async function api(p, body, token) {
  const h = { 'Content-Type': 'application/json' }; if (token) h.Authorization = 'Bearer ' + token;
  const r = await worker.fetch(new Request('http://x/api/' + p, { method: body ? 'POST' : 'GET', headers: h, body: body ? JSON.stringify(body) : undefined }), env, ctx);
  return { status: r.status, j: await r.json() };
}
let gagal = 0, lulus = 0;
const cek = (nama, kondisi, info = '') => { if (kondisi) lulus++; else { gagal++; console.log('GAGAL:', nama, info); } };

// 1. akun dari ADMINS dipindah ke KV saat login pertama
let r = await api('login', { user: 'kepala', pass: 'Darurat123' });
cek('login ADMINS', r.status === 200 && r.j.utama, JSON.stringify(r.j));
const kepala = r.j.token;
const disimpan = JSON.parse(kv.get('akun:kepala').value);
cek('password tidak disimpan polos', !JSON.stringify(disimpan).includes('Darurat123') && disimpan.hash && disimpan.salt);
cek('password salah ditolak', (await api('login', { user: 'kepala', pass: 'salah' })).status === 401);
cek('username tidak ada ditolak', (await api('login', { user: 'siapa', pass: 'x' })).status === 401);

// 2. tambah operator
r = await api('pengguna', { aksi: 'tambah', user: 'op.smp', nama: 'Op SMP', peran: 'operator', situs: ['smp'] }, kepala);
cek('tambah operator', r.status === 200 && r.j.sementara, JSON.stringify(r.j));
const sementara = r.j.sementara;
cek('username dobel ditolak', (await api('pengguna', { aksi: 'tambah', user: 'op.smp', nama: 'x', peran: 'operator', situs: ['smp'] }, kepala)).status === 409);
cek('operator tanpa website ditolak', (await api('pengguna', { aksi: 'tambah', user: 'op.kosong', nama: 'x', peran: 'operator', situs: [] }, kepala)).status === 400);
cek('username aneh ditolak', (await api('pengguna', { aksi: 'tambah', user: '../x', nama: 'x', peran: 'operator', situs: ['smp'] }, kepala)).status === 400);

// 3. login password sementara → wajib ganti
r = await api('login', { user: 'op.smp', pass: sementara });
cek('login sementara', r.status === 200 && r.j.wajibGanti === true);
let op = r.j.token;
cek('belum ganti → fitur ditolak', (await api('riwayat', null, op)).status === 403);
cek('password lemah ditolak', (await api('password', { lama: sementara, baru: 'pendek' }, op)).status === 400);
r = await api('password', { lama: sementara, baru: 'BaruSekali99' }, op);
cek('ganti password', r.status === 200 && r.j.wajibGanti === false && r.j.token);
cek('token lama tidak berlaku', (await api('me', null, op)).status === 401);
op = r.j.token;
cek('sesudah ganti → fitur jalan', (await api('riwayat', null, op)).status === 200);

// 4. hak akses operator
cek('operator tidak boleh kelola pengguna', (await api('pengguna', null, op)).status === 403);
cek('operator tidak boleh website lain', (await api('page?site=smk', null, op)).status === 403);
r = await api('riwayat', null, op);
cek('operator hanya lihat riwayat sendiri', r.j.entries.every(e => e.u === 'op.smp') && r.j.entries.every(e => !e.ip));

// 5. ubah website langsung berlaku tanpa login ulang
await api('pengguna', { aksi: 'ubah', user: 'op.smp', nama: 'Op SMP', peran: 'operator', situs: ['smk'], aktif: true }, kepala);
r = await api('me', null, op);
cek('website baru langsung berlaku', r.status === 200 && r.j.sites.map(s => s.id).join() === 'smk', JSON.stringify(r.j.sites));

// 6. nonaktifkan → langsung keluar & tidak bisa login
await api('pengguna', { aksi: 'ubah', user: 'op.smp', nama: 'Op SMP', peran: 'operator', situs: ['smk'], aktif: false }, kepala);
cek('nonaktif → sesi putus', (await api('me', null, op)).status === 401);
cek('nonaktif → login ditolak', (await api('login', { user: 'op.smp', pass: 'BaruSekali99' })).status === 403);

// 7. reset password
await api('pengguna', { aksi: 'ubah', user: 'op.smp', nama: 'Op SMP', peran: 'operator', situs: ['smk'], aktif: true }, kepala);
r = await api('pengguna', { aksi: 'reset', user: 'op.smp' }, kepala);
cek('reset password', r.status === 200 && r.j.sementara);
cek('password lama tidak berlaku setelah reset', (await api('login', { user: 'op.smp', pass: 'BaruSekali99' })).status === 401);
cek('reset akun sendiri ditolak', (await api('pengguna', { aksi: 'reset', user: 'kepala' }, kepala)).status === 400);

// 8. Admin Utama tidak bisa menurunkan / menonaktifkan diri sendiri
cek('nonaktifkan diri ditolak', (await api('pengguna', { aksi: 'ubah', user: 'kepala', nama: 'k', peran: 'utama', aktif: false }, kepala)).status === 400);
cek('turunkan diri ditolak', (await api('pengguna', { aksi: 'ubah', user: 'kepala', nama: 'k', peran: 'operator', situs: ['smp'], aktif: true }, kepala)).status === 400);

// 9. kunci darurat: password KV diganti, password ADMINS tetap bisa masuk
r = await api('password', { lama: 'Darurat123', baru: 'KepalaBaru77' }, kepala);
cek('admin ganti password', r.status === 200);
cek('login password baru', (await api('login', { user: 'kepala', pass: 'KepalaBaru77' })).status === 200);
cek('kunci darurat ADMINS tetap bisa', (await api('login', { user: 'kepala', pass: 'Darurat123' })).status === 200);

// 10. tanpa token
cek('tanpa token ditolak', (await api('pengguna', null)).status === 401);

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
