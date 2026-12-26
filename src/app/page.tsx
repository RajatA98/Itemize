"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { parseJoinTarget } from "@/lib/join-target";

export default function Home() {
  const router = useRouter();
  const [joinValue, setJoinValue] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [showJoin, setShowJoin] = useState(false);

  function onJoin(event: FormEvent) {
    event.preventDefault();
    const slug = parseJoinTarget(joinValue);
    if (!slug) {
      setJoinError("Paste a table link or the table code.");
      return;
    }
    router.push(`/t/${slug}`);
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-8 px-6 py-16">
      <div className="space-y-3">
        <p className="text-sm font-medium tracking-wide text-stone-500 uppercase">Itemize</p>
        <h1 className="text-3xl font-semibold tracking-tight text-stone-950">
          Split the bill to the cent.
        </h1>
        <p className="text-base leading-7 text-stone-600">
          Scan a receipt or start a table, then share a link so everyone can claim what they had.
        </p>
      </div>

      <div className="flex flex-col gap-3">
        <Link
          href="/new"
          className="flex h-14 items-center justify-center rounded-2xl bg-stone-950 px-5 text-base font-medium text-white"
        >
          Scan receipt / Create table
        </Link>
        <button
          type="button"
          onClick={() => setShowJoin(true)}
          className="flex h-14 items-center justify-center rounded-2xl border border-stone-300 bg-white px-5 text-base font-medium text-stone-950"
        >
          Join a table
        </button>
      </div>

      {showJoin ? (
        <form onSubmit={onJoin} className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4">
          <label className="block text-sm font-medium text-stone-700" htmlFor="join-target">
            Table link or code
          </label>
          <input
            id="join-target"
            value={joinValue}
            onChange={(event) => {
              setJoinValue(event.target.value);
              setJoinError(null);
            }}
            placeholder="Paste the link or table code"
            className="h-12 w-full rounded-xl border border-stone-300 px-3 text-base"
            autoCapitalize="off"
            autoCorrect="off"
          />
          {joinError ? <p className="text-sm text-red-700">{joinError}</p> : null}
          <button
            type="submit"
            className="flex h-12 w-full items-center justify-center rounded-xl bg-stone-950 text-base font-medium text-white"
          >
            Open table
          </button>
        </form>
      ) : null}
    </main>
  );
}
