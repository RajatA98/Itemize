import { Suspense } from "react";
import { TableApp } from "./table-app";

export default function TablePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense fallback={<main className="px-5 py-10 text-sm text-stone-500">Loading table…</main>}>
      <TableLoader params={params} />
    </Suspense>
  );
}

async function TableLoader({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <TableApp slug={slug} />;
}
