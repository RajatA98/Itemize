# Itemize v1: Locked Decisions

**Status:** Approved by Rajat (2026-12-25)
**Last Updated:** 2026-12-25
**Locked stack:** Next.js + Vercel Hobby + Supabase Free
**Starting receipt reader:** Gemini 3.1 Flash-Lite free tier

Decisions Rajat made on 2026-12-25 are listed as locked. Product defaults he has not confirmed yet are listed separately at the end.

## Product decisions (locked by Rajat, 2026-12-25)

| Decision | Why |
|---|---|
| v1 is scan and split only. Opening the app shows two choices: **Scan receipt / Create table**, or **Join a table**. | Keep the first version small and focused on the core moment at the table. |
| No accounts, no login, no saved friends list, and no past bills across devices in v1. | Zero friction for friends, and less to build. Accounts come in v2. |
| No payment app links and no payment tracking in v1. Venmo, Zelle, Cash App, PayPal, Apple Cash, "I paid" and "Money received" wait for v2. | v1 ends when everyone sees their exact breakdown and total owed. |
| The AI API key stays on the server, in a Vercel env var. It is never prefixed `NEXT_PUBLIC_` and never sent to the browser, so it cannot be found with Inspect Element. | The repo is public and the app is on the open web. |
| Creating a table and scanning need a friends passcode that Rajat shares with friends. It is checked on the server and remembered in the creator's `localStorage`. Joining a table by link or QR code needs no passcode. | Friends get AI scanning without ever seeing the real API key. If the passcode leaks, change one env var. |
| Keep the whole stack free where possible. | Lowest running cost wins (`AGENTS.md`). |
| The receipt reader is pluggable. Manual entry works with no key at all. | Scanning can be switched on or off, and providers can be swapped, without changing the app. |

## Carried over from AGENTS.md and the PRD (must hold)

| Rule | Source |
|---|---|
| Never silently wrong. If the numbers don't add up or a line is unclear, ask the payer. Never guess, drop or invent a line. | `AGENTS.md`, FR-4, FR-5, FR-6 |
| The AI only reads. Ordinary code does every total, split, tax, tip and rounding calculation. | `AGENTS.md`, FR-6b |
| Money is whole cents, never decimals. Shares must add up exactly to the bill. | `AGENTS.md`, FR-18 |
| Shared items split evenly. | `AGENTS.md`, FR-11 |
| The receipt reader and the split calculator stay standalone. They must not depend on screens, sign-in, the database or payment links. | `AGENTS.md`, PRD section 6a |
| Mobile-first web app, shared by link, can be added to the home screen. No native app. | `AGENTS.md` |
| For the owner and friends. Not a business. | `AGENTS.md` |
| Itemize never moves money. | `AGENTS.md`, FR-33 |

## v1 scope

**In v1:**
- Start screen with **Scan receipt / Create table** and **Join a table**.
- Scan one or more photos, or type the receipt in (FR-1, FR-8).
- Review screen: items, quantities, prices, discounts, fees, service charges, auto-grat, each tax line, printed tip and total. Unsure lines and mismatches are highlighted, and the bill cannot be shared until they are resolved (FR-2 to FR-7).
- Auto-grat warning on the tip control, with extra tip starting at zero (FR-17).
- Bill-wide tip as % or $ on the subtotal (FR-16).
- Share by link and QR code (FR-21). Guests join by typing a name (FR-22). The payer can add absent diners by name (FR-23).
- Live split: claim items, expand multi-quantity lines (FR-10), **Share with [name]** (FR-11), claim for a name-only diner (FR-11a), cover others (FR-12).
- Split math: proportional tax, including separate food and liquor tax lines (FR-13, FR-13a), proportional fees and auto-grat (FR-14), whole-bill and item discounts (FR-15), exact-cent rounding (FR-18), per-person breakdown (FR-19).
- Everyone sees who owes what (FR-25).
- Append-only change history for the bill (FR-34).

**Deferred to v2:**
- Accounts, sign-in, friends list, past bills across devices (FR-36 to FR-38).
- Payment handles and links, "I paid", "Money received", auto-confirm (FR-27 to FR-32).
- Tap-to-highlight photo bounding boxes (FR-6a).
- Supplier invoice stretch test (FR-42).

## Technical defaults (approved by Rajat, 2026-12-25)

| Decision | Why |
|---|---|
| Next.js (App Router, TypeScript, Tailwind) on Vercel Hobby, with Supabase Free for Postgres and Realtime. | Approved stack. $0/month. |
| Start the reader on Gemini 3.1 Flash-Lite free tier. Haiku 5.5 or GPT-6 Luna swap in with one env var. | $0/month. Note: Google uses free-tier data to improve its products, so cover card digits. |

## Remaining technical defaults (from presearch, approved with the plan)

| Proposal | Why |
|---|---|
| Shrink photos on the phone to well under 4 MB, one request per photo. | Vercel Hobby rejects request bodies over 4.5 MB. |
| Do not store receipt photos. Process in memory in `/api/scan`, return lines, discard. | No card digits kept, no storage cost. |
| `/api/scan` checks, in order: friends passcode, per-IP hourly limit, daily global cap, then calls the model. Counters live in an atomic Postgres table. | Protects the AI key and quota at $0. |
| `REVOKE ALL` on app tables from `anon` and `authenticated`, RLS on with no policies. All reads and writes go through `SECURITY DEFINER` RPCs with `SET search_path = ''` and `EXECUTE` revoked from `PUBLIC`. | The browser never touches tables directly. |
| Table links use at least 128 bits of randomness (`nanoid(22)` or 16 random bytes base64url). Send `Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex`. | Links cannot be guessed or indexed. |
| `payer_token` for the creator and `participant_token` for each guest, kept in `localStorage`, stored only as `sha256` hashes. | Only the payer can edit lines, set tip, add or remove diners. Guests cannot act as each other. |
| Normalized `item_claims` and `covers` rows with `INSERT ... ON CONFLICT DO NOTHING`. Mutations lock the bill row with `SELECT ... FOR UPDATE`. | Simultaneous taps never overwrite each other. |
| `bill_events` is append-only, with triggers blocking UPDATE, DELETE and TRUNCATE. | History cannot be erased (FR-34). |
| Live updates use Supabase Realtime Broadcast with a "changed" ping only, plus refetch on reconnect, tab focus, and every 10 to 15 seconds. | Works without giving `anon` table access. |
| Daily Vercel Cron `/api/keepalive`, protected by `CRON_SECRET`. | Supabase Free pauses after 7 days of low activity. |

## Proposed product defaults (not yet confirmed)

1. **Payer recovery:** if the payer clears browser storage or switches phones, payer controls are lost. Option: show a copyable recovery code at table creation.
2. **Unclaimed items:** show them to everyone and mark totals as incomplete until every item is claimed or taken by the payer.
3. **Payer edits after sharing:** corrections are highlighted on affected items and recorded in the history (PRD section 7, question 5).
4. **Tip input style:** decide in design (PRD section 7, question 4).
5. **Guests:** guests can claim, share, cover and see the bill history for that one bill (PRD section 7, question 2).

## Repo rules

- `RajatA98/Itemize` is public. Never commit API keys, `.env` files, the friends passcode, real receipt photos, card digits, or personal data. Keep test receipts outside the repo.
- Write the failing test first, especially for money logic.
- Work on a branch and leave merging to Rajat.
- Never add `Co-Authored-By` lines to commits.
- Never invent a number, price or test result.
- Rajat approved the v1 scope, stack, starting reader, and build plan on 2026-12-25. Build is active.
- Side-project development goes through SIDE-Dev using Cursor cloud agents.
