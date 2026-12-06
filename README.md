# Dashboard Website Al-Falah Rumbia

Dashboard admin untuk mengelola foto dan teks di tiga website lembaga Al-Falah Rumbia, tanpa perlu menyentuh kode:

| Website | Repo |
|---|---|
| Pondok Pesantren Al-Falah Rumbia | [`AlfalahRumbia/alfalah.website`](https://github.com/AlfalahRumbia/alfalah.website) |
| SMP Al Falah Rumbia | [`SMP-AlfalahRumbia/smp.alfalah`](https://github.com/SMP-AlfalahRumbia/smp.alfalah) |
| SMK Al Falah Rumbia | [`AlfalahRumbia/smk.alfalah`](https://github.com/AlfalahRumbia/smk.alfalah) |

Pengurus cukup masuk, memilih website, mengetuk foto di **peta halaman** (urutannya sama dengan halaman website), mengganti foto atau teksnya, lalu menekan **Terbitkan**. Website diperbarui sendiri dalam 1–2 menit. Tampilannya dibuat terutama untuk HP Android.

## Fitur

- **Peta halaman:** semua bagian website (Beranda, Kegiatan, Fasilitas, Galeri, dll.) tampil berurutan dengan fotonya.
- **Ganti foto & teks:** judul, keterangan, tanggal, atau jam. Foto otomatis diperkecil dan diubah ke format WebP di HP sebelum diunggah.
- **Tambah, hapus, dan geser foto** di bagian yang ditandai, dengan batas jumlah per bagian supaya halaman tetap rapi.
- **Beberapa foto dalam satu kotak:** satu kotak bisa berisi sampai 8 foto yang tampil bergantian di website.
- **Pratinjau** tampilan website setelah perubahan (mode komputer dan HP) sebelum diterbitkan.
- **Bersih otomatis:** foto lama yang diganti atau dihapus ikut dibuang dari repo. Logo dan ikon tidak pernah bisa dihapus.
- **Pengguna & hak akses:** peran *Admin Utama* (semua website dan kelola pengguna) dan *Operator* (hanya website tertentu). Akun dibuat, dinonaktifkan, atau di-reset langsung dari dashboard.
- **Riwayat aktivitas:** login, perubahan foto, dan pengelolaan akun, disimpan 180 hari.
- Mode terang/gelap, keluar otomatis bila tidak dipakai, dan navigasi samping yang menjadi laci di HP.

## Teknologi

| Bagian | Teknologi |
|---|---|
| Tampilan | HTML, CSS, dan JavaScript murni, tanpa framework dan tanpa proses build. Font Plus Jakarta Sans (OFL). |
| Server | [Cloudflare Workers](https://developers.cloudflare.com/workers/) (`worker.js`) dengan *static assets* untuk file tampilan |
| Data akun & riwayat | Cloudflare Workers KV |
| Penyimpanan website | GitHub. Perubahan disimpan sebagai **satu commit** lewat GitHub Git Data API, lalu website ter-deploy otomatis. |
| Keamanan | Password disimpan sebagai hash PBKDF2-SHA256, sesi memakai token bertanda tangan HMAC, dan token GitHub hanya ada di server. |
| Deploy | Otomatis setiap ada push ke cabang `main` (Cloudflare Workers Builds) |

## Cara kerja singkat

```
HP / komputer  ──►  Dashboard (Cloudflare Worker)  ──►  GitHub API  ──►  repo website  ──►  website tayang
                     · cek login & hak akses
                     · ubah index.html di posisi yang ditandai
```

Dashboard tidak memakai database konten. Posisi foto dibaca langsung dari tanda khusus di `index.html` setiap website. Tanda ini tidak mengubah tampilan website.

| Tanda | Arti |
|---|---|
| `data-af-bagian="Fasilitas"` (di `<section>`) | Satu bagian di peta halaman |
| `data-af="fasilitas-1"` (di `<img>` atau `<div class="photo">`) | Foto yang bisa diganti |
| `data-af-t` / `data-af-k` / `data-af-k2` | Teks judul dan keterangan yang bisa diubah |
| `data-af-label-t`, `data-af-label-k`, `data-af-label-k2` | Nama kolom isian di dashboard |
| `data-af-kunci="Logo header"` | Dikunci: tampil di peta, tetapi tidak bisa diubah |
| `data-af-wadah="fasilitas" data-af-maks="12"` (di grid pembungkus) | Isi grid bisa ditambah, dihapus, dan digeser. Foto baru meniru foto terakhir. |
| `data-af-multi="8"` (di section) | Setiap kotak di bagian itu bisa berisi beberapa foto |
| `data-af-lain="foto/a.webp\|foto/b.webp"` | Foto lain dalam satu kotak. Diisi oleh dashboard. |

Foto yang diunggah lewat dashboard disimpan di folder `foto/<nama-bagian>/` pada repo website.

> Jangan menulis contoh tanda `data-af="…"` di dalam komentar atau skrip. Dashboard akan menganggap posisi itu ganda dan menolak menyimpan.

## Struktur repo

```
index.html            kerangka halaman (masuk, ganti password, aplikasi)
assets/css/           gaya tampilan (style.css: tata letak & warna, app.css: komponen)
assets/js/app.js      logika tampilan: peta foto, pratinjau, pengguna, riwayat
assets/js/tema.js     tema terang/gelap
assets/fonts/         Plus Jakarta Sans + lisensi OFL
worker.js             server: login, akun, hak akses, simpan ke GitHub, riwayat
wrangler.jsonc        pengaturan Cloudflare Worker
.assetsignore         file yang tidak ikut disajikan ke publik
dev/                  alat uji lokal (lihat di bawah)
docs/                 rancangan, mockup, dan panduan perawatan
```

## Pengembangan & uji lokal

Butuh [Node.js](https://nodejs.org/) 18 atau lebih baru. Tidak ada dependensi yang perlu dipasang.

```bash
node dev/server-lokal.mjs   # dashboard di http://localhost:8787 (data tiruan, tidak menulis ke GitHub)
node dev/uji-akun.mjs       # uji aturan akun
node dev/uji-wadah.mjs      # uji tambah/hapus/geser foto pada index.html ketiga website
```

Server lokal membaca `index.html` dari folder website di sebelah folder ini, dan hanya memakai akun uji lokal.

Panduan pemasangan dan perawatan untuk pengelola ada di [`docs/perawatan.md`](docs/perawatan.md).
