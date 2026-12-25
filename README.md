# Yeshtosa — Website Pre-Order Online Gogos

Website pre-order online untuk **Yeshtosa** (Gogos 3 rasa: **Pedas**, **Tidak Pedas**, **Request** dengan catatan kustom; 3 ukuran: **Kecil Rp14.000**, **Besar Rp16.500**, **Jumbo Rp22.000**) dengan dua wilayah pre-order: **Makassar (WITA)** dan **Jakarta (WIB)**.

## Stack
- **Frontend:** React, Vite, TypeScript, React Router, Tailwind CSS, Framer Motion, Lucide React
- **Backend:** FastAPI, Pydantic, SQLAlchemy 2, Alembic
- **Database:** Supabase (PostgreSQL dengan Row Level Security aktif di seluruh tabel `public`)
- **Pembayaran:** Midtrans Snap (QRIS & transfer bank, webhook SHA-512 idempoten)
- **Notifikasi:** WhatsApp Gateway (format dua zona waktu WIB/WITA/WIT + notifikasi konfirmasi PO ke WA admin)

---

## Menjalankan Lokal di Windows (PowerShell)

### 1. Backend
```powershell
cd backend
Copy-Item .env.example .env
# Edit .env: isi DATABASE_URL Supabase, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_WHATSAPP_PHONE, MIDTRANS_SERVER_KEY, CRON_SECRET
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
alembic upgrade head
python -m app.services.seed --with-sample-batches
uvicorn app.main:app --reload
```

### 2. Frontend
```powershell
cd frontend
npm install
npm run dev
```

- Katalog pelanggan: `http://localhost:5173`
- Dashboard admin: `http://localhost:5173/admin/login`

---

## Panduan Deploy Produksi

### 1. Database — Supabase (PostgreSQL)
1. Buat proyek Supabase baru (region `ap-southeast-1` Singapore).
2. Ambil connection string PostgreSQL dari **Project Settings → Database → Connect**:
   - Gunakan **Direct / Session Pooler** untuk menjalankan `alembic upgrade head` dan `python -m app.services.seed`.
   - Jika memakai **Transaction Pooler (port 6543)** untuk aplikasi, set `DATABASE_USE_POOLER=true` di `.env` backend agar prepared statement `psycopg` dinonaktifkan secara aman.
3. Migrasi `0001_initial_schema` otomatis mengaktifkan **Row Level Security (RLS)** pada seluruh tabel di skema `public`, sehingga PostgREST Data API tidak mengekspos data ke publik.

### 2. Backend — FastAPI (Render / Railway / Fly.io / Docker)
Gunakan `backend/Dockerfile` atau `backend/Procfile` dan atur environment variables produksi:
- `APP_ENV=production`
- `DATABASE_URL=postgresql+psycopg://...` (Supabase)
- `DATABASE_USE_POOLER=true` (jika pakai Transaction Pooler port 6543)
- `SESSION_SECRET=<string acak minimal 32 karakter>`
- `COOKIE_SECURE=true`
- `COOKIE_SAMESITE=none` (jika frontend dan backend berbeda domain; gunakan `lax` bila berada pada domain yang sama)
- `CORS_ORIGINS=https://yeshtosa.vercel.app` (sesuaikan domain frontend Vercel Anda)
- `CRON_SECRET=<rahasia acak>`
- `MIDTRANS_IS_PRODUCTION=false` (ubah ke `true` saat beralih dari Sandbox ke Produksi)
- `MIDTRANS_SERVER_KEY=<server key Midtrans>`
- `MIDTRANS_CLIENT_KEY=<client key Midtrans>`
- `WA_GATEWAY_URL=<endpoint kirim pesan WA gateway>`
- `WA_GATEWAY_TOKEN=<token WA gateway>`
- `ADMIN_WHATSAPP_PHONE=<nomor WA admin penerima konfirmasi PO>`

Setelah backend hidup, jalankan seed awal satu kali:
```bash
python -m app.services.seed
```

### 3. Frontend — Vercel
1. Hubungkan folder `frontend/` ke proyek Vercel (`frontend/vercel.json` sudah menyiapkan SPA rewrite dan header keamanan).
2. Tambahkan environment variable di Vercel:
   - `VITE_API_BASE_URL=https://api-yeshtosa-anda.example.com`
3. Deploy.

### 4. Konfigurasi Webhook Midtrans & Cron Kedaluwarsa
- **Midtrans Dashboard → Settings → Configuration → Payment Notification URL:**
  `https://api-yeshtosa-anda.example.com/api/webhooks/midtrans`
- **Penjadwal Cron Kedaluwarsa (setiap 5 menit):**
  Panggil `GET https://api-yeshtosa-anda.example.com/api/cron/expire` dengan header:
  `X-Cron-Secret: <CRON_SECRET>`
  (dapat dijalankan lewat Cron Job Render/Railway, GitHub Actions, atau cron server).

---

## Perintah Pengujian & Pemeriksaan
```powershell
# Backend
cd backend
.\.venv\Scripts\ruff.exe check .
.\.venv\Scripts\pytest.exe -v

# Frontend
cd frontend
npm run lint
npx tsc --noEmit
npm test
npm run build
```
