export type FinancesAttributeIconKind =
  | "category"
  | "nature"
  | "recurring"
  | "cost_type"
  | "beneficiary"
  | "reimbursable"
  | "envelope"
  | "warning";

const PATHS: Record<FinancesAttributeIconKind, readonly string[]> = {
  // Shapes: a category from the closed catalogue.
  category: [
    "M4 8a4 4 0 1 0 8 0a4 4 0 1 0 -8 0",
    "M14 13h5a1 1 0 0 1 1 1v5a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-5a1 1 0 0 1 1 -1z",
    "M17 3l4 7h-8z",
  ],
  // Tag: what kind of movement this is (ordinary, subscription, refund...).
  nature: ["M4 5v6l9 9 8-8-9-9H5a1 1 0 0 0 -1 1z", "M8.5 9.5a1 1 0 1 0 0-2a1 1 0 0 0 0 2z"],
  // Repeat arrows: whether the expense happens again.
  recurring: ["M4 9a4 4 0 0 1 4-4h9", "M14 2l3 3-3 3", "M20 15a4 4 0 0 1 -4 4H7", "M10 22l-3-3 3-3"],
  // Scale: fixed versus variable cost.
  cost_type: ["M12 3v18", "M8 21h8", "M5 7h14", "M5 7l-3 6h6z", "M19 7l-3 6h6z"],
  // People: who the expense is for.
  beneficiary: [
    "M5.5 8a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0",
    "M14.5 9a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0",
    "M3 20c0-3 3-5 6-5s6 2 6 5",
    "M16 14c2.5.3 4.5 2 4.5 4.5",
  ],
  // Receipt with a check: reimbursable or pending reimbursement.
  reimbursable: ["M6 3h12v18l-3-2-3 2-3-2-3 2z", "M9 10l2 2 4-4"],
  // Envelope: optional budget pot.
  envelope: ["M3 6h18v12H3z", "M3 7l9 6 9-6"],
  // Triangle: uncategorised warning.
  warning: ["M12 3l9 17H3z", "M12 10v4", "M12 17.2h0.01"],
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
    <svg
      aria-hidden="true"
      focusable="false"
      data-icon-kind={kind}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
    >
      {PATHS[kind].map((path, index) => (
        <path key={index} d={path} />
      ))}
    </svg>
  );
}
