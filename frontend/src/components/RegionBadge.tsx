interface RegionBadgeProps {
  name: string;
  timezoneLabel: string;
  active?: boolean;
}

export function RegionBadge({ name, timezoneLabel, active = false }: RegionBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-2 font-mono text-[12px] leading-4 tabular-nums ${
        active ? "text-[var(--color-maroon-ink)]" : "text-[var(--color-ink-muted)]"
      }`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${
          active ? "bg-[var(--color-maroon)]" : "bg-[var(--color-ink-muted)]/50"
        }`}
      />
      <span>
        {name} · {timezoneLabel}
      </span>
    </span>
  );
}
