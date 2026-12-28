import type { WrappedReport } from "@t3tools/shared/wrappedReport";
import { type Browser, chromium, type LaunchOptions, type Page } from "playwright-core";

import { UserError } from "../userError.ts";
import { CARD_SPEND_FLAG } from "../ui/copyChanges.ts";
import type { WebBundle } from "./bundle.ts";
import { interCss } from "./fonts.ts";

export type Appearance = "dark" | "light";

export interface StoryOptions {
  readonly bundle: WebBundle;
  readonly report: WrappedReport;
  readonly locale: string;
  readonly appearance: Appearance;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly deviceScaleFactor?: number;
  readonly timeZone?: string | undefined;
  readonly animated?: boolean;
  readonly cardSpend?: boolean;
}

export interface Story {
  readonly page: Page;
  readonly slide: () => Promise<string>;
  readonly next: () => Promise<boolean>;
  readonly shareCard: () => Promise<Buffer>;
  readonly close: () => Promise<void>;
}

const HIDE_CONTROLS = ".hz-transport,.hz-ctl-row,.hz-ctl-grid{display:none!important}";
const PAGE_CSS =
  "html,body,#root{margin:0;padding:0;width:100%;height:100%;overflow:hidden}";

const BROWSERS: ReadonlyArray<LaunchOptions> = [{}, { channel: "chrome" }];

export async function launchBrowser(browsers = BROWSERS): Promise<Browser> {
  const failures: string[] = [];
  for (const options of browsers) {
    try {
      return await chromium.launch({ headless: true, ...options });
    } catch (error) {
      failures.push(String(error).split("\n")[0]!);
    }
  }
  throw new UserError(
    [
      "No browser to draw the images with. Install one of these and run again.",
      "  bunx playwright-core install chromium-headless-shell",
      "  Google Chrome (https://www.google.com/chrome/)",
      "What was tried:",
      ...failures.map((failure) => `  ${failure}`),
    ].join("\n"),
  );
}

export async function openStory(browser: Browser, options: StoryOptions): Promise<Story> {
  const { bundle, report, locale, appearance, viewport } = options;
  const translations = bundle.translations[locale];
  if (locale !== "en" && !translations) {
    throw new UserError(`Unknown locale: ${locale}. Available: en, ${Object.keys(bundle.translations).join(", ")}`);
  }
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: options.deviceScaleFactor ?? 2,
    locale,
    timezoneId: options.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    reducedMotion: options.animated ? "no-preference" : "reduce",
    offline: true,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  const check = () => {
    if (errors.length > 0) throw new Error(`The page reported an error: ${errors.join(" / ")}`);
  };

  const settle = async () => {
    await page.evaluate(async () => {
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
      await document.fonts.ready;
      await frame();
      await frame();
      await Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => null)));
      await frame();
      await frame();
    });
    check();
  };
  const slide = async () => {
    const id = await page.locator(".hz-canvas").getAttribute("data-slide");
    if (!id) throw new Error("スライドの名前が読めない");
    return id;
  };

  await page.setContent(
    `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><style>${PAGE_CSS}</style><style>${await interCss()}</style><style>${bundle.css}</style><style>${HIDE_CONTROLS}</style></head><body><div id="root"></div></body></html>`,
  );
  await page.evaluate(
    async (globals) => {
      const messages: string[] = [];
      Object.assign(window, globals, {
        __MESSAGES__: messages,
        ReactNativeWebView: { postMessage: (message: string) => messages.push(message) },
      });
      await Promise.all(Array.from(document.fonts, (font) => font.load()));
    },
    {
      __WRAPPED_REPORT__: report,
      __WRAPPED_APPEARANCE__: appearance,
      __WRAPPED_LOCALE__: locale,
      __WRAPPED_TRANSLATIONS__: translations ?? {},
      [CARD_SPEND_FLAG]: options.cardSpend ?? false,
    },
  );
  await page.addScriptTag({ content: bundle.js });
  await page.waitForSelector(".hz-canvas[data-slide]").catch((error: unknown) => {
    check();
    throw error;
  });
  await settle();

  return {
    page,
    slide,
    next: async () => {
      const before = await slide();
      if (before === "finale") return false;
      await page.keyboard.press("ArrowRight");
      await page.waitForFunction(
        (id) => document.querySelector(".hz-canvas")?.getAttribute("data-slide") !== id,
        before,
      );
      await settle();
      return true;
    },
    shareCard: async () => {
      const dataUrl = await page.evaluate(async () => {
        const messages = (window as unknown as { __MESSAGES__: string[] }).__MESSAGES__;
        const button = Array.from(
          document.querySelectorAll<HTMLButtonElement>(".hz-ctl-row button, .hz-ctl-actions button"),
        ).at(-1);
        if (!button) throw new Error("カードを保存するボタンが無い");
        messages.length = 0;
        button.click();
        for (let waited = 0; waited < 20_000; waited += 20) {
          const sent = messages.map((message) => JSON.parse(message)).find(({ type }) => type === "share-png");
          if (sent) return String(sent.dataUrl);
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        throw new Error("カードの PNG が返ってこない");
      });
      check();
      return Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
    },
    close: () => context.close(),
  };
}

export async function toFinale(story: Story): Promise<void> {
  while (await story.next());
}
