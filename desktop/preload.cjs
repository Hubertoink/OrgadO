const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("orgadoDesktop", {
  update: (action) => ipcRenderer.invoke("update:action", action),
  onUpdate: (callback) => {
    ipcRenderer.on("update:state", (_event, state) => callback(state));
  },
  testNetwork: (proxy) => ipcRenderer.invoke("ai:test-network", proxy),
  connection: (action, id) => ipcRenderer.invoke("ai:connection", action, id),
  chats: (data) => ipcRenderer.sendSync("chats:data", data),
  load: () => ipcRenderer.sendSync("project:data"),
  persist: (data) => ipcRenderer.sendSync("project:data", data),
  save: (data) => ipcRenderer.invoke("project:save", data),
});
