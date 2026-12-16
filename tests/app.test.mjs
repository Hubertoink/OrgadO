import { zipSync, strToU8 } from "fflate";
import { readFile } from "node:fs/promises";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { once } from "node:events";
import { chromium } from "playwright";
import { appServer } from "../scripts/serve.mjs";
import { storageKey, example, validate } from "../src/model.js";

const server = appServer();
let browser, url;
before(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  url = "http://127.0.0.1:" + server.address().port + "/";
  browser = await chromium.launch();
});
after(async () => {
  server.close();
  await browser?.close();
});

async function setup(t, options = {}, address = url) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
    ...options,
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.setDefaultTimeout(4000);
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  await page.goto(address);
  const l = (selector) => page.locator(selector);
  const card = (id) => l('[data-node="' + id + '"] .card');
  const state = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), storageKey);
  const center = async (el) => {
    const r = await el.boundingBox();
    return [r.x + r.width / 2, r.y + r.height / 2];
  };
  const drag = async (id, target) => {
    await page.mouse.move(...(await center(card(id))));
    await page.mouse.down();
    await page.mouse.move(...(Array.isArray(target) ? target : await center(target)), { steps: 5 });
    await page.mouse.up();
  };
  const action = (label) => l("#choices").getByRole("button", { name: label, exact: true });
  return { page, l, card, state, center, drag, action };
}

test("Stabsstelle und Referat mit eigenen Farben anlegen, kopieren und exportieren", async (t) => {
  const { page, l, card, state, drag } = await setup(t);
  for (const [type, name, color] of [
    ["Stabsstelle", "Strategie", "Petrol"],
    ["Referat", "Bildung", "Salbei"],
  ]) {
    await l('[data-add="sg2"]').click();
    assert.equal(await l("#color-preview").textContent(), "Automatisch");
    await l("#name").fill(name);
    await l("#type").selectOption(type);
    await page.getByRole("radio", { name: color }).check();
    assert.equal(await l("#color-preview").textContent(), color);
    await l("#apply").click();
    const u = validate(await state()).variants[0].units.at(-1);
    assert.equal(u.type, type);
    assert.equal(u.color, color);
    assert.equal(u.parent, "sg2");
  }
  await page.reload();
  const [staff, section] = (await state()).variants[0].units.slice(-2);
  for (const u of [staff, section]) {
    const node = l('[data-node="' + u.id + '"]');
    assert.equal(await node.locator("text").first().textContent(), u.type);
    assert.equal(await node.locator("text").last().getAttribute("fill"), u === staff ? "#ffffff" : "#202839");
  }
  await l("#files").click();
  const download = page.waitForEvent("download");
  await l("#export").click();
  let svg = "";
  for await (const chunk of await (await download).createReadStream()) svg += chunk;
  assert.match(svg, /fill="#14666b"/);
  assert.match(svg, /fill="#c8e3c9"/);
  await drag(staff.id, l('[data-stand="v1"]'));
  const copy = validate(await state()).variants[1].units.at(-1);
  assert.equal(copy.color, "Petrol");
  assert.equal(await card(copy.id).getAttribute("fill"), "#14666b");
});

test("Farbe pro Variante ändern, vergleichen und zurücksetzen", async (t) => {
  const { page, card, l, state } = await setup(t);
  await l('[data-stand="v1"]').click();
  for (const id of ["root", "sg1", "haus0"]) {
    await card(id).click();
    await page.getByRole("radio", { name: "Sand" }).check();
    await l("#apply").click();
    assert.equal(await card(id).getAttribute("fill"), "#f6d79e");
  }
  assert.ok((await state()).variants[0].units.every((u) => !u.color));
  await l("#show-compare").click();
  assert.equal(await l("#comparison tr").filter({ hasText: "Kartenfarbe" }).count(), 3);
  await l("#show-chart").click();
  await card("sg1").click();
  await l("#reset-color").click();
  assert.equal(await l("#color-preview").textContent(), "Automatisch");
  await l("#scope").selectOption("Zentral");
  await l("#apply").click();
  assert.equal(await card("sg1").getAttribute("fill"), "#41485b");
  await l("#undo").click();
  assert.equal(await card("sg1").getAttribute("fill"), "#f6d79e");
});

test("Projekte mit unbekannten Farbangaben werden abgewiesen", () => {
  const db = example();
  db.variants[0].units[0].color = "unbekannt";
  assert.throws(() => validate(db), /Ungültiges/);
});

test("Stabsstellen mit Untereinheiten liegen zwischen Leitung und Sachgebieten", async (t) => {
  const { l, card, state, page } = await setup(t);
  async function add(parent, type, name) {
    await l('[data-add="' + parent + '"]').click();
    await l("#type").selectOption(type);
    await l("#name").fill(name);
    await l("#apply").click();
    return (await state()).variants[0].units.at(-1).id;
  }
  const staff = await add("root", "Stabsstelle", "Koordinierungsstelle");
  const child = await add(staff, "Team", "Planung");
  const other = await add("root", "Stabsstelle", "Controlling");
  await page.reload();
  const [a, b, c, d, sg] = await Promise.all(
    ["root", staff, child, other, "sg4"].map((id) => card(id).boundingBox()),
  );
  assert.ok(b.x + b.width < a.x + a.width / 2);
  assert.ok(a.y + a.height < b.y && b.y + b.height < c.y && c.y + c.height < d.y && d.y + d.height < sg.y);
  await card(staff).click();
  await l("#staff-layout").selectOption("line");
  await l("#apply").click();
  assert.equal((await card(staff).boundingBox()).y, (await card("sg4").boundingBox()).y);
  assert.equal((await state()).variants[0].units.find((u) => u.id === staff).parent, "root");
  await l("#undo").click();
  assert.ok((await card(staff).boundingBox()).y < (await card("sg4").boundingBox()).y);
});

test("Lokaler Strukturcheck in der Einzeldatei ohne KI-Zugang", async (t) => {
  const { l, page } = await setup(
    t,
    { viewport: { width: 375, height: 720 } },
    pathToFileURL("OrgadO.html").href,
  );
  const requests = [];
  page.on("request", (r) => requests.push(r.url()));
  await l("#assistant").click();
  await l("#agent-check").click();
  assert.match(await l("#agent-log").textContent(), /Jugendförderung \(9\)/);
  await l("#agent-settings").click();
  assert.ok(await l("#agent-key").isDisabled());
  assert.deepEqual(requests, []);
});

test("KI-Chat mit simuliertem Anbieter, Kontextfreigabe und Trennung", async (t) => {
  const calls = [];
  const instance = appServer(async (url, options) => {
    calls.push({ url, options });
    if (options.headers.Authorization === "Bearer invalid-test") return Response.json({}, { status: 401 });
    if (url.endsWith("/models/gpt-6.2-sol")) return Response.json({ id: "gpt-6.2-sol" });
    return Response.json({
      output: [
        { type: "reasoning" },
        { type: "message", content: [{ type: "output_text", text: "<b>Vorschlag</b>" }] },
      ],
    });
  });
  instance.listen(0, "127.0.0.1");
  await once(instance, "listening");
  t.after(() => instance.close());
  const { page, l } = await setup(t, {}, "http://127.0.0.1:" + instance.address().port + "/");
  await l("#assistant").click();
  await l("#agent-setup").click();
  await l("#agent-key").fill("invalid-test");
  await l("#agent-connect").click();
  await l("#agent-feedback").filter({ hasText: "abgelehnt" }).waitFor();
  await l("#agent-key").fill("sk-test-fixture");
  await l("#agent-connect").click();
  await l("#agent-input").waitFor();
  async function ask(question) {
    await l("#agent-input").fill(question);
    await l("#agent-send").click();
    await l("#agent-wait").waitFor({ state: "hidden" });
    return JSON.parse(calls.at(-1).options.body);
  }
  const first = await ask("Wie funktioniert ein Organigramm?");
  assert.ok(!(await l("#agent-options").evaluate((d) => d.open)));
  assert.equal(first.input.length, 2);
  assert.equal(first.tool_choice, "auto");
  assert.equal(first.reasoning.effort, "high");
  assert.deepEqual(
    first.tools.map((t) => t.name || t.type),
    ["web_search", "propose_variant"],
  );
  assert.equal(first.tools[1].strict, true);
  assert.equal(first.tools[1].parameters.type, "object");
  const stands = JSON.parse(first.input[0].content.split("\n")[1]);
  assert.deepEqual(stands, example().variants);
  assert.doesNotMatch(first.input[0].content, /sk-test-fixture/);
  assert.equal(await l("#agent-log .error,.proposal").count(), 0);
  assert.equal(first.store, false);
  assert.equal(calls.at(-1).url, "https://api.openai.com/v1/responses");
  assert.equal(await l("#agent-log .answer p").textContent(), "<b>Vorschlag</b>");
  assert.equal(await l("#agent-log b").count(), 0);
  const next = await ask("Welche Alternativen gibt es?");
  assert.equal(next.input[2].role, "assistant");
  await l("#agent-options summary").click();
  await l("#agent-scope").selectOption("structure");
  const structure = await ask("Prüfe die Hierarchie");
  assert.equal(structure.input.length, 2);
  assert.match(structure.input[0].content, /Jugendförderung/);
  assert.doesNotMatch(structure.input[0].content, /tasks|audience|principles|note/);
  await l("#agent-options summary").click();
  await l("#agent-scope").selectOption("none");
  await l("#agent-web").uncheck();
  const chat = await ask("Nur diese Frage");
  assert.deepEqual(chat.input, [{ role: "user", content: "Nur diese Frage" }]);
  assert.equal(chat.tools, undefined);
  await l("#agent-close").click();
  await l('[data-stand="v2"]').click();
  await l("#assistant").click();
  assert.match(await l("#agent-log").textContent(), /Nur diese Frage/);
  assert.equal(await l("#agent-scope").inputValue(), "none");
  assert.doesNotMatch(await page.evaluate(() => JSON.stringify(localStorage)), /sk-test-fixture/);
  assert.doesNotMatch(await page.evaluate((k) => localStorage.getItem(k), storageKey), /Vorschlag/);
  await l("#agent-settings").click();
  await l("#agent-disconnect").click();
  await l("#agent-disconnect").waitFor({ state: "hidden" });
  assert.ok(await l("#agent-send").isDisabled());
});

async function saveCopy(page) {
  const ready = page.waitForEvent("download");
  await page.locator("#save-confirm").click();
  const download = await ready;
  return JSON.parse(await readFile(await download.path(), "utf8"));
}
async function openCopy(page, file) {
  await page.locator("#upload").setInputFiles({
    name: "Projekt.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(file)),
  });
  await page.locator("#popup").waitFor();
}

test("Projektdatei mit ausgewähltem Verlauf auf einem zweiten Gerät öffnen und fortsetzen", async (t) => {
  const calls = [];
  const instance = appServer(async (url, opts) => {
    if (url.includes("/models/")) return Response.json({ id: "gpt-6.2-sol" });
    const request = JSON.parse(opts.body);
    calls.push(request);
    return Response.json({
      output: [
        {
          type: "message",
          content: [
            {
              type: "output_text",
              text: "**Antwort** zum Entwurf",
              annotations: [
                {
                  type: "url_citation",
                  url: "https://example.org/beleg",
                  title: "Beleg",
                  start_index: 0,
                  end_index: 0,
                },
              ],
            },
          ],
        },
      ],
    });
  });
  instance.listen(0, "127.0.0.1");
  await once(instance, "listening");
  t.after(() => instance.close());
  const url = "http://127.0.0.1:" + instance.address().port + "/";
  const { page, l } = await setup(t, {}, url);
  const login = async (q) => {
    await q("#agent-setup").click();
    await q("#agent-key").fill("sk-test-fixture");
    await q("#agent-connect").click();
    await q("#agent-input").waitFor();
  };
  await l("#assistant").click();
  await login(l);
  await l("#agent-input").fill("Vertraulicher erster Chat");
  await l("#agent-send").click();
  await l(".answer").waitFor();
  await l("#agent-clear").click();
  await l("#agent-input").fill("Wie ist dieser Entwurf?");
  await l("#agent-files").setInputFiles("public/icon-192.png");
  await l("#agent-attachments img").waitFor();
  await l("#agent-send").click();
  await l(".answer").waitFor();
  await l("#agent-close").click();
  await page.keyboard.press("Control+s");
  assert.ok(!(await l("#save-with-chats").isChecked()));
  const plain = await saveCopy(page);
  assert.deepEqual(plain, example());
  await l("#files").click();
  await l("#save").click();
  await l("#save-with-chats").check();
  assert.equal(await l("#save-chat-list input:checked").count(), 2);
  await l("#save-chat-list label").filter({ hasText: "Vertraulicher" }).locator("input").uncheck();
  const file = await saveCopy(page);
  assert.equal(file.chatHistory.threads.length, 1);
  assert.equal(file.chatHistory.active, file.chatHistory.threads[0].id);
  assert.doesNotMatch(
    JSON.stringify(file),
    /Vertraulicher|sk-test-fixture|base64|data:image|icon-192|session|preferences/,
  );
  const other = await setup(t, {}, url);
  await openCopy(other.page, file);
  await other.l("#open-with-chats").uncheck();
  await other.l("#pop-ok").click();
  await other.l("#assistant").click();
  assert.equal(await other.l(".answer").count(), 0);
  await other.l("#agent-check").click();
  await other.l("#agent-close").click();
  for (let i = 0; i < 2; i++) {
    await openCopy(other.page, file);
    assert.ok(await other.l("#open-with-chats").isChecked());
    await other.l("#pop-ok").click();
    assert.deepEqual(await other.state(), plain);
  }
  await other.page.reload();
  await other.l("#assistant").click();
  await other.l(".answer strong").filter({ hasText: "Antwort" }).waitFor();
  assert.equal(await other.l(".report a").getAttribute("href"), "https://example.org/beleg");
  await other.l("#agent-history").click();
  assert.equal(await other.l("#chat-list strong").count(), 2);
  await other.l("#agent-history").click();
  assert.equal(calls.length, 2);
  await login(other.l);
  await other.l("#agent-input").fill("Und die Alternative?");
  await other.l("#agent-send").click();
  await other.l(".answer").nth(1).waitFor();
  assert.equal(calls[2].input[1].content, "Wie ist dieser Entwurf?");
  assert.match(calls[2].input[2].content, /Antwort/);
  assert.doesNotMatch(JSON.stringify(calls[2]), /Vertraulicher|base64|data:image/);
  await other.l("#agent-close").click();
  await openCopy(other.page, file);
  await other.l("#pop-ok").click();
  await other.l("#assistant").click();
  assert.equal(await other.l(".answer").count(), 1);
  await other.l("#agent-history").click();
  assert.equal(await other.l("#chat-list strong").count(), 3);
  await other.l("#agent-close").click();
  await other.page.keyboard.press("Control+z");
  await other.l("#assistant").click();
  assert.equal(await other.l(".answer").count(), 2);
  await other.l("#agent-close").click();
  await other.page.keyboard.press("Control+y");
  await other.page.keyboard.press("Control+s");
  assert.ok(!(await other.l("#save-with-chats").isChecked()));
  await other.l("#save-with-chats").check();
  assert.equal(await other.l("#save-chat-list input:checked").count(), 1);
  assert.equal(await other.l("#save-other-list input:checked").count(), 0);
  await other.l("#save-with-chats").uncheck();
  assert.deepEqual(await saveCopy(other.page), plain);
});

test("Projektwechsel trennt die Vorauswahl und ein beschädigter Verlauf blockiert das Projekt nicht", async (t) => {
  const { page, l, state } = await setup(t);
  const check = async () => {
    await l("#assistant").click();
    await l("#agent-check").click();
    await l("#agent-close").click();
  };
  await check();
  await l("#files").click();
  await l("#new").click();
  await l("#pop-name").fill("Neues Projekt");
  await l("#pop-ok").click();
  await check();
  await page.keyboard.press("Control+s");
  await l("#save-with-chats").check();
  assert.equal(await l("#save-chat-list input:checked").count(), 1);
  assert.equal(await l("#save-other-list input:checked").count(), 0);
  await l("#save-chat-list input").uncheck();
  assert.ok(await l("#save-confirm").isDisabled());
  await l("#save-chat-list input").check();
  const file = await saveCopy(page);
  assert.doesNotMatch(JSON.stringify(file), /Jugendförderung/);
  const damaged = { ...example(), chatHistory: file.chatHistory };
  damaged.chatHistory.threads[0].turns = [
    {
      stand: "Ist-Stand",
      prompt: "X",
      result: {
        text: "X",
        citations: [{ title: "Unzulässig", url: "javascript:alert(1)", start: 0, end: 0 }],
      },
    },
  ];
  await openCopy(page, damaged);
  assert.match(await l("#pop-text").textContent(), /nicht lesbar/);
  assert.ok(await l("#open-chat-label").isHidden());
  await l("#pop-ok").click();
  assert.deepEqual(await state(), example());
  await l("#assistant").click();
  assert.equal(await l("#agent-log article").count(), 0);
});

test("Chat und Verlauf behalten ihre Breite und verwenden auch mit alten Einstellungen 14 px", async (t) => {
  const { page, l, center } = await setup(t);
  await page.evaluate(() =>
    localStorage.setItem(
      "orgado.chats.1",
      JSON.stringify({
        threads: [],
        preferences: { view: { size: 22 } },
      }),
    ),
  );
  await page.reload();
  const width = async () => (await l("#agent").boundingBox()).width;
  const font = (selector) =>
    l(selector)
      .first()
      .evaluate((el) => getComputedStyle(el).fontSize);
  await l("#assistant").click();
  await l("#agent-check").click();
  const [x, y] = await center(l("#chat-grip"));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 220, y, { steps: 6 });
  await page.mouse.up();
  assert.equal(await width(), 780);
  assert.ok(await l("#agent-log .local").isVisible());
  await l("#chat-grip").press("ArrowLeft");
  assert.equal(await width(), 820);
  assert.equal(await l("#chat-larger, #chat-smaller, #chat-size").count(), 0);
  assert.equal(await font("#agent-log .local"), "14px");
  assert.equal(await font("#agent-input"), "14px");
  await l("#agent-history").click();
  await l("#chat-expand").click({ position: { x: 2, y: 2 } });
  assert.equal(await width(), 1440);
  assert.equal(await font("#chat-list strong"), "14px");
  await l("#chat-list strong").click();
  assert.ok(await l("#agent-log .local").isVisible());
  await page.reload();
  await l("#assistant").click();
  assert.equal(await width(), 1440);
  assert.equal(await font("#agent-log .local"), "14px");
  await l("#chat-expand").click();
  assert.equal(await width(), 820);
  await l("#chat-grip").dblclick();
  assert.equal(await width(), 560);
  await page.setViewportSize({ width: 350, height: 700 });
  assert.equal(await width(), 350);
  assert.ok(await l("#chat-expand").isHidden());
  assert.ok(await l("#chat-grip").isHidden());
  await l("#chat-dock").waitFor({ state: "hidden" });
  assert.equal(await font("#agent-log .local"), "14px");
  assert.ok(await l("#agent").evaluate((el) => el.scrollWidth <= el.clientWidth));
});

test("Angedockter Chat lässt Zoomen, Bearbeiten, Rückgängig und Vergleichen zu", async (t) => {
  const { page, l, card } = await setup(t);
  await l("#assistant").click();
  await l("#agent-check").click();
  const chat = await l("#agent-log").textContent();
  await l("#chat-dock").click();
  await l("#agent.docked[open]").waitFor();
  assert.equal(await l("#agent:modal").count(), 0);
  assert.equal((await l("#canvas").boundingBox()).width, 880);
  const scale = await l("#scale").textContent();
  await l("#plus").click();
  assert.notEqual(await l("#scale").textContent(), scale);
  await card("sg4").click();
  await l("#name").fill("Neue Mitte");
  await l("#apply").click();
  assert.match(await l('[data-node="sg4"]').textContent(), /Neue Mitte/);
  await l("#canvas").press("Control+z");
  assert.doesNotMatch(await l('[data-node="sg4"]').textContent(), /Neue Mitte/);
  await l("#show-compare").click();
  assert.ok(await l("#compare").isVisible());
  assert.ok(await l("#agent-log").isVisible());
  await l("#show-chart").click();
  await l("#chat-grip").press("ArrowLeft");
  assert.equal((await l("#canvas").boundingBox()).width, 840);
  await l("#chat-expand").click();
  assert.ok(await l("#agent:modal").isVisible());
  await l("#chat-expand").click();
  assert.ok(await l("#agent.docked").isVisible());
  assert.equal(await l("#agent-log").textContent(), chat);
  await l("#agent-close").click();
  assert.equal((await l("#canvas").boundingBox()).width, 1440);
  await page.reload();
  await l("#assistant").click();
  assert.equal((await l("#canvas").boundingBox()).width, 840);
  await page.setViewportSize({ width: 775, height: 580 });
  await l('#chat-grip[aria-valuenow="355"]').waitFor();
  assert.equal((await l("#canvas").boundingBox()).width, 420);
  assert.equal((await l("#agent").boundingBox()).x, 420);
  await page.setViewportSize({ width: 390, height: 700 });
  await l("#agent:modal").waitFor();
  await l("#chat-dock").waitFor({ state: "hidden" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await l("#agent.docked").waitFor();
  await l("#chat-dock").click();
  assert.ok(await l("#agent:modal").isVisible());
  await page.mouse.click(100, 300);
  assert.ok(await l("#agent").isHidden());
});

test("Assistent überlagert die Ansicht und schließt bei Außenklick", async (t) => {
  const { page, l, card } = await setup(t);
  const before = await card("sg4").boundingBox();
  await l("#assistant").click();
  assert.ok(await l("#agent").evaluate((d) => d.matches(":modal")));
  assert.deepEqual(await card("sg4").boundingBox(), before);
  await page.mouse.click(100, 300);
  assert.ok(await l("#agent").isHidden());
  await l("#assistant").click();
  await page.keyboard.press("Escape");
  assert.ok(await l("#agent").isHidden());
});

test("Personen und Quellen werden je Variante gespeichert und verglichen", async (t) => {
  const { page, l, card, state } = await setup(t);
  await card("sg4").click();
  await l("#person-add").click();
  assert.equal(await l(".person-role").inputValue(), "Sachgebietsleitung");
  await l(".person-name").fill("Mara Beispiel");
  await l(".person-source").fill("https://example.org/public");
  await l("#person-add").click();
  await l(".person-name").last().fill("Luis Beispiel");
  await l("#apply").click();
  await page.reload();
  const data = validate(await state());
  assert.equal(data.variants[0].units.find((u) => u.id === "sg4").people[1].role, "Stellvertretung");
  assert.match(await l('[data-node="sg4"]').textContent(), /Mara Beispiel/);
  await l("#show-compare").click();
  assert.match(await l("#comparison").textContent(), /Besetzung/);
  assert.match(await l("#comparison").textContent(), /Luis Beispiel/);
});

test("Früherer Entwurf ohne Änderungsliste lässt sich prüfen und in der passenden Variante übernehmen", async (t) => {
  const { page, l, state } = await setup(t);
  const db = example();
  db.current = "v2";
  const variant = db.variants[2];
  variant.name = "Variante 4";
  const group = variant.units.find((u) => u.id === "sg8");
  group.tasks = "Manuell ergänzt";
  group.vk = 1.5;
  const turn = {
    stand: variant.name,
    prompt: "Passe die Aufgaben und die Ausrichtung an.",
    stamp: "0".repeat(64),
    result: {
      text: "Vorschlag",
      citations: [],
      plan: {
        name: "Variante 4 – Regional",
        analysis: "Kurze Notiz",
        operations: [
          { action: "scope", id: group.id, value: "Dezentral" },
          { action: "tasks", id: group.id, tasks: "Lokale Koordination" },
        ],
      },
    },
  };
  const thread = {
    id: "test",
    title: "Früherer Entwurf",
    stand: turn.stand,
    time: Date.now(),
    turns: [turn],
  };
  await page.evaluate(
    ({ key, db, thread }) => {
      localStorage.setItem(key, JSON.stringify(db));
      localStorage.setItem("orgado.chats.1", JSON.stringify({ active: thread.id, threads: [thread] }));
    },
    { key: storageKey, db, thread },
  );
  await page.reload();
  await page.keyboard.press("Control+s");
  await l("#save-with-chats").check();
  const saved = (await saveCopy(page)).chatHistory.threads[0].turns[0];
  assert.deepEqual(saved.result.plan, turn.result.plan);
  assert.equal(saved.stamp, turn.stamp);
  await l("#assistant").click();
  await l(".earlier-plan > summary").click();
  await l(".proposal li").first().waitFor();
  assert.equal(await l(".proposal li").count(), 2);
  assert.match(await l(".proposal").innerText(), /Zentral → Dezentral/);
  assert.match(await l(".proposal").innerText(), /Lokale Koordination/);
  await l(".previous-tasks summary").click();
  assert.match(await l(".proposal").innerText(), /Manuell ergänzt/);
  assert.deepEqual(await state(), db);
  await page.getByRole("button", { name: "In „Variante 4“ übernehmen" }).click();
  const updated = structuredClone(db);
  Object.assign(
    updated.variants[2].units.find((u) => u.id === group.id),
    { tasks: "Lokale Koordination", scope: "Dezentral" },
  );
  assert.deepEqual(validate(await state()), updated);
  await l("#undo").click();
  assert.deepEqual(await state(), db);
  await l("#redo").click();
  assert.deepEqual(await state(), updated);
  await page.reload();
  await l("#assistant").click();
  await l(".earlier-plan > summary").click();
  await l(".proposal").waitFor();
  assert.match(await l(".proposal").innerText(), /bereits enthalten/);
  assert.equal(await l(".proposal button").count(), 0);
});

test("Alte Vorschläge ohne eindeutiges Ziel oder mit ungültigen Einheiten bleiben gesperrt", async (t) => {
  const { page, l, state } = await setup(t);
  const db = example();
  db.current = "v1";
  db.variants[2].name = db.variants[1].name;
  const stand = db.variants[1].name;
  const turns = [
    [undefined, "sg8"],
    ["deleted", "sg8"],
    ["v1", "missing"],
  ].map(([standId, id]) => ({
    stand,
    standId,
    prompt: "Aufgaben ändern",
    result: {
      text: "Test",
      citations: [],
      plan: { name: "Entwurf", analysis: "Test", operations: [{ action: "tasks", id, tasks: "Neu" }] },
    },
  }));
  await page.evaluate(
    ({ key, db, turns }) => {
      localStorage.setItem(key, JSON.stringify(db));
      localStorage.setItem(
        "orgado.chats.1",
        JSON.stringify({ active: "test", threads: [{ id: "test", turns }] }),
      );
    },
    { key: storageKey, db, turns },
  );
  await page.reload();
  await l("#assistant").click();
  for (const summary of await l(".earlier-plan > summary").all()) await summary.click();
  await l(".review-warning").waitFor();
  assert.equal(await l(".earlier-plan p").count(), 3);
  assert.equal(await l(".earlier-plan button").count(), 0);
  assert.deepEqual(await state(), db);
});

test("Wechsel während der KI-Anfrage bindet den Vorschlag an die ursprüngliche Variante", async (t) => {
  let finish;
  const pending = new Promise((resolve) => {
    finish = resolve;
  });
  const plan = {
    name: "Region",
    analysis: "Test",
    operations: [{ action: "tasks", id: "sg8", tasks: "Koordinieren" }],
  };
  const instance = appServer(async (url) => {
    if (url.includes("/models/")) return Response.json({ id: url.split("/").at(-1) });
    await pending;
    return Response.json({
      output: [{ type: "function_call", name: "propose_variant", arguments: JSON.stringify(plan) }],
    });
  });
  instance.listen(0, "127.0.0.1");
  await once(instance, "listening");
  t.after(() => instance.close());
  const { l, state, page, card } = await setup(t, {}, "http://127.0.0.1:" + instance.address().port + "/");
  await l('[data-stand="v1"]').click();
  await l("#assistant").click();
  await l("#chat-dock").click();
  await l("#agent-setup").click();
  await l("#agent-key").fill("sk-test-fixture");
  await l("#agent-connect").click();
  await l("#agent-input").fill("Bitte anpassen");
  await l("#agent-send").click();
  await l('[data-stand="v2"]').click();
  const before = await state();
  finish();
  await l(".earlier-plan > summary").click();
  const turn = await page.evaluate(
    () => JSON.parse(localStorage.getItem("orgado.chats.1")).threads[0].turns[0],
  );
  assert.equal(turn.standId, "v1");
  assert.match(turn.changes[0], /Koordinieren/);
  assert.equal(await l(".proposal button").count(), 0);
  assert.deepEqual(await state(), before);
  await l(".earlier-plan button").click();
  assert.equal((await state()).current, "v1");
  await l(".proposal").waitFor();
  await card("sg8").click();
  await l("#tasks").fill("Neue Aufgabe");
  await l("#apply").click();
  assert.equal(await l(".proposal button").count(), 0);
  await l(".earlier-plan > summary").click();
  await l(".previous-tasks summary").click();
  assert.match(await l(".proposal").innerText(), /Neue Aufgabe/);
  await page.getByRole("button", { name: "Als neue Variante übernehmen" }).click();
  const after = validate(await state());
  assert.equal(after.variants[1].units.find((u) => u.id === "sg8").tasks, "Neue Aufgabe");
  assert.equal(after.variants[3].units.find((u) => u.id === "sg8").tasks, "Koordinieren");
  assert.deepEqual(after.variants[2], before.variants[2]);
});

test("Astra, Webbelege und geprüfte Übernahme als eigenständige Variante", async (t) => {
  const calls = [];
  const source = "https://example.org/leitung";
  const plan = {
    name: "Testentwurf",
    analysis: "Zuständigkeiten bündeln.",
    operations: [
      { action: "move", id: "haus0", parent: "sg3" },
      { action: "person", id: "sg3", role: "Sachgebietsleitung", name: "Anna Test", source },
    ],
  };
  const instance = appServer(async (url, options) => {
    if (url.endsWith("/models/gpt-6.2-astra")) return Response.json({ id: "gpt-6.2-astra" });
    const body = JSON.parse(options.body);
    calls.push(body);
    if (calls.length === 1)
      return Response.json({ output: [{ type: "message", content: [{ text: "Erste Antwort" }] }] });
    return Response.json({
      output: [
        ...(calls.length === 4
          ? []
          : [{ type: "web_search_call", status: "completed", action: { sources: [{ url: source }] } }]),
        { type: "function_call", name: "propose_variant", arguments: JSON.stringify(plan) },
        ...(calls.length >= 3
          ? []
          : [
              {
                type: "message",
                content: [
                  {
                    text: "Siehe [Quelle]",
                    annotations: [
                      { type: "url_citation", url: source, title: "Quelle", start_index: 6, end_index: 14 },
                    ],
                  },
                ],
              },
            ]),
      ],
    });
  });
  instance.listen(0, "127.0.0.1");
  await once(instance, "listening");
  t.after(() => instance.close());
  const { l, state, card } = await setup(t, {}, "http://127.0.0.1:" + instance.address().port + "/");
  await card("sg1").click();
  await l("#person-add").click();
  await l(".person-name").fill("Private Person");
  await l("#vk").fill("1,25");
  await l("#apply").click();
  const before = await state();
  await l("#assistant").click();
  await l("#agent-setup").click();
  await l("#agent-model").selectOption("gpt-6.2-astra");
  await l("#agent-key").fill("sk-test-fixture");
  await l("#agent-connect").click();
  await l("#agent-input").fill("Wer ist eingetragen?");
  await l("#agent-send").click();
  await l("#agent-log .answer").waitFor();
  assert.match(calls[0].input[0].content, /Private Person/);
  assert.match(calls[0].input[0].content, /"vkTotal":1.25/);
  await l("#agent-options summary").click();
  await l("#agent-people").uncheck();
  await l("#agent-effort").selectOption("xhigh");
  await l("#agent-input").fill("Recherchiere und entwirf eine Variante.");
  await l("#agent-send").click();
  await l(".proposal").waitFor();
  assert.deepEqual(await state(), before);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].reasoning.effort, "xhigh");
  assert.equal(calls[1].tools[0].type, "web_search");
  assert.doesNotMatch(JSON.stringify(calls[1]), /Private Person|Erste Antwort/);
  assert.equal(await l("#agent-log a").getAttribute("href"), source);
  await l("#agent-input").fill("Passe diesen Entwurf an");
  await l("#agent-send").click();
  await l(".proposal").nth(1).waitFor();
  assert.match(calls[2].input[2].content, /haus0/);
  assert.equal(await l("#agent-log a").last().getAttribute("href"), source);
  assert.deepEqual(await state(), before);
  await l("#agent-input").fill("Benutze dieselbe Quelle ohne weitere Recherche");
  await l("#agent-send").click();
  await l(".proposal").nth(2).waitFor();
  assert.equal(await l("#agent-log a").count(), 3);
  assert.equal(await l("#agent-log a").last().getAttribute("href"), source);
  await l(".proposal button").last().click();
  const after = validate(await state());
  assert.deepEqual(after.variants.slice(0, 3), before.variants);
  assert.equal(after.variants[3].units.find((u) => u.id === "haus0").parent, "sg3");
  assert.equal(after.variants[3].units.find((u) => u.id === "sg3").people[0].source, source);
  await l("#undo").click();
  assert.deepEqual(await state(), before);
});

test("Freie Einheit platzieren, laden, andocken und lösen", async (t) => {
  const { page, l, card, state, drag } = await setup(t);
  await l("#add").click();
  assert.equal(await l("#parent").inputValue(), "");
  await l("#name").fill("Westbüro");
  await l("#apply").click();
  const last = async () => (await state()).variants[0].units.at(-1);
  const id = (await last()).id;
  assert.equal((await last()).parent, null);
  await drag(id, [373, 265]);
  const point = (await last()).position;
  assert.ok(Number.isFinite(point.x));
  await page.reload();
  assert.deepEqual((await last()).position, point);
  await drag(id, card("sg2"));
  assert.equal((await last()).parent, "sg2");
  assert.equal((await last()).position, undefined);
  await drag(id, [397, 235]);
  assert.equal((await last()).parent, null);
  await l("#undo").click();
  assert.equal((await last()).parent, "sg2");
  await l("#redo").click();
  assert.equal((await last()).parent, null);
  await l("#files").click();
  const download = page.waitForEvent("download");
  await l("#export").click();
  const stream = await (await download).createReadStream();
  let svg = "";
  for await (const chunk of stream) svg += chunk;
  assert.doesNotMatch(svg, /Westbüro|class="adder"| rx="/);
  assert.match(svg, /Jugendförderung/);
});

test("Einzeln kopieren lässt die Kinder zurück, Blätter brauchen keine weitere Auswahl", async (t) => {
  const { page, l, card, action, state } = await setup(t);
  const copy = async (id) => {
    await card(id).click({ button: "right" });
    await action("Kopieren").click();
  };
  await copy("sg1");
  assert.match(await l("#choices").textContent(), /3 Einheiten insgesamt/);
  await action("Nur diese Einheit").click();
  await card("sg8").click({ button: "right" });
  await action("Einfügen").click();
  const before = example().variants[0].units;
  const units = validate(await state()).variants[0].units;
  assert.deepEqual(units.slice(0, -1), before);
  assert.equal(units.at(-1).name, "Nord (Kopie)");
  assert.equal(units.at(-1).parent, "sg8");
  await copy("haus0");
  assert.ok(await l("#ring").isHidden());
  await l('[data-node="sg1"]').focus();
  await page.keyboard.press("Control+c");
  await action("Ganzer Zweig").waitFor();
  await page.keyboard.press("Escape");
  await card("sg3").click({ button: "right" });
  await action("Einfügen").click();
  const latest = validate(await state()).variants[0].units;
  assert.equal(latest.length, before.length + 2);
  assert.equal(latest.at(-1).name, "Jugendhaus Nord (Kopie)");
});

test("Aufgabenkarten vergleichen, ohne die Hierarchie zu verschieben, direkt speichern und rückgängig machen", async (t) => {
  const { l, card, state, page } = await setup(t);
  const button = (id) => l('[data-tasks="' + id + '"]');
  const panel = (id) => l('[data-task-card="' + id + '"]');
  const before = await card("sg4").boundingBox();
  for (const id of ["sg3", "sg4", "sg5"]) {
    await card(id).hover();
    await button(id).click();
    assert.equal(await button(id).getAttribute("aria-expanded"), "true");
  }
  assert.deepEqual(await card("sg4").boundingBox(), before);
  assert.ok(await l("#editor").isHidden());
  const boxes = await l(".task-card").evaluateAll((items) =>
    items.map((item) => item.getBoundingClientRect()),
  );
  assert.equal(boxes.length, 3);
  assert.ok(boxes[0].right <= boxes[1].left && boxes[1].right <= boxes[2].left);
  const p = panel("sg3"),
    input = p.locator("textarea"),
    save = p.locator(".task-save");
  const original = await input.inputValue();
  assert.ok(await save.isHidden());
  await input.click();
  assert.ok(await save.isVisible());
  await input.fill("Neu vor Ort");
  assert.ok(await save.isEnabled());
  await button("sg3").click();
  assert.ok(await p.isHidden());
  await button("sg3").click();
  assert.equal(await input.inputValue(), "Neu vor Ort");
  await save.click();
  const after = validate(await state());
  const expected = example();
  expected.variants[0].units.find((u) => u.id === "sg3").tasks = "Neu vor Ort";
  assert.deepEqual(after, expected);
  await l("#undo").click();
  assert.equal(await input.inputValue(), original);
  await l("#redo").click();
  assert.equal(await input.inputValue(), "Neu vor Ort");
  await l("#plus").click();
  await page.waitForTimeout(70);
  assert.notEqual((await p.boundingBox()).x, boxes[0].x);
  await button("sg3").click();
  assert.equal(await l(".task-card:visible").count(), 2);
  await page.reload();
  await button("sg3").focus();
  await page.keyboard.press("Enter");
  await input.waitFor();
  assert.equal(await input.inputValue(), "Neu vor Ort");
});

test("Aufgabenentwürfe bleiben im richtigen Stand und respektieren Sperren und konkurrierende Änderungen", async (t) => {
  const { l, page, card, state } = await setup(t);
  const toggle = l('[data-tasks="sg1"]');
  await card("sg1").hover();
  await toggle.click();
  const panel = l('[data-task-card="sg1"]');
  const input = panel.locator("textarea");
  await input.fill("Entwurf");
  await l('[data-stand="v1"]').click();
  assert.ok(await panel.isHidden());
  await l('[data-stand="ist"]').click();
  assert.equal(await input.inputValue(), "Entwurf");
  await card("sg1").click();
  await l("#tasks").fill("Im Editor geändert");
  await l("#apply").click();
  assert.match(await panel.innerText(), /zwischenzeitlich/);
  assert.ok(await panel.locator(".task-save").isDisabled());
  await panel.locator(".task-reset").click();
  assert.equal(await input.inputValue(), "Im Editor geändert");
  await input.fill("Direkt gespeichert");
  await input.press("Control+s");
  assert.equal((await state()).variants[0].units.find((u) => u.id === "sg1").tasks, "Direkt gespeichert");
  await card("sg1").hover();
  await l('[data-lock="sg1"]').click();
  assert.equal(await input.evaluate((el) => el.readOnly), true);
  assert.match(await panel.innerText(), /Gesperrt/);
  assert.ok(await panel.locator(".task-save").isHidden());
  await l("#files").click();
  const download = page.waitForEvent("download");
  await l("#export").click();
  let svg = "";
  for await (const chunk of await (await download).createReadStream()) svg += chunk;
  assert.doesNotMatch(svg, /data-tasks|data-lock|Zweig entsperren|Aufgaben ·/);
});

test("Zweigsperre schützt gegen Ziehen, Andocken, Sortieren, Ring und standübergreifende Bearbeitung", async (t) => {
  const { page, l, state, drag, card, action } = await setup(t);
  const lock = l('[data-lock="sg1"]');
  await card("sg1").hover();
  assert.equal(await lock.evaluate((el) => getComputedStyle(el).opacity), "1");
  await lock.click();
  await page.mouse.move(10, 10);
  const locked = validate(await state());
  assert.equal(locked.variants[0].units.find((u) => u.id === "sg1").locked, true);
  assert.equal(await lock.evaluate((el) => getComputedStyle(el).opacity), "1");
  assert.equal(await l('[data-add="sg1"],[data-add="haus0"]').count(), 0);
  await drag("sg1", card("sg3"));
  await drag("haus0", card("sg3"));
  await drag("sg3", card("haus0"));
  await l('[data-node="sg1"]').press("Alt+ArrowRight");
  await card("haus0").click({ button: "right" });
  for (const name of ["Lösen", "Darunter", "Kartenfarbe", "Löschen", "Entsperren"])
    assert.ok(await action(name).isDisabled());
  await action("Ansehen").click();
  assert.ok(await l("#name").isDisabled());
  assert.ok(await l("#locked").isDisabled());
  assert.match(await l("#lock-hint").innerText(), /SG 01/);
  await page.keyboard.press("Escape");
  assert.deepEqual(await state(), locked);
  await page.reload();
  await l('[data-stand="v1"]').click();
  await card("haus0").click();
  assert.ok(await l('#stand-list input[value="ist"]').isDisabled());
  await l("#stand-all").click();
  await l("#tasks").fill("Nur hier und in anderen freien Varianten");
  await l("#apply").click();
  assert.deepEqual((await state()).variants[0], locked.variants[0]);
  await l('[data-stand="ist"]').click();
  await card("sg1").click();
  await l("#locked").uncheck();
  await l("#apply").click();
  assert.ok(await l('[data-add="sg1"]').isVisible());
  await l("#undo").click();
  assert.deepEqual((await state()).variants[0], locked.variants[0]);
  await lock.press("Enter");
  await drag("haus0", card("sg3"));
  assert.equal((await state()).variants[0].units.find((u) => u.id === "haus0").parent, "sg3");
});

test("Verschachtelte Sperren bleiben beim Entsperren und Duplizieren einer Variante erhalten", async (t) => {
  const { l, card, state, drag, action } = await setup(t);
  await card("haus0").click();
  await l("#locked").check();
  await l("#apply").click();
  await card("sg1").click({ button: "right" });
  assert.ok(await action("Löschen").isDisabled());
  await action("Sperren").click();
  await l("#copy").click();
  await l("#pop-ok").click();
  await l('[data-lock="sg1"]').click();
  const saved = await state();
  const locked = (stand) =>
    stand.units
      .filter((u) => u.locked)
      .map((u) => u.id)
      .sort();
  assert.deepEqual(locked(saved.variants[0]), ["haus0", "sg1"]);
  assert.deepEqual(locked(saved.variants.at(-1)), ["haus0"]);
  await drag("sg1", card("sg3"));
  assert.deepEqual(await state(), saved);
  await card("sg1").click();
  assert.ok(await l("#parent").isDisabled());
  assert.ok(await l("#name").isEnabled());
});

test("KI berücksichtigt Zweigsperren bei neuen Varianten und beim Prüfen früherer Entwürfe", async (t) => {
  const requests = [];
  const instance = appServer(async (url, options) => {
    if (url.includes("/models/")) return Response.json({ id: url.split("/").at(-1) });
    const request = JSON.parse(options.body);
    requests.push(request);
    const plan = {
      name: "Umbau",
      analysis: "Neue Aufgaben",
      operations: [{ action: "tasks", id: requests.length === 3 ? "sg3" : "haus0", tasks: "Überarbeitet" }],
    };
    return Response.json({
      output: [{ type: "function_call", name: "propose_variant", arguments: JSON.stringify(plan) }],
    });
  });
  instance.listen(0, "127.0.0.1");
  await once(instance, "listening");
  t.after(() => instance.close());
  const { l, card, state } = await setup(t, {}, "http://127.0.0.1:" + instance.address().port + "/");
  await l("#assistant").click();
  await l("#chat-dock").click();
  await l("#agent-setup").click();
  await l("#agent-key").fill("sk-test-fixture");
  await l("#agent-connect").click();
  async function ask() {
    await l("#agent-input").fill("Vorschlag");
    await l("#agent-send").click();
    await l("#agent-stop").waitFor({ state: "hidden" });
  }
  await ask();
  await l(".proposal").waitFor();
  await card("sg1").hover();
  await l('[data-lock="sg1"]').click();
  const before = await state();
  await l(".earlier-plan > summary").click();
  await l(".review-warning").waitFor();
  assert.match(await l(".review-warning").innerText(), /Zweigsperre/);
  await ask();
  assert.match(requests[1].instructions, /lockedBy/);
  const sent = JSON.parse(requests[1].input[0].content.split("\n")[1])[0];
  assert.equal(sent.units.find((u) => u.id === "haus0").lockedBy, "sg1");
  assert.equal(sent.units.find((u) => u.id === "sg1").lockedBy, "sg1");
  assert.equal(await l(".review-warning").count(), 2);
  assert.equal(await l(".proposal button").count(), 0);
  assert.deepEqual(await state(), before);
  await ask();
  await l(".proposal button").click();
  const copy = validate(await state()).variants.at(-1);
  const branch = (stand) => stand.units.filter((u) => u.id === "sg1" || u.parent === "sg1");
  assert.deepEqual(branch(copy), branch(before.variants[0]));
  assert.equal(copy.units.find((u) => u.id === "sg3").tasks, "Überarbeitet");
});

test("Bearbeitete Felder gelten nur in gewählten Ständen mit derselben Einheit", async (t) => {
  const { page, l, card, state } = await setup(t);
  const box = (stand) => l('#stand-list input[value="' + stand + '"]');
  await card("sg2").click();
  assert.ok(await box("ist").isChecked());
  assert.ok(!(await box("v1").isChecked()));
  assert.ok(await box("v2").isDisabled());
  await l("#stand-all").click();
  assert.ok(!(await box("v2").isChecked()));
  await l("#vk").fill("0,8");
  await l("#person-add").click();
  await l(".person-name").fill("Testleitung");
  await l("#apply").click();
  let project = validate(await state());
  for (const stand of project.variants.slice(0, 2)) {
    const sg = stand.units.find((u) => u.id === "sg2");
    assert.equal(sg.vk, 0.8);
    assert.equal(sg.people[0].name, "Testleitung");
  }
  assert.deepEqual(project.variants[2], example().variants[2]);
  await page.keyboard.press("Control+z");
  assert.deepEqual(await state(), example());
  await page.keyboard.press("Control+y");
  assert.deepEqual(await state(), project);
  await l('[data-stand="v1"]').click();
  await card("sg2").click();
  assert.ok(await box("v1").isChecked());
  assert.ok(!(await box("ist").isChecked()));
  await l("#vk").fill("");
  await l(".person-row button").click();
  await box("ist").check();
  await l("#apply").click();
  project = validate(await state());
  for (const stand of project.variants.slice(0, 2)) {
    const sg = stand.units.find((u) => u.id === "sg2");
    assert.equal(sg.vk, undefined);
    assert.equal(sg.people, undefined);
  }
});

test("Gemeinsames Bearbeiten behält abweichende Namen und Zuordnungen, Konflikte speichern nichts", async (t) => {
  const { l, card, state } = await setup(t);
  await card("sg1").click();
  assert.match(await l("#stand-list").textContent(), /Nord & Nordost/);
  await l("#tasks").fill("Neue Aufgabe");
  await l("#stand-all").click();
  await l("#apply").click();
  const first = validate(await state());
  assert.equal(first.variants[2].units.find((u) => u.id === "sg1").name, "Nord & Nordost");
  assert.ok(first.variants.every((s) => s.units.find((u) => u.id === "sg1").tasks === "Neue Aufgabe"));
  await card("haus1").click();
  await l("#name").fill("Geänderter Name");
  await l("#stand-all").click();
  await l("#parent").selectOption("sg9");
  await l("#apply").click();
  await l("#stand-error").filter({ hasText: "Variante 1" }).waitFor();
  assert.deepEqual(await state(), first);
  await l("#parent").selectOption("sg2");
  await l("#apply").click();
  const second = validate(await state());
  const house = second.variants[2].units.find((u) => u.id === "haus1");
  assert.equal(house.name, "Geänderter Name");
  assert.equal(house.parent, "sg1");
  await card("sg1").click();
  await l("#parent").selectOption("haus1");
  await l("#stand-all").click();
  await l("#apply").click();
  await l("#stand-error").filter({ hasText: "Kreis" }).waitFor();
  assert.deepEqual(await state(), second);
});

test("Sachgebiete nach Ausrichtung untereinander zählen, auch bei schmaler Ansicht", async (t) => {
  const { page, l, card } = await setup(t);
  await card("sg1").click();
  await l("#scope").selectOption("Gemischt");
  await l("#apply").click();
  assert.equal(await l("#sub strong").textContent(), "9 Sachgebiete");
  assert.deepEqual(await l("#sub li").allTextContents(), ["6 dezentral", "2 zentral", "1 gemischt"]);
  await page.setViewportSize({ width: 375, height: 730 });
  const rows = await l("#sub li").evaluateAll((items) =>
    items.map((item) => item.getBoundingClientRect().top),
  );
  assert.ok(rows[0] > 0 && rows[0] < rows[1] && rows[1] < rows[2]);
  await l('[data-stand="v2"]').click();
  assert.equal(await l("#sub strong").textContent(), "8 Sachgebiete");
});

test("Zweige zwischen Varianten kopieren und ohne Zyklen neu zuordnen", async (t) => {
  const { page, l, card, state, drag, action } = await setup(t);
  await drag("sg1", card("haus0"));
  assert.equal(await l("#undo").isDisabled(), true);
  await drag("sg1", l('[data-stand="v1"]'));
  const db = validate(await state());
  assert.equal(db.current, "v1");
  const copy = db.variants[1].units.slice(-3);
  assert.equal(copy[0].name, "Nord (Kopie)");
  assert.equal(copy[0].parent, null);
  assert.ok(copy.slice(1).every((u) => u.parent === copy[0].id));
  assert.deepEqual(db.variants[0], example().variants[0]);
  await card(copy[0].id).click({ button: "right" });
  await action("Kopieren").click();
  await action("Ganzer Zweig").click();
  await l('[data-stand="v2"]').click();
  await card("sg3").click({ button: "right" });
  await action("Einfügen").click();
  assert.equal(validate(await state()).variants[2].units.at(-3).parent, "sg3");
  await l("#show-compare").click();
  assert.match(await l("#comparison").textContent(), /Nord \(Kopie\)/);
  await page.keyboard.press("Control+z");
  assert.deepEqual((await state()).variants[2], example().variants[2]);
});

test("Kartenfarbe direkt im Ring wählen, zurücksetzen und rückgängig machen", async (t) => {
  const { page, l, card, action, state } = await setup(t, {
    viewport: { width: 375, height: 720 },
    hasTouch: true,
  });
  const palette = async () => {
    await card("sg5").click({ button: "right" });
    await action("Kartenfarbe").tap();
    assert.equal(await l("#editor").isVisible(), false);
    assert.equal(await l("#choices button").count(), 13);
  };
  await palette();
  await action("Petrol").tap();
  assert.equal(await l("#ring").isVisible(), false);
  assert.equal(await card("sg5").getAttribute("fill"), "#14666b");
  await page.reload();
  await palette();
  assert.equal(await action("Petrol").getAttribute("aria-pressed"), "true");
  await action("Standardfarbe").tap();
  assert.equal(await card("sg5").getAttribute("fill"), "#566993");
  await page.keyboard.press("Control+z");
  const db = await state();
  assert.equal(db.variants[0].units.find((u) => u.id === "sg5").color, "Petrol");
  assert.equal(db.variants[1].units.find((u) => u.id === "sg5").color, undefined);
  await palette();
  await page.keyboard.press("Escape");
  assert.deepEqual(await state(), db);
});

test("Außenklick oder Tipp verwirft den Entwurf, Ziehen aus dem Formular nicht", async (t) => {
  const { page, card, l, center } = await setup(t, { hasTouch: true });
  await card("sg4").click();
  await l("#name").fill("Ungespeichert");
  await page.mouse.move(...(await center(l("#name"))));
  await page.mouse.down();
  await page.mouse.move(240, 130, { steps: 4 });
  await page.mouse.up();
  assert.equal(await l("#editor").isVisible(), true);
  await page.mouse.click(240, 130);
  assert.equal(await l("#editor").isVisible(), false);
  await card("sg4").tap();
  assert.equal(await l("#name").inputValue(), "Mitte");
  await page.touchscreen.tap(240, 130);
  assert.equal(await l("#editor").isVisible(), false);
  assert.equal(await l("#undo").isDisabled(), true);
});

test("Ring auf der Fläche, Tastatur, Abbruch und reduzierte Bewegung", async (t) => {
  const { page, l, card, action, state, center } = await setup(t);
  await page.mouse.click(180, 240, { button: "right" });
  await action("Neue Einheit").click();
  await l("#name").fill("Freies Team");
  await l("#apply").click();
  assert.ok((await state()).variants[0].units.at(-1).position);
  await l('[data-node="sg2"]').focus();
  await page.keyboard.press("Shift+F10");
  assert.equal(await l("#ring").isVisible(), true);
  await action("Lösen").click();
  const db = validate(await state());
  assert.equal(db.variants[0].units.find((u) => u.id === "sg2").parent, null);
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
  await page.mouse.move(...(await center(card("sg6"))));
  await page.mouse.down();
  await page.mouse.move(205, 240, { steps: 5 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  assert.deepEqual(await state(), db);
  assert.equal(await l("#drag-preview").isVisible(), false);
});

test("Touch trennt langes Drücken, Antippen und Ziehen", async (t) => {
  const { page, card, l, action, state, center } = await setup(t, {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: "no-preference",
  });
  const client = await page.context().newCDPSession(page);
  const touch = (type, x, y) =>
    client.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const [x, y] = await center(card("sg5"));
  await touch("touchStart", x, y);
  await l("#ring").waitFor();
  await touch("touchEnd");
  await action("Kopieren").tap();
  await action("Nur diese Einheit").tap();
  // Free space beside the title, clear of the floating variant tabs.
  const dropX = page.viewportSize().width - 32;
  const dropY = (await l(".intro").boundingBox()).y + 45;
  assert.ok(
    await page.evaluate(
      ([x, y]) =>
        document.elementFromPoint(x, y).id === "stage" || document.elementFromPoint(x, y).id === "chart",
      [dropX, dropY],
    ),
  );
  await touch("touchStart", x, y);
  await touch("touchMove", x, y - 30);
  await touch("touchMove", dropX, dropY);
  await touch("touchEnd");
  assert.equal((await state()).variants[0].units.find((u) => u.id === "sg5").parent, null);
  await card("sg5").tap();
  await l("#editor").waitFor();
  assert.equal(await l("#name").inputValue(), "Süd");
});

test("Einzeldatei importiert bestehende Projekte mit unzugeordneten Zweigen", async (t) => {
  const { page, card, l, state, action } = await setup(t, {}, pathToFileURL("OrgadO.html").href);
  const old = example();
  old.variants[0].units.find((u) => u.id === "sg1").parent = null;
  await l("#files").click();
  await l("#upload").setInputFiles({
    name: "Bestand.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(old)),
  });
  await l("#pop-ok").click();
  assert.deepEqual(await state(), old);
  assert.equal(await l(".free .node").count(), 3);
  await card("sg1").click({ button: "right" });
  await action("Löschen").click();
  await l("#pop-ok").click();
  assert.equal(await l(".free").count(), 2);
  await page.keyboard.press("Control+z");
  assert.deepEqual(await state(), old);
  await l('[data-add="sg1"]').click();
  assert.equal(await l("#parent").inputValue(), "sg1");
});

test("Offline-Neustart mit lokalem Projekt", async (t) => {
  const offlineServer = appServer();
  offlineServer.listen(0, "127.0.0.1");
  await once(offlineServer, "listening");
  t.after(() => offlineServer.close());
  const { page, l } = await setup(t, {}, "http://127.0.0.1:" + offlineServer.address().port + "/");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await l('[data-stand="v2"]').click();
  await new Promise((resolve) => {
    offlineServer.close(resolve);
    offlineServer.closeAllConnections();
  });
  const offline = await page.reload();
  assert.ok(offline.fromServiceWorker());
  await l('[data-stand="v2"][aria-pressed=true]').waitFor();
  assert.ok(offline.ok());
});

test("Freie Fläche neben dem Titel zeigt die Stabsstelle und lässt sie anklicken", async (t) => {
  const { page, l, card, center } = await setup(t, { viewport: { width: 1434, height: 724 } });
  const db = example();
  const stand = db.variants[0];
  stand.units.push({
    ...stand.units[1],
    id: "koord",
    code: "",
    name: "Koordination",
    type: "Stabsstelle",
    staffLayout: "side",
  });
  db.variants[1].name = "Variante 1 – Sechs lokale Verantwortungsbereiche";
  db.variants[2].name = "Variante 2 – Regionale Zuständigkeit und stadtweite Steuerung";
  await page.evaluate(([key, data]) => localStorage.setItem(key, JSON.stringify(data)), [storageKey, db]);
  await page.reload();
  const top = await l(".top").boundingBox();
  const canvas = await l("#canvas").boundingBox();
  const head = await l(".head").boundingBox();
  assert.equal(canvas.y, top.y + top.height);
  const [x, y] = await center(card("koord"));
  const desired = head.y + head.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(x, desired, { steps: 6 });
  await page.mouse.up({ button: "middle" });
  const moved = await card("koord").boundingBox();
  assert.ok(moved.y >= head.y && moved.y + moved.height <= head.y + head.height);
  assert.ok(Math.abs(moved.y + moved.height / 2 - desired) < 1.1);
  await card("koord").click();
  assert.equal(await l("#name").inputValue(), "Koordination");
  await page.keyboard.press("Escape");
  await l("#fit").click();
  await l('[data-stand="v1"]').click();
  await l("#show-compare").click();
  assert.ok(
    (await l("#compare").boundingBox()).y >=
      (await l(".head").boundingBox()).y + (await l(".head").boundingBox()).height,
  );
  await l("#show-chart").click();
  assert.equal((await l("#canvas").boundingBox()).y, canvas.y);
});

test("Einpassen hält Karten auch bei langen Varianten und schmalem Fenster frei", async (t) => {
  const { page, l } = await setup(t);
  const db = example();
  db.variants[1].name = "Variante 1 – Sechs lokale Verantwortungsbereiche";
  db.variants[2].name = "Variante 2 – Regionale Zuständigkeit und stadtweite Steuerung";
  await page.evaluate(([key, data]) => localStorage.setItem(key, JSON.stringify(data)), [storageKey, db]);
  for (const [width, height] of [
    [1024, 600],
    [775, 580],
    [390, 740],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await page.reload();
    await l("#fit").click();
    const covered = await page.evaluate(() => {
      const blocks = [...document.querySelectorAll(".intro > *, .segments")].map((e) =>
        e.getBoundingClientRect(),
      );
      const canvas = document.getElementById("canvas").getBoundingClientRect();
      return [...document.querySelectorAll("#chart .card")]
        .filter((el) => {
          const c = el.getBoundingClientRect();
          return (
            c.top < canvas.top ||
            c.bottom > canvas.bottom ||
            c.left < canvas.left ||
            c.right > canvas.right ||
            blocks.some((b) => c.left < b.right && c.right > b.left && c.top < b.bottom && c.bottom > b.top)
          );
        })
        .map((el) => el.parentElement.dataset.node);
    });
    assert.deepEqual(covered, [], String(width));
  }
});

test("Druckansicht behält nach dem Verschieben keine Ränder der Zeichenfläche", async (t) => {
  const { page, l, card, center } = await setup(t);
  const [x, y] = await center(card("sg4"));
  await page.mouse.move(x, y);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(x + 70, y - 100);
  await page.mouse.up({ button: "middle" });
  await l("#stage.pannable").waitFor();
  await page.emulateMedia({ media: "print" });
  assert.equal(await l(".head").evaluate((el) => getComputedStyle(el).position), "static");
  assert.equal(await l("#stage").evaluate((el) => getComputedStyle(el).padding), "0px");
  assert.ok(await l(".switcher").isHidden());
});

test("Mittlere Maustaste verschiebt auch über Karten und Plus nur die Ansicht", async (t) => {
  const { page, l, card, state, center } = await setup(t);
  const original = await state();
  const start = await center(card("sg4"));
  for (const target of [card("sg4"), l('[data-add="sg4"]'), l("#canvas")]) {
    const [x, y] = await center(target);
    const [left, top] = await center(card("sg4"));
    await page.mouse.move(x, y);
    await page.mouse.down({ button: "middle" });
    await page.mouse.move(x + 72, y - 34, { steps: 5 });
    assert.ok(await l("#stage.pan").count());
    await page.mouse.up({ button: "middle" });
    await page.mouse.move(x, y);
    const [nextX, nextY] = await center(card("sg4"));
    assert.ok(
      Math.abs(nextX - left - 72) < 1.1 && Math.abs(nextY - top + 34) < 1.1,
      JSON.stringify({ left, top, nextX, nextY }),
    );
    assert.equal(await l("#stage.pan, dialog[open]").count(), 0);
    assert.deepEqual(await state(), original);
  }
  await l("#fit").click();
  assert.deepEqual(await center(card("sg4")), start);
  await card("sg4").click();
  assert.ok(await l("#editor").isVisible());
});

test("Ring am inaktiven Stand dupliziert und löscht gezielt, Ist-Reset ist rückgängig zu machen", async (t) => {
  const { page, l, state, action } = await setup(t);
  const old = example();
  assert.equal(await l("#extra").count(), 0);
  await l('[data-stand="v2"]').click({ button: "right" });
  assert.ok(await l("#stands").evaluate((n) => n.scrollHeight === n.clientHeight));
  await action("Duplizieren").click();
  await l("#pop-ok").click();
  const copy = validate(await state());
  assert.deepEqual(copy.variants[3].units, old.variants[2].units);
  assert.equal(copy.variants[3].note, old.variants[2].note);
  await l('[data-stand="v1"]').click({ button: "right" });
  await action("Löschen").click();
  await l("#pop-ok").click();
  const deleted = await state();
  assert.equal(deleted.current, copy.current);
  assert.deepEqual(
    deleted.variants.map((s) => s.id),
    ["ist", "v2", copy.current],
  );
  await l('[data-stand="ist"]').focus();
  await page.keyboard.press("Shift+F10");
  await action("Zurücksetzen").click();
  assert.deepEqual(await state(), deleted);
  await l("#pop-ok").click();
  const reset = validate(await state());
  assert.equal(reset.variants[0].units.length, 1);
  assert.equal(reset.variants[0].units[0].name, "Jugendförderung");
  assert.deepEqual(reset.variants.slice(1), deleted.variants.slice(1));
  await l("#undo").click();
  assert.deepEqual(await state(), deleted);
});
test("Langes Drücken auf den Variantenreiter öffnet das Ringmenü", async (t) => {
  const { page, l, center, action } = await setup(t, {
    hasTouch: true,
    viewport: { width: 375, height: 720 },
  });
  const client = await page.context().newCDPSession(page);
  const [x, y] = await center(l('[data-stand="v1"]'));
  await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await l("#ring").waitFor();
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await action("Bearbeiten").tap();
  assert.equal(await l("#pop-name").inputValue(), "Variante 1");
});
test("Bild mit Variante trennt mitgesendete Vorlage, besuchte Seiten und direkte Belege", async (t) => {
  const png = await readFile("public/icon-192.png");
  const source = "https://example.org/stadtteile";
  const calls = [];
  const instance = appServer(async (url, options) => {
    if (url.includes("/models/")) return Response.json({ id: "gpt-6.2-sol" });
    calls.push(JSON.parse(options.body));
    const sources =
      calls.length === 2
        ? [
            { url: source },
            { url: source },
            { url: "javascript:alert(1)" },
            { url: "https://user@example.com/" },
          ]
        : [];
    return Response.json({
      output: [
        ...(calls.length === 1
          ? []
          : [{ type: "web_search_call", status: "completed", action: { type: "search", sources } }]),
        {
          type: "function_call",
          name: "propose_variant",
          arguments: JSON.stringify({
            name: "Regionen",
            analysis: "Die Zuordnung folgt der Karte.",
            operations: [{ action: "move", id: "haus0", parent: "sg3" }],
          }),
        },
      ],
    });
  });
  instance.listen(0, "127.0.0.1");
  await once(instance, "listening");
  t.after(() => instance.close());
  const { page, l } = await setup(t, {}, "http://127.0.0.1:" + instance.address().port + "/");
  await l("#assistant").click();
  await l("#agent-setup").click();
  await l("#agent-key").fill("sk-test-fixture");
  await l("#agent-connect").click();
  await l("#agent-input").waitFor();
  await l("#agent-files").setInputFiles({ name: "Regionen.png", mimeType: "image/png", buffer: png });
  await l("#agent-attachments img").waitFor();
  for (const [i, prompt] of ["Nutze die Karte", "Prüfe auch externe Angaben", "Gibt es mehr?"].entries()) {
    await l("#agent-input").fill(prompt);
    await l("#agent-send").click();
    await l(".proposal").nth(i).waitFor();
    assert.deepEqual(calls[i].input.at(-1).content, [
      { type: "input_image", detail: "high", image_url: "data:image/png;base64," + png.toString("base64") },
      { type: "input_text", text: prompt },
    ]);
  }
  assert.equal(await l(".user > strong").filter({ hasText: "Bild mitgesendet" }).count(), 3);
  assert.equal(await l(".error").count(), 0);
  assert.equal(await l(".answer").first().locator(".search-links, .search-note").count(), 0);
  await l(".search-links summary").click();
  assert.equal(await l(".search-links a").getAttribute("href"), source);
  assert.match(await l(".search-note").textContent(), /zusätzliche Websuche/);
  assert.doesNotMatch(calls[2].input.at(-2).content, /Belegte Quellen|example.org/);
  await l(".answer").nth(1).locator("header button").click();
  assert.equal(await l("#reader-body .search-links a").getAttribute("href"), source);
  await l("#reader-close").click();
  await l("#agent-close").click();
  await page.keyboard.press("Control+s");
  await l("#save-with-chats").check();
  const file = await saveCopy(page);
  assert.doesNotMatch(JSON.stringify(file), /Regionen\.png|data:image|javascript:|user@example/);
  const turn = file.chatHistory.threads[0].turns[1];
  assert.equal(turn.attachment, "image");
  assert.deepEqual(turn.result.webSources, [source]);
  assert.deepEqual(turn.result.citations, []);
  await page.reload();
  await l("#assistant").click();
  await l(".proposal").nth(2).waitFor();
  assert.equal(await l(".search-links a").getAttribute("href"), source);
  assert.equal(await l(".user > strong").filter({ hasText: "Bild mitgesendet" }).count(), 3);
});

test("Word mit Grafik und Bild bleiben für Rückfragen verfügbar, Import erst nach Vorschau", async (t) => {
  const calls = [];
  const base = { code: "", scope: "Zentral", color: "", tasks: "", people: [] };
  const plan = {
    name: "Aus Vorlage",
    analysis: "Koordination als Stabsstelle.",
    units: [
      { ...base, id: "a", parent: "", name: "Jugend", type: "Abteilung", code: "58.5" },
      { ...base, id: "b", parent: "a", name: "Koordination", type: "Stabsstelle", color: "Petrol" },
      { ...base, id: "c", parent: "a", name: "Mitte", code: "58.5.4", type: "Sachgebiet", vk: 6.75 },
      { ...base, id: "d", parent: "c", name: "Treff", type: "Jugendtreff" },
    ],
  };
  const instance = appServer(async (url, options) => {
    if (url.endsWith("/models/gpt-6.2-sol")) return Response.json({ id: "gpt-6.2-sol" });
    calls.push(JSON.parse(options.body));
    if (calls.length === 1)
      return Response.json({
        output: [{ type: "message", content: [{ text: "Ist Koordination eine Stabsstelle?" }] }],
      });
    return Response.json({
      output: [{ type: "function_call", name: "import_organigram", arguments: JSON.stringify(plan) }],
    });
  });
  instance.listen(0, "127.0.0.1");
  await once(instance, "listening");
  t.after(() => instance.close());
  const { page, l } = await setup(t, {}, "http://127.0.0.1:" + instance.address().port + "/");
  await l("#assistant").click();
  await l("#agent-setup").click();
  await l("#agent-key").fill("sk-test-fixture");
  await l("#agent-connect").click();
  await l("#agent-input").waitFor();
  const png = await readFile("public/icon-192.png");
  const docx = zipSync({
    "word/document.xml": strToU8(
      '<w:document xmlns:w="urn:w" xmlns:a="urn:a" xmlns:r="urn:r"><w:body><a:blip r:embed="id7"/></w:body></w:document>',
    ),
    "word/_rels/document.xml.rels": strToU8(
      '<Relationships xmlns="urn:rels"><Relationship Id="id7" Target="media/image1.png"/></Relationships>',
    ),
    "word/media/image1.png": new Uint8Array(png),
    "word/media/unused.png": new Uint8Array(png),
  });
  await l("#agent-files").setInputFiles({
    name: "Test.docx",
    mimeType: "application/zip",
    buffer: Buffer.from(docx),
  });
  await l("#agent-attachments img").waitFor();
  assert.match(await l("#agent-attachments").textContent(), /1 eingebettetes Bild/);
  await l("#agent-files").setInputFiles("public/icon-512.png");
  await l("#agent-attachments img").nth(1).waitFor();
  assert.equal(calls.length, 0);
  await l("#agent-send").click();
  await l(".answer").waitFor();
  assert.equal(await l(".proposal").count(), 0);
  assert.deepEqual(
    calls[0].input.at(-1).content.map((p) => p.type),
    ["input_file", "input_image", "input_image", "input_text"],
  );
  assert.match(calls[0].input.at(-1).content[1].image_url, /^data:image\/png;base64,/);
  assert.ok(calls[0].tools.some((tool) => tool.name === "import_organigram"));
  await l("#agent-attachments button").last().click();
  await l("#agent-input").fill("Ja, übernimm das bitte so.");
  await l("#agent-send").click();
  await l(".proposal img").waitFor();
  assert.ok(
    await l(".proposal img").evaluate(async (i) => {
      await i.decode();
      return i.naturalWidth > 0;
    }),
  );
  assert.deepEqual(
    calls[1].input.at(-1).content.map((p) => p.type),
    ["input_file", "input_image", "input_text"],
  );
  assert.equal(await l("#stands button").count(), 3);
  await l(".proposal button").click();
  const saved = await page.evaluate((k) => localStorage.getItem(k), storageKey);
  assert.doesNotMatch(saved, /base64|Test\.docx|icon-512/);
  const result = validate(JSON.parse(saved));
  assert.deepEqual(result.variants.slice(0, 3), example().variants);
  const units = result.variants[3].units;
  assert.equal(units.length, 4);
  assert.equal(units[1].color, "Petrol");
  assert.equal(units[2].code, "58.5.4");
  assert.equal(units[2].vk, 6.75);
  assert.equal(units[3].parent, units[2].id);
  await l("#assistant").click();
  assert.equal(await l("#agent-attachments button").count(), 0);
  await l("#agent-files").setInputFiles({
    name: "fake.png",
    mimeType: "image/png",
    buffer: Buffer.from("fake"),
  });
  await l("#agent-file-error").filter({ hasText: "Bitte" }).waitFor();
  assert.ok(await l("#agent-send").isDisabled());
  assert.equal(calls.length, 2);
  for (const type of ["drop", "paste"]) {
    await page.evaluate((type) => {
      const transfer = new DataTransfer();
      transfer.items.add(
        new File([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10)], type + ".png", { type: "image/png" }),
      );
      const event =
        type === "drop"
          ? new DragEvent("drop", { dataTransfer: transfer, bubbles: true })
          : new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true });
      document.getElementById("agent-input").dispatchEvent(event);
    }, type);
    await l("#agent-attachments")
      .filter({ hasText: type + ".png" })
      .waitFor();
    await l("#agent-clear").click();
    assert.equal(await l("#agent-attachments button").count(), 0);
  }
});

test("VK bearbeiten, summieren, verschieben, ausblenden, exportieren und vergleichen", async (t) => {
  const { page, l, card, state, drag } = await setup(t);
  const badge = (id) => l('[data-node="' + id + '"] .vk-badge');
  async function set(id, value, total) {
    await card(id).click();
    await l("#vk").fill(value);
    assert.equal(await l("#vk-total").textContent(), total);
    await l("#apply").click();
  }
  assert.equal(await l(".vk-badge").count(), 0);
  await set("haus0", "0,75", "0,75 VK");
  await set("treff0", "1.25", "1,25 VK");
  await set("sg1", "0,5", "2,5 VK");
  await set("root", "1", "3,5 VK");
  await set("sg2", "0", "0 VK");
  assert.equal(await badge("sg2").textContent(), "0 VK");
  assert.equal(await badge("sg1").textContent(), "Σ 2,5 VK");
  assert.equal(await badge("root").textContent(), "Σ 3,5 VK");
  await drag("haus0", card("sg2"));
  assert.equal(await badge("sg2").textContent(), "Σ 0,75 VK");
  assert.equal(await badge("sg1").textContent(), "Σ 1,75 VK");
  assert.equal(await badge("root").textContent(), "Σ 3,5 VK");
  await drag("haus0", [430, 265]);
  assert.equal(await badge("root").textContent(), "Σ 2,75 VK");
  await l("#undo").click();
  assert.equal(await badge("root").textContent(), "Σ 3,5 VK");
  async function svg() {
    await l("#files").click();
    const download = page.waitForEvent("download");
    await l("#export").click();
    let data = "";
    for await (const part of await (await download).createReadStream()) data += part;
    return data;
  }
  assert.match(await svg(), /Σ 3,5 VK/);
  await l("#toggle-vk").click();
  assert.equal(await l(".vk-badge").count(), 0);
  assert.doesNotMatch(await svg(), /3,5 VK/);
  await page.reload();
  assert.equal(await l(".vk-badge").count(), 0);
  await l("#toggle-vk").click();
  assert.equal(await badge("root").textContent(), "Σ 3,5 VK");
  await l("#copy").click();
  await l("#pop-ok").click();
  await set("haus0", "", "–");
  assert.equal(await badge("root").textContent(), "Σ 2,75 VK");
  assert.equal(validate(await state()).variants[0].units.find((u) => u.id === "haus0").vk, 0.75);
  await l("#show-compare").click();
  assert.match(await l("#comparison").textContent(), /Eigene Stellenanteile/);
  assert.match(await l("#comparison").textContent(), /VK gesamt/);
  await l("#show-chart").click();
  await card("sg1").click();
  assert.equal(await l("#vk-children").textContent(), "1,25 VK");
  for (const v of ["-1", "1,23456", "2 VK"]) {
    await l("#vk").fill(v);
    await l("#apply").click();
    assert.ok(await l("#editor").isVisible());
    assert.equal(await l("#vk").evaluate((i) => i.validity.valid), false);
  }
});

test("Offene Fragen direkt beantworten, gemeinsam prüfen und nach Fehler genau einmal erneut senden", async (t) => {
  const calls = [];
  const instance = appServer(async (url, options) => {
    if (url.includes("/models/")) return Response.json({ id: "gpt-6.2-sol" });
    calls.push(JSON.parse(options.body));
    if (calls.length === 2) return Response.json({}, { status: 429 });
    const text =
      calls.length === 1
        ? "## Einschätzung\n\n- Klare Leitung\n\n## Offene Fragen\n\n- Wer übernimmt die **Leitung**?\n- Wie viele VK fehlen?\n- Soll JAM stadtweit arbeiten?"
        : calls.length === 3
          ? "## Rückfragen\n\n1. Wer entscheidet?\n2. Bis wann?"
          : "## Offene Fragen\n\nWer vertritt?\nWo ist der Standort?";
    return Response.json({ output: [{ type: "message", content: [{ text }] }] });
  });
  instance.listen(0, "127.0.0.1");
  await once(instance, "listening");
  t.after(() => instance.close());
  const { page, l } = await setup(t, {}, "http://127.0.0.1:" + instance.address().port + "/");
  await l("#assistant").click();
  await l("#agent-setup").click();
  await l("#agent-key").fill("sk-test-fixture");
  await l("#agent-connect").click();
  await l("#agent-input").fill("Prüfe die Variante");
  await l("#agent-send").click();
  const lines = l("#agent-log .reply-line"),
    fields = l("#agent-log [data-question] textarea");
  await lines.first().waitFor();
  assert.equal(await lines.count(), 3);
  await lines.first().locator("strong").click();
  await fields.first().fill("Vorläufig");
  await fields.first().press("Enter");
  assert.equal(calls.length, 1);
  await fields.first().press("Escape");
  assert.ok(await fields.first().isHidden());
  await lines.first().locator("button").press("Enter");
  await fields.first().fill("Die Abteilungsleitung");
  await lines.nth(1).click();
  await fields.nth(1).fill("   ");
  await l("#agent-close").click();
  await l("#assistant").click();
  assert.equal(await fields.first().inputValue(), "Die Abteilungsleitung");
  await l("#agent-clear").click();
  assert.ok(await l("#reply-summary").isHidden());
  await l("#agent-history").click();
  await l("#chat-list strong").first().click();
  await l("#reply-summary").waitFor();
  assert.equal(await fields.first().inputValue(), "Die Abteilungsleitung");
  await l(".answer header button").click();
  await l("#reader-body .reply-line").last().click();
  await l("#reader-body textarea").last().fill("Ja, mit stadtweiter Reserve.");
  await l("#reader-replies").click();
  assert.ok(await l("#reply-preview").isVisible());
  assert.match(await l("#reply-summary summary").textContent(), /2 Antworten/);
  assert.doesNotMatch(await l("#reply-preview").textContent(), /VK fehlen|Vorläufig/);
  assert.doesNotMatch(
    await page.evaluate(() => localStorage.getItem("orgado.chats.1")),
    /Die Abteilungsleitung|stadtweiter Reserve/,
  );
  assert.equal(calls.length, 1);
  assert.ok(await l("#agent-send").isEnabled());
  await l("#agent-input").fill("Bitte überarbeiten.");
  await l("#agent-send").click();
  await l(".error").waitFor();
  assert.equal(await fields.last().inputValue(), "Ja, mit stadtweiter Reserve.");
  assert.equal(await l("#agent-input").inputValue(), "Bitte überarbeiten.");
  await l("#agent-send").click();
  await l(".answer").nth(1).waitFor();
  assert.equal(calls.length, 3);
  const sent = calls[2].input.at(-1).content;
  assert.equal(calls[1].input.at(-1).content, sent);
  assert.match(
    sent,
    /Wer übernimmt die Leitung\?.*Die Abteilungsleitung.*Soll JAM stadtweit arbeiten\?.*stadtweiter Reserve.*Bitte überarbeiten\./s,
  );
  assert.doesNotMatch(sent, /VK fehlen|Vorläufig/);
  assert.equal((sent.match(/stadtweiter Reserve/g) || []).length, 1);
  assert.equal(await lines.count(), 5);
  assert.equal(await l(".user").count(), 2);
  assert.ok(await l("#reply-summary").isHidden());
  assert.ok(await l("#agent-send").isDisabled());
  await lines.last().click();
  await fields.last().fill("Freitag");
  await l("#agent-send").click();
  await l(".answer").nth(2).waitFor();
  assert.equal(await l(".answer").last().locator(".reply-line").count(), 2);
  assert.match(calls[3].input.at(-1).content, /Bis wann\?.*Freitag/s);
  assert.doesNotMatch(calls[3].input.at(-1).content, /Leitung|Reserve|überarbeiten/);
});

test("Beratungsauftrag liefert getrennte Würdigung und Entwurf mit Leseansicht, Export und berechneten Kennzahlen", async (t) => {
  const review = {
    verdict: "**Fünf Bezirke prüfen.** Die Zahl allein genügt nicht.",
    assessment:
      "- **Steuerung** vor Ort halten.\n- Leitungsspanne und VK unterscheiden.\n\n" +
      "Die tatsächliche Zuordnung ist zu prüfen. ".repeat(30),
    alternative: "Ein sechster Bezirk übernimmt die Aufgabe.",
    tradeoffs: "| Kriterium | Aktuell | Vorschlag |\n| --- | --- | --- |\n| Nähe | gut | besser |",
    recommendation: "1. Auftrag klären.\n2. Pilot auswerten.",
    questions: "Wer entscheidet bei Engpässen?",
  };
  const proposal = {
    name: "Sechster Bezirk",
    analysis: "Kurze Projektnotiz.",
    review,
    operations: [
      { action: "scope", id: "sg8", value: "Dezentral" },
      { action: "area", id: "sg8", value: "Nordwest" },
      { action: "code", id: "sg8", value: "58.5.8" },
      { action: "move", id: "haus0", parent: "sg8" },
    ],
  };
  const calls = [];
  const instance = appServer(async (url, options) => {
    if (url.endsWith("/models/gpt-6.2-sol")) return Response.json({ id: "gpt-6.2-sol" });
    calls.push(JSON.parse(options.body));
    if (calls.length > 1)
      return Response.json({
        output: [
          {
            type: "message",
            content: [
              {
                text: "## Einschätzung\n\n**Vorsicht** bei [Links](javascript:alert(1)) und ![Bild](https://example.org/a.png).\n\n<img src=x onerror=alert(1)>",
              },
            ],
          },
        ],
      });
    return Response.json({
      output: [{ type: "function_call", name: "propose_variant", arguments: JSON.stringify(proposal) }],
    });
  });
  instance.listen(0, "127.0.0.1");
  await once(instance, "listening");
  t.after(() => instance.close());
  const { page, l, state } = await setup(
    t,
    { reducedMotion: "no-preference" },
    "http://127.0.0.1:" + instance.address().port + "/",
  );
  await l("#assistant").click();
  await l("#agent-setup").click();
  await l("#agent-key").fill("sk-test-fixture");
  await l("#agent-connect").click();
  await l("#agent-review").click();
  await l("#agent-send").click();
  await l(".proposal").waitFor();
  assert.match(calls[0].instructions, /Kritik und Alternative/);
  assert.ok(
    calls[0].tools.find((tool) => tool.name === "propose_variant").parameters.required.includes("review"),
  );
  assert.equal(await l(".report h3").count(), 6);
  assert.match(await l(".report h3").nth(1).textContent(), /Kritische Würdigung/);
  assert.equal(await l(".report ul li").count(), 2);
  assert.equal(await l(".report ol li").count(), 2);
  assert.equal(await l(".report table th").count(), 3);
  assert.equal(await l(".report strong").first().textContent(), "Fünf Bezirke prüfen.");
  assert.match(await l(".report .reply-line").textContent(), /Wer entscheidet bei Engpässen/);
  assert.match(await l(".proposal table").textContent(), /8 \/ 1 \/ 0/);
  assert.match(await l(".proposal li").last().textContent(), /SG 01 · Nord → 58.5.8 · Querschnitt/);
  const pos = await l(".answer header").boundingBox(),
    area = await l("#agent-scroll").boundingBox();
  assert.ok(pos.y >= area.y && pos.y < area.y + 35);
  await l(".answer header button").click();
  assert.ok(await l("#reader").evaluate((el) => el.matches(":modal")));
  assert.match(await l("#reader-body").textContent(), /Wer entscheidet/);
  const download = page.waitForEvent("download");
  await l("#reader-save").click();
  let exported = "";
  for await (const part of await (await download).createReadStream()) exported += part;
  assert.match(exported, /## Kritische Würdigung/);
  assert.match(exported, /## Gegenentwurf/);
  assert.doesNotMatch(exported, /sk-test-fixture|Projektdaten/);
  await page.keyboard.press("Escape");
  assert.ok(await l("#agent").isVisible());
  await l("#agent-input").fill("Nur eine kurze Einschätzung");
  await l("#agent-send").click();
  await l(".answer").nth(1).waitFor();
  assert.equal(await l(".answer").last().locator("script,img,a").count(), 0);
  assert.equal(await l(".answer").last().locator(".report h3").textContent(), "Einschätzung");
  assert.match(calls[1].input[2].content, /Kritische Würdigung/);
  await l("#agent-close").click();
  await page.keyboard.press("Control+s");
  await l("#save-with-chats").check();
  const file = await saveCopy(page);
  const other = await setup(t);
  await openCopy(other.page, file);
  await other.l("#pop-ok").click();
  await other.l("#assistant").click();
  await other.l(".proposal button").click();
  assert.equal(validate(await other.state()).variants[3].note, proposal.analysis);
  await l("#assistant").click();
  await l(".proposal button").click();
  const result = validate(await state());
  assert.equal(result.variants[3].note, proposal.analysis);
  const unit = result.variants[3].units.find((u) => u.id === "sg8");
  assert.equal(unit.area, "Nordwest");
  assert.equal(unit.scope, "Dezentral");
  assert.equal(unit.code, "58.5.8");
});

test("Geschwister an der Einfügemarke sortieren, Unterstruktur und unabhängige Varianten erhalten", async (t) => {
  const { page, l, card, state, center, drag } = await setup(t);
  const a = await card("sg6").boundingBox(),
    b = await card("sg7").boundingBox();
  await page.mouse.move(...(await center(card("sg9"))));
  await page.mouse.down();
  await page.mouse.move((a.x + a.width + b.x) / 2, b.y + b.height / 2, { steps: 8 });
  assert.ok(await l("#insertion").isVisible());
  await page.mouse.up();
  const after = validate(await state());
  const order = (data) => data.variants[0].units.filter((u) => u.parent === "root").map((u) => u.id);
  assert.deepEqual(order(after).slice(-4), ["sg6", "sg9", "sg7", "sg8"]);
  assert.equal(after.variants[0].units.find((u) => u.id === "campus").parent, "sg9");
  assert.deepEqual(after.variants.slice(1), example().variants.slice(1));
  assert.ok(await l("#insertion").isHidden());
  await page.reload();
  assert.ok((await center(card("sg9")))[0] < (await center(card("sg7")))[0]);
  await l('[data-node="sg9"]').focus();
  await page.keyboard.press("Alt+ArrowRight");
  assert.deepEqual(order(await state()).slice(-3), ["sg7", "sg9", "sg8"]);
  await l("#undo").click();
  assert.deepEqual(order(await state()), order(after));
  const box = await card("haus0").boundingBox();
  await drag("treff0", [box.x + box.width / 2, box.y + 2]);
  assert.ok((await center(card("treff0")))[1] < (await center(card("haus0")))[1]);
  await drag("sg9", card("sg7"));
  assert.equal((await state()).variants[0].units.find((u) => u.id === "sg9").parent, "sg7");
});
test("Antwortstream, Verlauf, Neustart, Wechsel und Abbruch bleiben getrennt", async (t) => {
  const requests = [];
  let sink;
  const event = (type, body = {}) => {
    const encoded = new TextEncoder().encode(
      "event: " + type + "\r\ndata: " + JSON.stringify({ type, ...body }) + "\r\n\r\n",
    );
    sink.enqueue(encoded.slice(0, 7));
    sink.enqueue(encoded.slice(7));
  };
  const instance = appServer(async (url, options) => {
    if (url.endsWith("/models/gpt-6.2-sol")) return Response.json({ id: "gpt-6.2-sol" });
    requests.push(JSON.parse(options.body));
    return new Response(
      new ReadableStream({
        start(c) {
          sink = c;
        },
      }),
      { headers: { "Content-Type": "text/event-stream; charset=utf-8" } },
    );
  });
  instance.listen(0, "127.0.0.1");
  await once(instance, "listening");
  t.after(() => instance.close());
  const { page, l } = await setup(t, {}, "http://127.0.0.1:" + instance.address().port + "/");
  async function connect() {
    await l("#agent-setup").click();
    await l("#agent-key").fill("sk-test-fixture");
    await l("#agent-connect").click();
    await l("#agent-input").waitFor();
  }
  async function ask(question) {
    sink = null;
    await l("#agent-input").fill(question);
    await l("#agent-send").click();
    await l("#agent-wait").waitFor();
    assert.equal(await l("#agent-wait i").count(), 3);
    for (let i = 0; !sink && i < 50; i++) await page.waitForTimeout(20);
    assert.ok(sink);
    assert.equal(requests.at(-1).stream, true);
  }
  async function complete(text) {
    event("response.completed", { response: { output: [{ type: "message", content: [{ text }] }] } });
    await l("#agent-stop").waitFor({ state: "hidden" });
  }
  await l("#assistant").click();
  await connect();
  await ask("Erster Auftrag");
  event("response.output_text.delta", { delta: "**Prüfung**" });
  await l(".live-answer strong").waitFor();
  assert.equal(await l(".answer").count(), 0);
  event("response.output_text.delta", { delta: " läuft" });
  await l(".live-answer").filter({ hasText: "läuft" }).waitFor();
  await l("#agent-close").click();
  await l('[data-stand="v2"]').click();
  await l("#assistant").click();
  await complete("**Prüfung** läuft\n\n## Offene Fragen\n\n- Wie weiter?");
  await l("#agent-close").click();
  await l("#show-compare").click();
  await l("#assistant").click();
  assert.match(await l("#agent-log").textContent(), /Prüfung läuft/);
  await l("#agent-clear").click();
  await ask("Zweiter Auftrag");
  assert.equal(requests.at(-1).input.length, 2);
  event("response.output_item.added", { item: { type: "function_call", name: "propose_variant" } });
  await l("#agent-progress").filter({ hasText: "Variante wird erstellt" }).waitFor();
  event("response.function_call_arguments.delta", {
    delta: '{"name":"Variante","analysis":"Notiz","review":{"verdict":"Gute Idee',
  });
  await l(".live-answer").filter({ hasText: "Gute Idee" }).waitFor();
  assert.doesNotMatch(await l(".live-answer").textContent(), /verdict|Notiz/);
  event("response.function_call_arguments.delta", {
    delta: '"},"operations":[{"action":"move","id":"haus0","parent":"sg3"}]}',
  });
  assert.ok(await l("#agent-progress").isVisible());
  assert.ok(await l("#agent-wait").isHidden());
  assert.equal(await l(".proposal").count(), 0);
  await l("#chat-dock").click();
  await l("#show-chart").click();
  await l("#canvas").focus();
  event("response.function_call_arguments.done");
  await l("#agent-progress").filter({ hasText: "Vorschau wird vorbereitet" }).waitFor();
  assert.doesNotMatch(await l(".live-answer").textContent(), /haus0|operations/);
  event("response.completed", {
    response: {
      output: [
        {
          type: "function_call",
          name: "propose_variant",
          arguments: JSON.stringify({
            name: "Variante",
            analysis: "Notiz",
            review: { verdict: "Gute Idee" },
            operations: [{ action: "move", id: "haus0", parent: "sg3" }],
          }),
        },
      ],
    },
  });
  await l(".proposal").waitFor();
  assert.ok(await l("#agent-progress").isHidden());
  assert.ok(await l("#canvas:focus").count());
  assert.ok(await l("#agent.docked").isVisible());
  await page.reload();
  await l("#assistant").click();
  assert.match(await l("#agent-log").textContent(), /Gute Idee/);
  await l("#agent-history").click();
  assert.equal(await l("#chat-list strong").count(), 2);
  await l("#chat-list strong").filter({ hasText: "Erster Auftrag" }).click();
  assert.match(await l("#agent-log").textContent(), /Prüfung läuft/);
  await l("#agent-input").waitFor();
  assert.equal(await l("#agent-status").textContent(), "OpenAI · gpt-6.2-sol");
  assert.doesNotMatch(await page.evaluate(() => JSON.stringify(sessionStorage)), /sk-test-fixture/);
  await l("#agent-log .reply-line").click();
  await l("#agent-log [data-question] textarea").fill("Neue Variante prüfen");
  await ask("Fortsetzung");
  assert.equal(requests.at(-1).input[1].content, "Erster Auftrag");
  assert.doesNotMatch(JSON.stringify(requests.at(-1).input), /Zweiter Auftrag/);
  event("response.output_text.delta", { delta: "Teilentwurf" });
  await l(".live-answer").waitFor();
  event("response.output_item.added", { item: { type: "function_call", name: "import_organigram" } });
  await l("#agent-progress").filter({ hasText: "Organigramm aus der Vorlage" }).waitFor();
  await l("#agent-stop").click();
  assert.ok(await l("#agent-progress").isHidden());
  assert.equal(await l(".live-answer").count(), 0);
  assert.equal(await l("#agent-input").inputValue(), "Fortsetzung");
  assert.equal(await l("#agent-log [data-question] textarea").inputValue(), "Neue Variante prüfen");
  await l("#agent-history").click();
  await l("#chat-list .danger").first().click();
  await l("#chat-list .danger").first().click();
  assert.doesNotMatch(
    await page.evaluate(() => localStorage.getItem("orgado.chats.1")),
    /Zweiter Auftrag|sk-test-fixture/,
  );
});
