import type { WrappedReport } from "@t3tools/shared/wrappedReport";
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";

import { renderWrapped } from "./index.ts";

const USAGE = "使い方: bun src/render/cli.ts --report <json> --out <dir> [--locale ja|en]";

const { values } = parseArgs({
  options: {
    report: { type: "string" },
    out: { type: "string" },
    locale: { type: "string", default: "ja" },
  },
});
if (!values.report || !values.out) {
  console.error(USAGE);
  process.exit(2);
}
const report = JSON.parse(await readFile(values.report, "utf8")) as WrappedReport;
if (typeof report.year !== "number" || !Array.isArray(report.daily) || !Array.isArray(report.rankings)) {
  throw new Error(`${values.report} は WrappedReport の JSON ではない`);
}
for (const path of await renderWrapped({ report, outDir: values.out, locale: values.locale })) {
  console.log(path);
}
