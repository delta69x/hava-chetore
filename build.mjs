// Builds the standalone static site into ./assets (app.js + app.css +
// font files). index.html and favicon.svg at the root reference them
// with relative paths, so the folder deploys as-is on any static host
// (Vercel included) with no build step there.
import tailwind from "bun-plugin-tailwind";

const result = await Bun.build({
  entrypoints: ["./src/main.tsx"],
  outdir: "./assets",
  naming: { entry: "app.[ext]", asset: "[name]-[hash].[ext]" },
  target: "browser",
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [tailwind],
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}
for (const out of result.outputs) console.log(out.path, out.size);

// Vazirmatn ships as static files (not inlined into the CSS) so the
// browser can cache the fonts separately and only fetch the subsets
// the page actually uses (unicode-range in src/fonts.css).
import { copyFileSync, mkdirSync } from "node:fs";
mkdirSync("./assets/fonts", { recursive: true });
copyFileSync("./src/fonts.css", "./assets/fonts.css");
for (const f of [
  "vazirmatn-arabic-wght-normal.woff2",
  "vazirmatn-latin-wght-normal.woff2",
  "vazirmatn-latin-ext-wght-normal.woff2",
]) {
  copyFileSync(
    `./node_modules/@fontsource-variable/vazirmatn/files/${f}`,
    `./assets/fonts/${f}`,
  );
}
