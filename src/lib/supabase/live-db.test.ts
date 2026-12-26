import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://itemize:itemize@127.0.0.1:5432/itemize_test";

async function canConnect(): Promise<boolean> {
  const client = new pg.Client({ connectionString: DATABASE_URL, connectionTimeoutMillis: 1500 });
  try {
    await client.connect();
    await client.end();
    return true;
  } catch {
    try {
      await client.end();
    } catch {
      // ignore
    }
    return false;
  }
}

const live = await canConnect();

describe.skipIf(!live)("live Postgres M3 RPCs", () => {
  let admin: pg.Client;

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: DATABASE_URL });
    await admin.connect();
    await admin.query("DROP SCHEMA public CASCADE");
    await admin.query("CREATE SCHEMA public");
    await admin.query("GRANT ALL ON SCHEMA public TO CURRENT_USER");
    await admin.query("GRANT USAGE ON SCHEMA public TO PUBLIC");
    const sql = readFileSync(
      join(process.cwd(), "supabase/migrations/20261226000000_m3_v1_schema.sql"),
      "utf8",
    );
    await admin.query(sql);
  });

  afterAll(async () => {
    await admin?.end();
  });

  async function createBill() {
    const result = await admin.query(
      `SELECT public.create_bill($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb) AS result`,
      [
        "Rajat",
        2100,
        "percent",
        0,
        2100,
        0,
        JSON.stringify([
          {
            name: "Beer",
            quantity: 3,
            line_total_cents: 2100,
            kind: "item",
            tax_category: "liquor",
          },
        ]),
        JSON.stringify([]),
      ],
    );
    return result.rows[0].result as {
      slug: string;
      payer_token: string;
      bill_id: string;
      payer_participant_id: string;
    };
  }

  it("denies direct table access to anon and never returns token hashes", async () => {
    const created = await createBill();
    await admin.query("SET ROLE anon");
    await expect(admin.query("SELECT * FROM public.bills")).rejects.toThrow(/permission denied/i);
    await expect(admin.query("SELECT * FROM public.bill_secrets")).rejects.toThrow(
      /permission denied/i,
    );
    const bill = await admin.query(`SELECT public.get_bill($1) AS result`, [created.slug]);
    await admin.query("RESET ROLE");
    const payload = JSON.stringify(bill.rows[0].result);
    expect(payload).not.toContain("payer_token_hash");
    expect(payload).not.toContain("participant_token_hash");
    expect(payload).not.toContain(created.payer_token);
    expect(created.slug.length).toBeGreaterThanOrEqual(22);
  });

  it("stops guests from acting as each other and stops non-payers from editing", async () => {
    const created = await createBill();
    const guestA = (
      await admin.query(`SELECT public.join_bill($1, $2) AS result`, [created.slug, "Alex"])
    ).rows[0].result as { participant_id: string; participant_token: string };
    const guestB = (
      await admin.query(`SELECT public.join_bill($1, $2) AS result`, [created.slug, "Blair"])
    ).rows[0].result as { participant_id: string; participant_token: string };
    const items = (
      await admin.query(`SELECT public.get_bill($1) AS result`, [created.slug])
    ).rows[0].result.items as Array<{ id: string }>;
    const itemId = items[0]!.id;

    await expect(
      admin.query(`SELECT public.claim_item($1, $2, $3, $4, NULL)`, [
        created.slug,
        itemId,
        guestB.participant_id,
        guestA.participant_token,
      ]),
    ).rejects.toThrow(/cannot act as another participant/);

    await expect(
      admin.query(`SELECT public.edit_items($1, $2, $3::jsonb)`, [
        created.slug,
        guestA.participant_token,
        JSON.stringify([]),
      ]),
    ).rejects.toThrow(/invalid payer token/);

    await admin.query(`SELECT public.claim_item($1, $2, $3, $4, NULL)`, [
      created.slug,
      itemId,
      guestA.participant_id,
      guestA.participant_token,
    ]);
  });

  it("lets concurrent claims both land", async () => {
    const created = await createBill();
    const guestA = (
      await admin.query(`SELECT public.join_bill($1, $2) AS result`, [created.slug, "Alex"])
    ).rows[0].result as { participant_id: string; participant_token: string };
    const guestB = (
      await admin.query(`SELECT public.join_bill($1, $2) AS result`, [created.slug, "Blair"])
    ).rows[0].result as { participant_id: string; participant_token: string };
    const items = (
      await admin.query(`SELECT public.get_bill($1) AS result`, [created.slug])
    ).rows[0].result.items as Array<{ id: string }>;
    const itemId = items[0]!.id;

    const clientA = new pg.Client({ connectionString: DATABASE_URL });
    const clientB = new pg.Client({ connectionString: DATABASE_URL });
    await clientA.connect();
    await clientB.connect();
    try {
      await Promise.all([
        clientA.query(`SELECT public.claim_item($1, $2, $3, $4, NULL)`, [
          created.slug,
          itemId,
          guestA.participant_id,
          guestA.participant_token,
        ]),
        clientB.query(`SELECT public.claim_item($1, $2, $3, $4, NULL)`, [
          created.slug,
          itemId,
          guestB.participant_id,
          guestB.participant_token,
        ]),
      ]);
    } finally {
      await clientA.end();
      await clientB.end();
    }

    const bill = (
      await admin.query(`SELECT public.get_bill($1) AS result`, [created.slug])
    ).rows[0].result as { claims: Array<{ participant_id: string }> };
    const claimers = bill.claims.map((claim) => claim.participant_id).sort();
    expect(claimers).toEqual([guestA.participant_id, guestB.participant_id].sort());
  });

  it("rejects UPDATE, DELETE, and TRUNCATE on bill_events", async () => {
    await createBill();
    await expect(admin.query("UPDATE public.bill_events SET type = 'tampered'")).rejects.toThrow(
      /append-only/,
    );
    await expect(admin.query("DELETE FROM public.bill_events")).rejects.toThrow(/append-only/);
    await expect(admin.query("TRUNCATE public.bill_events")).rejects.toThrow(/append-only/);
  });

  it("enforces FR-12 cover rules and expands multi-quantity lines to exact cents", async () => {
    const created = await createBill();
    const guest = (
      await admin.query(`SELECT public.join_bill($1, $2) AS result`, [created.slug, "Alex"])
    ).rows[0].result as { participant_id: string; participant_token: string };

    await expect(
      admin.query(`SELECT public.cover_participant($1, $2, $3, $4, NULL)`, [
        created.slug,
        guest.participant_id,
        guest.participant_id,
        guest.participant_token,
      ]),
    ).rejects.toThrow(/cannot cover themselves/);

    await admin.query(`SELECT public.cover_participant($1, $2, NULL, NULL, $3)`, [
      created.slug,
      guest.participant_id,
      created.payer_token,
    ]);

    await expect(
      admin.query(`SELECT public.cover_participant($1, $2, NULL, $3, NULL)`, [
        created.slug,
        created.payer_participant_id,
        guest.participant_token,
      ]),
    ).rejects.toThrow(/covered person cannot cover/);

    const items = (
      await admin.query(`SELECT public.get_bill($1) AS result`, [created.slug])
    ).rows[0].result.items as Array<{ id: string; quantity: number }>;
    const parentId = items.find((item) => item.quantity === 3)!.id;
    const expanded = (
      await admin.query(`SELECT public.expand_item($1, $2, NULL, $3) AS result`, [
        created.slug,
        parentId,
        created.payer_token,
      ])
    ).rows[0].result as { items: Array<{ parent_item_id: string | null; line_total_cents: number }> };
    const units = expanded.items.filter((item) => item.parent_item_id === parentId);
    expect(units).toHaveLength(3);
    expect(units.reduce((sum, unit) => sum + unit.line_total_cents, 0)).toBe(2100);
  });

  it("enforces scan quota caps and cleanup", async () => {
    const ipHash = "a".repeat(64);
    const first = (
      await admin.query(`SELECT public.consume_scan_quota($1, 1, 10) AS result`, [ipHash])
    ).rows[0].result as { allowed: boolean };
    expect(first.allowed).toBe(true);
    const second = (
      await admin.query(`SELECT public.consume_scan_quota($1, 1, 10) AS result`, [ipHash])
    ).rows[0].result as { allowed: boolean; reason: string };
    expect(second.allowed).toBe(false);
    expect(second.reason).toBe("ip_hourly_limit");
    const deleted = (await admin.query(`SELECT public.cleanup_scan_usage() AS result`)).rows[0]
      .result as number;
    expect(deleted).toBeGreaterThanOrEqual(0);
  });
});
