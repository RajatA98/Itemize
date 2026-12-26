# Presearch Questions — Itemize

Status: Complete
Last Updated: 2026-11-30
Source: `PRD.md`, plus the `[for Presearch]` items in `PROBLEM_SUMMARY.md`. Every item below must be answered in `PRESEARCH.md`.

---

## 1. Tech / Stack
1. Phone app, website, or both? Guests must join from a link or QR code with **nothing installed** (FR-22), and members want a quick camera flow (FR-1). Is a mobile-friendly web app enough, or do members need a native app?
2. The README names TypeScript, Next.js, Node, Supabase (Postgres) and a vision LLM. Does that fit these requirements, or is something else better? *Note: the founder already knows this stack.*
3. How is the receipt reader kept a **separate, self-contained piece** (clear input → output contract) so it can be reused in another product later? (Constraint in the Problem Summary.)
4. Hosting for a solo builder: what's simplest to deploy and run cheaply at low traffic?

## 2. Receipt Reading (project-specific, the core)
1. Which approach reads receipts best: a vision LLM, a dedicated receipt OCR service (e.g. Veryfi, Mindee, Azure Document Intelligence, Google Document AI, AWS Textract), classic OCR plus parsing, or a mix?
2. Which specific models or services, compared on accuracy on messy, faded, crumpled and long receipts, cost per receipt, and speed?
3. How does the reader produce a **per-line confidence**, so Itemize can highlight unsure lines (FR-4)? Do LLMs give reliable confidence, or do we need agreement checks (e.g. two reads, or cross-checking against the add-up math)?
4. How do we combine several photos of one long receipt (FR-1) without duplicating or dropping lines?
5. How are discounts, fees, service charges, automatic gratuity, tax (including separate food and liquor tax lines, FR-13a) and printed tip reliably told apart (FR-3), given that restaurant labels vary ("SVC CHG", "GRAT 18%", "KITCHEN APPRECIATION")?
6. How does the add-up check (FR-5) work when the totals don't reconcile? How do we pinpoint which line is likely wrong?
7. How do we **guarantee the reader never silently invents or drops a line** (FR-6)? Which guardrails catch made-up output?
8. What does a structured output contract for one receipt look like (lines, quantities, amounts in cents, labels, which tax line applies to which items, confidences)?
9. Typed entry (FR-8): same contract and same checks?
10. How do we tell which items each tax line applies to (food vs alcohol) when the receipt doesn't mark them?
11. How does each read value keep its location on the photo (FR-6a), and how is that shown to the payer?

## 3. Evals (accuracy proof)
1. How do we build the golden set of real receipts (FR-40)? How many receipts, from what variety of restaurants, conditions and formats? How are the correct answers recorded?
2. What do we score: per-line exact match, per-amount, totals, label correctness, and the three published numbers (accuracy, how often it asks, how often it was corrected)? How do we measure that asking catches real errors without over-asking? What counts as a pass?
3. What accuracy target is credible and worth publishing (G1)?
4. How are evals run repeatedly, e.g. on every change to the reader or model, and how are scores tracked over time?
5. Privacy of the receipts in the golden set (card digits, names on receipts): how are they cleaned before being stored or published?
6. What goes into the published write-up (FR-41) so an evaluator finds it convincing?
7. Stretch (FR-42): where do we get a small set of real supplier invoices, and what separate structure and checks do they need (units, case sizes, credits, comparing against an order)?

## 4. Data & Storage
1. What is the data model for users, friends, bills, receipt lines, claims, shares, covers, tip settings, payment details and payment marks?
2. How is the **permanent, uneditable history** (FR-34) kept? An append-only ledger or event log? How do we stop anyone, including the app itself, from rewriting history?
3. Money: store amounts as integer cents? What is the exact rounding and leftover-cent rule (FR-18), and how do we prove shares always sum to the total?
4. Should receipt photos be stored, and for how long? (Privacy vs the ability to re-check a read.)
5. How do guests (FR-22) exist in the data, and how does a guest turn into an account later?

## 5. Live Updates
1. How does everyone see the bill update live (FR-24)? Which real-time mechanism, and does the chosen stack provide it?
2. Items are joinable (FR-11), so when two people tap the same item at the same moment, both must end up sharing it with no lost update. How do we guarantee that?
3. What happens when someone is offline or has a bad signal at the restaurant?

## 6. Integrations & Third-Party Services
1. For **Venmo, Zelle, Cash App, PayPal and Apple Cash**: which can be opened from another app or website with the recipient and amount filled in (FR-29)? Which give only a profile link? Which give nothing, so the user copies details? (Zelle is expected to be the hardest.)
2. **Auto-confirm (FR-31a):** do Venmo and PayPal offer a way (official API, webhook or OAuth connection) for a third-party app to see a **personal** account's incoming payments? Is it available to a small independent app, or only to approved partners or business accounts? What permissions would the user grant, and what are the terms-of-use limits? Do Cash App or Zelle offer anything similar?
3. How do we match an incoming payment to the right diner's share reliably (sender identity, exact amount, a note or reference code, timing), and avoid false matches?
4. Are there terms-of-use or brand rules for linking to these apps?
5. Sign-up and sign-in (FR-37): email, phone, Apple or Google? Which is least friction for friends at a table?
6. Do we need any paid service beyond the receipt reader? What would it all cost per month at hobby scale?

## 7. Non-Functional
1. How fast must a scan be, from photo to a checked bill, for scanning to "feel smooth" (G5)? What is a realistic target per approach?
2. How fast must a live update appear on others' phones to feel live?
3. Expected scale at launch (a handful of dinners) vs later. What breaks first?
4. Reliability: the bill must never lose a claim or payment mark. What guarantees do we need?
5. Accessibility: what standard do we target (e.g. WCAG level), and how do we check it?

## 8. Security & Privacy
1. Who can see a bill (FR-26)? How are share links made unguessable, and should they expire?
2. Payment details (FR-39): what is shown, to whom, and when? How are they stored safely?
3. Receipt photos may contain partial card numbers or names. Do we redact them, and how?
4. How do we stop a guest link from being abused (spam joins, fake names)?
5. Only the payer can mark Money received (FR-31). How is that permission enforced?
6. If the payer connects Venmo or PayPal, how are those access tokens stored and protected? What is the least access we can ask for?

## 9. Observability
1. How do we know scans are failing or getting worse in real use (e.g. rate of add-up mismatches, rate of payer corrections per line)?
2. What gets logged for each scan (model, time, cost, confidence) without logging private receipt content unnecessarily?
3. What alerts matter for a solo builder (reader service down, error spikes, cost spikes)?

## 10. Verification Methods
1. How do we prove the split math is always right? (Property tests: shares always sum to the total; covering moves exactly the covered share; shared items split exactly.)
2. How do we test the core flows end to end, including several people on different phones live, a guest joining by link, and the "I paid" → "Money received" confirmation?
3. How do we test against real receipts versus synthetic ones?
4. What is the "real dinner" test plan (G3), and what do we watch for?
