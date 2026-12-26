export function isCents(value: number): boolean {
  return Number.isInteger(value) && Number.isFinite(value);
}

export function assertCents(value: number, label: string): void {
  if (!isCents(value)) {
    throw new Error(`${label} must be whole cents, never floating-point dollars`);
  }
}
