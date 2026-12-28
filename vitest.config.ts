import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: "@t3tools/contracts/settings", replacement: at("./src/shims/settings.ts") },
      { find: "vite-plus/test", replacement: at("./src/shims/vitePlusTest.ts") },
      { find: /^@t3tools\/contracts\/(.*)$/, replacement: at("./vendor/t3code/packages/contracts/src/$1.ts") },
      { find: /^@t3tools\/shared\/(.*)$/, replacement: at("./vendor/t3code/packages/shared/src/$1.ts") },
      { find: /^@t3tools\/provider-core\/server\/(.*)$/, replacement: at("./vendor/t3code/packages/provider-core/src/server/$1.ts") },
    ],
  },
  test: { include: ["test/**/*.test.ts", "vendor/**/*.test.ts"] },
});
