import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "esbuild";
import { compile } from "tailwindcss";

import { applyCopyChanges, COPY_CHANGES, type CopyChange, jaOverrides } from "../ui/copyChanges.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const WEB = join(ROOT, "vendor/t3code/apps/web/src");
const WRAPPED = join(WEB, "components/wrapped");
const UPSTREAM_BUNDLE = join(
  ROOT,
  "vendor/t3code/apps/mobile/src/features/wrapped/wrappedWebBundle.generated.json",
);
const LOGOS = join(ROOT, "src/ui/providerLogos.generated.json");

export interface WebBundle {
  readonly js: string;
  readonly css: string;
  readonly translations: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
}

const STYLES = `
@layer theme, base, components, utilities;
@import "tailwindcss/theme.css" layer(theme);
@import "tailwindcss/preflight.css" layer(base);
@import "tailwindcss/utilities.css" layer(utilities);
@custom-variant dark (&:is(.dark, .dark *));
@theme inline {
  --color-background: var(--background);
  --color-ring: var(--contrast-ring);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--contrast-secondary-foreground);
}
`;

const providerLogos: Plugin = {
  name: "provider-logos",
  setup({ onLoad, onResolve }) {
    onResolve({ filter: /^@t3tools\/client-runtime\/provider-clients$/ }, ({ path }) => ({
      path,
      namespace: "provider-logos",
    }));
    onLoad({ filter: /.*/, namespace: "provider-logos" }, async () => ({
      contents: `const clients = ${await readFile(LOGOS, "utf8")}; export const getProviderClient = (driver) => clients[driver];`,
    }));
  },
};

const copyChanges = (changes: ReadonlyArray<CopyChange>, loaded: Set<string>): Plugin => ({
  name: "copy-changes",
  setup({ onLoad }) {
    onLoad({ filter: /\/components\/wrapped\/[^/]+\.tsx?$/ }, async ({ path }) => {
      const file = basename(path);
      loaded.add(file);
      const source = await readFile(path, "utf8");
      return {
        contents: changes.length === 0 ? source : applyCopyChanges(file, source, changes),
        loader: path.endsWith("x") ? "tsx" : "ts",
      };
    });
  },
});

async function compileStyles(js: string): Promise<string> {
  const tailwind = dirname(fileURLToPath(import.meta.resolve("tailwindcss/package.json")));
  const { build: buildCss } = await compile(STYLES, {
    loadStylesheet: async (id, base) => {
      const path = join(tailwind, id.replace(/^tailwindcss\//u, ""));
      return { path, base, content: await readFile(path, "utf8") };
    },
  });
  return buildCss(js.split(/[\s"`]+/u));
}

export function upstreamBundle(): WebBundle {
  const { js, css, translations } = JSON.parse(readFileSync(UPSTREAM_BUNDLE, "utf8")) as {
    readonly js: string;
    readonly css: string;
    readonly translations: Readonly<Record<string, string>>;
  };
  return {
    js,
    css,
    translations: Object.fromEntries(
      Object.entries(translations).map(([locale, text]) => [locale, JSON.parse(text)]),
    ),
  };
}

export async function buildBundle(
  changes: ReadonlyArray<CopyChange> = COPY_CHANGES,
): Promise<WebBundle> {
  const loaded = new Set<string>();
  const { outputFiles } = await build({
    absWorkingDir: ROOT,
    entryPoints: [join(WRAPPED, "mobileWrappedEntry.tsx")],
    tsconfig: join(ROOT, "tsconfig.json"),
    bundle: true,
    write: false,
    format: "iife",
    target: "es2022",
    jsx: "automatic",
    minify: true,
    logLevel: "silent",
    plugins: [providerLogos, copyChanges(changes, loaded)],
    define: { "process.env.NODE_ENV": '"production"' },
    alias: { "#card-bars": join(ROOT, "src/ui/cardBars.ts"), "~/lib/utils": join(WRAPPED, "mobileWrappedUtilsShim.ts"), "~": WEB },
  });
  const needed = changes.length === 0 ? [] : ["shareCard.ts", ...changes.map(({ file }) => file)];
  for (const file of needed) {
    if (!loaded.has(file)) throw new Error(`${file} が束に入っていないので、文を直せない`);
  }
  const js = outputFiles[0]!.text;
  const { translations } = upstreamBundle();
  return {
    js,
    css: await compileStyles(js),
    translations: { ...translations, ja: { ...translations["ja"], ...jaOverrides() } },
  };
}

let built: Promise<WebBundle> | undefined;
export const webBundle = () => (built ??= buildBundle());
