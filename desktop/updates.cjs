const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");

function installer(info) {
  const file = info.files?.[0];
  if (
    !/^\d+\.\d+\.\d+$/.test(info.version) ||
    info.tag !== "v" + info.version ||
    info.files?.length !== 1 ||
    file.url !== "OrgadO-Setup-" + info.version + "-x64.exe" ||
    !/^[A-Za-z0-9+/]{86}==$/.test(file.sha512) ||
    !Number.isSafeInteger(file.size) ||
    file.size <= 0 ||
    info.packages
  )
    throw Error("Ungültiges Update");
  return file;
}

function updateService(updater, profile, notify) {
  const manual = path.join(profile, "Updates-manuell");
  let state = { phase: "idle", automatic: !fs.existsSync(manual) };
  let file;
  updater.autoDownload = false;
  updater.autoInstallOnAppQuit = false;
  updater.allowPrerelease = false;
  updater.allowDowngrade = false;
  updater.disableWebInstaller = true;
  function set(changes) {
    state = { ...state, ...changes };
    notify(state);
  }
  updater.on("download-progress", ({ percent }) => {
    if (state.phase === "downloading") set({ progress: Math.max(0, Math.min(100, Math.floor(percent))) });
  });
  // Check and download errors also reject their promises. Installation reports errors via events.
  updater.on("error", () => {
    if (state.phase === "installing") set({ phase: "error", failed: "install" });
  });
  return async function action(command) {
    const { phase } = state;
    try {
      if (command === "manual" || command === "automatic") {
        if (command === "automatic") fs.rmSync(manual, { force: true });
        else fs.writeFileSync(manual, "");
        set({ automatic: command === "automatic", preferenceError: false });
      } else if (command === "check" && ["idle", "current", "error"].includes(phase)) {
        set({ phase: "checking" });
        const result = await updater.checkForUpdates();
        if (!result) throw Error();
        if (result.isUpdateAvailable) {
          file = installer(result.updateInfo);
          set({ phase: "available", version: result.updateInfo.version, size: file.size });
        } else set({ phase: "current" });
      } else if (command === "download" && phase === "available") {
        set({ phase: "downloading", progress: 0 });
        await updater.downloadUpdate();
        set({ phase: "ready" });
      } else if (command === "install" && phase === "ready") {
        set({ phase: "installing" });
        // The installer may have been left in the cache while the user continued working.
        const hash = createHash("sha512");
        for await (const chunk of fs.createReadStream(updater.installerPath)) hash.update(chunk);
        if (hash.digest("base64") !== file.sha512) throw Error();
        updater.quitAndInstall(true, true);
      }
    } catch {
      if (command === "manual" || command === "automatic") set({ preferenceError: true });
      else set({ phase: "error", failed: command });
    }
    return state;
  };
}
module.exports = { updateService };
