import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { computePoolBalance } from "./balances";
import type { LedgerEntry, Pool, PoolConfig } from "./types";

/**
 * The tracker's balance is defined twice: in TypeScript (balances.ts) and in the database (finance_pool_balance(),
 * which checks and quarter closes store). This runs the real finance migrations in an embedded Postgres, loads one
 * ledger containing every kind of entry, and demands both give the same number at several dates. If someone changes
 * one definition and not the other, this fails.
 */
const MIGRATIONS = [
  "20260729000006_audit_log.sql",
  "20261203000001_finance.sql",
  "20261203000002_finance_stage2.sql",
  "20261204000001_finance_stage3_4.sql",
  "20261204000002_finance_history_flag.sql",
  "20261204000003_finance_venmo_projects_counts.sql",
  "20261204000004_finance_integrity.sql",
];

// Just enough of Supabase for the finance migrations to load.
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

const MEMBER = "22222222-2222-2222-2222-222222222222";

// A small deterministic generator, so a failure reproduces.
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUBS);
  for (const f of MIGRATIONS) await db.exec(readFileSync(join(process.cwd(), "supabase/migrations", f), "utf8"));
  await db.exec(`insert into profiles values ('${MEMBER}', 'Priya')`);
  await db.exec(`insert into finance_pools (pool, opening_balance, counts_from) values ('official', 500.25, '2026-09-01')`);
  // Raw fixture rows: switch off the app-level guards (a payback here has no allocation rows).
  await db.exec("alter table finance_entries disable trigger user");
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("finance_pool_balance matches computePoolBalance", () => {
  it("agrees on a ledger with every kind of entry, at every date", async () => {
    const rand = rng(42);
    const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
    const day = () => `2026-${String(9 + Math.floor(rand() * 4)).padStart(2, "0")}-${String(1 + Math.floor(rand() * 28)).padStart(2, "0")}`;
    const pools: (Pool | null)[] = ["unofficial", "official", null];

    for (let i = 0; i < 300; i++) {
      const kind = pick(["income", "expense", "expense-fronted", "payback", "transfer"]);
      const amount = (1 + Math.floor(rand() * 20000)) / 100;
      const voided = rand() < 0.15 ? "now()" : "null";
      const history = rand() < 0.1;
      const date = history ? "2026-08-15" : day();
      let type = kind;
      let pool: Pool | null = pick(pools);
      let toPool: Pool | null = null;
      let fronted: string | null = null;
      if (kind === "expense-fronted") {
        type = "expense";
        pool = null;
        fronted = MEMBER;
      } else if (kind === "transfer") {
        pool = pick(["unofficial", "official"] as Pool[]);
        toPool = pool === "unofficial" ? "official" : "unofficial";
      }
      await db.query(
        `insert into finance_entries (date, type, pool, to_pool, amount, fronted_by, description, voided_at, is_history)
         values ($1, $2::finance_entry_type, $3::finance_pool, $4::finance_pool, $5, $6, 'x', ${voided}, $7)`,
        [date, type, pool, toPool, amount, fronted, history],
      );
    }

    const rows = (
      await db.query<LedgerEntry & { amount: string }>(
        `select id, date::text as date, type, pool, to_pool, amount::float8 as amount, fronted_by, voided_at::text as voided_at, is_history
         from finance_entries`,
      )
    ).rows;
    const entries = rows as unknown as LedgerEntry[];
    const configs = (await db.query<PoolConfig & { opening_balance: string }>("select pool, opening_balance::float8 as opening_balance, counts_from::text as counts_from from finance_pools")).rows as unknown as PoolConfig[];
    expect(configs).toHaveLength(2);

    let compared = 0;
    for (const config of configs) {
      for (const asOf of [undefined, "2026-09-30", "2026-10-15", "2026-11-30", "2026-12-31"]) {
        const sql = (await db.query<{ b: string }>("select finance_pool_balance($1::finance_pool, $2::date)::text as b", [config.pool, asOf ?? null])).rows[0].b;
        const ts = computePoolBalance(config.pool, config, entries, asOf) / 100;
        expect(Number(sql), `${config.pool} as of ${asOf ?? "now"}`).toBeCloseTo(ts, 2);
        compared++;
      }
    }
    expect(compared).toBe(10);
  }, 60_000);

  it("returns null for a pool that was never set up", async () => {
    await db.exec("delete from finance_pools where pool = 'official'");
    const r = await db.query<{ b: string | null }>("select finance_pool_balance('official')::text as b");
    expect(r.rows[0].b).toBeNull();
  });
});
