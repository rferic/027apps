import type { ReactNode, SVGProps } from "react";
import { FALLBACK_ICON, iconPath, isIconName, type IconName } from "@027apps/core/icons";

type IconSvgProps = Omit<
  SVGProps<SVGSVGElement>,
  "name" | "viewBox" | "fill" | "width" | "height" | "children"
>;

/**
 * Shared palette glyph for the panel and the PWA: the same monochrome 24x24
 * registry path painted with `currentColor`, sized by the caller. Decorative by
 * default (`aria-hidden`); pass `title` when the icon carries meaning alone.
 */
export function Icon({
  name,
  size = 18,
  className = "",
  title,
  ...rest
}: IconSvgProps & {
  name: IconName | string | null | undefined;
  size?: number;
  title?: ReactNode;
}) {
  const resolved = isIconName(name) ? name : FALLBACK_ICON;
  const labelled = title !== undefined && title !== null;
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      aria-hidden={labelled ? undefined : "true"}
      aria-label={undefined}
      role={labelled ? "img" : undefined}
      focusable="false"
      data-icon={resolved}
      className={`shrink-0 ${className}`.trim()}
      {...rest}
    >
      {labelled ? <title>{title}</title> : null}
      <path d={iconPath(resolved)} fill="currentColor" />
    </svg>
  );
}
