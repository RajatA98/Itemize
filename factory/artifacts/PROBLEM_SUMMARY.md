# Problem Summary — Itemize

Status: Complete
Last Updated: 2026-11-30

## What we're building

Itemize turns a restaurant receipt into a shared, itemized bill that a group can split fairly and settle up on. One person pays the restaurant, scans the receipt, and shares the bill with the table. Everyone claims what they ate, chooses whom they're covering, and pays the payer back through the payment app they already use (Venmo, Zelle, Cash App, PayPal).

## Why

Two reasons, by design:

1. **A real tool the founder wants** for splitting restaurant bills with friends.
2. **A showcase** of accurate document reading: read every line correctly, and refuse to guess when the numbers don't add up.

Itemize should make scanning feel smooth and trustworthy. Its receipt reader should be a self-contained piece.

## The problem

- Splitting a restaurant bill by item is tedious and error-prone: shared plates, people who didn't eat certain dishes, people covering someone else, tax and tip spread unevenly.
- Existing split apps (Apple Wallet's iOS 27 Split Bill with Apple Cash, Splitwise Itemize, Venmo, Splitr, Splitty, Tab, Fairshare\*s and others) already do "scan → claim by link → pay." None of them advertise proving their reading is accurate, check that the lines add up to the printed total, or support Zelle.
- When a scan is wrong, people either don't notice (someone overpays) or lose trust in the app.

## Who it's for

- **The payer:** the person who put the bill on their card and wants to be paid back accurately without chasing anyone.
- **The table:** friends, couples or mixed groups who want to pay exactly their fair share.
- **A secondary audience:** people evaluating how accurate the document reading is.

## How it works (product view)

1. **Payer scans the receipt.** Itemize reads every line item plus tax, tip, discounts, and any **fees, service charges or automatic gratuity**, detecting each one from the receipt itself. The payer is also a diner, with their own items and share.
2. **Never silently wrong.** Itemize highlights lines it's unsure about and asks. It checks that the lines plus tax, fees and tip equal the printed total. If they don't, it shows the payer exactly what disagrees instead of guessing.
3. **Payer shares the bill** inside the app with friends, or through an external share link or QR code. Someone without the app can **join the table as a guest by typing their name**. The payer can also add someone by name who isn't present (e.g. the birthday person).
4. **Everyone sees the same live bill** as people claim items.
5. **Fair splits:**
   - Claim your own items. A line like "3 × Beer" can be expanded into individual beers. Every item stays joinable: it shows who selected it, and others tap "Share with [name]" to split it. (Changed 2026-11-30 from "greyed out once claimed".)
   - **Split an item among selected people.** Example: a non-veg appetizer in a group of five is split among the three who ate it, and the two vegetarians pay nothing toward it.
   - **Covering:** one person covers another (e.g. one partner pays for the other in a mixed group), or several people cover one person (e.g. the birthday person). The covered person's share moves to whoever chose to cover them, divided among them if there are several.
   - **Tax** is taken from the bill itself: Itemize works out the rate from the printed tax and subtotal, and each person pays that rate on their own items.
   - **Fees, service charges and automatic gratuity** detected on the receipt are split in proportion to what each person ordered. If an automatic gratuity is already included, Itemize says so, so nobody tips twice.
   - **Tip:** the payer sets the tip, either as a percentage or a dollar amount, whichever is cleaner in the design. A dollar amount is turned into a percentage (a $20 tip on a $100 bill = 20%). Everyone pays that same tip percentage on their own items.
   - **Split before or after paying.** The table can split while waiting for the card to come back, from the itemized check before tip, or afterward from the final receipt.
   - Shares are exact to the cent and always add up to the bill total.
6. **Paid back easily:**
   - **Connecting payment apps is optional.** Each person can save their own Venmo, Zelle, Cash App or PayPal details (whichever they use; any account they choose, not only one tied to their sign-up email). The payer's saved details are what the others pay to.
   - Each person sees their share and where it goes, e.g. "$41.20 → pay Alex on Venmo or Zelle." They pay in their own payment app; Itemize never touches the money.
   - Everyone sees who is paying what.
   - **Paying is confirmed in two steps:** the friend taps "I paid" (and which app), and it shows on the payer's screen as "says paid." **Only the payer's "money received" confirmation marks someone as paid.** Until the payer confirms, the friend stays "says paid, not confirmed" and does not count as settled.
   - The **payer** also sees the incoming side: who has paid, how much, by which app, who is waiting for confirmation, and who is still outstanding.
7. **A permanent record:** a share, once recorded, can't be quietly edited.

## Accounts and memory

- Itemize users have accounts. Guests can join a table from a link or QR code by typing their name, without the app.
- Between dinners, Itemize remembers **saved payment details**, a **friends list** ("add the usual group") and **past bills**.

## Success criteria

1. **Accuracy proven:** a measured score on a set of real receipts. It never silently gets the total wrong.
2. **Real dinner works:** used at an actual group dinner, where everyone claims, covers and pays back without confusion.
3. **Shows well:** a demo and write-up showing the reader, the mismatch check and the accuracy score.
4. **Scan feels smooth:** clearly not clunky.

## Constraints

- No deadline.
- Solo founder build.
- The receipt reader should stay self-contained so it can be reused in another product later.
- Built from scratch, with no code or accounts from any other project.

## Non-goals (first version)

- **Per-person tips.** Everyone pays the payer's tip percentage. Considered and dropped on 2026-11-30.
- **Moving money.** Itemize never holds, charges or transfers money. It only sends people to their payment app.
- **Running balances / IOU tracking across dinners.** Focus on restaurants, not Splitwise-style expense tracking.
- **Non-restaurant bills** (groceries, rent, utilities, trips).
- **Restaurant-side tools** (anything for restaurant staff or owners).

## Open questions

- [for Presearch] Phone app, website, or both? And how do guests join from a link or QR code without installing anything?
- [for Presearch] How the receipt is read (which reading approach and models), and how to make it accurate on messy, faded, long or handwritten-tip receipts.
- [for Presearch] How to measure and publish accuracy: building a set of real receipts to test against, and how to score it.
- [for Presearch] Whether Venmo, Zelle, Cash App and PayPal each allow opening the app with the recipient and amount filled in. (Zelle may not.)
- [for Presearch] How everyone sees the bill update live.
- [for Presearch] Whether to use the stack named in the README (TypeScript, Next.js, Node, Supabase, a vision LLM) or something else.
- [for Presearch] How to keep the receipt reader separable for reuse elsewhere.
- [for Presearch] How the permanent, uneditable record is kept.
- Product: what a guest can do (can a guest cover someone? see past bills?), and whether a guest can later turn into an account holder.
- Product: the exact tip-entry design (percentage or dollar amount; slider or typed) is left to the design step. Pick whichever is cleanest.
- Product: what happens to items nobody claims. Do they fall to the payer, or block settling up?
- Product: can a share still change after someone taps "I paid"? (Proposed: changes are visible to everyone, and a share locks once paid.)
- Product: when splitting after paying and the receipt shows the tip the payer wrote, does the tip start at that amount? (Proposed: yes, and the payer can change it.)
