# Rancangan — Dashboard Website Al-Falah Rumbia v2 (Cloudflare)

Keputusan 6 Desember 2026: **tetap memakai Cloudflare Workers**. Rencana pindah ke Supabase dibatalkan. Gaya tampilan dan cara kerja mengikuti proyek **arsip-digital**: navigasi sidebar, font Plus Jakarta Sans, tema biru, mode terang/gelap, dan utama untuk HP Android.

## Tahap & status

| Tahap | Isi | Status |
| --- | --- | --- |
| 1 | Akun dikelola dari dashboard (KV): tambah, ubah peran/website, nonaktifkan, reset password, password sementara wajib diganti | **Selesai** (cabang `dashboard-v2`) |
| 2 | Tampilan baru: sidebar ala Arsip Digital (laci di HP), Beranda, Kelola Pengguna, Ganti Password, Bantuan, tema gelap | **Selesai** (cabang `dashboard-v2`) |
| 3 | Tambah/hapus/urutkan foto di bagian halaman (`data-af-wadah`) + perombakan HTML/CSS ketiga website | Berikutnya |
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
```

## Tahap 3: rencana tambah foto (belum dikerjakan)

- Penanda baru di HTML website:
  - `data-af-wadah` + `data-af-maks="12"` pada wadah foto;
  - `<template data-af-pola>` sebagai pola satu foto baru.
- Dashboard menambah foto dengan menyalin pola. Server memvalidasi batas jumlah dan tidak boleh menyentuh `data-af-kunci`.
- CSS Fasilitas/Galeri/Kegiatan diganti menjadi grid yang rapi untuk berapa pun jumlah fotonya.
- Diuji di cabang website terpisah sebelum digabung.

## Keputusan yang masih terbuka

- Batas foto per bagian (usulan: Fasilitas 12, Kegiatan 12, Galeri beranda 9).
- Album galeri: cukup berurutan dari yang terbaru, atau perlu kategori/tahun?
