import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "playwright-core";

import type { WrappedReport } from "@t3tools/shared/wrappedReport";

import { buildBundle, upstreamBundle, webBundle } from "../src/render/bundle.ts";
import { type Appearance, launchBrowser, openStory } from "../src/render/story.ts";
import { COPY_CHANGES } from "../src/ui/copyChanges.ts";

const [reportPath, outDir, mode = "changed"] = process.argv.slice(2);
if (!reportPath || !outDir || !["changed", "original", "animated"].includes(mode)) {
  throw new Error("使い方: bun scripts/compare-upstream.ts <report.json> <出力先> [changed|original|animated]");
}
const ANIMATION_MS = 4_500;
const report = JSON.parse(await readFile(reportPath, "utf8")) as WrappedReport;
await mkdir(outDir, { recursive: true });
const ours = mode === "changed" ? await webBundle() : await buildBundle(mode === "original" ? [] : COPY_CHANGES);

const differ = (page: Page, a: Buffer, b: Buffer) =>
  page.evaluate(
    async ([left, right]) => {
      const pixels = async (base64: string) => {
        const image = new Image();
        image.src = `data:image/png;base64,${base64}`;
        await image.decode();
        const canvas = new OffscreenCanvas(image.width, image.height);
        const context = canvas.getContext("2d")!;
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, image.width, image.height);
      };
      const [x, y] = [await pixels(left!), await pixels(right!)];
      if (x.width !== y.width || x.height !== y.height) return { changed: -1, box: "寸法が違う" };
      let changed = 0;
      let [x0, y0, x1, y1] = [Infinity, Infinity, -1, -1];
      for (let at = 0; at < x.data.length; at += 4) {
        const most = Math.max(...[0, 1, 2].map((part) => Math.abs(x.data[at + part]! - y.data[at + part]!)));
        if (most <= 8) continue;
        changed += 1;
        const [column, row] = [(at / 4) % x.width, Math.floor(at / 4 / x.width)];
        [x0, y0, x1, y1] = [Math.min(x0, column), Math.min(y0, row), Math.max(x1, column), Math.max(y1, row)];
      }
      return { changed, box: changed === 0 ? "" : `x ${x0}-${x1}, y ${y0}-${y1}` };
    },
    [a.toString("base64"), b.toString("base64")],
  );

const LAYOUTS = {
  landscape: { viewport: { width: 1600, height: 900 }, appearance: "dark" },
  portrait: { viewport: { width: 900, height: 1548 }, appearance: "light" },
} as const satisfies Record<string, { viewport: { width: number; height: number }; appearance: Appearance }>;
const animated = mode === "animated";
const shards = animated ? 3 : 1;
const layouts = animated ? (["landscape"] as const) : (["landscape", "portrait"] as const);
const runs = ["en", "ja"].flatMap((locale) =>
  layouts.flatMap((layout) => Array.from({ length: shards }, (_, shard) => ({ locale, layout, shard }))),
);

const browser = await launchBrowser();
try {
  const lines = await Promise.all(
    runs.map(async ({ locale, layout, shard }) => {
      const judge = await browser.newPage();
      const shared = { report, locale, ...LAYOUTS[layout], deviceScaleFactor: 1, timeZone: "Asia/Tokyo" };
      const [mine, theirs] = await Promise.all([
        openStory(browser, { ...shared, bundle: ours, animated }),
        openStory(browser, { ...shared, bundle: animated ? ours : upstreamBundle() }),
      ]);
      const found: string[] = [];
      const compare = async (name: string, a: Buffer, b: Buffer) => {
        const { changed, box } = await differ(judge, a, b);
        found.push([locale, layout, name, changed, box].join("\t"));
        if (changed === 0) return;
        await writeFile(join(outDir, `${locale}-${layout}-${name}-ours.png`), a);
        await writeFile(join(outDir, `${locale}-${layout}-${name}-upstream.png`), b);
      };
      for (let index = 0; ; index += 1) {
        const id = await mine.slide();
        if (id !== (await theirs.slide())) throw new Error(`スライドの順が違う: ${id}`);
        if (index % shards === shard) {
          if (animated) await mine.page.waitForTimeout(ANIMATION_MS);
          await compare(id, await mine.page.screenshot(), await theirs.page.screenshot());
        }
        const [a, b] = await Promise.all([mine.next(), theirs.next()]);
        if (a !== b) throw new Error("スライドの数が違う");
        if (!a) break;
      }
      if (shard === 0) await compare("card", await mine.shareCard(), await theirs.shareCard());
      return found;
    }),
  );
  console.log(lines.flat().join("\n"));
} finally {
  await browser.close();
}
