import { readFile, writeFile } from "node:fs/promises";

import { launchBrowser } from "../src/render/story.ts";

const [out, columnsText, widthText, ...files] = process.argv.slice(2);
const [columns, width] = [Number(columnsText), Number(widthText)];
if (!out || !columns || !width || files.length === 0) {
  throw new Error("使い方: bun scripts/contact-sheet.ts <書き出す png|jpg> <列数> <横幅> <画像…>");
}
const browser = await launchBrowser();
try {
  const page = await browser.newPage({ viewport: { width, height: 100 } });
  const images = await Promise.all(
    files.map(async (file) => `<img src="data:image/png;base64,${(await readFile(file)).toString("base64")}">`),
  );
  await page.setContent(
    `<style>body{margin:0;background:#07080B;display:grid;grid-template-columns:repeat(${columns},1fr);gap:12px;padding:12px;box-sizing:border-box}img{width:100%;display:block;border-radius:6px}</style>${images.join("")}`,
  );
  await page.evaluate(() => Promise.all(Array.from(document.images, (image) => image.decode())));
  const jpeg = /\.jpe?g$/u.test(out);
  await writeFile(out, await page.screenshot({ fullPage: true, ...(jpeg ? { type: "jpeg", quality: 86 } : { type: "png" }) }));
  console.log(out);
} finally {
  await browser.close();
}
