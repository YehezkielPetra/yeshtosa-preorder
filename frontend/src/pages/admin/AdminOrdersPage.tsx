import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ExternalLink,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  X,
} from "lucide-react";
import { ModalDialog } from "../../components/ModalDialog";
import { RegionBadge } from "../../components/RegionBadge";
import {
  ApiError,
  api,
  type AdminOrder,
  type StoreLocationPublic,
} from "../../lib/api";
import { formatRupiah } from "../../lib/format";
import {
  detectDeviceTimezone,
  formatDateOnlyId,
  formatDualTimezone,
  formatTimeSlotDual,
} from "../../lib/timezone";

type TargetOrderStatus = "DIBAYAR" | "DIPROSES" | "SIAP" | "SELESAI" | "DIBATALKAN";

const STATUS_LABELS: Record<string, string> = {
  MENUNGGU_BAYAR: "Menunggu bayar",
  DIBAYAR: "Dibayar",
  DIPROSES: "Diproses",
  SIAP: "Siap",
  SELESAI: "Selesai",
  KEDALUWARSA: "Kedaluwarsa",
  DIBATALKAN: "Dibatalkan",
};

const APPROVAL_LABELS: Record<string, string> = {
  PENDING: "Menunggu konfirmasi PO",
  APPROVED: "PO diterima",
  REJECTED: "PO ditolak",
};

const STATUS_FILTER_OPTIONS = [
  { value: "", label: "Semua status" },
  { value: "MENUNGGU_BAYAR", label: "Menunggu bayar" },
  { value: "DIBAYAR", label: "Dibayar" },
  { value: "DIPROSES", label: "Diproses" },
  { value: "SIAP", label: "Siap" },
  { value: "SELESAI", label: "Selesai" },
  { value: "KEDALUWARSA", label: "Kedaluwarsa" },
  { value: "DIBATALKAN", label: "Dibatalkan" },
];

const NEXT_PRIMARY_ACTION: Record<
  string,
  { target: TargetOrderStatus; label: string } | undefined
> = {
  MENUNGGU_BAYAR: { target: "DIBAYAR", label: "Konfirmasi bayar" },
  DIBAYAR: { target: "DIPROSES", label: "Proses dapur" },
  DIPROSES: { target: "SIAP", label: "Tandai siap" },
  SIAP: { target: "SELESAI", label: "Selesai" },
};

function statusTextColor(status: string): string {
  if (status === "SELESAI" || status === "DIBAYAR" || status === "SIAP") {
    return "text-[var(--color-positive)]";
  }
  if (status === "KEDALUWARSA" || status === "DIBATALKAN") {
    return "text-[var(--color-negative)]";
  }
  if (status === "DIPROSES") {
    return "text-[var(--color-maroon-ink)]";
  }
  return "text-[var(--color-ink-secondary)]";
}

function canAdminDecide(order: AdminOrder): boolean {
  return (
    order.approval_status === "PENDING" &&
    order.status !== "SELESAI" &&
    order.status !== "KEDALUWARSA" &&
    order.status !== "DIBATALKAN"
  );
}

function buildWaMeUrl(phone: string, message: string): string {
  return `https://wa.me/${encodeURIComponent(phone)}?text=${encodeURIComponent(message)}`;
}

export function AdminOrdersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCodeParam = searchParams.get("code") ?? "";

  const [locations, setLocations] = useState<StoreLocationPublic[]>([]);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [locationFilter, setLocationFilter] = useState<number | "all">("all");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [onlyPendingApproval, setOnlyPendingApproval] = useState<boolean>(false);
  const [onlyNeedsReview, setOnlyNeedsReview] = useState<boolean>(false);
  const [searchInput, setSearchInput] = useState<string>(initialCodeParam);
  const [appliedSearch, setAppliedSearch] = useState<string>(initialCodeParam);

  const [loading, setLoading] = useState<boolean>(true);
  const [busyOrderId, setBusyOrderId] = useState<number | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [detailOrder, setDetailOrder] = useState<AdminOrder | null>(null);
  const [rejectTarget, setRejectTarget] = useState<AdminOrder | null>(null);
  const [rejectReason, setRejectReason] = useState<string>("");
  const [deepLinkOpened, setDeepLinkOpened] = useState<boolean>(false);

  const deviceTimezone = useMemo(() => detectDeviceTimezone(), []);

  const loadOrders = useCallback(async () => {
    setPageError(null);
    try {
      const [locs, orderList] = await Promise.all([
        api.adminListLocations(),
        api.adminListOrders({
          locationId: locationFilter === "all" ? undefined : locationFilter,
          status: statusFilter || undefined,
          approvalStatus: onlyPendingApproval ? "PENDING" : undefined,
          needsReview: onlyNeedsReview || undefined,
          search: appliedSearch || undefined,
        }),
      ]);
      setLocations(locs);
      setOrders(orderList);
      setDetailOrder((prev) =>
        prev ? (orderList.find((item) => item.id === prev.id) ?? prev) : null,
      );

      // Jika dibuka dari tautan WA admin (?code=YST-...), langsung buka detail PO tersebut
      if (initialCodeParam && !deepLinkOpened) {
        const matched = orderList.find(
          (item) => item.code.toLowerCase() === initialCodeParam.toLowerCase(),
        );
        if (matched) {
          setDetailOrder(matched);
          setDeepLinkOpened(true);
        }
      }
    } catch (err) {
      setPageError(err instanceof ApiError ? err.message : "Gagal memuat daftar pesanan");
    } finally {
      setLoading(false);
    }
  }, [
    locationFilter,
    statusFilter,
    onlyPendingApproval,
    onlyNeedsReview,
    appliedSearch,
    initialCodeParam,
    deepLinkOpened,
  ]);

  useEffect(() => {
    setLoading(true);
    void loadOrders();
  }, [loadOrders]);

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = searchInput.trim();
    setAppliedSearch(cleaned);
    if (cleaned) {
      setSearchParams({ code: cleaned }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  }

  async function handleAcceptPo(order: AdminOrder) {
    setBusyOrderId(order.id);
    setPageError(null);
    setNotice(null);
    try {
      const res = await api.adminDecideOrder(order.id, "ACCEPT");
      setNotice(
        `PO ${order.code} diterima. Notifikasi konfirmasi WhatsApp telah disiapkan untuk pelanggan.`,
      );
      setDetailOrder((prev) => (prev?.id === order.id ? res.order : prev));
      await loadOrders();
    } catch (err) {
      setPageError(err instanceof ApiError ? err.message : "Gagal menerima PO");
    } finally {
      setBusyOrderId(null);
    }
  }

  function openRejectModal(order: AdminOrder) {
    setRejectReason("");
    setRejectTarget(order);
  }

  async function handleSubmitRejectPo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rejectTarget) return;

    setBusyOrderId(rejectTarget.id);
    setPageError(null);
    setNotice(null);
    try {
      const res = await api.adminDecideOrder(rejectTarget.id, "REJECT", rejectReason);
      if (res.requires_manual_refund) {
        setNotice(
          `PO ${rejectTarget.code} ditolak dan kuota dikembalikan. Karena sudah dibayar, lakukan refund manual ke +${rejectTarget.phone}.`,
        );
      } else {
        setNotice(
          `PO ${rejectTarget.code} ditolak, kuota dikembalikan, dan notifikasi WhatsApp disiapkan untuk pelanggan.`,
        );
      }
      setDetailOrder((prev) => (prev?.id === rejectTarget.id ? res.order : prev));
      setRejectTarget(null);
      await loadOrders();
    } catch (err) {
      setPageError(err instanceof ApiError ? err.message : "Gagal menolak PO");
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleStatusTransition(order: AdminOrder, nextStatus: TargetOrderStatus) {
    if (nextStatus === "DIBATALKAN") {
      const isAlreadyPaid = order.status === "DIBAYAR" || order.status === "DIPROSES";
      const confirmMsg = isAlreadyPaid
        ? `Batalkan pesanan ${order.code}? Pesanan ini sudah dibayar sehingga Anda perlu melakukan pengembalian dana secara manual. Kuota akan dikembalikan otomatis.`
        : `Batalkan pesanan ${order.code}? Kuota batch akan dikembalikan secara otomatis.`;
      if (!window.confirm(confirmMsg)) return;
    }

    setBusyOrderId(order.id);
    setPageError(null);
    setNotice(null);
    try {
      const res = await api.adminUpdateOrderStatus(order.id, nextStatus);
      if (res.requires_manual_refund) {
        setNotice(
          `Pesanan ${order.code} dibatalkan dan kuota dikembalikan. Lakukan pengembalian dana manual ke +${order.phone}.`,
        );
      } else {
        setNotice(
          `Status pesanan ${order.code} diubah menjadi ${STATUS_LABELS[nextStatus] ?? nextStatus}`,
        );
      }
      setDetailOrder((prev) => (prev?.id === order.id ? res.order : prev));
      await loadOrders();
    } catch (err) {
      setPageError(err instanceof ApiError ? err.message : "Gagal mengubah status pesanan");
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleResolveReview(order: AdminOrder) {
    setBusyOrderId(order.id);
    setPageError(null);
    setNotice(null);
    try {
      const updated = await api.adminResolveOrderReview(order.id);
      setNotice(`Tinjauan pembayaran terlambat untuk ${order.code} ditandai selesai`);
      setDetailOrder(updated);
      await loadOrders();
    } catch (err) {
      setPageError(err instanceof ApiError ? err.message : "Gagal menyelesaikan tinjauan");
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleResendNotification(order: AdminOrder) {
    setBusyOrderId(order.id);
    setPageError(null);
    setNotice(null);
    try {
      const updated = await api.adminResendOrderNotification(order.id);
      setNotice(`Notifikasi WhatsApp untuk ${order.code} dicatat dan diproses`);
      setDetailOrder(updated);
      await loadOrders();
    } catch (err) {
      setPageError(err instanceof ApiError ? err.message : "Gagal mengirim ulang notifikasi");
    } finally {
      setBusyOrderId(null);
    }
  }

  const pendingApprovalCount = orders.filter((o) => canAdminDecide(o)).length;
  const reviewCount = orders.filter((o) => o.needs_admin_review).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-[24px] leading-[1.15] font-medium tracking-[-0.01em] text-[var(--color-ink)] sm:text-[28px]">
            Daftar pesanan
          </h1>
          <p className="mt-1.5 text-[14px] leading-5 text-[var(--color-ink-secondary)]">
            Terima atau tolak PO masuk, kelola status produksi, dan pantau notifikasi WhatsApp
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadOrders()}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-4 text-[13px] font-medium text-[var(--color-ink)] hover:bg-[var(--color-admin-raised)]"
        >
          <RefreshCw className="h-4 w-4 text-[var(--color-ink-muted)]" strokeWidth={1.5} />
          <span>Muat ulang</span>
        </button>
      </div>

      {/* Filter bar responsif */}
      <section className="space-y-3 rounded-[12px] border border-[var(--color-hairline)] bg-[var(--color-admin-card)] p-4">
        <form onSubmit={handleSearchSubmit} className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--color-ink-muted)]"
              strokeWidth={1.5}
            />
            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Cari kode pesanan, nama, atau WA"
              className="h-11 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] pr-3.5 pl-10 text-[16px] text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)] sm:text-[14px]"
            />
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter wilayah"
              value={locationFilter === "all" ? "all" : String(locationFilter)}
              onChange={(event) =>
                setLocationFilter(
                  event.target.value === "all" ? "all" : Number(event.target.value),
                )
              }
              className="h-11 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3 text-[16px] text-[var(--color-ink)] sm:text-[14px]"
            >
              <option value="all">Semua wilayah</option>
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name} · {loc.timezone_label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter status"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="h-11 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3 text-[16px] text-[var(--color-ink)] sm:text-[14px]"
            >
              {STATUS_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              className="h-11 w-full rounded-[8px] bg-[var(--color-maroon)] px-4 text-[14px] font-medium text-[#fdfbf7] hover:bg-[var(--color-maroon-hover)]"
            >
              Cari
            </button>
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-hairline)] pt-3">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 text-[13px] text-[var(--color-ink-secondary)]">
              <input
                type="checkbox"
                checked={onlyPendingApproval}
                onChange={(event) => setOnlyPendingApproval(event.target.checked)}
                className="h-4 w-4 accent-[var(--color-maroon)]"
              />
              <span>Menunggu konfirmasi PO</span>
              {pendingApprovalCount > 0 && (
                <span className="font-mono text-[12px] font-medium text-[var(--color-maroon-ink)] tabular-nums">
                  ({pendingApprovalCount})
                </span>
              )}
            </label>

            <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 text-[13px] text-[var(--color-ink-secondary)]">
              <input
                type="checkbox"
                checked={onlyNeedsReview}
                onChange={(event) => setOnlyNeedsReview(event.target.checked)}
                className="h-4 w-4 accent-[var(--color-maroon)]"
              />
              <span>Perlu ditinjau</span>
              {reviewCount > 0 && (
                <span className="font-mono text-[12px] font-medium text-[var(--color-maroon-ink)] tabular-nums">
                  ({reviewCount})
                </span>
              )}
            </label>
          </div>

          <span className="font-mono text-[12px] text-[var(--color-ink-muted)] tabular-nums">
            {orders.length} pesanan ditampilkan
          </span>
        </div>
      </section>

      {pageError && (
        <div
          role="alert"
          className="rounded-[10px] border border-[var(--color-negative)]/25 bg-[var(--color-negative-soft)] px-4 py-3 text-[14px] text-[var(--color-negative)]"
        >
          {pageError}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-[10px] border border-[var(--color-positive)]/25 bg-[var(--color-positive-soft)] px-4 py-3 text-[14px] text-[var(--color-positive)]"
        >
          {notice}
        </div>
      )}

      {/* Daftar pesanan */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((item) => (
            <div
              key={item}
              className="h-32 rounded-[12px] border border-[var(--color-hairline)] bg-[var(--color-admin-card)] p-4"
            />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="rounded-[12px] border border-[var(--color-hairline)] bg-[var(--color-admin-card)] p-8 text-center">
          <p className="text-[15px] font-medium text-[var(--color-ink)]">Belum ada pesanan</p>
          <p className="mt-1 text-[14px] text-[var(--color-ink-secondary)]">
            Pesanan yang masuk dari katalog pelanggan akan tampil di sini.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => {
            const primaryAction = NEXT_PRIMARY_ACTION[order.status];
            const needsDecision = canAdminDecide(order);
            const hasRequestNote = order.items.some((item) => Boolean(item.custom_request));
            const totalQty = order.items.reduce((acc, item) => acc + item.qty, 0);
            const isBusy = busyOrderId === order.id;

            return (
              <article
                key={order.id}
                className="rounded-[12px] border border-[var(--color-hairline)] bg-[var(--color-admin-card)] p-4 sm:p-5"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-mono text-[14px] font-medium text-[var(--color-ink)] tabular-nums">
                        {order.code}
                      </span>
                      <RegionBadge
                        name={order.location_name}
                        timezoneLabel={order.location_timezone_label}
                        active
                      />
                      <span
                        className={`font-mono text-[12px] font-medium ${statusTextColor(order.status)}`}
                      >
                        {STATUS_LABELS[order.status] ?? order.status}
                      </span>
                      <span
                        className={`font-mono text-[12px] ${
                          order.approval_status === "APPROVED"
                            ? "text-[var(--color-positive)]"
                            : order.approval_status === "REJECTED"
                              ? "text-[var(--color-negative)]"
                              : "text-[var(--color-maroon-ink)]"
                        }`}
                      >
                        {APPROVAL_LABELS[order.approval_status] ?? order.approval_status}
                      </span>
                      {order.needs_admin_review && (
                        <span className="inline-flex items-center gap-1 font-mono text-[12px] font-medium text-[var(--color-maroon-ink)]">
                          <AlertCircle className="h-3.5 w-3.5" strokeWidth={1.5} />
                          <span>Perlu ditinjau</span>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px]">
                      <span className="font-medium text-[var(--color-ink)]">
                        {order.customer_name}
                      </span>
                      <span className="font-mono text-[13px] text-[var(--color-ink-secondary)] tabular-nums">
                        +{order.phone}
                      </span>
                      <span className="text-[13px] text-[var(--color-ink-muted)]">
                        {order.method === "ANTAR" ? "Diantar" : "Ambil sendiri"} ·{" "}
                        {formatDateOnlyId(order.fulfill_date)}, {order.time_slot}{" "}
                        {order.location_timezone_label}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[var(--color-ink-secondary)]">
                      <span>
                        {order.items
                          .map((i) => `${i.qty}× ${i.product_name} (${i.variant_name})`)
                          .join(", ")}
                      </span>
                      {hasRequestNote && (
                        <span className="font-mono text-[12px] text-[var(--color-maroon-ink)]">
                          Ada catatan request
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Nominal + tombol aksi cepat */}
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center lg:flex-col lg:items-end">
                    <div className="text-left lg:text-right">
                      <p className="font-mono text-[16px] font-medium text-[var(--color-ink)] tabular-nums">
                        {formatRupiah(order.total)}
                      </p>
                      <p className="font-mono text-[12px] text-[var(--color-ink-muted)] tabular-nums">
                        {totalQty} bungkus
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {needsDecision ? (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleAcceptPo(order)}
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-[8px] bg-[var(--color-maroon)] px-3.5 text-[13px] font-medium text-[#fdfbf7] transition-colors duration-150 hover:bg-[var(--color-maroon-hover)] disabled:opacity-55"
                          >
                            <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
                            <span>Terima PO</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openRejectModal(order)}
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-[8px] border border-[var(--color-negative)]/30 bg-[var(--color-negative-soft)] px-3 text-[13px] font-medium text-[var(--color-negative)] transition-colors duration-150 hover:bg-[var(--color-negative)] hover:text-[#fdfbf7] disabled:opacity-55"
                          >
                            <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                            <span>Tolak</span>
                          </button>
                        </>
                      ) : (
                        primaryAction &&
                        order.allowed_next_statuses.includes(primaryAction.target) && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleStatusTransition(order, primaryAction.target)}
                            className="inline-flex min-h-10 items-center rounded-[8px] bg-[var(--color-maroon)] px-3.5 text-[13px] font-medium text-[#fdfbf7] transition-colors duration-150 hover:bg-[var(--color-maroon-hover)] disabled:opacity-55"
                          >
                            {primaryAction.label}
                          </button>
                        )
                      )}

                      <button
                        type="button"
                        onClick={() => setDetailOrder(order)}
                        className="inline-flex min-h-10 items-center rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3.5 text-[13px] font-medium text-[var(--color-ink)] transition-colors duration-150 hover:bg-[var(--color-admin-raised)]"
                      >
                        Detail
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal Detail Pesanan & Konfirmasi PO + Riwayat Notifikasi WA */}
      <ModalDialog
        open={detailOrder !== null}
        title={detailOrder ? `Pesanan ${detailOrder.code}` : "Detail pesanan"}
        description={
          detailOrder
            ? `${detailOrder.location_name} (${detailOrder.location_timezone_label}) · ${STATUS_LABELS[detailOrder.status] ?? detailOrder.status}`
            : undefined
        }
        maxWidthClass="max-w-2xl"
        onClose={() => setDetailOrder(null)}
      >
        {detailOrder && (
          <div className="space-y-6">
            {/* Blok konfirmasi Terima / Tolak PO */}
            {canAdminDecide(detailOrder) && (
              <div className="flex flex-col gap-3 rounded-[10px] border border-[var(--color-maroon)]/25 bg-[var(--color-maroon-soft)] p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 text-[13px] leading-5 text-[var(--color-ink)]">
                  <p className="font-medium">Konfirmasi pre-order masuk</p>
                  <p className="mt-0.5 text-[var(--color-ink-secondary)]">
                    Terima PO untuk mengonfirmasi ke pelanggan via WhatsApp, atau tolak untuk
                    membatalkan dan mengembalikan kuota.
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busyOrderId === detailOrder.id}
                    onClick={() => void handleAcceptPo(detailOrder)}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-[8px] bg-[var(--color-maroon)] px-4 text-[13px] font-medium text-[#fdfbf7] hover:bg-[var(--color-maroon-hover)] disabled:opacity-55"
                  >
                    <Check className="h-4 w-4" strokeWidth={1.75} />
                    <span>Terima PO</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyOrderId === detailOrder.id}
                    onClick={() => openRejectModal(detailOrder)}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-[8px] border border-[var(--color-negative)]/35 bg-[var(--color-admin-card)] px-4 text-[13px] font-medium text-[var(--color-negative)] hover:bg-[var(--color-negative)] hover:text-[#fdfbf7] disabled:opacity-55"
                  >
                    <X className="h-4 w-4" strokeWidth={1.75} />
                    <span>Tolak PO</span>
                  </button>
                </div>
              </div>
            )}

            {detailOrder.approval_status === "REJECTED" && detailOrder.rejection_reason && (
              <div className="rounded-[10px] border border-[var(--color-negative)]/25 bg-[var(--color-negative-soft)] px-4 py-3 text-[13px] text-[var(--color-negative)]">
                Alasan penolakan: {detailOrder.rejection_reason}
              </div>
            )}

            {detailOrder.needs_admin_review && (
              <div className="flex flex-col gap-3 rounded-[10px] border border-[var(--color-maroon)]/25 bg-[var(--color-maroon-soft)] p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 text-[13px] leading-5 text-[var(--color-ink)]">
                  Pembayaran masuk setelah pesanan kedaluwarsa. Hubungi pelanggan untuk tindak
                  lanjut atau refund manual.
                </div>
                <button
                  type="button"
                  disabled={busyOrderId === detailOrder.id}
                  onClick={() => void handleResolveReview(detailOrder)}
                  className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-[8px] bg-[var(--color-maroon)] px-3.5 text-[13px] font-medium text-[#fdfbf7] hover:bg-[var(--color-maroon-hover)]"
                >
                  <CheckCircle2 className="h-4 w-4" strokeWidth={1.5} />
                  <span>Tandai selesai ditinjau</span>
                </button>
              </div>
            )}

            {/* Info penerima & jadwal */}
            <dl className="grid grid-cols-1 gap-4 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--color-admin-bg)] p-4 text-[13px] sm:grid-cols-2">
              <div>
                <dt className="text-[12px] text-[var(--color-ink-muted)]">Pemesan</dt>
                <dd className="mt-1 font-medium text-[var(--color-ink)]">
                  {detailOrder.customer_name}
                </dd>
                <dd className="font-mono text-[var(--color-ink-secondary)] tabular-nums">
                  +{detailOrder.phone}
                </dd>
              </div>

              <div>
                <dt className="text-[12px] text-[var(--color-ink-muted)]">Jadwal</dt>
                <dd className="mt-1 font-medium text-[var(--color-ink)]">
                  {formatDateOnlyId(detailOrder.fulfill_date)}
                </dd>
                <dd className="font-mono text-[var(--color-ink-secondary)] tabular-nums">
                  {formatTimeSlotDual(
                    detailOrder.fulfill_date,
                    detailOrder.time_slot,
                    detailOrder.location_timezone,
                    deviceTimezone,
                  )}
                </dd>
              </div>

              <div>
                <dt className="text-[12px] text-[var(--color-ink-muted)]">Batas bayar</dt>
                <dd className="mt-1 font-mono text-[var(--color-ink-secondary)] tabular-nums">
                  {formatDualTimezone(
                    detailOrder.expires_at,
                    detailOrder.location_timezone,
                    deviceTimezone,
                    true,
                  )}
                </dd>
              </div>

              <div>
                <dt className="text-[12px] text-[var(--color-ink-muted)]">Metode</dt>
                <dd className="mt-1 text-[var(--color-ink)]">
                  {detailOrder.method === "ANTAR"
                    ? `Diantar: ${detailOrder.address ?? "-"}`
                    : "Ambil sendiri"}
                </dd>
              </div>
            </dl>

            {/* Rincian item termasuk catatan Request */}
            <div>
              <h3 className="text-[14px] font-medium text-[var(--color-ink)]">Rincian item</h3>
              <div className="mt-2 divide-y divide-[var(--color-hairline)] rounded-[10px] border border-[var(--color-hairline)]">
                {detailOrder.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-3 px-4 py-3 text-[13px]"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[var(--color-ink)]">
                        {item.qty}× {item.product_name} · {item.variant_name}
                      </p>
                      {item.custom_request && (
                        <p className="mt-1 rounded-[6px] bg-[var(--color-admin-bg)] px-2.5 py-1 text-[12px] text-[var(--color-maroon-ink)]">
                          Request: {item.custom_request}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 font-mono text-[var(--color-ink)] tabular-nums">
                      {formatRupiah(item.subtotal)}
                    </span>
                  </div>
                ))}
                <div className="flex items-center justify-between bg-[var(--color-admin-bg)] px-4 py-3 text-[14px] font-medium">
                  <span>Total (termasuk ongkir {formatRupiah(detailOrder.shipping_fee)})</span>
                  <span className="font-mono tabular-nums">{formatRupiah(detailOrder.total)}</span>
                </div>
              </div>
            </div>

            {/* Aksi ubah status */}
            {detailOrder.allowed_next_statuses.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-t border-[var(--color-hairline)] pt-4">
                {detailOrder.allowed_next_statuses
                  .filter((s) => s !== "DIBATALKAN")
                  .map((next) => (
                    <button
                      key={next}
                      type="button"
                      disabled={busyOrderId === detailOrder.id}
                      onClick={() =>
                        void handleStatusTransition(detailOrder, next as TargetOrderStatus)
                      }
                      className="min-h-11 rounded-[8px] bg-[var(--color-maroon)] px-4 text-[13px] font-medium text-[#fdfbf7] hover:bg-[var(--color-maroon-hover)] disabled:opacity-55"
                    >
                      Ubah ke {STATUS_LABELS[next] ?? next}
                    </button>
                  ))}

                {detailOrder.allowed_next_statuses.includes("DIBATALKAN") && (
                  <button
                    type="button"
                    disabled={busyOrderId === detailOrder.id}
                    onClick={() => void handleStatusTransition(detailOrder, "DIBATALKAN")}
                    className="min-h-11 rounded-[8px] border border-[var(--color-negative)]/30 bg-[var(--color-negative-soft)] px-4 text-[13px] font-medium text-[var(--color-negative)] hover:bg-[var(--color-negative)] hover:text-[#fdfbf7] disabled:opacity-55"
                  >
                    Batalkan pesanan
                  </button>
                )}
              </div>
            )}

            {/* Log notifikasi WhatsApp */}
            <div className="border-t border-[var(--color-hairline)] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MessageSquare
                    className="h-4 w-4 text-[var(--color-ink-muted)]"
                    strokeWidth={1.5}
                  />
                  <h3 className="text-[14px] font-medium text-[var(--color-ink)]">
                    Riwayat notifikasi WhatsApp
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={busyOrderId === detailOrder.id}
                  onClick={() => void handleResendNotification(detailOrder)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3 text-[12px] font-medium text-[var(--color-ink)] hover:bg-[var(--color-admin-raised)]"
                >
                  <Send className="h-3.5 w-3.5 text-[var(--color-ink-muted)]" strokeWidth={1.5} />
                  <span>Kirim ulang</span>
                </button>
              </div>

              <div className="mt-3 space-y-2.5">
                {detailOrder.notifications.length === 0 ? (
                  <p className="text-[13px] text-[var(--color-ink-muted)]">
                    Belum ada riwayat notifikasi.
                  </p>
                ) : (
                  detailOrder.notifications.map((notif) => (
                    <div
                      key={notif.id}
                      className="rounded-[10px] border border-[var(--color-hairline)] bg-[var(--color-admin-bg)] p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                        <span className="font-mono font-medium text-[var(--color-ink)]">
                          {notif.type} · {notif.status}
                          {notif.phone ? ` · +${notif.phone}` : ""}
                        </span>
                        <a
                          href={buildWaMeUrl(notif.phone || detailOrder.phone, notif.message)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[var(--color-maroon-ink)] hover:underline"
                        >
                          <span>Buka di WhatsApp</span>
                          <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
                        </a>
                      </div>
                      <pre className="mt-2 whitespace-pre-wrap font-sans text-[12px] leading-5 text-[var(--color-ink-secondary)]">
                        {notif.message}
                      </pre>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Modal Tolak PO dengan alasan */}
      <ModalDialog
        open={rejectTarget !== null}
        title={rejectTarget ? `Tolak PO ${rejectTarget.code}` : "Tolak PO"}
        description="Pesanan akan dibatalkan, kuota batch dikembalikan otomatis, dan alasan dikirim ke WhatsApp pelanggan"
        onClose={() => setRejectTarget(null)}
      >
        {rejectTarget && (
          <form onSubmit={handleSubmitRejectPo} className="space-y-4">
            <div>
              <label
                htmlFor="reject-reason"
                className="block text-[13px] leading-5 font-medium text-[var(--color-ink)]"
              >
                Alasan penolakan (opsional)
              </label>
              <textarea
                id="reject-reason"
                rows={3}
                maxLength={300}
                value={rejectReason}
                onChange={(event) => setRejectReason(event.target.value)}
                placeholder="Contoh: Alamat di luar jangkauan pengantaran atau catatan request tidak tersedia"
                className="mt-1.5 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] p-3 text-[16px] text-[var(--color-ink)] sm:text-[14px]"
              />
            </div>

            {(rejectTarget.status === "DIBAYAR" || rejectTarget.status === "DIPROSES") && (
              <p className="rounded-[8px] border border-[var(--color-maroon)]/25 bg-[var(--color-maroon-soft)] px-3.5 py-2.5 text-[13px] text-[var(--color-ink)]">
                Pesanan ini sudah dibayar. Setelah ditolak, lakukan pengembalian dana secara manual
                ke +{rejectTarget.phone}.
              </p>
            )}

            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="min-h-11 rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-4 text-[14px] font-medium text-[var(--color-ink)] hover:bg-[var(--color-admin-raised)]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busyOrderId === rejectTarget.id}
                className="min-h-11 rounded-[8px] bg-[var(--color-negative)] px-4 text-[14px] font-medium text-[#fdfbf7] hover:opacity-90 disabled:opacity-55"
              >
                {busyOrderId === rejectTarget.id ? "Memproses..." : "Tolak PO"}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}
