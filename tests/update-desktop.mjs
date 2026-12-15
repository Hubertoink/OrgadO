// Run after npm run release. --live uses the published GitHub release instead of local artifacts.
import { _electron as electron } from "playwright";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { createServer } from "node:http";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";

delete process.env.ELECTRON_RUN_AS_NODE;
const live = process.argv.includes("--live");
const dir = resolve("release/desktop");
const manifest = await readFile(join(dir, "latest.yml"), "utf8");
const { version } = JSON.parse(await readFile("package.json", "utf8"));
const filename = "OrgadO-Setup-" + version + "-x64.exe";
const profile = await mkdtemp(join(tmpdir(), "OrgadO-updates-"));
await writeFile(join(profile, "Updates-manuell"), "");
const server = createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "application/octet-stream" });
  createReadStream(join(dir, filename)).pipe(res);
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
let app;
try {
  app = await electron.launch({
    executablePath: join(dir, "win-unpacked/OrgadO.exe"),
    args: ["--user-data-dir=" + profile],
    timeout: 18000,
  });
  const page = await app.firstWindow();
  page.setDefaultTimeout(6000);
  const l = (id) => page.locator("#" + id);
  await l("files").click();
  await l("updates-open").waitFor();
  assert.equal((await page.evaluate(() => window.orgadoDesktop.update("state"))).phase, "idle");
  await app.evaluate(
    ({ app }, { live, manifest, version, port, filename }) => {
      const { autoUpdater: updater } = process.mainModule.require("electron-updater");
      // Isolate both caches. Intercept the handoff so the installed copy is never touched.
      Object.defineProperty(updater.app, "baseCachePath", { value: app.getPath("userData") });
      updater.quitAndInstall = (...args) => {
        globalThis.installArgs = args;
      };
      updater.on("error", (e) => {
        globalThis.updateError = e.message;
      });
      if (live) return;
      updater.disableDifferentialDownload = true;
      const executor = updater.httpExecutor;
      const base = "/Hubertoink/OrgadO/releases";
      executor.request = async ({ hostname, path }) => {
        if (hostname !== "github.com") throw Error(hostname);
        if (path === base + ".atom")
          return (
            '<feed><entry><link href="https://github.com' +
            base +
            "/tag/v" +
            version +
            '"/><title>OrgadO</title><content>Update</content></entry></feed>'
          );
        if (path === base + "/latest") return JSON.stringify({ tag_name: "v" + version });
        if (path === base + "/download/v" + version + "/latest.yml") return manifest;
        throw Error(path);
      };
      const download = executor.download.bind(executor);
      executor.download = (url, ...args) => {
        if (url.href !== "https://github.com" + base + "/download/v" + version + "/" + filename)
          throw Error(url.href);
        return download(new URL("http://127.0.0.1:" + port + "/" + filename), ...args);
      };
    },
    { live, manifest, version, port: server.address().port, filename },
  );
  async function expectStatus(text) {
    await page.waitForFunction(
      () =>
        /ist aktuell|ist verfügbar|ist bereit|fehlgeschlagen|konnte nicht/.test(
          document.getElementById("updates-status").textContent,
        ),
      null,
      { timeout: 240000 },
    );
    assert.match(
      await l("updates-status").innerText(),
      text,
      await app.evaluate(() => globalThis.updateError),
    );
  }
  await l("updates-open").click();
  await expectStatus(/ist aktuell/);
  console.log("Installierte Version " + version + " ist aktuell");
  await app.evaluate(() => {
    const { autoUpdater } = process.mainModule.require("electron-updater");
    autoUpdater.currentVersion = new autoUpdater.currentVersion.constructor("0.0.1");
  });
  await l("updates-automatic").check();
  await l("updates-action").click();
  await expectStatus(/ist verfügbar/);
  assert.ok((await l("updates-status").innerText()).includes(version));
  await l("updates-action").click();
  await l("updates-close").click();
  await l("files").click();
  await l("updates-open").click();
  await expectStatus(/ist bereit/);
  console.log("Download und Prüfung erfolgreich");
  for (const id of ["io-warning", "agent-input"]) {
    await l("updates-close").click();
    await l(id).evaluate((el) => {
      if (el.id === "io-warning") el.hidden = false;
      else el.value = "Entwurf";
    });
    await l("files").click();
    await l("updates-open").click();
    assert.ok(await l("updates-action").isDisabled());
    await l(id).evaluate((el) => {
      if (el.id === "io-warning") el.hidden = true;
      else el.value = "";
    });
  }
  await l("updates-close").click();
  await l("files").click();
  await l("updates-open").click();
  await l("updates-action").click();
  for (let i = 0; i < 100 && !(await app.evaluate(() => globalThis.installArgs)); i++) await delay(50);
  assert.deepEqual(await app.evaluate(() => globalThis.installArgs), [true, true]);
  console.log("Schutz vor Datenverlust und Übergabe an den Installer geprüft");
} finally {
  server.close();
  await app?.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 4 });
}
