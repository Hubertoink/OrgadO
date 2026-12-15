import { icon } from "./icons.js";
import { uid } from "./model.js";
import { projectHistory } from "./chat-file.js";
const $ = (id) => document.getElementById(id);
const key = "orgado.chats.1";
const desktop = window.orgadoDesktop;
const warning = $("chat-warning");
function warn() {
  warning.textContent =
    "Chatverlauf konnte nicht gespeichert oder gelesen werden. Neue Nachrichten bleiben vorerst in diesem Fenster.";
  warning.hidden = false;
}
export function chatArchive(onSelect) {
  let db = { threads: [], active: null },
    readable = true;
  try {
    const raw = desktop ? desktop.chats() : localStorage.getItem(key);
    if (raw === false) throw Error();
    if (raw) {
      const data = JSON.parse(raw);
      if (
        !Array.isArray(data?.threads) ||
        !data.threads.every((t) => typeof t.id === "string" && Array.isArray(t.turns))
      )
        throw Error();
      db = data;
    }
  } catch {
    warn();
    readable = false;
  }
  const current = () => db.threads.find((t) => t.id === db.active);
  // Older device archives did not record which project a conversation belonged to.
  if (!Array.isArray(db.projectChats)) db.projectChats = current() ? [db.active] : [];
  function save() {
    if (!readable) return;
    try {
      const data = JSON.stringify(db);
      if (desktop) {
        if (!desktop.chats(data)) throw Error();
      } else localStorage.setItem(key, data);
      warning.hidden = true;
    } catch {
      warn();
    }
  }
  function select(thread) {
    db.active = thread?.id ?? null;
    save();
    show(false);
    onSelect(thread);
  }
  function bookmark() {
    return { active: db.active, ids: [...db.projectChats] };
  }
  function resume({ active, ids }) {
    db.projectChats = ids;
    select(db.threads.find((t) => t.id === active));
  }
  function openProject(history, limits) {
    if (!history) return resume({ active: null, ids: [] });
    const ids = [],
      added = [];
    let active = null;
    const scopes = ["none", "structure", "current", "all"];
    for (const thread of history.threads) {
      const sourceId = thread.id;
      // Imported chats may narrow the user's context, never widen it on their own.
      if (thread.settings) {
        const settings = thread.settings;
        if (scopes.indexOf(settings.scope) > scopes.indexOf(limits.scope)) settings.scope = limits.scope;
        settings.people &&= limits.people;
        settings.web &&= limits.web;
      }
      const same = db.threads.find((t) => {
        if (t.time !== thread.time || t.turns.length !== thread.turns.length) return false;
        try {
          const normalized = projectHistory({ version: 1, active: null, threads: [t] }).threads[0];
          return JSON.stringify({ ...normalized, id: sourceId }) === JSON.stringify(thread);
        } catch {
          return false;
        }
      });
      if (!same) {
        if (db.threads.some((t) => t.id === sourceId)) thread.id = uid();
        added.push(thread);
      }
      const id = same?.id ?? thread.id;
      ids.push(id);
      if (sourceId === history.active) active = id;
    }
    db.threads.unshift(...added);
    resume({ active, ids });
  }
  function show(open) {
    $("chat-history").hidden = !open;
    $("agent-history").setAttribute("aria-expanded", open);
    if (!open) return;
    const list = $("chat-list");
    list.replaceChildren();
    if (!db.threads.length) list.textContent = "Noch keine Gespräche gespeichert.";
    for (const thread of db.threads) {
      const row = document.createElement("div"),
        button = document.createElement("button"),
        remove = document.createElement("button");
      button.type = remove.type = "button";
      const title = document.createElement("strong"),
        sub = document.createElement("small");
      title.textContent = thread.title;
      sub.textContent =
        thread.stand +
        " · " +
        new Date(thread.time).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" });
      button.append(title, sub);
      button.setAttribute("aria-current", thread === current());
      button.onclick = () => (thread === current() ? show(false) : select(thread));
      remove.className = "square danger";
      remove.title = "Chat löschen";
      remove.setAttribute("aria-label", "Chat löschen");
      remove.innerHTML = icon("bin");
      remove.onclick = () => {
        if (!remove.dataset.confirm) {
          remove.dataset.confirm = "true";
          remove.textContent = "Löschen?";
          remove.className = "btn danger";
          return;
        }
        db.threads = db.threads.filter((t) => t !== thread);
        db.projectChats = db.projectChats.filter((id) => id !== thread.id);
        if (db.active === thread.id) select(null);
        else {
          save();
          show(true);
        }
      };
      row.append(button, remove);
      list.append(row);
    }
  }
  $("agent-history").onclick = () => show($("chat-history").hidden);
  return {
    current,
    show,
    bookmark,
    resume,
    openProject,
    choices: () =>
      db.threads.map(({ id, title, stand, time }) => ({
        id,
        title,
        stand,
        time,
        active: db.active === id,
        linked: db.projectChats.includes(id),
      })),
    exportSelected(ids) {
      const threads = db.threads.filter((t) => ids.has(t.id));
      return projectHistory({ version: 1, threads, active: ids.has(db.active) ? db.active : threads[0]?.id });
    },
    preferences: () => db.preferences || {},
    setPreferences(values) {
      db.preferences = { ...db.preferences, ...values };
      if (values.chat && current()) current().settings = values.chat;
      save();
    },
    reset() {
      db.active = null;
      save();
      show(false);
    },
    add(turn, settings) {
      const thread = current() || {
        id: uid(),
        title: (turn.prompt || "Lokaler Strukturcheck").replace(/\s+/g, " ").slice(0, 100),
        turns: [],
      };
      Object.assign(thread, { time: Date.now(), stand: turn.stand, settings });
      thread.turns.push(turn);
      db.active = thread.id;
      if (!db.projectChats.includes(thread.id)) db.projectChats.push(thread.id);
      db.threads = [thread, ...db.threads.filter((t) => t !== thread)];
      save();
    },
  };
}
