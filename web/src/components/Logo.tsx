// RIN logo - a multi-colour "connected squares" mark (inspired by RI Connect),
// with the brand blue leading. The mark is multi-colour by design; the rest of
// the UI stays white + blue.

export const LOGO_COLORS = {
  orange: "#F5811F",
  blue: "#1D4ED8",
  teal: "#12B5A5",
  sky: "#3B82F6",
  hub: "#0A2E8C",
};

export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" className={className}
      role="img" aria-label="ITRO">
      <defs>
        <radialGradient id="rinHub" cx="0.42" cy="0.38" r="0.85">
          <stop offset="0" stopColor="#3B6FE0" />
          <stop offset="1" stopColor={LOGO_COLORS.hub} />
        </radialGradient>
      </defs>
      {/* colored tapered arms (behind the hub) */}
      <g strokeLinecap="round">
        <line x1="24" y1="24" x2="12" y2="12" stroke={LOGO_COLORS.orange} strokeWidth="6" />
        <line x1="24" y1="24" x2="36" y2="12" stroke={LOGO_COLORS.blue} strokeWidth="6" />
        <line x1="24" y1="24" x2="12" y2="36" stroke={LOGO_COLORS.teal} strokeWidth="6" />
        <line x1="24" y1="24" x2="36" y2="36" stroke={LOGO_COLORS.sky} strokeWidth="6" />
      </g>
      {/* 4-point star hub (points toward the corners) */}
      <path d="M16.93 16.93 L24 19.8 L31.07 16.93 L28.2 24 L31.07 31.07 L24 28.2 L16.93 31.07 L19.8 24 Z"
        fill="url(#rinHub)" />
      {/* corner nodes */}
      <circle cx="12" cy="12" r="5.2" fill={LOGO_COLORS.orange} />
      <circle cx="36" cy="12" r="5.2" fill={LOGO_COLORS.blue} />
      <circle cx="12" cy="36" r="5.2" fill={LOGO_COLORS.teal} />
      <circle cx="36" cy="36" r="5.6" fill={LOGO_COLORS.sky} />
    </svg>
  );
}

export function Logo({ height = 40, className }: { height?: number; className?: string }) {
  return (
    <img
      src="/itro-logo.png"
      alt="ITRO - Indian Testing & Research Organisation"
      className={className}
      style={{ height, width: "auto" }}
    />
  );
}
