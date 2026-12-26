"use client";

import QRCode from "qrcode";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { calculateSplit, SplitError, type SplitResult } from "@/core/split";
import { formatCents, parseDollarsToCents } from "@/lib/money";
import { formatBillEvent } from "@/lib/history";
import { fetchBill, subscribeToBill } from "@/lib/live-bill";
import { mapGetBillToSplitInput } from "@/lib/supabase/map-bill";
import {
  addParticipant,
  claimItem,
  coverParticipant,
  expandItem,
  joinBill,
  leaveItem,
  removeParticipant,
  editCharges,
  editItems,
  setTip,
  uncoverParticipant,
} from "@/lib/supabase/rpc";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import type { GetBillResult, ItemRow } from "@/lib/supabase/database.types";
import {
  readParticipant,
  readPayerToken,
  subscribeSession,
  writeParticipant,
} from "@/lib/storage";

type Tab = "split" | "owed" | "history";

function claimableItems(bill: GetBillResult): ItemRow[] {
  const parents = new Set(
    bill.items.map((item) => item.parent_item_id).filter((id): id is string => Boolean(id)),
  );
  return bill.items.filter((item) => !parents.has(item.id) && item.kind !== "discount");
}

export function TableApp({ slug }: { slug: string }) {
  const [bill, setBill] = useState<GetBillResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("split");
  const [joinName, setJoinName] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const payerToken = useSyncExternalStore(
    subscribeSession,
    () => readPayerToken(slug),
    () => null,
  );
  const participant = useSyncExternalStore(
    subscribeSession,
    () => readParticipant(slug),
    () => null,
  );
  const participantToken = participant?.participantToken ?? null;
  const [claimForId, setClaimForId] = useState<string | null>(null);
  const [shareItemId, setShareItemId] = useState<string | null>(null);
  const [expandedPerson, setExpandedPerson] = useState<string | null>(null);
  const [absentName, setAbsentName] = useState("");
  const [tipDraft, setTipDraft] = useState("");

  const refresh = useCallback(async () => {
    try {
      const next = await fetchBill(slug);
      setBill((current) => {
        if (current && next.bill.version < current.bill.version) return current;
        return next;
      });
      setTipDraft(
        next.bill.tip_type === "percent"
          ? String(next.bill.tip_value)
          : (next.bill.tip_value / 100).toFixed(2),
      );
      setError(null);
    } catch (refreshError) {
      setError(refreshError instanceof Error ? refreshError.message : "Could not load this table.");
    }
  }, [slug]);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      void fetchBill(slug)
        .then((next) => {
          if (cancelled) return;
          setBill((current) => {
            if (current && next.bill.version < current.bill.version) return current;
            return next;
          });
          setTipDraft(
            next.bill.tip_type === "percent"
              ? String(next.bill.tip_value)
              : (next.bill.tip_value / 100).toFixed(2),
          );
          setError(null);
        })
        .catch((refreshError: unknown) => {
          if (cancelled) return;
          setError(refreshError instanceof Error ? refreshError.message : "Could not load this table.");
        });
    };
    load();
    const unsubscribe = subscribeToBill(slug, load);
    const poll = window.setInterval(load, 12_000);
    window.addEventListener("focus", load);
    document.addEventListener("visibilitychange", load);
    return () => {
      cancelled = true;
      unsubscribe();
      window.clearInterval(poll);
      window.removeEventListener("focus", load);
      document.removeEventListener("visibilitychange", load);
    };
  }, [slug]);

  const selfId = payerToken
    ? (bill?.participants.find((person) => person.is_payer && person.removed_at === null)?.id ?? null)
    : (participant?.participantId ?? null);

  const splitState = useMemo(() => {
    if (!bill) return { split: null as SplitResult | null, splitError: null as string | null };
    try {
      return { split: calculateSplit(mapGetBillToSplitInput(bill)), splitError: null };
    } catch (caught) {
      return {
        split: null,
        splitError: caught instanceof SplitError ? caught.message : "Could not calculate the split.",
      };
    }
  }, [bill]);
  const split = splitState.split;

  const people = bill?.participants.filter((person) => person.removed_at === null) ?? [];
  const items = bill ? claimableItems(bill) : [];
  const itemNames = Object.fromEntries((bill?.items ?? []).map((item) => [item.id, item.name]));
  const shareUrl = typeof window === "undefined" ? "" : `${window.location.origin}/t/${slug}`;
  const joined = Boolean(payerToken || participantToken);
  const actor = {
    slug,
    participantToken,
    payerToken,
  };

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
      await refresh();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "That action failed.");
    }
  }

  async function onJoin() {
    if (!joinName.trim()) return;
    const client = createBrowserSupabaseClient();
    const result = await joinBill(client, slug, joinName.trim());
    writeParticipant(slug, {
      participantId: result.participant_id,
      participantToken: result.participant_token,
    });
    await refresh();
  }

  async function openShare() {
    setShareOpen(true);
    const svg = await QRCode.toString(shareUrl, { type: "svg", margin: 1, width: 220 });
    setQrSvg(svg);
  }

  if (!joined) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-5 py-10">
        <h1 className="text-2xl font-semibold">Join this table</h1>
        <p className="text-sm text-stone-600">Enter your name. No passcode needed.</p>
        {people.length > 0 ? (
          <div className="rounded-2xl border border-stone-200 bg-white p-4 text-sm">
            <p className="font-medium">Already at the table</p>
            <p className="mt-1 text-stone-600">{people.map((person) => person.name).join(", ")}</p>
          </div>
        ) : null}
        <input
          value={joinName}
          onChange={(event) => setJoinName(event.target.value)}
          placeholder="Your name"
          className="h-12 rounded-xl border border-stone-300 px-3"
        />
        <button
          type="button"
          onClick={() => void onJoin()}
          className="flex h-12 items-center justify-center rounded-xl bg-stone-950 font-medium text-white"
        >
          Join
        </button>
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 py-6 pb-24">
      <header className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium tracking-wide text-stone-500 uppercase">Table</p>
          <h1 className="text-xl font-semibold">Split live</h1>
        </div>
        <button
          type="button"
          onClick={() => void openShare()}
          className="h-11 rounded-xl bg-stone-950 px-4 text-sm font-medium text-white"
        >
          Share
        </button>
      </header>

      {split?.incomplete ? (
        <div className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Unclaimed items: {split.unclaimedItems.map((item) => item.name).join(", ")}. Totals stay
          incomplete until every item is claimed.
        </div>
      ) : null}

      <div className="grid grid-cols-3 gap-2">
        {(
          [
            ["split", "Split"],
            ["owed", "Who owes"],
            ["history", "History"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`h-10 rounded-xl text-sm font-medium ${
              tab === id ? "bg-stone-950 text-white" : "border border-stone-300 bg-white"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "split" ? (
        <section className="space-y-3">
          {payerToken ? (
            <div className="space-y-2 rounded-2xl border border-stone-200 bg-white p-3">
              <p className="text-sm font-medium">Payer controls</p>
              <div className="flex gap-2">
                <input
                  value={absentName}
                  onChange={(event) => setAbsentName(event.target.value)}
                  placeholder="Add absent diner"
                  className="h-11 flex-1 rounded-xl border border-stone-300 px-3"
                />
                <button
                  type="button"
                  className="rounded-xl bg-stone-950 px-3 text-sm text-white"
                  onClick={() =>
                    void run(async () => {
                      const client = createBrowserSupabaseClient();
                      await addParticipant(client, slug, payerToken, absentName.trim());
                      setAbsentName("");
                    })
                  }
                >
                  Add
                </button>
              </div>
              <div className="flex gap-2">
                <select
                  className="h-11 flex-1 rounded-xl border border-stone-300 px-2"
                  value={bill?.bill.tip_type}
                  onChange={(event) => {
                    if (!bill) return;
                    setBill({
                      ...bill,
                      bill: {
                        ...bill.bill,
                        tip_type: event.target.value === "cents" ? "cents" : "percent",
                      },
                    });
                  }}
                >
                  <option value="percent">Tip %</option>
                  <option value="cents">Tip $</option>
                </select>
                <input
                  value={tipDraft}
                  onChange={(event) => setTipDraft(event.target.value)}
                  className="h-11 w-24 rounded-xl border border-stone-300 px-2"
                />
                <button
                  type="button"
                  className="rounded-xl border border-stone-300 px-3 text-sm"
                  onClick={() =>
                    void run(async () => {
                      if (!bill) return;
                      const client = createBrowserSupabaseClient();
                      const value =
                        bill.bill.tip_type === "percent"
                          ? Math.max(0, Math.round(Number(tipDraft) || 0))
                          : (parseDollarsToCents(tipDraft) ?? 0);
                      await setTip(client, slug, payerToken, bill.bill.tip_type, value);
                    })
                  }
                >
                  Save tip
                </button>
              </div>
              {bill && bill.bill.auto_grat_cents > 0 ? (
                <p className="text-sm text-amber-900">
                  Auto-grat of {formatCents(bill.bill.auto_grat_cents)} is already on the bill.
                </p>
              ) : null}
              <button
                type="button"
                className="text-sm font-medium underline"
                onClick={() =>
                  void run(async () => {
                    if (!bill) return;
                    const client = createBrowserSupabaseClient();
                    await editItems(
                      client,
                      slug,
                      payerToken,
                      bill.items
                        .filter((item) => !item.parent_item_id)
                        .map((item) => ({
                          name: item.name,
                          quantity: item.quantity,
                          line_total_cents: item.line_total_cents,
                          kind: item.kind,
                          tax_category: item.tax_category,
                          confirmed_by_payer: true,
                          position: item.position,
                        })),
                    );
                    await editCharges(
                      client,
                      slug,
                      payerToken,
                      bill.charges.map((charge) => ({
                        kind: charge.kind,
                        label: charge.label,
                        amount_cents: charge.amount_cents,
                        applies_to: charge.applies_to,
                        applies_to_item_id: charge.applies_to_item_id,
                      })),
                    );
                  })
                }
              >
                Save item and charge edits
              </button>
            </div>
          ) : null}

          {items.map((item) => {
            const claims = (bill?.claims ?? []).filter((claim) => claim.item_id === item.id);
            const mine = selfId ? claims.some((claim) => claim.participant_id === selfId) : false;
            const edited = bill?.events.some((event) => event.type === "items_edited") && item.confirmed_by_payer;
            return (
              <article
                key={item.id}
                className={`rounded-2xl border p-3 ${edited ? "border-sky-300 bg-sky-50" : "border-stone-200 bg-white"}`}
              >
                <button
                  type="button"
                  className="flex w-full items-start justify-between gap-3 text-left"
                  onClick={() =>
                    void run(async () => {
                      const client = createBrowserSupabaseClient();
                      const target = claimForId ?? selfId;
                      if (!target) return;
                      if (mine && target === selfId) {
                        await leaveItem(client, { ...actor, itemId: item.id, participantId: target });
                      } else {
                        await claimItem(client, { ...actor, itemId: item.id, participantId: target });
                      }
                    })
                  }
                >
                  <div>
                    <p className="font-medium">
                      {item.quantity > 1 ? `${item.quantity} × ` : ""}
                      {item.name}
                    </p>
                    <p className="text-sm text-stone-500">
                      {claims.length === 0
                        ? "Unclaimed"
                        : claims
                            .map((claim) => people.find((person) => person.id === claim.participant_id)?.name)
                            .filter(Boolean)
                            .join(", ")}
                    </p>
                  </div>
                  <p className="font-medium">{formatCents(item.line_total_cents)}</p>
                </button>
                {payerToken ? (
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <input
                      defaultValue={item.name}
                      className="h-10 rounded-lg border border-stone-300 px-2 text-sm"
                      onBlur={(event) => {
                        const name = event.target.value;
                        setBill((current) =>
                          current
                            ? {
                                ...current,
                                items: current.items.map((row) =>
                                  row.id === item.id ? { ...row, name } : row,
                                ),
                              }
                            : current,
                        );
                      }}
                    />
                    <input
                      defaultValue={(item.line_total_cents / 100).toFixed(2)}
                      className="h-10 rounded-lg border border-stone-300 px-2 text-sm"
                      onBlur={(event) => {
                        const cents = parseDollarsToCents(event.target.value);
                        if (cents === null) return;
                        setBill((current) =>
                          current
                            ? {
                                ...current,
                                items: current.items.map((row) =>
                                  row.id === item.id ? { ...row, line_total_cents: cents } : row,
                                ),
                              }
                            : current,
                        );
                      }}
                    />
                  </div>
                ) : null}
                <div className="mt-2 flex flex-wrap gap-2 text-sm">
                  {item.quantity > 1 && !item.parent_item_id ? (
                    <button
                      type="button"
                      className="rounded-full border border-stone-300 px-3 py-1"
                      onClick={() =>
                        void run(async () => {
                          const client = createBrowserSupabaseClient();
                          await expandItem(client, { ...actor, itemId: item.id });
                        })
                      }
                    >
                      Expand
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="rounded-full border border-stone-300 px-3 py-1"
                    onClick={() =>
                      void run(async () => {
                        const client = createBrowserSupabaseClient();
                        await claimItem(client, {
                          ...actor,
                          itemId: item.id,
                          participantId: claimForId ?? selfId,
                        });
                      })
                    }
                  >
                    Share with {people.find((person) => person.id === (claimForId ?? selfId))?.name ?? "me"}
                  </button>
                  {payerToken ? (
                    <button
                      type="button"
                      className="rounded-full border border-stone-300 px-3 py-1"
                      onClick={() => setShareItemId(item.id)}
                    >
                      Claim for…
                    </button>
                  ) : null}
                </div>
              </article>
            );
          })}

          <div className="space-y-2 rounded-2xl border border-stone-200 bg-white p-3">
            <p className="text-sm font-medium">Cover someone</p>
            {people
              .filter((person) => person.id !== selfId)
              .map((person) => {
                const covering = bill?.covers.some(
                  (cover) => cover.coverer_id === selfId && cover.covered_id === person.id,
                );
                const coveredBy = (bill?.covers ?? [])
                  .filter((cover) => cover.covered_id === person.id)
                  .map((cover) => people.find((row) => row.id === cover.coverer_id)?.name)
                  .filter(Boolean);
                return (
                  <div key={person.id} className="flex items-center justify-between gap-2 text-sm">
                    <div>
                      <p>{person.name}</p>
                      {coveredBy.length > 0 ? (
                        <p className="text-stone-500">Covered by {coveredBy.join(", ")}</p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      className="rounded-full border border-stone-300 px-3 py-1"
                      onClick={() =>
                        void run(async () => {
                          const client = createBrowserSupabaseClient();
                          if (covering) {
                            await uncoverParticipant(client, { ...actor, coveredId: person.id });
                          } else {
                            await coverParticipant(client, { ...actor, coveredId: person.id });
                          }
                        })
                      }
                    >
                      {covering ? "Stop covering" : "Cover"}
                    </button>
                  </div>
                );
              })}
          </div>

          {payerToken ? (
            <div className="space-y-2">
              <p className="text-sm font-medium">Claim for a name-only diner</p>
              <select
                value={claimForId ?? ""}
                onChange={(event) => setClaimForId(event.target.value || null)}
                className="h-11 w-full rounded-xl border border-stone-300 px-3"
              >
                <option value="">Myself</option>
                {people
                  .filter((person) => person.added_by_payer)
                  .map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
              </select>
              {people
                .filter((person) => !person.is_payer)
                .map((person) => (
                  <button
                    key={person.id}
                    type="button"
                    className="block text-sm text-red-700"
                    onClick={() =>
                      void run(async () => {
                        const client = createBrowserSupabaseClient();
                        await removeParticipant(client, slug, payerToken, person.id);
                      })
                    }
                  >
                    Remove {person.name}
                  </button>
                ))}
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-sm font-medium">Claim for someone you cover</p>
              <select
                value={claimForId ?? ""}
                onChange={(event) => setClaimForId(event.target.value || null)}
                className="h-11 w-full rounded-xl border border-stone-300 px-3"
              >
                <option value="">Myself</option>
                {people
                  .filter((person) =>
                    bill?.covers.some(
                      (cover) => cover.coverer_id === selfId && cover.covered_id === person.id,
                    ),
                  )
                  .map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
              </select>
            </div>
          )}
        </section>
      ) : null}

      {tab === "owed" && split ? (
        <section className="space-y-3">
          {split.people.map((person) => (
            <article key={person.participantId} className="rounded-2xl border border-stone-200 bg-white p-3">
              <button
                type="button"
                className="flex w-full items-center justify-between text-left"
                onClick={() =>
                  setExpandedPerson((current) =>
                    current === person.participantId ? null : person.participantId,
                  )
                }
              >
                <span className="font-medium">{person.name}</span>
                <span>
                  {split.incomplete ? "Incomplete · " : ""}
                  {formatCents(person.totalOwedCents)}
                </span>
              </button>
              {expandedPerson === person.participantId ? (
                <div className="mt-3 space-y-1 text-sm text-stone-600">
                  {person.items.map((item) => (
                    <p key={item.itemId}>
                      {item.name}: {formatCents(item.amountCents)}
                    </p>
                  ))}
                  {person.discounts.map((row) => (
                    <p key={row.chargeId}>
                      {row.label}: -{formatCents(row.amountCents)}
                    </p>
                  ))}
                  {person.taxLines.map((row) => (
                    <p key={row.chargeId}>
                      {row.label}: {formatCents(row.amountCents)}
                    </p>
                  ))}
                  {person.fees.map((row) => (
                    <p key={row.chargeId}>
                      {row.label}: {formatCents(row.amountCents)}
                    </p>
                  ))}
                  <p>Tip: {formatCents(person.tipCents)}</p>
                  {person.covers.map((cover) => (
                    <p key={cover.participantId}>
                      Covering {people.find((row) => row.id === cover.participantId)?.name}:{" "}
                      {formatCents(cover.amountCents)}
                    </p>
                  ))}
                  {person.coveredBy.length > 0 ? <p>Covered, owes $0.00</p> : null}
                  <p className="text-stone-500">{split.leftoverCentRule}</p>
                </div>
              ) : null}
            </article>
          ))}
          <p className="text-sm text-stone-600">
            Bill total {formatCents(split.billTotalCents)}. Sum of shares{" "}
            {formatCents(split.people.reduce((sum, person) => sum + person.totalOwedCents, 0))}
            {split.people.reduce((sum, person) => sum + person.totalOwedCents, 0) === split.billTotalCents
              ? " — matches."
              : " — does not match yet."}
          </p>
        </section>
      ) : null}

      {tab === "history" && bill ? (
        <section className="space-y-2">
          {bill.events.map((event) => (
            <article key={event.id} className="rounded-2xl border border-stone-200 bg-white px-3 py-2 text-sm">
              <p>{formatBillEvent(event, bill.participants, itemNames)}</p>
              <p className="text-stone-500">{new Date(event.created_at).toLocaleString()}</p>
            </article>
          ))}
        </section>
      ) : null}

      {shareItemId ? (
        <div className="fixed inset-0 z-20 flex items-end bg-black/40 p-4">
          <div className="w-full rounded-2xl bg-white p-4">
            <p className="mb-3 font-medium">Share with</p>
            {people.map((person) => (
              <button
                key={person.id}
                type="button"
                className="flex h-11 w-full items-center text-left"
                onClick={() =>
                  void run(async () => {
                    const client = createBrowserSupabaseClient();
                    await claimItem(client, {
                      ...actor,
                      itemId: shareItemId,
                      participantId: person.id,
                    });
                    setShareItemId(null);
                  })
                }
              >
                {person.name}
              </button>
            ))}
            <button type="button" className="mt-2 text-sm underline" onClick={() => setShareItemId(null)}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {shareOpen ? (
        <div className="fixed inset-0 z-20 flex items-end bg-black/40 p-4">
          <div className="w-full space-y-3 rounded-2xl bg-white p-4">
            <p className="font-medium">Share this table</p>
            <p className="break-all text-sm text-stone-600">{shareUrl}</p>
            {qrSvg ? <div className="flex justify-center" dangerouslySetInnerHTML={{ __html: qrSvg }} /> : null}
            <button
              type="button"
              className="flex h-12 w-full items-center justify-center rounded-xl bg-stone-950 text-white"
              onClick={async () => {
                await navigator.clipboard.writeText(shareUrl);
                setCopied(true);
              }}
            >
              {copied ? "Copied" : "Copy link"}
            </button>
            <button type="button" className="w-full text-sm underline" onClick={() => setShareOpen(false)}>
              Close
            </button>
          </div>
        </div>
      ) : null}

      {splitState.splitError ? <p className="text-sm text-red-700">{splitState.splitError}</p> : null}
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
    </main>
  );
}
