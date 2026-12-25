interface BrandMarkProps {
  compact?: boolean;
}

export function BrandMark({ compact = false }: BrandMarkProps) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      {/* Tanda merek datar terinspirasi lipatan gogos daun pisang, warna solid maroon */}
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect x="2" y="2" width="20" height="20" rx="6" fill="#7A1F2B" />
        <path
          d="M6.5 14.5L12 7.5L17.5 14.5"
          stroke="#FDFBF7"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M8.5 16.5H15.5"
          stroke="#FDFBF7"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
      {!compact && (
        <span className="text-[17px] leading-none font-medium tracking-[-0.01em] text-[var(--color-ink)]">
          Yeshtosa
        </span>
      )}
    </span>
  );
}
