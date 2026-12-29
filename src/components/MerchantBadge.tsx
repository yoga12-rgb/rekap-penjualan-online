import type { CSSProperties } from "react";
import { getMerchantTheme } from "@/lib/merchantColors";

export function MerchantBadge({
  name,
  color,
  solid = false,
}: {
  name: string | null | undefined;
  color?: string | null;
  solid?: boolean;
}) {
  const t = getMerchantTheme(name, color);

  if (solid) {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap"
        style={{ backgroundColor: t.bg, color: t.fg }}
      >
        <span
          className="inline-block h-1.5 w-1.5 rounded-full"
          style={{ backgroundColor: t.fg }}
        />
        {name ?? "-"}
      </span>
    );
  }

  const vars = {
    "--mb-bg": t.soft,
    "--mb-fg": t.softFg,
    "--mb-ring": t.ring,
    "--mb-dot": t.dot,
    "--mb-dark-bg": t.darkSoft,
    "--mb-dark-fg": t.darkSoftFg,
    "--mb-dark-ring": t.darkRing,
    "--mb-dark-dot": t.darkDot,
  } as CSSProperties;

  return (
    <span
      className="merchant-badge-soft inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap"
      style={vars}
    >
      <span className="merchant-badge-soft-dot inline-block h-1.5 w-1.5 rounded-full" />
      {name ?? "-"}
    </span>
  );
}

export function MerchantDot({
  name,
  color,
}: {
  name: string | null | undefined;
  color?: string | null;
}) {
  const t = getMerchantTheme(name, color);
  return (
    <span
      className="inline-block h-2.5 w-2.5 rounded-full mr-1.5 align-middle"
      style={{ backgroundColor: t.bg }}
    />
  );
}
