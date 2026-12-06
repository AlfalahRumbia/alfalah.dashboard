# Dashboard Foto Al-Falah Rumbia

Dashboard untuk mengganti foto & teks di setiap posisi halaman (Peta Halaman) pada 3 website:

| Website | Repo GitHub | Token |
|---|---|---|
| Pondok Pesantren Al-Falah | `AlfalahRumbia/alfalah.website` | `GH_TOKEN` |
| SMP Al Falah Rumbia | `smp-alfalahrumbia/smp.alfalah` | `GH_TOKEN_SMP` |
| SMK Al Falah Rumbia | `AlfalahRumbia/smk.alfalah` | `GH_TOKEN` |

Admin cukup login **username + password**. Akun dikelola langsung dari dashboard (menu **Kelola Pengguna**), tidak perlu membuka Cloudflare. Token GitHub disimpan rahasia di Cloudflare dan tidak pernah terlihat oleh admin.

## Isi repo ini

| File | Fungsi |
|---|---|
| `index.html`, `assets/` | Tampilan dashboard (gaya Arsip Digital, utama untuk HP) |
| `worker.js` | Server kecil: login, akun pengguna, cek hak akses, simpan foto ke GitHub |
| `dev/` | Alat uji lokal: `node dev/server-lokal.mjs` (dashboard di http://localhost:8787 tanpa Cloudflare/GitHub) dan `node dev/uji-akun.mjs` (uji aturan akun) |
| `wrangler.jsonc` | Pengaturan deploy Cloudflare (termasuk ID KV riwayat login) |
| `.assetsignore` | Supaya `worker.js` dkk. tidak ikut tampil sebagai file publik |

### Cara dashboard mengenali posisi foto
Posisi foto ditandai langsung di `index.html` tiap website (tidak mengubah tampilan):

| Tanda | Arti |
|---|---|
| `<section data-af-bagian="Fasilitas">` | Satu bagian di **Peta Halaman** |
| `<img data-af="fasilitas-1">` atau `<div class="photo" data-af="galeri-1">` | Foto yang bisa diganti |
| `data-af-t="fasilitas-1"` | Teks judul yang bisa diubah |
| `data-af-k` / `data-af-k2` | Teks tambahan (mis. jam mulai / selesai) |
| `data-af-label-t`, `data-af-label-k`, `data-af-label-k2` (di section) | Nama kolom isian di dashboard |
| `data-af-kunci="Logo header"` | **Dikunci** — tampil di peta, tidak bisa diubah/dihapus |
| `data-af-wadah="fasilitas" data-af-maks="12"` (pada grid pembungkus) | Foto di bagian ini bisa **ditambah, dihapus, dan digeser**. Isinya harus anak langsung yang masing-masing punya `data-af`. Foto baru meniru foto terakhir. `data-af-min` (bawaan 1) = jumlah minimal |
| `data-af-multi="8"` (di section ber-`data-af-bagian`) | Tiap kotak di bagian ini bisa berisi **beberapa foto** (di sini sampai 8: 1 utama + 7 lain). Di dashboard muncul daftar **Foto lain di kotak ini** |
| `data-af-lain="foto/a.webp\|foto/b.webp"` (di `<img data-af>`) | Foto lain dalam kotak itu. **Diisi oleh dashboard**, tidak perlu ditulis manual. Website menampilkannya bergantian di kotak yang sama |

Foto baru disimpan di folder `foto/<nama-bagian>/` (format WebP). Foto lama yang **diganti** otomatis dihapus bila tidak dipakai lagi.
Foto yang **dihapus** dari bagian juga otomatis dihapus filenya. (Tab *Foto Tidak Terpakai* sudah ditiadakan.)
File yang namanya mengandung `logo`, `favicon`, atau `icon` **tidak pernah** bisa dihapus lewat dashboard.

Untuk menambah posisi baru: beri tanda `data-af="nama-unik"` pada `<img>` (dan `data-af-t` pada judulnya) di dalam section yang punya `data-af-bagian`, lalu push.

---

## Pemasangan (sekali saja)

### 1. Buat repo dashboard
1. Di akun GitHub **AlfalahRumbia**, buat repo baru bernama `alfalah.dashboard` (boleh Private).
2. Unggah 4 file: `index.html`, `worker.js`, `wrangler.jsonc`, `.assetsignore`.
   - Jika `.assetsignore` tidak bisa di-drag (file berawalan titik), pakai **Add file → Create new file**, beri nama `.assetsignore`, lalu tempel isinya.

### 2. Buat token GitHub #1 (akun AlfalahRumbia)
1. Login GitHub sebagai **AlfalahRumbia** → buka https://github.com/settings/personal-access-tokens/new
2. Token name: `dashboard-foto`. Expiration: pilih yang paling lama, lalu **catat tanggal kedaluwarsanya**.
3. Repository access: **Only select repositories** → pilih `alfalah.website` dan `smk.alfalah`.
4. Permissions → Repository permissions → **Contents: Read and write**.
5. Klik **Generate token**, salin (diawali `github_pat_…`). Simpan sementara di Notepad.

### 3. Buat token GitHub #2 (akun smp-alfalahrumbia)
Ulangi langkah 2 tetapi login sebagai **smp-alfalahrumbia** dan pilih repo `smp.alfalah`.

### 4. Deploy ke Cloudflare
1. Cloudflare Dashboard → **Workers & Pages** → **Create** → **Import a repository**.
2. Hubungkan GitHub (akun AlfalahRumbia), pilih repo `alfalah.dashboard`.
3. Project name: `alfalah-dashboard`. Build command: kosongkan. Deploy command: biarkan `npx wrangler deploy`.
4. Klik **Deploy**.

### 5. Isi rahasia (secrets)
Buka Worker `alfalah-dashboard` → **Settings → Variables and Secrets → Add**, pilih Type **Secret** untuk keempatnya:

| Nama | Isi |
|---|---|
| `GH_TOKEN` | Token #1 (AlfalahRumbia) |
| `GH_TOKEN_SMP` | Token #2 (smp-alfalahrumbia) |
| `SESSION_SECRET` | Teks acak panjang, min. 32 karakter. Contoh: ketik asal huruf & angka sepanjang 1 baris |
| `ADMINS` | Daftar akun admin (lihat di bawah) |

Contoh isi `ADMINS` (satu baris atau beberapa baris, harus JSON yang benar):

```json
[
  {"user":"toha","pass":"GantiPasswordKuat#1","situs":"*"},
  {"user":"operator.smp","pass":"GantiPasswordSMP#2","situs":["smp"]},
  {"user":"operator.smk","pass":"GantiPasswordSMK#3","situs":["smk"]},
  {"user":"admin.pondok","pass":"GantiPasswordPondok#4","situs":["pesantren"]}
]
```

- `"situs":"*"` = **admin utama**: semua website + boleh menghapus file gambar lama di luar folder `foto/`.
- `"situs":["smp"]` = hanya website SMP. Bisa beberapa: `["smp","smk"]`.
- Kode situs: `pesantren`, `smp`, `smk`.

Setelah disimpan, Cloudflare otomatis memakai rahasia baru (tidak perlu deploy ulang).

### 6. Pasang alamat dashboard
Worker `alfalah-dashboard` → **Settings → Domains & Routes → Add → Custom domain** → isi `admin.alfalahrumbia.com`.
Sebelum ini selesai, dashboard tetap bisa dibuka di alamat `https://alfalah-dashboard.<akun>.workers.dev`.

### 7. Pasang index.html bertanda di tiap website
Ganti `index.html` di repo pesantren, SMP, dan SMK dengan versi yang sudah diberi tanda posisi foto (`data-af…`).
Selalu `git pull` dulu sebelum mengganti, lalu `git add . && git commit -m "Tandai posisi foto" && git push`.

### 8. Pastikan website pesantren ikut ter-deploy otomatis
Cloudflare → **Workers & Pages → alfalah-website → Settings → Build**. Harus ada **Git repository: AlfalahRumbia/alfalah.website**.
Jika kosong (dulu deploy manual), klik **Connect** dan pilih repo itu. Tanpa ini, foto baru tidak akan muncul di alfalahrumbia.com.

### 9. Aktifkan Riwayat Login (Cloudflare KV)
1. Cloudflare → **Storage & Databases → KV → Create** (atau *Create namespace*), beri nama `alfalah-riwayat`, klik **Create**.
2. Salin **ID** namespace tersebut (deretan huruf-angka panjang).
3. Buka `wrangler.jsonc` di repo ini, ganti `ISI_ID_KV_DI_SINI` dengan ID tadi, lalu push.

Penting: jangan push `wrangler.jsonc` selama masih berisi `ISI_ID_KV_DI_SINI` — deploy akan gagal (dashboard lama tetap jalan, tapi pembaruan tidak tayang).

Yang dicatat: login berhasil, login gagal (username tidak terdaftar / password salah), keluar, keluar otomatis, menerbitkan perubahan, dan menghapus foto — lengkap dengan waktu, akun, perangkat, lokasi perkiraan, dan IP. Catatan disimpan 180 hari lalu terhapus otomatis. Admin utama melihat semua akun; operator hanya melihat riwayat akunnya sendiri.

---

## Perawatan

- **Tambah pengguna, ubah peran/website, nonaktifkan, reset password:** menu **Kelola Pengguna** di dashboard (khusus Admin Utama). Pengguna baru mendapat password sementara yang wajib diganti saat pertama masuk.
- **Ganti password sendiri:** menu **Ganti Password**.
- **Secret `ADMINS` = kunci darurat.** Akun di `ADMINS` otomatis dipindah ke daftar pengguna saat login pertama. Bila semua Admin Utama lupa password, login dengan password yang tertulis di `ADMINS` tetap bisa dan memulihkan aksesnya. Simpan `ADMINS` cukup berisi satu akun Admin Utama dengan password panjang yang hanya diketahui pemilik.
- **Keluarkan semua admin sekaligus:** ganti isi `SESSION_SECRET`.
- **Token kedaluwarsa** (dashboard menampilkan "Token GitHub … tidak valid"): buat token baru seperti langkah 2/3, lalu ganti secret `GH_TOKEN` / `GH_TOKEN_SMP`.
- **Website SMP pindah ke Cloudflare / pakai domain sendiri:** tidak perlu mengubah dashboard. Cukup ubah `url` SMP di bagian atas `worker.js` agar tombol "Lihat situs" benar.
- **Repo atau nama akun berubah:** ubah daftar `SITES` di bagian atas `worker.js`, lalu push.

## Batas paket gratis Cloudflare
- Workers: 100.000 permintaan per hari.
- KV (riwayat login): 1.000 catatan baru dan 1.000 kali buka riwayat per hari.
Keduanya jauh di atas kebutuhan dashboard ini.

## Catatan untuk repo website pesantren
Saat merapikan repo `alfalah.website`, **jangan hapus**:
- `wrangler.jsonc` dan `.assetsignore` (pengaturan deploy Cloudflare),
- `robots.txt`, `sitemap.xml`, `manifest.json` (SEO & Google Search Console),
- folder `foto/` (dibuat oleh dashboard),
- gambar yang masih dipakai `index.html` (logo, favicon, dll.).

`.assetsignore` pesantren mengecualikan folder `img/` dari deploy, karena itu dashboard memakai folder `foto/`.