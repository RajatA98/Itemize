export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-8 px-6 py-16">
      <div className="space-y-3">
        <p className="text-sm font-medium tracking-wide text-stone-500 uppercase">
          Itemize
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-stone-950">
          Split the bill to the cent.
        </h1>
        <p className="text-base leading-7 text-stone-600">
          Scan a receipt or start a table, then share a link so everyone can
          claim what they had.
        </p>
      </div>

      <div className="flex flex-col gap-3">
        <button
          type="button"
          className="flex h-14 items-center justify-center rounded-2xl bg-stone-950 px-5 text-base font-medium text-white"
        >
          Scan receipt / Create table
        </button>
        <button
          type="button"
          className="flex h-14 items-center justify-center rounded-2xl border border-stone-300 bg-white px-5 text-base font-medium text-stone-950"
        >
          Join a table
        </button>
      </div>
    </main>
  );
}
