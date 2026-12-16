const { app, BrowserWindow, dialog, ipcMain, shell, safeStorage, session } = require("electron");
const { connectionStore } = require("./connection.cjs");
const { updateService } = require("./updates.cjs");
const fs = require("node:fs");
const path = require("node:path");
const { once } = require("node:events");
let server, win;
app.setName("OrgadO");
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (win) {
      win.restore();
      win.focus();
    }
  });
  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", () => {
    server?.close();
    server?.closeAllConnections();
  });
  app
    .whenReady()
    .then(start)
    .catch((error) => {
      dialog.showErrorBox("OrgadO", error.message);
      app.quit();
    });
}
async function start() {
  const { appServer } = await import("../scripts/serve.mjs");
  const { validate } = await import("../src/model.js");
  const { aiNetwork } = await import("../scripts/ai-network.mjs");
  const network = aiNetwork(session);
  server = appServer(network.request);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = "http://127.0.0.1:" + server.address().port + "/";
  const file = path.join(app.getPath("userData"), "Arbeitsstand.json");
  const trusted = (event) =>
    event.senderFrame === win.webContents.mainFrame && event.senderFrame.url === address;
  ipcMain.handle("ai:test-network", (event, proxy) => (trusted(event) ? network.test(proxy) : { ok: false }));
  const connection = connectionStore(app.getPath("userData"), safeStorage, server.agent);
  const updates =
    app.isPackaged && process.platform === "win32" && !process.env.PORTABLE_EXECUTABLE_FILE
      ? updateService(require("electron-updater").autoUpdater, app.getPath("userData"), (state) => {
          if (!win.isDestroyed()) win.webContents.send("update:state", state);
        })
      : null;
  ipcMain.handle("update:action", (event, action) => (updates && trusted(event) ? updates(action) : null));
  ipcMain.handle("ai:connection", (event, action, id) =>
    trusted(event) ? connection(action, id) : { ok: false },
  );
  const chatsFile = path.join(app.getPath("userData"), "Chatverlauf.json");
  ipcMain.on("chats:data", (event, data) => {
    if (!trusted(event)) {
      event.returnValue = false;
      return;
    }
    try {
      if (data === undefined) {
        event.returnValue = fs.existsSync(chatsFile) ? fs.readFileSync(chatsFile, "utf8") : null;
        return;
      }
      if (typeof data !== "string" || !Array.isArray(JSON.parse(data).threads)) throw Error();
      fs.writeFileSync(chatsFile + ".tmp", data);
      fs.renameSync(chatsFile + ".tmp", chatsFile);
      event.returnValue = true;
    } catch {
      event.returnValue = false;
    }
  });
  ipcMain.on("project:data", (event, data) => {
    event.returnValue = projectData(event, data);
  });
  function projectData(event, data) {
    if (!trusted(event)) return false;
    try {
      if (data === undefined) return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
      validate(JSON.parse(data));
      fs.writeFileSync(file + ".tmp", data, { flush: true });
      fs.renameSync(file + ".tmp", file);
      return true;
    } catch {
      return false;
    }
  }
  ipcMain.handle("project:save", async (event, data) => {
    if (!trusted(event)) return false;
    try {
      const db = validate(JSON.parse(data));
      const name = db.variants[0].units.find((u) => u.id === "root").name.replace(/[<>:"/\\|?*]/g, "-");
      const result = await dialog.showSaveDialog(win, {
        title: "Projekt speichern",
        defaultPath: "OrgadO - " + name + (db.chatHistory ? " mit KI-Verlauf" : "") + ".json",
        filters: [{ name: "OrgadO-Projekt", extensions: ["json"] }],
      });
      if (result.canceled) return null;
      fs.writeFileSync(result.filePath, JSON.stringify(db, null, 2), { flush: true });
      return true;
    } catch {
      return false;
    }
  });
  win = new BrowserWindow({
    width: 1450,
    height: 940,
    minWidth: 775,
    minHeight: 580,
    title: "OrgadO",
    backgroundColor: "#fcfcfa",
    icon: path.join(__dirname, "../public/icon-512.png"),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.removeMenu();
  win.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) shell.openExternal(url).catch(() => {});
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  await win.loadURL(address);
}
