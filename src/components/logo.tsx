// SmartBook mark: a location pin with a check, for "a place, booked".
const PIN =
  "M16 2C9.9 2 5 6.8 5 12.8c0 7.6 9.6 16.4 10.1 16.8a1.3 1.3 0 0 0 1.8 0C17.4 29.2 27 20.4 27 12.8 27 6.8 22.1 2 16 2Z";

export function LogoMark({ size = 32, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className}>
      <path d={PIN} fill="currentColor" />
      <path d="M10.6 13.4l3.7 3.7 7.1-7.4" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** `tone` is the background the logo sits on: "dark" for the navy header, "light" for white areas. */
export function Logo({ tone = "light", size = 32 }: { tone?: "light" | "dark"; size?: number }) {
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark size={size} className="shrink-0 text-teal" />
      <span className={`font-display text-xl font-extrabold tracking-tight ${tone === "dark" ? "text-white" : "text-ink"}`}>
        Smart<span className="text-teal">Book</span>
      </span>
    </span>
  );
}
