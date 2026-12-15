import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";

const template = await readFile("src/index.html", "utf8");
const { version } = JSON.parse(await readFile("package.json", "utf8"));
const {
  outputFiles: [js, css],
} = await build({
  entryPoints: ["src/app.js", "src/styles.css"],
  bundle: true,
  format: "iife",
  target: "es2022",
  charset: "utf8",
  outdir: "build",
  write: false,
});
const html = template
  .replaceAll("{{version}}", version)
  .replace("/* application */", () => js.text)
  .replace("/* styles */", () => css.text);
await writeFile("OrgadO.html", html.replaceAll("\r\n", "\n"));
