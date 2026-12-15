import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createHash } from "node:crypto";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { updateService } from "../desktop/updates.cjs";

async function setup(t) {
  const profile = await mkdtemp(join(tmpdir(), "orgado-update-"));
  t.after(() => rm(profile, { recursive: true, force: true }));
  const updater = new EventEmitter();
  const data = Buffer.from("Testpaket");
  const file = {
    url: "OrgadO-Setup-1.0.0-x64.exe",
    size: data.length,
    sha512: createHash("sha512").update(data).digest("base64"),
  };
  const calls = [],
    states = [];
  updater.installerPath = join(profile, file.url);
  updater.checkForUpdates = async () => ({
    isUpdateAvailable: true,
    updateInfo: { version: "1.0.0", tag: "v1.0.0", files: [file] },
  });
  updater.downloadUpdate = async () => {
    calls.push("download");
    updater.emit("download-progress", { percent: 45.7 });
    await writeFile(updater.installerPath, data);
  };
  updater.quitAndInstall = (...args) => calls.push(args);
  const action = updateService(updater, profile, (state) => states.push(state));
  return { profile, file, updater, calls, states, action };
}

test("Windows-Update braucht getrennte Freigaben für Download und Neustart", async (t) => {
  const { action, updater, calls, states } = await setup(t);
  assert.equal(updater.autoDownload, false);
  assert.equal(updater.autoInstallOnAppQuit, false);
  assert.equal(updater.allowDowngrade, false);
  assert.equal(updater.allowPrerelease, false);
  assert.equal(updater.disableWebInstaller, true);
  assert.equal((await action("check")).phase, "available");
  await action("install");
  assert.deepEqual(calls, []);
  await Promise.all([action("download"), action("download")]);
  assert.ok(states.some((s) => s.phase === "downloading" && s.progress === 45));
  assert.equal((await action("state")).phase, "ready");
  assert.deepEqual(calls, ["download"]);
  await Promise.all([action("install"), action("install")]);
  assert.deepEqual(calls, ["download", [true, true]]);
});

test("Fremde Datei und nachträglich verändertes Update werden abgewiesen", async (t) => {
  const { file, updater, action, calls } = await setup(t);
  const url = file.url;
  file.url = "https://example.com/" + url;
  assert.equal((await action("check")).phase, "error");
  await action("download");
  assert.deepEqual(calls, []);
  file.url = url;
  await action("check");
  await action("download");
  await writeFile(updater.installerPath, "defekt");
  assert.equal((await action("install")).phase, "error");
  assert.deepEqual(calls, ["download"]);
});

test("Update-Suche behält die Einstellung und kann nach Netzwerkfehlern wiederholt werden", async (t) => {
  const { profile, updater, action } = await setup(t);
  assert.equal((await action("state")).automatic, true);
  await action("manual");
  const restarted = updateService(new EventEmitter(), profile, () => {});
  assert.equal((await restarted("state")).automatic, false);
  assert.equal((await restarted("automatic")).automatic, true);
  const check = updater.checkForUpdates;
  updater.checkForUpdates = async () => {
    throw Error("offline");
  };
  assert.equal((await action("check")).failed, "check");
  updater.checkForUpdates = async () => ({ isUpdateAvailable: false });
  assert.equal((await action("check")).phase, "current");
  updater.checkForUpdates = check;
  await action("check");
  updater.downloadUpdate = async () => {
    throw Error("offline");
  };
  assert.equal((await action("download")).failed, "download");
  assert.equal((await action("check")).phase, "available");
});
