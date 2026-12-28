# EverNews

## Setup
1. Buat proyek di supabase.com.
2. SQL Editor: jalankan seluruh isi `supabase/schema.sql` (sekali saja).
3. Authentication > Sign In / Providers: matikan "Allow new users to sign up".
4. Authentication > Users > Add user (email + password, centang Auto Confirm). Salin UID.
5. SQL Editor:
   `insert into public.profiles(id,name) values('UID_DI_SINI','Nama Admin');`
6. Vercel > Project > Settings > Environment Variables: `SUPABASE_URL` dan `SUPABASE_ANON_KEY` (Project Settings > API). Jangan pakai service_role key.
7. Upload file ini ke repo/proyek Vercel yang lama (domain tetap), Framework Preset "Other", lalu deploy.

Admin: `/admin`. Berita: `/evernews`.

Tes lokal: `npx vercel dev` (isi `.env` dari `.env.example`).

## Tes setelah deploy
- Draft tidak muncul di `/evernews` (cek di jendela incognito).
- Terbit, edit, batalkan, dan hapus artikel.
- Upload gambar utama dan tambahan.
- Buka link artikel, tombol Bagikan.
- Halaman utama: countdown, TikTok, WhatsApp, menu HP, mode gelap.

## Catatan
Gambar milik draft bisa dibuka jika seseorang tahu URL-nya (nama file acak).
