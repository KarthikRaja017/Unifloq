/**
 * Unifloq logo — inline SVG, no binary asset dependency.
 *
 * Mark: a geometric lowercase "uq" in dark slate-blue (#1e3a5f);
 * the q's descender turns into a forward arrow (teal arrowhead),
 * for "one company, one flow — forward".
 */
export function LogoMark({ size = 36, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={Math.round(size * 1.34)}
      height={size}
      viewBox="0 0 64 48"
      role="img"
      aria-label="Unifloq"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* u */}
      <path d="M10 13v15a8 8 0 0 0 16 0V13" stroke="#1e3a5f" strokeWidth="5.5" />
      {/* q bowl + descender that flows into the arrow shaft */}
      <circle cx="40" cy="21" r="8" stroke="#1e3a5f" strokeWidth="5.5" />
      <path d="M48 13v21h9" stroke="#1e3a5f" strokeWidth="5.5" />
      {/* forward arrowhead */}
      <path d="M51 27l7.5 7-7.5 7" stroke="#0d9488" strokeWidth="5" />
    </svg>
  );
}

export function Logo({
  size = 36,
  wordmark = true,
  subtitle,
  className = "",
}: {
  /** Mark height in px; wordmark scales with it. */
  size?: number;
  wordmark?: boolean;
  /** Optional small line under the wordmark, e.g. "by Orynez". */
  subtitle?: string;
  className?: string;
}) {
  return (
    <span className={`logo ${className}`} style={{ ["--logo-size" as string]: `${size}px` }}>
      <LogoMark size={size} className="logo-mark" />
      {wordmark && (
        <span className="logo-wordmark">
          <strong>Unifloq</strong>
          {subtitle && <small>{subtitle}</small>}
        </span>
      )}
    </span>
  );
}
