# PROJECT: Website Pre-Order Online UMKM — Yeshtosa

> Nama toko: `Yeshtosa` · Produk: `Gogos` (3 rasa: Pedas, Tidak Pedas, Request kustom; 3 ukuran: Kecil Rp14.000, Besar Rp16.500, Jumbo Rp22.000)
> Wilayah pre-order: `Makassar` (`Asia/Makassar` / WITA) dan `Jakarta` (`Asia/Jakarta` / WIB)
> Warna merek: Merah maroon (`#7A1F2B`) · Database: Supabase (PostgreSQL)

## 1. Tujuan
Pelanggan memesan Gogos Yeshtosa lewat web tanpa daftar akun dengan memilih wilayah pre-order (Makassar atau Jakarta). Pemilik mengelola produk, kuota batch per wilayah, pembayaran, dan rekap produksi dari satu dashboard.

## 2. Fitur

### Pelanggan
- Pilih wilayah pre-order: Makassar (WITA) atau Jakarta (WIB)
- Katalog Gogos: foto, harga, rasa (Pedas, Tidak Pedas, Request dengan catatan sendiri), ukuran (Kecil Rp14.000, Besar Rp16.500, Jumbo Rp22.000), sisa kuota per batch
- Keranjang dan checkout (nama, nomor WhatsApp)
- Pilih tanggal dan jam, ambil sendiri atau diantar (alamat, ongkir)
- Bayar QRIS atau transfer (Midtrans)
- Lacak status lewat tautan unik

### Admin
- CRUD produk dan varian
- Batch pre-order per wilayah (Makassar/Jakarta): tanggal, batas pesan, kuota
- Kelola pesanan, ubah status, batalkan
- Rekap produksi per tanggal dan wilayah (termasuk catatan Request pelanggan)
- Laporan penjualan dan produk terlaris

### Sistem
- Kuota tidak bisa terlampaui (transaksi atomik)
- Webhook pembayaran, kedaluwarsa otomatis
- Notifikasi WhatsApp

## 3. Stack
| Bagian | Pilihan |
|---|---|
| Frontend | React, Vite, TypeScript, React Router |
| UI | Tailwind CSS, Framer Motion, Lucide, bahasa Indonesia (prinsip Unslop) |
| Backend | FastAPI, Pydantic |
| Database | Supabase (PostgreSQL), SQLAlchemy 2, Alembic |
| Pembayaran | Midtrans (sandbox lalu produksi) |
| Notifikasi | WhatsApp gateway |
| Deploy | Frontend di Vercel, backend di layanan pendukung FastAPI, database di Supabase |

## 4. Skema Database
| Tabel | Kolom utama |
|---|---|
| users | id, email, password_hash, created_at |
| store_settings | id, store_name, timezone, updated_at |
| store_locations | id, slug, name, timezone, pickup_address, shipping_flat_fee, is_active, created_at |
| products | id, name, slug, description, image_url, allows_custom_request, is_active, sort_order, created_at, updated_at |
| product_variants | id, product_id, name, price, sort_order, is_active |
| batches | id, location_id, fulfill_date, order_deadline, is_open, notes, created_at, updated_at |
| batch_quotas | id, batch_id, variant_id, quota, reserved |
| orders | id, code, access_token, batch_id, location_id, customer_name, phone, method, time_slot, address, shipping_fee, total, status, expires_at, customer_timezone, quota_restored, needs_admin_review, created_at, updated_at |
| order_items | id, order_id, variant_id, qty, unit_price, custom_request |
| payments | id, order_id, gateway_ref, status, amount, raw_payload, paid_at, created_at |
| notifications | id, order_id, type, status, payload, sent_at, created_at |

`batch_quotas` unik pada `(batch_id, variant_id)`. Uang disimpan sebagai integer (rupiah). Waktu disimpan dalam `TIMESTAMPTZ` (UTC). Semua tabel di skema `public` mengaktifkan RLS untuk keamanan Supabase Data API.

## 5. Alur Status
```
MENUNGGU_BAYAR -> DIBAYAR -> DIPROSES -> SIAP -> SELESAI
MENUNGGU_BAYAR -> KEDALUWARSA
MENUNGGU_BAYAR / DIBAYAR / DIPROSES -> DIBATALKAN
```
Pembatalan pesanan yang sudah dibayar perlu pengembalian dana manual.

## 6. Aturan Bisnis
1. Pesanan ditolak setelah `order_deadline`.
2. Reservasi kuota dalam satu transaksi: `reserved = reserved + qty` hanya jika `reserved + qty <= quota`.
3. Pesanan kedaluwarsa atau batal mengembalikan kuota, tepat satu kali (`quota_restored`).
4. Harga dan ongkir dihitung di server.
5. Webhook harus diverifikasi signature-nya, dicocokkan nominalnya, dan idempoten.
6. Pembayaran yang masuk setelah kedaluwarsa ditandai untuk ditinjau admin (`needs_admin_review`).

## 7. Halaman dan API
| Halaman | Fungsi |
|---|---|
| `/` | Katalog & pemilih wilayah (Makassar / Jakarta) |
| `/checkout` | Keranjang dan form |
| `/pesanan/[token]` | Status pesanan |
| `/admin/login` | Login admin |
| `/admin` | Ringkasan |
| `/admin/produk`, `/admin/batch`, `/admin/pesanan` | Pengelolaan |
| `/admin/rekap`, `/admin/laporan` | Produksi dan penjualan |

| Endpoint | Fungsi |
|---|---|
| `GET /api/store` | Info toko dan wilayah pre-order aktif |
| `POST /api/orders` | Buat pesanan dan transaksi bayar |
| `GET /api/orders/[token]` | Cek status |
| `POST /api/webhooks/midtrans` | Terima status bayar |
| `GET /api/cron/expire` | Kedaluwarsakan pesanan |
| `/api/admin/*` | CRUD, wajib login |

## 8. Keamanan
- Password di-hash (Argon2), sesi cookie `httpOnly`
- Validasi input di server, rate limit pada checkout dan login
- Kunci rahasia di `.env`, tidak di-commit
- Token pesanan acak, bukan ID berurutan
- RLS aktif di semua tabel `public` Supabase

## 9. Tahapan
- [x] 1. Setup, skema, login admin
- [x] 2. Produk, batch, kuota
- [x] 3. Katalog, keranjang, checkout
- [x] 4. Pembayaran, webhook, kedaluwarsa
- [x] 5. Status dan notifikasi
- [x] 6. Rekap dan laporan
- [x] 7. Pengujian dan deploy

## 10. Zona Waktu (WIB, WITA, WIT)
- `WIB`: `Asia/Jakarta` (UTC+7) — wilayah Jakarta
- `WITA`: `Asia/Makassar` (UTC+8) — wilayah Makassar
- `WIT`: `Asia/Jayapura` (UTC+9)
- Deteksi perangkat lewat `Intl.DateTimeFormat().resolvedOptions().timeZone` dan pengelompokan berdasarkan offset UTC (misal `Asia/Pontianak` -> WIB).
- Waktu disimpan dalam UTC. Jika zona pelanggan berbeda dari zona wilayah batch, tampilkan keduanya termasuk tanggal bila bergeser di sekitar tengah malam.
