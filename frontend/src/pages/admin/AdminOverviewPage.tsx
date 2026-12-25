import { useEffect, useMemo, useState } from "react";
import { Clock, MapPin } from "lucide-react";
import { RegionBadge } from "../../components/RegionBadge";
import { ApiError, api, type AdminOverviewResponse } from "../../lib/api";
import { formatRupiah } from "../../lib/format";
import { detectDeviceTimezone, formatDualTimezone } from "../../lib/timezone";

export function AdminOverviewPage() {
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState<Date>(() => new Date());

  const deviceTimezone = useMemo(() => detectDeviceTimezone(), []);

  useEffect(() => {
    let active = true;
    api
      .adminOverview()
      .then((data) => {
        if (!active) return;
        setOverview(data);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof ApiError ? err.message : "Gagal memuat ringkasan operasional",
        );
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const statCards = [
    {
      label: "Produk aktif",
      value: overview?.total_products ?? 0,
      meta: "Pedas, Tidak Pedas, Request",
    },
    {
      label: "Varian ukuran",
      value: overview?.total_variants ?? 0,
      meta: "Kecil, Besar, Jumbo",
    },
    {
      label: "Batch terbuka",
      value: overview?.open_batches ?? 0,
      meta: "Aktif di Makassar dan Jakarta",
    },
    {
      label: "Pesanan berjalan",
      value: overview?.pending_orders ?? 0,
      meta: "Menunggu bayar hingga diproses",
    },
  ];

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-[24px] leading-[1.15] font-medium tracking-[-0.01em] text-[var(--color-ink)] sm:text-[28px]">
            Ringkasan toko
          </h1>
          <p className="mt-1.5 text-[14px] leading-5 text-[var(--color-ink-secondary)]">
            Status operasional Yeshtosa untuk wilayah Makassar dan Jakarta
          </p>
        </div>
        {overview && (
          <RegionBadge
            name={overview.store_name}
            timezoneLabel={overview.default_timezone_label}
            active
          />
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-[10px] border border-[var(--color-negative)]/25 bg-[var(--color-negative-soft)] px-4 py-3 text-[14px] text-[var(--color-negative)]"
        >
          {error}
        </div>
      )}

      {/* 4 stat card angka tabular — responsif 1 -> 2 -> 4 kolom */}
      <section className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 xl:grid-cols-4">
        {statCards.map((card) => (
          <div
            key={card.label}
            className="min-w-0 rounded-[12px] border border-[var(--color-hairline)] bg-[var(--color-admin-card)] p-4 sm:p-5"
          >
            <p className="text-[13px] leading-5 text-[var(--color-ink-secondary)]">
              {card.label}
            </p>
            <p className="mt-3 font-mono text-[28px] leading-none font-medium text-[var(--color-ink)] tabular-nums sm:text-[30px]">
              {loading ? "—" : card.value}
            </p>
            <p className="mt-3 text-[12px] leading-4 text-[var(--color-ink-muted)]">
              {card.meta}
            </p>
          </div>
        ))}
      </section>

      {/* Wilayah pre-order & jam lokal */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="min-w-0 rounded-[12px] border border-[var(--color-hairline)] bg-[var(--color-admin-card)] p-4 sm:p-6 lg:col-span-8">
          <div className="flex items-start justify-between gap-3 border-b border-[var(--color-hairline)] pb-4">
            <div className="min-w-0">
              <h2 className="text-[16px] leading-6 font-medium text-[var(--color-ink)]">
                Wilayah pre-order aktif
              </h2>
              <p className="mt-0.5 text-[13px] leading-5 text-[var(--color-ink-muted)]">
                Setiap wilayah memiliki zona waktu dan ongkir dasar masing-masing
              </p>
            </div>
            <Clock className="mt-1 h-4 w-4 shrink-0 text-[var(--color-ink-muted)]" strokeWidth={1.5} />
          </div>

          <div className="mt-4 divide-y divide-[var(--color-hairline)]">
            {(overview?.locations ?? []).map((loc) => (
              <div
                key={loc.id}
                className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <MapPin
                      className="h-4 w-4 shrink-0 text-[var(--color-maroon)]"
                      strokeWidth={1.5}
                    />
                    <span className="text-[15px] leading-5 font-medium text-[var(--color-ink)]">
                      {loc.name}
                    </span>
                    <span className="font-mono text-[12px] text-[var(--color-ink-muted)]">
                      {loc.timezone_label}
                    </span>
                  </div>
                  <p className="text-[13px] leading-5 text-[var(--color-ink-secondary)] sm:pl-6">
                    {loc.pickup_address}
                  </p>
                </div>

                <div className="min-w-0 text-left sm:shrink-0 sm:text-right">
                  <p className="break-words font-mono text-[13px] leading-5 text-[var(--color-ink)] tabular-nums">
                    {formatDualTimezone(now, loc.timezone, deviceTimezone, true)}
                  </p>
                  <p className="mt-0.5 font-mono text-[12px] leading-4 text-[var(--color-ink-muted)] tabular-nums">
                    Ongkir dasar {formatRupiah(loc.shipping_flat_fee)}
                  </p>
                </div>
              </div>
            ))}
            {!loading && (overview?.locations.length ?? 0) === 0 && (
              <p className="py-6 text-[14px] text-[var(--color-ink-muted)]">
                Belum ada wilayah aktif. Jalankan script seed awal di backend.
              </p>
            )}
          </div>
        </div>

        <div className="min-w-0 rounded-[12px] border border-[var(--color-hairline)] bg-[var(--color-admin-card)] p-4 sm:p-6 lg:col-span-4">
          <h2 className="text-[16px] leading-6 font-medium text-[var(--color-ink)]">
            Tahap pembangunan
          </h2>
          <p className="mt-0.5 text-[13px] leading-5 text-[var(--color-ink-muted)]">
            Urutan modul sesuai rencana proyek
          </p>
          <ol className="mt-4 space-y-3 text-[13px] leading-5">
            <li className="flex items-center justify-between gap-2 text-[var(--color-ink)]">
              <span className="truncate">1. Setup, skema, login admin</span>
              <span className="shrink-0 font-mono text-[12px] text-[var(--color-positive)]">
                Selesai
              </span>
            </li>
            <li className="flex items-center justify-between gap-2 text-[var(--color-ink)]">
              <span className="truncate">2. Produk, batch, kuota</span>
              <span className="shrink-0 font-mono text-[12px] text-[var(--color-positive)]">
                Selesai
              </span>
            </li>
            <li className="flex items-center justify-between gap-2 text-[var(--color-ink)]">
              <span className="truncate">3. Katalog, keranjang, checkout</span>
              <span className="shrink-0 font-mono text-[12px] text-[var(--color-positive)]">
                Selesai
              </span>
            </li>
            <li className="flex items-center justify-between gap-2 text-[var(--color-ink)]">
              <span className="truncate">4. Pembayaran dan kedaluwarsa</span>
              <span className="shrink-0 font-mono text-[12px] text-[var(--color-positive)]">
                Selesai
              </span>
            </li>
            <li className="flex items-center justify-between gap-2 text-[var(--color-ink)]">
              <span className="truncate">5. Status dan WhatsApp</span>
              <span className="shrink-0 font-mono text-[12px] text-[var(--color-positive)]">
                Selesai
              </span>
            </li>
            <li className="flex items-center justify-between gap-2 text-[var(--color-ink)]">
              <span className="truncate">6. Rekap dan laporan</span>
              <span className="shrink-0 font-mono text-[12px] text-[var(--color-positive)]">
                Selesai
              </span>
            </li>
            <li className="flex items-center justify-between gap-2 text-[var(--color-ink)]">
              <span className="truncate">7. Pengujian dan deploy</span>
              <span className="shrink-0 font-mono text-[12px] text-[var(--color-positive)]">
                Selesai
              </span>
            </li>
          </ol>
        </div>
      </section>
    </div>
  );
}
