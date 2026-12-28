import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { build, type Plugin } from "esbuild";

const upstream = process.argv[2];
if (!upstream) throw new Error("使い方: bun scripts/provider-logos.ts <t3code の checkout>");

const PROVIDERS = ["cursor", "opencode", "kiro", "muse", "pi", "fx"];
const STUBS: Readonly<Record<string, string>> = {
  "@t3tools/contracts/providerInstance": "export const ProviderDriverKind = { make: (kind) => kind };",
  "@t3tools/provider-core/client": "export const defineProviderClient = (client) => client;",
  "./settings.ts": "module.exports = {};",
};
const stubs: Plugin = {
  name: "stubs",
  setup({ onLoad, onResolve }) {
    onResolve({ filter: /.*/ }, ({ path, kind }) => {
      if (kind === "entry-point") return null;
      if (!(path in STUBS)) throw new Error(`想定していない import: ${path}`);
      return { path, namespace: "stub" };
    });
    onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: STUBS[path]! }));
  },
};

const logos: Record<string, { label: string; icon: unknown }> = {};
for (const provider of PROVIDERS) {
  const { outputFiles } = await build({
    entryPoints: [join(upstream, `packages/provider-${provider}/src/client.ts`)],
    bundle: true,
    write: false,
    format: "esm",
    plugins: [stubs],
    tsconfigRaw: {},
  });
  const module: Record<string, any> = await import(
    `data:text/javascript;base64,${Buffer.from(outputFiles[0]!.contents).toString("base64")}`
  );
  const client = Object.values(module).find((value) => value?.driverKind === provider);
  if (!client?.label || !client.icon) throw new Error(`${provider}: 名前か icon が無い`);
  logos[provider] = { label: client.label, icon: client.icon };
}
const target = join(import.meta.dir, "../src/ui/providerLogos.generated.json");
writeFileSync(target, `${JSON.stringify(logos, null, 2)}\n`);
console.log(`${Object.keys(logos).length} 社のロゴを書いた`);
