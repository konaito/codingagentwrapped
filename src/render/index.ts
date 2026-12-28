import type { WrappedReport } from "@t3tools/shared/wrappedReport";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Browser } from "playwright-core";

import { upstreamBundle, type WebBundle, webBundle } from "./bundle.ts";
import { type Appearance, launchBrowser, openStory, toFinale } from "./story.ts";

export type { Appearance } from "./story.ts";

export interface RenderWrappedOptions {
  readonly report: WrappedReport;
  readonly outDir: string;
  readonly locale: string;
  readonly appearance?: Appearance;
  readonly timeZone?: string;
  readonly bundle?: WebBundle;
  readonly cardSpend?: boolean;
}

export const CARD_NAMES = [
  "card-landscape-dark.png",
  "card-landscape-light.png",
  "card-portrait-dark.png",
  "card-portrait-light.png",
] as const;

export const renderedLocales = (): ReadonlyArray<string> => ["en", ...Object.keys(upstreamBundle().translations)];

const LANDSCAPE = { width: 1600, height: 900 };
const PORTRAIT = { width: 900, height: 1548 };
const OWN_FILE = /^(?:slide-\d{2}-[A-Za-z]+|card-(?:landscape|portrait)-(?:dark|light))\.png$/u;

type Shared = Pick<RenderWrappedOptions, "report" | "locale" | "timeZone" | "cardSpend"> & { readonly bundle: WebBundle };

async function renderCard(browser: Browser, shared: Shared, name: (typeof CARD_NAMES)[number], outDir: string) {
  const story = await openStory(browser, {
    ...shared,
    viewport: name.includes("landscape") ? LANDSCAPE : PORTRAIT,
    deviceScaleFactor: 1,
    appearance: name.includes("light") ? "light" : "dark",
  });
  await toFinale(story);
  const path = join(outDir, name);
  await writeFile(path, await story.shareCard());
  await story.close();
  return path;
}

async function renderSlides(browser: Browser, shared: Shared, appearance: Appearance, outDir: string) {
  const story = await openStory(browser, { ...shared, viewport: LANDSCAPE, appearance });
  const paths: string[] = [];
  do {
    const number = String(paths.length + 1).padStart(2, "0");
    const path = join(outDir, `slide-${number}-${await story.slide()}.png`);
    await story.page.screenshot({ path });
    paths.push(path);
  } while (await story.next());
  await story.close();
  return paths;
}

export async function renderWrapped(options: RenderWrappedOptions): Promise<string[]> {
  const { report, outDir, locale, appearance = "dark" } = options;
  const shared: Shared = {
    report,
    locale,
    cardSpend: options.cardSpend ?? false,
    bundle: options.bundle ?? (await webBundle()),
    ...(options.timeZone ? { timeZone: options.timeZone } : {}),
  };
  const browser = await launchBrowser();
  try {
    await mkdir(outDir, { recursive: true });
    const old = (await readdir(outDir)).filter((name) => OWN_FILE.test(name));
    await Promise.all(old.map((name) => rm(join(outDir, name))));
    const [cards, slides] = await Promise.all([
      Promise.all(CARD_NAMES.map((name) => renderCard(browser, shared, name, outDir))),
      renderSlides(browser, shared, appearance, outDir),
    ]);
    return [...cards, ...slides];
  } finally {
    await browser.close();
  }
}
