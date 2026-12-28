import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import { demoReport } from "../src/demo/history.ts";

const out = process.argv[2];
if (!out) throw new Error("使い方: bun scripts/demo-report.ts <書き出す json>");
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(demoReport(), null, 2)}\n`);
console.log(out);
