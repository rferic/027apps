import type { LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import { CategoryIcon } from "@/components/finances/category-icon";
import { financesSlotClass } from "@/components/finances/finances-icon";
import {
  FinancesAttributeIcon,
  type FinancesAttributeIconKind,
} from "@/components/finances/attribute-icon";
import type {
  FinancesClassificationLabels,
  FinancesClassificationValue,
} from "@/lib/app/finances-format";
import { financesCategoryLookup } from "@/lib/finances-category";

type ChipValue = Pick<
  FinancesClassificationValue,
  "category_key" | "nature" | "recurring" | "cost_type" | "beneficiary" | "reimbursable" | "envelope_id"
>;

export interface FinancesClassificationChipsProps {
  value: ChipValue;
  catalogue: LocalizedCatalogue;
  labels: FinancesClassificationLabels;
  envelopes?: readonly { id: string; name: string }[];
  variant?: "panel" | "pwa";
  /** Prefix for data-testid values, e.g. `finances-concept` or `finances-pwa-row`. */
  testIdPrefix: string;
  /** Keeps the historical category-icon test id where callers already had one. */
  categoryIconTestId?: string;
}

function attributeValue(
  value: string | null,
  options: Record<string, string>,
  notSet: string,
): string {
  if (!value) return notSet;
  return options[value] ?? value;
}

function classNames(variant: "panel" | "pwa", pwa: string, panel: string): string {
  return variant === "pwa" ? pwa : panel;
}

/**
 * Readable classification summary used by concept cards, individual movement
 * cards and edit dialog headers: the category chip carries the catalogue icon
 * and group colour (or a visible warning when uncategorised) and every closed
 * attribute is its own labelled chip with an icon and value, wrapping freely.
 */
// eslint-disable-next-line complexity
export function FinancesClassificationChips({
  value,
  catalogue,
  labels,
  envelopes = [],
  variant = "panel",
  testIdPrefix,
  categoryIconTestId,
}: FinancesClassificationChipsProps) {
  const selected = financesCategoryLookup(value.category_key, catalogue);
  const env = envelopes.find((entry) => entry.id === value.envelope_id) ?? null;
  const subscription = value.nature === "subscription";
  const attributes: Array<{
    field: string;
    icon: FinancesAttributeIconKind;
    label: string;
    value: string;
  }> = [
    {
      field: "nature",
      icon: "nature",
      label: labels.nature,
      value: attributeValue(value.nature, labels.natureOption, labels.notSet),
    },
    {
      field: "recurring",
      icon: "recurring",
      label: labels.recurring,
      value: subscription
        ? labels.recurringSubscription
        : attributeValue(value.recurring, labels.recurringOption, labels.notSet),
    },
    {
      field: "cost_type",
      icon: "cost_type",
      label: labels.costType,
      value: subscription
        ? labels.fixedSubscription
        : attributeValue(value.cost_type, labels.costTypeOption, labels.notSet),
    },
    {
      field: "beneficiary",
      icon: "beneficiary",
      label: labels.beneficiary,
      value: attributeValue(value.beneficiary, labels.beneficiaryOption, labels.notSet),
    },
    {
      field: "reimbursable",
      icon: "reimbursable",
      label: labels.reimbursable,
      value: attributeValue(value.reimbursable, labels.reimbursableOption, labels.notSet),
    },
    {
      field: "envelope",
      icon: "envelope",
      label: labels.envelope,
      value: env ? env.name : labels.noEnvelope,
    },
  ];

  return (
    <div
      className={classNames(
        variant,
        "app-fin-class-chips",
        "flex min-w-0 flex-wrap items-center gap-1.5",
      )}
      data-testid={`${testIdPrefix}-classification`}
    >
      <span
        data-testid={`${testIdPrefix}-category`}
        data-color-slot={selected?.group.color_slot ?? ""}
        data-uncategorised={selected ? undefined : "true"}
        className={
          selected
            ? `${classNames(
                variant,
                "app-fin-category-chip",
                "inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border px-2 py-1 text-[11px] font-semibold leading-4",
              )} ${financesSlotClass(selected.group.color_slot)} fin-slot-chip`
            : classNames(
                variant,
                "app-fin-category-chip app-fin-category-chip--uncategorised",
                "inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border border-warning bg-warning/10 px-2 py-1 text-[11px] font-semibold leading-4 text-warning",
              )
        }
      >
        {selected ? (
          <CategoryIcon
            icon={selected.leaf.icon}
            colorSlot={selected.group.color_slot}
            size={20}
            iconSize={12}
            testId={categoryIconTestId ?? `${testIdPrefix}-category-icon`}
          />
        ) : (
          <FinancesAttributeIcon kind="warning" size={14} />
        )}
        <span className="min-w-0 break-words">
          {selected ? selected.leaf.label : labels.noCategory}
        </span>
      </span>
      {attributes.map((entry) => (
        <span
          key={entry.field}
          data-testid={`${testIdPrefix}-attr-${entry.field}`}
          data-attribute={entry.field}
          className={classNames(
            variant,
            "app-fin-attr-chip",
            "inline-flex min-w-0 max-w-full items-center gap-1 rounded-full border border-border bg-muted/50 px-2 py-1 text-[11px] leading-4 text-foreground",
          )}
        >
          <FinancesAttributeIcon kind={entry.icon} size={13} />
          <span className={classNames(variant, "app-fin-attr-chip-label", "font-semibold opacity-70")}>
            {entry.label}:
          </span>
          <span className={classNames(variant, "app-fin-attr-chip-value", "min-w-0 break-words font-semibold")}>
            {entry.value}
          </span>
        </span>
      ))}
    </div>
  );
}
