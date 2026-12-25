import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  MapPin,
  RefreshCw,
} from "lucide-react";
import { BrandMark } from "../components/BrandMark";
import { RegionBadge } from "../components/RegionBadge";
import { ApiError, api, type OrderPublicResponse } from "../lib/api";
import { formatRupiah } from "../lib/format";
import { EASE_OUT_EXPO, PRESS_TAP } from "../lib/motion";
import {
  detectDeviceTimezone,
  formatDateOnlyId,
  formatDualTimezone,
  formatTimeSlotDual,
} from "../lib/timezone";

interface LocationState {
  justCreated?: boolean;
  order?: OrderPublicResponse;
}

const STATUS_LABELS: Record<string, string> = {
  MENUNGGU_BAYAR: "Menunggu pembayaran",
  DIBAYAR: "Sudah dibayar",
  DIPROSES: "Sedang diproses di dapur",
  SIAP: "Siap diambil atau diantar",
  SELESAI: "Selesai",
  KEDALUWARSA: "Kedaluwarsa",
  DIBATALKAN: "Dibatalkan",
};

const ORDER_STEPS = [
  { key: "MENUNGGU_BAYAR", label: "Dipesan" },
  { key: "DIBAYAR", label: "Dibayar" },
  { key: "DIPROSES", label: "Diproses" },
  { key: "SIAP", label: "Siap" },
  { key: "SELESAI", label: "Selesai" },
] as const;

function formatRemainingCountdown(expiresAtIso: string, nowMs: number): string | null {
  const diffMs = new Date(expiresAtIso).getTime() - nowMs;
  if (Number.isNaN(diffMs) || diffMs <= 0) {
    return "00:00";
  }
  const totalSeconds = Math.floor(diffMs / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function OrderStatusPage() {
  const { token } = useParams<{ token: string }>();
  const location = useLocation();
  const navState = (location.state as LocationState | null) ?? null;

  const [order, setOrder] = useState<OrderPublicResponse | null>(navState?.order ?? null);
  const [loading, setLoading] = useState<boolean>(!navState?.order);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [initiatingPay, setInitiatingPay] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const deviceTimezone = useMemo(() => detectDeviceTimezone(), []);

  const fetchOrder = useCallback(
    async (isManual = false) => {
      if (!token) return;
      if (isManual) setRefreshing(true);
      setActionError(null);
      try {
        const data = await api.getOrderByToken(token);
        setOrder(data);
        setError(null);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : "Pesanan tidak ditemukan");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token],
  );

  useEffect(() => {
    void fetchOrder(false);
  }, [fetchOrder]);

  useEffect(() => {
    if (!order || order.status !== "MENUNGGU_BAYAR") return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [order]);

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Abaikan bila clipboard tidak tersedia
    }
  }

  async function handleRetryPaymentLink() {
    if (!token) return;
    setInitiatingPay(true);
    setActionError(null);
    try {
      const updated = await api.initiateOrderPayment(token);
      setOrder(updated);
      if (updated.payment_url) {
        window.open(updated.payment_url, "_blank", "noopener,noreferrer");
      }
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : "Gagal membuat tautan pembayaran",
      );
    } finally {
      setInitiatingPay(false);
    }
  }

  const countdown =
    order && order.status === "MENUNGGU_BAYAR"
      ? formatRemainingCountdown(order.expires_at, nowMs)
      : null;

  const isPaidOrFurther =
    order !== null &&
    ["DIBAYAR", "DIPROSES", "SIAP", "SELESAI"].includes(order.status);

  return (
    <div className="min-h-screen overflow-x-clip bg-[var(--color-bg)] pb-16 text-[var(--color-ink)]">
      <div className="bg-[var(--color-maroon)] text-[#fdfbf7]">
        <div className="mx-auto flex h-9 max-w-3xl items-center justify-between px-4 text-[12px] sm:px-6">
          <span>Pre-order Gogos Yeshtosa · Pelacakan pesanan</span>
        </div>
      </div>
      <header className="border-b border-[var(--color-hairline)] bg-[var(--color-bg)]">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="inline-flex min-h-11 items-center">
            <BrandMark />
          </Link>
          <Link
            to="/"
            className="inline-flex min-h-11 items-center gap-2 text-[14px] text-[var(--color-ink-secondary)] hover:text-[var(--color-ink)]"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span>Katalog</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 pt-8 sm:px-6 sm:pt-12">
        {loading ? (
          <div className="h-64 rounded-[14px] border border-[var(--color-hairline)] bg-[var(--color-card)] p-6" />
        ) : error || !order ? (
          <div className="rounded-[14px] border border-[var(--color-hairline-strong)] bg-[var(--color-card)] p-8 text-center">
            <h1 className="text-[20px] font-medium text-[var(--color-ink)]">
              Pesanan tidak ditemukan
            </h1>
            <p className="mt-2 text-[14px] text-[var(--color-ink-secondary)]">
              {error ?? "Pastikan tautan pelacakan yang Anda buka sudah benar."}
            </p>
            <Link
              to="/"
              className="mt-6 inline-flex min-h-11 items-center justify-center rounded-[10px] bg-[var(--color-maroon)] px-5 text-[14px] font-medium text-[#fdfbf7]"
            >
              Kembali ke katalog
            </Link>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Header status & tanda centang jelas (Exaggerated feedback) */}
            <section className="rounded-[16px] border border-[var(--color-hairline-strong)] bg-[var(--color-card)] p-5 sm:p-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-3.5">
                  {(navState?.justCreated || isPaidOrFurther) && (
                    <motion.div
                      initial={{ scale: 0.8, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-[var(--color-positive-soft)] text-[var(--color-positive)]"
                    >
                      <Check className="h-5 w-5" strokeWidth={2} />
                    </motion.div>
                  )}
                  <div className="min-w-0">
                    <RegionBadge
                      name={order.location_name}
                      timezoneLabel={order.location_timezone_label}
                      active
                    />
                    <h1 className="mt-2 text-[22px] leading-7 font-medium text-[var(--color-ink)] sm:text-[26px]">
                      {isPaidOrFurther
                        ? "Pembayaran diterima"
                        : navState?.justCreated
                          ? "Pesanan berhasil dicatat"
                          : "Status pesanan"}
                    </h1>
                    <p className="mt-1 font-mono text-[13px] text-[var(--color-ink-secondary)] tabular-nums">
                      Kode {order.code}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <motion.button
                    type="button"
                    whileTap={PRESS_TAP}
                    onClick={() => void handleCopyLink()}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-bg)] px-3.5 text-[13px] font-medium text-[var(--color-ink)] hover:bg-[var(--color-raised)]"
                  >
                    {copied ? (
                      <Check className="h-4 w-4 text-[var(--color-positive)]" strokeWidth={1.5} />
                    ) : (
                      <Copy className="h-4 w-4 text-[var(--color-ink-muted)]" strokeWidth={1.5} />
                    )}
                    <span>{copied ? "Tautan disalin" : "Salin tautan"}</span>
                  </motion.button>

                  <button
                    type="button"
                    disabled={refreshing}
                    onClick={() => void fetchOrder(true)}
                    className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-bg)] px-3 text-[13px] font-medium text-[var(--color-ink-secondary)] hover:bg-[var(--color-raised)] hover:text-[var(--color-ink)] disabled:opacity-55"
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
                      strokeWidth={1.5}
                    />
                    <span>Perbarui</span>
                  </button>
                </div>
              </div>

              {/* Jejak progres status 5 tahap (hilang bila kedaluwarsa/dibatalkan) */}
              {order.status !== "KEDALUWARSA" && order.status !== "DIBATALKAN" && (
                <ol
                  aria-label="Tahap pesanan"
                  className="mt-5 grid grid-cols-5 gap-1.5 border-t border-[var(--color-hairline)] pt-5"
                >
                  {ORDER_STEPS.map((step, idx) => {
                    const currentIdx = ORDER_STEPS.findIndex((s) => s.key === order.status);
                    const reached = currentIdx >= idx;
                    const isCurrent = currentIdx === idx;
                    return (
                      <li key={step.key} className="min-w-0">
                        <div
                          className={`h-1.5 w-full rounded-full ${
                            reached ? "bg-[var(--color-maroon)]" : "bg-[var(--color-hairline-strong)]"
                          }`}
                        />
                        <p
                          className={`mt-2 truncate text-[11px] leading-4 sm:text-[12px] ${
                            isCurrent
                              ? "font-medium text-[var(--color-ink)]"
                              : reached
                                ? "text-[var(--color-ink-secondary)]"
                                : "text-[var(--color-ink-muted)]"
                          }`}
                        >
                          {step.label}
                        </p>
                      </li>
                    );
                  })}
                </ol>
              )}

              {/* Ringkasan status & waktu */}
              <div className="mt-5 grid grid-cols-1 gap-3 border-t border-[var(--color-hairline)] pt-5 sm:grid-cols-2">
                <div className="rounded-[10px] border border-[var(--color-hairline)] bg-[var(--color-bg)] p-3.5">
                  <p className="text-[12px] text-[var(--color-ink-muted)]">Status saat ini</p>
                  <p
                    className={`mt-1 text-[15px] font-medium ${
                      isPaidOrFurther
                        ? "text-[var(--color-positive)]"
                        : order.status === "KEDALUWARSA" || order.status === "DIBATALKAN"
                          ? "text-[var(--color-negative)]"
                          : "text-[var(--color-maroon-ink)]"
                    }`}
                  >
                    {STATUS_LABELS[order.status] ?? order.status}
                  </p>
                </div>

                <div className="rounded-[10px] border border-[var(--color-hairline)] bg-[var(--color-bg)] p-3.5">
                  <div className="flex items-center justify-between gap-2 text-[12px] text-[var(--color-ink-muted)]">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>{order.paid_at ? "Dibayar pada" : "Batas pembayaran"}</span>
                    </span>
                    {countdown && (
                      <span className="font-mono font-medium text-[var(--color-maroon-ink)] tabular-nums">
                        {countdown}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 break-words font-mono text-[13px] text-[var(--color-ink)] tabular-nums">
                    {formatDualTimezone(
                      order.paid_at ?? order.expires_at,
                      order.location_timezone,
                      deviceTimezone ?? order.customer_timezone,
                      true,
                    )}
                  </p>
                </div>
              </div>

              {/* Status konfirmasi PO dari admin */}
              {order.approval_status === "REJECTED" ? (
                <div
                  role="alert"
                  className="mt-4 rounded-[10px] border border-[var(--color-negative)]/25 bg-[var(--color-negative-soft)] px-4 py-3 text-[13px] leading-5 text-[var(--color-negative)]"
                >
                  <p className="font-medium">Pre-order ditolak oleh admin Yeshtosa</p>
                  {order.rejection_reason && (
                    <p className="mt-1">Alasan: {order.rejection_reason}</p>
                  )}
                </div>
              ) : order.status !== "KEDALUWARSA" && order.status !== "DIBATALKAN" ? (
                <div className="mt-4 flex items-center justify-between gap-2 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--color-bg)] px-4 py-2.5 text-[13px]">
                  <span className="text-[var(--color-ink-secondary)]">Konfirmasi admin</span>
                  <span
                    className={`font-mono text-[12px] font-medium ${
                      order.approval_status === "APPROVED"
                        ? "text-[var(--color-positive)]"
                        : "text-[var(--color-maroon-ink)]"
                    }`}
                  >
                    {order.approval_status === "APPROVED"
                      ? "PO diterima"
                      : "Menunggu konfirmasi admin"}
                  </span>
                </div>
              ) : null}

              {/* Peringatan pembayaran terlambat ditinjau admin */}
              {order.needs_admin_review && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2.5 rounded-[10px] border border-[var(--color-maroon)]/25 bg-[var(--color-maroon-soft)] px-4 py-3 text-[13px] leading-5 text-[var(--color-ink)]"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-maroon)]"
                    strokeWidth={1.5}
                  />
                  <span>
                    Pembayaran terdeteksi setelah batas waktu kedaluwarsa. Pesanan Anda sudah
                    ditandai untuk ditinjau langsung oleh admin Yeshtosa.
                  </span>
                </div>
              )}

              {/* Blok aksi pembayaran Midtrans */}
              {order.status === "MENUNGGU_BAYAR" && (
                <div className="mt-4 rounded-[12px] border border-[var(--color-hairline-strong)] bg-[var(--color-bg)] p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-2.5">
                      <CreditCard
                        className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-maroon)]"
                        strokeWidth={1.5}
                      />
                      <div className="min-w-0">
                        <p className="text-[14px] font-medium text-[var(--color-ink)]">
                          Pembayaran QRIS dan transfer bank
                        </p>
                        <p className="mt-0.5 text-[13px] leading-5 text-[var(--color-ink-secondary)]">
                          {order.payment_url
                            ? "Selesaikan pembayaran melalui halaman Midtrans sebelum batas waktu berakhir."
                            : order.payment_mode === "unconfigured"
                              ? "Kunci Midtrans Sandbox belum diatur pada server. Hubungi pengelola toko atau lengkapi MIDTRANS_SERVER_KEY di backend."
                              : "Tautan pembayaran siap dibuat ulang untuk pesanan ini."}
                        </p>
                      </div>
                    </div>

                    {order.payment_url ? (
                      <motion.a
                        href={order.payment_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        whileTap={PRESS_TAP}
                        className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-[10px] bg-[var(--color-maroon)] px-4 text-[14px] font-medium text-[#fdfbf7] transition-colors duration-150 hover:bg-[var(--color-maroon-hover)]"
                      >
                        <span>Bayar sekarang</span>
                        <ExternalLink className="h-4 w-4" strokeWidth={1.5} />
                      </motion.a>
                    ) : order.payment_mode !== "unconfigured" ? (
                      <motion.button
                        type="button"
                        disabled={initiatingPay}
                        whileTap={PRESS_TAP}
                        onClick={() => void handleRetryPaymentLink()}
                        className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-[10px] bg-[var(--color-maroon)] px-4 text-[14px] font-medium text-[#fdfbf7] hover:bg-[var(--color-maroon-hover)] disabled:opacity-55"
                      >
                        {initiatingPay ? "Membuat tautan..." : "Buka pembayaran"}
                      </motion.button>
                    ) : null}
                  </div>

                  {actionError && (
                    <p className="mt-3 text-[13px] text-[var(--color-negative)]">{actionError}</p>
                  )}
                </div>
              )}

              {order.status === "KEDALUWARSA" && !order.needs_admin_review && (
                <div className="mt-4 flex flex-col gap-3 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--color-raised)]/60 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-[13px] leading-5 text-[var(--color-ink-secondary)]">
                    Batas waktu pembayaran telah berakhir dan kuota sudah dikembalikan ke batch.
                  </p>
                  <Link
                    to="/"
                    className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-[8px] bg-[var(--color-maroon)] px-4 text-[13px] font-medium text-[#fdfbf7] hover:bg-[var(--color-maroon-hover)]"
                  >
                    Pesan ulang
                  </Link>
                </div>
              )}
            </section>

            {/* Detail penerima & jadwal */}
            <section className="rounded-[16px] border border-[var(--color-hairline)] bg-[var(--color-card)] p-5 sm:p-6">
              <h2 className="text-[16px] font-medium text-[var(--color-ink)]">
                Jadwal dan penerimaan
              </h2>

              <dl className="mt-4 grid grid-cols-1 gap-4 text-[14px] sm:grid-cols-2">
                <div>
                  <dt className="text-[12px] text-[var(--color-ink-muted)]">Pemesan</dt>
                  <dd className="mt-1 font-medium text-[var(--color-ink)]">
                    {order.customer_name}
                  </dd>
                  <dd className="font-mono text-[13px] text-[var(--color-ink-secondary)] tabular-nums">
                    +{order.phone}
                  </dd>
                </div>

                <div>
                  <dt className="text-[12px] text-[var(--color-ink-muted)]">Tanggal dan jam</dt>
                  <dd className="mt-1 font-medium text-[var(--color-ink)]">
                    {formatDateOnlyId(order.fulfill_date)}
                  </dd>
                  <dd className="font-mono text-[13px] text-[var(--color-ink-secondary)] tabular-nums">
                    {formatTimeSlotDual(
                      order.fulfill_date,
                      order.time_slot,
                      order.location_timezone,
                      deviceTimezone ?? order.customer_timezone,
                    )}
                  </dd>
                </div>

                <div className="sm:col-span-2">
                  <dt className="flex items-center gap-1.5 text-[12px] text-[var(--color-ink-muted)]">
                    <MapPin className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>
                      {order.method === "ANTAR"
                        ? `Diantar (${order.location_name})`
                        : `Ambil sendiri (${order.location_name})`}
                    </span>
                  </dt>
                  <dd className="mt-1 text-[14px] leading-5 text-[var(--color-ink)]">
                    {order.method === "ANTAR" ? order.address : order.pickup_address}
                  </dd>
                </div>
              </dl>
            </section>

            {/* Rincian item & biaya */}
            <section className="rounded-[16px] border border-[var(--color-hairline)] bg-[var(--color-card)] p-5 sm:p-6">
              <h2 className="text-[16px] font-medium text-[var(--color-ink)]">Rincian pesanan</h2>

              <div className="mt-4 divide-y divide-[var(--color-hairline)]">
                {order.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-3 py-3 first:pt-0"
                  >
                    <div className="min-w-0">
                      <p className="text-[14px] font-medium text-[var(--color-ink)]">
                        {item.product_name} · {item.variant_name}
                      </p>
                      <p className="font-mono text-[12px] text-[var(--color-ink-muted)] tabular-nums">
                        {item.qty} × {formatRupiah(item.unit_price)}
                      </p>
                      {item.custom_request && (
                        <p className="mt-1 text-[13px] text-[var(--color-ink-secondary)]">
                          Request: {item.custom_request}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 font-mono text-[14px] font-medium text-[var(--color-ink)] tabular-nums">
                      {formatRupiah(item.subtotal)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-4 space-y-2 border-t border-[var(--color-hairline)] pt-4 text-[14px]">
                <div className="flex items-center justify-between text-[var(--color-ink-secondary)]">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">{formatRupiah(order.subtotal)}</span>
                </div>
                <div className="flex items-center justify-between text-[var(--color-ink-secondary)]">
                  <span>Ongkir</span>
                  <span className="font-mono tabular-nums">
                    {formatRupiah(order.shipping_fee)}
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-[var(--color-hairline)] pt-3 text-[16px] font-medium text-[var(--color-ink)]">
                  <span>Total</span>
                  <span className="font-mono tabular-nums">{formatRupiah(order.total)}</span>
                </div>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
