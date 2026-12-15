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

test("Chat, Verlauf und Schrift lassen sich vergrößern und behalten die Ansicht", async (t) => {
  const { page, l, center } = await setup(t);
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
  await l("#chat-larger").click();
  await l("#chat-larger").click();
  assert.equal(await font("#agent-log .local"), "17px");
  await l("#agent-history").click();
  await l("#chat-expand").click({ position: { x: 2, y: 2 } });
  assert.equal(await width(), 1440);
  assert.equal(await font("#chat-list strong"), "17px");
  await l("#chat-list strong").click();
  assert.ok(await l("#agent-log .local").isVisible());
  await page.reload();
  await l("#assistant").click();
  assert.equal(await width(), 1440);
  assert.equal(await font("#agent-log .local"), "17px");
  await l("#chat-expand").click();
  assert.equal(await width(), 820);
  await l("#chat-grip").dblclick();
  assert.equal(await width(), 560);
  await l("#chat-size").click();
  assert.equal(await font("#agent-log .local"), "15px");
  await page.setViewportSize({ width: 350, height: 700 });
  assert.equal(await width(), 350);
  assert.ok(await l("#chat-expand").isHidden());
  assert.ok(await l("#chat-grip").isHidden());
  await l("#chat-larger").click();
  assert.equal(await font("#agent-log .local"), "16px");
  assert.ok(await l("#agent").evaluate((el) => el.scrollWidth <= el.clientWidth));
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
  await touch("touchStart", x, y);
  await touch("touchMove", x, y - 30);
  await touch("touchMove", x, y - 200);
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
  await complete("**Prüfung** läuft");
  await l("#agent-close").click();
  await l("#show-compare").click();
  await l("#assistant").click();
  assert.match(await l("#agent-log").textContent(), /Prüfung läuft/);
  await l("#agent-clear").click();
  await ask("Zweiter Auftrag");
  assert.equal(requests.at(-1).input.length, 2);
  event("response.function_call_arguments.delta", {
    delta: '{"name":"Variante","analysis":"Notiz","review":{"verdict":"Gute Idee',
  });
  await l(".live-answer").filter({ hasText: "Gute Idee" }).waitFor();
  assert.doesNotMatch(await l(".live-answer").textContent(), /verdict|Notiz/);
  await complete("Gute Idee");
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
  await ask("Fortsetzung");
  assert.equal(requests.at(-1).input[1].content, "Erster Auftrag");
  assert.doesNotMatch(JSON.stringify(requests.at(-1).input), /Zweiter Auftrag/);
  event("response.output_text.delta", { delta: "Teilentwurf" });
  await l(".live-answer").waitFor();
  await l("#agent-stop").click();
  assert.equal(await l(".live-answer").count(), 0);
  assert.equal(await l("#agent-input").inputValue(), "Fortsetzung");
  await l("#agent-history").click();
  await l("#chat-list .danger").first().click();
  await l("#chat-list .danger").first().click();
  assert.doesNotMatch(
    await page.evaluate(() => localStorage.getItem("orgado.chats.1")),
    /Zweiter Auftrag|sk-test-fixture/,
  );
});
