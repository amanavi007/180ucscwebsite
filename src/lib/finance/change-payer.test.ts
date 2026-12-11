import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/** Runs the real finance migrations in an embedded Postgres and checks the "change who paid" rules, triggers included. */
const MIGRATIONS = [
  "20260729000006_audit_log.sql",
  "20261203000001_finance.sql",
  "20261203000002_finance_stage2.sql",
  "20261204000001_finance_stage3_4.sql",
  "20261204000002_finance_history_flag.sql",
  "20261204000003_finance_venmo_projects_counts.sql",
  "20261204000004_finance_integrity.sql",
  "20261210000001_finance_change_payer.sql",
];

const STUBS = `
  create role authenticated;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
  create schema storage;
  create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects(bucket_id text);
  create table public.profiles(id uuid primary key, name text);
  create table public.quarters(id uuid primary key default gen_random_uuid(), name text unique, start_date date, end_date date, is_active boolean default false);
  create function public.is_exec() returns boolean language sql as $$ select true $$;
`;

const NISHI = "22222222-2222-2222-2222-222222222222";
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUBS);
  for (const f of MIGRATIONS) await db.exec(readFileSync(join(process.cwd(), "supabase/migrations", f), "utf8"));
  await db.exec(`insert into profiles values ('${NISHI}', 'Nishi')`);
}, 60_000);

afterAll(async () => {
  await db?.close();
});

async function expense(pool: string | null, fronted: string | null, date = "2026-11-24"): Promise<string> {
  const r = await db.query<{ id: string }>(
    `insert into finance_entries (date, type, pool, amount, fronted_by, description)
     values ($1, 'expense', $2::finance_pool, 85.57, $3, 'Big Cupid Posters') returning id`,
    [date, pool, fronted],
  );
  return r.rows[0].id;
}
const row = async (id: string) => (await db.query<{ pool: string | null; fronted_by: string | null }>("select pool, fronted_by from finance_entries where id = $1", [id])).rows[0];
const update = (id: string, changes: object) => db.query("select finance_update_entry($1, $2::jsonb, 'test')", [id, JSON.stringify(changes)]);

describe("finance_update_entry: who paid", () => {
  it("turns a club-paid expense into one a member fronted, and records it", async () => {
    const id = await expense("unofficial", null);
    await update(id, { fronted_by: NISHI });
    expect(await row(id)).toEqual({ pool: null, fronted_by: NISHI });
    const audit = await db.query<{ changes: Record<string, { from: string | null; to: string | null }> }>("select changes from audit_log where entity_id = $1", [id]);
    expect(audit.rows[0].changes.fronted_by).toEqual({ from: null, to: NISHI });
  });

  it("can go back to club-paid, which needs a pool", async () => {
    const id = await expense(null, NISHI);
    await expect(update(id, { fronted_by: null })).rejects.toThrow(/which pool/i);
    await update(id, { fronted_by: null, pool: "official" });
    expect(await row(id)).toEqual({ pool: "official", fronted_by: null });
  });

  it("refuses once a payback settles the expense", async () => {
    const id = await expense(null, NISHI);
    await db.query("alter table finance_entries disable trigger user");
    const pb = await db.query<{ id: string }>(
      `insert into finance_entries (date, type, pool, amount, counterparty_member_id, description) values ('2026-12-01', 'payback', 'unofficial', 85.57, $1, 'pb') returning id`,
      [NISHI],
    );
    await db.query("insert into finance_payback_allocations (payback_id, expense_id, amount) values ($1, $2, 85.57)", [pb.rows[0].id, id]);
    await db.query("alter table finance_entries enable trigger user");
    await expect(update(id, { fronted_by: null, pool: "unofficial" })).rejects.toThrow(/already been paid back/i);
  });

  it("only works on expenses", async () => {
    const r = await db.query<{ id: string }>(`insert into finance_entries (date, type, pool, amount, description) values ('2026-11-24', 'income', 'unofficial', 10, 'x') returning id`);
    await expect(update(r.rows[0].id, { fronted_by: NISHI })).rejects.toThrow(/only an expense/i);
  });

  it("is blocked inside a closed quarter", async () => {
    const id = await expense("unofficial", null, "2026-10-14");
    const q = await db.query<{ id: string }>(`insert into quarters (name, start_date, end_date) values ('Fall 2026', '2026-09-01', '2026-12-15') returning id`);
    await db.query(`insert into finance_quarter_closes (quarter_id, note, snapshot) values ($1, 'x', '{}'::jsonb)`, [q.rows[0].id]);
    await expect(update(id, { fronted_by: NISHI })).rejects.toThrow(/is closed/i);
  });

  it("still refuses a direct change of payer outside the function", async () => {
    const id = await expense("unofficial", null, "2027-02-01");
    await expect(db.query("update finance_entries set fronted_by = $1, pool = null where id = $2", [NISHI, id])).rejects.toThrow(/can't be changed/i);
  });
});
