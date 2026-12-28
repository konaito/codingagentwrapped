import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let css: Promise<string> | undefined;

async function inlineFonts(): Promise<string> {
  const root = dirname(fileURLToPath(import.meta.resolve("@fontsource-variable/inter/package.json")));
  const text = await readFile(join(root, "index.css"), "utf8");
  const files = Array.from(new Set(Array.from(text.matchAll(/url\((\.\/files\/[^)]+)\)/gu), ([, file]) => file!)));
  if (files.length === 0) throw new Error("Inter のフォントファイルが見つからない");
  const inlined = await Promise.all(
    files.map(async (file) => [file, (await readFile(join(root, file))).toString("base64")] as const),
  );
  return inlined.reduce(
    (result, [file, base64]) => result.replaceAll(`url(${file})`, `url(data:font/woff2;base64,${base64})`),
    text,
  );
}

export const interCss = () => (css ??= inlineFonts());
