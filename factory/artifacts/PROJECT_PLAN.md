# Itemize v1: Project Plan

**Status:** Approved by Rajat (2026-12-25)
**Last Updated:** 2026-12-25
**Locked stack:** Next.js + Vercel Hobby + Supabase Free
**Starting receipt reader:** Gemini 3.1 Flash-Lite free tier
**Decisions:** `LOCKED_DECISIONS.md` | **Research:** `PRESEARCH.md` | **Requirements:** `factory/artifacts/PRD.md`

v1 is scan and split: open the app, scan or create a table (or join one), check the receipt, share a link or QR code, claim and split live, and see everyone's exact breakdown and total owed. No accounts, no payment links, no payment tracking.

## Stack (approved by Rajat, 2026-12-25)

- Next.js (App Router, TypeScript, Tailwind) on Vercel Hobby. Server routes hold the AI key and the friends passcode.
- Supabase Free: Postgres for data, Realtime Broadcast for live updates.
- Pluggable receipt reader: manual entry (no key), Gemini 3.1 Flash-Lite free tier as the starting provider, Claude Haiku 5.5, GPT-6 Luna. Provider chosen by a server env var.
- Tests: unit tests for the split calculator, add-up check and reader contract; database tests for RPCs, locks and triggers.

## Architecture

```
Phone (browser)
  |  shrink photo, send with friends passcode
  v
Next.js /api/scan  --checks passcode, per-IP limit, daily cap-->  AI provider (server-side key)
  |  returns parsed lines, photo discarded
  v
Review screen --> fixed-code add-up check --> create table (slug + payer_token)
  |
  v
Supabase RPCs (SECURITY DEFINER) <--> Postgres tables
  ^
  |  get_bill(slug) on "changed" ping
Realtime Broadcast topic bill:<slug>
```

- The browser never reads or writes tables directly.
- The split calculator runs as a pure module. It can run on the server or in the browser, and is tested on its own.

## Data model (proposed)

| Table | Key columns | Notes |
|---|---|---|
| `bills` | id, slug, status (draft, shared), subtotal_cents, tip_type, tip_value, printed_total_cents, auto_grat_cents, version, created_at | `slug` has at least 128 bits of randomness. `version` bumps on every change. |
| `bill_secrets` | bill_id, payer_token_hash | Only `sha256` of the payer token. Never returned to clients. |
| `participants` | id, bill_id, name, is_payer, participant_token_hash, added_by_payer, removed_at | Guests join by name. Absent diners are added by the payer and have no token. |
| `items` | id, bill_id, position, name, quantity, line_total_cents, kind (item, discount), parent_item_id, unsure, confirmed_by_payer | Multi-quantity lines expand into unit rows whose prices add up exactly to the line price (FR-10). |
| `charges` | id, bill_id, kind (tax, fee, service_charge, auto_grat, discount), label, amount_cents, applies_to (all, food, liquor, item_id), unsure | Separate tax lines each apply only to their items (FR-13a). |
| `item_claims` | item_id, participant_id, created_at | Primary key (item_id, participant_id). `INSERT ... ON CONFLICT DO NOTHING`. |
| `covers` | bill_id, coverer_id, covered_id, created_at | Primary key on the pair. A covered person cannot cover someone else (FR-12). |
| `bill_events` | id, bill_id, actor_participant_id, type, payload, created_at | Append-only. Triggers block UPDATE, DELETE and TRUNCATE (FR-34). |
| `scan_usage` | day, scope (global or hashed IP + hour), count | Atomic counters for the daily cap and per-IP limit. |

## Server routes and RPCs (proposed)

| Name | Who | Purpose |
|---|---|---|
| `POST /api/scan` | Creator with passcode | Check passcode, per-IP limit, daily cap; call the reader; return parsed lines. Photo is never stored. |
| `GET /api/keepalive` | Vercel Cron with `CRON_SECRET` | Tiny DB query so Supabase Free does not pause. Cleans old `scan_usage` rows. |
| `create_bill` | Creator with passcode (checked by the server) | Creates the bill and returns slug and `payer_token` once. |
| `get_bill(slug)` | Anyone with the link | Bill, items, charges, participants, claims, covers, history. Never tokens or hashes. |
| `join_bill(slug, name)` | Guest | Creates a participant and returns `participant_token` once. |
| `add_participant` / `remove_participant` | Payer | Add absent diners, remove diners (their items are released, FR-26). |
| `edit_items` / `edit_charges` / `set_tip` | Payer | Fix lines, assign tax lines, set tip. Recorded in history. |
| `claim_item` / `leave_item` | Participant or payer | Join or leave an item. Payer can claim for name-only diners (FR-11a). |
| `cover` / `uncover` | Participant or payer | Cover another diner (FR-12). |
| `expand_item` | Payer or participant | Expand a multi-quantity line into units (FR-10). |

## Milestones

Each milestone ends on a branch with tests passing and a pull request for Rajat to review and merge. Nothing is merged by an agent.

### M0. Sign-off and setup
- Rajat approves the stack, this plan, and the open questions in `LOCKED_DECISIONS.md`.
- Scaffold the Next.js app, test runner, lint, and a Supabase project. Add `.env.example` with names only.
- Set response headers `Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex`.
- **Done when:** the empty app deploys on Vercel and CI runs tests.

### M1. Split calculator (standalone, TDD)
- Write failing tests first for: expanding multi-quantity lines (FR-10), even splits of shared items (FR-11), covering and several people covering one person (FR-12), proportional tax and separate tax lines (FR-13, FR-13a), proportional fees and auto-grat (FR-14), whole-bill and item discounts (FR-15), tip on subtotal as % or $ (FR-16), exact-cent rounding with a consistent leftover-cent rule (FR-18), per-person breakdown (FR-19).
- Property test: for many random bills, shares always sum exactly to the bill total.
- **Done when:** all tests pass and the module has no dependency on screens, database or network.

### M2. Receipt reader and add-up check (standalone, TDD)
- Define the versioned reader input and output contract.
- Manual entry path (FR-8) with no key.
- Provider adapters behind one interface, selected by env var.
- Fixed-code add-up check in whole cents: items to subtotal, and everything to the printed total, reporting which amounts disagree and by how much (FR-5). Flag unsure lines (FR-4).
- Eval harness for the 20-receipt test (FR-40). Test receipts stay outside the repo.
- **Done when:** manual entry plus the add-up check work end to end, and the harness can score a provider once Rajat has the 20 receipts.

### M3. Database, security and live updates
- Migrations for the data model, with `REVOKE ALL` from `anon` and `authenticated`, RLS on, no policies.
- `SECURITY DEFINER` RPCs with `SET search_path = ''` and `EXECUTE` revoked from `PUBLIC`.
- Hashed `payer_token` and `participant_token`, row locks on the bill, append-only `bill_events` triggers.
- Broadcast trigger sending only a version ping on `bill:<slug>`.
- `scan_usage` counters.
- Database tests: guests cannot act as each other, non-payers cannot edit, concurrent claims both land, history cannot be changed.
- **Done when:** tests pass against a local or test Supabase, and broadcast is checked on a fresh UTC day.

### M4. Scan, review and create table
Status: in progress on a branch.
- Start screen: **Scan receipt / Create table** or **Join a table**.
- Passcode prompt, saved in `localStorage`.
- `/api/scan` with passcode check, per-IP limit, daily cap, in-memory processing, photo discarded.
- Client-side photo shrink, one request per photo, multi-photo receipts merged.
- Review screen with highlighted unsure lines and mismatches, line editing, tax line assignment, auto-grat warning, tip control.
- **Done when:** a real receipt photo on a phone becomes a checked bill that can be shared, and manual entry works with no AI key set.

### M5. Share, join and live split
Status: in progress on a branch.
- Share screen with link and QR code.
- Join by name, with `participant_token` in `localStorage`.
- Live bill: claim, expand, **Share with [name]**, leave, cover, payer adds or removes diners.
- Refetch on ping, reconnect, tab focus, and every 10 to 15 seconds.
- Unclaimed items shown (handling per Rajat's answer on the open question).
- **Done when:** several phones on one bill see each other's claims live.

### M6. Breakdown, history and deploy
Status: in progress on a branch.
- Per-person breakdown and the "who owes what" summary (FR-19, FR-25).
- Bill history view (FR-34).
- Daily keepalive cron.
- Check the built JS and network responses contain no AI key or passcode.
- **Done when:** v1 is live on Vercel and a real group dinner runs start to finish.

### M7. Reader test (can run alongside M2 to M6)
- Use the 20-receipt test set of public US restaurant receipts (ExpressExpense, MIT license), kept outside the repo with checked answers.
- Run the candidates on all 20, twice each, and record the measures in `RECEIPT_READING.md`.
- Reject any model with a wrong result that passed the checks (the bar is zero). Among the rest, pick the one that asks the payer least, then the cheapest.
- **Done when:** the provider choice is recorded in `LOCKED_DECISIONS.md`.

## Open questions

Answered on 2026-12-25:
1. Stack approved: Next.js on Vercel Hobby + Supabase Free.
2. Starting reader approved: Gemini 3.1 Flash-Lite free tier.

Still open for later milestones:
3. Payer recovery code, or accept losing payer controls if browser storage is cleared?
4. How should unclaimed items be handled at the end of the split?
5. Tip input style (design).

## Repo rules

- Public repo: never commit keys, `.env`, the passcode, real receipts, or personal data.
- TDD for money logic. Work on a branch. Rajat merges. No `Co-Authored-By` lines.
- Development goes through SIDE-Dev using Cursor cloud agents, with SIDE-PRs reviewing.
