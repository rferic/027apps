import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadOweGroupDetail: vi.fn(),
  loadOweCategories: vi.fn(),
  loadOweSettlement: vi.fn(),
  loadOweMonthTotal: vi.fn(),
  loadOweSummary: vi.fn(),
  locale: { current: "en" as "en" | "es" },
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => mocks.locale.current }));
vi.mock("@/lib/app/owe-no", () => ({
  loadOweGroupDetail: mocks.loadOweGroupDetail,
  loadOweCategories: mocks.loadOweCategories,
  loadOweSettlement: mocks.loadOweSettlement,
  loadOweMonthTotal: mocks.loadOweMonthTotal,
  loadOweSummary: mocks.loadOweSummary,
}));
const live = vi.hoisted(() => ({ enabled: true }));
vi.mock("@/components/app/live-refresh", () => ({
  LiveRefresh: (props: { enabled: boolean; screen: string; id: string }) =>
    `LIVE|${props.screen}|${props.id}|${props.enabled}`,
}));
vi.mock("@/lib/app/live-updates", () => ({
  loadLiveUpdatesEnabled: async () => live.enabled,
}));
vi.mock("@/app/app/owe-no/actions", () => ({
  saveExpenseAction: vi.fn(),
  savePaymentAction: vi.fn(),
  deleteMovementAction: vi.fn(),
  createCategoryForExpenseAction: vi.fn(),
  loadMoreMovementsAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => "/app/owe-no",
}));

import OweNoGroupPage from "./page";

const GROUP_ID = "11111111-1111-4111-8111-111111111111";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};

const GROUP = {
  id: GROUP_ID,
  name: "Casa",
  currency: "EUR",
  archived: false,
  created_by: "u-1",
  members: 2,
  role: "active" as const,
  balanceMinor: 1200,
};

const MEMBERS = [
  {
    id: "m-ana",
    display_name: "Ana",
    state: "active" as const,
    user_id: "u-1",
    kind: "user" as const,
    blocked: false,
    email: null,
  },
  {
    id: "m-luis",
    display_name: "Luis",
    state: "active" as const,
    user_id: "u-2",
    kind: "user" as const,
    blocked: false,
    email: null,
  },
];

const MOVEMENTS = [
  {
    id: "mv-1",
    kind: "expense" as const,
    description: "Supermercado",
    amount_minor: 4815,
    currency: "EUR",
    paid_by: "m-luis",
    occurred_on: "2026-12-07",
    category_id: null,
    created_by: "u-1",
    shares: [
      { memberId: "m-ana", amount_minor: 2407 },
      { memberId: "m-luis", amount_minor: 2408 },
    ],
  },
];

const SUMMARY = {
  month_total: 10000,
  previous_month_total: 8000,
  expenses_total: 30000,
  payments_total: 0,
  category_totals: [
    { name: "Comida", total: 6000 },
    { name: "Transporte", total: 4000 },
  ],
  category_history: [
    { name: "Comida", total: 20000 },
    { name: "Transporte", total: 10000 },
  ],
  people_totals: [
    { member_id: "m-ana", name: "Ana", paid: 10000, consumed: 4000 },
    { member_id: "m-luis", name: "Luis", paid: 0, consumed: 6000 },
  ],
  months: [
    { month: "2026-07", total: 5000, categories: [] },
    { month: "2026-08", total: 0, categories: [] },
    { month: "2026-09", total: 7000, categories: [{ name: "Comida", total: 7000 }] },
    { month: "2026-10", total: 8000, categories: [] },
    { month: "2026-11", total: 8000, categories: [] },
    { month: "2026-12", total: 10000, categories: [{ name: "Comida", total: 6000 }] },
  ],
  first_movement_on: "2026-07-01",
};

function detail(overrides: Record<string, unknown> = {}) {
  return {
    group: GROUP,
    members: MEMBERS,
    movements: MOVEMENTS,
    balances: new Map([
      ["m-ana", 1200],
      ["m-luis", -1200],
    ]),
    movementsHasMore: false,
    ...overrides,
  };
}

async function render(
  searchParams: Record<string, string> = {},
  id = GROUP_ID,
): Promise<string> {
  return renderToStaticMarkup(
    await OweNoGroupPage({
      params: Promise.resolve({ id }),
      searchParams: Promise.resolve(searchParams),
    }),
  );
}

beforeEach(() => {
  mocks.requireAppSession.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadOweGroupDetail.mockReset();
  mocks.loadOweGroupDetail.mockResolvedValue(detail());
  mocks.loadOweCategories.mockReset();
  mocks.loadOweCategories.mockResolvedValue([]);
  mocks.loadOweSettlement.mockReset();
  mocks.loadOweSettlement.mockResolvedValue({ transfers: [], exact: true });
  mocks.loadOweMonthTotal.mockReset();
  mocks.loadOweMonthTotal.mockResolvedValue(null);
  mocks.loadOweSummary.mockReset();
  mocks.loadOweSummary.mockResolvedValue({ summary: SUMMARY, settlementCount: 0 });
  mocks.locale.current = "en";
});

describe("/app/owe-no/[id]", () => {
  it("renders the header, the balance strip and the activity", async () => {
    const html = await render();

    expect(html).toContain("Casa");
    expect(html).toContain("2 members");
    expect(html).toContain("EUR");
    expect(html).toContain("You are owed €12.00");
    expect(html).toContain("Supermercado");
    expect(html).toContain("Paid by Luis");
    expect(html).toContain("Dec 7, 2026");
    expect(html).toContain("€48.15");
    expect(html).toContain("Add expense");
    expect(html).toMatch(/<a class="app-owe-tab" aria-current="page" href="[^"]*tab=activity"/);
  });

  it("opens the live channel for this group only when the instance switch is on", async () => {
    live.enabled = true;
    const on = await render();
    expect(on).toContain(`LIVE|owe-no|${GROUP_ID}|true`);

    live.enabled = false;
    const off = await render();
    // The screen still renders; the client only keeps the focus refresh.
    expect(off).toContain(`LIVE|owe-no|${GROUP_ID}|false`);
    live.enabled = true;
  });

  it("shows the edit control only to the author or the group creator", async () => {
    expect(await render()).toContain(">Edit</button>");

    mocks.loadOweGroupDetail.mockResolvedValue(
      detail({
        group: { ...GROUP, created_by: "u-other" },
        movements: [{ ...MOVEMENTS[0], created_by: "u-other" }],
      }),
    );
    expect(await render()).not.toContain(">Edit</button>");
  });

  it("lets the author edit a payment, without splitting it", async () => {
    mocks.loadOweGroupDetail.mockResolvedValue(
      detail({
        group: { ...GROUP, created_by: "u-other" },
        movements: [
          {
            id: "mv-settlement",
            kind: "settlement" as const,
            description: "Settlement",
            amount_minor: 4815,
            currency: "EUR",
            paid_by: "m-ana",
            occurred_on: "2026-12-07",
            category_id: null,
            created_by: "u-1",
            shares: [{ memberId: "m-luis", amount_minor: 4815 }],
          },
        ],
      }),
    );

    const html = await render();

    expect(html).toContain("Settlement");
    expect(html).toContain(">Edit</button>");
  });

  it("shows the settlement plan with who pays whom", async () => {
    mocks.loadOweSettlement.mockResolvedValue({
      exact: true,
      transfers: [{ from: "m-luis", to: "m-ana", amount_minor: 1200 }],
    });

    const html = await render({ tab: "balances" });

    expect(html).toContain("Settlement plan");
    expect(html).toContain("Luis → Ana");
    expect(html).toContain("€12.00");
    expect(html).toContain("Register payment");
    expect(html).toContain("Settle every balance");
    // The viewer is Ana, so only Luis's transfer is Luis's to settle.
    expect(html).not.toContain(">Settle up</button>");
  });

  it("marks a simplified plan when the group is too large for the exact one", async () => {
    mocks.loadOweSettlement.mockResolvedValue({
      exact: false,
      transfers: [{ from: "m-luis", to: "m-ana", amount_minor: 1200 }],
    });

    const html = await render({ tab: "balances" });

    expect(html).toContain("Simplified plan");
  });

  it("offers Load more when another page of movements exists", async () => {
    mocks.loadOweGroupDetail.mockResolvedValue(detail({ movementsHasMore: true }));

    const html = await render();

    expect(html).toContain("Load more");
  });

  it("shows the month total the server's summary reports, not a partial page", async () => {
    mocks.loadOweMonthTotal.mockResolvedValue(12345);

    const html = await render();

    expect(html).toContain("This month: €123.45");
    expect(mocks.loadOweMonthTotal).toHaveBeenCalledWith("u-1", GROUP_ID);
  });

  it("has no month total while the group has no movement", async () => {
    mocks.loadOweMonthTotal.mockResolvedValue(0);
    mocks.loadOweGroupDetail.mockResolvedValue(detail({ movements: [] }));

    const html = await render();

    expect(html).not.toContain("This month:");
    expect(html).not.toContain('type="search"');
  });

  it("paints the summary tab from the server aggregate, not from a page", async () => {
    mocks.loadOweSummary.mockResolvedValue({ summary: SUMMARY, settlementCount: 2 });

    const html = await render({ tab: "summary" });

    expect(html).toContain("Summary");
    expect(html).toContain("€100.00");
    expect(html).toContain("↑ 25 %");
    expect(html).toContain("vs last month");
    expect(html).toContain("2 pending transfers");
    expect(html).toContain("Comida");
    expect(html).toContain("€60.00 · 60 %");
    expect(html).toContain("Transporte");
    expect(html).toContain(">People</button>");
    expect(html).toContain(">Evolution</button>");
    expect(html).toMatch(/<a class="app-owe-tab" aria-current="page" href="[^"]*tab=summary"/);
    expect(mocks.loadOweSummary).toHaveBeenCalledWith("u-1", GROUP_ID);
    expect(mocks.loadOweMonthTotal).not.toHaveBeenCalled();
  });

  it("word the pending line as settled, one payment or a count", async () => {
    const settled = await render({ tab: "summary" });
    expect(settled).toContain("All settled");

    mocks.loadOweSummary.mockResolvedValue({ summary: SUMMARY, settlementCount: 1 });
    expect(await render({ tab: "summary" })).toContain("1 pending payment");

    mocks.loadOweSummary.mockResolvedValue({ summary: SUMMARY, settlementCount: 3 });
    expect(await render({ tab: "summary" })).toContain("3 pending transfers");
  });

  it("shows no category row with a zero when it had no expenses", async () => {
    mocks.loadOweSummary.mockResolvedValue({
      summary: {
        ...SUMMARY,
        category_totals: [
          { name: "Comida", total: 6000 },
          { name: "Sin gastos", total: 0 },
        ],
      },
      settlementCount: 0,
    });

    const html = await render({ tab: "summary" });

    expect(html).toContain("Comida");
    expect(html).not.toContain("Sin gastos");
    expect(html).not.toContain("€0.00 · 0 %");
  });

  it("answers a readable 404 when the summary cannot be read", async () => {
    mocks.loadOweSummary.mockResolvedValue(null);

    await expect(render({ tab: "summary" })).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("opens the expense form when Inicio's action lands on the group", async () => {
    const html = await render({ new: "expense" });

    expect(html).toContain('aria-label="Add expense"');
    expect(html).toContain("Save expense");
  });

  it("splits a new expense among the active members only, never an invitee", async () => {
    mocks.loadOweGroupDetail.mockResolvedValue(
      detail({
        members: [
          ...MEMBERS,
          {
            id: "m-nora",
            display_name: "Nora",
            state: "invited" as const,
            user_id: "u-3",
            kind: "user" as const,
            blocked: false,
            email: "nora@example.com",
          },
          {
            id: "m-pablo",
            display_name: "Pablo",
            state: "removed" as const,
            user_id: "u-4",
            kind: "user" as const,
            blocked: true,
            email: "pablo@example.com",
          },
        ],
      }),
    );

    const html = await render({ new: "expense" });

    expect(html).toMatch(/name="participants"[^>]*value="m-ana"/);
    expect(html).toMatch(/name="participants"[^>]*value="m-luis"/);
    // An invitation that has not accepted and a blocked account stay out.
    expect(html).not.toMatch(/name="participants"[^>]*value="m-nora"/);
    expect(html).not.toMatch(/name="participants"[^>]*value="m-pablo"/);
    expect(html).not.toContain('<option value="m-nora"');
  });  it("leaves the form closed on a plain visit", async () => {
    expect(await render()).not.toContain('aria-label="Add expense"');
  });

  it("renders one balance per member with the settled state for zero", async () => {
    mocks.loadOweGroupDetail.mockResolvedValue(
      detail({
        balances: new Map([
          ["m-ana", 1200],
          ["m-luis", 0],
        ]),
      }),
    );

    const html = await render({ tab: "balances" });

    expect(html).toContain("You are owed €12.00");
    expect(html).toContain("Luis");
    expect(html).toContain("All settled");
    expect(html).toContain("app-balance--zero");
    expect(html).not.toContain("Supermercado");
    expect(html).toMatch(/<a class="app-owe-tab" aria-current="page" href="[^"]*tab=balances"/);
  });

  it("names other members instead of saying you", async () => {
    const html = await render({ tab: "balances" });

    expect(html).toContain("Luis owes €12.00");
    expect(html).toContain("app-balance--negative");
  });

  it("formats dates and money in the request language", async () => {
    mocks.locale.current = "es";

    const html = await render();

    expect(html).toContain("7 dic 2026");
    expect(html).toContain("48,15");
    expect(html).toContain("Te deben");
  });

  it("answers a readable 404 for a malformed id without reading data", async () => {
    await expect(render({}, "not-a-uuid")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.loadOweGroupDetail).not.toHaveBeenCalled();
  });

  it("answers a readable 404 when the group is not readable", async () => {
    mocks.loadOweGroupDetail.mockResolvedValue(null);

    await expect(render()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("does not render the group when there is no session", async () => {
    mocks.requireAppSession.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));

    await expect(render()).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.loadOweGroupDetail).not.toHaveBeenCalled();
  });
});
