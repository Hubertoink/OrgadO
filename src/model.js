const types = {
  Abteilung: "building",
  Sachgebiet: "org",
  Stabsstelle: "staff",
  Referat: "briefcase",
  Jugendhaus: "house",
  Jugendtreff: "meet",
  Fachstelle: "compass",
  Querschnittsaufgabe: "layers",
  Medienpädagogik: "media",
  Bildungsangebot: "campus",
  "Mobiles Angebot": "compass",
  Spielplatz: "tree",
  Projekt: "project",
  Team: "org",
  Angebot: "layers",
  "Sonstige Einheit": "folder",
};
const fields = ["name", "type", "code", "scope", "tasks", "area", "audience", "function", "principles"];
const scopes = ["Dezentral", "Zentral", "Gemischt"];
const palette = {
  Abteilung: "#252833",
  Dezentral: "#566993",
  Zentral: "#41485b",
  Gemischt: "#6a617d",
  Einheit: "#e9edf4",
};
// Each column pairs a dark and a light shade with a contrasting foreground.
const darkColors = {
  Blau: "#34568b",
  Petrol: "#14666b",
  Waldgrün: "#37664a",
  Ocker: "#88531c",
  Bordeaux: "#943d55",
  Violett: "#69508c",
};
export const colors = {
  ...darkColors,
  Himmelblau: "#c5e0fa",
  Türkis: "#abe3df",
  Salbei: "#c8e3c9",
  Sand: "#f6d79e",
  Rosé: "#facbd2",
  Flieder: "#dfd1f6",
};
export function unitColors({ type, scope, color }) {
  if (color) {
    const fill = colors[color];
    const ink = Object.hasOwn(darkColors, color) ? "#ffffff" : "#202839";
    return { fill, ink, detail: ink, symbol: ink };
  }
  if (type === "Abteilung")
    return { fill: palette.Abteilung, ink: "#ffffff", detail: "#cdd2de", symbol: "#fafbfd" };
  if (type === "Sachgebiet")
    return { fill: palette[scope], ink: "#ffffff", detail: "#e0e5f1", symbol: "#ffffff" };
  return { fill: palette.Einheit, ink: "#2d374e", detail: "#60697a", symbol: "#52648a" };
}
const storageKey = "orgado.projekt.1";
const clone = (value) => JSON.parse(JSON.stringify(value));
const uid = () => "n" + crypto.getRandomValues(new Uint32Array(2)).join("-");
const rootId = "root";
export function validSource(url) {
  if (!url) return true;
  try {
    const link = new URL(url);
    return link.protocol === "https:" && !link.username && !link.password;
  } catch {
    return false;
  }
}
export function validPerson(p) {
  return (
    !!p &&
    typeof p.name === "string" &&
    !!p.name.trim() &&
    p.name.length <= 100 &&
    typeof p.role === "string" &&
    !!p.role.trim() &&
    p.role.length <= 70 &&
    (p.source === undefined ||
      (typeof p.source === "string" && p.source.length <= 1500 && validSource(p.source)))
  );
}
export function peopleText(unit) {
  return (unit.people || [])
    .map((p) => p.role + " · " + p.name + (p.source ? " (" + p.source + ")" : ""))
    .join(", ");
}
function make(id, parent, name, type, extra = {}) {
  return {
    id,
    parent,
    name,
    type,
    code: "",
    scope: "Dezentral",
    tasks: "",
    area: "",
    audience: "",
    function: "",
    principles: "",
    ...extra,
  };
}
function start(name) {
  return {
    format: "OrgadO-1",
    example: false,
    current: "ist",
    variants: [
      {
        id: "ist",
        name: "Ist-Stand",
        note: "",
        units: [make(rootId, null, name, "Abteilung", { scope: "Zentral", code: "Abteilungsleitung" })],
      },
    ],
  };
}
function example() {
  const db = start("Jugendförderung"),
    v = db.variants[0],
    units = v.units;
  db.example = true;
  units[0].tasks = "Fachliche und organisatorische Leitung der Jugendförderung.";
  v.note =
    "Beispiel mit sieben dezentralen und zwei zentralen Sachgebieten. Die Namen, Aufgaben und Zuordnungen sind Platzhalter.";
  const areas = ["Nord", "Nordost", "Ost", "Mitte", "Süd", "Südwest", "West"];
  areas.forEach((area, i) => {
    const id = "sg" + (i + 1);
    units.push(
      make(id, rootId, area, "Sachgebiet", {
        area,
        code: "SG 0" + (i + 1),
        principles: "Sozialraumorientierung",
        tasks: "Angebote im Sozialraum koordinieren und Einrichtungen fachlich begleiten.",
      }),
    );
    units.push(
      make("haus" + i, id, "Jugendhaus " + area, "Jugendhaus", {
        area,
        tasks: "Offene Kinder- und Jugendarbeit im Stadtteil.",
      }),
    );
    if ([0, 3, 6].includes(i))
      units.push(make("treff" + i, id, "Jugendtreff " + area, "Jugendtreff", { area }));
  });
  units.push(
    make("sg8", rootId, "Querschnitt", "Sachgebiet", {
      code: "SG 08",
      scope: "Zentral",
      tasks: "Stadtweite Querschnittsaufgaben koordinieren.",
    }),
    make("sg9", rootId, "Medien & Projekte", "Sachgebiet", {
      code: "SG 09",
      scope: "Zentral",
      tasks: "Medienpädagogik und Projekte koordinieren.",
    }),
    make("beratung", "sg8", "Fachberatung", "Fachstelle", { scope: "Zentral", area: "Stadtweit" }),
    make("beteiligung", "sg8", "Beteiligung", "Querschnittsaufgabe", { scope: "Zentral" }),
    make("medien", "sg9", "Medienpädagogik", "Medienpädagogik", { scope: "Zentral", area: "Stadtweit" }),
    make("campus", "sg9", "Campus Neckarstadt-West", "Bildungsangebot", {
      area: "Neckarstadt-West",
      audience: "Grundschulkinder",
      tasks: "Außerschulische Bildungs- und Freizeitangebote im Stadtteil koordinieren.",
    }),
  );
  const a = clone(v),
    b = clone(v);
  Object.assign(a, {
    id: "v1",
    name: "Variante 1",
    note: "Das zentrale Sachgebiet Medien & Projekte wird aufgeteilt. Reicht die verfügbare Leitungszeit für den Campus sowie die Einrichtungen im Westen?",
  });
  a.units = a.units.filter((u) => u.id !== "sg9");
  a.units.find((u) => u.id === "medien").parent = "sg8";
  a.units.find((u) => u.id === "campus").parent = "sg7";
  Object.assign(b, {
    id: "v2",
    name: "Variante 2",
    note: "Nord und Nordost werden gemeinsam geleitet. Wie kann die Präsenz der Leitung in beiden Sozialräumen gesichert werden?",
  });
  b.units = b.units.filter((u) => u.id !== "sg2");
  Object.assign(
    b.units.find((u) => u.id === "sg1"),
    { name: "Nord & Nordost", area: "Nord, Nordost" },
  );
  b.units.forEach((u) => {
    if (u.parent === "sg2") u.parent = "sg1";
  });
  db.variants.push(a, b);
  return db;
}
// Sum integer ten-thousandths to keep decimal input stable across deep hierarchies.
const vkScale = 10000;
const vkNumber = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 4 });
export const formatVK = (value) => (value == null ? "–" : vkNumber.format(value) + " VK");
export function validVK(value) {
  return (
    Number.isFinite(value) &&
    value >= 0 &&
    value < 1_000_000 &&
    Math.round(value * vkScale) / vkScale === value
  );
}
export function vkTotals(units) {
  const children = new Map();
  for (const u of units) {
    if (!children.has(u.parent)) children.set(u.parent, []);
    children.get(u.parent).push(u);
  }
  const totals = new Map();
  function visit(unit) {
    let sum;
    for (const child of children.get(unit.id) || []) {
      const value = visit(child);
      if (value !== undefined) sum = (sum ?? 0) + value;
    }
    const subtotal = sum === undefined ? undefined : sum / vkScale;
    if (unit.vk !== undefined) sum = (sum ?? 0) + Math.round(unit.vk * vkScale);
    totals.set(unit.id, { subtotal, total: sum === undefined ? undefined : sum / vkScale });
    return sum;
  }
  for (const branch of children.get(null) || []) visit(branch);
  return totals;
}
function validate(p) {
  const invalid = () => {
    throw Error("Ungültiges OrgadO-Projekt");
  };
  const str = (s, max = 6000) => typeof s === "string" && s.length <= max;
  const validId = (id) => str(id, 100) && /^[a-zA-Z0-9_-]+$/.test(id);
  if (
    p?.format !== "OrgadO-1" ||
    !Array.isArray(p.variants) ||
    !p.variants.length ||
    p.variants[0].id !== "ist" ||
    (p.hideVK !== undefined && typeof p.hideVK !== "boolean") ||
    typeof p.example !== "boolean"
  )
    invalid();
  const all = new Set();
  for (const v of p.variants) {
    if (
      !validId(v.id) ||
      all.has(v.id) ||
      !str(v.name, 85) ||
      !v.name.trim() ||
      !str(v.note, 3000) ||
      !Array.isArray(v.units) ||
      !v.units.length ||
      v.units.length > 2000
    )
      invalid();
    all.add(v.id);
    const map = new Map();
    for (const u of v.units) {
      if (
        !validId(u.id) ||
        map.has(u.id) ||
        !fields.every((f) => str(u[f])) ||
        !u.name.trim() ||
        !str(u.name, 110) ||
        !str(u.code, 24) ||
        !Object.hasOwn(types, u.type) ||
        (u.vk !== undefined && !validVK(u.vk)) ||
        (u.people !== undefined &&
          (!Array.isArray(u.people) || u.people.length > 100 || !u.people.every(validPerson))) ||
        (u.staffLayout !== undefined && !["side", "line"].includes(u.staffLayout)) ||
        (u.color !== undefined && (typeof u.color !== "string" || !Object.hasOwn(colors, u.color))) ||
        (u.locked !== undefined && typeof u.locked !== "boolean") ||
        !scopes.includes(u.scope)
      )
        invalid();
      if ((u.id === rootId) !== (u.type === "Abteilung") || (u.id === rootId && u.parent !== null)) invalid();
      if (
        u.position !== undefined &&
        (!u.position ||
          ![u.position.x, u.position.y].every((n) => Number.isFinite(n) && Math.abs(n) <= 1000000))
      )
        invalid();
      map.set(u.id, u);
    }
    if (!map.has(rootId)) invalid();
    for (let u of v.units) {
      const seen = new Set();
      while (u.parent !== null) {
        if (!map.has(u.parent) || seen.has(u.id) || seen.size >= 100) invalid();
        seen.add(u.id);
        u = map.get(u.parent);
      }
    }
  }
  if (!all.has(p.current)) invalid();
  return p;
}
// Only the unit that starts a lock stores it. A nested lock survives unlocking its parent.
export function branchLocks(units) {
  const owners = new Map(),
    fixed = new Set();
  if (!units.some((u) => u.locked)) return { owners, fixed };
  const parents = new Map(units.map((u) => [u.id, u]));
  for (const unit of units) {
    let owner;
    for (let u = unit; u; u = parents.get(u.parent)) {
      if (u.locked) owner = u;
      if (unit.locked) fixed.add(u.id);
    }
    if (owner) {
      owners.set(unit.id, owner);
      fixed.add(unit.id);
    }
  }
  return { owners, fixed };
}

export class LockedBranchError extends Error {}

// Check the final tree, including indirect moves through an ancestor or a new child.
export function verifyBranchLocks(before, after, allowUnlock = false) {
  const { owners, fixed } = branchLocks(before);
  if (!owners.size) return;
  const next = new Map(after.map((u) => [u.id, u]));
  function reject(unit) {
    throw new LockedBranchError(
      "„" +
        unit.name +
        "“ ist durch eine Zweigsperre geschützt. Der Zweig und seine Zuordnung müssen unverändert bleiben.",
    );
  }
  for (const unit of before) {
    if (!fixed.has(unit.id)) continue;
    const updated = next.get(unit.id);
    const owner = owners.get(unit.id);
    if (!updated) reject(owner ?? unit);
    if (owner) {
      const unlocked = allowUnlock && owner === unit && !updated.locked;
      const expected = unlocked ? { ...unit } : unit;
      if (unlocked) delete expected.locked;
      if (JSON.stringify(expected) !== JSON.stringify(updated)) reject(owner);
    } else if (
      unit.parent !== updated.parent ||
      JSON.stringify(unit.position) !== JSON.stringify(updated.position) ||
      (unit.parent === rootId &&
        (unit.type === "Stabsstelle" && unit.staffLayout !== "line") !==
          (updated.type === "Stabsstelle" && updated.staffLayout !== "line"))
    )
      reject(unit);
  }
  for (const unit of after) {
    if (owners.has(unit.parent) && !owners.has(unit.id)) reject(owners.get(unit.parent));
  }
}

function descendants(id, units) {
  const found = new Set([id]),
    queue = [id];
  while (queue.length) {
    const next = queue.shift();
    for (const u of units)
      if (u.parent === next && !found.has(u.id)) {
        queue.push(u.id);
        found.add(u.id);
      }
  }
  return found;
}
function copyBranch(id, units) {
  const ids = descendants(id, units);
  return clone([units.find((u) => u.id === id), ...units.filter((u) => u.id !== id && ids.has(u.id))]);
}
function duplicate(branch, target, parent, position) {
  const existing = new Set(target.units.map((u) => u.id));
  // Preserve identity for comparison when a branch is absent from another variant.
  const ids = new Map(branch.map((u) => [u.id, existing.has(u.id) ? uid() : u.id]));
  const copies = branch.map((u) => {
    const copy = { ...u, id: ids.get(u.id), parent: ids.get(u.parent) ?? null };
    delete copy.position;
    return copy;
  });
  const first = copies[0];
  first.parent = parent;
  if (position && !parent) first.position = position;
  if (existing.has(branch[0].id)) first.name = first.name.slice(0, 102) + " (Kopie)";
  return copies;
}
export {
  types,
  fields,
  scopes,
  palette,
  storageKey,
  clone,
  uid,
  rootId,
  make,
  start,
  example,
  validate,
  descendants,
  copyBranch,
  duplicate,
};
