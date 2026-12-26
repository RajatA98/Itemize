# Itemize: guide for agents

Read this first. It says what Itemize is, where the project stands and how to work on it.

## What it is

One person pays a restaurant bill, photographs the receipt and shares a link. Everyone claims what they had, sees their exact share, and pays the payer back in their own payment app. It is for the owner and their friends.

## Where it stands (2026-12-25)

**Planning. There is no application code yet.** Don't assume a framework, folder layout or test command exists.

| Phase | Status |
|---|---|
| Understand | Done: `factory/artifacts/PROBLEM_SUMMARY.md` |
| Requirements | Done: `factory/artifacts/PRD.md` |
| Technology research | **In progress.** Questions: `PRESEARCH_QUESTIONS.md`. Done so far: `research/RECEIPT_READING.md` |
| Decide, Plan, Build, Review, Security, Ship | Not started |

Files in `factory/artifacts/` marked "Not Started" are empty placeholders.

## Decided

These were settled after the PRD was written. Where they differ from it, follow this list.

- A mobile-first web app, shared by link, that people can add to their home screen. No native app.
- For the owner and friends. Not a business.
- Lowest running cost wins when options are otherwise close.
- The phone's camera takes the photo. An AI model called from the server may read it.

## Leaning, not decided

Ask the owner before building on these.

- **Receipt reader:** test Claude Haiku 5.5 and GPT-6 Luna on about 20 real receipts, then keep the better one.
- **Stack:** the README names TypeScript, Next.js and Supabase. It has not been checked against the requirements.
- **Smaller first version:** hold back automatic payment confirmation and the friends list, and drop the supplier invoice test (FR-42).
- **Sign-in:** only the payer signs in; everyone else joins by typing a name.
- **Open product questions:** PRD section 7.

## Next step

1. The owner collects about 20 receipt photos.
2. Run the test plan in `research/RECEIPT_READING.md`.
3. Continue the other sections of `PRESEARCH_QUESTIONS.md`: payment app links, hosting, data, live updates, privacy.

## Rules that must hold

- **Never silently wrong.** If the numbers don't add up or a line is unclear, ask the payer. Never guess, drop or invent a line.
- **The AI only reads.** Ordinary code does every total, split, tax, tip and rounding calculation.
- **Money is whole cents,** never decimals. Shares must add up exactly to the bill.
- **Itemize never moves money.** It only links to payment apps.
- **Shared items split evenly.** The README says "any ratio"; the PRD is right.
- **Keep the receipt reader and the split calculator standalone.** They must not depend on screens, sign-in, the database or payment links.

## How to work

- Read the PRD before changing behaviour. Refer to requirements by number, such as FR-18.
- Do not start building the app until the owner has approved the technology choices and a plan.
- Write the failing test first, especially for anything involving money.
- Work on a branch and leave merging to the owner.
- Never add `Co-Authored-By` lines to commits.
- Never invent a number, price or test result. Look it up, measure it, or say it is unknown.
- Write to the owner in plain, direct language.
- When a decision is made or a phase finishes, update this file in the same commit.

## This repository is public

Never commit API keys, `.env` files, real receipt photos, card digits, payment details, or private information about the owner, their friends or their other work. Keep the test receipts outside the repository.
