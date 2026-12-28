import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { copyDoc } from "../src/ui/copyDoc.ts";

const target = join(import.meta.dir, "../docs/copy-changes.md");
writeFileSync(target, copyDoc());
console.log(target);
