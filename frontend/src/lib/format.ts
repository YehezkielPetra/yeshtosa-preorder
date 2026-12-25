const RUPIAH_FORMATTER = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 0,
});

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Rp${RUPIAH_FORMATTER.format(safe)}`;
}
