import { icon } from "./icons.js";

const $ = (id) => document.getElementById(id);
const endsInQuestion = /\?(?:\s*\[[^\]]+\])*$/u;

// Older answers sometimes separate questions with line breaks instead of bullets.
function splitQuestions(block) {
  const lines = [document.createElement("p")];
  for (const node of block.childNodes) {
    if (node.nodeName === "BR") lines.push(document.createElement("p"));
    else lines.at(-1).append(node.cloneNode(true));
  }
  if (!lines.every((line) => endsInQuestion.test(line.textContent.trim()))) return [block];
  block.replaceWith(...lines);
  return lines;
}

// Work on the finished, safe Markdown DOM. Source links remain independently clickable.
function questions(body) {
  const rows = [];
  let section = false;
  for (const block of [...body.children]) {
    const heading =
      block.matches("h3, h4") ||
      (block.matches("p") &&
        block.firstElementChild?.matches("strong") &&
        block.firstElementChild.textContent === block.textContent);
    if (heading && !block.textContent.trim().endsWith("?")) {
      section =
        /^(?:\d+[.)]?\s*)?(?:offene fragen|rückfragen|klärungsfragen|entscheidungsfragen|fragen an (?:dich|sie))\b/i.test(
          block.textContent.trim(),
        );
      continue;
    }
    let items;
    if (block.matches("ul, ol")) items = block.children;
    else if (block.matches("p"))
      items = section && block.querySelector("br") ? splitQuestions(block) : [block];
    else continue;
    for (const item of items) {
      if (item.querySelector("ul, ol, table, pre")) continue;
      const label = item.textContent.trim();
      if (label && ((section && item.matches("li")) || endsInQuestion.test(label))) rows.push(item);
    }
  }
  return rows;
}

export function questionReplies(update) {
  // Key drafts by the original turn. Switching chats restores them without writing unsent text to disk.
  const drafts = new WeakMap();
  const summary = $("reply-summary");
  const reader = $("reader");
  let items = [];

  function display(row, value) {
    const filled = !!value.trim();
    const button = row.querySelector(".reply-toggle");
    const field = row.querySelector("textarea");
    if (field.value !== value) field.value = value;
    if (filled !== row.classList.contains("answered")) {
      row.classList.toggle("answered", filled);
      button.innerHTML = icon(filled ? "check" : "edit");
      button.title = filled ? "Antwort bearbeiten" : "Frage beantworten";
    }
  }

  function bind(body, turn) {
    const values = drafts.get(turn) || [];
    drafts.set(turn, values);
    questions(body).forEach((row, index) => {
      const label = row.textContent.trim().replace(/\s+/g, " ");
      const line = document.createElement("span");
      line.className = "reply-line";
      const text = document.createElement("span");
      text.append(...row.childNodes);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "reply-toggle";
      button.title = "Frage beantworten";
      button.setAttribute("aria-label", "Antwort zu „" + label + "“");
      button.setAttribute("aria-expanded", "false");
      button.innerHTML = icon("edit");
      line.append(text, button);
      const field = document.createElement("textarea");
      field.hidden = true;
      field.rows = 2;
      field.maxLength = 6000;
      field.placeholder = "Deine Antwort …";
      field.setAttribute("aria-label", "Antwort auf „" + label + "“");
      row.dataset.question = items.length;
      row.append(line, field);
      items.push({ row, label, values, index, stand: turn.stand });
      display(row, values[index] || "");
    });
  }

  function toggle(row) {
    const field = row.querySelector("textarea");
    const button = row.querySelector(".reply-toggle");
    field.hidden = !field.hidden;
    button.setAttribute("aria-expanded", !field.hidden);
    if (field.hidden) button.focus({ preventScroll: true });
    else {
      field.focus({ preventScroll: true });
      field.scrollIntoView({ block: "nearest" });
    }
  }

  // The reader contains a clone of the report. Both views edit the same draft.
  for (const root of [$("agent-log"), $("reader-body")]) {
    root.addEventListener("click", (event) => {
      const line = event.target.closest(".reply-line");
      if (
        !line ||
        event.target.closest("a") ||
        (!event.target.closest("button") && !getSelection().isCollapsed)
      )
        return;
      toggle(line.parentElement);
    });
    root.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !event.target.matches("[data-question] textarea")) return;
      event.preventDefault();
      event.stopPropagation();
      toggle(event.target.parentElement);
    });
    root.addEventListener("input", (event) => {
      if (!event.target.matches("[data-question] textarea")) return;
      const row = event.target.parentElement;
      const item = items[row.dataset.question];
      const first = summary.hidden;
      item.values[item.index] = event.target.value;
      display(row, event.target.value);
      if (row !== item.row) display(item.row, event.target.value);
      update();
      if (first && !summary.hidden) event.target.scrollIntoView({ block: "nearest" });
    });
  }
  $("reader-replies").onclick = () => {
    reader.close();
    summary.open = true;
    summary.querySelector("summary").focus();
  };
  let message = "";
  function refresh(busy, connected) {
    const selected = items.filter(({ values, index }) => values[index]?.trim());
    const count = selected.length;
    const answers = selected.map(
      ({ label, values, index, stand }, i) =>
        i + 1 + ". " + label + " (" + stand + ")\n" + values[index].trim(),
    );
    message = count ? "Meine Antworten auf die offenen Fragen\n\n" + answers.join("\n\n") : "";
    summary.hidden = !count || busy;
    if (!count) summary.open = false;
    summary.querySelector("summary").textContent =
      count === 1 ? "1 Antwort · Vorschau" : count + " Antworten · Vorschau";
    $("reply-preview").textContent = message;
    $("reader-replies").hidden = !connected || !count || busy;
    $("reader-replies").textContent = count === 1 ? "1 Antwort prüfen" : count + " Antworten prüfen";
    for (const field of document.querySelectorAll("[data-question] textarea")) field.disabled = busy;
    return count;
  }
  function sent() {
    for (const { row, values, index } of items) {
      values[index] = "";
      display(row, "");
      row.querySelector("textarea").hidden = true;
      row.querySelector("button").setAttribute("aria-expanded", "false");
    }
  }
  return {
    bind,
    refresh,
    message: () => message,
    sent,
    reset() {
      items = [];
      summary.open = false;
    },
  };
}
