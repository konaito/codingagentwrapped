import { mkdir } from "node:fs/promises";
import { join } from "node:path";

import { DEMO_TIME_ZONE } from "../src/demo/history.ts";
import { demoVariants } from "../src/demo/variants.ts";
import { webBundle } from "../src/render/bundle.ts";
import { launchBrowser, openStory } from "../src/render/story.ts";

const SLIDES: Readonly<Record<string, ReadonlyArray<string>>> = {
  ranked: ["ranking", "title"],
  agents: ["agents"],
  first: ["start"],
  machines: ["machines"],
  spend: ["spend"],
  busiest: ["title"],
  unranked: ["title", "finale"],
};

const [outDir] = process.argv.slice(2);
if (!outDir) throw new Error("使い方: bun scripts/render-variants.ts <出力先>");
await mkdir(outDir, { recursive: true });
const bundle = await webBundle();
const browser = await launchBrowser();
try {
  const jobs = Object.entries(demoVariants()).flatMap(([name, report]) =>
    ["en", "ja"].map((locale) => ({ name, report, locale })),
  );
  const worker = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const { name, report, locale } = job;
      const wanted = SLIDES[name.split("-")[0]!]!;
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
        const id = await story.slide();
        if (wanted.includes(id)) await story.page.screenshot({ path: join(outDir, `${locale}-${name}-${id}.png`) });
      } while (await story.next());
      await story.close();
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
} finally {
  await browser.close();
}
