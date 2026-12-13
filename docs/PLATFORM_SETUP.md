# Panduan Setup Direct Official API (IG, Threads, X, TikTok)

Panduan ini berisi langkah-langkah lengkap untuk menghubungkan **RekanCPNS Social Auto-Poster** langsung ke Official API keempat platform tanpa layanan aggregator pihak ketiga.

---

## 0. Persiapan Wajib: Public HTTPS URL untuk Media

**Instagram Graph API**, **Threads Graph API**, dan **TikTok Photo Carousel** mewajibkan file gambar/video bisa diakses lewat **URL HTTPS publik** (bukan `http://localhost:3000`).

Pilih salah satu opsi di `.env`:

### Opsi A (Direkomendasikan untuk Production): Cloudflare R2 / AWS S3
Cloudflare R2 memiliki free tier 10 GB/bulan dan gratis egress.
```env
STORAGE_DRIVER=s3
S3_BUCKET=rekancpns-media
S3_REGION=auto
S3_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
S3_ACCESS_KEY_ID=<ACCESS_KEY>
S3_SECRET_ACCESS_KEY=<SECRET_KEY>
S3_PUBLIC_BASE_URL=https://media.rekancpns.com
```

### Opsi B (Cepat untuk Testing Lokal / VPS): Local Storage + Cloudflare Tunnel / Domain
```env
STORAGE_DRIVER=local
APP_BASE_URL=https://autopost.rekancpns.com
PUBLIC_BASE_URL=https://autopost.rekancpns.com
```

---

## 1. Instagram (Meta Graph API)

**Prasyarat:**
- Akun Instagram RekanCPNS harus bertipe **Business** atau **Creator**.
- Akun Instagram tersebut harus terhubung ke sebuah **Facebook Page**.

**Langkah Setup:**
1. Buka [Meta for Developers](https://developers.facebook.com/) → **Create App** → pilih tipe **Business**.
2. Tambahkan produk **Facebook Login for Business** dan **Instagram**.
3. Di menu **Facebook Login for Business → Settings**, masukkan Valid OAuth Redirect URI:
   ```
   <APP_BASE_URL>/api/oauth/instagram/callback
   ```
4. Permissions / scopes yang dipakai:
   - `instagram_basic`
   - `instagram_content_publish`
   - `pages_show_list`
   - `pages_read_engagement`
5. Salin **App ID** dan **App Secret** ke `.env`:
   ```env
   META_APP_ID=...
   META_APP_SECRET=...
   META_GRAPH_VERSION=v22.0
   ```
6. Saat masih **Development Mode**, akun admin/tester yang terhubung ke App sudah bisa langsung auto-posting ke akun Instagram sendiri.

---

## 2. Threads (Threads Graph API)

**Langkah Setup:**
1. Di [Meta for Developers](https://developers.facebook.com/), buat App baru (atau tambahkan use case **Access the Threads API**).
2. Di **Threads API → Settings**, masukkan Redirect Callback URL:
   ```
   <APP_BASE_URL>/api/oauth/threads/callback
   ```
3. Tambahkan akun Threads RekanCPNS di menu **App Roles → Roles → Threads Testers**, lalu terima undangannya lewat aplikasi Threads (Settings → Account → Website Permissions → Invites).
4. Scopes yang dipakai: `threads_basic`, `threads_content_publish`.
5. Salin **Threads App ID** dan **Threads App Secret** (di tab Threads Settings, bisa berbeda dari Meta App ID utama!) ke `.env`:
   ```env
   THREADS_APP_ID=...
   THREADS_APP_SECRET=...
   ```

---

## 3. X / Twitter (X API v2 — OAuth 2.0 PKCE)

**Langkah Setup:**
1. Buka [X Developer Portal](https://developer.x.com/) → buat Project & App.
2. Masuk ke **User authentication settings → Set up**:
   - App permissions: **Read and write**
   - Type of App: **Web App, Automated App or Bot** (Confidential client)
   - Callback URI / Redirect URL:
     ```
     <APP_BASE_URL>/api/oauth/x/callback
     ```
   - Website URL: URL landing page RekanCPNS.
3. Scopes yang dipakai otomatis oleh app ini: `tweet.read`, `tweet.write`, `users.read`, `media.write`, `offline.access`.
4. Salin **OAuth 2.0 Client ID** dan **Client Secret** ke `.env`:
   ```env
   X_CLIENT_ID=...
   X_CLIENT_SECRET=...
   ```
> **Catatan Kuota X API:** Tier Free mendukung limit posting bulanan terbatas (~500 post/bulan) dan cocok untuk mulai posting harian RekanCPNS.

---

## 4. TikTok (Content Posting API v2)

**Langkah Setup:**
1. Buka [TikTok for Developers](https://developers.tiktok.com/) → **Manage Apps → Create App**.
2. Tambahkan produk **Login Kit** dan **Content Posting API** (aktifkan **Direct Post** jika ingin langsung publish).
3. Di konfigurasi **Login Kit → Web**, masukkan Redirect URI:
   ```
   <APP_BASE_URL>/api/oauth/tiktok/callback
   ```
4. Jika ingin menggunakan **Photo Carousel** (`PULL_FROM_URL`), verifikasi domain `PUBLIC_BASE_URL` / `S3_PUBLIC_BASE_URL` di tab **Content Posting API → URL Properties**. (Untuk **Video**, aplikasi ini otomatis memakai `FILE_UPLOAD` langsung sehingga tidak wajib domain verification!)
5. Scopes yang dipakai: `user.info.basic`, `video.publish`, `video.upload`.
6. Salin **Client Key** dan **Client Secret** ke `.env`:
   ```env
   TIKTOK_CLIENT_KEY=...
   TIKTOK_CLIENT_SECRET=...
   ```
> **Catatan Penting TikTok Audit:** Sebelum aplikasi lolos audit TikTok, semua Direct Post hanya diizinkan dengan `privacy_level: SELF_ONLY` (private draft di akun sendiri). Setelah lolos audit, ubah pilihan di composer ke `PUBLIC_TO_EVERYONE`.

---

## 5. Beralih dari Dry-Run ke Live Mode

1. Pastikan `.env` sudah terisi `TOKEN_ENCRYPTION_KEY` acak 64-karakter hex (`openssl rand -hex 32`).
2. Ubah:
   ```env
   DRY_RUN_MODE=false
   ```
3. Restart Next.js server dan worker (`pnpm worker`).
4. Buka halaman `/accounts` → klik **Hubungkan OAuth** pada masing-masing platform.
