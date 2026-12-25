interface BrandMarkProps {
  compact?: boolean;
  variant?: "default" | "editorial" | "inverse";
}

export function BrandMark({ compact = false, variant = "default" }: BrandMarkProps) {
  if (variant === "editorial") {
    return (
      <span className="inline-flex flex-col items-center select-none">
        <span className="font-[var(--font-display)] text-[32px] leading-none font-medium tracking-[-0.02em] text-[var(--color-maroon)] sm:text-[36px]">
          Yeshtosa
        </span>
        <span className="mt-1 text-[11px] leading-none tracking-[0.06em] text-[var(--color-ink-muted)]">
          Gogos Makassar &amp; Jakarta
        </span>
      </span>
    );
  }

  const isInverse = variant === "inverse";

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="2"
          y="2"
          width="20"
          height="20"
          rx="6"
          fill={isInverse ? "#FDFBF7" : "#7A1F2B"}
        />
        <path
          d="M6.5 14.5L12 7.5L17.5 14.5"
          stroke={isInverse ? "#7A1F2B" : "#FDFBF7"}
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M8.5 16.5H15.5"
          stroke={isInverse ? "#7A1F2B" : "#FDFBF7"}
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
      {!compact && (
        <span
          className={`font-[var(--font-display)] text-[20px] leading-none font-medium tracking-[-0.01em] ${
            isInverse ? "text-[#fdfbf7]" : "text-[var(--color-ink)]"
          }`}
        >
          Yeshtosa
        </span>
      )}
    </span>
  );
}
