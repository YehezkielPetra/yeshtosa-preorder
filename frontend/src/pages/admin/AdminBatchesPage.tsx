import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  CalendarClock,
  Layers,
  MapPin,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { ModalDialog } from "../../components/ModalDialog";
import { RegionBadge } from "../../components/RegionBadge";
import {
  ApiError,
  api,
  type AdminBatch,
  type AdminProduct,
  type StoreLocationPublic,
} from "../../lib/api";
import { formatRupiah } from "../../lib/format";
import {
  detectDeviceTimezone,
  formatDateOnlyId,
  formatDualTimezone,
  formatUtcToLocalDateTimeInput,
} from "../../lib/timezone";

interface BatchFormState {
  id: number | null;
  locationId: number;
  fulfillDate: string;
  orderDeadlineLocal: string;
  isOpen: boolean;
  notes: string;
  defaultInitialQuota: string;
}

interface LocationEditState {
  id: number;
  name: string;
  timezoneLabel: string;
  pickupAddress: string;
  shippingFlatFee: string;
}

function getTomorrowIsoDate(): string {
  const date = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getDefaultDeadlineInput(): string {
  const date = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}T18:00`;
}

export function AdminBatchesPage() {
  const [locations, setLocations] = useState<StoreLocationPublic[]>([]);
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [batches, setBatches] = useState<AdminBatch[]>([]);
  const [selectedLocationFilter, setSelectedLocationFilter] = useState<number | "all">("all");

  const [loading, setLoading] = useState<boolean>(true);
  const [pageError, setPageError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [batchForm, setBatchForm] = useState<BatchFormState | null>(null);
  const [batchSubmitting, setBatchSubmitting] = useState<boolean>(false);
  const [batchFormError, setBatchFormError] = useState<string | null>(null);

  const [quotaBatch, setQuotaBatch] = useState<AdminBatch | null>(null);
  const [quotaDrafts, setQuotaDrafts] = useState<Record<number, string>>({});
  const [bulkQuotaValue, setBulkQuotaValue] = useState<string>("25");
  const [quotaSubmitting, setQuotaSubmitting] = useState<boolean>(false);
  const [quotaFormError, setQuotaFormError] = useState<string | null>(null);

  const [locationEdit, setLocationEdit] = useState<LocationEditState | null>(null);
  const [locationSubmitting, setLocationSubmitting] = useState<boolean>(false);
  const [locationFormError, setLocationFormError] = useState<string | null>(null);

  const deviceTimezone = useMemo(() => detectDeviceTimezone(), []);

  async function loadAll(filterLoc: number | "all" = selectedLocationFilter) {
    setPageError(null);
    try {
      const [locs, prods, batchList] = await Promise.all([
        api.adminListLocations(),
        api.adminListProducts(),
        api.adminListBatches(filterLoc === "all" ? undefined : filterLoc),
      ]);
      setLocations(locs);
      setProducts(prods);
      setBatches(batchList);
    } catch (err) {
      setPageError(err instanceof ApiError ? err.message : "Gagal memuat data batch dan kuota");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll("all");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleFilterChange(nextFilter: number | "all") {
    setSelectedLocationFilter(nextFilter);
    setLoading(true);
    await loadAll(nextFilter);
  }

  function openCreateBatch() {
    const defaultLoc =
      (selectedLocationFilter !== "all"
        ? locations.find((l) => l.id === selectedLocationFilter)
        : locations[0]) ?? locations[0];
    if (!defaultLoc) return;
    setBatchFormError(null);
    setBatchForm({
      id: null,
      locationId: defaultLoc.id,
      fulfillDate: getTomorrowIsoDate(),
      orderDeadlineLocal: getDefaultDeadlineInput(),
      isOpen: true,
      notes: "",
      defaultInitialQuota: "25",
    });
  }

  function openEditBatch(batch: AdminBatch) {
    setBatchFormError(null);
    setBatchForm({
      id: batch.id,
      locationId: batch.location_id,
      fulfillDate: batch.fulfill_date,
      orderDeadlineLocal: formatUtcToLocalDateTimeInput(
        batch.order_deadline,
        batch.location_timezone,
      ),
      isOpen: batch.is_open,
      notes: batch.notes,
      defaultInitialQuota: "",
    });
  }

  async function handleSaveBatch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!batchForm) return;
    setBatchFormError(null);

    if (!batchForm.fulfillDate || !batchForm.orderDeadlineLocal) {
      setBatchFormError("Tanggal produksi dan batas pesan wajib diisi");
      return;
    }

    // Kirim naive ISO "YYYY-MM-DDTHH:mm:00" agar backend menafsirkannya di zona wilayah batch lalu simpan UTC
    const deadlineIsoNaive =
      batchForm.orderDeadlineLocal.length === 16
        ? `${batchForm.orderDeadlineLocal}:00`
        : batchForm.orderDeadlineLocal;

    setBatchSubmitting(true);
    try {
      if (batchForm.id === null) {
        const parsedDefault = Number.parseInt(batchForm.defaultInitialQuota, 10);
        const initialQuotaNum =
          Number.isNaN(parsedDefault) || parsedDefault < 0 ? 0 : parsedDefault;
        const activeVariantIds = products
          .filter((p) => p.is_active)
          .flatMap((p) => p.variants.filter((v) => v.is_active).map((v) => v.id));

        await api.adminCreateBatch({
          location_id: batchForm.locationId,
          fulfill_date: batchForm.fulfillDate,
          order_deadline: deadlineIsoNaive,
          is_open: batchForm.isOpen,
          notes: batchForm.notes.trim(),
          quotas: activeVariantIds.map((variant_id) => ({
            variant_id,
            quota: initialQuotaNum,
          })),
        });
        setNotice("Batch pre-order baru berhasil dibuat");
      } else {
        await api.adminUpdateBatch(batchForm.id, {
          fulfill_date: batchForm.fulfillDate,
          order_deadline: deadlineIsoNaive,
          is_open: batchForm.isOpen,
          notes: batchForm.notes.trim(),
        });
        setNotice("Jadwal batch diperbarui");
      }
      setBatchForm(null);
      await loadAll(selectedLocationFilter);
    } catch (err) {
      setBatchFormError(err instanceof ApiError ? err.message : "Gagal menyimpan batch");
    } finally {
      setBatchSubmitting(false);
    }
  }

  async function handleToggleBatchOpen(batch: AdminBatch) {
    setPageError(null);
    setNotice(null);
    try {
      await api.adminUpdateBatch(batch.id, { is_open: !batch.is_open });
      setNotice(
        batch.is_open
          ? `Batch ${batch.location_name} (${formatDateOnlyId(batch.fulfill_date)}) ditutup`
          : `Batch ${batch.location_name} (${formatDateOnlyId(batch.fulfill_date)}) dibuka`,
      );
      await loadAll(selectedLocationFilter);
    } catch (err) {
      setPageError(err instanceof ApiError ? err.message : "Gagal mengubah status batch");
    }
  }

  async function handleDeleteBatch(batch: AdminBatch) {
    const confirmed = window.confirm(
      `Hapus batch ${batch.location_name} (${formatDateOnlyId(batch.fulfill_date)})?`,
    );
    if (!confirmed) return;

    setPageError(null);
    setNotice(null);
    try {
      await api.adminDeleteBatch(batch.id);
      setNotice("Batch berhasil dihapus");
      await loadAll(selectedLocationFilter);
    } catch (err) {
      setPageError(err instanceof ApiError ? err.message : "Gagal menghapus batch");
    }
  }

  function openQuotaModal(batch: AdminBatch) {
    setQuotaFormError(null);
    const existingByVariant = new Map(batch.quotas.map((q) => [q.variant_id, q.quota]));
    const drafts: Record<number, string> = {};
    for (const product of products) {
      for (const variant of product.variants) {
        drafts[variant.id] = String(existingByVariant.get(variant.id) ?? 0);
      }
    }
    setQuotaDrafts(drafts);
    setQuotaBatch(batch);
  }

  function applyBulkQuota() {
    if (!quotaBatch) return;
    const parsed = Number.parseInt(bulkQuotaValue, 10);
    if (Number.isNaN(parsed) || parsed < 0) return;

    const reservedByVariant = new Map(quotaBatch.quotas.map((q) => [q.variant_id, q.reserved]));
    const nextDrafts: Record<number, string> = {};
    for (const product of products) {
      for (const variant of product.variants) {
        const minReserved = reservedByVariant.get(variant.id) ?? 0;
        nextDrafts[variant.id] = String(Math.max(parsed, minReserved));
      }
    }
    setQuotaDrafts(nextDrafts);
  }

  async function handleSaveQuotas(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!quotaBatch) return;
    setQuotaFormError(null);

    const payloadQuotas: Array<{ variant_id: number; quota: number }> = [];
    for (const product of products) {
      for (const variant of product.variants) {
        const raw = quotaDrafts[variant.id] ?? "0";
        const parsed = Number.parseInt(raw, 10);
        if (Number.isNaN(parsed) || parsed < 0) {
          setQuotaFormError(`Kuota untuk ${product.name} (${variant.name}) harus 0 atau lebih`);
          return;
        }
        payloadQuotas.push({ variant_id: variant.id, quota: parsed });
      }
    }

    if (payloadQuotas.length === 0) {
      setQuotaFormError("Belum ada varian produk yang dapat diatur kuotanya");
      return;
    }

    setQuotaSubmitting(true);
    try {
      await api.adminUpsertBatchQuotas(quotaBatch.id, payloadQuotas);
      setNotice(
        `Kuota batch ${quotaBatch.location_name} (${formatDateOnlyId(quotaBatch.fulfill_date)}) diperbarui`,
      );
      setQuotaBatch(null);
      await loadAll(selectedLocationFilter);
    } catch (err) {
      setQuotaFormError(err instanceof ApiError ? err.message : "Gagal menyimpan kuota");
    } finally {
      setQuotaSubmitting(false);
    }
  }

  function openEditLocation(loc: StoreLocationPublic) {
    setLocationFormError(null);
    setLocationEdit({
      id: loc.id,
      name: loc.name,
      timezoneLabel: loc.timezone_label,
      pickupAddress: loc.pickup_address,
      shippingFlatFee: String(loc.shipping_flat_fee),
    });
  }

  async function handleSaveLocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!locationEdit) return;
    setLocationFormError(null);

    const parsedFee = Number.parseInt(locationEdit.shippingFlatFee, 10);
    if (Number.isNaN(parsedFee) || parsedFee < 0) {
      setLocationFormError("Ongkir dasar harus berupa angka rupiah 0 atau lebih");
      return;
    }

    setLocationSubmitting(true);
    try {
      await api.adminUpdateLocation(locationEdit.id, {
        pickup_address: locationEdit.pickupAddress.trim(),
        shipping_flat_fee: parsedFee,
      });
      setNotice(`Pengaturan wilayah ${locationEdit.name} disimpan`);
      setLocationEdit(null);
      await loadAll(selectedLocationFilter);
    } catch (err) {
      setLocationFormError(
        err instanceof ApiError ? err.message : "Gagal menyimpan pengaturan wilayah",
      );
    } finally {
      setLocationSubmitting(false);
    }
  }

  const formLocation = batchForm
    ? locations.find((loc) => loc.id === batchForm.locationId)
    : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-[24px] leading-[1.15] font-medium tracking-[-0.01em] text-[var(--color-ink)] sm:text-[28px]">
            Batch dan kuota
          </h1>
          <p className="mt-1.5 text-[14px] leading-5 text-[var(--color-ink-secondary)]">
            Atur jadwal pre-order, batas pesan, dan kuota per ukuran untuk Makassar dan Jakarta
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateBatch}
          disabled={locations.length === 0}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-[8px] bg-[var(--color-maroon)] px-4 text-[14px] leading-5 font-medium text-[#fdfbf7] transition-colors duration-150 hover:bg-[var(--color-maroon-hover)] disabled:opacity-55 sm:w-auto"
        >
          <Plus className="h-4 w-4 shrink-0" strokeWidth={1.5} />
          <span>Buat batch</span>
        </button>
      </div>

      {/* Ringkasan & pengaturan cepat 2 wilayah */}
      {locations.length > 0 && (
        <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {locations.map((loc) => (
            <div
              key={loc.id}
              className="flex flex-col justify-between gap-3 rounded-[12px] border border-[var(--color-hairline)] bg-[var(--color-admin-card)] p-4 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 space-y-1">
                <RegionBadge name={loc.name} timezoneLabel={loc.timezone_label} active />
                <p className="truncate text-[13px] leading-5 text-[var(--color-ink-secondary)]">
                  {loc.pickup_address}
                </p>
                <p className="font-mono text-[12px] leading-4 text-[var(--color-ink-muted)] tabular-nums">
                  Ongkir dasar {formatRupiah(loc.shipping_flat_fee)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => openEditLocation(loc)}
                className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3 text-[13px] font-medium text-[var(--color-ink)] transition-colors duration-150 hover:bg-[var(--color-admin-raised)]"
              >
                <MapPin className="h-3.5 w-3.5 text-[var(--color-ink-muted)]" strokeWidth={1.5} />
                <span>Ubah lokasi</span>
              </button>
            </div>
          ))}
        </section>
      )}

      {/* Filter wilayah */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void handleFilterChange("all")}
          className={`min-h-10 rounded-[8px] border px-3.5 text-[13px] font-medium transition-colors duration-150 ${
            selectedLocationFilter === "all"
              ? "border-[var(--color-maroon)] bg-[var(--color-maroon)] text-[#fdfbf7]"
              : "border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] text-[var(--color-ink-secondary)] hover:text-[var(--color-ink)]"
          }`}
        >
          Semua wilayah
        </button>
        {locations.map((loc) => (
          <button
            key={loc.id}
            type="button"
            onClick={() => void handleFilterChange(loc.id)}
            className={`min-h-10 rounded-[8px] border px-3.5 text-[13px] font-medium transition-colors duration-150 ${
              selectedLocationFilter === loc.id
                ? "border-[var(--color-maroon)] bg-[var(--color-maroon)] text-[#fdfbf7]"
                : "border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] text-[var(--color-ink-secondary)] hover:text-[var(--color-ink)]"
            }`}
          >
            {loc.name} · {loc.timezone_label}
          </button>
        ))}
      </div>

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

      {/* Daftar batch */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((item) => (
            <div
              key={item}
              className="h-44 rounded-[12px] border border-[var(--color-hairline)] bg-[var(--color-admin-card)] p-5"
            />
          ))}
        </div>
      ) : batches.length === 0 ? (
        <div className="rounded-[12px] border border-[var(--color-hairline)] bg-[var(--color-admin-card)] p-8 text-center">
          <CalendarClock
            className="mx-auto h-5 w-5 text-[var(--color-ink-muted)]"
            strokeWidth={1.5}
          />
          <p className="mt-3 text-[15px] font-medium text-[var(--color-ink)]">
            Belum ada batch pre-order
          </p>
          <p className="mt-1 text-[14px] text-[var(--color-ink-secondary)]">
            Buat batch pertama untuk wilayah Makassar atau Jakarta agar pelanggan dapat memesan.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {batches.map((batch) => {
            const statusText = !batch.is_open
              ? "Ditutup"
              : batch.is_past_deadline
                ? "Lewat batas pesan"
                : "Dibuka";
            const statusClass =
              batch.is_open && !batch.is_past_deadline
                ? "text-[var(--color-positive)]"
                : "text-[var(--color-ink-muted)]";

            return (
              <section
                key={batch.id}
                className="rounded-[12px] border border-[var(--color-hairline)] bg-[var(--color-admin-card)]"
              >
                <div className="flex flex-col gap-4 border-b border-[var(--color-hairline)] p-4 sm:p-5 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <RegionBadge
                        name={batch.location_name}
                        timezoneLabel={batch.location_timezone_label}
                        active
                      />
                      <span className={`font-mono text-[12px] leading-4 ${statusClass}`}>
                        {statusText}
                      </span>
                    </div>

                    <h2 className="text-[18px] leading-6 font-medium text-[var(--color-ink)]">
                      Produksi {formatDateOnlyId(batch.fulfill_date)}
                    </h2>

                    <p className="break-words font-mono text-[13px] leading-5 text-[var(--color-ink-secondary)] tabular-nums">
                      Batas pesan:{" "}
                      {formatDualTimezone(
                        batch.order_deadline,
                        batch.location_timezone,
                        deviceTimezone,
                        true,
                      )}
                    </p>

                    {batch.notes && (
                      <p className="text-[13px] leading-5 text-[var(--color-ink-muted)]">
                        {batch.notes}
                      </p>
                    )}
                  </div>

                  {/* Ringkasan angka + tombol aksi */}
                  <div className="flex flex-col gap-4 lg:items-end">
                    <div className="grid grid-cols-3 gap-4 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--color-admin-bg)] px-4 py-2.5 text-left sm:text-right">
                      <div>
                        <p className="text-[12px] text-[var(--color-ink-muted)]">Terpesan</p>
                        <p className="font-mono text-[16px] font-medium text-[var(--color-ink)] tabular-nums">
                          {batch.total_reserved}
                        </p>
                      </div>
                      <div>
                        <p className="text-[12px] text-[var(--color-ink-muted)]">Sisa</p>
                        <p className="font-mono text-[16px] font-medium text-[var(--color-maroon-ink)] tabular-nums">
                          {batch.total_remaining}
                        </p>
                      </div>
                      <div>
                        <p className="text-[12px] text-[var(--color-ink-muted)]">Total kuota</p>
                        <p className="font-mono text-[16px] font-medium text-[var(--color-ink)] tabular-nums">
                          {batch.total_quota}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openQuotaModal(batch)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-[8px] bg-[var(--color-maroon)] px-3.5 text-[13px] font-medium text-[#fdfbf7] transition-colors duration-150 hover:bg-[var(--color-maroon-hover)]"
                      >
                        <Layers className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                        <span>Atur kuota</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditBatch(batch)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3 text-[13px] font-medium text-[var(--color-ink)] hover:bg-[var(--color-admin-raised)]"
                      >
                        <Pencil className="h-4 w-4 text-[var(--color-ink-muted)]" strokeWidth={1.5} />
                        <span>Ubah</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleBatchOpen(batch)}
                        className="inline-flex min-h-11 items-center rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3 text-[13px] font-medium text-[var(--color-ink)] hover:bg-[var(--color-admin-raised)]"
                      >
                        {batch.is_open ? "Tutup" : "Buka"}
                      </button>
                      <button
                        type="button"
                        aria-label={`Hapus batch ${batch.fulfill_date}`}
                        onClick={() => void handleDeleteBatch(batch)}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] text-[var(--color-ink-secondary)] hover:border-[var(--color-negative)]/30 hover:bg-[var(--color-negative-soft)] hover:text-[var(--color-negative)]"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Tabel ringkas kuota per varian */}
                {batch.quotas.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[460px] text-left text-[13px]">
                      <thead>
                        <tr className="border-b border-[var(--color-hairline)] text-[12px] text-[var(--color-ink-muted)]">
                          <th className="px-4 py-2.5 font-medium sm:px-5">Produk dan ukuran</th>
                          <th className="px-3 py-2.5 text-right font-medium">Harga</th>
                          <th className="px-3 py-2.5 text-right font-medium">Terpesan</th>
                          <th className="px-3 py-2.5 text-right font-medium">Kuota</th>
                          <th className="px-4 py-2.5 text-right font-medium sm:px-5">Sisa</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-hairline)]">
                        {batch.quotas.map((q) => (
                          <tr key={q.id} className="hover:bg-[var(--color-admin-bg)]/60">
                            <td className="px-4 py-2.5 text-[var(--color-ink)] sm:px-5">
                              <span className="font-medium">{q.product_name}</span>
                              <span className="text-[var(--color-ink-muted)]">
                                {" "}
                                · {q.variant_name}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-[var(--color-ink-secondary)] tabular-nums">
                              {formatRupiah(q.price)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-[var(--color-ink-secondary)] tabular-nums">
                              {q.reserved}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-[var(--color-ink)] tabular-nums">
                              {q.quota}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono font-medium text-[var(--color-ink)] tabular-nums sm:px-5">
                              {q.remaining}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Modal Buat / Ubah Batch */}
      <ModalDialog
        open={batchForm !== null}
        title={batchForm?.id === null ? "Buat batch pre-order" : "Ubah jadwal batch"}
        description="Batas pesan dihitung mengikuti zona waktu wilayah batch dan disimpan dalam UTC"
        onClose={() => setBatchForm(null)}
      >
        {batchForm && (
          <form onSubmit={handleSaveBatch} className="space-y-4">
            <div>
              <label
                htmlFor="batch-location"
                className="block text-[13px] leading-5 font-medium text-[var(--color-ink)]"
              >
                Wilayah pre-order
              </label>
              <select
                id="batch-location"
                disabled={batchForm.id !== null}
                value={batchForm.locationId}
                onChange={(event) =>
                  setBatchForm((prev) =>
                    prev ? { ...prev, locationId: Number(event.target.value) } : null,
                  )
                }
                className="mt-1.5 h-11 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3 text-[16px] text-[var(--color-ink)] disabled:bg-[var(--color-admin-raised)] sm:text-[14px]"
              >
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name} ({loc.timezone_label})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="batch-fulfill-date"
                  className="block text-[13px] leading-5 font-medium text-[var(--color-ink)]"
                >
                  Tanggal ambil atau antar
                </label>
                <input
                  id="batch-fulfill-date"
                  type="date"
                  required
                  value={batchForm.fulfillDate}
                  onChange={(event) =>
                    setBatchForm((prev) =>
                      prev ? { ...prev, fulfillDate: event.target.value } : null,
                    )
                  }
                  className="mt-1.5 h-11 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3 font-mono text-[16px] text-[var(--color-ink)] sm:text-[14px]"
                />
              </div>

              <div>
                <label
                  htmlFor="batch-deadline"
                  className="block text-[13px] leading-5 font-medium text-[var(--color-ink)]"
                >
                  Batas pesan ({formLocation?.timezone_label ?? "waktu toko"})
                </label>
                <input
                  id="batch-deadline"
                  type="datetime-local"
                  required
                  value={batchForm.orderDeadlineLocal}
                  onChange={(event) =>
                    setBatchForm((prev) =>
                      prev ? { ...prev, orderDeadlineLocal: event.target.value } : null,
                    )
                  }
                  className="mt-1.5 h-11 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3 font-mono text-[16px] text-[var(--color-ink)] sm:text-[14px]"
                />
              </div>
            </div>

            {batchForm.id === null && (
              <div>
                <label
                  htmlFor="batch-initial-quota"
                  className="block text-[13px] leading-5 font-medium text-[var(--color-ink)]"
                >
                  Kuota awal per varian aktif
                </label>
                <input
                  id="batch-initial-quota"
                  type="number"
                  min={0}
                  value={batchForm.defaultInitialQuota}
                  onChange={(event) =>
                    setBatchForm((prev) =>
                      prev ? { ...prev, defaultInitialQuota: event.target.value } : null,
                    )
                  }
                  className="mt-1.5 h-11 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3 font-mono text-[16px] text-[var(--color-ink)] tabular-nums sm:text-[14px]"
                />
                <p className="mt-1 text-[12px] text-[var(--color-ink-muted)]">
                  Anda bisa menyesuaikan kuota tiap ukuran secara rinci setelah batch dibuat
                </p>
              </div>
            )}

            <div>
              <label
                htmlFor="batch-notes"
                className="block text-[13px] leading-5 font-medium text-[var(--color-ink)]"
              >
                Catatan batch (opsional)
              </label>
              <input
                id="batch-notes"
                type="text"
                value={batchForm.notes}
                onChange={(event) =>
                  setBatchForm((prev) => (prev ? { ...prev, notes: event.target.value } : null))
                }
                placeholder="Contoh: Batch pengantaran pagi dan sore"
                className="mt-1.5 h-11 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3.5 text-[16px] text-[var(--color-ink)] sm:text-[14px]"
              />
            </div>

            <label className="flex min-h-10 cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                checked={batchForm.isOpen}
                onChange={(event) =>
                  setBatchForm((prev) =>
                    prev ? { ...prev, isOpen: event.target.checked } : null,
                  )
                }
                className="h-4 w-4 accent-[var(--color-maroon)]"
              />
              <span className="text-[14px] text-[var(--color-ink)]">
                Buka batch untuk pemesanan
              </span>
            </label>

            {batchFormError && (
              <div
                role="alert"
                className="rounded-[8px] border border-[var(--color-negative)]/25 bg-[var(--color-negative-soft)] px-3.5 py-2.5 text-[13px] text-[var(--color-negative)]"
              >
                {batchFormError}
              </div>
            )}

            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setBatchForm(null)}
                className="min-h-11 rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-4 text-[14px] font-medium text-[var(--color-ink)] hover:bg-[var(--color-admin-raised)]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={batchSubmitting}
                className="min-h-11 rounded-[8px] bg-[var(--color-maroon)] px-4 text-[14px] font-medium text-[#fdfbf7] hover:bg-[var(--color-maroon-hover)] disabled:opacity-55"
              >
                {batchSubmitting ? "Menyimpan..." : "Simpan batch"}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Modal Atur Kuota Batch */}
      <ModalDialog
        open={quotaBatch !== null}
        title="Atur kuota batch"
        description={
          quotaBatch
            ? `${quotaBatch.location_name} (${quotaBatch.location_timezone_label}) · Produksi ${formatDateOnlyId(quotaBatch.fulfill_date)}`
            : undefined
        }
        maxWidthClass="max-w-2xl"
        onClose={() => setQuotaBatch(null)}
      >
        {quotaBatch && (
          <form onSubmit={handleSaveQuotas} className="space-y-5">
            {/* Alat isi cepat */}
            <div className="flex flex-col gap-2 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--color-admin-bg)] p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-[13px] text-[var(--color-ink-secondary)]">
                Isi seragam semua varian
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  aria-label="Nilai kuota seragam"
                  value={bulkQuotaValue}
                  onChange={(event) => setBulkQuotaValue(event.target.value)}
                  className="h-10 w-24 rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3 font-mono text-[16px] text-[var(--color-ink)] tabular-nums sm:text-[14px]"
                />
                <button
                  type="button"
                  onClick={applyBulkQuota}
                  className="min-h-10 rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3 text-[13px] font-medium text-[var(--color-ink)] hover:bg-[var(--color-admin-raised)]"
                >
                  Terapkan
                </button>
              </div>
            </div>

            <div className="space-y-4">
              {products.map((product) => {
                const reservedMap = new Map(
                  quotaBatch.quotas.map((q) => [q.variant_id, q.reserved]),
                );
                return (
                  <div
                    key={product.id}
                    className="rounded-[10px] border border-[var(--color-hairline)]"
                  >
                    <div className="border-b border-[var(--color-hairline)] bg-[var(--color-admin-bg)] px-4 py-2.5">
                      <p className="text-[14px] font-medium text-[var(--color-ink)]">
                        {product.name}
                      </p>
                    </div>
                    <div className="divide-y divide-[var(--color-hairline)]">
                      {product.variants.map((variant) => {
                        const reserved = reservedMap.get(variant.id) ?? 0;
                        const currentVal = Number.parseInt(quotaDrafts[variant.id] ?? "0", 10);
                        const remaining = Number.isNaN(currentVal)
                          ? 0
                          : Math.max(0, currentVal - reserved);

                        return (
                          <div
                            key={variant.id}
                            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                          >
                            <div className="min-w-0">
                              <p className="text-[14px] font-medium text-[var(--color-ink)]">
                                {variant.name}
                              </p>
                              <p className="font-mono text-[12px] text-[var(--color-ink-muted)] tabular-nums">
                                {formatRupiah(variant.price)} · Terpesan {reserved} · Sisa{" "}
                                {remaining}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <label
                                htmlFor={`quota-${variant.id}`}
                                className="text-[12px] text-[var(--color-ink-muted)]"
                              >
                                Kuota
                              </label>
                              <input
                                id={`quota-${variant.id}`}
                                type="number"
                                min={reserved}
                                value={quotaDrafts[variant.id] ?? "0"}
                                onChange={(event) =>
                                  setQuotaDrafts((prev) => ({
                                    ...prev,
                                    [variant.id]: event.target.value,
                                  }))
                                }
                                className="h-11 w-24 rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3 text-right font-mono text-[16px] text-[var(--color-ink)] tabular-nums sm:text-[14px]"
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {quotaFormError && (
              <div
                role="alert"
                className="rounded-[8px] border border-[var(--color-negative)]/25 bg-[var(--color-negative-soft)] px-3.5 py-2.5 text-[13px] text-[var(--color-negative)]"
              >
                {quotaFormError}
              </div>
            )}

            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setQuotaBatch(null)}
                className="min-h-11 rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-4 text-[14px] font-medium text-[var(--color-ink)] hover:bg-[var(--color-admin-raised)]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={quotaSubmitting}
                className="min-h-11 rounded-[8px] bg-[var(--color-maroon)] px-4 text-[14px] font-medium text-[#fdfbf7] hover:bg-[var(--color-maroon-hover)] disabled:opacity-55"
              >
                {quotaSubmitting ? "Menyimpan..." : "Simpan kuota"}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Modal Ubah Lokasi (Alamat Ambil & Ongkir Dasar) */}
      <ModalDialog
        open={locationEdit !== null}
        title={locationEdit ? `Pengaturan wilayah ${locationEdit.name}` : "Pengaturan wilayah"}
        description={
          locationEdit
            ? `Zona waktu wilayah: ${locationEdit.timezoneLabel}`
            : undefined
        }
        onClose={() => setLocationEdit(null)}
      >
        {locationEdit && (
          <form onSubmit={handleSaveLocation} className="space-y-4">
            <div>
              <label
                htmlFor="loc-address"
                className="block text-[13px] leading-5 font-medium text-[var(--color-ink)]"
              >
                Alamat titik ambil sendiri
              </label>
              <textarea
                id="loc-address"
                rows={3}
                value={locationEdit.pickupAddress}
                onChange={(event) =>
                  setLocationEdit((prev) =>
                    prev ? { ...prev, pickupAddress: event.target.value } : null,
                  )
                }
                className="mt-1.5 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] p-3 text-[16px] text-[var(--color-ink)] sm:text-[14px]"
              />
            </div>

            <div>
              <label
                htmlFor="loc-shipping-fee"
                className="block text-[13px] leading-5 font-medium text-[var(--color-ink)]"
              >
                Ongkir dasar antar (rupiah)
              </label>
              <input
                id="loc-shipping-fee"
                type="number"
                min={0}
                step={1000}
                value={locationEdit.shippingFlatFee}
                onChange={(event) =>
                  setLocationEdit((prev) =>
                    prev ? { ...prev, shippingFlatFee: event.target.value } : null,
                  )
                }
                className="mt-1.5 h-11 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3.5 font-mono text-[16px] text-[var(--color-ink)] tabular-nums sm:text-[14px]"
              />
            </div>

            {locationFormError && (
              <div
                role="alert"
                className="rounded-[8px] border border-[var(--color-negative)]/25 bg-[var(--color-negative-soft)] px-3.5 py-2.5 text-[13px] text-[var(--color-negative)]"
              >
                {locationFormError}
              </div>
            )}

            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setLocationEdit(null)}
                className="min-h-11 rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-4 text-[14px] font-medium text-[var(--color-ink)] hover:bg-[var(--color-admin-raised)]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={locationSubmitting}
                className="min-h-11 rounded-[8px] bg-[var(--color-maroon)] px-4 text-[14px] font-medium text-[#fdfbf7] hover:bg-[var(--color-maroon-hover)] disabled:opacity-55"
              >
                {locationSubmitting ? "Menyimpan..." : "Simpan wilayah"}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}
