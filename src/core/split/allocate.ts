import { assertCents } from "./cents";

export const LEFTOVER_CENT_RULE =
  "Leftover cents go to the shares with the largest remainders. Ties go to the participant id that sorts first. Even splits give leftover cents to sorted participant ids.";

export function allocateEven(totalCents: number, ids: string[]): Map<string, number> {
  assertCents(totalCents, "totalCents");
  const unique = [...new Set(ids)].sort((a, b) => a.localeCompare(b));
  const shares = new Map<string, number>();
  if (unique.length === 0) {
    return shares;
  }
  const sign = totalCents < 0 ? -1 : 1;
  const abs = Math.abs(totalCents);
  const base = Math.floor(abs / unique.length);
  let leftover = abs - base * unique.length;
  for (const id of unique) {
    const extra = leftover > 0 ? 1 : 0;
    leftover -= extra;
    shares.set(id, sign * (base + extra));
  }
  return shares;
}

export function allocateProportional(
  totalCents: number,
  parts: { id: string; weight: number }[],
): Map<string, number> {
  assertCents(totalCents, "totalCents");
  const shares = new Map<string, number>();
  const merged = new Map<string, number>();
  for (const part of parts) {
    if (!Number.isInteger(part.weight) || part.weight < 0) {
      throw new Error("Allocation weights must be whole non-negative cents");
    }
    merged.set(part.id, (merged.get(part.id) ?? 0) + part.weight);
  }
  const ids = [...merged.keys()].sort((a, b) => a.localeCompare(b));
  for (const id of ids) {
    shares.set(id, 0);
  }
  const weightSum = ids.reduce((sum, id) => sum + (merged.get(id) ?? 0), 0);
  if (ids.length === 0 || weightSum === 0 || totalCents === 0) {
    return shares;
  }

  const sign = totalCents < 0 ? -1 : 1;
  const abs = Math.abs(totalCents);
  const rows = ids.map((id) => {
    const weight = merged.get(id) ?? 0;
    const numerator = abs * weight;
    return {
      id,
      floor: Math.floor(numerator / weightSum),
      remainder: numerator % weightSum,
    };
  });
  let leftover = abs - rows.reduce((sum, row) => sum + row.floor, 0);
  rows.sort((a, b) => b.remainder - a.remainder || a.id.localeCompare(b.id));
  for (const row of rows) {
    const extra = leftover > 0 ? 1 : 0;
    leftover -= extra;
    shares.set(row.id, sign * (row.floor + extra));
  }
  return shares;
}
