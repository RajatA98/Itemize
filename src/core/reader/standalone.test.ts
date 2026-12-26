import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("receipt reader stays standalone", () => {
  it("does not import React, Next.js UI, or Supabase", () => {
    const dir = join(process.cwd(), "src/core/reader");
    const files = readdirSync(dir).filter(
      (name) => name.endsWith(".ts") && !name.endsWith(".test.ts"),
    );
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const source = readFileSync(join(dir, file), "utf8");
      expect(source.includes('from "react"')).toBe(false);
      expect(source.includes('from "next')).toBe(false);
      expect(source.includes("@supabase")).toBe(false);
    }
  });
});
