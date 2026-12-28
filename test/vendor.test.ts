import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import manifest from "../vendor/t3code/MANIFEST.json" with { type: "json" };

const files = Object.entries(manifest.files as Record<string, { upstream: string; vendored: string }>);

describe("本家から写したコード", () => {
  it.each(files)("%s は写したときのまま", (path, { vendored }) => {
    const text = readFileSync(new URL(`../vendor/t3code/${path}`, import.meta.url));
    expect(createHash("sha256").update(text).digest("hex")).toBe(vendored);
  });

  it.each([
    "packages/shared/src/wrappedReport.ts",
    "packages/shared/src/wrappedEveryone.ts",
    "packages/contracts/src/wrapped.ts",
    "apps/server/src/usage/usagePricing.ts",
    "apps/server/src/usage/usageAggregation.ts",
  ])("数え方を決める %s は本家と1バイトも違わない", (path) => {
    const entry = (manifest.files as Record<string, { upstream: string; vendored: string }>)[path]!;
    expect(entry.vendored).toBe(entry.upstream);
  });
});
