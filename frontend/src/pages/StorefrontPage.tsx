import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  ArrowUp,
  CalendarClock,
  Clock,
  MapPin,
  Menu,
  Minus,
  Plus,
  ShoppingBag,
  SlidersHorizontal,
  X,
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
import { resolveProductImage } from "../lib/productImages";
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

const NAV_LINKS = [
  { href: "#beranda", label: "Beranda" },
  { href: "#menu-gogos", label: "Menu Gogos" },
  { href: "#cara-pesan", label: "Cara Pesan" },
  { href: "#wilayah", label: "Wilayah" },
] as const;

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
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);
  const [activeNavHref, setActiveNavHref] = useState<string>("#beranda");
  const [showScrollTop, setShowScrollTop] = useState<boolean>(false);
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

  useEffect(() => {
    const onScroll = () => setShowScrollTop(window.scrollY > 420);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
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
    setFeedbackMessage(
      `Ditambahkan ke keranjang: ${requestModal.product.name} ukuran ${requestModal.variant.name}`,
    );
  }

  function handleSelectRegionAndScroll(slug: string) {
    setSelectedSlug(slug);
    const el = document.getElementById("menu-gogos");
    if (el) {
      el.scrollIntoView({ behavior: "smooth" });
    }
  }

  const localClockText = activeLocation
    ? formatDualTimezone(now, activeLocation.timezone, deviceTimezone, true)
    : "";

  return (
    <div
      id="beranda"
      className={`min-h-screen overflow-x-clip bg-[var(--color-bg)] text-[var(--color-ink)] ${
        totalItems > 0 ? "pb-20 lg:pb-0" : ""
      }`}
    >
      {/* 1. Top utility bar merah maroon solid (gaya rumah kuliner klasik-modern) */}
      <div className="bg-[var(--color-maroon)] text-[#fdfbf7]">
        <div className="mx-auto flex h-10 max-w-6xl items-center justify-between gap-4 px-4 text-[12px] leading-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 truncate">
            <span className="truncate text-[#fdfbf7]/90">
              Pre-order Gogos Yeshtosa · Makassar (WITA) &amp; Jakarta (WIB)
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-4">
            <Link
              to="/admin/login"
              className="text-[#fdfbf7]/85 transition-colors duration-150 hover:text-[#fdfbf7]"
            >
              Masuk admin
            </Link>
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="inline-flex items-center gap-1.5 font-medium text-[#fdfbf7] transition-opacity duration-150 hover:opacity-90"
            >
              <ShoppingBag className="h-4 w-4" strokeWidth={1.5} />
              <motion.span
                key={totalItems}
                initial={{ scale: 1.2 }}
                animate={{ scale: 1 }}
                transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                className="font-mono tabular-nums"
              >
                {totalItems}
              </motion.span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. Brand mark tengah editorial */}
      <div className="bg-[var(--color-bg)] pt-6 pb-4 text-center sm:pt-8 sm:pb-5">
        <Link to="/" className="inline-block">
          <BrandMark variant="editorial" />
        </Link>
      </div>

      {/* 3. Navigasi utama sticky */}
      <header className="sticky top-0 z-30 border-y border-[var(--color-hairline)] bg-[var(--color-bg)]/96 backdrop-blur-[2px]">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6 lg:justify-center lg:px-8">
          {/* Mobile menu button */}
          <button
            type="button"
            aria-label="Buka menu navigasi"
            aria-expanded={mobileNavOpen}
            onClick={() => setMobileNavOpen((prev) => !prev)}
            className="flex h-11 w-11 items-center justify-center rounded-[8px] text-[var(--color-ink)] hover:bg-[var(--color-raised)] lg:hidden"
          >
            {mobileNavOpen ? (
              <X className="h-5 w-5" strokeWidth={1.5} />
            ) : (
              <Menu className="h-5 w-5" strokeWidth={1.5} />
            )}
          </button>

          {/* Wilayah aktif ringkas di mobile */}
          <div className="lg:hidden">
            {activeLocation && (
              <RegionBadge
                name={activeLocation.name}
                timezoneLabel={activeLocation.timezone_label}
                active
              />
            )}
          </div>

          {/* Desktop horizontal nav */}
          <nav aria-label="Navigasi utama" className="hidden items-center gap-2 lg:flex">
            {NAV_LINKS.map((item) => {
              const isActive = activeNavHref === item.href;
              return (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setActiveNavHref(item.href)}
                  className={`inline-flex h-10 items-center rounded-[8px] px-4 text-[14px] leading-5 transition-colors duration-150 ${
                    isActive
                      ? "bg-[var(--color-maroon)] font-medium text-[#fdfbf7]"
                      : "text-[var(--color-ink)] hover:bg-[var(--color-raised)]"
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="ml-4 inline-flex h-10 items-center gap-2 rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-card)] px-3.5 text-[13px] font-medium text-[var(--color-ink)] transition-colors duration-150 hover:bg-[var(--color-raised)]"
            >
              <ShoppingBag className="h-4 w-4 text-[var(--color-maroon)]" strokeWidth={1.5} />
              <span>Keranjang</span>
              <span className="font-mono text-[12px] text-[var(--color-maroon-ink)] tabular-nums">
                ({totalItems})
              </span>
            </button>
          </nav>

          {/* Keranjang di kanan pada mobile */}
          <button
            type="button"
            aria-label="Buka keranjang"
            onClick={() => setCartOpen(true)}
            className="inline-flex h-11 items-center gap-1.5 rounded-[8px] px-2.5 text-[13px] font-medium text-[var(--color-ink)] hover:bg-[var(--color-raised)] lg:hidden"
          >
            <ShoppingBag className="h-4 w-4 text-[var(--color-maroon)]" strokeWidth={1.5} />
            <span className="font-mono tabular-nums">{totalItems}</span>
          </button>
        </div>

        {/* Mobile dropdown nav */}
        {mobileNavOpen && (
          <nav
            aria-label="Navigasi mobile"
            className="border-t border-[var(--color-hairline)] bg-[var(--color-card)] px-4 py-3 lg:hidden"
          >
            <div className="flex flex-col gap-1">
              {NAV_LINKS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileNavOpen(false)}
                  className="flex min-h-11 items-center rounded-[8px] px-3 text-[15px] text-[var(--color-ink)] hover:bg-[var(--color-raised)]"
                >
                  {item.label}
                </a>
              ))}
              <Link
                to="/admin/login"
                onClick={() => setMobileNavOpen(false)}
                className="flex min-h-11 items-center rounded-[8px] px-3 text-[15px] text-[var(--color-ink-secondary)] hover:bg-[var(--color-raised)]"
              >
                Masuk admin
              </Link>
            </div>
          </nav>
        )}
      </header>

      <main>
        {/* 4. HERO ASIMETRIS BERBINGKAI EMAS (terinspirasi Eaton Hero) */}
        <section className="mx-auto max-w-6xl px-4 pt-8 pb-12 sm:px-6 sm:pt-12 sm:pb-16 lg:px-8 lg:pt-14 lg:pb-20">
          <motion.div
            initial="initial"
            animate="animate"
            variants={FADE_RISE_ITEM}
            className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12"
          >
            {/* Kiri: bingkai taupe + garis tipis emas + foto kuliner utama Gogos */}
            <div className="relative min-w-0 lg:col-span-7">
              <div className="relative rounded-[12px] border border-[var(--color-gold)] bg-[var(--color-taupe)] p-3 sm:p-5">
                <img
                  src="/images/hero-gogos.jpg"
                  alt="Gogos panggang daun pisang khas Makassar Yeshtosa dengan isian abon gurih dan pedas"
                  width={1200}
                  height={900}
                  fetchPriority="high"
                  className="aspect-[4/3] w-full rounded-[8px] object-cover shadow-[0_12px_28px_rgba(31,27,22,0.10)]"
                />
              </div>
            </div>

            {/* Kanan: ruang tenang dengan judul serif, garis emas, pemilih wilayah, & CTA */}
            <div className="min-w-0 lg:col-span-5">
              <p className="font-mono text-[12px] leading-4 text-[var(--color-maroon-ink)]">
                Pre-order resmi · Makassar &amp; Jakarta
              </p>

              <h1 className="mt-3 font-[var(--font-display)] text-[36px] leading-[1.08] font-normal tracking-[-0.02em] text-[var(--color-ink)] sm:text-[44px] lg:text-[48px]">
                Gogos Panggang Daun Pisang
              </h1>

              <p className="mt-2 font-[var(--font-display)] text-[20px] leading-7 font-normal text-[var(--color-maroon)]">
                Tiga rasa, tiga ukuran, segar per batch
              </p>

              <div className="my-5 h-[2px] w-16 bg-[var(--color-gold)]" aria-hidden="true" />

              <p className="text-[15px] leading-7 text-[var(--color-ink-secondary)]">
                Ketan pulen panggang daun pisang khas Makassar dalam pilihan rasa Pedas, Tidak
                Pedas, dan Request yang bisa Anda atur sendiri. Pesan langsung tanpa daftar akun.
              </p>

              {/* Pemilih wilayah Makassar / Jakarta */}
              <div className="mt-6">
                <p className="text-[13px] font-medium text-[var(--color-ink)]">
                  Pilih wilayah pre-order
                </p>
                <div
                  role="radiogroup"
                  aria-label="Pilih wilayah pre-order"
                  className="mt-2.5 grid grid-cols-2 gap-2.5"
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
                        className={`flex min-h-11 items-center justify-between gap-2 rounded-[8px] border px-3.5 py-2.5 text-left transition-colors duration-150 ${
                          isSelected
                            ? "border-[var(--color-maroon)] bg-[var(--color-card)] text-[var(--color-ink)] shadow-[0_1px_2px_rgba(31,27,22,0.06)]"
                            : "border-[var(--color-hairline-strong)] bg-[var(--color-raised)]/60 text-[var(--color-ink-secondary)] hover:bg-[var(--color-card)]"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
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
              </div>

              <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
                <motion.a
                  href="#menu-gogos"
                  whileTap={PRESS_TAP}
                  className="inline-flex min-h-12 items-center justify-center rounded-[8px] bg-[var(--color-maroon)] px-6 text-[14px] font-medium text-[#fdfbf7] transition-colors duration-150 hover:bg-[var(--color-maroon-hover)] sm:min-h-11"
                >
                  Pesan sekarang
                </motion.a>
                <a
                  href="#wilayah"
                  className="inline-flex min-h-12 items-center justify-center rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-card)] px-5 text-[14px] font-medium text-[var(--color-ink)] transition-colors duration-150 hover:bg-[var(--color-raised)] sm:min-h-11"
                >
                  Jadwal &amp; lokasi
                </a>
              </div>
            </div>
          </motion.div>
        </section>

        {/* 5. DUA BLOK EDITORIAL HIGHLIGHT BERGANTIAN (gaya Eaton Bakery & Restaurant) */}
        <section className="border-t border-[var(--color-hairline)] bg-[var(--color-card)]/60 py-14 sm:py-20">
          <div className="mx-auto max-w-6xl space-y-16 px-4 sm:px-6 lg:space-y-24 lg:px-8">
            {/* Highlight 1: Teks kiri, dual staggered photos + aksen pita maroon di kanan */}
            <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
              <div className="min-w-0 lg:col-span-5">
                <p className="font-mono text-[12px] text-[var(--color-maroon-ink)]">
                  Resep rumahan Yeshtosa
                </p>
                <h2 className="mt-2 font-[var(--font-display)] text-[30px] leading-[1.14] font-normal text-[var(--color-ink)] sm:text-[36px]">
                  Dipanggang segar di setiap batch
                </h2>
                <div className="my-4 h-[2px] w-14 bg-[var(--color-gold)]" aria-hidden="true" />
                <p className="text-[15px] leading-7 text-[var(--color-ink-secondary)]">
                  Setiap bungkus gogos dibuat terbatas mengikuti kuota batch agar aroma daun pisang
                  panggang, pulennya ketan, dan gurihnya isian selalu tiba hangat saat diambil atau
                  diantar.
                </p>
                <a
                  href="#menu-gogos"
                  className="mt-6 inline-flex min-h-11 items-center justify-center rounded-[8px] bg-[var(--color-maroon)] px-5 text-[14px] font-medium text-[#fdfbf7] transition-colors duration-150 hover:bg-[var(--color-maroon-hover)]"
                >
                  Lihat menu gogos
                </a>
              </div>

              <div className="grid grid-cols-2 items-center gap-4 sm:gap-6 lg:col-span-7">
                <div className="relative pl-2.5 sm:pl-3">
                  <span
                    aria-hidden="true"
                    className="absolute top-6 bottom-6 left-0 w-1.5 rounded-full bg-[var(--color-maroon)]"
                  />
                  <img
                    src="/images/gogos-pedas.jpg"
                    alt="Gogos Pedas Yeshtosa dibelah memperlihatkan isian pedas gurih"
                    loading="lazy"
                    className="aspect-square w-full rounded-[10px] object-cover shadow-[0_8px_20px_rgba(31,27,22,0.08)]"
                  />
                </div>
                <div className="relative pt-6 pr-2.5 sm:pt-10 sm:pr-3">
                  <span
                    aria-hidden="true"
                    className="absolute top-14 right-0 bottom-6 w-1.5 rounded-full bg-[var(--color-maroon)]"
                  />
                  <img
                    src="/images/gogos-tidak-pedas.jpg"
                    alt="Gogos Tidak Pedas Yeshtosa rasa original gurih"
                    loading="lazy"
                    className="aspect-square w-full rounded-[10px] object-cover shadow-[0_8px_20px_rgba(31,27,22,0.08)]"
                  />
                </div>
              </div>
            </div>

            {/* Highlight 2: Reversed — foto 3 ukuran & request di kiri, teks kanan */}
            <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
              <div className="order-2 min-w-0 lg:order-1 lg:col-span-6">
                <div className="rounded-[12px] border border-[var(--color-gold)] bg-[var(--color-taupe)] p-3 sm:p-4">
                  <img
                    src="/images/gogos-request.jpg"
                    alt="Tiga ukuran Gogos Yeshtosa Kecil, Besar, dan Jumbo dengan pilihan bumbu request"
                    loading="lazy"
                    className="aspect-square w-full rounded-[8px] object-cover shadow-[0_8px_20px_rgba(31,27,22,0.08)]"
                  />
                </div>
              </div>

              <div className="order-1 min-w-0 lg:order-2 lg:col-span-6">
                <p className="font-mono text-[12px] text-[var(--color-maroon-ink)]">
                  Tiga ukuran &amp; pilihan request
                </p>
                <h2 className="mt-2 font-[var(--font-display)] text-[30px] leading-[1.14] font-normal text-[var(--color-ink)] sm:text-[36px]">
                  Atur sendiri rasa lewat Gogos Request
                </h2>
                <div className="my-4 h-[2px] w-14 bg-[var(--color-gold)]" aria-hidden="true" />
                <p className="text-[15px] leading-7 text-[var(--color-ink-secondary)]">
                  Punya preferensi kepedasan tertentu atau ingin catatan khusus untuk keluarga?
                  Pilih varian Gogos Request dan tuliskan permintaan Anda langsung saat menambahkan
                  ke keranjang.
                </p>

                <dl className="mt-6 grid grid-cols-3 gap-3 border-y border-[var(--color-hairline)] py-4">
                  <div>
                    <dt className="text-[12px] text-[var(--color-ink-muted)]">Ukuran Kecil</dt>
                    <dd className="mt-1 font-mono text-[15px] font-medium text-[var(--color-ink)] tabular-nums">
                      Rp14.000
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[12px] text-[var(--color-ink-muted)]">Ukuran Besar</dt>
                    <dd className="mt-1 font-mono text-[15px] font-medium text-[var(--color-ink)] tabular-nums">
                      Rp16.500
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[12px] text-[var(--color-ink-muted)]">Ukuran Jumbo</dt>
                    <dd className="mt-1 font-mono text-[15px] font-medium text-[var(--color-ink)] tabular-nums">
                      Rp22.000
                    </dd>
                  </div>
                </dl>

                <a
                  href="#menu-gogos"
                  className="mt-6 inline-flex min-h-11 items-center justify-center rounded-[8px] border border-[var(--color-maroon)] bg-[var(--color-card)] px-5 text-[14px] font-medium text-[var(--color-maroon-ink)] transition-colors duration-150 hover:bg-[var(--color-maroon)] hover:text-[#fdfbf7]"
                >
                  Pilih ukuran dan rasa
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* 6. SEKSI KATALOG UTAMA: MENU GOGOS YESHTOSA (terinspirasi OUR PRODUCTS) */}
        <section
          id="menu-gogos"
          className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:px-6 sm:py-20 lg:px-8"
        >
          <div className="text-center">
            <h2 className="font-[var(--font-display)] text-[32px] leading-[1.15] font-normal text-[var(--color-ink)] sm:text-[38px]">
              Menu Gogos Yeshtosa
            </h2>
            <div className="mx-auto mt-3 h-[2px] w-full bg-[var(--color-gold)]/80" />
          </div>

          {/* Panel pemilih wilayah, tanggal batch, dan jam dapur */}
          <div className="mt-8 rounded-[12px] border border-[var(--color-hairline-strong)] bg-[var(--color-card)] p-4 sm:p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-1 text-[13px] font-medium text-[var(--color-ink-secondary)]">
                  Wilayah:
                </span>
                {locations.map((loc) => {
                  const isSelected = loc.slug === selectedSlug;
                  return (
                    <button
                      key={loc.slug}
                      type="button"
                      onClick={() => setSelectedSlug(loc.slug)}
                      className={`min-h-10 rounded-[8px] border px-3.5 text-[13px] font-medium transition-colors duration-150 ${
                        isSelected
                          ? "border-[var(--color-maroon)] bg-[var(--color-maroon)] text-[#fdfbf7]"
                          : "border-[var(--color-hairline-strong)] bg-[var(--color-bg)] text-[var(--color-ink)] hover:bg-[var(--color-raised)]"
                      }`}
                    >
                      {loc.name} · {loc.timezone_label}
                    </button>
                  );
                })}
              </div>

              {activeLocation && (
                <div className="flex items-center gap-2 text-[12px] text-[var(--color-ink-secondary)]">
                  <Clock className="h-4 w-4 shrink-0 text-[var(--color-ink-muted)]" strokeWidth={1.5} />
                  <span className="break-words font-mono text-[var(--color-ink)] tabular-nums">
                    {localClockText}
                  </span>
                </div>
              )}
            </div>

            {activeBatch && (
              <div className="mt-4 flex flex-col gap-3 border-t border-[var(--color-hairline)] pt-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13px] text-[var(--color-ink-secondary)]">
                    Tanggal batch:
                  </span>
                  {batches.map((b) => {
                    const isSelected = b.id === activeBatch.id;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setSelectedBatchId(b.id)}
                        className={`min-h-9 rounded-[6px] border px-3 text-[13px] transition-colors duration-150 ${
                          isSelected
                            ? "border-[var(--color-maroon)] bg-[var(--color-maroon-soft)] font-medium text-[var(--color-maroon-ink)]"
                            : "border-[var(--color-hairline-strong)] bg-[var(--color-bg)] text-[var(--color-ink-secondary)] hover:text-[var(--color-ink)]"
                        }`}
                      >
                        {formatDateOnlyId(b.fulfill_date)}
                      </button>
                    );
                  })}
                </div>

                <p className="break-words font-mono text-[12px] text-[var(--color-ink-secondary)] tabular-nums">
                  Batas pesan:{" "}
                  <span className="text-[var(--color-ink)]">
                    {formatDualTimezone(
                      activeBatch.order_deadline,
                      activeBatch.location_timezone,
                      deviceTimezone,
                      true,
                    )}
                  </span>
                </p>
              </div>
            )}
          </div>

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
              className="mt-6 rounded-[10px] border border-[var(--color-gold)] bg-[var(--color-card)] px-4 py-3 text-[14px] text-[var(--color-ink)]"
            >
              {feedbackMessage}
            </div>
          )}

          {loading ? (
            <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
              {[1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="h-[460px] rounded-[14px] border border-[var(--color-hairline)] bg-[var(--color-card)]"
                />
              ))}
            </div>
          ) : !activeBatch ? (
            <div className="mt-8 rounded-[14px] border border-[var(--color-hairline)] bg-[var(--color-card)] p-10 text-center">
              <CalendarClock
                className="mx-auto h-6 w-6 text-[var(--color-ink-muted)]"
                strokeWidth={1.5}
              />
              <h3 className="mt-3 text-[18px] font-medium text-[var(--color-ink)]">
                Belum ada batch terbuka untuk {activeLocation?.name ?? "wilayah ini"}
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-[14px] leading-6 text-[var(--color-ink-secondary)]">
                Jadwal pre-order berikutnya belum dibuka atau batas pesan batch terbaru sudah lewat.
                Coba pilih wilayah lain di atas.
              </p>
            </div>
          ) : (
            <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {activeBatch.products.map((product) => {
                const imgSrc = resolveProductImage(product.slug, product.image_url);
                return (
                  <article
                    key={product.product_id}
                    className="flex min-w-0 flex-col overflow-hidden rounded-[14px] border border-[var(--color-hairline-strong)] bg-[var(--color-card)] shadow-[0_2px_10px_rgba(31,27,22,0.04)]"
                  >
                    {/* Foto produk 1:1 persegi */}
                    <div className="relative bg-[var(--color-bg)]">
                      <img
                        src={imgSrc}
                        alt={product.name}
                        loading="lazy"
                        className="aspect-square w-full object-cover"
                      />
                      <span className="absolute top-3 left-3 rounded-[6px] bg-[var(--color-card)]/92 px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--color-maroon-ink)]">
                        {product.allows_custom_request ? "Request kustom" : "Pre-Order"}
                      </span>
                    </div>

                    {/* Isi kartu */}
                    <div className="flex flex-1 flex-col p-5">
                      <div className="border-b border-[var(--color-hairline)] pb-4 text-center">
                        <h3 className="font-[var(--font-display)] text-[22px] leading-7 font-medium text-[var(--color-ink)]">
                          {product.name}
                        </h3>
                        <p className="mt-1.5 text-[13px] leading-5 text-[var(--color-ink-secondary)]">
                          {product.description}
                        </p>
                      </div>

                      {/* 3 pilihan ukuran & tombol masukkan keranjang */}
                      <div className="mt-4 flex-1 divide-y divide-[var(--color-hairline)]">
                        {product.variants.map((variant) => {
                          const isSameBatch = cartBatch?.batchId === activeBatch.id;
                          const qtyInCart = isSameBatch
                            ? getVariantQtyInCart(variant.variant_id)
                            : 0;
                          const regularKey = `${variant.variant_id}::`;
                          const soldOut = variant.remaining <= 0;

                          return (
                            <div
                              key={variant.variant_id}
                              className="flex items-center justify-between gap-2.5 py-3 first:pt-0 last:pb-0"
                            >
                              <div className="min-w-0">
                                <p className="text-[14px] font-medium text-[var(--color-ink)]">
                                  {variant.name}
                                </p>
                                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 font-mono text-[12px] tabular-nums">
                                  <span className="font-medium text-[var(--color-ink)]">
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
                                  <span className="font-mono text-[12px] text-[var(--color-ink-muted)]">
                                    Habis
                                  </span>
                                ) : product.allows_custom_request ? (
                                  <motion.button
                                    type="button"
                                    whileTap={PRESS_TAP}
                                    onClick={() => openCustomRequestModal(product, variant)}
                                    className="inline-flex min-h-11 items-center gap-1.5 rounded-[8px] bg-[var(--color-maroon)] px-3 text-[12px] font-medium text-[#fdfbf7] transition-colors duration-150 hover:bg-[var(--color-maroon-hover)]"
                                  >
                                    <SlidersHorizontal className="h-4 w-4" strokeWidth={1.5} />
                                    <span>
                                      {qtyInCart > 0 ? `Request (${qtyInCart})` : "Atur request"}
                                    </span>
                                  </motion.button>
                                ) : qtyInCart > 0 ? (
                                  <div className="inline-flex items-center rounded-[8px] border border-[var(--color-maroon)]/35 bg-[var(--color-bg)]">
                                    <button
                                      type="button"
                                      aria-label={`Kurangi ${product.name} ${variant.name}`}
                                      onClick={() => updateItemQty(regularKey, qtyInCart - 1)}
                                      className="flex h-11 w-9 items-center justify-center text-[var(--color-ink)] hover:bg-[var(--color-raised)]"
                                    >
                                      <Minus className="h-3.5 w-3.5" strokeWidth={1.5} />
                                    </button>
                                    <span className="min-w-7 text-center font-mono text-[13px] font-medium text-[var(--color-maroon-ink)] tabular-nums">
                                      {qtyInCart}
                                    </span>
                                    <button
                                      type="button"
                                      aria-label={`Tambah ${product.name} ${variant.name}`}
                                      disabled={qtyInCart >= variant.remaining}
                                      onClick={() => handleAddRegularVariant(product, variant)}
                                      className="flex h-11 w-9 items-center justify-center text-[var(--color-ink)] hover:bg-[var(--color-raised)] disabled:opacity-40"
                                    >
                                      <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                                    </button>
                                  </div>
                                ) : (
                                  <motion.button
                                    type="button"
                                    whileTap={PRESS_TAP}
                                    onClick={() => handleAddRegularVariant(product, variant)}
                                    className="inline-flex min-h-11 items-center gap-1.5 rounded-[8px] bg-[var(--color-maroon)] px-3 text-[12px] font-medium text-[#fdfbf7] transition-colors duration-150 hover:bg-[var(--color-maroon-hover)]"
                                  >
                                    <ShoppingBag className="h-4 w-4" strokeWidth={1.5} />
                                    <span>Tambah</span>
                                  </motion.button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* 7. CARA PESAN (3 langkah singkat) */}
        <section
          id="cara-pesan"
          className="scroll-mt-20 border-t border-[var(--color-hairline)] bg-[var(--color-card)]/70 py-14 sm:py-18"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="text-center">
              <h2 className="font-[var(--font-display)] text-[30px] leading-[1.15] font-normal text-[var(--color-ink)] sm:text-[34px]">
                Cara Pre-Order di Yeshtosa
              </h2>
              <div className="mx-auto mt-3 h-[2px] w-16 bg-[var(--color-gold)]" />
            </div>

            <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
              {[
                {
                  step: "01",
                  title: "Pilih wilayah dan batch",
                  desc: "Tentukan dapur Makassar (WITA) atau Jakarta (WIB) lalu pilih tanggal produksi yang tersedia.",
                },
                {
                  step: "02",
                  title: "Pilih rasa dan ukuran",
                  desc: "Tentukan Gogos Pedas, Tidak Pedas, atau tulis catatan sendiri pada Gogos Request.",
                },
                {
                  step: "03",
                  title: "Checkout tanpa akun",
                  desc: "Isi nama, nomor WhatsApp, dan jadwal ambil atau antar. Lacak status lewat satu tautan unik.",
                },
              ].map((item) => (
                <div
                  key={item.step}
                  className="rounded-[12px] border border-[var(--color-hairline)] bg-[var(--color-card)] p-6"
                >
                  <span className="font-mono text-[13px] font-medium text-[var(--color-maroon-ink)]">
                    {item.step}
                  </span>
                  <div className="my-3 h-[1.5px] w-10 bg-[var(--color-gold)]" aria-hidden="true" />
                  <h3 className="text-[16px] font-medium text-[var(--color-ink)]">{item.title}</h3>
                  <p className="mt-2 text-[14px] leading-6 text-[var(--color-ink-secondary)]">
                    {item.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 8. WILAYAH PRE-ORDER (terinspirasi kartu taupe OUR STORES Eaton) */}
        <section
          id="wilayah"
          className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:px-6 sm:py-20 lg:px-8"
        >
          <div className="rounded-[16px] border border-[var(--color-gold-subtle)] bg-[var(--color-taupe)] p-6 sm:p-10">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="font-mono text-[12px] text-[var(--color-maroon-ink)]">
                  Dua dapur aktif Yeshtosa
                </p>
                <h2 className="mt-2 font-[var(--font-display)] text-[30px] leading-[1.14] font-normal text-[var(--color-ink)] sm:text-[36px]">
                  Wilayah Pre-Order Makassar &amp; Jakarta
                </h2>
              </div>
              {resolvedDeviceTz && (
                <p className="font-mono text-[12px] text-[var(--color-ink-secondary)]">
                  Perangkat Anda: {resolvedDeviceTz.label} ({resolvedDeviceTz.iana})
                </p>
              )}
            </div>

            <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2">
              {locations.map((loc) => {
                const isCurrent = loc.slug === selectedSlug;
                return (
                  <div
                    key={loc.id}
                    className="flex flex-col justify-between rounded-[12px] border border-[var(--color-hairline-strong)] bg-[var(--color-card)] p-5 sm:p-6"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <RegionBadge
                          name={`Yeshtosa ${loc.name}`}
                          timezoneLabel={loc.timezone_label}
                          active
                        />
                        {isCurrent && (
                          <span className="font-mono text-[11px] text-[var(--color-positive)]">
                            Sedang dipilih
                          </span>
                        )}
                      </div>

                      <p className="mt-3 text-[14px] leading-6 text-[var(--color-ink-secondary)]">
                        {loc.pickup_address}
                      </p>

                      <div className="mt-4 space-y-1 border-t border-[var(--color-hairline)] pt-3 text-[13px]">
                        <p className="break-words font-mono text-[var(--color-ink)] tabular-nums">
                          {formatDualTimezone(now, loc.timezone, deviceTimezone, true)}
                        </p>
                        <p className="font-mono text-[12px] text-[var(--color-ink-muted)] tabular-nums">
                          Ongkir dasar antar: {formatRupiah(loc.shipping_flat_fee)} · Ambil sendiri
                          Rp0
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSelectRegionAndScroll(loc.slug)}
                      className="mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-[8px] bg-[var(--color-maroon)] px-4 text-[13px] font-medium text-[#fdfbf7] transition-colors duration-150 hover:bg-[var(--color-maroon-hover)] sm:w-auto sm:self-start"
                    >
                      Pesan untuk {loc.name}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* 9. FOOTER 2 LAPIS MERAH MAROON (terinspirasi Eaton Footer) */}
      <footer>
        <div className="bg-[var(--color-maroon)] text-[#fdfbf7]">
          <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 py-10 sm:flex-row sm:items-center sm:px-6 lg:px-8">
            <div>
              <BrandMark variant="inverse" />
              <p className="mt-2 max-w-sm text-[13px] leading-5 text-[#fdfbf7]/80">
                Pre-order online Gogos panggang daun pisang khas Makassar. Tersedia untuk wilayah
                Makassar (WITA) dan Jakarta (WIB).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-[#fdfbf7]/90">
              <a href="#menu-gogos" className="hover:text-[#fdfbf7]">
                Menu Gogos
              </a>
              <a href="#cara-pesan" className="hover:text-[#fdfbf7]">
                Cara Pesan
              </a>
              <a href="#wilayah" className="hover:text-[#fdfbf7]">
                Wilayah
              </a>
              <Link to="/admin/login" className="hover:text-[#fdfbf7]">
                Dashboard Admin
              </Link>
            </div>
          </div>
        </div>

        <div className="bg-[var(--color-maroon-deep)] text-[#fdfbf7]/80">
          <div className="mx-auto max-w-6xl px-4 py-3.5 text-center text-[12px] sm:px-6 lg:px-8">
            © 2026 Yeshtosa · Pre-Order Gogos Makassar &amp; Jakarta
          </div>
        </div>
      </footer>

      {/* Tombol kembali ke atas di kanan bawah */}
      {showScrollTop && (
        <button
          type="button"
          aria-label="Kembali ke atas"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          className={`fixed right-4 z-30 flex h-11 w-11 items-center justify-center rounded-full border border-[var(--color-hairline-strong)] bg-[var(--color-card)] text-[var(--color-ink)] shadow-[0_4px_12px_rgba(31,27,22,0.14)] transition-colors duration-150 hover:bg-[var(--color-raised)] ${
            totalItems > 0 ? "bottom-20 lg:bottom-6" : "bottom-6"
          }`}
        >
          <ArrowUp className="h-4 w-4" strokeWidth={1.5} />
        </button>
      )}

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
