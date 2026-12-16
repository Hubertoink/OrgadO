import { validSource } from "./model.js";
import { importTool, variantTool } from "./proposal.js";

// Project files are shareable. Rebuild the public format in both directions
// instead of serializing the device archive or trusting extra fields on import.
function check(condition) {
  if (!condition) throw Error("Ungültiger KI-Verlauf");
}
function text(value) {
  check(typeof value === "string");
  return value;
}
function citation({ title, url, start, end }) {
  check(typeof url === "string" && url && validSource(url));
  check(Number.isSafeInteger(start) && start >= 0 && Number.isSafeInteger(end) && end >= start);
  return { title: text(title), url, start, end };
}
function planData(plan, imported) {
  const field = imported ? "units" : "operations";
  const schema = (imported ? importTool : variantTool).parameters.properties[field].items.properties;
  const items = plan[field].map((item) => {
    const data = {};
    for (const key of Object.keys(schema)) {
      if (!Object.hasOwn(item, key)) continue;
      if (key === "people") {
        data.people = item.people.map(({ name, role }) => ({ name: text(name), role: text(role) }));
      } else if (key === "vk") {
        check(item.vk === null || Number.isFinite(item.vk));
        data.vk = item.vk;
      } else data[key] = text(item[key]);
    }
    return data;
  });
  return { name: text(plan.name), analysis: text(plan.analysis), [field]: items };
}
function turnData(turn) {
  const stand = text(turn.stand);
  if (turn.local) return { stand, local: text(turn.local) };
  const { result } = turn;
  const answer = { text: text(result.text), citations: result.citations.map(citation) };
  const clean = { stand, prompt: text(turn.prompt), result: answer };
  if (["image", "file", "multiple"].includes(turn.attachment)) clean.attachment = turn.attachment;
  if (result.researched) answer.researched = true;
  if (Array.isArray(result.webSources)) {
    answer.webSources = [
      ...new Set(result.webSources.filter((url) => typeof url === "string" && url && validSource(url))),
    ];
  }
  if (result.plan) {
    if (turn.standId !== undefined) {
      check(/^[\w-]{1,100}$/.test(text(turn.standId)));
      clean.standId = turn.standId;
    }
    answer.imported = !!result.imported;
    answer.plan = planData(result.plan, answer.imported);
    if (turn.changes) clean.changes = turn.changes.map(text);
    if (turn.stamp) clean.stamp = text(turn.stamp);
  }
  return clean;
}

export function projectHistory({ version, threads, active }) {
  check(version === 1 && Array.isArray(threads) && threads.length);
  const ids = new Set();
  const clean = threads.map(({ id, title, stand, time, turns, settings }) => {
    check(typeof id === "string" && /^[\w-]{1,100}$/.test(id) && !ids.has(id));
    check(Number.isSafeInteger(time) && Number.isFinite(new Date(time).getTime()));
    check(Array.isArray(turns) && turns.length);
    ids.add(id);
    const item = { id, title: text(title), stand: text(stand), time, turns: turns.map(turnData) };
    if (settings) {
      const { scope, people, web, effort } = settings;
      check(["all", "current", "structure", "none"].includes(scope));
      check(typeof people === "boolean" && typeof web === "boolean");
      check(["medium", "high", "xhigh"].includes(effort));
      item.settings = { scope, people, web, effort };
    }
    return item;
  });
  check(active === null || ids.has(active));
  return { version, active, threads: clean };
}
