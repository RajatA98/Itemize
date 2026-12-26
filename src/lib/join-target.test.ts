import { describe, expect, it } from "vitest";
import { parseJoinTarget } from "./join-target";

describe("join target parsing", () => {
  it("accepts a pasted table link, path, or raw slug", () => {
    expect(parseJoinTarget("https://itemize.example/t/abcdefghijklmnopqrstuv")).toBe(
      "abcdefghijklmnopqrstuv",
    );
    expect(parseJoinTarget("/t/abcdefghijklmnopqrstuv")).toBe("abcdefghijklmnopqrstuv");
    expect(parseJoinTarget("  abcdefghijklmnopqrstuv  ")).toBe("abcdefghijklmnopqrstuv");
  });

  it("rejects empty or unsafe values", () => {
    expect(parseJoinTarget("")).toBeNull();
    expect(parseJoinTarget("short")).toBeNull();
    expect(parseJoinTarget("https://evil.example/phish")).toBeNull();
  });
});
