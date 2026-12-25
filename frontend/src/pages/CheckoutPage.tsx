import { useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft, MapPin, Minus, Plus, ShoppingBag, Store, Trash2, Truck } from "lucide-react";
import { BrandMark } from "../components/BrandMark";
import { RegionBadge } from "../components/RegionBadge";
import { useCart } from "../features/cart/CartContext";
import { ApiError, api } from "../lib/api";
import { formatRupiah } from "../lib/format";
import { EASE_OUT_EXPO, PRESS_TAP } from "../lib/motion";
import {
  detectDeviceTimezone,
  formatDateOnlyId,
  formatDualTimezone,
  formatTimeSlotDual,
} from "../lib/timezone";

export function CheckoutPage() {
  const navigate = useNavigate();
  const { batch, items, totalItems, subtotal, updateItemQty, removeItem, clearCart } = useCart();

  const [customerName, setCustomerName] = useState<string>("");
  const [phone, setPhone] = useState<string>("");
  const [method, setMethod] = useState<"AMBIL" | "ANTAR">("AMBIL");
  const [timeSlot, setTimeSlot] = useState<string>(() => batch?.timeSlots[0] ?? "09.00 - 11.00");
  const [address, setAddress] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const deviceTimezone = useMemo(() => detectDeviceTimezone(), []);

  if (!batch || items.length === 0) {
    return (
      <div className="min-h-screen overflow-x-clip bg-[var(--color-bg)] text-[var(--color-ink)]">
        <div className="bg-[var(--color-maroon)] text-[#fdfbf7]">
          <div className="mx-auto flex h-9 max-w-5xl items-center justify-between px-4 text-[12px] sm:px-6">
            <span>Pre-order Gogos Yeshtosa · Makassar (WITA) &amp; Jakarta (WIB)</span>
          </div>
        </div>
        <header className="border-b border-[var(--color-hairline)] bg-[var(--color-bg)]">
          <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
            <Link to="/" className="inline-flex min-h-11 items-center">
              <BrandMark />
            </Link>
          </div>
        </header>
        <main className="mx-auto flex max-w-lg flex-col items-center px-4 py-20 text-center">
          <ShoppingBag className="h-6 w-6 text-[var(--color-ink-muted)]" strokeWidth={1.5} />
          <h1 className="mt-4 text-[22px] font-medium text-[var(--color-ink)]">
            Keranjang masih kosong
          </h1>
          <p className="mt-2 text-[14px] leading-6 text-[var(--color-ink-secondary)]">
            Pilih gogos dari katalog terlebih dahulu sebelum melanjutkan ke halaman checkout.
          </p>
          <Link
            to="/"
            className="mt-6 inline-flex min-h-11 items-center justify-center rounded-[10px] bg-[var(--color-maroon)] px-5 text-[14px] font-medium text-[#fdfbf7] hover:bg-[var(--color-maroon-hover)]"
          >
            Kembali ke katalog
          </Link>
        </main>
      </div>
    );
  }

  const shippingFee = method === "ANTAR" ? batch.shippingFlatFee : 0;
  const grandTotal = subtotal + shippingFee;
  const activeSlot = batch.timeSlots.includes(timeSlot)
    ? timeSlot
    : (batch.timeSlots[0] ?? "09.00 - 11.00");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!batch) return;
    setErrorMessage(null);

    if (customerName.trim().length < 2) {
      setErrorMessage("Nama pemesan wajib diisi minimal 2 karakter");
      return;
    }
    if (phone.trim().length < 8) {
      setErrorMessage("Nomor WhatsApp wajib diisi");
      return;
    }
    if (method === "ANTAR" && address.trim().length < 5) {
      setErrorMessage("Alamat pengantaran lengkap wajib diisi");
      return;
    }

    setSubmitting(true);
    try {
      const order = await api.createOrder({
        batch_id: batch.batchId,
        customer_name: customerName.trim(),
        phone: phone.trim(),
        method,
        time_slot: activeSlot,
        address: method === "ANTAR" ? address.trim() : null,
        customer_timezone: deviceTimezone,
        items: items.map((item) => ({
          variant_id: item.variantId,
          qty: item.qty,
          custom_request: item.allowsCustomRequest ? item.customRequest : null,
        })),
      });
      clearCart();
      navigate(`/pesanan/${order.access_token}`, {
        replace: true,
        state: { justCreated: true, order },
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Tidak dapat memproses pesanan. Periksa koneksi Anda lalu coba lagi");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen overflow-x-clip bg-[var(--color-bg)] pb-16 text-[var(--color-ink)]">
      <div className="bg-[var(--color-maroon)] text-[#fdfbf7]">
        <div className="mx-auto flex h-9 max-w-5xl items-center justify-between px-4 text-[12px] sm:px-6">
          <span>Pre-order Gogos Yeshtosa · {batch.locationName} ({batch.locationTimezoneLabel})</span>
        </div>
      </div>
      <header className="sticky top-0 z-20 border-b border-[var(--color-hairline)] bg-[var(--color-bg)]/95 backdrop-blur-[2px]">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="inline-flex min-h-11 items-center">
            <BrandMark />
          </Link>
          <Link
            to="/"
            className="inline-flex min-h-11 items-center gap-2 text-[14px] text-[var(--color-ink-secondary)] transition-colors duration-150 hover:text-[var(--color-ink)]"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span>Ubah pilihan</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-8 sm:px-6 sm:pt-10">
        <div className="mb-8">
          <RegionBadge
            name={batch.locationName}
            timezoneLabel={batch.locationTimezoneLabel}
            active
          />
          <h1 className="mt-2 font-[var(--font-display)] text-[30px] leading-[1.12] font-normal tracking-[-0.02em] text-[var(--color-ink)] sm:text-[36px]">
            Checkout pre-order
          </h1>
          <p className="mt-1.5 text-[14px] leading-5 text-[var(--color-ink-secondary)]">
            Produksi {formatDateOnlyId(batch.fulfillDate)} · Batas pesan{" "}
            <span className="font-mono text-[13px] text-[var(--color-ink)] tabular-nums">
              {formatDualTimezone(
                batch.orderDeadline,
                batch.locationTimezone,
                deviceTimezone,
                true,
              )}
            </span>
          </p>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-8 lg:grid-cols-12" noValidate>
          {/* Kolom kiri: form terkelompok (Miller's law) */}
          <div className="min-w-0 space-y-6 lg:col-span-7">
            {/* Kelompok 1: Data pemesan */}
            <section className="rounded-[14px] border border-[var(--color-hairline-strong)] bg-[var(--color-card)] p-5 sm:p-6">
              <h2 className="text-[16px] leading-6 font-medium text-[var(--color-ink)]">
                1. Data pemesan
              </h2>
              <p className="mt-1 text-[13px] leading-5 text-[var(--color-ink-muted)]">
                Tanpa perlu daftar akun. Konfirmasi dan tautan status akan dikirim ke nomor
                WhatsApp Anda.
              </p>

              <div className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="checkout-name"
                    className="block text-[13px] leading-5 font-medium text-[var(--color-ink)]"
                  >
                    Nama lengkap
                  </label>
                  <input
                    id="checkout-name"
                    type="text"
                    autoComplete="name"
                    required
                    value={customerName}
                    onChange={(event) => setCustomerName(event.target.value)}
                    placeholder="Nama penerima pesanan"
                    className="mt-1.5 h-11 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-card)] px-3.5 text-[16px] text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)] sm:text-[14px]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="checkout-phone"
                    className="block text-[13px] leading-5 font-medium text-[var(--color-ink)]"
                  >
                    Nomor WhatsApp
                  </label>
                  <input
                    id="checkout-phone"
                    type="tel"
                    autoComplete="tel"
                    required
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    placeholder="0812 3456 7890 atau +62 812..."
                    className="mt-1.5 h-11 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-card)] px-3.5 font-mono text-[16px] text-[var(--color-ink)] placeholder:font-sans placeholder:text-[var(--color-ink-muted)] sm:text-[14px]"
                  />
                  <p className="mt-1 text-[12px] text-[var(--color-ink-muted)]">
                    Format 08, 62, atau +62 akan diseragamkan otomatis
                  </p>
                </div>
              </div>
            </section>

            {/* Kelompok 2: Ambil sendiri / Diantar & slot jam */}
            <section className="rounded-[14px] border border-[var(--color-hairline-strong)] bg-[var(--color-card)] p-5 sm:p-6">
              <h2 className="text-[16px] leading-6 font-medium text-[var(--color-ink)]">
                2. Cara terima dan jam
              </h2>
              <p className="mt-1 text-[13px] leading-5 text-[var(--color-ink-muted)]">
                Wilayah {batch.locationName} ({batch.locationTimezoneLabel})
              </p>

              <div
                role="radiogroup"
                aria-label="Pilih cara penerimaan pesanan"
                className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={method === "AMBIL"}
                  onClick={() => setMethod("AMBIL")}
                  className={`flex min-h-14 items-start gap-3 rounded-[10px] border p-3.5 text-left transition-colors duration-150 ${
                    method === "AMBIL"
                      ? "border-[var(--color-maroon)] bg-[var(--color-bg)] text-[var(--color-ink)]"
                      : "border-[var(--color-hairline-strong)] bg-[var(--color-card)] text-[var(--color-ink-secondary)] hover:bg-[var(--color-bg)]/60"
                  }`}
                >
                  <Store
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      method === "AMBIL"
                        ? "text-[var(--color-maroon)]"
                        : "text-[var(--color-ink-muted)]"
                    }`}
                    strokeWidth={1.5}
                  />
                  <div className="min-w-0">
                    <p className="text-[14px] font-medium text-[var(--color-ink)]">Ambil sendiri</p>
                    <p className="font-mono text-[12px] text-[var(--color-ink-muted)]">Rp0</p>
                  </div>
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={method === "ANTAR"}
                  onClick={() => setMethod("ANTAR")}
                  className={`flex min-h-14 items-start gap-3 rounded-[10px] border p-3.5 text-left transition-colors duration-150 ${
                    method === "ANTAR"
                      ? "border-[var(--color-maroon)] bg-[var(--color-bg)] text-[var(--color-ink)]"
                      : "border-[var(--color-hairline-strong)] bg-[var(--color-card)] text-[var(--color-ink-secondary)] hover:bg-[var(--color-bg)]/60"
                  }`}
                >
                  <Truck
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      method === "ANTAR"
                        ? "text-[var(--color-maroon)]"
                        : "text-[var(--color-ink-muted)]"
                    }`}
                    strokeWidth={1.5}
                  />
                  <div className="min-w-0">
                    <p className="text-[14px] font-medium text-[var(--color-ink)]">Diantar</p>
                    <p className="font-mono text-[12px] text-[var(--color-ink-muted)] tabular-nums">
                      Ongkir {formatRupiah(batch.shippingFlatFee)}
                    </p>
                  </div>
                </button>
              </div>

              {method === "AMBIL" ? (
                <div className="mt-4 flex items-start gap-2.5 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--color-bg)] p-3.5">
                  <MapPin
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-ink-muted)]"
                    strokeWidth={1.5}
                  />
                  <div className="min-w-0 text-[13px] leading-5">
                    <p className="font-medium text-[var(--color-ink)]">
                      Titik ambil {batch.locationName}
                    </p>
                    <p className="text-[var(--color-ink-secondary)]">{batch.pickupAddress}</p>
                  </div>
                </div>
              ) : (
                <div className="mt-4">
                  <label
                    htmlFor="checkout-address"
                    className="block text-[13px] leading-5 font-medium text-[var(--color-ink)]"
                  >
                    Alamat pengantaran ({batch.locationName})
                  </label>
                  <textarea
                    id="checkout-address"
                    rows={3}
                    required
                    value={address}
                    onChange={(event) => setAddress(event.target.value)}
                    placeholder="Nama jalan, nomor rumah, patokan, kecamatan"
                    className="mt-1.5 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-card)] p-3 text-[16px] text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)] sm:text-[14px]"
                  />
                </div>
              )}

              {/* Slot jam */}
              <div className="mt-5">
                <p className="text-[13px] leading-5 font-medium text-[var(--color-ink)]">
                  Pilih jam {method === "AMBIL" ? "pengambilan" : "pengantaran"} (
                  {formatDateOnlyId(batch.fulfillDate)})
                </p>
                <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {batch.timeSlots.map((slot) => {
                    const isSelected = slot === activeSlot;
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setTimeSlot(slot)}
                        className={`min-h-11 rounded-[8px] border px-3.5 py-2.5 text-left font-mono text-[13px] leading-5 tabular-nums transition-colors duration-150 ${
                          isSelected
                            ? "border-[var(--color-maroon)] bg-[var(--color-maroon)] text-[#fdfbf7]"
                            : "border-[var(--color-hairline-strong)] bg-[var(--color-bg)]/60 text-[var(--color-ink)] hover:bg-[var(--color-raised)]"
                        }`}
                      >
                        {formatTimeSlotDual(
                          batch.fulfillDate,
                          slot,
                          batch.locationTimezone,
                          deviceTimezone,
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          </div>

          {/* Kolom kanan: ringkasan pesanan & tombol konfirmasi */}
          <div className="min-w-0 lg:col-span-5">
            <section className="sticky top-24 rounded-[14px] border border-[var(--color-hairline-strong)] bg-[var(--color-card)] p-5 sm:p-6">
              <h2 className="text-[16px] leading-6 font-medium text-[var(--color-ink)]">
                3. Ringkasan pesanan
              </h2>
              <p className="mt-0.5 text-[13px] text-[var(--color-ink-muted)]">
                {totalItems} bungkus · {batch.locationName}
              </p>

              <div className="mt-4 divide-y divide-[var(--color-hairline)]">
                {items.map((item) => (
                  <div key={item.key} className="py-3.5 first:pt-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[14px] font-medium text-[var(--color-ink)]">
                          {item.productName} · {item.variantName}
                        </p>
                        {item.customRequest && (
                          <p className="mt-1 text-[12px] text-[var(--color-ink-secondary)]">
                            Request: {item.customRequest}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        aria-label={`Hapus ${item.productName}`}
                        onClick={() => removeItem(item.key)}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] text-[var(--color-ink-muted)] hover:bg-[var(--color-negative-soft)] hover:text-[var(--color-negative)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-3">
                      <div className="inline-flex items-center rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-bg)]">
                        <button
                          type="button"
                          aria-label="Kurangi"
                          onClick={() => updateItemQty(item.key, item.qty - 1)}
                          className="flex h-9 w-9 items-center justify-center text-[var(--color-ink)]"
                        >
                          <Minus className="h-3.5 w-3.5" strokeWidth={1.5} />
                        </button>
                        <span className="min-w-7 text-center font-mono text-[13px] tabular-nums">
                          {item.qty}
                        </span>
                        <button
                          type="button"
                          aria-label="Tambah"
                          onClick={() => updateItemQty(item.key, item.qty + 1)}
                          className="flex h-9 w-9 items-center justify-center text-[var(--color-ink)]"
                        >
                          <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                        </button>
                      </div>
                      <span className="font-mono text-[14px] text-[var(--color-ink)] tabular-nums">
                        {formatRupiah(item.unitPrice * item.qty)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 space-y-2 border-t border-[var(--color-hairline)] pt-4 text-[14px]">
                <div className="flex items-center justify-between text-[var(--color-ink-secondary)]">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">{formatRupiah(subtotal)}</span>
                </div>
                <div className="flex items-center justify-between text-[var(--color-ink-secondary)]">
                  <span>Ongkir ({method === "ANTAR" ? batch.locationName : "Ambil sendiri"})</span>
                  <span className="font-mono tabular-nums">{formatRupiah(shippingFee)}</span>
                </div>
                <div className="flex items-center justify-between border-t border-[var(--color-hairline)] pt-3 text-[16px] font-medium text-[var(--color-ink)]">
                  <span>Total bayar</span>
                  <motion.span
                    key={grandTotal}
                    initial={{ opacity: 0.5, y: 2 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                    className="font-mono tabular-nums"
                  >
                    {formatRupiah(grandTotal)}
                  </motion.span>
                </div>
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="mt-4 rounded-[8px] border border-[var(--color-negative)]/25 bg-[var(--color-negative-soft)] px-3.5 py-2.5 text-[13px] leading-5 text-[var(--color-negative)]"
                >
                  {errorMessage}
                </div>
              )}

              <motion.button
                type="submit"
                disabled={submitting}
                whileTap={PRESS_TAP}
                className="mt-5 flex min-h-12 w-full items-center justify-center rounded-[10px] bg-[var(--color-maroon)] px-4 text-[14px] font-medium text-[#fdfbf7] transition-colors duration-150 hover:bg-[var(--color-maroon-hover)] disabled:cursor-not-allowed disabled:opacity-55"
              >
                {submitting ? "Mengamankan kuota..." : `Buat pesanan · ${formatRupiah(grandTotal)}`}
              </motion.button>

              <p className="mt-3 text-[12px] leading-5 text-[var(--color-ink-muted)]">
                Total dihitung ulang di server dan kuota diamankan selama 30 menit untuk
                penyelesaian pembayaran.
              </p>
            </section>
          </div>
        </form>
      </main>
    </div>
  );
}
