import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const COMMIT = "54edf6af83e72fefa86c2977afdd762b9075101c";
const upstream = process.argv[2];
if (!upstream) throw new Error("使い方: bun scripts/vendor.ts <t3code の checkout>");
const root = join(import.meta.dir, "..");
const files = readFileSync(join(root, "scripts/vendor-files.txt"), "utf8").split("\n").filter(Boolean);
interface Trim {
  readonly cutBefore: string;
  readonly dropImportsOf: ReadonlyArray<string>;
}
const trims: Record<string, Trim> = JSON.parse(
  readFileSync(join(root, "scripts/vendor-trims.json"), "utf8"),
);
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const manifest: Record<string, { upstream: string; vendored: string }> = {};
for (const file of files) {
  const original = readFileSync(join(upstream, file), "utf8");
  let text = original;
  const trim = trims[file];
  if (trim) {
    const at = text.indexOf(trim.cutBefore);
    if (at < 0) throw new Error(`${file}: 切る位置が見つからない: ${trim.cutBefore}`);
    text = text.slice(0, at).trimEnd() + "\n";
    for (const source of trim.dropImportsOf) {
      const line = text.split("\n").find((l) => l.startsWith("import ") && l.endsWith(`from "${source}";`));
      if (!line) throw new Error(`${file}: import が見つからない: ${source}`);
      text = text.replace(`${line}\n`, "");
    }
  }
  const target = join(root, "vendor/t3code", file);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
  manifest[file] = { upstream: sha(original), vendored: sha(text) };
}
writeFileSync(
  join(root, "vendor/t3code/MANIFEST.json"),
  `${JSON.stringify({ repository: "pingdotgg/t3code", tag: "v0.1.18", commit: COMMIT, files: manifest }, null, 2)}\n`,
);
console.log(`${files.length} ファイルを写した`);
