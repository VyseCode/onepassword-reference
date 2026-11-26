import Link from "next/link";

export function Brand({
  compact = false,
  href = "/",
}: {
  compact?: boolean;
  href?: string;
}) {
  return (
    <Link href={href} className="inline-flex items-center gap-2.5" aria-label="Citadel home">
      <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-brand text-white shadow-sm">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
          <path
            d="M12 2.6 4.6 5.5v5.4c0 4.6 2.9 8.2 7.4 9.8 4.5-1.6 7.4-5.2 7.4-9.8V5.5L12 2.6Z"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <circle cx="12" cy="11.4" r="2.4" stroke="currentColor" strokeWidth="1.6" />
          <path d="M12 13.8v3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </span>
      {!compact && (
        <span className="text-[17px] font-semibold tracking-[-0.02em] text-ink">
          citadel
        </span>
      )}
    </Link>
  );
}
