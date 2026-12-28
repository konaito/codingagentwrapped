import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

import { DEMO_TIME_ZONE, demoReport } from "../src/demo/history.ts";
import { demoVariants } from "../src/demo/variants.ts";
import { buildBundle, webBundle } from "../src/render/bundle.ts";
import { launchBrowser, openStory, toFinale } from "../src/render/story.ts";
import { applyCopyChanges, COPY_CHANGES } from "../src/ui/copyChanges.ts";
import { copyDoc } from "../src/ui/copyDoc.ts";

const slides = new URL("../vendor/t3code/apps/web/src/components/wrapped/slides.tsx", import.meta.url);
const NAMES =
  /T3 Code|Coding Agent|Wrapped|API|Claude|Codex|Gemini \d|Gemini|Grok Build|Opus|Sonnet|Haiku|Fable|GPT|Sol|Astra|Flash|Studio|Laptop|Build server|Code/gu;

async function shownTexts(locale: string): Promise<ReadonlyArray<string>> {
  const bundle = await webBundle();
  const browser = await launchBrowser();
  const texts = new Set<string>();
  const reports = [demoReport(), ...Object.values(demoVariants())];
  const read = async () => {
    for (let report = reports.shift(); report; report = reports.shift()) {
      const story = await openStory(browser, {
        bundle,
        report,
        locale,
        appearance: "dark",
        viewport: { width: 1600, height: 900 },
        deviceScaleFactor: 1,
        timeZone: DEMO_TIME_ZONE,
      });
      do {
        const found = await story.page.locator(".hz-beat").evaluate((beat) => [
          ...Array.from(beat.querySelectorAll("h2, p, span, div, text"), (element) => element.textContent ?? ""),
          ...Array.from(beat.querySelectorAll("[aria-label]"), (element) => element.getAttribute("aria-label") ?? ""),
        ]);
        for (const text of found) texts.add(text.replace(/\s+/gu, " ").trim());
      } while (await story.next());
      await story.close();
    }
  };
  try {
    await Promise.all(Array.from({ length: 4 }, read));
  } finally {
    await browser.close();
  }
  return Array.from(texts);
}

const pattern = (template: string) =>
  new RegExp(
    template
      .split(/\{\w+\}/u)
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"))
      .join(".+?"),
    "u",
  );

describe("文言の差し替え", () => {
  it("本家の文が見つからなければビルドを失敗させる", async () => {
    const [first] = COPY_CHANGES;
    const broken = { ...first!, edits: [["本家に無い文", ""]] as const };
    await expect(buildBundle([broken, ...COPY_CHANGES.slice(1)])).rejects.toThrow(/0 回見つかった/u);
  });

  it("対応表から漏れた文があればビルドを失敗させる", async () => {
    const source = await readFile(slides, "utf8");
    expect(() =>
      applyCopyChanges("slides.tsx", source, COPY_CHANGES.filter(({ key }) => key !== "all-tools.spend")),
    ).toThrow(/決めていない文がある: worth of agents in T3 Code/u);
  });

  it("カードの左上は T3 Code のロゴではなく Coding Agent になる", async () => {
    const card = new URL("shareCard.ts", slides);
    const changed = applyCopyChanges("shareCard.ts", await readFile(card, "utf8"));
    expect(changed).toContain('"Coding Agent", nameSize');
    expect(changed).not.toContain("mark: T3_MARK");
    expect(changed).not.toContain('nameBase, "Code"');
  });

  it("docs/copy-changes.md が対応表と同じ", async () => {
    expect(await readFile(new URL("../docs/copy-changes.md", import.meta.url), "utf8")).toBe(copyDoc());
  });

  describe.each([
    ["en", "$1,235+", "at API prices", /in one thread/u],
    ["ja", "$1,235+", "API 価格換算", /1スレッド/u],
  ] as const)("カードの金額 %s", (locale, amount, label, thread) => {
    const demo = demoReport();
    const { spend, ...withoutSpend } = { ...demo, spend: { ...demo.spend!, totalUsd: 1234.56 } };
    it.each([
      ["cardSpend を付けると金額の枠になる", { ...demo, spend }, true, true],
      ["cardSpend を付けなければ元の枠のまま", { ...demo, spend }, false, false],
      ["spend が無ければ cardSpend を付けても元の枠のまま", withoutSpend, true, false],
    ] as const)("%s", { timeout: 60_000 }, async (_, report, cardSpend, shown) => {
      const browser = await launchBrowser();
      try {
        const story = await openStory(browser, {
          bundle: await webBundle(),
          report,
          locale,
          appearance: "dark",
          viewport: { width: 1600, height: 900 },
          deviceScaleFactor: 1,
          timeZone: DEMO_TIME_ZONE,
          cardSpend,
        });
        await toFinale(story);
        const texts = await story.page.locator(".hz-beat text").allTextContents();
        expect(texts.includes(amount)).toBe(shown);
        expect(texts.includes(label)).toBe(shown);
        expect(texts.some((text) => thread.test(text))).toBe(!shown);
      } finally {
        await browser.close();
      }
    });
  });

  describe.concurrent.each(["en", "ja"] as const)("%s", (locale) => {
    it("直した文が全部出て、元の文と別の言語が残らない", { timeout: 120_000 }, async ({ expect }) => {
      const texts = await shownTexts(locale);
      for (const change of COPY_CHANGES) {
        const { before, after } = change[locale];
        expect(texts.some((text) => pattern(after).test(text)), after).toBe(true);
        const old = new RegExp(`^${pattern(before).source}$`, "u");
        expect(texts.filter((text) => old.test(text) && !pattern(after).test(text)), before).toEqual([]);
      }
      const other = locale === "en" ? /[\u3040-\u30ff\u4e00-\u9fff]/u : /[A-Za-z]{2,}/u;
      expect(texts.filter((text) => other.test(locale === "ja" ? text.replace(NAMES, " ") : text))).toEqual([]);
      expect(texts.filter((text) => /NaN|undefined|Infinity|Invalid/u.test(text))).toEqual([]);
    });
  });
});
