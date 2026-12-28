import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { DEMO_TIME_ZONE, demoReport } from "../src/demo/history.ts";
import { demoVariants } from "../src/demo/variants.ts";
import { renderWrapped } from "../src/render/index.ts";

const size = async (path: string) => {
  const png = await readFile(path);
  expect(png.subarray(1, 4).toString()).toBe("PNG");
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
};

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "wrapped-render-"));
});
afterAll(() => rm(dir, { recursive: true, force: true }));

describe("renderWrapped", () => {
  it("カード4枚と全スライドを決まった寸法で出し、前の回のスライドを残さない", { timeout: 60_000 }, async () => {
    await writeFile(join(dir, "slide-99-title.png"), "");
    await writeFile(join(dir, "note.png"), "");
    const paths = await renderWrapped({ report: demoReport(), outDir: dir, locale: "ja", timeZone: DEMO_TIME_ZONE });
    expect(paths.map((path) => basename(path))).toEqual([
      "card-landscape-dark.png",
      "card-landscape-light.png",
      "card-portrait-dark.png",
      "card-portrait-light.png",
      "slide-01-start.png",
      "slide-02-families.png",
      "slide-03-mainModel.png",
      "slide-04-spend.png",
      "slide-05-machines.png",
      "slide-06-launches.png",
      "slide-07-handoffs.png",
      "slide-08-hours.png",
      "slide-09-promptsPerDay.png",
      "slide-10-ranking.png",
      "slide-11-away.png",
      "slide-12-longestThread.png",
      "slide-13-workday.png",
      "slide-14-title.png",
      "slide-15-finale.png",
    ]);
    for (const path of paths) {
      expect(await size(path), path).toEqual(path.includes("card-portrait") ? [1800, 3096] : [3200, 1800]);
    }
    await expect(readFile(join(dir, "slide-99-title.png"))).rejects.toThrow();
    await readFile(join(dir, "note.png"));
  });

  it("away と workday が無い年は agents のスライドを出す", { timeout: 60_000 }, async () => {
    const paths = await renderWrapped({
      report: demoVariants()["agents-slide"]!,
      outDir: join(dir, "agents"),
      locale: "en",
      timeZone: DEMO_TIME_ZONE,
    });
    expect(paths.map((path) => basename(path))).toContain("slide-11-agents.png");
  });

  it("無い言語は使える言語を挙げて断る", { timeout: 60_000 }, async () => {
    await expect(
      renderWrapped({ report: demoReport(), outDir: join(dir, "xx"), locale: "xx" }),
    ).rejects.toThrow(/Unknown locale: xx/u);
  });
});
