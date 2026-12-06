# Rancangan — Dashboard Website Al-Falah Rumbia v2 (Cloudflare)

Keputusan 6 Desember 2026: **tetap memakai Cloudflare Workers**. Rencana pindah ke Supabase dibatalkan. Gaya tampilan dan cara kerja mengikuti proyek **arsip-digital**: navigasi sidebar, font Plus Jakarta Sans, tema biru, mode terang/gelap, dan utama untuk HP Android.

## Tahap & status

| Tahap | Isi | Status |
| --- | --- | --- |
| 1 | Akun dikelola dari dashboard (KV): tambah, ubah peran/website, nonaktifkan, reset password, password sementara wajib diganti | **Selesai** (cabang `dashboard-v2`) |
| 2 | Tampilan baru: sidebar ala Arsip Digital (laci di HP), Beranda, Kelola Pengguna, Ganti Password, Bantuan, tema gelap | **Selesai** (cabang `dashboard-v2`) |
| 3 | Tambah/hapus/geser foto di bagian halaman (`data-af-wadah`), tab Foto Tidak Terpakai dihapus | **Selesai** (cabang `tahap-3` + `dashboard-v2` di website) |
| 4 | Halaman Galeri (album) di ketiga website + menu Galeri di dashboard | Setelah tahap 3 |
| 5 | Domain `admin.alfalahrumbia.com` | Opsional |

## Akun pengguna

- Disimpan di KV `alfalah-riwayat` dengan kunci `akun:<username>`. Catatan riwayat memakai kunci `log:`, jadi keduanya tidak bercampur.
- Password disimpan sebagai **hash PBKDF2-SHA256** (100.000 iterasi, salt acak). Teks aslinya tidak pernah disimpan.
- Peran:
  - **Admin Utama**: semua website dan Kelola Pengguna.
  - **Operator**: hanya website yang dicentang.
- Setiap permintaan membaca ulang data akun. Akibatnya:
  - perubahan peran/website langsung berlaku;
  - akun yang dinonaktifkan atau di-reset langsung keluar dari semua perangkat (sesi memakai nomor versi). Karena sifat KV, jedanya paling lama ±1 menit.
- Pengaman:
  - Admin Utama tidak bisa menonaktifkan atau menurunkan peran akunnya sendiri;
  - harus selalu ada minimal satu Admin Utama aktif;
  - selama password sementara belum diganti, semua fitur lain ditolak server.
- Secret `ADMINS` menjadi **kunci darurat**:
  - akun di sana otomatis dipindah ke KV saat login pertama;
  - bila password KV lupa, login dengan password `ADMINS` tetap bisa dan memulihkan akses.

## Struktur file

```
index.html            kerangka halaman (masuk, ganti password wajib, aplikasi)
assets/css/style.css  tata letak & warna (salinan dari arsip-digital)
assets/css/app.css    komponen dashboard
assets/js/tema.js     tema terang/gelap sebelum halaman tampil
assets/js/app.js      seluruh logika tampilan (routing #alamat, peta foto, pengguna, …)
assets/fonts/         Plus Jakarta Sans (OFL)
worker.js             server: login, akun, GitHub, riwayat
dev/server-lokal.mjs  menjalankan dashboard di komputer tanpa Cloudflare/GitHub
dev/uji-akun.mjs      uji otomatis aturan akun (29 pemeriksaan)
dev/uji-wadah.mjs     uji tambah/hapus/geser foto di ketiga website
```

## Tahap 3: tambah / hapus / geser foto

- Penanda di HTML website: `data-af-wadah="<nama>"` + `data-af-maks` (dan opsional `data-af-min`) pada grid pembungkus. Setiap anak langsung = satu foto ber-`data-af`.
- Foto baru = salinan anak **terakhir** dengan nama posisi baru (mis. `fasilitas-10`); teks diisi dari dashboard. Tidak perlu `<template>`.
- Server (`susunWadah` di worker.js) memvalidasi: tidak ganda, batas min/maks, nama baru belum dipakai, foto baru wajib ada fotonya.
- Foto yang dihapus atau diganti ikut dihapus filenya (kecuali logo/ikon).
- Batas: Fasilitas 12, Kegiatan/Berita 12, Galeri 12, Kegiatan Harian 16.
- Uji: `node dev/uji-wadah.mjs` (memakai index.html asli ketiga website).

## Beberapa foto dalam satu kotak (6 Desember 2026)

- Website pesantren: bagian Kegiatan Pesantren, Kegiatan Harian, dan Fasilitas memakai `data-af-multi="8"` pada section.
- Foto tambahan disimpan di atribut `data-af-lain` pada `<img data-af>` (dipisah `|`). Satu kotak tetap satu posisi, jadi tambah/hapus/geser kotak tidak berubah.
- Website menampilkan foto kotak bergantian (dengan titik penanda) dan lightbox menelusuri semua foto kotak itu.
- Server (`setLain` di worker.js): maks. 15 foto lain per kotak, path harus aman; foto yang dibuang, atau kotak yang dihapus, ikut dihapus filenya. Kotak baru tidak menyalin foto lain milik kotak pola.
- Uji: `node dev/uji-wadah.mjs` (bagian "lain"). Folder website bisa dipilih dengan `AF_WEB_PESANTREN=<folder>`.

## Keputusan yang masih terbuka

- Batas foto per bagian (usulan: Fasilitas 12, Kegiatan 12, Galeri beranda 9).
- Album galeri: cukup berurutan dari yang terbaru, atau perlu kategori/tahun?
