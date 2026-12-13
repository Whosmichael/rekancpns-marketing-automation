# RekanCPNS Marketing Automation (Social Auto-Poster)

Dashboard web + background scheduler worker untuk mengelola antrean approval, penjadwalan, dan auto-posting konten marketing **RekanCPNS** ke **Instagram, Threads, X (Twitter), dan TikTok** menggunakan **Direct Official API**.

## Fitur Utama

- **4 Direct Official API Publishers**:
  - **Instagram** (Meta Graph API): Single Image, Carousel (hingga 10 slide), Reels/Video + auto-refresh 60-day token.
  - **Threads** (Threads Graph API): Text, Image, Video, Carousel (hingga 20 item), dan **Multi-post Thread berantai**.
  - **X / Twitter** (X API v2 OAuth 2.0 PKCE): Single Tweet, **Multi-tweet Thread**, upload gambar (maks. 4) & chunked video.
  - **TikTok** (Content Posting API v2): Video Direct Post / Inbox Draft (chunked `FILE_UPLOAD`) & Photo Carousel (`PULL_FROM_URL`).
- **Human-in-the-Loop Approval Flow**: Draft → Pending Approval → Approved & Scheduled (WIB) → Published.
- **Pre-flight Validation Real-Time**: Validasi batas karakter, jumlah media, tipe file, dan kesiapan public URL per platform sebelum publish.
- **Per-Platform Retry & Isolation**: Jika 1 platform gagal (mis. rate limit atau token expired), platform lain tetap tayang dan hanya platform gagal yang bisa di-retry otomatis/manual tanpa double-posting.
- **Keamanan Token**: Semua OAuth `access_token` dan `refresh_token` dienkripsi AES-256-GCM di SQLite.
- **Dry-Run Mode**: Siap diuji end-to-end dengan 4 akun demo sebelum review Developer App selesai.

## Quick Start (Lokal)

```bash
# 1. Install dependencies
pnpm install

# 2. Salin environment config (default DRY_RUN_MODE=true)
cp .env.example .env

# 3. Jalankan Web Dashboard (http://localhost:3000)
pnpm dev

# 4. Di terminal terpisah, jalankan Scheduler Worker
pnpm worker
```

### Mencoba Alur Lengkap (Dry-Run)
1. Buka `http://localhost:3000/accounts` → klik **Buat 4 Akun Demo**.
2. Buka `http://localhost:3000/posts/new` → upload gambar/video, tulis caption & override per platform → klik **Ajukan Approval** atau **Approve & Jadwalkan**.
3. Approve di `/posts`, lalu biarkan `pnpm worker` memproses otomatis (atau klik tombol **Jalankan Scheduler** di Overview).

## Panduan Setup Live API

Lihat panduan lengkap setup Meta Developer App (IG & Threads), X Developer Portal, TikTok for Developers, dan hosting media Cloudflare R2/S3 di [docs/PLATFORM_SETUP.md](docs/PLATFORM_SETUP.md).

## Scripts

| Command | Fungsi |
| :--- | :--- |
| `pnpm dev` | Menjalankan Next.js dashboard (development) |
| `pnpm build` | Build production Next.js |
| `pnpm start` | Menjalankan production server |
| `pnpm worker` | Menjalankan scheduler worker (polling setiap 30 detik) |
| `pnpm worker:once` | Menjalankan 1 siklus scheduler lalu keluar (cocok untuk crontab) |
| `pnpm test` | Menjalankan unit & integration test (Vitest) |
| `pnpm typecheck` | TypeScript type checking |
| `pnpm db:push` | Sync schema Drizzle ke SQLite |
