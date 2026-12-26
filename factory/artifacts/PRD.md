# PRD — Itemize

Status: Complete
Last Updated: 2026-11-30
Source: `PROBLEM_SUMMARY.md` (approved 2026-11-30)

---

## 1. Overview

Itemize turns a restaurant receipt into a shared, itemized bill. One person pays the restaurant, scans the receipt, and shares the bill with the table. Everyone claims what they ate, picks whom they're covering, and pays the payer back in the payment app they already use. Itemize's promise is that it is **never silently wrong**: it reads every line, checks that the receipt adds up, always says when it isn't sure, and splits to the exact cent.

---

## 2. Goals

- **G1 — Never silently wrong.** On a fixed set of real restaurant receipts, Itemize publishes three numbers: how often it reads each line, tax, fee and total correctly; how often it asks the payer instead of guessing; and how often the payer had to correct it. On every receipt where the numbers don't add up, it tells the payer instead of proceeding silently. (Target scores are set in Presearch.)
- **G2 — Fair to the cent.** For every bill, the shares add up exactly to the bill total. Each person can see how their share was calculated.
- **G3 — A real dinner works.** At an actual group dinner, the payer scans, shares, and every diner claims, covers, and pays back, without anyone asking "how does this work?"
- **G4 — The payer gets paid back.** The payer can see at a glance who has confirmed payment, who says they paid, and who still owes, without chasing anyone outside the app. Where the payer has connected a payment app Itemize can see into, matching payments are confirmed automatically.
- **G5 — Scanning feels smooth.** The payer gets from photo to a shareable bill in a few taps, and only fixes lines Itemize flagged.

---

## 3. Users

| User | Who | Needs | Context |
|---|---|---|---|
| **Payer** | The diner who put the whole bill on their card. Has an Itemize account. | Be paid back the right amount by everyone, with no math and no chasing. | At the table or right after; phone in hand; possibly with the card still out. |
| **Diner (member)** | A friend at the table with an Itemize account. | Pay exactly their fair share, see why, and pay in their usual app. | At the table, on their own phone. |
| **Guest** | A diner without the app. | Join quickly, claim items, see their share and pay, without signing up. | Opened a link or scanned a QR code from the payer. |
| **Covered person** | Someone whose share others pay (e.g. the birthday person, a partner). May not use Itemize at all. | Owe nothing. | May be added by name only. |
| **Evaluator** (secondary) | Someone judging how well the receipt reading works. | See evidence that the receipt reading is accurate and honest about mistakes. | Reads a demo and write-up, not the live app. |

Skill level: everyday phone users. No accounting knowledge assumed.

---

## 4. Core Flows

### Flow A — Payer scans and checks the receipt

1. The payer opens Itemize and taps **New bill**.
2. The payer takes a photo of the receipt. For a long receipt, they can add more photos.
3. Itemize shows the receipt as a list: each line item (name, quantity, price), plus subtotal, discounts, fees, service charges, automatic gratuity, tax, tip (if printed) and total.
4. Lines Itemize is unsure about are highlighted. The payer confirms or corrects each one.
5. Itemize checks that everything adds up to the printed total.
   - If it does, the bill is marked **Checked**.
   - If it doesn't, Itemize shows exactly which numbers disagree and by how much. The payer must fix a line or confirm the printed total before going on.
6. If the receipt includes an automatic gratuity, Itemize says so ("18% gratuity already included").
7. The payer sets the tip, as a percentage or a dollar amount. A dollar amount is shown as its percentage. If a tip is printed on the receipt, it starts at that amount.
8. The bill is ready to share.

### Flow B — The table joins and splits

1. The payer shares the bill with friends inside Itemize, or by link or QR code.
2. A member opens it in Itemize. A guest opens the link, types their name, and joins without signing up.
3. The payer can add someone by name who isn't present. The payer, or anyone covering that person, can claim items on their behalf.
4. Everyone sees the same bill, and it updates live as people act.
5. Each diner taps the items they had. A line with a quantity (e.g. "3 × Beer $21") can be expanded with an arrow into individual units ("Beer $7" × 3), and each unit is claimed separately.
6. Every item stays joinable. An item someone has selected shows who selected it ("Priya selected this"). Another diner taps **Share with Priya**, and the item splits evenly between them. The claimer can also select everyone who shared it up front (e.g. three of five people). Anyone can leave an item they joined by mistake.
7. To cover someone, a diner selects that person. If several diners cover the same person (e.g. the whole group covers the birthday person), that person's share is divided evenly among them. A covered person can't also cover someone else.
8. Each diner sees their share build up: items, their part of tax, fees and tip, any covered people, and the total.
9. The payer sees which items are still unclaimed.

### Flow C — Paying back and confirming

1. Each diner sees their final share and the payer's accepted payment apps, e.g. "$41.20 → pay Alex on Venmo or Zelle."
2. The diner taps an app. Itemize opens it with as much filled in as that app allows.
3. After paying, the diner returns and taps **I paid** and picks which app.
4. On the payer's screen, that diner shows as **Says paid, not confirmed**.
5. The payer checks their payment app and taps **Money received**. Only then is that diner marked **Paid**.
   - **Auto-confirm:** if the payer has connected a payment app that lets Itemize see incoming payments (e.g. Venmo or PayPal, if possible), and a matching payment arrives, Itemize marks the diner **Paid** automatically and shows "Confirmed automatically via Venmo." The diner doesn't need to tap "I paid."
6. When every share except the payer's own is confirmed, the bill is marked **Settled**.

### Flow D — Accounts and setup

1. A new user signs up.
2. Optionally, they add their payment details: Venmo username, Zelle phone or email, Cash App tag, PayPal, Apple Cash. Each can be any account they choose.
3. Optionally, they **connect** a payment app (Venmo, PayPal) so Itemize can see incoming payments and confirm shares automatically.
4. They can add friends to a friends list and add "the usual group" to a new bill in one step.
5. They can see past bills and each bill's status.

---

## 5. Functional Requirements

### Reading the receipt
- **FR-1** The payer must be able to create a bill by photographing a receipt, including a long receipt taken in several photos.
- **FR-2** Itemize must extract each line item with its name, quantity and price.
- **FR-3** Itemize must extract and label separately: subtotal, discounts, fees, service charges, automatic gratuity, tax, printed tip (if any) and printed total.
- **FR-4** Itemize must visibly highlight any line or amount it is unsure of, and require the payer to confirm or correct it before the bill can be shared.
- **FR-5** Itemize must check that line items, discounts, fees, service charges, gratuity, tax and tip add up to the printed total. If they don't, it must show which amounts disagree and by how much. The bill cannot be shared until the payer resolves the mismatch by correcting a line or confirming the total.
- **FR-6** Itemize must never silently change, drop or invent a line or amount. Every change to the scanned result is made or confirmed by the payer.
- **FR-6a** Every amount Itemize reads must be traceable to where it appears on the receipt photo: tapping a line shows the spot on the photo it came from.
- **FR-6b** Reading the receipt and doing the math are kept separate. Every total check, tax and tip allocation and rounding is done by fixed, predictable rules, never by the reading step's judgment.
- **FR-7** The payer must be able to edit, add and delete lines, and re-take a photo.
- **FR-8** The payer must also be able to enter a receipt by typing the lines in, with the same add-up check.

### Splitting rules
- **FR-9** The payer is a diner too, and claims their own items like anyone else.
- **FR-10** A line with a quantity greater than one (e.g. "3 × Beer $21") must be expandable into individual units ("Beer $7" × 3), each claimable separately. The units' prices must add up exactly to the line price.
- **FR-11** Every item stays joinable; there is no locking or greying out. An item that someone has selected must show who selected it. Any diner can tap **Share with [name]** to join it, and the item's price is split evenly among everyone on it. The first person can also select everyone who shared it up front. A diner can leave an item they joined. Joins and leaves are recorded in the history.
- **FR-11a** The payer, or anyone covering a diner who was added by name only, can claim items on that diner's behalf.
- **FR-12** A diner must be able to cover one or more other diners. The covered diner's full share (items, tax, fees, tip) moves to the person covering them. If several diners cover the same person, that share is divided evenly among them. A covered diner owes nothing. A covered diner cannot also cover someone else.
- **FR-13** Tax must follow the receipt exactly: the printed tax amount is divided among diners in proportion to the items it applies to, so the tax shares add up to the printed tax.
- **FR-13a** If the receipt shows more than one tax line (e.g. a food tax and a liquor tax), each tax line is divided only among the items it applies to. If Itemize can't tell which items a tax line covers, it must highlight it for the payer to resolve before the bill is shared.
- **FR-14** Fees, service charges and automatic gratuity must be divided in proportion to each person's items.
- **FR-15** A whole-bill discount must be divided in proportion to each person's items. A discount on a specific item goes to whoever claimed that item.
- **FR-16** The payer sets one tip for the bill, as a percentage or a dollar amount. The tip is based on the printed **subtotal** (before tax). A dollar amount is converted to a percentage of that subtotal. Every diner pays that same tip percentage on their own items.
- **FR-17** If the receipt shows an automatic gratuity, Itemize must say so on the tip control, and the extra tip must start at zero.
- **FR-18** Every share must be rounded to the cent, and all shares must add up exactly to the bill total. Any leftover cents from rounding must be assigned by a consistent, visible rule.
- **FR-19** Each diner must be able to open a breakdown of their share: each item (or part of a shared item), tax, fees, tip, covered people, and the total.
- **FR-20** The table can split before the bill is paid (from the itemized check, while waiting for the card) or after (from the final receipt).

### Sharing and live bill
- **FR-21** The payer must be able to share a bill with friends in Itemize, and by an external link and a QR code.
- **FR-22** A guest must be able to join a bill from the link or QR code by entering only a name, without signing up or installing anything.
- **FR-23** The payer must be able to add a diner by name who is not present.
- **FR-24** Everyone on a bill must see the same bill, updating live as items are claimed, released, shared and covered.
- **FR-25** Everyone on a bill must see who is paying what. The payer must also see unclaimed items and each diner's payment status.
- **FR-26** Only people the payer shares a bill with can see it. Anyone who has the link or QR code can join. The payer can remove anyone from the bill; that person's items are released, and the removal is recorded in the history.

### Paying back
- **FR-27** A user may optionally save payment details for Venmo, Zelle, Cash App, PayPal and Apple Cash, using any account they choose.
- **FR-28** A diner's share screen must show the payer's accepted payment apps and the exact amount owed.
- **FR-29** Tapping a payment app must open it with the payer and amount filled in where that app allows. Where it doesn't, Itemize must show the details to copy.
- **FR-30** A diner must be able to mark **I paid** and choose the app used. This shows to the payer as **Says paid, not confirmed**.
- **FR-31** A diner is marked **Paid** only by the payer confirming **Money received**, or by an automatic confirmation (FR-31a). A diner marked "Says paid" does not count as settled.
- **FR-31a** A payer may optionally connect a Venmo or PayPal account (only where that service allows Itemize to see incoming payments). When a payment arrives that matches a diner's share (the right person and the exact amount), Itemize must mark that diner **Paid** automatically and show which service confirmed it. A payment that doesn't clearly match (a different amount, or an unknown sender) is never auto-confirmed; it is shown to the payer to confirm by hand.
- **FR-31b** The payer can disconnect a payment app at any time. Itemize sees only what it needs to match payments to shares, and never sends money.
- **FR-32** The payer must see, per diner: amount owed, status (Owes / Says paid / Paid), which app, and whether the payment was confirmed by hand or automatically.
- **FR-33** Itemize must never hold, charge or transfer money.

### Record and history
- **FR-34** Every change to a bill (claims, releases, shares, covers, tip changes, payment marks) must be recorded with who made it and when. Everyone on the bill can see this history. No change can be erased.
- **FR-35** Once a diner is marked Paid, their share is locked.
- **FR-36** Users must be able to see their past bills, each bill's status, and what they paid or were paid.

### Accounts and friends
- **FR-37** Users must be able to sign up, sign in and sign out.
- **FR-38** Users must be able to keep a friends list and add friends to a new bill.
- **FR-39** A user's payment details are visible only to people on a bill they're paying, and only the details needed to pay them.

### Accuracy proof (for the showcase)
- **FR-40** There must be a fixed set of real restaurant receipts with the correct answers recorded. Itemize's reading can be scored against it repeatedly.
- **FR-41** The scores (accuracy, how often it asks, how often it was corrected), broken down by line items, quantities, prices, tax, fees and totals, and the method behind them, must be published in a short write-up suitable to share with an evaluator.
- **FR-42** *(Stretch, showcase only.)* Run the same reader on a small set of restaurant **supplier invoices** (units, case sizes, credits), and report honestly what carries over and what doesn't. This is a test, not an Itemize feature.

---

## 6. Non-Goals (first version)

- **Moving money.** Itemize never holds, charges or transfers money.
- **Per-person tips.** Everyone pays the payer's tip percentage.
- **Running balances or IOUs across dinners.** Each bill settles on its own.
- **Non-restaurant bills** (groceries, rent, utilities, trips).
- **Restaurant-side tools** (anything for restaurant staff or owners).
- **Uneven splits of a shared item.** Shared items split evenly among the selected diners.
- **Currencies other than US dollars.**
- **Becoming a business.** Itemize is a personal tool for the owner and friends.

---

## 6a. Constraints

- **Built from scratch.** No code, data or accounts from any other project.
- The receipt reader stays a self-contained piece with a versioned input/output contract, so it can be reused later.

---

## 7. Open Questions (product)

1. **Unclaimed items.** When the payer wants to settle up and items are still unclaimed, what happens? *Proposed:* the payer sees them and either assigns them or takes them on as their own. The bill can't be marked Settled with unclaimed items.
2. **What guests can do.** Can a guest cover someone and see the bill's history? Can a guest later turn into an account and keep the bill? *Proposed:* guests can do everything on that one bill, can't see other bills, and can sign up later and keep it.
3. **Changes after "I paid."** *Proposed:* a diner's share can still change until the payer confirms Money received. Any change after "I paid" is highlighted to both the diner and the payer.
4. **Tip input design.** Percentage or dollar amount, slider or typed. Decide in design; pick whichever is cleanest.
5. **Payer edits after sharing.** If the payer corrects a line after others have claimed, the claimers must see the change. *Proposed:* corrections after sharing are highlighted on the affected items and recorded in the history.
6. **Auto-confirm availability.** If Venmo or PayPal turn out not to let Itemize see a personal account's incoming payments, auto-confirm is dropped for that service, and the payer confirms by hand. (Researched in Presearch.)
