import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const FORBIDDEN = [
  "react",
  "next",
  "next/",
  "react-dom",
  "@supabase",
  "node:http",
  "node:https",
];

describe("split calculator stays standalone", () => {
  it("does not import React, Next.js, the DOM, Supabase, or the network", () => {
    const dir = join(process.cwd(), "src/core/split");
    const files = readdirSync(dir).filter(
      (name) => name.endsWith(".ts") && !name.endsWith(".test.ts"),
    );
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const source = readFileSync(join(dir, file), "utf8");
      for (const banned of FORBIDDEN) {
        expect(source.includes(`from "${banned}`)).toBe(false);
        expect(source.includes(`from '${banned}`)).toBe(false);
      }
      expect(source.includes("document.")).toBe(false);
      expect(source.includes("window.")).toBe(false);
      expect(source.includes("fetch(")).toBe(false);
    }
  });
});
