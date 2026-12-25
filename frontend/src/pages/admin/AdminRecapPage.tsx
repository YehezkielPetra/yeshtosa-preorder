import { useCallback, useEffect, useState } from "react";
import { Printer, SlidersHorizontal } from "lucide-react";
import {
  ApiError,
  api,
  type ProductionRecapResponse,
  type StoreLocationPublic,
} from "../../lib/api";
import { formatDateOnlyId } from "../../lib/timezone";

export function AdminRecapPage() {
  const [locations, setLocations] = useState<StoreLocationPublic[]>([]);
  const [locationFilter, setLocationFilter] = useState<number | "all">("all");
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [recap, setRecap] = useState<ProductionRecapResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadRecap = useCallback(async () => {
    setError(null);
    try {
      const [locs, data] = await Promise.all([
        api.adminListLocations(),
        api.adminGetProductionRecap({
          fulfillDate: selectedDate || undefined,
          locationId: locationFilter === "all" ? undefined : locationFilter,
        }),
      ]);
      setLocations(locs);
      setRecap(data);
      if (!selectedDate && data.fulfill_date) {
        setSelectedDate(data.fulfill_date);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat rekap produksi");
    } finally {
      setLoading(false);
    }
  }, [selectedDate, locationFilter]);

  useEffect(() => {
    setLoading(true);
    void loadRecap();
  }, [loadRecap]);

  const statCards = [
    {
      label: "Pesanan dibayar",
      value: recap?.total_paid_orders ?? 0,
      meta: "Dibayar, diproses, siap, selesai",
    },
    {
      label: "Total produksi",
      value: recap?.total_qty ?? 0,
      meta: "Total bungkus gogos",
    },
    {
      label: "Ambil sendiri",
      value: recap?.pickup_orders ?? 0,
      meta: "Pesanan ambil di titik dapur",
    },
    {
      label: "Diantar",
      value: recap?.delivery_orders ?? 0,
      meta: "Pesanan kirim kurir",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-[24px] leading-[1.15] font-medium tracking-[-0.01em] text-[var(--color-ink)] sm:text-[28px]">
            Rekap produksi
          </h1>
          <p className="mt-1.5 text-[14px] leading-5 text-[var(--color-ink-secondary)]">
            Hanya menghitung pesanan yang sudah dibayar sesuai tanggal produksi wilayah
          </p>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-4 text-[13px] font-medium text-[var(--color-ink)] hover:bg-[var(--color-admin-raised)] print:hidden"
        >
          <Printer className="h-4 w-4 text-[var(--color-ink-muted)]" strokeWidth={1.5} />
          <span>Cetak rekap</span>
        </button>
      </div>

      {/* Filter tanggal & wilayah */}
      <section className="space-y-3 rounded-[12px] border border-[var(--color-hairline)] bg-[var(--color-admin-card)] p-4 print:hidden">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="recap-date"
              className="block text-[12px] font-medium text-[var(--color-ink-muted)]"
            >
              Tanggal produksi
            </label>
            <input
              id="recap-date"
              type="date"
              value={selectedDate}
              onChange={(event) => setSelectedDate(event.target.value)}
              className="mt-1 h-11 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3 font-mono text-[16px] text-[var(--color-ink)] sm:text-[14px]"
            />
          </div>

          <div>
            <label
              htmlFor="recap-location"
              className="block text-[12px] font-medium text-[var(--color-ink-muted)]"
            >
              Wilayah
            </label>
            <select
              id="recap-location"
              value={locationFilter === "all" ? "all" : String(locationFilter)}
              onChange={(event) =>
                setLocationFilter(
                  event.target.value === "all" ? "all" : Number(event.target.value),
                )
              }
              className="mt-1 h-11 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3 text-[16px] text-[var(--color-ink)] sm:text-[14px]"
            >
              <option value="all">Semua wilayah</option>
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name} · {loc.timezone_label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {recap && recap.available_dates.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--color-hairline)] pt-3">
            <span className="text-[12px] text-[var(--color-ink-muted)]">Tanggal batch:</span>
            {recap.available_dates.slice(0, 6).map((dt) => (
              <button
                key={dt}
                type="button"
                onClick={() => setSelectedDate(dt)}
                className={`min-h-8 rounded-[6px] border px-2.5 font-mono text-[12px] transition-colors duration-150 ${
                  dt === recap.fulfill_date
                    ? "border-[var(--color-maroon)] bg-[var(--color-maroon)] text-[#fdfbf7]"
                    : "border-[var(--color-hairline-strong)] bg-[var(--color-admin-bg)] text-[var(--color-ink-secondary)] hover:text-[var(--color-ink)]"
                }`}
              >
                {formatDateOnlyId(dt)}
              </button>
            ))}
          </div>
        )}
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-[10px] border border-[var(--color-negative)]/25 bg-[var(--color-negative-soft)] px-4 py-3 text-[14px] text-[var(--color-negative)]"
        >
          {error}
        </div>
      )}

      {/* 4 stat card angka tabular */}
      <section className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 xl:grid-cols-4">
        {statCards.map((card) => (
          <div
            key={card.label}
            className="rounded-[12px] border border-[var(--color-hairline)] bg-[var(--color-admin-card)] p-4 sm:p-5"
          >
            <p className="text-[13px] text-[var(--color-ink-secondary)]">{card.label}</p>
            <p className="mt-3 font-mono text-[28px] leading-none font-medium text-[var(--color-ink)] tabular-nums sm:text-[30px]">
              {loading ? "—" : card.value}
            </p>
            <p className="mt-3 text-[12px] text-[var(--color-ink-muted)]">{card.meta}</p>
          </div>
        ))}
      </section>

      {/* Tabel produksi per rasa/ukuran + ringkasan per slot jam */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="min-w-0 rounded-[12px] border border-[var(--color-hairline)] bg-[var(--color-admin-card)] lg:col-span-8">
          <div className="border-b border-[var(--color-hairline)] px-5 py-4">
            <h2 className="text-[16px] font-medium text-[var(--color-ink)]">
              Jumlah produksi per rasa dan ukuran
            </h2>
            <p className="mt-0.5 text-[13px] text-[var(--color-ink-muted)]">
              {recap ? `${formatDateOnlyId(recap.fulfill_date)} · ${recap.location_name}` : ""}
            </p>
          </div>

          {!loading && (recap?.by_variant.length ?? 0) === 0 ? (
            <p className="p-6 text-[14px] text-[var(--color-ink-muted)]">
              Belum ada pesanan dibayar untuk tanggal dan wilayah ini.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--color-hairline)] text-[12px] text-[var(--color-ink-muted)]">
                    <th className="px-5 py-3 font-medium">Rasa dan ukuran</th>
                    <th className="px-4 py-3 font-medium">Pembagian slot jam</th>
                    <th className="px-5 py-3 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-hairline)]">
                  {(recap?.by_variant ?? []).map((row) => (
                    <tr key={row.variant_id}>
                      <td className="px-5 py-3 text-[var(--color-ink)]">
                        <span className="font-medium">{row.product_name}</span>
                        <span className="text-[var(--color-ink-muted)]">
                          {" "}
                          · {row.variant_name}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-[12px] text-[var(--color-ink-secondary)] tabular-nums">
                        {Object.entries(row.by_slot)
                          .map(([slot, qty]) => `${slot}: ${qty}`)
                          .join(" · ")}
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-[15px] font-medium text-[var(--color-ink)] tabular-nums">
                        {row.total_qty}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="min-w-0 rounded-[12px] border border-[var(--color-hairline)] bg-[var(--color-admin-card)] p-5 lg:col-span-4">
          <h2 className="text-[16px] font-medium text-[var(--color-ink)]">Urutan per slot jam</h2>
          <p className="mt-0.5 text-[13px] text-[var(--color-ink-muted)]">
            Beban produksi berdasarkan jam ambil atau antar
          </p>

          <div className="mt-4 divide-y divide-[var(--color-hairline)]">
            {(recap?.by_slot ?? []).length === 0 ? (
              <p className="py-4 text-[13px] text-[var(--color-ink-muted)]">Belum ada jadwal.</p>
            ) : (
              (recap?.by_slot ?? []).map((slot) => (
                <div
                  key={slot.time_slot}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div>
                    <p className="font-mono text-[13px] font-medium text-[var(--color-ink)] tabular-nums">
                      {slot.time_slot}
                    </p>
                    <p className="text-[12px] text-[var(--color-ink-muted)]">
                      {slot.order_count} pesanan
                    </p>
                  </div>
                  <span className="font-mono text-[15px] font-medium text-[var(--color-maroon-ink)] tabular-nums">
                    {slot.total_qty} bungkus
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Daftar khusus catatan Gogos Request untuk dapur */}
      <section className="rounded-[12px] border border-[var(--color-hairline)] bg-[var(--color-admin-card)]">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--color-hairline)] px-5 py-4">
          <div className="flex items-center gap-2">
            <SlidersHorizontal
              className="h-4 w-4 text-[var(--color-maroon)]"
              strokeWidth={1.5}
            />
            <h2 className="text-[16px] font-medium text-[var(--color-ink)]">
              Catatan Gogos Request untuk dapur
            </h2>
          </div>
          <span className="font-mono text-[12px] text-[var(--color-ink-muted)] tabular-nums">
            {recap?.custom_requests.length ?? 0} catatan
          </span>
        </div>

        {(recap?.custom_requests.length ?? 0) === 0 ? (
          <p className="p-5 text-[13px] text-[var(--color-ink-muted)]">
            Tidak ada catatan request khusus pada tanggal produksi ini.
          </p>
        ) : (
          <div className="divide-y divide-[var(--color-hairline)]">
            {(recap?.custom_requests ?? []).map((item, idx) => (
              <div
                key={`${item.order_code}-${idx}`}
                className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[13px]">
                    <span className="font-mono font-medium text-[var(--color-ink)]">
                      {item.order_code}
                    </span>
                    <span className="text-[var(--color-ink-secondary)]">
                      {item.customer_name}
                    </span>
                    <span className="font-mono text-[12px] text-[var(--color-ink-muted)]">
                      {item.location_name} · {item.time_slot}
                    </span>
                  </div>
                  <p className="text-[14px] text-[var(--color-maroon-ink)]">
                    Request: {item.custom_request}
                  </p>
                </div>
                <span className="shrink-0 font-mono text-[14px] font-medium text-[var(--color-ink)] tabular-nums">
                  {item.qty}× {item.variant_name}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
