const fs = require("node:fs/promises");
const path = require("node:path");

// Keep credential operations in the main process. No HTTP endpoint can open the vault.
function connectionStore(directory, safeStorage, agent) {
  const file = path.join(directory, "KI-Verbindung.bin");
  let active;
  async function write({ key, model, proxy }) {
    if (process.platform !== "win32" || !(await safeStorage.isAsyncEncryptionAvailable()))
      throw Error("Verschlüsselung nicht verfügbar");
    const bytes = await safeStorage.encryptStringAsync(JSON.stringify({ version: 1, key, model, proxy }));
    try {
      await fs.writeFile(file + ".tmp", bytes, { flush: true });
      await fs.rename(file + ".tmp", file);
    } finally {
      await fs.rm(file + ".tmp", { force: true });
    }
  }
  async function run(action, id) {
    if (action === "forget") {
      await fs.rm(file, { force: true });
      await fs.rm(file + ".tmp", { force: true });
      agent.revoke(active);
      active = undefined;
      return { ok: true };
    }
    if (action === "save") {
      const session = agent.lookup(id);
      if (!session) throw Error();
      await write(session);
      session.saved = true;
      if (active !== id) agent.revoke(active);
      active = id;
      return { ok: true };
    }
    if (action !== "restore" || process.platform !== "win32") throw Error();
    let bytes;
    try {
      bytes = await fs.readFile(file);
    } catch (error) {
      if (error.code === "ENOENT") return { ok: true };
      throw error;
    }
    const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(bytes);
    const connection = JSON.parse(result);
    if (connection.version !== 1) throw Error();
    const session = agent.startSession(connection, true);
    agent.revoke(active);
    active = session.session;
    if (shouldReEncrypt) await write(connection).catch(() => {});
    return { ok: true, session };
  }
  // Serialize saves, deletion and reloads, even when the window reloads mid-write.
  let queue = Promise.resolve();
  return (action, id) => {
    queue = queue.then(() => run(action, id)).catch(() => ({ ok: false }));
    return queue;
  };
}
module.exports = { connectionStore };
