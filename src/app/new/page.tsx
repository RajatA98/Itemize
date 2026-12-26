"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { PasscodeGate } from "@/components/PasscodeGate";
import type { ReceiptReadOutput } from "@/core/reader";
import { formatCents, parseDollarsToCents, centsToInput } from "@/lib/money";
import { shrinkPhoto } from "@/lib/photo";
import {
  autoGratPresent,
  checkDraft,
  draftFromReceipt,
  draftToCreatePayload,
  emptyDraft,
  type DraftCharge,
  type ReceiptDraft,
} from "@/lib/receipt-draft";
import { mergeReceiptReads } from "@/lib/receipt-merge";
import { clearPasscode, readPasscode, writePayerToken } from "@/lib/storage";

function MoneyField({
  label,
  cents,
  onChange,
}: {
  label: string;
  cents: number | null;
  onChange: (cents: number | null) => void;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium text-stone-700">{label}</span>
      <input
        inputMode="decimal"
        defaultValue={centsToInput(cents)}
        onBlur={(event) => onChange(parseDollarsToCents(event.target.value))}
        className="h-11 w-full rounded-xl border border-stone-300 px-3"
      />
    </label>
  );
}

export default function NewBillPage() {
  const router = useRouter();
  const [draft, setDraft] = useState<ReceiptDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [payerName, setPayerName] = useState("");
  const [manualOnly, setManualOnly] = useState(false);
  // Kept in this browser tab only, so the payer can check lines against the photo.
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  useEffect(() => () => photoUrls.forEach((url) => URL.revokeObjectURL(url)), [photoUrls]);
  const check = useMemo(() => (draft ? checkDraft(draft) : null), [draft]);
  const autoGrat = draft ? autoGratPresent(draft) : false;

  async function scanFiles(files: FileList | null) {
    const passcode = readPasscode();
    if (!passcode) {
      setError("Save the friends passcode first.");
      return;
    }
    if (!files || files.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const reads: ReceiptReadOutput[] = [];
      const photos: Blob[] = [];
      for (const file of Array.from(files)) {
        const shrunk = await shrinkPhoto(file);
        photos.push(shrunk);
        const form = new FormData();
        form.set("passcode", passcode);
        form.set("image", shrunk, "receipt.jpg");
        const response = await fetch("/api/scan", { method: "POST", body: form });
        const body = (await response.json()) as {
          error?: string;
          receipt?: ReceiptReadOutput;
        };
        if (response.status === 401) {
          clearPasscode();
          throw new Error("That passcode was rejected. Enter it again.");
        }
        if (body.error === "manual_only") {
          setManualOnly(true);
          setDraft(emptyDraft());
          throw new Error("Scanning is off because no AI key is set. Type the receipt instead.");
        }
        if (!response.ok || !body.receipt) {
          throw new Error(body.error === "quota" ? "Scan limit reached. Try later or type the receipt." : "Could not read that photo.");
        }
        reads.push(body.receipt);
      }
      setDraft(draftFromReceipt(mergeReceiptReads(reads)));
      setPhotoUrls(photos.map((photo) => URL.createObjectURL(photo)));
    } catch (scanError) {
      setError(scanError instanceof Error ? scanError.message : "Scan failed.");
    } finally {
      setBusy(false);
    }
  }

  async function createTable() {
    if (!draft || !check?.ok) return;
    const passcode = readPasscode();
    if (!passcode) {
      setError("Save the friends passcode first.");
      return;
    }
    if (!payerName.trim()) {
      setError("Enter your name as the payer.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const payload = draftToCreatePayload(draft);
      const response = await fetch("/api/bills", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...payload, passcode, payerName: payerName.trim() }),
      });
      const body = (await response.json()) as { slug?: string; payerToken?: string; error?: string };
      if (response.status === 401) {
        clearPasscode();
        throw new Error("That passcode was rejected. Enter it again.");
      }
      if (!response.ok || !body.slug || !body.payerToken) {
        throw new Error("Could not create the table.");
      }
      writePayerToken(body.slug, body.payerToken);
      router.push(`/t/${body.slug}`);
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Could not create the table.");
    } finally {
      setBusy(false);
    }
  }

  function updateCharge(id: string, patch: Partial<DraftCharge>) {
    if (!draft) return;
    setDraft({
      ...draft,
      charges: draft.charges.map((charge) => (charge.id === id ? { ...charge, ...patch } : charge)),
    });
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-5 py-8">
      <div className="flex items-center justify-between">
        <Link href="/" className="text-sm font-medium text-stone-500">
          Back
        </Link>
        <p className="text-sm font-medium tracking-wide text-stone-500 uppercase">New table</p>
      </div>

      <PasscodeGate onReady={() => setError(null)} />

      {!draft ? (
        <section className="space-y-3">
          <h1 className="text-2xl font-semibold tracking-tight">Scan or type the receipt</h1>
          <p className="text-sm leading-6 text-stone-600">
            Cover card digits before you photograph. Long receipts can use more than one photo.
          </p>
          <label className="flex h-14 cursor-pointer items-center justify-center rounded-2xl bg-stone-950 text-base font-medium text-white">
            Scan photo(s)
            <input
              type="file"
              accept="image/*"
              capture="environment"
              multiple
              className="hidden"
              onChange={(event) => scanFiles(event.target.files)}
            />
          </label>
          <button
            type="button"
            onClick={() => setDraft(emptyDraft())}
            className="flex h-14 w-full items-center justify-center rounded-2xl border border-stone-300 bg-white text-base font-medium"
          >
            Type receipt manually
          </button>
          {manualOnly ? (
            <p className="text-sm text-stone-600">Manual entry works with no AI key.</p>
          ) : null}
        </section>
      ) : (
        <section className="space-y-5">
          <h1 className="text-2xl font-semibold tracking-tight">Review the receipt</h1>
          {check ? (
            <div
              className={`rounded-2xl px-4 py-3 text-sm ${
                check.ok ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-950"
              }`}
            >
              {check.ok
                ? photoUrls.length > 0
                  ? "The receipt adds up. Check each item, quantity and price against the photo before you share."
                  : "The receipt adds up. You can create the table."
                : check.messages.join(" ")}
            </div>
          ) : null}

          {photoUrls.length > 0 ? (
            <div className="sticky top-2 z-10 max-h-[40vh] space-y-2 overflow-auto rounded-2xl border border-stone-300 bg-stone-100 p-2 shadow-sm">
              {photoUrls.map((url, index) => (
                // eslint-disable-next-line @next/next/no-img-element -- local blob URL
                <img
                  key={url}
                  src={url}
                  alt={`Receipt photo ${index + 1}`}
                  className="w-full rounded-xl"
                />
              ))}
            </div>
          ) : null}

          <div className="space-y-3">
            {draft.items.map((item, index) => (
              <div
                key={item.id}
                className={`space-y-2 rounded-2xl border p-3 ${
                  !item.confirmed ? "border-amber-400 bg-amber-50" : "border-stone-200 bg-white"
                }`}
              >
                <input
                  value={item.name}
                  onChange={(event) => {
                    const items = [...draft.items];
                    items[index] = { ...item, name: event.target.value, confirmed: true, unsure: false };
                    setDraft({ ...draft, items });
                  }}
                  placeholder="Item name"
                  className="h-11 w-full rounded-xl border border-stone-300 px-3"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    inputMode="numeric"
                    value={item.quantity ?? ""}
                    onChange={(event) => {
                      const quantity = Number(event.target.value);
                      const items = [...draft.items];
                      items[index] = {
                        ...item,
                        quantity: Number.isInteger(quantity) ? quantity : null,
                        confirmed: true,
                        unsure: false,
                      };
                      setDraft({ ...draft, items });
                    }}
                    placeholder="Qty"
                    className="h-11 rounded-xl border border-stone-300 px-3"
                  />
                  <input
                    inputMode="decimal"
                    defaultValue={centsToInput(item.lineTotalCents)}
                    onBlur={(event) => {
                      const items = [...draft.items];
                      items[index] = {
                        ...item,
                        lineTotalCents: parseDollarsToCents(event.target.value),
                        confirmed: true,
                        unsure: false,
                      };
                      setDraft({ ...draft, items });
                    }}
                    placeholder="Price"
                    className="h-11 rounded-xl border border-stone-300 px-3"
                  />
                </div>
                <div className="flex items-center justify-between text-sm">
                  <select
                    value={item.taxCategory ?? ""}
                    onChange={(event) => {
                      const items = [...draft.items];
                      items[index] = {
                        ...item,
                        taxCategory:
                          event.target.value === "food" || event.target.value === "liquor"
                            ? event.target.value
                            : null,
                      };
                      setDraft({ ...draft, items });
                    }}
                    className="h-10 rounded-lg border border-stone-300 px-2"
                  >
                    <option value="">Tax: unassigned</option>
                    <option value="food">Food</option>
                    <option value="liquor">Liquor</option>
                  </select>
                  {!item.confirmed ? (
                    <button
                      type="button"
                      className="font-medium underline"
                      onClick={() => {
                        const items = [...draft.items];
                        items[index] = { ...item, confirmed: true, unsure: false };
                        setDraft({ ...draft, items });
                      }}
                    >
                      Confirm line
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="text-red-700"
                    onClick={() =>
                      setDraft({ ...draft, items: draft.items.filter((row) => row.id !== item.id) })
                    }
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
            <button
              type="button"
              className="text-sm font-medium underline"
              onClick={() =>
                setDraft({
                  ...draft,
                  items: [
                    ...draft.items,
                    {
                      id: `item-${Date.now()}`,
                      name: "",
                      quantity: 1,
                      lineTotalCents: null,
                      unsure: true,
                      confirmed: false,
                      taxCategory: null,
                    },
                  ],
                })
              }
            >
              Add item
            </button>
          </div>

          <div className="space-y-3">
            {draft.charges.map((charge) => (
              <div
                key={charge.id}
                className={`space-y-2 rounded-2xl border p-3 ${
                  !charge.confirmed ? "border-amber-400 bg-amber-50" : "border-stone-200 bg-white"
                }`}
              >
                <p className="text-xs font-medium tracking-wide text-stone-500 uppercase">
                  {charge.kind.replace("_", " ")}
                </p>
                <input
                  value={charge.label}
                  onChange={(event) => updateCharge(charge.id, { label: event.target.value, confirmed: true })}
                  className="h-11 w-full rounded-xl border border-stone-300 px-3"
                />
                <input
                  inputMode="decimal"
                  defaultValue={centsToInput(charge.amountCents)}
                  onBlur={(event) =>
                    updateCharge(charge.id, {
                      amountCents: parseDollarsToCents(event.target.value),
                      confirmed: true,
                      unsure: false,
                    })
                  }
                  className="h-11 w-full rounded-xl border border-stone-300 px-3"
                />
                {charge.kind === "tax" ? (
                  <select
                    value={charge.appliesTo === "item" ? charge.appliesToItemId ?? "item" : charge.appliesTo}
                    onChange={(event) => {
                      const value = event.target.value;
                      if (value === "all" || value === "food" || value === "liquor") {
                        updateCharge(charge.id, {
                          appliesTo: value,
                          appliesToItemId: null,
                          confirmed: true,
                          unsure: false,
                        });
                      } else {
                        updateCharge(charge.id, {
                          appliesTo: "item",
                          appliesToItemId: value,
                          confirmed: true,
                          unsure: false,
                        });
                      }
                    }}
                    className="h-11 w-full rounded-xl border border-stone-300 px-3"
                  >
                    <option value="unknown">Assign tax…</option>
                    <option value="all">All items</option>
                    <option value="food">Food</option>
                    <option value="liquor">Liquor</option>
                    {draft.items.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name || "Item"}
                      </option>
                    ))}
                  </select>
                ) : null}
              </div>
            ))}
            <div className="flex flex-wrap gap-2 text-sm">
              {(
                [
                  ["discount", "Add discount"],
                  ["fee", "Add fee"],
                  ["service_charge", "Add service"],
                  ["tax", "Add tax"],
                  ["auto_grat", "Add auto-grat"],
                ] as const
              ).map(([kind, label]) => (
                <button
                  key={kind}
                  type="button"
                  className="rounded-full border border-stone-300 px-3 py-1"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      charges: [
                        ...draft.charges,
                        {
                          id: `${kind}-${Date.now()}`,
                          kind,
                          label,
                          amountCents: null,
                          unsure: true,
                          confirmed: false,
                          appliesTo: kind === "tax" ? "unknown" : "all",
                          appliesToItemId: null,
                        },
                      ],
                      tipValue: kind === "auto_grat" ? 0 : draft.tipValue,
                    })
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <MoneyField
              label="Subtotal"
              cents={draft.subtotalCents}
              onChange={(subtotalCents) => setDraft({ ...draft, subtotalCents })}
            />
            <MoneyField
              label="Printed total"
              cents={draft.printedTotalCents}
              onChange={(printedTotalCents) => setDraft({ ...draft, printedTotalCents })}
            />
          </div>
          {check && check.totalDiscrepancyCents !== 0 && check.totalDiscrepancyCents !== null ? (
            <button
              type="button"
              className="text-sm font-medium underline"
              onClick={() => setDraft({ ...draft, confirmedTotal: true })}
            >
              Confirm printed total anyway
            </button>
          ) : null}

          <div className="space-y-2 rounded-2xl border border-stone-200 bg-white p-4">
            <p className="text-sm font-medium">Tip</p>
            {autoGrat ? (
              <p className="text-sm text-amber-900">
                Automatic gratuity is already on this receipt. Extra tip starts at $0.
              </p>
            ) : null}
            <div className="flex gap-2">
              <button
                type="button"
                className={`h-10 flex-1 rounded-xl ${draft.tipType === "percent" ? "bg-stone-950 text-white" : "border border-stone-300"}`}
                onClick={() => setDraft({ ...draft, tipType: "percent" })}
              >
                Percent
              </button>
              <button
                type="button"
                className={`h-10 flex-1 rounded-xl ${draft.tipType === "cents" ? "bg-stone-950 text-white" : "border border-stone-300"}`}
                onClick={() => setDraft({ ...draft, tipType: "cents" })}
              >
                Dollars
              </button>
            </div>
            <input
              inputMode="decimal"
              value={draft.tipType === "percent" ? String(draft.tipValue) : centsToInput(draft.tipValue)}
              onChange={(event) => {
                if (draft.tipType === "percent") {
                  const percent = Number(event.target.value);
                  setDraft({ ...draft, tipValue: Number.isFinite(percent) ? Math.max(0, Math.round(percent)) : 0 });
                } else {
                  setDraft({ ...draft, tipValue: parseDollarsToCents(event.target.value) ?? 0 });
                }
              }}
              className="h-11 w-full rounded-xl border border-stone-300 px-3"
            />
            {draft.tipType === "cents" && draft.subtotalCents ? (
              <p className="text-sm text-stone-500">
                {((draft.tipValue / draft.subtotalCents) * 100).toFixed(1)}% of the subtotal
              </p>
            ) : null}
          </div>

          <label className="block space-y-1">
            <span className="text-sm font-medium">Your name (payer)</span>
            <input
              value={payerName}
              onChange={(event) => setPayerName(event.target.value)}
              className="h-12 w-full rounded-xl border border-stone-300 px-3"
            />
          </label>

          <button
            type="button"
            disabled={!check?.ok || busy}
            onClick={createTable}
            className="flex h-14 w-full items-center justify-center rounded-2xl bg-stone-950 text-base font-medium text-white disabled:bg-stone-300"
          >
            Create & share table
          </button>
          <button
            type="button"
            className="text-sm underline"
            onClick={() => {
              setDraft(null);
              setPhotoUrls([]);
            }}
          >
            Start over
          </button>
        </section>
      )}

      {busy ? <p className="text-sm text-stone-500">Working…</p> : null}
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {draft?.printedTotalCents !== null && draft?.printedTotalCents !== undefined ? (
        <p className="sr-only">{formatCents(draft.printedTotalCents)}</p>
      ) : null}
    </main>
  );
}
