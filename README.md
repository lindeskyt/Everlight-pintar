# Everlight Community — Website

Website statis Everlight Community (Beranda, EverNews, Admin EverNews) yang berjalan di Vercel.
Tidak memakai database eksternal: berita disimpan di `data/articles.json` pada repo GitHub ini,
dan Admin Panel menulis ke GitHub lewat Vercel Functions (`api/admin/*`) memakai GitHub Token
yang tersimpan di Environment Variables Vercel (tidak pernah dikirim ke browser).

## Struktur singkat

| Path | Isi |
| --- | --- |
| `index.html` | Beranda (hero, countdown Evermoon, komunitas) |
| `evernews/index.html` | Daftar berita EverNews + pembaca berita |
| `admin/index.html` | Login admin + dashboard + editor artikel |
| `404.html` | Halaman tidak ditemukan |
| `data/articles.json` | Data berita (sumber tunggal, dibaca EverNews & admin) |
| `assets/` | CSS, JS, gambar, upload cover (`assets/uploads/`), DOMPurify lokal |
| `api/chat.js` | Vercel Function: proxy EverBot AI (kunci AI tetap di server) |
| `api/admin/*.js` | Vercel Functions: `login`, `logout`, `session`, `articles` |
| `api/_lib/*.js` | Helper bersama (auth, GitHub, validasi artikel, EverBot AI, HTTP) |
| `scripts/dev-server.mjs` | Server lokal + mock GitHub untuk uji coba (tidak di-deploy) |
| `tests/` | Uji otomatis Node (`node --test`, tidak di-deploy) |

## Environment Variables di Vercel

Buka **Vercel → Project → Settings → Environment Variables** (berlaku untuk Production, Preview, dan Development), lalu isi:

| Nama | Wajib? | Keterangan |
| --- | --- | --- |
| `ADMIN_PASSWORD` | Ya | Password untuk login ke `/admin`. Gunakan password panjang & unik. |
| `GITHUB_TOKEN` | Ya (untuk menyimpan) | GitHub **Fine-grained personal access token** dengan izin **Contents: Read and write** hanya untuk repo `lindeskyt/Everlight-pintar`. |
| `GITHUB_REPO` | Tidak | Default `lindeskyt/Everlight-pintar`. |
| `GITHUB_BRANCH` | Tidak | Default `main`. |
| `SESSION_SECRET` | Tidak | Kunci acak ≥ 16 karakter untuk cookie login. Jika kosong, kunci diturunkan dari `ADMIN_PASSWORD`. Mengganti password otomatis membatalkan semua sesi lama. |
| `ADMIN_SESSION_HOURS` | Tidak | Lama login berlaku, default `8` jam. |
| `AI_API_KEY` | Tidak (agar EverBot ber-AI) | API key Griphub Router (rahasia, hanya di server). Tanpa ini EverBot menjawab dengan aturan bawaan. Bisa juga memakai nama `GRIPHUB_API_KEY`. |
| `AI_BASE_URL` | Tidak | Default `https://griphubrouter.web.id/v1`. |
| `AI_MODEL` | Tidak | Model utama, default `deepseek-v4.1-flash` (DeepSeek V4.1 Flash). |
| `AI_BACKUP_MODEL` | Tidak | Model cadangan otomatis saat model utama gagal/timeout/kosong, default `gpt-6-luna` (GPT 6 Luna). Isi kosong untuk mematikan cadangan. |
| `AI_TIMEOUT_MS` | Tidak | Batas waktu per percobaan model dalam milidetik, default `12000` (utama + cadangan maks 24 detik). |

Setelah mengisi Environment Variables, **Redeploy** project agar nilai baru dipakai.

## EverBot AI

Widget **EverBot** (tombol di kanan bawah) memakai AI lewat **Griphub Router** untuk menjawab pertanyaan pengunjung: model utama **DeepSeek V4.1 Flash** (`deepseek-v4.1-flash`) dan model cadangan otomatis **GPT 6 Luna** (`gpt-6-luna`).

- Browser memanggil `POST /api/chat` (same-origin) berisi riwayat percakapan singkat; server yang menambahkan instruksi sistem dan memanggil AI memakai `AI_API_KEY`. Kunci AI **tidak pernah** dikirim ke browser.
- Jika model utama gagal, timeout (12 detik), atau mengembalikan jawaban kosong, server otomatis mencoba model cadangan sebelum menyerah. Jika keduanya gagal, EverBot memakai jawaban bawaan.
- Riwayat chat hanya disimpan di memori tab (tidak di localStorage) dan otomatis hilang saat halaman ditutup/di-reload.
- Batas: maksimal 10 pesan terakhir per permintaan, pertanyaan pengunjung 400 karakter, jawaban AI 1500 karakter, 20 pertanyaan per 5 menit per IP (best-effort di memori instance serverless).
- Jawaban AI selalu ditampilkan sebagai teks biasa (bukan HTML).
- Jika `AI_API_KEY` belum diisi, atau AI sedang error/offline, EverBot otomatis memakai jawaban bawaan sehingga tetap berfungsi.
- Pertanyaan pengunjung dikirim ke layanan AI (Griphub Router: DeepSeek V4.1 Flash, atau GPT 6 Luna sebagai cadangan). Jangan mengirim data pribadi/rahasia lewat EverBot.

### Membuat GitHub Token (Fine-grained)

1. GitHub → foto profil → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. **Repository access**: Only select repositories → pilih `lindeskyt/Everlight-pintar`.
3. **Permissions → Repository permissions → Contents**: `Read and write`.
4. Generate, salin token (diawali `github_pat_...`), lalu tempel sebagai nilai `GITHUB_TOKEN` di Vercel. Jangan pernah menaruh token di file repo atau browser.

Jika `GITHUB_TOKEN` belum diisi, halaman admin tetap bisa dibuka setelah login tetapi hanya **mode baca saja** (tidak bisa menyimpan).

## Cara pakai Admin Panel

1. Buka `https://www.everlightsmp.my.id/admin`.
2. Masukkan password admin (`ADMIN_PASSWORD`).
3. **+ Buat Artikel** untuk menulis berita baru, atau **Edit** pada artikel yang ada.
4. Isi Judul, Ringkasan, Kategori, dan Isi artikel. Gambar utama opsional (tempel URL `https://...` atau unggah file JPG/PNG/WebP — otomatis dikompres dan disimpan ke `assets/uploads/`).
5. **Simpan Draft** menyimpan tanpa menayangkan; **Publikasikan** langsung menayangkan di EverNews.
6. Perubahan masuk ke repo GitHub dalam hitungan detik dan tampil di website setelah cache/CDN diperbarui (± 30 detik).

Tombol **⬇ Unduh cadangan JSON** hanya untuk mencadangkan daftar artikel ke komputer; bukan tempat menyimpan perubahan permanen.

## Keamanan

- Password & token hanya di server (Vercel Environment Variables). Tidak ada password/token di JavaScript browser.
- Cookie sesi `ev_admin`: `HttpOnly`, `SameSite=Strict`, `Secure` di HTTPS, masa berlaku default 8 jam, ditandatangani HMAC-SHA256.
- Login dibatasi 8 percobaan gagal per 15 menit per IP (best-effort di memori instance serverless).
- Semua POST admin memeriksa Origin yang sama dan sesi yang valid.
- Konten berita disaring dengan DOMPurify yang di-host sendiri (`assets/vendor/dompurify.min.js`); jika gagal dimuat, berita ditampilkan sebagai teks biasa (fail-closed).
- Header keamanan diatur di `vercel.json`: CSP tanpa `unsafe-inline`, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, HSTS.
- Kunci AI (Griphub) hanya disimpan di Environment Variables Vercel (`AI_API_KEY`), tidak pernah ditulis di repo maupun dikirim ke browser.

## Pengembangan lokal

Prasyarat: Node.js 20+ (diuji di Node 26).

```powershell
# Uji otomatis (API + validasi statis), tanpa jaringan & tanpa menyentuh GitHub asli
npm test

# Jalankan situs lokal dengan mock GitHub (data disimpan di memori)
$env:ADMIN_PASSWORD="rahasia-uji"; npm run dev
# Buka http://127.0.0.1:4173  (admin: /admin, password: rahasia-uji)
```

`scripts/dev-server.mjs` melayani file statis + `/api/*` dan menerapkan header dari `vercel.json`. Dengan `--mock-github`, semua operasi tulis hanya mengenai repo palsu di memori — repo GitHub asli tidak tersentuh. Tanpa `--mock-github`, server membaca `GITHUB_TOKEN` dari environment/`.env.local` (jangan commit `.env.local`).

Untuk mencoba EverBot AI di lokal, isi `AI_API_KEY` (dan opsional `AI_BASE_URL`, `AI_MODEL`, `AI_BACKUP_MODEL`, `AI_TIMEOUT_MS`) di environment atau `.env.local`; tanpa itu EverBot otomatis memakai jawaban bawaan.

## Catatan domain

Situs dilayani dari `https://www.everlightsmp.my.id`. Domain tanpa `www` (`everlightsmp.my.id`) perlu diarahkan di pengaturan DNS Vercel (CNAME/A record) agar bisa diakses — ini pengaturan di luar repo.
