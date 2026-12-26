"use client";

import { FormEvent, useState, useSyncExternalStore } from "react";
import { clearPasscode, readPasscode, writePasscode } from "@/lib/storage";

function subscribe(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener("itemize-passcode", onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener("itemize-passcode", onStoreChange);
  };
}

function notifyPasscodeChanged() {
  window.dispatchEvent(new Event("itemize-passcode"));
}

export function PasscodeGate({
  onReady,
}: {
  onReady: (passcode: string) => void;
}) {
  const saved = useSyncExternalStore(subscribe, readPasscode, () => null);
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (saved) {
    return (
      <div className="flex items-center justify-between rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm">
        <span>Friends passcode saved on this device.</span>
        <button
          type="button"
          className="font-medium text-stone-950 underline"
          onClick={() => {
            clearPasscode();
            notifyPasscodeChanged();
          }}
        >
          Change
        </button>
      </div>
    );
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!passcode.trim()) {
      setError("Enter the friends passcode.");
      return;
    }
    writePasscode(passcode.trim());
    notifyPasscodeChanged();
    onReady(passcode.trim());
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4">
      <label className="block text-sm font-medium text-stone-700" htmlFor="friends-passcode">
        Friends passcode
      </label>
      <input
        id="friends-passcode"
        type="password"
        value={passcode}
        onChange={(event) => {
          setPasscode(event.target.value);
          setError(null);
        }}
        className="h-12 w-full rounded-xl border border-stone-300 px-3 text-base"
        autoComplete="off"
      />
      <p className="text-sm text-stone-500">
        Needed to scan or create a table. Joining a shared link does not need it.
      </p>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      <button
        type="submit"
        className="flex h-12 w-full items-center justify-center rounded-xl bg-stone-950 text-base font-medium text-white"
      >
        Save passcode
      </button>
    </form>
  );
}
