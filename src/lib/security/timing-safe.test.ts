import { describe, expect, it } from "vitest";
import { timingSafeEqualString } from "./timing-safe";

describe("timing-safe string compare", () => {
  it("accepts equal secrets and rejects different ones without leaking length", () => {
    expect(timingSafeEqualString("friends-pass", "friends-pass")).toBe(true);
    expect(timingSafeEqualString("friends-pass", "friends-fail")).toBe(false);
    expect(timingSafeEqualString("short", "much-longer-secret")).toBe(false);
    expect(timingSafeEqualString("", "secret")).toBe(false);
  });
});
