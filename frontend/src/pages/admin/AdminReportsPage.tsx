import { useCallback, useEffect, useState } from "react";
import {
  ApiError,
  api,
  type SalesDailyPoint,
  type SalesReportResponse,
  type StoreLocationPublic,
} from "../../lib/api";
import { formatRupiah } from "../../lib/format";
import { formatDateOnlyId } from "../../lib/timezone";

function isoDaysOffset(days: number): string {
  const dt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function shortDateLabel(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

export function AdminReportsPage() {
  const [locations, setLocations] = useState<StoreLocationPublic[]>([]);
  const [locationFilter, setLocationFilter] = useState<number | "all">("all");
  const [startDate, setStartDate] = useState<string>(() => isoDaysOffset(-30));
  const [endDate, setEndDate] = useState<string>(() => isoDaysOffset(14));
  const [report, setReport] = useState<SalesReportResponse | null>(null);
  const [selectedPoint, setSelectedPoint] = useState<SalesDailyPoint | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    setError(null);
    try {
      const [locs, data] = await Promise.all([
        api.adminListLocations(),
        api.adminGetSalesReport({
          startDate,
          endDate,
          locationId: locationFilter === "all" ? undefined : locationFilter,
        }),
      ]);
      setLocations(locs);
      setReport(data);
      setSelectedPoint(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat laporan penjualan");
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, locationFilter]);

  useEffect(() => {
    setLoading(true);
    void loadReport();
  }, [loadReport]);

  const daily = report?.daily_trend ?? [];
  const maxRevenue = daily.reduce((max, pt) => Math.max(max, pt.revenue), 0);
  const peakDate =
    daily.length > 0
      ? daily.reduce((best, pt) => (pt.revenue > best.revenue ? pt : best), daily[0]!).date
      : null;

  const topVariants = report?.top_variants ?? [];
  const maxVariantQty = topVariants[0]?.total_qty ?? 1;

  const statCards = [
    {
      label: "Total omzet",
      value: report ? formatRupiah(report.gross_revenue) : "—",
      meta: `${report?.location_name ?? "Semua wilayah"}`,
    },
    {
      label: "Pendapatan produk",
      value: report ? formatRupiah(report.product_revenue) : "—",
      meta: "Penjualan gogos saja",
    },
    {
      label: "Total ongkir",
      value: report ? formatRupiah(report.shipping_revenue) : "—",
      meta: "Dari pesanan diantar",
    },
    {
      label: "Pesanan dibayar",
      value: report ? `${report.total_orders} (${report.total_qty} bks)` : "—",
      meta: "Total pesanan dan bungkus",
    },
  ];

  const activePoint =
    selectedPoint ??
    (peakDate ? daily.find((pt) => pt.date === peakDate) ?? null : null);

  return (
    <div className="space-y-6">
      <div className="min-w-0">
        <h1 className="text-[24px] leading-[1.15] font-medium tracking-[-0.01em] text-[var(--color-ink)] sm:text-[28px]">
          Laporan penjualan
        </h1>
        <p className="mt-1.5 text-[14px] leading-5 text-[var(--color-ink-secondary)]">
          Ringkasan omzet dan varian terlaris dari pesanan yang sudah dibayar
        </p>
      </div>

      {/* Filter periode & wilayah */}
      <section className="rounded-[12px] border border-[var(--color-hairline)] bg-[var(--color-admin-card)] p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor="report-start"
              className="block text-[12px] font-medium text-[var(--color-ink-muted)]"
            >
              Dari tanggal batch
            </label>
            <input
              id="report-start"
              type="date"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
              className="mt-1 h-11 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3 font-mono text-[16px] text-[var(--color-ink)] sm:text-[14px]"
            />
          </div>

          <div>
            <label
              htmlFor="report-end"
              className="block text-[12px] font-medium text-[var(--color-ink-muted)]"
            >
              Sampai tanggal batch
            </label>
            <input
              id="report-end"
              type="date"
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
              className="mt-1 h-11 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3 font-mono text-[16px] text-[var(--color-ink)] sm:text-[14px]"
            />
          </div>

          <div>
            <label
              htmlFor="report-location"
              className="block text-[12px] font-medium text-[var(--color-ink-muted)]"
            >
              Wilayah
            </label>
            <select
              id="report-location"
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
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-[10px] border border-[var(--color-negative)]/25 bg-[var(--color-negative-soft)] px-4 py-3 text-[14px] text-[var(--color-negative)]"
        >
          {error}
        </div>
      )}

      {/* 4 stat card angka tabular — numbers only sesuai unslop */}
      <section className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 xl:grid-cols-4">
        {statCards.map((card) => (
          <div
            key={card.label}
            className="min-w-0 rounded-[12px] border border-[var(--color-hairline)] bg-[var(--color-admin-card)] p-4 sm:p-5"
          >
            <p className="text-[13px] text-[var(--color-ink-secondary)]">{card.label}</p>
            <p className="mt-3 truncate font-mono text-[22px] leading-none font-medium text-[var(--color-ink)] tabular-nums sm:text-[24px]">
              {loading ? "—" : card.value}
            </p>
            <p className="mt-3 text-[12px] text-[var(--color-ink-muted)]">{card.meta}</p>
          </div>
        ))}
      </section>

      {/* Unslop hierarchy: 1 grafik utama besar (8 col) + 1 daftar peringkat terlaris (4 col) */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="min-w-0 rounded-[12px] border border-[var(--color-hairline)] bg-[var(--color-admin-card)] p-5 lg:col-span-8">
          <div className="flex flex-col gap-2 border-b border-[var(--color-hairline)] pb-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-[16px] font-medium text-[var(--color-ink)]">
                Omzet per tanggal batch
              </h2>
              <p className="mt-0.5 text-[13px] text-[var(--color-ink-muted)]">
                Batang merah maroon menandai tanggal tertinggi atau tanggal yang Anda pilih
              </p>
            </div>
            {activePoint && (
              <div className="text-left sm:text-right">
                <p className="font-mono text-[12px] text-[var(--color-ink-muted)]">
                  {formatDateOnlyId(activePoint.date)} · {activePoint.orders_count} pesanan (
                  {activePoint.total_qty} bks)
                </p>
                <p className="font-mono text-[15px] font-medium text-[var(--color-maroon-ink)] tabular-nums">
                  {formatRupiah(activePoint.revenue)}
                </p>
              </div>
            )}
          </div>

          {daily.length === 0 ? (
            <div className="flex h-[280px] items-center justify-center text-[14px] text-[var(--color-ink-muted)]">
              Belum ada data penjualan dibayar pada rentang tanggal ini.
            </div>
          ) : (
            <div className="mt-5 overflow-x-auto">
              <div className="min-w-[420px]">
                <svg
                  viewBox="0 0 640 280"
                  role="img"
                  aria-label="Grafik omzet harian Yeshtosa"
                  className="h-[280px] w-full"
                >
                  {/* Grid horizontal tenang */}
                  {[0.25, 0.5, 0.75, 1].map((ratio) => {
                    const y = 240 - ratio * 200;
                    const labelVal = Math.round(maxRevenue * ratio);
                    return (
                      <g key={ratio}>
                        <line
                          x1="76"
                          y1={y}
                          x2="628"
                          y2={y}
                          stroke="rgba(31,27,22,0.08)"
                          strokeWidth="1"
                        />
                        <text
                          x="68"
                          y={y + 4}
                          textAnchor="end"
                          fill="#7b7266"
                          fontSize="11"
                          fontFamily="IBM Plex Mono, monospace"
                        >
                          {labelVal >= 1000 ? `${Math.round(labelVal / 1000)}rb` : labelVal}
                        </text>
                      </g>
                    );
                  })}

                  {/* Batang data — netral + 1 aksen maroon */}
                  {daily.map((pt, idx) => {
                    const plotWidth = 540;
                    const step = plotWidth / daily.length;
                    const barWidth = Math.min(36, Math.max(12, step * 0.58));
                    const x = 82 + idx * step + (step - barWidth) / 2;
                    const barHeight =
                      maxRevenue > 0 ? Math.max(4, (pt.revenue / maxRevenue) * 200) : 4;
                    const y = 240 - barHeight;
                    const isHighlighted =
                      selectedPoint ? selectedPoint.date === pt.date : pt.date === peakDate;

                    return (
                      <g
                        key={pt.date}
                        className="cursor-pointer"
                        onClick={() => setSelectedPoint(pt)}
                        onMouseEnter={() => setSelectedPoint(pt)}
                      >
                        <rect
                          x={x}
                          y={y}
                          width={barWidth}
                          height={barHeight}
                          rx="4"
                          fill={isHighlighted ? "#7a1f2b" : "#d8d1c7"}
                        />
                        <text
                          x={x + barWidth / 2}
                          y="262"
                          textAnchor="middle"
                          fill={isHighlighted ? "#1f1b16" : "#7b7266"}
                          fontSize="11"
                          fontFamily="IBM Plex Mono, monospace"
                        >
                          {shortDateLabel(pt.date)}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          )}
        </div>

        {/* Daftar peringkat varian terlaris dengan bilah tipis */}
        <div className="min-w-0 rounded-[12px] border border-[var(--color-hairline)] bg-[var(--color-admin-card)] p-5 lg:col-span-4">
          <h2 className="text-[16px] font-medium text-[var(--color-ink)]">Produk terlaris</h2>
          <p className="mt-0.5 text-[13px] text-[var(--color-ink-muted)]">
            Urutan berdasarkan jumlah bungkus terjual
          </p>

          <div className="mt-5 space-y-4">
            {topVariants.length === 0 ? (
              <p className="text-[13px] text-[var(--color-ink-muted)]">Belum ada data penjualan.</p>
            ) : (
              topVariants.slice(0, 8).map((item, idx) => {
                const widthPct = Math.max(6, Math.round((item.total_qty / maxVariantQty) * 100));
                return (
                  <div key={item.variant_id} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-[13px]">
                      <span className="min-w-0 truncate text-[var(--color-ink)]">
                        <span className="font-medium">{item.product_name}</span>
                        <span className="text-[var(--color-ink-muted)]">
                          {" "}
                          · {item.variant_name}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[12px] font-medium text-[var(--color-ink)] tabular-nums">
                        {item.total_qty} bks
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-admin-raised)]">
                      <div
                        style={{ width: `${widthPct}%` }}
                        className={`h-full rounded-full ${
                          idx === 0 ? "bg-[var(--color-maroon)]" : "bg-[var(--color-ink-muted)]/60"
                        }`}
                      />
                    </div>
                    <p className="text-right font-mono text-[12px] text-[var(--color-ink-muted)] tabular-nums">
                      {formatRupiah(item.revenue)}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </section>

      {/* Ringkasan perbandingan wilayah Makassar vs Jakarta */}
      <section className="rounded-[12px] border border-[var(--color-hairline)] bg-[var(--color-admin-card)]">
        <div className="border-b border-[var(--color-hairline)] px-5 py-4">
          <h2 className="text-[16px] font-medium text-[var(--color-ink)]">
            Ringkasan per wilayah
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-left text-[13px]">
            <thead>
              <tr className="border-b border-[var(--color-hairline)] text-[12px] text-[var(--color-ink-muted)]">
                <th className="px-5 py-3 font-medium">Wilayah</th>
                <th className="px-4 py-3 text-right font-medium">Pesanan</th>
                <th className="px-4 py-3 text-right font-medium">Total bungkus</th>
                <th className="px-5 py-3 text-right font-medium">Omzet</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-hairline)]">
              {(report?.by_region ?? []).map((row) => (
                <tr key={row.location_id}>
                  <td className="px-5 py-3 font-medium text-[var(--color-ink)]">
                    {row.location_name}{" "}
                    <span className="font-mono text-[12px] font-normal text-[var(--color-ink-muted)]">
                      {row.timezone_label}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-[var(--color-ink-secondary)] tabular-nums">
                    {row.orders_count}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-[var(--color-ink-secondary)] tabular-nums">
                    {row.total_qty}
                  </td>
                  <td className="px-5 py-3 text-right font-mono font-medium text-[var(--color-ink)] tabular-nums">
                    {formatRupiah(row.revenue)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
