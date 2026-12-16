import { _electron as electron } from "playwright";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";
delete process.env.ELECTRON_RUN_AS_NODE;
const profile = await mkdtemp(join(tmpdir(), "OrgadO-desktop-"));
await writeFile(join(profile, "Updates-manuell"), "");
const executablePath = process.argv[2] && resolve(process.argv[2]);
const vault = join(profile, "KI-Verbindung.bin");
for (const restart of [false, true]) {
  const app = await electron.launch({
    executablePath,
    args: [...(!executablePath ? ["."] : []), "--user-data-dir=" + profile],
    timeout: 18000,
  });
  try {
    await app.evaluate(({ session }) => {
      globalThis.apiCalls = 0;
      const net = session.fromPartition("orgado-ai-network");
      net.fetch = async (url, opts) => {
        if (url.endsWith("/v1/models") && !opts.headers && !opts.body)
          return Response.json({ error: { message: "Missing credentials" } }, { status: 401 });
        globalThis.apiCalls++;
        if (opts.headers.Authorization !== "Bearer sk-orgado-fixture")
          return Response.json({}, { status: 401 });
        if (url.includes("/models/")) return Response.json({ id: url.split("/").pop() });
        const request = JSON.parse(opts.body);
        if (
          request.model !== "gpt-6.3-astra" ||
          request.reasoning.effort !== "xhigh" ||
          request.tools?.some((t) => t.type === "web_search")
        )
          throw Error("Falsche Einstellungen");
        return Response.json({
          output: [{ type: "message", content: [{ type: "output_text", text: "Test nach Neustart" }] }],
        });
      };
    });
    const page = await app.firstWindow();
    const l = (id) => page.locator("#agent-" + id);
    page.setDefaultTimeout(5000);
    page.on("pageerror", console.error);
    await page.locator('[data-node="sg2"]').waitFor();
    assert.equal(await page.evaluate(() => !!window.orgadoDesktop), true);
    assert.equal(await app.evaluate(({ app }) => app.getPath("userData")), profile);
    if (!restart) {
      const card = page.locator('[data-node="sg2"] .card');
      const origin = await card.boundingBox();
      const x = origin.x + origin.width / 2,
        y = origin.y + origin.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down({ button: "middle" });
      await page.mouse.move(x + 50, y + 25, { steps: 5 });
      await page.mouse.up({ button: "middle" });
      const moved = await card.boundingBox();
      assert.ok(Math.abs(moved.x - origin.x - 50) < 1.1 && Math.abs(moved.y - origin.y - 25) < 1.1);
      console.log("Ansicht mit Mausrad verschoben");
      await page.locator('[data-node="sg2"]').click();
      await page.locator("#vk").fill("0,875");
      await page.locator("#person-add").click();
      await page.locator(".person-name").fill("Testperson");
      await page.locator("#apply").click();
      assert.match(await readFile(join(profile, "Arbeitsstand.json"), "utf8"), /Testperson/);
      const target = join(profile, "Export.json");
      await app.evaluate(({ dialog }, filePath) => {
        dialog.showSaveDialog = async () => ({ canceled: false, filePath });
      }, target);
      await page.locator("#files").click();
      await page.locator("#save").click();
      await page.locator("#notice").filter({ hasText: "Projekt gespeichert" }).waitFor();
      assert.match(await readFile(target, "utf8"), /Testperson/);
      const exported = JSON.parse(await readFile(target, "utf8"));
      assert.equal(exported.variants[0].units.find((u) => u.id === "sg2").vk, 0.875);
      await page.locator("#toggle-vk").click();
      assert.equal(await page.locator("#chart .vk-badge").count(), 0);
      await page.locator("#assistant").click();
      await page.locator("#agent-check").click();
      assert.match(await readFile(join(profile, "Chatverlauf.json"), "utf8"), /Jugendförderung/);
      await l("setup").click();
      await l("network").locator("summary").click();
      assert.equal(await l("route").inputValue(), "system");
      await l("route").selectOption("manual");
      await l("proxy").fill("http://user:pass@proxy.example.org:8080");
      await l("network-test").click();
      await l("network-result").filter({ hasText: "ohne Anmeldedaten" }).waitFor();
      await l("proxy").fill("http://proxy.example.org:8080");
      await l("network-test").click();
      await l("network-result").filter({ hasText: "OpenAI ist erreichbar" }).waitFor();
      assert.match(await l("network-result").innerText(), /PROXY proxy.example.org:8080/);
      assert.equal(await l("remember").isChecked(), true);
      await l("key").fill("sk-orgado-fixture");
      await l("connect").click();
      await l("input").waitFor();
      await l("settings").click();
      await l("model").selectOption("gpt-6.3-astra");
      await l("connect").click();
      await l("input").waitFor();
      const encrypted = await readFile(vault);
      assert.ok(encrypted.length && !encrypted.includes("sk-orgado-fixture"));
      await l("settings").click();
      await l("key").fill("sk-wrong-key");
      await l("connect").click();
      await l("feedback").filter({ hasText: "abgelehnt" }).waitFor();
      assert.deepEqual(await readFile(vault), encrypted);
      await l("back").click();
      await l("options").locator("summary").click();
      await l("effort").selectOption("xhigh");
      await l("web").uncheck();
      await page.locator("#chat-dock").click();
      await page.locator("#plus").click();
      assert.ok(await page.locator("#agent.docked").isVisible());
      for (const name of ["Arbeitsstand.json", "Chatverlauf.json", "Export.json"])
        assert.doesNotMatch(await readFile(join(profile, name), "utf8"), /sk-orgado-fixture/);
      console.log("Verschlüsselte Speicherung, Modellwechsel und abgelehnter Ersatzschlüssel OK");
    } else {
      assert.match(await page.locator('[data-node="sg2"]').textContent(), /Testperson/);
      assert.equal(await page.locator("#toggle-vk").getAttribute("aria-pressed"), "false");
      await page.locator("#toggle-vk").click();
      assert.equal(await page.locator('[data-node="root"] .vk-badge').textContent(), "Σ 0,875 VK");
      console.log("Stellenanteile und Anzeigeschalter nach Neustart OK");
      await page.locator("#assistant").click();
      assert.ok(await page.locator("#agent.docked").isVisible());
      assert.equal(await l("input").evaluate((el) => getComputedStyle(el).fontSize), "14px");
      console.log("Andocken und feste Chatgröße nach Neustart OK");
      assert.match(await page.locator("#agent-log").textContent(), /Jugendförderung/);
      console.log("Chat nach Neustart wiederhergestellt");
      await l("input").waitFor();
      assert.equal(await app.evaluate(() => globalThis.apiCalls), 0);
      assert.equal(await l("model").inputValue(), "gpt-6.3-astra");
      assert.equal(await l("key").inputValue(), "");
      assert.equal(await l("route").inputValue(), "manual");
      assert.equal(await l("proxy").inputValue(), "http://proxy.example.org:8080");
      assert.equal(await l("effort").inputValue(), "xhigh");
      assert.equal(await l("web").isChecked(), false);
      await l("input").fill("Test");
      await l("send").click();
      await l("log").getByText("Test nach Neustart").waitFor();
      await l("close").click();
      const withHistory = join(profile, "Mit-Verlauf.json");
      await app.evaluate(({ dialog }, filePath) => {
        dialog.showSaveDialog = async () => ({ canceled: false, filePath });
      }, withHistory);
      await page.keyboard.press("Control+s");
      await page.locator("#save-with-chats").check();
      await page.locator("#save-confirm").click();
      await page.locator("#notice").filter({ hasText: "Projekt gespeichert" }).waitFor();
      const file = await readFile(withHistory, "utf8");
      assert.doesNotMatch(file, /sk-orgado-fixture|session|preferences/);
      const thread = JSON.parse(file).chatHistory.threads[0];
      assert.match(thread.turns[0].local, /Jugendförderung/);
      assert.equal(thread.turns[1].result.text, "Test nach Neustart");
      await page.locator("#upload").setInputFiles(withHistory);
      await page.locator("#pop-ok").click();
      await page.locator("#assistant").click();
      await l("log").getByText("Test nach Neustart").waitFor();
      assert.equal(
        JSON.parse(await readFile(join(profile, "Arbeitsstand.json"), "utf8")).chatHistory,
        undefined,
      );
      assert.equal(JSON.parse(await readFile(join(profile, "Chatverlauf.json"), "utf8")).threads.length, 1);
      console.log("Projektdatei mit lokalem Check und KI-Gespräch gespeichert und geöffnet");
      await l("settings").click();
      await l("disconnect").click();
      await l("feedback").filter({ hasText: "gelöscht" }).waitFor();
      await assert.rejects(readFile(vault), { code: "ENOENT" });
      await page.reload();
      await page.locator("#assistant").click();
      await l("setup").click();
      await l("remember").uncheck();
      await l("key").fill("sk-orgado-fixture");
      await l("connect").click();
      await l("input").waitFor();
      await assert.rejects(readFile(vault), { code: "ENOENT" });
      await page.reload();
      await page.locator("#assistant").click();
      await l("setup").click();
      assert.equal(await l("remember").isChecked(), false);
      assert.equal(await l("input").isVisible(), false);
      console.log("KI ohne erneute Anmeldung, Löschen und nur für die Sitzung OK");
    }
    console.log(restart ? "Neustart OK" : "Automatische Sicherung und Export OK");
  } finally {
    await app.close();
  }
}
