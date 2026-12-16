import { test } from "node:test";
import assert from "node:assert/strict";
import { example, validate, make, vkTotals, LockedBranchError } from "../src/model.js";
import { prepareVariant, prepareImport } from "../src/proposal.js";

test("Entwurf darf weder Zyklen noch Löschungen mit verwaisten Kindern erzeugen", () => {
  const { variants } = example();
  for (const op of [
    { action: "move", id: "sg1", parent: "haus0" },
    { action: "remove", id: "sg1" },
    { action: "move", id: "root", parent: "sg2" },
    { action: "person", id: "sg1", name: "Test", role: "Leitung", source: "https://example.org/unbelegt" },
  ]) {
    assert.throws(() =>
      prepareVariant(variants[0], variants, { name: "Prüfung", analysis: "Test", operations: [op] }),
    );
    assert.deepEqual(variants, example().variants);
  }
});

test("Vorschau unterstützt neue Einheiten und anschließende Umbesetzungen", () => {
  const { variants } = example();
  const { draft } = prepareVariant(variants[0], variants, {
    name: "Variante 1",
    analysis: "Test",
    operations: [
      { action: "add", id: "planung", parent: "root", name: "Planung", type: "Referat", tasks: "" },
      { action: "move", id: "haus0", parent: "planung" },
      { action: "tasks", id: "planung", tasks: "Planung koordinieren" },
    ],
  });
  assert.equal(draft.name, "Variante 1 (2)");
  const unit = draft.units.at(-1);
  assert.equal(draft.units.find((u) => u.id === "haus0").parent, unit.id);
  assert.equal(unit.tasks, "Planung koordinieren");
  assert.deepEqual(variants, example().variants);
});

test("Import weist mehrdeutige IDs, mehrere Wurzeln, verwaiste Einheiten und Zyklen zurück", () => {
  const { variants } = example();
  const base = {
    name: "Leitung",
    type: "Abteilung",
    id: "a",
    parent: "",
    code: "",
    scope: "Zentral",
    color: "",
    tasks: "",
    people: [],
  };
  const item = { ...base, name: "West", id: "b", parent: "a", type: "Sachgebiet" };
  for (const units of [
    [base, base],
    [base, { ...base, id: "c" }],
    [base, { ...item, parent: "nichtDa" }],
    [base, { ...item, parent: "b" }],
    [base, { ...item, parent: "c" }, { ...item, id: "c", parent: "b" }],
    [base, { ...item, color: "ungültig" }],
    [base, { ...item, people: [{ name: "", role: "SGL" }] }],
  ]) {
    assert.throws(() => prepareImport(variants, { name: "Vorlage", analysis: "Test", units }));
    assert.deepEqual(variants, example().variants);
  }
  const { draft } = prepareImport(variants, { name: "Variante 1", analysis: "Test", units: [item, base] });
  assert.equal(draft.name, "Variante 1 (2)");
  assert.equal(draft.units[0].parent, "root");
});

test("VK inklusive Stabsstellen, tiefer Zweige und exakter Dezimalwerte ohne Doppelzählung", () => {
  const project = example();
  const units = project.variants[0].units;
  units.push(
    make("staff", "root", "Stab", "Stabsstelle", { vk: 0.1 }),
    make("team", "staff", "Team", "Team", { vk: 0.2 }),
    make("sub", "team", "Projekt", "Projekt", { vk: 0.0001 }),
    make("free", null, "Frei", "Team", { vk: 20 }),
  );
  const totals = vkTotals(units);
  assert.equal(totals.get("root").total, 0.3001);
  assert.equal(totals.get("team").subtotal, 0.0001);
  assert.equal(totals.get("staff").total, 0.3001);
  const { draft } = prepareVariant(project.variants[0], project.variants, {
    name: "VK",
    analysis: "Test",
    operations: [
      { action: "vk", id: "team", vk: 1.75 },
      { action: "vk", id: "staff", vk: null },
    ],
  });
  assert.equal(vkTotals(draft.units).get("root").total, 1.7501);
  for (const invalid of [-1, 0.00001, "1.0", null, Infinity, NaN]) {
    units[0].vk = invalid;
    assert.throws(() => validate(project));
  }
});

test("Eine Zweigsperre schützt Inhalte, alle Nachfahren, Zuordnungen und übergeordnete Verschiebungen", () => {
  const project = example();
  const { variants } = project;
  const stand = variants[0];
  const unit = stand.units.find((u) => u.id === "sg1");
  unit.locked = true;
  const before = structuredClone(project);
  const propose = (op) => prepareVariant(stand, variants, { name: "Test", analysis: "", operations: [op] });
  for (const op of [
    { action: "tasks", id: "haus0", tasks: "Test" },
    { action: "move", id: "sg1", parent: "sg3" },
    { action: "remove", id: "haus0" },
    { action: "move", id: "sg3", parent: "haus0" },
    { action: "add", id: "neu", parent: "sg1", name: "Büro", type: "Team", tasks: "" },
    { action: "vk", id: "treff0", vk: 2 },
  ])
    assert.throws(() => propose(op), LockedBranchError);
  assert.deepEqual(project, before);
  delete unit.locked;
  stand.units.find((u) => u.id === "haus0").locked = true;
  assert.throws(() => propose({ action: "move", id: "sg1", parent: "sg3" }), LockedBranchError);
  unit.locked = "true";
  assert.throws(() => validate(project));
});
