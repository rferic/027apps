import { FINANCES_COLOR_SLOTS } from "@027apps/finances/catalogue.js";
import { FINANCES_FALLBACK_ICON, isFinancesIconKey } from "@027apps/finances/icons.js";
import { Icon } from "@/components/ui/icon";

/** One single-tone catalogue icon; decorative next to its visible label. */
export function FinancesIcon({
  icon,
  size = 18,
  className = "",
}: {
  icon: string | null | undefined;
  size?: number;
  className?: string;
}) {
  const resolved = isFinancesIconKey(icon) ? icon : FINANCES_FALLBACK_ICON;
  return (
    <Icon
      name={resolved}
      size={size}
      className={className}
      data-icon={icon ?? "fallback"}
    />
  );
}

export function financesSlotClass(colorSlot: string): string {
  const slot = (FINANCES_COLOR_SLOTS as readonly string[]).includes(colorSlot)
    ? colorSlot
    : "slate";
  return `fin-slot fin-slot-${slot}`;
}

/** A coloured tile with the catalogue icon, shared by panel and PWA. */
export function FinancesCategoryIcon({
  icon,
  colorSlot,
  size = 32,
  iconSize = 18,
  className = "",
  testId,
}: {
  icon: string | null | undefined;
  colorSlot: string;
  size?: number;
  iconSize?: number;
  className?: string;
  testId?: string;
}) {
  return (
    <span
      aria-hidden="true"
      data-testid={testId}
      data-color-slot={colorSlot}
      className={`fin-slot-tile ${financesSlotClass(colorSlot)} ${className}`}
      style={{ width: size, height: size }}
    >
      <FinancesIcon icon={icon} size={iconSize} />
    </span>
  );
}
