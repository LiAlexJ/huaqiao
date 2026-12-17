export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true" focusable="false">
      <rect x="2" y="4" width="16" height="14" rx="5" style={{ fill: "var(--color-primary)" }} />
      <rect x="10" y="10" width="16" height="14" rx="5" style={{ fill: "var(--color-brand-accent)" }} />
    </svg>
  );
}
