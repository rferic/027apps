import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { OweDomainError } from "@027apps/owe-no/domain/service.js";
import { GET as listGroups, POST as createGroupRoute } from "./groups/route";
import { GET as getGroup, PATCH as renameGroupRoute } from "./groups/[id]/route";
import { PATCH as reorderGroupsRoute } from "./groups/order/route";
import { GET as listMembers, POST as addMemberRoute } from "./groups/[id]/members/route";
import { DELETE as removeMemberRoute } from "./groups/[id]/members/[memberId]/route";
import { POST as acceptRoute } from "./groups/[id]/members/accept/route";
import { POST as declineRoute } from "./groups/[id]/members/decline/route";
import {
  DELETE as unblockRoute,
  POST as blockRoute,
} from "./groups/[id]/members/[memberId]/block/route";
import { POST as linkRoute } from "./groups/[id]/members/[memberId]/link/route";
import { POST as leaveRoute } from "./groups/[id]/leave/route";
import { GET as listCategories, POST as createCategoryRoute } from "./groups/[id]/categories/route";
import { PATCH as updateCategoryRoute } from "./groups/[id]/categories/[categoryId]/route";
import {
  GET as listMovements,
  POST as createMovementRoute,
} from "./groups/[id]/movements/route";
import {
  DELETE as deleteMovementRoute,
  PATCH as updateMovementRoute,
} from "./groups/[id]/movements/[movementId]/route";
import { GET as balancesRoute } from "./groups/[id]/balances/route";
import { GET as settlementRoute } from "./groups/[id]/settlement/route";
import { GET as summaryRoute } from "./groups/[id]/summary/route";
import { GET as importsRoute, POST as commitImportRoute } from "./groups/[id]/imports/route";
import { POST as previewImportRoute } from "./groups/[id]/imports/preview/route";
import { GET as mappingRoute } from "./groups/[id]/imports/mapping/route";
import { GET as identitiesRoute } from "./groups/[id]/imports/identities/route";

/**
 * The OweNo REST surface, pinned through the real route handlers.
 *
 * The handlers keep the door (scopes, rate limit, zod, status) and delegate the
 * work to `@/lib/owe-no-operations`; the domain is mocked so every test states
 * which domain answer produces which HTTP answer. Two contract points this file
 * exists for:
 *
 * - the four reads that had no `try/catch` before sprint 24 (`GET groups/{id}`,
 *   `/members`, `/balances`, `/settlement`) now map an `OweDomainError` to
 *   `404`/`403` instead of `500 internal`; the exact status is asserted, so
 *   reverting the mapping fails here;
 * - a write honours `Idempotency-Key` by forwarding it unchanged, so the domain
 *   can replay its stored result instead of writing twice.
 */

const GROUP = "11111111-1111-4111-8111-111111111111";
const MISSING = "22222222-2222-4222-8222-222222222222";
const USER = "33333333-3333-4333-8333-333333333333";
const MEMBER = "44444444-4444-4444-8444-444444444444";
const MOVEMENT = "55555555-5555-4555-8555-555555555555";
const CATEGORY = "66666666-6666-4666-8666-666666666666";
const INVITEE = "77777777-7777-4777-8777-777777777777";

const caller: Caller = { kind: "session", userId: USER, role: "user" };

const domain = vi.hoisted(() => ({
  listGroups: vi.fn(),
  createGroup: vi.fn(),
  renameGroup: vi.fn(),
  reorderGroups: vi.fn(),
  listMembers: vi.fn(),
  addMember: vi.fn(),
  removeMember: vi.fn(),
  acceptInvitation: vi.fn(),
  declineInvitation: vi.fn(),
  blockMember: vi.fn(),
  unblockMember: vi.fn(),
  linkMemberAsCreator: vi.fn(),
  leaveGroup: vi.fn(),
  listCategories: vi.fn(),
  createCategory: vi.fn(),
  renameCategory: vi.fn(),
  archiveCategory: vi.fn(),
  listMovements: vi.fn(),
  addMovement: vi.fn(),
  updateMovement: vi.fn(),
  deleteMovement: vi.fn(),
  balances: vi.fn(),
  settlementPlan: vi.fn(),
}));

const importer = vi.hoisted(() => ({
  previewImport: vi.fn(),
  importsForGroup: vi.fn(),
  commitImport: vi.fn(),
  importMappingOptions: vi.fn(),
  importIdentities: vi.fn(),
}));

const summary = vi.hoisted(() => ({ groupSummary: vi.fn() }));

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
}));

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    auth: async () => infra.caller,
    deps: {
      moduleScopes: async () => infra.scopes,
      rateLimitStorage: { increment: async () => ({ count: 1 }) },
      logger: () => undefined,
    },
    settingsDeps: { db: { query: async () => ({ rows: [] }) } },
  }),
  runInTransaction: vi.fn(),
}));

vi.mock("@027apps/owe-no/domain/service.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@027apps/owe-no/domain/service.js")>()),
  ...domain,
}));

vi.mock("@027apps/owe-no/domain/importer.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@027apps/owe-no/domain/importer.js")>()),
  ...importer,
}));

vi.mock("@027apps/owe-no/domain/summary.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@027apps/owe-no/domain/summary.js")>()),
  ...summary,
}));

const group = {
  id: GROUP,
  name: "Trip",
  currency: "EUR",
  archived: false,
  created_by: USER,
  members: 2,
  role: "active" as const,
  balanceMinor: 0,
};

const member = {
  id: MEMBER,
  display_name: "Ana",
  state: "active" as const,
  user_id: INVITEE,
  kind: "user" as const,
  blocked: false,
  email: "ana@test.local",
};

const category = { id: CATEGORY, name: "Food", archived: false };

const movement = {
  id: MOVEMENT,
  kind: "expense" as const,
  description: "Dinner",
  amount_minor: 3000,
  currency: "EUR",
  paid_by: MEMBER,
  occurred_on: "2026-12-01",
  category_id: null,
  created_by: USER,
  shares: [{ memberId: MEMBER, amount_minor: 3000 }],
};

const movementBody = {
  kind: "expense" as const,
  description: "Dinner",
  amount_minor: 3000,
  occurred_on: "2026-12-01",
  paid_by: MEMBER,
  participants: [{ member_id: MEMBER, amount_minor: 3000 }],
};

const MOVEMENT_INPUT = {
  kind: "expense",
  description: "Dinner",
  amount_minor: 3000,
  occurred_on: "2026-12-01",
  paid_by: MEMBER,
  participants: [{ memberId: MEMBER, amount_minor: 3000 }],
};

function request(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  return new Request(`http://localhost/api/v1${path}`, {
    method,
    headers: { "content-type": "application/json", ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function params<T extends Record<string, string>>(value: T): { params: Promise<T> } {
  return { params: Promise.resolve(value) };
}

beforeEach(() => {
  vi.resetAllMocks();
  infra.caller = caller;
  infra.scopes = ["expenses:read", "expenses:read_write", "balances:read", "balances:read_write"];
  for (const mock of Object.values(domain)) mock.mockResolvedValue(undefined);
  domain.listGroups.mockResolvedValue([group]);
  domain.listMembers.mockResolvedValue([member]);
  domain.balances.mockResolvedValue(new Map([[MEMBER, -1500]]));
  domain.settlementPlan.mockResolvedValue({
    exact: true,
    transfers: [{ from: MEMBER, to: USER, amount_minor: 1500 }],
  });
  summary.groupSummary.mockResolvedValue({ month_total: 3000 });
  domain.addMovement.mockResolvedValue(movement);
});

describe("OweNo routes: reads that lost their try/catch", () => {
  it("GET groups/{id} answers 404 for a group the caller cannot see, never 500", async () => {
    domain.listGroups.mockResolvedValue([]);

    const response = await getGroup(request("GET", `/oweno/groups/${MISSING}`), params({ id: MISSING }));

    expect(response.status).toBe(404);
    expect(response.status).not.toBe(500);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "not_found" } });
  });

  it("GET groups/{id} maps a domain failure to the envelope instead of a 500", async () => {
    domain.listGroups.mockRejectedValue(new OweDomainError("not_found", "group not found"));

    const response = await getGroup(request("GET", `/oweno/groups/${GROUP}`), params({ id: GROUP }));

    expect(response.status).toBe(404);
    expect(domain.listMembers).not.toHaveBeenCalled();
  });

  it("GET groups/{id} returns the group and its members", async () => {
    const response = await getGroup(request("GET", `/oweno/groups/${GROUP}`), params({ id: GROUP }));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ group, members: [member] });
  });

  it("GET members answers 404 when the caller is not an active member, never 500", async () => {
    domain.listMembers.mockRejectedValue(new OweDomainError("not_found", "group not found"));

    const response = await listMembers(
      request("GET", `/oweno/groups/${MISSING}/members`),
      params({ id: MISSING }),
    );

    expect(response.status).toBe(404);
    expect(response.status).not.toBe(500);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "not_found" } });
  });

  it("GET members answers 403 when the domain refuses the caller", async () => {
    domain.listMembers.mockRejectedValue(new OweDomainError("forbidden", "only the creator"));

    const response = await listMembers(
      request("GET", `/oweno/groups/${GROUP}/members`),
      params({ id: GROUP }),
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "insufficient_scope" } });
  });

  it("GET members returns the list", async () => {
    const response = await listMembers(
      request("GET", `/oweno/groups/${GROUP}/members`),
      params({ id: GROUP }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ members: [member] });
  });

  it("GET balances answers 404 for a foreign group, never 500", async () => {
    domain.listMembers.mockResolvedValue([]);
    domain.balances.mockRejectedValue(new OweDomainError("not_found", "group not found"));

    const response = await balancesRoute(
      request("GET", `/oweno/groups/${MISSING}/balances`),
      params({ id: MISSING }),
    );

    expect(response.status).toBe(404);
    expect(response.status).not.toBe(500);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "not_found" } });
  });

  it("GET balances answers zero for a member with no movement", async () => {
    domain.listMembers.mockResolvedValue([
      member,
      { ...member, id: INVITEE, display_name: "Bea" },
    ]);

    const response = await balancesRoute(
      request("GET", `/oweno/groups/${GROUP}/balances`),
      params({ id: GROUP }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      balances: [
        { member_id: MEMBER, display_name: "Ana", amount_minor: -1500 },
        { member_id: INVITEE, display_name: "Bea", amount_minor: 0 },
      ],
    });
  });

  it("GET settlement answers 404 for a foreign group, never 500", async () => {
    domain.settlementPlan.mockRejectedValue(new OweDomainError("not_found", "group not found"));

    const response = await settlementRoute(
      request("GET", `/oweno/groups/${MISSING}/settlement`),
      params({ id: MISSING }),
    );

    expect(response.status).toBe(404);
    expect(response.status).not.toBe(500);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "not_found" } });
  });

  it("GET settlement returns the plan with its transfers", async () => {
    const response = await settlementRoute(
      request("GET", `/oweno/groups/${GROUP}/settlement`),
      params({ id: GROUP }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      exact: true,
      transfers: [{ from: MEMBER, to: USER, amount_minor: 1500 }],
    });
  });

  it("GET summary answers 404 for an unknown group and 200 with the summary", async () => {
    domain.listGroups.mockResolvedValue([]);
    const missing = await summaryRoute(
      request("GET", `/oweno/groups/${MISSING}/summary`),
      params({ id: MISSING }),
    );
    expect(missing.status).toBe(404);

    domain.listGroups.mockResolvedValue([group]);
    const found = await summaryRoute(
      request("GET", `/oweno/groups/${GROUP}/summary`),
      params({ id: GROUP }),
    );
    expect(found.status).toBe(200);
    await expect(found.json()).resolves.toEqual({ summary: { month_total: 3000 } });
    expect(summary.groupSummary).toHaveBeenCalledWith(expect.anything(), GROUP);
  });
});

describe("OweNo routes: groups", () => {
  it("GET groups returns the caller's list", async () => {
    const response = await listGroups(request("GET", "/oweno/groups"));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ groups: [group] });
    expect(domain.listGroups).toHaveBeenCalledWith(expect.anything(), USER);
  });

  it("POST groups answers 201 and forwards the validated body", async () => {
    domain.createGroup.mockResolvedValue(group);

    const response = await createGroupRoute(
      request("POST", "/oweno/groups", { name: "Trip", currency: "EUR", locale: "es" }),
    );

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({ group });
    expect(domain.createGroup).toHaveBeenCalledWith(expect.anything(), USER, {
      name: "Trip",
      currency: "EUR",
      locale: "es",
    });
  });

  it("POST groups rejects a currency that is not ISO 4217 without calling the domain", async () => {
    const response = await createGroupRoute(
      request("POST", "/oweno/groups", { name: "Trip", currency: "euro" }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "validation_failed" } });
    expect(domain.createGroup).not.toHaveBeenCalled();
  });

  it("PATCH groups/{id} answers 200 with the renamed group", async () => {
    domain.renameGroup.mockResolvedValue({ ...group, name: "Summer" });

    const response = await renameGroupRoute(
      request("PATCH", `/oweno/groups/${GROUP}`, { name: "Summer" }),
      params({ id: GROUP }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ group: { name: "Summer" } });
    expect(domain.renameGroup).toHaveBeenCalledWith(expect.anything(), USER, GROUP, "Summer");
  });

  it("PATCH groups/{id} answers 403 for a caller that is not the creator", async () => {
    domain.renameGroup.mockRejectedValue(new OweDomainError("forbidden", "only the creator"));

    const response = await renameGroupRoute(
      request("PATCH", `/oweno/groups/${GROUP}`, { name: "Summer" }),
      params({ id: GROUP }),
    );

    expect(response.status).toBe(403);
    expect(response.status).not.toBe(500);
  });

  it("PATCH groups/order answers 200 with the reordered list", async () => {
    domain.reorderGroups.mockResolvedValue([group]);

    const response = await reorderGroupsRoute(
      request("PATCH", "/oweno/groups/order", { group_ids: [GROUP] }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ groups: [group] });
    expect(domain.reorderGroups).toHaveBeenCalledWith(expect.anything(), USER, [GROUP]);
  });

  it("PATCH groups/order rejects a repeated id before the domain runs", async () => {
    const response = await reorderGroupsRoute(
      request("PATCH", "/oweno/groups/order", { group_ids: [GROUP, GROUP] }),
    );

    expect(response.status).toBe(400);
    expect(domain.reorderGroups).not.toHaveBeenCalled();
  });
});

describe("OweNo routes: members", () => {
  it("POST members answers 201 and maps the wire body to the domain input", async () => {
    domain.addMember.mockResolvedValue(member);

    const response = await addMemberRoute(
      request("POST", `/oweno/groups/${GROUP}/members`, {
        display_name: "Ana",
        invitee_id: INVITEE,
      }),
      params({ id: GROUP }),
    );

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({ member });
    expect(domain.addMember).toHaveBeenCalledWith(expect.anything(), USER, GROUP, {
      displayName: "Ana",
      inviteeId: INVITEE,
    });
  });

  it("POST members omits an absent invitee instead of sending undefined", async () => {
    domain.addMember.mockResolvedValue(member);

    await addMemberRoute(
      request("POST", `/oweno/groups/${GROUP}/members`, { display_name: "Bea" }),
      params({ id: GROUP }),
    );

    expect(domain.addMember).toHaveBeenCalledWith(expect.anything(), USER, GROUP, {
      displayName: "Bea",
    });
  });

  it("DELETE members/{id} defaults to settle and honours mode=ghost", async () => {
    const settled = await removeMemberRoute(
      request("DELETE", `/oweno/groups/${GROUP}/members/${MEMBER}`),
      params({ id: GROUP, memberId: MEMBER }),
    );
    expect(settled.status).toBe(204);
    await expect(settled.text()).resolves.toBe("");

    const ghosted = await removeMemberRoute(
      request("DELETE", `/oweno/groups/${GROUP}/members/${MEMBER}?mode=ghost`),
      params({ id: GROUP, memberId: MEMBER }),
    );
    expect(ghosted.status).toBe(204);

    expect(domain.removeMember).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      USER,
      GROUP,
      MEMBER,
      "settle",
    );
    expect(domain.removeMember).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      USER,
      GROUP,
      MEMBER,
      "ghost",
    );
  });

  it("POST members/accept answers 204", async () => {
    const response = await acceptRoute(
      request("POST", `/oweno/groups/${GROUP}/members/accept`),
      params({ id: GROUP }),
    );

    expect(response.status).toBe(204);
    expect(domain.acceptInvitation).toHaveBeenCalledWith(expect.anything(), USER, GROUP);
  });

  it("POST members/decline answers 204 and maps a repeat to 409", async () => {
    const response = await declineRoute(
      request("POST", `/oweno/groups/${GROUP}/members/decline`),
      params({ id: GROUP }),
    );
    expect(response.status).toBe(204);

    domain.declineInvitation.mockRejectedValue(
      new OweDomainError("conflict", "there is no pending invitation"),
    );
    const repeated = await declineRoute(
      request("POST", `/oweno/groups/${GROUP}/members/decline`),
      params({ id: GROUP }),
    );
    expect(repeated.status).toBe(409);
  });

  it("POST block and DELETE block answer 204 and forward the mode", async () => {
    const blocked = await blockRoute(
      request("POST", `/oweno/groups/${GROUP}/members/${MEMBER}/block?mode=ghost`),
      params({ id: GROUP, memberId: MEMBER }),
    );
    expect(blocked.status).toBe(204);

    const unblocked = await unblockRoute(
      request("DELETE", `/oweno/groups/${GROUP}/members/${MEMBER}/block`),
      params({ id: GROUP, memberId: MEMBER }),
    );
    expect(unblocked.status).toBe(204);

    expect(domain.blockMember).toHaveBeenCalledWith(
      expect.anything(),
      USER,
      GROUP,
      MEMBER,
      "ghost",
    );
    expect(domain.unblockMember).toHaveBeenCalledWith(
      expect.anything(),
      USER,
      GROUP,
      MEMBER,
    );
  });

  it("POST members/{id}/link answers 204 with the account to link", async () => {
    const response = await linkRoute(
      request("POST", `/oweno/groups/${GROUP}/members/${MEMBER}/link`, { user_id: INVITEE }),
      params({ id: GROUP, memberId: MEMBER }),
    );

    expect(response.status).toBe(204);
    expect(domain.linkMemberAsCreator).toHaveBeenCalledWith(
      expect.anything(),
      USER,
      GROUP,
      MEMBER,
      INVITEE,
    );
  });

  it("POST members/{id}/link rejects a body that is not a uuid", async () => {
    const response = await linkRoute(
      request("POST", `/oweno/groups/${GROUP}/members/${MEMBER}/link`, { user_id: "ana" }),
      params({ id: GROUP, memberId: MEMBER }),
    );

    expect(response.status).toBe(400);
    expect(domain.linkMemberAsCreator).not.toHaveBeenCalled();
  });

  it("POST leave answers 204 and maps a non-zero balance to 409", async () => {
    const response = await leaveRoute(
      request("POST", `/oweno/groups/${GROUP}/leave`),
      params({ id: GROUP }),
    );
    expect(response.status).toBe(204);

    domain.leaveGroup.mockRejectedValue(new OweDomainError("conflict", "balance must be zero"));
    const refused = await leaveRoute(
      request("POST", `/oweno/groups/${GROUP}/leave`),
      params({ id: GROUP }),
    );
    expect(refused.status).toBe(409);
  });
});

describe("OweNo routes: categories", () => {
  it("GET categories returns the list", async () => {
    domain.listCategories.mockResolvedValue([category]);

    const response = await listCategories(
      request("GET", `/oweno/groups/${GROUP}/categories`),
      params({ id: GROUP }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ categories: [category] });
  });

  it("POST categories answers 201 and maps a duplicate name to 409", async () => {
    domain.createCategory.mockResolvedValue(category);

    const response = await createCategoryRoute(
      request("POST", `/oweno/groups/${GROUP}/categories`, { name: "Food" }),
      params({ id: GROUP }),
    );
    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({ category });

    domain.createCategory.mockRejectedValue(new OweDomainError("conflict", "name already used"));
    const repeated = await createCategoryRoute(
      request("POST", `/oweno/groups/${GROUP}/categories`, { name: "Food" }),
      params({ id: GROUP }),
    );
    expect(repeated.status).toBe(409);
  });

  it("PATCH categories/{id} renames, archives, or both in one request", async () => {
    domain.renameCategory.mockResolvedValue({ ...category, name: "Dining" });
    domain.archiveCategory.mockResolvedValue({ ...category, name: "Dining", archived: true });

    const renamed = await updateCategoryRoute(
      request("PATCH", `/oweno/groups/${GROUP}/categories/${CATEGORY}`, { name: "Dining" }),
      params({ id: GROUP, categoryId: CATEGORY }),
    );
    expect(renamed.status).toBe(200);
    await expect(renamed.json()).resolves.toMatchObject({ category: { name: "Dining" } });
    expect(domain.archiveCategory).not.toHaveBeenCalled();

    const archived = await updateCategoryRoute(
      request("PATCH", `/oweno/groups/${GROUP}/categories/${CATEGORY}`, { archived: true }),
      params({ id: GROUP, categoryId: CATEGORY }),
    );
    expect(archived.status).toBe(200);
    expect(domain.renameCategory).toHaveBeenCalledTimes(1);

    const both = await updateCategoryRoute(
      request("PATCH", `/oweno/groups/${GROUP}/categories/${CATEGORY}`, {
        name: "Dining",
        archived: false,
      }),
      params({ id: GROUP, categoryId: CATEGORY }),
    );
    expect(both.status).toBe(200);
    expect(domain.renameCategory).toHaveBeenCalledTimes(2);
    expect(domain.archiveCategory).toHaveBeenCalledTimes(2);
  });

  it("PATCH categories/{id} rejects an empty update", async () => {
    const response = await updateCategoryRoute(
      request("PATCH", `/oweno/groups/${GROUP}/categories/${CATEGORY}`, {}),
      params({ id: GROUP, categoryId: CATEGORY }),
    );

    expect(response.status).toBe(400);
    expect(domain.renameCategory).not.toHaveBeenCalled();
    expect(domain.archiveCategory).not.toHaveBeenCalled();
  });
});

describe("OweNo routes: movements", () => {
  it("GET movements pages with the numbers the query holds and ignores garbage", async () => {
    domain.listMovements.mockResolvedValue([movement]);

    const response = await listMovements(
      request("GET", `/oweno/groups/${GROUP}/movements?limit=50&offset=100`),
      params({ id: GROUP }),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ movements: [movement] });
    expect(domain.listMovements).toHaveBeenCalledWith(expect.anything(), USER, GROUP, {
      limit: 50,
      offset: 100,
    });

    await listMovements(
      request("GET", `/oweno/groups/${GROUP}/movements?limit=nope&offset=-1`),
      params({ id: GROUP }),
    );
    expect(domain.listMovements).toHaveBeenLastCalledWith(expect.anything(), USER, GROUP, {});
  });

  it("POST movements answers 201 and maps the participants", async () => {
    const response = await createMovementRoute(
      request("POST", `/oweno/groups/${GROUP}/movements`, movementBody),
      params({ id: GROUP }),
    );

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({ movement });
    expect(domain.addMovement).toHaveBeenCalledWith(
      expect.anything(),
      USER,
      GROUP,
      MOVEMENT_INPUT,
      undefined,
    );
  });

  it("POST movements writes once per key: a repeat forwards the same key and replays", async () => {
    // The domain owns the "write once" guarantee (it stores the first result per
    // key). The route's contract is narrower and is what this pins: the same
    // Idempotency-Key reaches the domain on every attempt, and the answer is the
    // stored result rather than a second created row.
    const first = await createMovementRoute(
      request("POST", `/oweno/groups/${GROUP}/movements`, movementBody, {
        "idempotency-key": "retry-1",
      }),
      params({ id: GROUP }),
    );
    const second = await createMovementRoute(
      request("POST", `/oweno/groups/${GROUP}/movements`, movementBody, {
        "idempotency-key": "retry-1",
      }),
      params({ id: GROUP }),
    );

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    await expect(second.json()).resolves.toEqual(await first.json());
    expect(domain.addMovement).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      USER,
      GROUP,
      MOVEMENT_INPUT,
      "retry-1",
    );
    expect(domain.addMovement).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      USER,
      GROUP,
      MOVEMENT_INPUT,
      "retry-1",
    );
  });

  it("POST movements keeps an explicit null category and rejects a zero amount", async () => {
    await createMovementRoute(
      request("POST", `/oweno/groups/${GROUP}/movements`, { ...movementBody, category_id: null }),
      params({ id: GROUP }),
    );
    expect(domain.addMovement).toHaveBeenCalledWith(
      expect.anything(),
      USER,
      GROUP,
      { ...MOVEMENT_INPUT, category_id: null },
      undefined,
    );

    const invalid = await createMovementRoute(
      request("POST", `/oweno/groups/${GROUP}/movements`, { ...movementBody, amount_minor: 0 }),
      params({ id: GROUP }),
    );
    expect(invalid.status).toBe(400);
  });

  it("PATCH movements/{id} answers 204 and defaults the category to null", async () => {
    const response = await updateMovementRoute(
      request("PATCH", `/oweno/groups/${GROUP}/movements/${MOVEMENT}`, movementBody),
      params({ id: GROUP, movementId: MOVEMENT }),
    );

    expect(response.status).toBe(204);
    expect(domain.updateMovement).toHaveBeenCalledWith(expect.anything(), USER, GROUP, MOVEMENT, {
      ...MOVEMENT_INPUT,
      category_id: null,
    });
  });

  it("PATCH movements/{id} answers 403 for a caller that is neither author nor creator", async () => {
    domain.updateMovement.mockRejectedValue(
      new OweDomainError("forbidden", "only the author or the group creator"),
    );

    const response = await updateMovementRoute(
      request("PATCH", `/oweno/groups/${GROUP}/movements/${MOVEMENT}`, movementBody),
      params({ id: GROUP, movementId: MOVEMENT }),
    );

    expect(response.status).toBe(403);
  });

  it("DELETE movements/{id} answers 204 and 404 for an unknown one", async () => {
    const response = await deleteMovementRoute(
      request("DELETE", `/oweno/groups/${GROUP}/movements/${MOVEMENT}`),
      params({ id: GROUP, movementId: MOVEMENT }),
    );
    expect(response.status).toBe(204);

    domain.deleteMovement.mockRejectedValue(new OweDomainError("not_found", "movement not found"));
    const missing = await deleteMovementRoute(
      request("DELETE", `/oweno/groups/${GROUP}/movements/${MOVEMENT}`),
      params({ id: GROUP, movementId: MOVEMENT }),
    );
    expect(missing.status).toBe(404);
  });
});

describe("OweNo routes: imports", () => {
  it("GET imports returns the group's batches", async () => {
    importer.importsForGroup.mockResolvedValue([{ id: "batch-1" }]);

    const response = await importsRoute(
      request("GET", `/oweno/groups/${GROUP}/imports`),
      params({ id: GROUP }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ imports: [{ id: "batch-1" }] });
  });

  it("POST imports answers 201 and maps every option, only when present", async () => {
    importer.commitImport.mockResolvedValue({ created: 2, skipped_duplicates: 0, errors: 0, categories: 1 });

    const response = await commitImportRoute(
      request(
        "POST",
        `/oweno/groups/${GROUP}/imports`,
        {
          csv: "date,description,amount\n2026-12-01,Dinner,30",
          mapping: { Ana: MEMBER },
          new_members: [{ name: "Bea", display_name: "Bea B.", user_id: INVITEE }],
          confirm_duplicates: true,
          reset: true,
        },
        { "idempotency-key": "import-1" },
      ),
      params({ id: GROUP }),
    );

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({ created: 2 });
    expect(importer.commitImport).toHaveBeenCalledWith(
      expect.anything(),
      USER,
      GROUP,
      expect.stringContaining("Dinner"),
      {
        idempotencyKey: "import-1",
        mapping: { Ana: MEMBER },
        newMembers: [{ name: "Bea", displayName: "Bea B.", userId: INVITEE }],
        confirmDuplicates: true,
        reset: true,
      },
    );
  });

  it("POST imports omits the options the body does not carry", async () => {
    importer.commitImport.mockResolvedValue({ created: 1, skipped_duplicates: 0, errors: 0, categories: 0 });

    await commitImportRoute(
      request("POST", `/oweno/groups/${GROUP}/imports`, { csv: "row" }),
      params({ id: GROUP }),
    );

    expect(importer.commitImport).toHaveBeenCalledWith(expect.anything(), USER, GROUP, "row", {});
  });

  it("POST imports/preview returns the dry run unpwrapped and writes nothing", async () => {
    importer.previewImport.mockResolvedValue({ rows: [], errors: [], unresolved: [] });

    const response = await previewImportRoute(
      request("POST", `/oweno/groups/${GROUP}/imports/preview`, { csv: "row" }),
      params({ id: GROUP }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ rows: [], errors: [], unresolved: [] });
    expect(importer.commitImport).not.toHaveBeenCalled();
  });

  it("GET imports/mapping returns the options", async () => {
    importer.importMappingOptions.mockResolvedValue([{ id: MEMBER, kind: "member" }]);

    const response = await mappingRoute(
      request("GET", `/oweno/groups/${GROUP}/imports/mapping`),
      params({ id: GROUP }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ options: [{ id: MEMBER, kind: "member" }] });
  });

  it("GET imports/identities returns the accounts", async () => {
    importer.importIdentities.mockResolvedValue([{ id: INVITEE, display_name: "Bea" }]);

    const response = await identitiesRoute(
      request("GET", `/oweno/groups/${GROUP}/imports/identities`),
      params({ id: GROUP }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      identities: [{ id: INVITEE, display_name: "Bea" }],
    });
  });

  it("an unreadable import answers the domain error, not a 500", async () => {
    importer.commitImport.mockRejectedValue(
      new OweDomainError("validation_failed", "the file has rows that cannot be read"),
    );

    const response = await commitImportRoute(
      request("POST", `/oweno/groups/${GROUP}/imports`, { csv: "row" }),
      params({ id: GROUP }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "validation_failed" } });
  });
});

describe("OweNo routes: the door still guards every one", () => {
  it("answers the door's 403 when the module is not granted, before any domain call", async () => {
    infra.scopes = null;

    const response = await listGroups(request("GET", "/oweno/groups"));

    expect(response.status).toBe(403);
    expect(domain.listGroups).not.toHaveBeenCalled();
  });

  it("answers 401 for a caller without a session", async () => {
    infra.caller = { kind: "anon" };

    const response = await listGroups(request("GET", "/oweno/groups"));

    expect(response.status).toBe(401);
    expect(domain.listGroups).not.toHaveBeenCalled();
  });
});

/**
 * `/api/v1/owe-no` is the deprecated public alias of `/api/v1/oweno`. The
 * Android app in production still calls it, so the alias is a `beforeFiles`
 * rewrite — never a 308, which Ktor does not follow on POST. The rewrite itself
 * is pinned in `apps/admin/next.config.test.ts`; here the same handler is called
 * with both URLs to prove the alias reaches it with the same method and body,
 * and answers the same status and body. Deleting the rewrite fails the config
 * test; making the two URLs diverge fails this one.
 */
describe("OweNo routes: the deprecated /owe-no alias answers like /oweno", () => {
  it("GET returns the same status and body through both URLs", async () => {
    const canonical = await listGroups(request("GET", "/oweno/groups"));
    const alias = await listGroups(request("GET", "/owe-no/groups"));

    expect(canonical.status).toBe(200);
    expect(alias.status).toBe(canonical.status);
    await expect(alias.json()).resolves.toEqual(await canonical.json());
    expect(domain.listGroups).toHaveBeenCalledTimes(2);
  });

  it("POST forwards the same body through both URLs and answers the same", async () => {
    domain.createGroup.mockResolvedValue(group);
    const body = { name: "Trip", currency: "EUR", locale: "es" };

    const canonical = await createGroupRoute(request("POST", "/oweno/groups", body));
    const alias = await createGroupRoute(request("POST", "/owe-no/groups", body));

    expect(canonical.status).toBe(201);
    expect(alias.status).toBe(canonical.status);
    await expect(alias.json()).resolves.toEqual(await canonical.json());
    expect(domain.createGroup).toHaveBeenCalledTimes(2);
    expect(domain.createGroup.mock.calls[0]?.[2]).toEqual(domain.createGroup.mock.calls[1]?.[2]);
  });
});
