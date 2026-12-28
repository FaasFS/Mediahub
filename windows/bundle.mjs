import { build } from "esbuild";

/** Bundles the worker and launcher with all their packages into one file each. */
await build({
  entryPoints: { worker: "src/worker/index.ts", launcher: "windows/launcher.ts" },
  outdir: "dist",
  outExtension: { ".js": ".mjs" },
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  alias: { "@": "./src" },
  external: ["pg-native"],
  // CommonJS packages inside an ES module still expect these.
  banner: {
    js: `import { createRequire as __cr } from "node:module"; import { fileURLToPath as __fu } from "node:url"; import { dirname as __dn } from "node:path";
const require = __cr(import.meta.url); const __filename = __fu(import.meta.url); const __dirname = __dn(__filename);`,
  },
  logLevel: "info",
});
