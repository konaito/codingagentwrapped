import type { WrappedFamily } from "@t3tools/contracts/wrapped";
import { describe, expect, it } from "vitest";

import { DEMO_TIME_ZONE, demoReport } from "../src/demo/history.ts";
import { webBundle } from "../src/render/bundle.ts";
import { launchBrowser, openStory, toFinale } from "../src/render/story.ts";
import { cardBars } from "../src/ui/cardBars.ts";

const ORDER: ReadonlyArray<WrappedFamily> = ["claude", "codex", "gemini", "cursor"];
const ROOM = 400;
const heights = (bars: ReturnType<typeof cardBars>) =>
  bars.map((segments) => segments.reduce((total, { height }) => total + height, 0));

describe("カードの月別グラフ", () => {
  it("棒の高さは件数に、棒の中の高さは割合に比例し、下から隙間なく積む", () => {
    const report = demoReport();
    const counts = report.families!.map(({ start }) =>
      report.daily.filter(({ day }) => day.startsWith(start.slice(0, 7))).reduce((sum, { prompts }) => sum + prompts, 0),
    );
    const bars = cardBars(report, ROOM, ORDER);
    expect(counts.reduce((a, b) => a + b)).toBe(report.prompts);
    expect(Math.max(...heights(bars))).toBe(ROOM);
    for (const [index, segments] of bars.entries()) {
      const height = (counts[index]! / Math.max(...counts)) * ROOM;
      expect(Math.abs(heights(bars)[index]! - height)).toBeLessThanOrEqual(0.25);
      let top = 0;
      for (const segment of segments) {
        expect(segment.bottom).toBe(top);
        top += segment.height;
        const share = report.families![index]!.shares![segment.family!]!;
        expect(Math.abs(segment.height - share * height)).toBeLessThanOrEqual(0.5);
      }
    }
  });

  it("0件の月は棒が無く、割合の無い月は件数だけの棒になり、枠の外の月は足さない", () => {
    const bars = cardBars(
      {
        unit: "month",
        families: [
          { start: "2026-05-01", shares: { claude: 1 } },
          { start: "2026-06-01", shares: null },
          { start: "2026-07-01", shares: null },
          { start: "2026-08-01", shares: { claude: 0.5, codex: 0.5 } },
        ],
        daily: [
          { day: "2026-04-30", prompts: 3 },
          { day: "2026-05-31", prompts: 100 },
          { day: "2026-07-01", prompts: 10 },
          { day: "2026-08-02", prompts: 50 },
          { day: "2026-09-01", prompts: 5 },
        ],
      },
      ROOM,
      ORDER,
    );
    expect(heights(bars)).toEqual([400, 0, 40, 200]);
    expect(bars[2]).toEqual([{ family: null, bottom: 0, height: 40 }]);
  });

  it("週ごとの記録では7日分ずつ数える", () => {
    const bars = cardBars(
      {
        unit: "week",
        families: ["2026-11-30", "2026-12-07"].map((start) => ({ start, shares: { claude: 1 } })),
        daily: [
          { day: "2026-11-30", prompts: 10 },
          { day: "2026-12-06", prompts: 10 },
          { day: "2026-12-07", prompts: 10 },
        ],
      },
      ROOM,
      ORDER,
    );
    expect(heights(bars)).toEqual([400, 200]);
  });

  it("描いたカードの棒が計算どおりの高さの比になり、0件の月があっても描ける", { timeout: 60_000 }, async () => {
    const demo = demoReport();
    const report = {
      ...demo,
      daily: demo.daily.filter(({ day }) => !day.startsWith("2026-07")),
      families: demo.families!.map((period) => (period.start === "2026-07-01" ? { ...period, shares: null } : period)),
    };
    const browser = await launchBrowser();
    try {
      const story = await openStory(browser, {
        bundle: await webBundle(),
        report,
        locale: "en",
        appearance: "dark",
        viewport: { width: 1600, height: 900 },
        deviceScaleFactor: 1,
        timeZone: DEMO_TIME_ZONE,
      });
      await toFinale(story);
      const rects = await story.page.locator(".hz-beat svg rect").evaluateAll((all) =>
        all.map((rect) => ["x", "y", "width", "height", "rx"].map((name) => Number(rect.getAttribute(name)))),
      );
      const columns = new Map<number, number>();
      for (const [x, y, , height, rx] of rects) {
        if (rx === 0 && y! > 0) columns.set(x!, (columns.get(x!) ?? 0) + height!);
      }
      const drawn = Array.from(columns.values());
      const expected = heights(cardBars(report, 1000, ORDER)).filter((height) => height > 0);
      expect(drawn).toHaveLength(demo.families!.length - 1);
      const tallest = Math.max(...drawn);
      drawn.forEach((height, index) => expect(height / tallest).toBeCloseTo(expected[index]! / 1000, 2));
    } finally {
      await browser.close();
    }
  });
});
