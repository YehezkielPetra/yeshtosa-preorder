# AGENTS.md

Panduan untuk AI coding agent di repo Yeshtosa. Baca `PROJECT.md` sebelum menulis kode.

## Proyek
Website pre-order online UMKM Yeshtosa (Gogos — Makassar & Jakarta): React (Vite, TypeScript, Tailwind, Framer Motion), FastAPI, Supabase PostgreSQL (SQLAlchemy 2, Alembic), Midtrans.

## Lingkungan
- Windows dan VS Code. Perintah harus jalan di PowerShell.
- Jangan jalankan operasi reset pada database produksi.

## Perintah
```powershell
# backend/
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
alembic upgrade head
python -m app.services.seed
uvicorn app.main:app --reload
ruff check .
pytest

# frontend/
npm install
npm run dev
npm run lint
npx tsc --noEmit
npm test
npm run build
```

## Struktur
```
backend/app/routers/    endpoint
backend/app/services/   logika bisnis
backend/app/models/     model SQLAlchemy
backend/app/schemas/    skema Pydantic
backend/alembic/        migrasi
backend/tests/
frontend/src/pages/
frontend/src/components/
frontend/src/features/
frontend/src/lib/       klien API, zona waktu, format, motion
```

## Cara Kerja
- Kerjakan satu tahap dari `PROJECT.md` pada satu waktu, lalu tunggu "lanjut".
- Ubah secara bertahap. Jangan tulis ulang seluruh file tanpa diminta.
- Pisahkan kode ke file kecil sesuai tanggung jawab.
- Sebelum menyatakan selesai, jalankan lint, cek tipe, test, dan build. Laporkan yang gagal atau belum diuji.

## Konvensi Kode
- TypeScript strict, hindari `any`. Python memakai type hints.
- Nama kode dalam bahasa Inggris, teks UI dalam bahasa Indonesia.
- Validasi semua input di server.
- Uang berupa integer rupiah. Waktu disimpan dalam UTC. Logika zona waktu di `frontend/src/lib/timezone.ts` dan `backend/app/services/timezone.py`.

## Aturan Wajib
- Harga, ongkir, dan total dihitung di server.
- Reservasi dan pengembalian kuota atomik, pengembalian hanya sekali.
- Webhook pembayaran: verifikasi signature, cocokkan nominal, idempoten.
- Semua `/api/admin/*` wajib cek login.
- Animasi menghormati `prefers-reduced-motion` dan prinsip desain unslop.
