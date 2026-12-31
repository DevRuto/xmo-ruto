import { build } from "esbuild";

await build({
  entryPoints: ["src/index.ts"],
  outfile: "dist/index.js",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node26",
  sourcemap: false,
  banner: {
    js: 'import { createRequire as __xmoCreateRequire } from "node:module"; const require = __xmoCreateRequire(import.meta.url);',
  },
});

console.log("built apps/server/dist/index.js");
