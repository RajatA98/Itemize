# Itemize

Scan a receipt, itemize it, and split the bill with your group.

## How it works
1. Snap a photo of a receipt, or type the lines in.
2. Itemize reads every line, plus tax, tip, fees and discounts. If they don't add up to the printed total, it asks you to confirm instead of guessing.
3. Everyone claims their items. Shared items split evenly or by any ratio.
4. Tax, tip and fees are spread in proportion to what each person ordered, rounded to the cent so shares always match the total.
5. Every share is recorded in an append-only ledger, so balances can't be quietly edited.

## Status
Early development. The receipt extractor and its eval come first.

## Stack
TypeScript, Next.js, Node, Supabase (Postgres), and a vision LLM.
