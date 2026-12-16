import { mkdir, readFile, writeFile, copyFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
if (process.platform !== "win32" || process.arch !== "x64") throw Error("Windows x64 wird benötigt");
const { version } = JSON.parse(await readFile("package.json", "utf8"));
const name = "OrgadO-" + version + "-win-x64";
const dir = resolve("release", name);
for (const folder of ["scripts", "public", "runtime", "src"])
  await mkdir(join(dir, folder), { recursive: true });
const license = await fetch("https://raw.githubusercontent.com/nodejs/node/" + process.version + "/LICENSE", {
  signal: AbortSignal.timeout(20000),
});
if (!license.ok) throw Error("Node.js-Lizenz nicht verfügbar");
await writeFile(join(dir, "runtime/LICENSE.txt"), await license.text());
await copyFile(process.execPath, join(dir, "runtime/node.exe"));
const files = [
  "OrgadO.html",
  "README.md",
  "src/model.js",
  "src/media.js",
  "src/proposal.js",
  "scripts/launch.mjs",
  "scripts/agent.mjs",
  "scripts/ai-network.mjs",
  "scripts/serve.mjs",
  "public/manifest.webmanifest",
  "public/sw.js",
  "public/icon-192.png",
  "public/icon-512.png",
];
for (const file of files) await copyFile(file, join(dir, file));
const starter = "OrgadO starten.cmd";
await writeFile(
  join(dir, starter),
  [
    "@echo off",
    "setlocal",
    'cd /d "%~dp0"',
    "title OrgadO " + version,
    '"%~dp0runtime\\node.exe" "%~dp0scripts\\launch.mjs"',
    "if errorlevel 1 pause",
    "",
  ].join("\r\n"),
);
const notes = "Start.txt";
await writeFile(
  join(dir, notes),
  "\ufeffOrgadO " +
    version +
    " für Windows x64\r\n\r\nZIP vollständig entpacken und „OrgadO starten.cmd“ öffnen.\r\nDas Fenster während der Nutzung geöffnet lassen.\r\nDie App läuft lokal unter http://127.0.0.1:4178/\r\n\r\nProjektdateien über Projekt → Datei öffnen importieren.\r\nKI-Assistent → KI einrichten benötigt einen eigenen OpenAI-API-Schlüssel.\r\nDer lokale Strukturcheck funktioniert ohne Schlüssel.\r\nWeitere Hinweise in README.md.\r\n",
);
const archive = dir + ".zip";
execFileSync("tar.exe", [
  "-a",
  "-cf",
  archive,
  "-C",
  dir,
  starter,
  notes,
  ...files,
  "runtime/LICENSE.txt",
  "runtime/node.exe",
]);
console.log(archive);
