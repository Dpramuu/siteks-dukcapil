This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
## Caption poster dan laporan publikasi di localhost

Jalankan `npm ci`, isi konfigurasi di `.env.local`, lalu jalankan `npm run dev`. Gunakan database MySQL SIMANTEN yang sudah berisi tabel jadwal dan checklist platform. Kedua fitur memakai sesi login aplikasi.

| Variabel server | Kegunaan |
| --- | --- |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Koneksi MySQL yang dipakai aplikasi |
| `AUTH_SECRET` | Penandatanganan sesi dan referensi upload |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Upload poster baru ke folder `simanten/schedules` |
| `LLM_API_KEY` | API key Gemini dari [Google AI Studio](https://aistudio.google.com/apikey) |
| `LLM_MODEL` | Opsional. Model default `gemini-3.1-flash-lite`. Model pengganti harus mendukung gambar dan keluaran JSON pada Gemini generateContent. |

Mulai ulang server setelah mengubah konfigurasi. Di **Schedules → Jadwal baru**, pilih poster dan tunggu upload selesai. **Buat Caption dari Gambar** mengirim poster ke Gemini. Tinjau draf dan catatan, edit caption, lalu pilih **Simpan jadwal**. Gambar lokal dari jadwal lama tetap dapat ditampilkan. Pilih ulang berkas untuk membuat caption dari gambar lama.

Di **Schedules → Ekspor Laporan**, pilih tanggal awal dan akhir, platform, serta format. Kedua tanggal termasuk dalam laporan sesuai zona waktu kalender browser. Waktu penandaan berasal dari checklist masing-masing platform.

## Publikasi foto dan video dari localhost

Integrasi ini memakai **Instagram API with Instagram Login** untuk satu akun profesional Business atau Creator. Di Meta, hubungkan akun tersebut dan berikan izin `instagram_business_basic` serta `instagram_business_content_publish`. Isi variabel berikut di `.env.local` pada server.

| Variabel | Nilai |
| --- | --- |
| `INSTAGRAM_ACCESS_TOKEN` | Instagram user access token dari alur Instagram Login yang memiliki izin publikasi. Perbarui saat kedaluwarsa. |
| `FACEBOOK_PAGE_ACCESS_TOKEN` | Token Halaman dari Facebook Login untuk publikasi ke Facebook. Petugas pemberi izin harus dapat membuat konten pada Halaman dan memberikan izin publikasi, termasuk `pages_manage_posts`. |
| `INSTAGRAM_API_VERSION` | Opsional. Versi Graph API, default `v23.0`. |

Server membaca ID akun Instagram dari token. Setiap pengguna SIMANTEN yang login dapat menjadwalkan postingan ke akun divisi tersebut. Batasi akses aplikasi dan pendaftaran ke anggota divisi sebelum mengaktifkan token.

1. Gunakan Node.js 24 dan jalankan `npm run instagram:setup` sekali per database. Perintah ini menyiapkan antrean dan menambahkan Facebook ke pilihan platform database, sambil mempertahankan nilai Twitter untuk riwayat X.
2. Mulai ulang Next.js. Di terminal kedua pada folder proyek, jalankan `npm run instagram:worker`. Biarkan proses dan MySQL aktif. Worker yang sama memeriksa antrean Instagram, Facebook, dan TikTok setiap menit. Sebagai alternatif, Windows Task Scheduler dapat menjalankan `npm.cmd run instagram:worker -- --once` setiap menit dengan folder proyek sebagai **Start in**. Matikan workflow n8n lama jika sebelumnya diaktifkan untuk akun yang sama.
3. Di **Schedules → Jadwal baru**, unggah foto atau MP4 (maksimal 10 MB per berkas), pilih platform, centang publikasi otomatis yang diinginkan, lalu simpan. MP4 diterbitkan sebagai Reel di Instagram dan Facebook. Untuk jadwal manual, token platform tidak diperlukan. Untuk TikTok, aktifkan Content Upload dengan izin `video.upload` dan verifikasi URL prefix HTTPS SIMANTEN di TikTok Developer Portal. Gunakan origin yang sama pada `TIKTOK_REDIRECT_URI`; pastikan website dan worker tetap berjalan agar TikTok bisa mengambil MP4. Hubungkan ulang melalui **Akun TikTok** setelah berpindah dari Direct Post. Di jadwal baru, pilih TikTok dan centang pengiriman draf. Buka notifikasi TikTok untuk menambahkan caption, memilih visibilitas, dan menerbitkan. Status **Draf terkirim** muncul setelah konfirmasi inbox; checklist selesai setelah konfirmasi publikasi. Untuk foto Instagram, Cloudinary menyiapkan JPEG persegi dengan padding putih agar poster utuh. Worker menerbitkan caption yang tersimpan di jadwal. Jadwal lama dan jadwal tanpa centang mengikuti checklist manual.
4. Saat halaman Schedules terbuka, checklist diperbarui otomatis setiap lima detik dan ketika tab kembali aktif. Jika Meta belum mengonfirmasi permintaan terbit, worker memeriksa status container yang sama pada putaran berikutnya. Lihat terminal worker dan tabel `instagram_publications` untuk diagnosis. Jika status `review` atau `publishing` menetap, periksa feed akun sebelum menjadwalkan ulang agar postingan ganda dapat dihindari.

[Dokumentasi API Instagram dari Meta](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/content-publishing/)

### Publikasi video TikTok lewat Buffer

1. Hubungkan akun TikTok divisi di Buffer. Gunakan akun Buffer yang berhak menerbitkan langsung. Buat API key di [Settings → API](https://publish.buffer.com/settings/api), lalu isi `BUFFER_API_KEY` di `.env.local` server.
2. Jalankan `npm run instagram:worker -- --buffer-channels` untuk melihat kanal TikTok yang tersedia. Salin baris `BUFFER_TIKTOK_CHANNEL_ID=...` untuk kanal tujuan ke `.env.local`. Semua petugas yang login dapat menjadwalkan video ke kanal ini.
3. Mulai ulang aplikasi dan worker. Periksa nama kanal di **Akun TikTok**. Pada hosting dengan cron, gunakan `npm run instagram:worker -- --once` setiap menit dari folder aplikasi dengan Node 24 aktif.
4. Di jadwal baru, unggah MP4 hingga 10 MB, isi caption maksimal 2.200 karakter, pilih TikTok dan **Terbitkan otomatis lewat Buffer**. Periksa pratinjau serta waktu tayang sebelum menyimpan.

Pada pemeriksaan pertama setelah waktu tayang, worker meminta Buffer mengambil MP4 dari Cloudinary dan menerbitkan video beserta caption. SIMANTEN mencentang unggahan setelah Buffer mengembalikan status `sent` untuk publikasi otomatis. Jika konfirmasi pembuatan postingan terputus, periksa Buffer sebelum membuat jadwal lain agar video tidak terbit dua kali. Untuk alur yang memerlukan persetujuan di aplikasi TikTok, pilih **Kirim draf ke TikTok**.
