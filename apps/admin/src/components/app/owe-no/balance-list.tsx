import type { BalanceTone } from "@/lib/app/format";

/** One member's balance, already worded and colored by the server page. */
export interface BalanceRow {
  id: string;
  name: string;
  label: string;
  tone: BalanceTone;
}

/**
 * The group's per-member balances. It is a card, like the mockup: the name on
 * the left and the balance in its semantic color on the right. A zero balance
 * reads "All settled", never a formatted zero.
 */
export function BalanceList({ rows }: { rows: readonly BalanceRow[] }) {
  return (
    <ul role="list" className="app-balances">
      {rows.map((row) => (
        <li key={row.id} className="app-balance-row">
          <span className="app-balance-name">{row.name}</span>
          <span className={`app-balance-value app-balance--${row.tone}`}>{row.label}</span>
        </li>
      ))}
    </ul>
  );
}
