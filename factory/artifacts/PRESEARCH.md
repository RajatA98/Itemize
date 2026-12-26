# Itemize v1 presearch

**Status:** Approved by Rajat (2026-12-25)
**Date:** 2026-12-25
**Locked stack:** Next.js + Vercel Hobby + Supabase Free
**Starting receipt reader:** Gemini 3.1 Flash-Lite free tier
**Scope:** Itemize v1 is scan and split only. No accounts, no payment links, no payment tracking.
**Based on:** `factory/artifacts/PRD.md`, `factory/artifacts/research/RECEIPT_READING.md`, and SIDE-Research's v1 presearch (2026-12-25).

This file records what the research found and what it recommends for v1. Decisions are collected in `LOCKED_DECISIONS.md`, and the build order is in `PROJECT_PLAN.md`.

## Summary

| Area | v1 recommendation |
|---|---|
| Receipt reading | Pluggable reader behind `/api/scan`. Manual entry works with no key. Start with the Gemini free tier ($0), and swap to Claude Haiku 5.5 or GPT-6 Luna (about $0.002 per receipt, estimate) with one env var. |
| Checking the read | Fixed code checks the add-up in whole cents. The model's own confidence is not trusted. |
| Photos | Shrink on the phone, process in memory on the server, discard right away. Nothing is stored. |
| Hosting and DB | Vercel Hobby + Supabase Free, $0/month. A daily Vercel Cron keeps Supabase from pausing. |
| Live updates | Normalized claim rows, row locks on the bill, and Supabase Realtime Broadcast that sends only a "changed" ping. |
| Security without accounts | Unguessable table links, hashed payer and guest tokens, all table access closed, everything through `SECURITY DEFINER` RPCs. |
| Scan protection | Friends passcode checked on the server, plus per-IP and daily caps in Postgres. |
| Payments | Out of v1. Research is kept below for v2. |

## 1. Receipt reading

From `RECEIPT_READING.md`:

- The phone camera is free to use from a web page. Apple's on-device reader is for native apps, and no supported way was found for Safari to call it.
- Free in-browser readers (PaddleOCR, Tesseract) had about 20% and 33% character error on one receipt benchmark, and return text, not labelled items.
- Low-cost models:

| Option | Published price | Approximate cost per receipt | Notes |
|---|---|---|---|
| Claude Haiku 5.5 | $0.10 in / $0.50 out per 1M tokens | $0.002 (estimate) | Does not train on uploaded images. Deletes API inputs and outputs within 30 days by default, with exceptions. |
| GPT-6 Luna | $0.10 in / $0.50 out per 1M tokens | Similar (estimate) | Does not train on API data by default. Keeps abuse-monitoring logs for up to 30 days. |
| Gemini 3.1 Flash-Lite | Free tier | $0 on free tier | Free-tier data is used to improve Google's products. |

- No test of Haiku 5.5 or GPT-6 Luna on receipts was found, so there is no accuracy figure for Itemize yet.
- Model confidence is unreliable. Fixed code should check the arithmetic and decide when to ask the payer.
- The recommended flow: the model returns set fields and marks anything unreadable instead of guessing; fixed code checks that items add up to the subtotal and that everything adds up to the total; if the check fails, a second read runs and lines where the two reads disagree are highlighted; if it still fails, the payer fixes or types the line.

**v1 plan:**

- One reader interface with a versioned input and output contract (PRD section 6a). Implementations: manual entry (no key), Gemini, Anthropic, OpenAI. The provider is chosen by a server env var.
- The model only reads. Every total, split, tax, tip and rounding calculation is done by ordinary code (FR-6b).
- The 20-receipt test in `RECEIPT_READING.md` picks the starting model. Twenty receipts is enough to choose a model, but too few to publish an accuracy claim.
- If Gemini's free tier is used, cover card digits before scanning. Its data is used to improve Google's products.

## 2. Photos and upload size

- Vercel Hobby functions accept request bodies up to 4.5 MB. Larger bodies return 413 `FUNCTION_PAYLOAD_TOO_LARGE`. The 20 MiB beta needs 4 GB function memory, which is Pro only. https://vercel.com/docs/functions/limitations
- Phone photos are often several MB, and base64 adds about 33%, so a raw upload can exceed 4.5 MB.
- **Recommendation:** shrink on the phone (for example longest side around 1600 to 2000 px, JPEG quality around 0.7 to 0.8) and target well under 4 MB per request. Send long receipts one photo per request (FR-1). Tune the exact settings against the receipt test set.
- **Recommendation:** do not store photos in v1. Process in memory in `/api/scan`, return the parsed lines, and discard. This avoids keeping partial card numbers, merchant location and server names, and uses none of Supabase's 1 GB storage or 5 GB egress. Do not log images or model output that contains receipt text.
- FR-6a (tap a line to see where it was on the photo) is deferred to v2. Until then the payer compares against the paper receipt or the photo in their camera roll. `RECEIPT_READING.md` also suggested showing the photo beside the lines; if wanted in v1, the photo can stay on the payer's phone only.

## 3. Free-tier hosting and database

**Vercel Hobby** (official docs):
- Functions run on Fluid compute by default. Max duration on Hobby is 300 s, with 2 GB memory and 1 vCPU. https://vercel.com/docs/limits and https://vercel.com/docs/functions/limitations
- Monthly allowances: 1,000,000 function invocations, 100 GB Fast Data Transfer, 10 GB Fast Origin Transfer, 4 hours Active CPU, 360 GB-hrs provisioned memory. A Hobby team that exceeds them can be paused. https://vercel.com/docs/limits/fair-use-guidelines
- Cron: up to 100 cron jobs per project, at most once per day, and a run can land anywhere within the scheduled UTC hour. https://vercel.com/docs/cron-jobs/usage-and-pricing
- Protect cron with `CRON_SECRET`; Vercel sends it as a Bearer token. https://vercel.com/docs/cron-jobs/manage-cron-jobs

**Supabase Free** (official pricing and docs):
- 500 MB database per project, 1 GB file storage, 5 GB egress, 50 MB max file upload, no automatic backups, limit of 2 active projects. https://supabase.com/pricing
- Realtime: 200 concurrent connections, 2 million messages per month, 100 messages/second, 256 KB max message size. https://supabase.com/pricing and https://supabase.com/docs/guides/realtime/limits
- Free projects with low activity over a 7-day period are paused. "Typically a few user requests to the database each day over the previous week is enough" to avoid it. Paused projects can be restored for up to 1 year. https://supabase.com/docs/guides/platform/free-project-pausing

**Keeping Supabase awake:**
- Recommended: one daily Vercel Cron calling `/api/keepalive`, protected by `CRON_SECRET`, which runs a tiny database query. The same job can delete old rate-limit rows.
- Not recommended: GitHub Actions schedules. In a public repository, scheduled workflows are disabled after 60 days with no repository activity, and schedules only run from the default branch. https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule
- "Sufficient activity" is not precisely defined, so check the Supabase dashboard after the first quiet week.

## 4. Live updates and concurrency

**Data shape:**
- `item_claims(item_id, participant_id, ...)` with primary key `(item_id, participant_id)`. One row per person on an item. Never store claimers as a JSONB array, because read-modify-write on an array loses concurrent updates.
- "Share with [name]" is an INSERT, "leave" is a DELETE. Use `INSERT ... ON CONFLICT DO NOTHING`, so double taps are harmless and two friends joining the same item both end up on it.
- Same pattern for covers: `covers(bill_id, coverer_id, covered_id)`.
- Each mutation RPC locks the bill row (`SELECT ... FOR UPDATE`) before checking rules, then writes the change and appends the history event in the same transaction.

**Live updates:**
- Do not use Postgres Changes. It requires the subscriber's role to have SELECT on the table, and DELETE events are not filtered by RLS. Giving `anon` SELECT would expose rows through the REST API too. https://supabase.com/docs/guides/realtime/postgres-changes
- Use Broadcast from the database: an AFTER trigger calls `realtime.send(payload, event, topic, private => false)` on topic `bill:<slug>`, with a payload that is only a version number or "changed". Clients refetch through `get_bill(slug)`. https://supabase.com/docs/guides/realtime/broadcast
- `private => true` (the default) only lets authenticated clients subscribe, so with no accounts use public topics named by the unguessable slug. Never put bill data or tokens in the payload. Anyone who knows the slug can already open the bill (FR-26).
- Caveat: database broadcasts need the day's `realtime.messages` partition, which a WebSocket client connection creates; otherwise the insert fails with a warning. Test on a fresh day.
- Also refetch on reconnect, on tab focus, and every 10 to 15 seconds as a safety net for bad restaurant signal.

## 5. Security without accounts

**Table links (slugs):**
- Use at least 128 bits of randomness: `nanoid(22)` or 16 random bytes as base64url. Default nanoid is 21 characters (126 bits). https://github.com/ai/nanoid
- Send `X-Robots-Tag: noindex` and `Referrer-Policy: no-referrer`. https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Referrer-Policy
- Keep slugs out of logs and analytics where possible.

**Payer and guest tokens:**
- At table creation the server generates a `payer_token` of 128+ random bits, returns it once to the creator's `localStorage`, and stores only `sha256(token)`.
- On join, the server creates a participant and returns a random `participant_token` kept in `localStorage`; only its SHA-256 hash is stored. Claim, leave and cover RPCs require it, so one guest cannot act as another.
- The hash is never returned by `get_bill` or sent over Realtime.

**Locking down the database:**
- `REVOKE ALL` on app tables from `anon` and `authenticated`, and enable RLS with no policies. New tables in `public` can start with every privilege granted to `anon`, and policies do not remove grants. https://supabase.com/docs/guides/database/postgres/row-level-security
- All reads and writes go through `SECURITY DEFINER` RPCs. These must `SET search_path = ''`, schema-qualify names, and have `EXECUTE` revoked from `PUBLIC` before granting deliberately, because by default any role, including `anon`, can execute them. https://supabase.com/docs/guides/database/functions

**Append-only history (FR-34):**
- `bill_events` is insert-only through RPCs. A `BEFORE UPDATE OR DELETE` trigger raises an exception, and a statement-level trigger blocks `TRUNCATE`. This stops app-level edits. The database owner in the Supabase SQL editor can still disable triggers, so it is tamper-evident against users, not against the project owner.

**Protecting `/api/scan` at $0:**
- Recommended: atomic counters in Supabase Postgres for the daily global cap and a per-IP hourly limit (keyed by a hash of the IP). No new service, and it doubles as keepalive activity. Example pattern: `INSERT ... ON CONFLICT DO UPDATE SET count = count + 1 WHERE count < cap RETURNING count`; no row returned means reject.
- Upstash Redis Free works ($0, 500K commands per month) but adds a second vendor and keys. https://upstash.com/pricing/redis
- Vercel WAF rate limiting on Hobby gives 1 rule, fixed window only, 10 s to 10 min, counted per region, so it cannot enforce a daily global cap. Optional extra only. https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting
- Order in `/api/scan`: check passcode (server-side, constant-time compare), then per-IP limit, then daily global cap, then call the model. Count attempts before calling the model so failures still use quota.
- The AI API key lives only in a server-side Vercel env var, never with a `NEXT_PUBLIC_` prefix, so it is never in the browser bundle or network responses. The friends passcode is also server-side only.

## 6. Payment links (deferred to v2)

Rajat moved payment links and payment tracking to v2 on 2026-12-25. Findings kept for then:

| App | Link | Recipient | Amount | Note |
|---|---|---|---|---|
| Venmo | `https://venmo.com/<username>?txn=pay&amount=12.34&note=...` | Yes | Yes | Yes |
| Cash App | `https://cash.app/$<cashtag>/12.34` | Yes | Yes | No known URL parameter |
| PayPal | `https://paypal.me/<handle>/12.34` | Yes | Yes | No |
| Zelle | None found | n/a | n/a | n/a |
| Apple Cash | None found | n/a | n/a | n/a |

- Venmo's format is widely used but undocumented: https://goleary.com/posts/2020-07-29-venmo-deeplinking-including-from-web-apps and https://grafxion.com/how-to-create-venmo-payment-link/. On iOS the handoff relies on a `venmo://` redirect, and in-app browsers can fail.
- Cash App: https://stackoverflow.com/questions/77490160/url-to-open-a-prepopulated-cashapp-payment-w-note
- PayPal.me: https://stackoverflow.com/questions/60185625/how-to-add-more-parameter-eg-note-to-a-paypal-me-url
- Zelle: https://www.usbank.com/customer-service/knowledge-base/KB0212392.html
- Apple Cash: https://support.apple.com/105013

## 7. Needs a real-phone or live test

1. Supabase database broadcast on a fresh UTC day (partition caveat).
2. Photo resize settings against the 20 test receipts, staying well under 4 MB.
3. Supabase dashboard after the first quiet week, to confirm the keepalive works.
4. For v2 only: Venmo, Cash App and PayPal handoff on iOS and Android.

## 8. Rajat's answers (2026-12-25)

1. **Stack.** Approved: Next.js (App Router, TypeScript, Tailwind) on Vercel Hobby, with Supabase Free.
2. **Starting reader.** Approved: Gemini 3.1 Flash-Lite free tier. Haiku 5.5 and GPT-6 Luna stay swappable with one env var. Cover card digits before scanning, because Google uses free-tier data to improve its products.
3. **Payer recovery.** Still open for a later milestone.
4. **Unclaimed items.** Still open for a later milestone. Until then, show unclaimed items and mark totals incomplete until every item is claimed.
5. **Tip input.** Decide in design.
