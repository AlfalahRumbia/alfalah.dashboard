# Dashboard Foto Al-Falah Rumbia

Dashboard untuk menambah, mengganti, dan menghapus foto banner & galeri kegiatan di 3 website:

| Website | Repo GitHub | Token |
|---|---|---|
| Pondok Pesantren Al-Falah | `AlfalahRumbia/alfalah.website` | `GH_TOKEN` |
| SMP Al Falah Rumbia | `smp-alfalahrumbia/smp.alfalah` | `GH_TOKEN_SMP` |
| SMK Al Falah Rumbia | `AlfalahRumbia/smk.alfalah` | `GH_TOKEN` |

Admin cukup login **username + password**. Token GitHub disimpan rahasia di Cloudflare dan tidak pernah terlihat oleh admin.

## Isi repo ini

| File | Fungsi |
|---|---|
| `index.html` | Tampilan dashboard |
| `worker.js` | Server kecil: login, cek hak akses, simpan foto ke GitHub |
| `wrangler.jsonc` | Pengaturan deploy Cloudflare |
| `.assetsignore` | Supaya `worker.js` dkk. tidak ikut tampil sebagai file publik |

Di setiap website, dashboard membuat:
- `data/galeri.json` — daftar banner & galeri
- `foto/banner/` dan `foto/galeri/` — file foto (otomatis dikompres ke WebP)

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

### 7. Pasang kode di tiap website
Login ke dashboard → pilih website → tab **Kode untuk Website** → salin kode → tempel di `index.html` website tersebut:
- `<div id="af-banner"></div>` di tempat slider/hero,
- `<div id="af-galeri"></div>` di tempat galeri,
- blok `<style>` + `<script>` sebelum `</body>`.

### 8. Pastikan website pesantren ikut ter-deploy otomatis
Cloudflare → **Workers & Pages → alfalah-website → Settings → Build**. Harus ada **Git repository: AlfalahRumbia/alfalah.website**.
Jika kosong (dulu deploy manual), klik **Connect** dan pilih repo itu. Tanpa ini, foto baru tidak akan muncul di alfalahrumbia.com.

---

## Perawatan

- **Tambah / hapus admin, ganti password:** edit secret `ADMINS`. Admin yang dihapus langsung tidak bisa memakai dashboard.
- **Keluarkan semua admin sekaligus:** ganti isi `SESSION_SECRET`.
- **Token kedaluwarsa** (dashboard menampilkan "Token GitHub … tidak valid"): buat token baru seperti langkah 2/3, lalu ganti secret `GH_TOKEN` / `GH_TOKEN_SMP`.
- **Website SMP pindah ke Cloudflare / pakai domain sendiri:** tidak perlu mengubah dashboard. Cukup ubah `url` SMP di bagian atas `worker.js` agar tombol "Lihat situs" benar.
- **Repo atau nama akun berubah:** ubah daftar `SITES` di bagian atas `worker.js`, lalu push.

## Batas paket gratis Cloudflare Workers
100.000 permintaan per hari — jauh di atas kebutuhan dashboard ini.

## Catatan untuk repo website pesantren
Saat merapikan repo `alfalah.website`, **jangan hapus**:
- `wrangler.jsonc` dan `.assetsignore` (pengaturan deploy Cloudflare),
- `robots.txt`, `sitemap.xml`, `manifest.json` (SEO & Google Search Console),
- folder `data/` dan `foto/` (dibuat oleh dashboard),
- gambar yang masih dipakai `index.html` (logo, favicon, dll.).

`.assetsignore` pesantren mengecualikan folder `img/` dari deploy, karena itu dashboard memakai folder `foto/`.
