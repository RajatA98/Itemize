# Itemize: guide for agents

Read this first. It says what Itemize is, where the project stands and how to work on it.

## What it is

One person pays a restaurant bill, photographs the receipt and shares a link. Everyone claims what they had, sees their exact share, and pays the payer back in their own payment app. It is for the owner and their friends.

## Where it stands (2026-12-25)

**v1 scope, stack, and plan are approved and active.** Rajat approved them on 2026-12-25. Build M0 onward on a branch; Rajat merges.

| Phase | Status |
|---|---|
| Understand | Done: `factory/artifacts/PROBLEM_SUMMARY.md` |
| Requirements | Done: `factory/artifacts/PRD.md` |
| Technology research | Done: `factory/artifacts/PRESEARCH.md`, `research/RECEIPT_READING.md` |
| Decide | Done: `factory/artifacts/LOCKED_DECISIONS.md` |
| Plan | Done: `factory/artifacts/PROJECT_PLAN.md` |
| Build | M0–M6 code is on `main`. Not deployed yet. **M7 (reader test) is active.** Follow `PROJECT_PLAN.md`. |
| Review, Security, Ship | Not started |

## Decided

These were settled after the PRD was written. Where they differ from it, follow this list.

- A mobile-first web app, shared by link, that people can add to their home screen. No native app.
- For the owner and friends. Not a business.
- Lowest running cost wins when options are otherwise close.
- The phone's camera takes the photo. An AI model called from the server may read it.
- **v1 is scan and split only.** No accounts, no payment links, no payment tracking.
- **Stack:** Next.js (App Router, TypeScript, Tailwind) on Vercel Hobby, with Supabase Free.
- **Starting receipt reader:** Gemini 3.1 Flash-Lite free tier. Manual entry works with no key. Claude Haiku 5.5 and GPT-6 Luna swap in with `RECEIPT_READER_PROVIDER`.
- Shared items split evenly. The README says "any ratio"; the PRD is right.

## Next step

1. Run the reader test: `npm run eval:receipts -- <absolute path to the test receipts>`. It needs a reader key in `.env.local`. The bar is zero silent mistakes.
2. Create the owner's own Supabase project, deploy to Vercel, then try it on real phones.

Keep the split calculator and receipt reader standalone. Write the failing test first for money logic. Database access goes through `SECURITY DEFINER` RPCs; the browser never reads or writes tables.

## Rules that must hold

- **Never silently wrong.** If the numbers don't add up or a line is unclear, ask the payer. Never guess, drop or invent a line.
- **Zero silent mistakes** is the bar for any receipt reader: a wrong read that the app does not flag fails it. The payer still checks every line against the photo, because the math cannot catch a price on the wrong item or a wrong quantity.
- **The AI only reads.** Ordinary code does every total, split, tax, tip and rounding calculation.
- **Money is whole cents,** never decimals. Shares must add up exactly to the bill.
- **Itemize never moves money.** It only links to payment apps.
- **Shared items split evenly.** The README says "any ratio"; the PRD is right.
- **Keep the receipt reader and the split calculator standalone.** They must not depend on screens, sign-in, the database or payment links.

## How to work

- Read the PRD before changing behaviour. Refer to requirements by number, such as FR-18.
- Write the failing test first, especially for anything involving money.
- Work on a branch and leave merging to the owner.
- Never add `Co-Authored-By` lines to commits.
- Never invent a number, price or test result. Look it up, measure it, or say it is unknown.
- Write to the owner in plain, direct language.
- When a decision is made or a phase finishes, update this file in the same commit.

## This repository is public

Never commit API keys, `.env` files, real receipt photos, card digits, payment details, or private information about the owner, their friends or their other work. Keep the test receipts outside the repository.
