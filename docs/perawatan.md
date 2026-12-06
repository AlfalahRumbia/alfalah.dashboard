# Panduan pemasangan & perawatan

Untuk pengelola teknis. Tidak berisi password, token, atau nilai rahasia apa pun. Semua nilai rahasia hanya disimpan di Cloudflare.

## Pemasangan (sekali saja)

1. **Repo:** repo ini dihubungkan ke Cloudflare lewat **Workers & Pages → Create → Import a repository**. Nama Worker: `alfalah-dashboard`. Build command dikosongkan, deploy command `npx wrangler deploy`.
2. **Token GitHub** (*fine-grained personal access token*), dengan izin **Contents: Read and write** hanya untuk repo website yang diperlukan:
   - satu token dari akun organisasi pesantren untuk `alfalah.website` dan `smk.alfalah`;
   - satu token dari akun SMP untuk `smp.alfalah`.
   
   Catat tanggal kedaluwarsa setiap token.
3. **Secrets** di Worker (**Settings → Variables and Secrets**, tipe *Secret*):

   | Nama | Isi |
   |---|---|
   | `GH_TOKEN` | Token GitHub untuk repo pesantren & SMK |
   | `GH_TOKEN_SMP` | Token GitHub untuk repo SMP |
   | `SESSION_SECRET` | Teks acak panjang (minimal 32 karakter) untuk menandatangani sesi |
   | `ADMINS` | Akun darurat dalam format JSON: `[{"user":"…","pass":"…","situs":"*"}]` |

4. **KV namespace** `alfalah-riwayat` dipasang dengan binding `RIWAYAT` (lihat `wrangler.jsonc`). Isinya data akun (`akun:`) dan riwayat (`log:`).
5. **Website pesantren** harus ter-deploy otomatis dari repo-nya (Worker `alfalahrumbia`, **Settings → Build → Git repository**). SMP dan SMK memakai GitHub Pages.
6. **Tanda posisi foto** (`data-af…`) dipasang di `index.html` tiap website. Lihat tabel di README.

## Perawatan

- **Pengguna:** tambah, ubah peran/website, nonaktifkan, dan reset password lewat menu **Kelola Pengguna** (khusus Admin Utama). Pengguna baru mendapat password sementara yang wajib diganti saat pertama masuk.
- **Akun darurat (`ADMINS`):** saat login pertama, akun di sini otomatis dipindah ke daftar pengguna. Password di sini tetap bisa dipakai masuk sebagai cadangan bila semua Admin Utama lupa password. Karena itu, isi `ADMINS` cukup **satu akun** dengan password panjang yang hanya diketahui pemiliknya, dan perbarui setelah akun lain dipindahkan.
- **Keluarkan semua orang sekaligus:** ganti isi `SESSION_SECRET`.
- **Token GitHub kedaluwarsa** (dashboard menampilkan "Token GitHub … tidak valid"): buat token baru dengan izin yang sama, lalu ganti secret yang bersangkutan.
- **Repo, akun GitHub, atau alamat website berubah:** ubah daftar `SITES` di bagian atas `worker.js`, lalu push.

## Catatan untuk repo website

Saat merapikan repo website, **jangan hapus**:
- `wrangler.jsonc` dan `.assetsignore` (pengaturan deploy pesantren);
- `robots.txt`, `sitemap.xml`, `manifest.json` (SEO);
- folder `foto/` (dibuat oleh dashboard);
- gambar yang masih dipakai `index.html` (logo, favicon, dll.).

## Batas paket gratis Cloudflare

- Workers: 100.000 permintaan per hari.
- KV: 1.000 penulisan dan 100.000 pembacaan per hari.

Keduanya jauh di atas kebutuhan dashboard ini.
