import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATIONS_DIR = join(process.cwd(), "supabase/migrations");

function migrationSql(): string {
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(".sql"))
    .sort();
  expect(files.length).toBeGreaterThan(0);
  return files.map((name) => readFileSync(join(MIGRATIONS_DIR, name), "utf8")).join("\n");
}

const TABLES = [
  "bills",
  "bill_secrets",
  "participants",
  "items",
  "charges",
  "item_claims",
  "covers",
  "bill_events",
  "scan_usage",
];

const DEFINER_FUNCTIONS = [
  "bill_events_immutable",
  "covers_enforce_fr12",
  "broadcast_bill_changed",
  "itemize_sha256",
  "itemize_random_slug",
  "itemize_random_token",
  "itemize_lock_bill",
  "itemize_require_payer",
  "itemize_require_participant",
  "itemize_resolve_actor",
  "itemize_assert_can_act_for",
  "itemize_commit",
  "itemize_insert_items",
  "itemize_insert_charges",
  "itemize_bill_payload",
  "create_bill",
  "get_bill",
  "join_bill",
  "add_participant",
  "remove_participant",
  "edit_items",
  "edit_charges",
  "set_tip",
  "share_bill",
  "claim_item",
  "leave_item",
  "cover_participant",
  "uncover_participant",
  "expand_item",
  "consume_scan_quota",
  "cleanup_scan_usage",
];

describe("M3 SQL migration security invariants", () => {
  const sql = migrationSql();

  it("creates every v1 table", () => {
    for (const table of TABLES) {
      expect(sql).toMatch(new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${table}\\b`));
    }
  });

  it("enables RLS and revokes table grants, with zero policies", () => {
    for (const table of TABLES) {
      expect(sql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY`);
      expect(sql).toMatch(
        new RegExp(
          `REVOKE ALL ON TABLE public\\.${table} FROM PUBLIC, anon, authenticated`,
        ),
      );
    }
    expect(sql).not.toMatch(/CREATE POLICY/i);
  });

  it("makes every SECURITY DEFINER function set search_path empty and revoke PUBLIC, anon, and authenticated execute", () => {
    for (const name of DEFINER_FUNCTIONS) {
      const fn = new RegExp(
        `CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?SECURITY DEFINER[\\s\\S]*?SET search_path = ''`,
      );
      expect(sql, name).toMatch(fn);
      expect(sql).toMatch(
        new RegExp(
          `REVOKE ALL ON FUNCTION public\\.${name}\\([^)]*\\) FROM PUBLIC, anon, authenticated`,
        ),
      );
    }
  });

  it("grants public RPCs to anon and server-only RPCs only to service_role", () => {
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.get_bill(text) TO anon, authenticated");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.join_bill(text, text) TO anon, authenticated");
    expect(sql).toContain(
      "GRANT EXECUTE ON FUNCTION public.create_bill(text, integer, text, integer, integer, integer, jsonb, jsonb) TO service_role",
    );
    expect(sql).toContain(
      "GRANT EXECUTE ON FUNCTION public.consume_scan_quota(text, integer, integer) TO service_role",
    );
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.cleanup_scan_usage() TO service_role");
    expect(sql).not.toMatch(
      /GRANT EXECUTE ON FUNCTION public\.create_bill\([^)]+\) TO anon/,
    );
  });

  it("keeps bill_events append-only with update, delete, and truncate triggers", () => {
    expect(sql).toMatch(/BEFORE UPDATE OR DELETE ON public\.bill_events/);
    expect(sql).toMatch(/BEFORE TRUNCATE ON public\.bill_events/);
    expect(sql).toContain("bill_events is append-only");
  });

  it("never selects token hashes in get_bill or the bill payload", () => {
    const payloadStart = sql.indexOf("CREATE OR REPLACE FUNCTION public.itemize_bill_payload");
    const payloadEnd = sql.indexOf("CREATE OR REPLACE FUNCTION public.create_bill");
    const payload = sql.slice(payloadStart, payloadEnd);
    expect(payload).not.toContain("payer_token_hash");
    expect(payload).not.toContain("participant_token_hash");
    const getBillStart = sql.indexOf("CREATE OR REPLACE FUNCTION public.get_bill");
    const getBillEnd = sql.indexOf("CREATE OR REPLACE FUNCTION public.join_bill");
    const getBill = sql.slice(getBillStart, getBillEnd);
    expect(getBill).not.toContain("payer_token_hash");
    expect(getBill).not.toContain("participant_token_hash");
  });

  it("locks the bill row on mutations and broadcasts only a version ping", () => {
    expect(sql).toContain("FOR UPDATE");
    expect(sql).toContain("realtime.send");
    expect(sql).toContain("'bill:' || NEW.slug");
    expect(sql).toContain("jsonb_build_object('version', NEW.version)");
  });

  it("builds slugs from at least 128 random bits", () => {
    const slugStart = sql.indexOf("CREATE OR REPLACE FUNCTION public.itemize_random_slug");
    const slugEnd = sql.indexOf("CREATE OR REPLACE FUNCTION public.itemize_random_token");
    const slugFn = sql.slice(slugStart, slugEnd);
    expect(slugFn).toMatch(/gen_random_bytes\(\s*16\s*\)/);
    expect(slugFn).not.toContain("gen_random_uuid()");
    expect(sql).toContain("CREATE EXTENSION pgcrypto WITH SCHEMA extensions");
  });

  it("pins parent_item_id and applies_to_item_id to the same bill", () => {
    expect(sql).toContain("CONSTRAINT items_bill_id_id_unique UNIQUE (bill_id, id)");
    expect(sql).toMatch(
      /CONSTRAINT items_parent_same_bill\s+FOREIGN KEY \(bill_id, parent_item_id\)\s+REFERENCES public\.items \(bill_id, id\)/,
    );
    expect(sql).toMatch(
      /CONSTRAINT charges_item_same_bill\s+FOREIGN KEY \(bill_id, applies_to_item_id\)\s+REFERENCES public\.items \(bill_id, id\)/,
    );
    expect(sql).toContain("parent_item_id must belong to the same bill");
    expect(sql).toContain("applies_to_item_id must belong to the same bill");
  });
});
