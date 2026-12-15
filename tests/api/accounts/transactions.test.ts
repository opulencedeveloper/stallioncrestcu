import { beforeEach, describe, expect, it } from "vitest";
import { GET as listAccounts } from "@/app/api/v1/accounts/route";
import { GET as listTransactions } from "@/app/api/v1/accounts/[id]/transactions/route";
import { GET as exportCsv } from "@/app/api/v1/accounts/[id]/transactions/export/route";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import type { IAccountDto } from "@/lib/server/account/interface";
import config from "@/lib/server/config";
import type { ITransactionDto, ITransactionPageDto } from "@/lib/server/transaction/interface";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { parseCsv } from "../../support/csv";
import { call, CookieJar, makeRequest } from "../../support/http";
import { transfer } from "../../support/ledger";
import { createPastMember, type PastTransfer } from "../../support/history";
import { signInWith } from "../../support/security";

const PASSWORD = "correct horse battery staple";
// 60 rows over three months, in and out, with awkward text among them.
const AWKWARD = ["=1+1", "+1 (555) 0100", "-5 off", "@SUM(A1:A9)", "Café, “naïve”", 'say "hi"', "100% (a.b*c) [x] \\ ^$|?", "two  spaces"];
const TRANSFERS: PastTransfer[] = Array.from({ length: 60 }, (_, i) => ({
  date: `2026-0${3 + Math.floor(i / 20)}-${String(1 + (i % 20)).padStart(2, "0")}`,
  amountCents: 100 + i * 37,
  memo: AWKWARD[i] ?? (i % 3 ? `Groceries ${i}` : `Rent ${i}`),
  toChecking: i % 4 === 0,
}));
let jar: CookieJar;
let id: string;
let ids: { checking: string; savings: string };

beforeEach(async () => {
  const past = await createPastMember({ firstName: "Harper", lastName: "Sample", email: "harper@example.com", password: PASSWORD, openedOn: "2026-02-15", transfers: TRANSFERS });
  ids = { checking: past.checking.id, savings: past.savings.id };
  jar = new CookieJar();
  await signInWith("harper@example.com", PASSWORD, jar);
  id = ((await call(listAccounts, "/api/v1/accounts", { jar })).body.data as { accounts: IAccountDto[] }).accounts[0].id;
});

const page = async (query: Record<string, string | number> = {}) => {
  const params = new URLSearchParams(Object.entries(query).map(([key, value]) => [key, String(value)]));
  const { status, body } = await call(listTransactions, `/api/v1/accounts/x/transactions?${params}`, { jar, params: { id } });
  return { status, description: body.description, ...(body.data as ITransactionPageDto) };
};
async function all(query: Record<string, string | number> = {}) {
  const rows: ITransactionDto[] = [];
  let cursor: number | null = null;
  do {
    const next: ITransactionPageDto = await page({ ...query, ...(cursor && { cursor }) });
    rows.push(...next.transactions);
    cursor = next.nextCursor;
  } while (cursor);
  return rows;
}
const download = async (query = "") => {
  const res = await exportCsv(makeRequest(`/api/v1/accounts/x/transactions/export${query}`, { jar }), { params: Promise.resolve({ id }) } as never);
  return { res, bytes: Buffer.from(await res.arrayBuffer()) };
};

describe("history (ACC-005)", () => {
  it("newest first, every row once, each with its stored running balance", async () => {
    const first = await page();
    expect(first.transactions).toHaveLength(25);
    expect(first).toMatchObject({ matchCount: 61, types: ["internal_transfer", "opening_deposit"] });
    const rows = await all();
    expect(rows).toHaveLength(61);
    expect(new Set(rows.map((row) => row.reference)).size).toBe(61);
    expect(rows.at(-1)).toMatchObject({ type: "opening_deposit", memo: "Opening deposit", balanceAfterCents: 500000 });
    const oldestFirst = [...rows].reverse();
    let balance = 0;
    for (const row of oldestFirst) {
      balance += row.direction === "credit" ? row.amountCents : -row.amountCents;
      expect(row.balanceAfterCents).toBe(balance);
    }
    expect(oldestFirst.slice(1).map((row) => row.memo)).toEqual(TRANSFERS.map((t) => t.memo));
  });

  it("a row that arrives while paging is neither skipped nor makes another repeat", async () => {
    const before = await all({ limit: 10 });
    const rows: ITransactionDto[] = [];
    let cursor: number | null = null;
    do {
      const next: ITransactionPageDto = await page({ limit: 10, ...(cursor && { cursor }) });
      rows.push(...next.transactions);
      cursor = next.nextCursor;
      await transfer(ids.checking, ids.savings, 1);
    } while (cursor);
    expect(rows).toEqual(before);
  });

  it("filters, alone and together, keep the stored running balance", async () => {
    const rows = await all();
    const cases: [Record<string, string | number>, (row: ITransactionDto) => boolean][] = [
      [{ search: "groceries" }, (r) => /groceries/i.test(r.memo)],
      [{ search: rows[7].reference.toLowerCase() }, (r) => r.reference === rows[7].reference],
      [{ type: "opening_deposit" }, (r) => r.type === "opening_deposit"],
      [{ direction: "credit" }, (r) => r.direction === "credit"],
      [{ direction: "debit" }, (r) => r.direction === "debit"],
      [{ from: "2026-04-05", to: "2026-04-10" }, (r) => r.effectiveDate >= "2026-04-05" && r.effectiveDate <= "2026-04-10"],
      [{ from: "2026-05-20" }, (r) => r.effectiveDate >= "2026-05-20"],
      [{ to: "2026-02-15" }, (r) => r.effectiveDate <= "2026-02-15"],
      [{ minCents: 1000, maxCents: 1500 }, (r) => r.amountCents >= 1000 && r.amountCents <= 1500],
      [{ minCents: 0 }, () => true],
      [{ maxCents: 100 }, (r) => r.amountCents <= 100],
      [{ search: "rent", direction: "credit" }, (r) => /rent/i.test(r.memo) && r.direction === "credit"],
      [{ type: "internal_transfer", from: "2026-04-01", minCents: 900 }, (r) => r.type === "internal_transfer" && r.effectiveDate >= "2026-04-01" && r.amountCents >= 900],
      [{ search: "nothing like this" }, () => false],
    ];
    for (const [query, keep] of cases) {
      const expected = rows.filter(keep);
      expect(await all(query), JSON.stringify(query)).toEqual(expected);
      expect((await page(query)).matchCount, JSON.stringify(query)).toBe(expected.length);
      const { bytes } = await download(`?${new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]))}`);
      expect(bytes.toString("utf8").trim().split("\r\n").length - 1, JSON.stringify(query)).toBe(expected.length);
    }
  });

  it("search text is plain text, whatever it contains", async () => {
    for (const memo of AWKWARD) expect((await all({ search: memo })).map((row) => row.memo), memo).toEqual([memo]);
    for (const search of [".*", "^R", "(a+)+$", "[a-z]", "\\d"]) expect((await all({ search })).length, search).toBe(0);
  });

  it.each([
    ["type", "gift"], ["direction", "sideways"], ["from", "2026-02-30"], ["from", "04/05/2026"], ["to", ""], ["minCents", "-1"], ["minCents", "1.5"],
    ["maxCents", "lots"], ["maxCents", "9007199254740993"], ["cursor", "0"], ["cursor", "abc"], ["limit", "51"], ["limit", "0"], ["search", ""], ["search", "x".repeat(101)], ["sort", "amount"],
  ])("400 for %s=%s", async (key, value) => {
    expect((await page({ [key]: value })).status).toBe(400);
  });

  it("400 for ranges that are the wrong way round", async () => {
    expect(await page({ from: "2026-04-02", to: "2026-04-01" })).toMatchObject({ status: 400, description: "The first date must be on or before the last one" });
    expect(await page({ minCents: 5, maxCents: 4 })).toMatchObject({ status: 400, description: "The lowest amount can't be above the highest one" });
  });
});

describe("CSV export (ACC-007)", () => {
  it("has the rows of the page, as UTF-8 with plain decimals, ISO dates and safe text", async () => {
    const { res, bytes } = await download();
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const [header, ...cells] = parseCsv(text);
    expect(header).toEqual(["Date", "Description", "Type", "Reference", "Credit or debit", "Amount", "Balance"]);
    const decimal = (cents: number) => (cents / 100).toFixed(2);
    expect(cells).toEqual(
      (await all()).map((r) => [
        r.effectiveDate,
        /^[=+\-@\t\r]/.test(r.memo) ? `'${r.memo}` : r.memo,
        r.type === "opening_deposit" ? "Opening deposit" : "Transfer",
        r.reference,
        r.direction === "credit" ? "Credit" : "Debit",
        decimal(r.direction === "credit" ? r.amountCents : -r.amountCents),
        decimal(r.balanceAfterCents),
      ]),
    );
    expect(cells.flat().filter((cell) => /^[=+@\t\r]/.test(cell))).toEqual([]);
    // A full account number; a random reference may hold "SC" and one digit.
    expect(text).not.toMatch(/SC\d{10}/);
  });

  it("is named by the masked number and the dates only", async () => {
    const name = (res: Response) => /filename="([^"]+)"/.exec(res.headers.get("content-disposition")!)![1];
    const today = calendarDate.today();
    expect(name((await download()).res)).toMatch(new RegExp(`^account-xxxx\\d{4}_2026-02-15_to_${today}\\.csv$`));
    expect(name((await download("?from=2026-03-01&to=2026-03-31&search=rent")).res)).toMatch(/^account-xxxx\d{4}_2026-03-01_to_2026-03-31\.csv$/);
  });

  it("above the row limit it says so and sends no rows; at the limit it sends them all", async () => {
    const real = config.transactions.maxExportRows;
    config.transactions.maxExportRows = 60;
    try {
      const { res, bytes } = await download();
      expect(res.status).toBe(422);
      expect(JSON.parse(bytes.toString("utf8"))).toEqual({ message: "error", description: "An export holds up to 60 transactions and this one has more. Choose a shorter date range.", data: null });
      config.transactions.maxExportRows = 61;
      expect((await download()).res.status).toBe(200);
    } finally {
      config.transactions.maxExportRows = real;
    }
  });

  it("leaves an audit record with the row count, and none for a refusal", async () => {
    await download("?direction=credit");
    await download("?direction=sideways");
    const records = await AuditLog.find({ action: AuditAction.TransactionsExported }).lean();
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ actor: { type: "member" }, target: { type: "account" }, details: { rows: 16 } });
  });
});

// An address bar or a plain link, not our own code (fetch metadata).
describe("the CSV address opened as a page", () => {
  const open = async (accountId: string, options: { jar?: CookieJar; query?: string } = {}) => {
    const req = makeRequest(`/api/v1/accounts/${accountId}/transactions/export${options.query ?? ""}`, { jar: options.jar, headers: { "Sec-Fetch-Dest": "document", "Sec-Fetch-Mode": "navigate" } });
    const res = await exportCsv(req, { params: Promise.resolve({ id: accountId }) } as never);
    const to = res.headers.get("location");
    return { status: res.status, to: to && `${new URL(to).pathname}${new URL(to).search}`, origin: to && new URL(to).origin, text: await res.text() };
  };

  it("still downloads for the member", async () => {
    expect((await open(id, { jar })).status).toBe(200);
  });

  it("signed out, or somebody else's: on to the account page, which asks for sign-in or says not found, with the filters kept", async () => {
    expect(await open(id, { query: "?direction=credit" })).toMatchObject({ status: 303, to: `/accounts/${id}?direction=credit`, origin: new URL(config.app.url).origin, text: "" });
    expect(await open("a".repeat(20), { jar })).toMatchObject({ status: 303, to: `/accounts/${"a".repeat(20)}` });
    // Never to another site, whatever the id is.
    expect((await open("../../evil", { jar })).to).toBe("/accounts/..%2F..%2Fevil");
  });

  it("refused for any other reason: the account page says the file could not be made", async () => {
    const real = config.transactions.maxExportRows;
    config.transactions.maxExportRows = 10;
    try {
      expect(await open(id, { jar, query: "?direction=debit" })).toMatchObject({ status: 303, to: `/accounts/${id}?direction=debit&exportFailed=1` });
    } finally {
      config.transactions.maxExportRows = real;
    }
  });
});
