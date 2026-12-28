import type { IconName } from "@027apps/core/icons";
import { Icon } from "@/components/ui/icon";

export type FinancesAttributeIconKind =
  | "category"
  | "nature"
  | "recurring"
  | "cost_type"
  | "beneficiary"
  | "reimbursable"
  | "envelope"
  | "warning";

/** Attribute kind -> shared palette icon name (no module-local path list). */
const ATTRIBUTE_ICONS: Record<FinancesAttributeIconKind, IconName> = {
  // Shapes: a category from the closed catalogue.
  category: "shapes",
  // Tag: what kind of movement this is (ordinary, subscription, refund...).
  nature: "tag",
  // Repeat arrows: whether the expense happens again.
  recurring: "repeat",
  // Scale: fixed versus variable cost.
  cost_type: "scale",
  // People: who the expense is for.
  beneficiary: "users",
  // Receipt with a check: reimbursable or pending reimbursement.
  reimbursable: "receipt-check",
  // Envelope: optional budget pot.
  envelope: "envelope",
  // Triangle: uncategorised warning.
  warning: "alert-triangle",
};

/** Small single-tone vector for a classification attribute or its warning state. */
export function FinancesAttributeIcon({
  kind,
  size = 14,
  className = "",
}: {
  kind: FinancesAttributeIconKind;
  size?: number;
  className?: string;
}) {
  return (
    <Icon
      name={ATTRIBUTE_ICONS[kind]}
      size={size}
      className={className}
      data-icon-kind={kind}
    />
  );
}
