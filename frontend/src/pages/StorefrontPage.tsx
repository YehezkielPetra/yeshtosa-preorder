import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  CalendarClock,
  Clock,
  Flame,
  MapPin,
  Minus,
  Plus,
  ShoppingBag,
  SlidersHorizontal,
} from "lucide-react";
import { BrandMark } from "../components/BrandMark";
import { CartDrawer } from "../components/CartDrawer";
import { ModalDialog } from "../components/ModalDialog";
import { RegionBadge } from "../components/RegionBadge";
import { useCart, type CartBatchMeta } from "../features/cart/CartContext";
import {
  ApiError,
  api,
  type CatalogBatch,
  type CatalogProduct,
  type CatalogResponse,
  type CatalogVariant,
} from "../lib/api";
import { formatRupiah } from "../lib/format";
import { EASE_OUT_EXPO, FADE_RISE_ITEM, PRESS_TAP } from "../lib/motion";
import {
  detectDeviceTimezone,
  formatDateOnlyId,
  formatDualTimezone,
  resolveTimezone,
} from "../lib/timezone";

interface CustomRequestModalState {
  product: CatalogProduct;
  variant: CatalogVariant;
  note: string;
  qty: number;
}

export function StorefrontPage() {
  const navigate = useNavigate();
  const {
    batch: cartBatch,
    items: cartItems,
    totalItems,
    subtotal,
    addItem,
    updateItemQty,
    getVariantQtyInCart,
  } = useCart();

  const [selectedSlug, setSelectedSlug] = useState<string>(
    () => cartBatch?.locationSlug ?? "makassar",
  );
  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [selectedBatchId, setSelectedBatchId] = useState<number | null>(
    () => cartBatch?.batchId ?? null,
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [cartOpen, setCartOpen] = useState<boolean>(false);
  const [requestModal, setRequestModal] = useState<CustomRequestModalState | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [now, setNow] = useState<Date>(() => new Date());

  const deviceTimezone = useMemo(() => detectDeviceTimezone(), []);
  const resolvedDeviceTz = useMemo(
    () => resolveTimezone(deviceTimezone, now),
    [deviceTimezone, now],
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);

    api
      .getCatalog(selectedSlug)
      .then((data) => {
        if (!active) return;
        setCatalog(data);
        setSelectedBatchId((prev) => {
          if (prev && data.batches.some((b) => b.id === prev)) {
            return prev;
          }
          return data.batches[0]?.id ?? null;
        });
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoadError(
          err instanceof ApiError
            ? err.message
            : "Gagal memuat katalog. Pastikan server backend sudah berjalan",
        );
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedSlug]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const locations = catalog?.locations ?? [];
  const activeLocation = catalog?.selected_location ?? null;
  const batches = catalog?.batches ?? [];
  const activeBatch: CatalogBatch | null =
    batches.find((b) => b.id === selectedBatchId) ?? batches[0] ?? null;

  function toCartBatchMeta(batch: CatalogBatch): CartBatchMeta {
    return {
      batchId: batch.id,
      locationSlug: batch.location_slug,
      locationName: batch.location_name,
      locationTimezone: batch.location_timezone,
      locationTimezoneLabel: batch.location_timezone_label,
      pickupAddress: activeLocation?.pickup_address ?? "",
      shippingFlatFee: activeLocation?.shipping_flat_fee ?? 0,
      fulfillDate: batch.fulfill_date,
      orderDeadline: batch.order_deadline,
      timeSlots: batch.time_slots,
    };
  }

  function confirmSwitchBatchIfNeeded(targetBatchId: number): boolean {
    if (cartBatch && cartItems.length > 0 && cartBatch.batchId !== targetBatchId) {
      return window.confirm(
        `Keranjang Anda berisi pesanan untuk ${cartBatch.locationName} (${formatDateOnlyId(cartBatch.fulfillDate)}). Mengganti batch akan mengosongkan keranjang sebelumnya. Lanjutkan?`,
      );
    }
    return true;
  }

  function handleAddRegularVariant(product: CatalogProduct, variant: CatalogVariant) {
    if (!activeBatch || variant.remaining <= 0) return;
    if (!confirmSwitchBatchIfNeeded(activeBatch.id)) return;

    const result = addItem({
      batch: toCartBatchMeta(activeBatch),
      productId: product.product_id,
      productName: product.name,
      variantId: variant.variant_id,
      variantName: variant.name,
      unitPrice: variant.price,
      qty: 1,
      maxRemaining: variant.remaining,
      allowsCustomRequest: false,
    });

    if (!result.ok && result.error) {
      setFeedbackMessage(result.error);
    } else {
      setFeedbackMessage(null);
    }
  }

  function openCustomRequestModal(product: CatalogProduct, variant: CatalogVariant) {
    if (!activeBatch || variant.remaining <= 0) return;
    setRequestError(null);
    setRequestModal({
      product,
      variant,
      note: "",
      qty: 1,
    });
  }

  function handleSubmitCustomRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!requestModal || !activeBatch) return;
    setRequestError(null);

    const cleanedNote = requestModal.note.trim();
    if (!cleanedNote) {
      setRequestError("Tuliskan catatan request rasa atau isian terlebih dahulu");
      return;
    }
    if (!confirmSwitchBatchIfNeeded(activeBatch.id)) {
      return;
    }

    const result = addItem({
      batch: toCartBatchMeta(activeBatch),
      productId: requestModal.product.product_id,
      productName: requestModal.product.name,
      variantId: requestModal.variant.variant_id,
      variantName: requestModal.variant.name,
      unitPrice: requestModal.variant.price,
      qty: requestModal.qty,
      maxRemaining: requestModal.variant.remaining,
      allowsCustomRequest: true,
      customRequest: cleanedNote,
    });

    if (!result.ok) {
      setRequestError(result.error ?? "Gagal menambahkan ke keranjang");
      return;
    }

    setRequestModal(null);
    setFeedbackMessage(`Ditambahkan: ${requestModal.product.name} (${requestModal.variant.name})`);
  }

  const localClockText = activeLocation
    ? formatDualTimezone(now, activeLocation.timezone, deviceTimezone, true)
    : "";

  return (
    <div
      className={`min-h-screen overflow-x-clip bg-[var(--color-bg)] text-[var(--color-ink)] ${
        totalItems > 0 ? "pb-24 lg:pb-16" : "pb-16"
      }`}
    >
      {/* Header navigasi tenang */}
      <header className="sticky top-0 z-20 border-b border-[var(--color-hairline)] bg-[var(--color-bg)]/95 backdrop-blur-[2px]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <Link to="/" className="inline-flex min-h-11 items-center">
            <BrandMark />
          </Link>

          <div className="flex items-center gap-3 sm:gap-5">
            {activeLocation && (
              <div className="hidden md:block">
                <RegionBadge
                  name={activeLocation.name}
                  timezoneLabel={activeLocation.timezone_label}
                  active
                />
              </div>
            )}

            <Link
              to="/admin/login"
              className="inline-flex min-h-11 items-center px-1 text-[14px] leading-5 text-[var(--color-ink-secondary)] transition-colors duration-150 hover:text-[var(--color-ink)]"
            >
              Admin
            </Link>

            {/* Tombol keranjang dengan follow-through halus pada badge jumlah */}
            <motion.button
              type="button"
              whileTap={PRESS_TAP}
              onClick={() => setCartOpen(true)}
              className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-[var(--color-hairline-strong)] bg-[var(--color-card)] px-3.5 text-[14px] font-medium text-[var(--color-ink)] transition-colors duration-150 hover:bg-[var(--color-raised)]"
            >
              <ShoppingBag
                className="h-4 w-4 text-[var(--color-maroon)]"
                strokeWidth={1.5}
              />
              <span className="hidden sm:inline">Keranjang</span>
              <motion.span
                key={totalItems}
                initial={{ scale: 1.18 }}
                animate={{ scale: 1 }}
                transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                className="font-mono text-[13px] text-[var(--color-maroon-ink)] tabular-nums"
              >
                {totalItems}
              </motion.span>
            </motion.button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-8 sm:px-6 sm:pt-12 lg:px-8 lg:pt-14">
        {/* Bagian atas: judul editorial + pemilih wilayah & jam dapur */}
        <motion.section
          initial="initial"
          animate="animate"
          variants={FADE_RISE_ITEM}
          className="grid grid-cols-1 gap-8 border-b border-[var(--color-hairline)] pb-8 lg:grid-cols-12 lg:items-end lg:pb-10"
        >
          <div className="min-w-0 lg:col-span-7">
            {activeLocation && (
              <RegionBadge
                name={activeLocation.name}
                timezoneLabel={activeLocation.timezone_label}
                active
              />
            )}
            <h1 className="mt-3 font-[var(--font-display)] text-[34px] leading-[1.08] font-normal tracking-[-0.02em] text-[var(--color-ink)] sm:text-[44px] lg:text-[50px]">
              Gogos panggang daun pisang, dipesan per batch
            </h1>
            <p className="mt-3 max-w-xl text-[15px] leading-6 text-[var(--color-ink-secondary)]">
              Pilih wilayah produksi Makassar atau Jakarta, tentukan rasa Pedas, Tidak Pedas, atau
              Request sesuai selera Anda, lalu pesan langsung tanpa membuat akun.
            </p>
          </div>

          <div className="min-w-0 space-y-3 lg:col-span-5">
            <p className="text-[13px] leading-5 font-medium text-[var(--color-ink)]">
              Pilih wilayah pre-order
            </p>
            <div
              role="radiogroup"
              aria-label="Pilih wilayah pre-order"
              className="grid grid-cols-2 gap-2.5"
            >
              {locations.map((loc) => {
                const isSelected = loc.slug === selectedSlug;
                return (
                  <motion.button
                    key={loc.slug}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    whileTap={PRESS_TAP}
                    onClick={() => setSelectedSlug(loc.slug)}
                    className={`flex min-h-12 items-center justify-between gap-2 rounded-[10px] border px-3.5 py-2.5 text-left transition-colors duration-150 ${
                      isSelected
                        ? "border-[var(--color-maroon)] bg-[var(--color-card)] text-[var(--color-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.05)]"
                        : "border-[var(--color-hairline-strong)] bg-[var(--color-raised)]/60 text-[var(--color-ink-secondary)] hover:bg-[var(--color-card)]"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <MapPin
                        className={`h-4 w-4 shrink-0 ${
                          isSelected
                            ? "text-[var(--color-maroon)]"
                            : "text-[var(--color-ink-muted)]"
                        }`}
                        strokeWidth={1.5}
                      />
                      <span className="truncate text-[14px] font-medium">{loc.name}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[12px] text-[var(--color-ink-muted)]">
                      {loc.timezone_label}
                    </span>
                  </motion.button>
                );
              })}
            </div>

            {activeLocation && (
              <div className="flex items-start gap-2 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--color-card)] px-3.5 py-2.5 text-[12px] leading-5 text-[var(--color-ink-secondary)]">
                <Clock
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-ink-muted)]"
                  strokeWidth={1.5}
                />
                <div className="min-w-0">
                  <p className="break-words font-mono text-[var(--color-ink)] tabular-nums">
                    {localClockText}
                  </p>
                  {resolvedDeviceTz && (
                    <p className="text-[var(--color-ink-muted)]">
                      Zona perangkat: {resolvedDeviceTz.label}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </motion.section>

        {loadError && (
          <div
            role="alert"
            className="mt-6 rounded-[10px] border border-[var(--color-negative)]/25 bg-[var(--color-negative-soft)] px-4 py-3 text-[14px] text-[var(--color-negative)]"
          >
            {loadError}
          </div>
        )}

        {feedbackMessage && (
          <div
            role="status"
            className="mt-6 rounded-[10px] border border-[var(--color-hairline-strong)] bg-[var(--color-card)] px-4 py-3 text-[14px] text-[var(--color-ink)]"
          >
            {feedbackMessage}
          </div>
        )}

        {/* Pemilih batch terbuka */}
        {loading ? (
          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-72 rounded-[14px] border border-[var(--color-hairline)] bg-[var(--color-card)] p-5"
              />
            ))}
          </div>
        ) : !activeBatch ? (
          <section className="mt-8 rounded-[14px] border border-[var(--color-hairline)] bg-[var(--color-card)] p-8 text-center">
            <CalendarClock
              className="mx-auto h-5 w-5 text-[var(--color-ink-muted)]"
              strokeWidth={1.5}
            />
            <h2 className="mt-3 text-[18px] font-medium text-[var(--color-ink)]">
              Belum ada batch terbuka untuk {activeLocation?.name ?? "wilayah ini"}
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-[14px] leading-6 text-[var(--color-ink-secondary)]">
              Jadwal pre-order berikutnya belum dibuka atau batas pesan batch terbaru sudah lewat.
              Coba pilih wilayah lain atau cek kembali nanti.
            </p>
          </section>
        ) : (
          <>
            <section className="mt-8 space-y-3">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <h2 className="text-[16px] leading-6 font-medium text-[var(--color-ink)]">
                  Jadwal batch {activeBatch.location_name}
                </h2>
                <p className="break-words font-mono text-[12px] text-[var(--color-ink-secondary)] tabular-nums">
                  Batas pesan:{" "}
                  {formatDualTimezone(
                    activeBatch.order_deadline,
                    activeBatch.location_timezone,
                    deviceTimezone,
                    true,
                  )}
                </p>
              </div>

              <div className="flex flex-wrap gap-2.5">
                {batches.map((b) => {
                  const isSelected = b.id === activeBatch.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setSelectedBatchId(b.id)}
                      className={`min-h-11 rounded-[10px] border px-4 py-2 text-left text-[13px] transition-colors duration-150 ${
                        isSelected
                          ? "border-[var(--color-maroon)] bg-[var(--color-card)] font-medium text-[var(--color-ink)]"
                          : "border-[var(--color-hairline-strong)] bg-[var(--color-raised)]/50 text-[var(--color-ink-secondary)] hover:bg-[var(--color-card)]"
                      }`}
                    >
                      <span className="block">{formatDateOnlyId(b.fulfill_date)}</span>
                      {b.notes && (
                        <span className="block text-[12px] font-normal text-[var(--color-ink-muted)]">
                          {b.notes}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Katalog 3 rasa Gogos */}
            <section className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {activeBatch.products.map((product) => (
                <article
                  key={product.product_id}
                  className="flex min-w-0 flex-col rounded-[14px] border border-[var(--color-hairline-strong)] bg-[var(--color-card)] p-5 shadow-[0_1px_2px_rgba(31,27,22,0.04)]"
                >
                  <div className="flex items-start justify-between gap-2 border-b border-[var(--color-hairline)] pb-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        {product.allows_custom_request ? (
                          <SlidersHorizontal
                            className="h-4 w-4 shrink-0 text-[var(--color-maroon-ink)]"
                            strokeWidth={1.5}
                          />
                        ) : (
                          <Flame
                            className="h-4 w-4 shrink-0 text-[var(--color-ink-muted)]"
                            strokeWidth={1.5}
                          />
                        )}
                        <h3 className="text-[17px] leading-6 font-medium text-[var(--color-ink)]">
                          {product.name}
                        </h3>
                      </div>
                      <p className="mt-1.5 text-[14px] leading-5 text-[var(--color-ink-secondary)]">
                        {product.description}
                      </p>
                    </div>
                  </div>

                  {/* Daftar varian ukuran */}
                  <div className="mt-4 flex-1 divide-y divide-[var(--color-hairline)]">
                    {product.variants.map((variant) => {
                      const isSameBatch = cartBatch?.batchId === activeBatch.id;
                      const qtyInCart = isSameBatch ? getVariantQtyInCart(variant.variant_id) : 0;
                      const regularKey = `${variant.variant_id}::`;
                      const soldOut = variant.remaining <= 0;

                      return (
                        <div
                          key={variant.variant_id}
                          className="flex items-center justify-between gap-3 py-3.5 first:pt-1 last:pb-0"
                        >
                          <div className="min-w-0">
                            <p className="text-[14px] leading-5 font-medium text-[var(--color-ink)]">
                              {variant.name}
                            </p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-[13px] tabular-nums">
                              <span className="text-[var(--color-ink)]">
                                {formatRupiah(variant.price)}
                              </span>
                              <span
                                className={
                                  soldOut
                                    ? "text-[var(--color-negative)]"
                                    : "text-[var(--color-ink-muted)]"
                                }
                              >
                                {soldOut ? "Habis" : `Sisa ${variant.remaining}`}
                              </span>
                            </div>
                          </div>

                          <div className="shrink-0">
                            {soldOut ? (
                              <span className="inline-flex min-h-10 items-center font-mono text-[12px] text-[var(--color-ink-muted)]">
                                Habis
                              </span>
                            ) : product.allows_custom_request ? (
                              <motion.button
                                type="button"
                                whileTap={PRESS_TAP}
                                onClick={() => openCustomRequestModal(product, variant)}
                                className="inline-flex min-h-11 items-center gap-1.5 rounded-[8px] border border-[var(--color-maroon)]/35 bg-[var(--color-maroon-soft)] px-3 text-[13px] font-medium text-[var(--color-maroon-ink)] transition-colors duration-150 hover:bg-[var(--color-maroon)] hover:text-[#fdfbf7]"
                              >
                                <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                                <span>{qtyInCart > 0 ? `Request (${qtyInCart})` : "Request"}</span>
                              </motion.button>
                            ) : qtyInCart > 0 ? (
                              <div className="inline-flex items-center rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-bg)]">
                                <button
                                  type="button"
                                  aria-label={`Kurangi ${product.name} ${variant.name}`}
                                  onClick={() => updateItemQty(regularKey, qtyInCart - 1)}
                                  className="flex h-11 w-10 items-center justify-center text-[var(--color-ink)] hover:bg-[var(--color-raised)]"
                                >
                                  <Minus className="h-3.5 w-3.5" strokeWidth={1.5} />
                                </button>
                                <span className="min-w-7 text-center font-mono text-[14px] font-medium text-[var(--color-ink)] tabular-nums">
                                  {qtyInCart}
                                </span>
                                <button
                                  type="button"
                                  aria-label={`Tambah ${product.name} ${variant.name}`}
                                  disabled={qtyInCart >= variant.remaining}
                                  onClick={() => handleAddRegularVariant(product, variant)}
                                  className="flex h-11 w-10 items-center justify-center text-[var(--color-ink)] hover:bg-[var(--color-raised)] disabled:opacity-40"
                                >
                                  <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                                </button>
                              </div>
                            ) : (
                              <motion.button
                                type="button"
                                whileTap={PRESS_TAP}
                                onClick={() => handleAddRegularVariant(product, variant)}
                                className="inline-flex min-h-11 items-center gap-1.5 rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-bg)] px-3.5 text-[13px] font-medium text-[var(--color-ink)] transition-colors duration-150 hover:border-[var(--color-maroon)] hover:bg-[var(--color-maroon)] hover:text-[#fdfbf7]"
                              >
                                <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                                <span>Tambah</span>
                              </motion.button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </article>
              ))}
            </section>
          </>
        )}
      </main>

      {/* Sticky mobile cart bar di area jempol (Fitts's law) */}
      {totalItems > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--color-hairline-strong)] bg-[var(--color-card)]/98 px-4 py-3 shadow-[0_-4px_16px_rgba(31,27,22,0.08)] lg:hidden">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="min-w-0 text-left"
            >
              <p className="text-[12px] text-[var(--color-ink-muted)]">
                {totalItems} bungkus · {cartBatch?.locationName}
              </p>
              <p className="font-mono text-[16px] font-medium text-[var(--color-ink)] tabular-nums">
                {formatRupiah(subtotal)}
              </p>
            </button>
            <motion.button
              type="button"
              whileTap={PRESS_TAP}
              onClick={() => navigate("/checkout")}
              className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-[10px] bg-[var(--color-maroon)] px-5 text-[14px] font-medium text-[#fdfbf7] hover:bg-[var(--color-maroon-hover)]"
            >
              Checkout
            </motion.button>
          </div>
        </div>
      )}

      {/* Drawer keranjang */}
      <CartDrawer open={cartOpen} onClose={() => setCartOpen(false)} />

      {/* Modal catatan kustom untuk Gogos Request */}
      <ModalDialog
        open={requestModal !== null}
        title={
          requestModal
            ? `${requestModal.product.name} · Ukuran ${requestModal.variant.name}`
            : "Atur request gogos"
        }
        description={
          requestModal
            ? `${formatRupiah(requestModal.variant.price)} per bungkus · Sisa kuota ${requestModal.variant.remaining}`
            : undefined
        }
        onClose={() => setRequestModal(null)}
      >
        {requestModal && (
          <form onSubmit={handleSubmitCustomRequest} className="space-y-4">
            <div>
              <label
                htmlFor="custom-request-note"
                className="block text-[13px] leading-5 font-medium text-[var(--color-ink)]"
              >
                Catatan request rasa atau isian
              </label>
              <textarea
                id="custom-request-note"
                rows={3}
                maxLength={250}
                required
                value={requestModal.note}
                onChange={(event) =>
                  setRequestModal((prev) => (prev ? { ...prev, note: event.target.value } : null))
                }
                placeholder="Contoh: pedas sedang, ekstra abon, tanpa daun bawang"
                className="mt-1.5 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-card)] p-3 text-[16px] text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)] sm:text-[14px]"
              />
              <p className="mt-1 text-[12px] text-[var(--color-ink-muted)]">
                Anda dapat menambahkan beberapa catatan berbeda untuk ukuran yang sama
              </p>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[13px] font-medium text-[var(--color-ink)]">Jumlah</span>
              <div className="inline-flex items-center rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-bg)]">
                <button
                  type="button"
                  aria-label="Kurangi jumlah"
                  onClick={() =>
                    setRequestModal((prev) =>
                      prev ? { ...prev, qty: Math.max(1, prev.qty - 1) } : null,
                    )
                  }
                  className="flex h-11 w-11 items-center justify-center text-[var(--color-ink)] hover:bg-[var(--color-raised)]"
                >
                  <Minus className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
                <span className="min-w-9 text-center font-mono text-[14px] font-medium tabular-nums">
                  {requestModal.qty}
                </span>
                <button
                  type="button"
                  aria-label="Tambah jumlah"
                  onClick={() =>
                    setRequestModal((prev) =>
                      prev
                        ? { ...prev, qty: Math.min(prev.variant.remaining, prev.qty + 1) }
                        : null,
                    )
                  }
                  className="flex h-11 w-11 items-center justify-center text-[var(--color-ink)] hover:bg-[var(--color-raised)]"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              </div>
            </div>

            {requestError && (
              <div
                role="alert"
                className="rounded-[8px] border border-[var(--color-negative)]/25 bg-[var(--color-negative-soft)] px-3.5 py-2.5 text-[13px] text-[var(--color-negative)]"
              >
                {requestError}
              </div>
            )}

            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setRequestModal(null)}
                className="min-h-11 rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-card)] px-4 text-[14px] font-medium text-[var(--color-ink)] hover:bg-[var(--color-raised)]"
              >
                Batal
              </button>
              <motion.button
                type="submit"
                whileTap={PRESS_TAP}
                className="min-h-11 rounded-[8px] bg-[var(--color-maroon)] px-4 text-[14px] font-medium text-[#fdfbf7] hover:bg-[var(--color-maroon-hover)]"
              >
                Tambah ke keranjang · {formatRupiah(requestModal.variant.price * requestModal.qty)}
              </motion.button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}
