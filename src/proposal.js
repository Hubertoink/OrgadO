import {
  formatVK,
  validVK,
  colors,
  scopes,
  clone,
  make,
  uid,
  rootId,
  types,
  validate,
  validPerson,
  verifyBranchLocks,
} from "./model.js";

// Both the API and the local preview use this small, explicit set of operations.
function record(properties) {
  return { type: "object", properties, required: Object.keys(properties), additionalProperties: false };
}
const string = { type: "string" };
const vk = { type: ["number", "null"] };
export const variantTool = {
  type: "function",
  name: "propose_variant",
  description:
    "Erstelle eine Vorschau für konkrete Änderungen am aktiven Stand. Für Fragen, Analysen und Vergleiche direkt antworten. Die Vorschau verändert keine Daten.",
  strict: true,
  parameters: record({
    name: string,
    analysis: { ...string, description: "Kurze Notiz für die Variante in Klartext, maximal 3000 Zeichen." },
    review: {
      anyOf: [
        { type: "null" },
        record({
          verdict: {
            ...string,
            description: "Urteil in zwei bis drei Sätzen mit wichtigster Konsequenz für die Entscheidung.",
          },
          assessment: {
            ...string,
            description:
              "Konkrete Stärken und Schwächen der Ausgangsvariante. Priorisierte Befunde mit Beleg, Wirkung und Abhilfe.",
          },
          alternative: {
            ...string,
            description: "Anderes Ordnungsprinzip und Begründung der wichtigsten Zuordnungen.",
          },
          tradeoffs: {
            ...string,
            description:
              "Vergleich anhand derselben Kriterien, möglichst als Tabelle. Zielkonflikte, belastbare Zahlen und stärkster Einwand gegen den Vorschlag.",
          },
          recommendation: {
            ...string,
            description:
              "Begründete Wahl, Bedingungen für eine andere Entscheidung, Umsetzungsschritte und Erfolgskriterien.",
          },
          questions: {
            ...string,
            description: "Bis zu drei konkrete offene Entscheidungsfragen als Liste, sonst leer.",
          },
        }),
      ],
    },
    operations: {
      type: "array",
      items: record({
        action: {
          type: "string",
          enum: ["add", "move", "rename", "tasks", "remove", "person", "vk", "scope", "area", "code"],
        },
        id: string,
        parent: string,
        name: string,
        type: { type: "string", enum: ["", ...Object.keys(types).filter((t) => t !== "Abteilung")] },
        tasks: string,
        vk,
        role: string,
        value: string,
        source: string,
      }),
    },
  }),
};
function describe(draft, variants, plan) {
  const title = plan.name.trim().slice(0, 76);
  if (!title) throw Error();
  draft.name = title;
  let suffix = 2;
  while (variants.some((v) => v.name.toLowerCase() === draft.name.toLowerCase()))
    draft.name = title + " (" + suffix++ + ")";
  draft.note = plan.analysis.slice(0, 3000);
}
export const importTool = {
  type: "function",
  name: "import_organigram",
  description:
    "Neues Organigramm aus einer eindeutigen Vorlage als separate Variante vorbereiten. Keine bestehenden Einheiten übernehmen. Bei unklarer Zuordnung zuerst nachfragen.",
  strict: true,
  parameters: record({
    name: string,
    analysis: string,
    units: {
      type: "array",
      items: record({
        id: string,
        parent: string,
        name: string,
        code: string,
        type: { type: "string", enum: Object.keys(types) },
        scope: { type: "string", enum: scopes },
        color: { type: "string", enum: ["", ...Object.keys(colors)] },
        tasks: string,
        vk,
        people: { type: "array", items: record({ name: string, role: string }) },
      }),
    },
  }),
};
export function prepareImport(variants, plan) {
  if (!Array.isArray(plan.units) || plan.units.length < 1 || plan.units.length > 2000) throw Error();
  const draft = { id: uid(), units: [] };
  describe(draft, variants, plan);
  const items = new Map();
  for (const u of plan.units) {
    if (typeof u.id !== "string" || !u.id.trim() || items.has(u.id) || !Array.isArray(u.people))
      throw Error();
    const item = make(u.type === "Abteilung" ? rootId : uid(), null, u.name, u.type, {
      code: u.code,
      scope: u.scope,
      tasks: u.tasks,
    });
    if (u.vk != null) item.vk = u.vk;
    if (u.color) item.color = u.color;
    if (u.people.length) item.people = u.people.map(({ name, role }) => ({ name, role }));
    items.set(u.id, item);
  }
  const changes = [];
  for (const u of plan.units) {
    const item = items.get(u.id);
    const parent = items.get(u.parent);
    if (item.id === rootId ? u.parent !== "" : !parent) throw Error();
    item.parent = parent?.id ?? null;
    draft.units.push(item);
    const label = (unit) => [unit.code, unit.name].filter(Boolean).join(" · ");
    changes.push(
      [
        label(item) + " (" + item.type + ")",
        parent ? "unter " + label(parent) : "",
        item.vk === undefined ? "" : formatVK(item.vk),
        item.tasks,
        ...(item.people || []).map((p) => p.role + " · " + p.name),
      ]
        .filter(Boolean)
        .join(" – "),
    );
  }
  validate({ format: "OrgadO-1", example: false, current: draft.id, variants: [variants[0], draft] });
  return { draft, changes };
}
function unitLabel(unit) {
  return unit ? [unit.code, unit.name].filter(Boolean).join(" · ") : "Ohne Zuordnung";
}
export function prepareVariant(stand, variants, plan, sources = []) {
  const reject = () => {
    throw Error(
      "Der Entwurf enthält ungültige Zuordnungen oder unvollständige Angaben. Bitte neu erstellen lassen.",
    );
  };
  if (
    !plan?.name?.trim() ||
    !Array.isArray(plan.operations) ||
    !plan.operations.length ||
    plan.operations.length > 200
  )
    reject();
  const draft = clone(stand);
  draft.id = uid();
  describe(draft, variants, plan);
  const index = new Map(draft.units.map((u) => [u.id, u]));
  const changes = [];
  const previousTasks = new Map();
  for (const op of plan.operations) {
    const u = index.get(op.id),
      parent = index.get(op.parent);
    if (["add", "move"].includes(op.action) && op.parent && !parent) reject();
    const destination = unitLabel(parent);
    if (op.action === "add") {
      if (u || !op.id || !op.name.trim() || !Object.hasOwn(types, op.type) || op.type === "Abteilung")
        reject();
      const unit = make(uid(), parent?.id || null, op.name, op.type, { tasks: op.tasks });
      if (op.vk != null) unit.vk = op.vk;
      draft.units.push(unit);
      index.set(op.id, unit);
      changes.push(
        op.type +
          " „" +
          unit.name +
          "“ anlegen → " +
          destination +
          (unit.vk != null ? " · " + formatVK(unit.vk) : "") +
          (unit.tasks ? " · " + unit.tasks : ""),
      );
      continue;
    }
    if (!u) reject();
    switch (op.action) {
      case "move":
        if (u.id === rootId) reject();
        if (u.parent === (parent?.id || null)) break;
        changes.push(
          unitLabel(u) + " · " + unitLabel(draft.units.find((v) => v.id === u.parent)) + " → " + destination,
        );
        u.parent = parent?.id || null;
        delete u.position;
        break;
      case "scope":
      case "area":
      case "code": {
        const prop = op.action;
        if (
          typeof op.value !== "string" ||
          (prop === "scope" && !scopes.includes(op.value)) ||
          (prop === "area" && op.value.length > 200)
        )
          reject();
        if (u[prop] === op.value) break;
        const field = { scope: "Ausrichtung", area: "Sozialraum", code: "Kürzel" }[prop];
        changes.push(unitLabel(u) + " · " + field + " · " + (u[prop] || "–") + " → " + (op.value || "–"));
        u[prop] = op.value;
        break;
      }
      case "rename":
        if (u.name === op.name) break;
        changes.push("Umbenennen · " + unitLabel(u) + " → " + op.name);
        u.name = op.name;
        break;
      case "vk":
        if (op.vk !== null && !validVK(op.vk)) reject();
        if ((u.vk ?? null) === op.vk) break;
        changes.push(
          "Eigene Stellenanteile für " + unitLabel(u) + " · " + formatVK(u.vk) + " → " + formatVK(op.vk),
        );
        if (op.vk === null) delete u.vk;
        else u.vk = op.vk;
        break;
      case "tasks":
        if (u.tasks === op.tasks) break;
        if (u.tasks) previousTasks.set(changes.length, u.tasks);
        changes.push("Aufgaben für " + unitLabel(u) + " → " + (op.tasks || "entfernen"));
        u.tasks = op.tasks;
        break;
      case "remove":
        if (u.id === rootId || draft.units.some((child) => child.parent === u.id)) reject();
        changes.push("Im Entwurf entfernen · " + unitLabel(u));
        draft.units = draft.units.filter((x) => x !== u);
        index.delete(op.id);
        break;
      case "person": {
        const person = { name: op.name, role: op.role, source: op.source };
        if (!validPerson(person) || (op.source && !sources.includes(op.source))) reject();
        if (
          u.people?.some(
            (p) =>
              p.name === person.name && p.role === person.role && (p.source || "") === (person.source || ""),
          )
        )
          break;
        (u.people ??= []).push(person);
        changes.push(
          unitLabel(u) +
            " · " +
            op.role +
            " hinzufügen → " +
            op.name +
            (op.source ? " · " + op.source : " · ohne Quellenbeleg"),
        );
        break;
      }
      default:
        reject();
    }
  }
  validate({
    format: "OrgadO-1",
    example: false,
    current: draft.id,
    variants: [{ ...stand, id: "ist" }, draft],
  });
  verifyBranchLocks(stand.units, draft.units);
  return { draft, changes, previousTasks };
}
