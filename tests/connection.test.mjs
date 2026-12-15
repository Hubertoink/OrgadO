import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connectionStore } from "../desktop/connection.cjs";
import { agentHandler } from "../scripts/agent.mjs";

test("Ohne Verschlüsselung bleibt der Zugang nur im Arbeitsspeicher", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "OrgadO-no-encryption-"));
  const agent = agentHandler();
  t.after(() => agent.close());
  const storage = {
    isAsyncEncryptionAvailable: async () => false,
    encryptStringAsync: t.mock.fn(),
  };
  const store = connectionStore(dir, storage, agent);
  const { session } = agent.startSession({ model: "gpt-6.2-sol", key: "sk-test-fixture" });
  assert.deepEqual(await store("save", session), { ok: false });
  assert.equal(storage.encryptStringAsync.mock.callCount(), 0);
  assert.deepEqual(await readdir(dir), []);
  assert.equal(agent.lookup(session).saved, false);
});

test("Eine beschädigte Speicherung bleibt bis zum bewussten Löschen erhalten", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "OrgadO-unreadable-"));
  const agent = agentHandler();
  t.after(() => agent.close());
  const file = join(dir, "KI-Verbindung.bin");
  await writeFile(file, "unlesbar");
  const store = connectionStore(
    dir,
    {
      decryptStringAsync: async () => {
        throw Error();
      },
    },
    agent,
  );
  assert.deepEqual(await store("restore"), { ok: false });
  assert.deepEqual(await store("save", "unknown"), { ok: false });
  assert.equal(await readFile(file, "utf8"), "unlesbar");
  assert.deepEqual(await store("forget"), { ok: true });
  assert.deepEqual(await readdir(dir), []);
});

test("Nach zwei Stunden bleiben nur gespeicherte Desktop-Sitzungen aktiv", async (t) => {
  const agent = agentHandler();
  t.after(() => agent.close());
  const data = { model: "gpt-6.2-sol", key: "sk-test-fixture" };
  for (const saved of [true, false]) {
    const { session } = agent.startSession(data, saved);
    agent.lookup(session).used -= 3 * 60 * 60 * 1000;
    const request = Object.assign([Buffer.from(JSON.stringify({ session }))], {
      method: "POST",
      url: "/api/session",
      socket: { localPort: 4178 },
      headers: {
        origin: "http://127.0.0.1:4178",
        host: "127.0.0.1:4178",
        "content-type": "application/json",
        "x-orgado": "1",
      },
    });
    let response;
    await agent.handle(request, {
      writeHead(status) {
        assert.equal(status, 200);
      },
      end(body) {
        response = JSON.parse(body);
      },
    });
    assert.deepEqual(response, saved ? { session, model: data.model } : {});
    assert.equal(!!agent.lookup(session), saved);
  }
});
