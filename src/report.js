import { marked } from "marked";
import { icon } from "./icons.js";
import { validSource } from "./model.js";

function element(tag, parent, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  parent.append(node);
  return node;
}

// Resolve API offsets before Markdown changes the length of the visible text.
function withCitations(text, citations) {
  let cursor = 0,
    result = "";
  for (const [i, c] of citations.entries()) {
    if (c.end < cursor || c.end > text.length) continue;
    const marker = text.slice(c.start, c.end);
    const replace = /^\s*(\[|\(|【|)/.test(marker);
    result +=
      text.slice(cursor, Math.max(cursor, replace ? c.start : c.end)) + " [Quelle](orgado:" + i + ") ";
    cursor = c.end;
  }
  return result + text.slice(cursor);
}
function paragraphs(parent, token) {
  // Keep long, unformatted responses readable without introducing claims or headings.
  if (token.tokens.length === 1 && token.tokens[0].type === "text" && token.text.length > 480) {
    const sentences = new Intl.Segmenter("de", { granularity: "sentence" }).segment(token.text);
    let part = "";
    for (const { segment } of sentences) {
      if (part && part.length + segment.length > 360) {
        element("p", parent, part.trim());
        part = "";
      }
      part += segment;
    }
    if (part) element("p", parent, part.trim());
    return null;
  }
  return element("p", parent);
}

// Use tokens only. Neither model HTML nor model-supplied images become active DOM.
function renderTokens(parent, tokens, citations) {
  for (const token of tokens) {
    let child;
    switch (token.type) {
      case "space":
        continue;
      case "paragraph":
        child = paragraphs(parent, token);
        break;
      case "heading":
        child = element(token.depth < 3 ? "h3" : "h4", parent);
        break;
      case "strong":
      case "em":
      case "del":
      case "blockquote":
        child = element(token.type, parent);
        break;
      case "br":
      case "hr":
        element(token.type, parent);
        continue;
      case "list": {
        const list = element(token.ordered ? "ol" : "ul", parent);
        if (token.ordered) list.start = token.start;
        for (const item of token.items) renderTokens(element("li", list), item.tokens, citations);
        continue;
      }
      case "table": {
        const frame = element("div", parent);
        frame.className = "report-table";
        const table = element("table", frame);
        table.style.minWidth = token.header.length * 96 + "px";
        const row = (section, cells, tag) => {
          const tr = element("tr", section);
          for (const cell of cells) renderTokens(element(tag, tr), cell.tokens, citations);
        };
        row(element("thead", table), token.header, "th");
        const tbody = element("tbody", table);
        for (const cells of token.rows) row(tbody, cells, "td");
        continue;
      }
      case "link": {
        const id = /^orgado:(\d+)$/.exec(token.href)?.[1];
        const source = citations[id] || citations.find((c) => c.url === token.href);
        if (!source || !/^https:\/\//i.test(source.url)) {
          child = parent;
          break;
        }
        const url = new URL(source.url);
        if (url.username || url.password) {
          child = parent;
          break;
        }
        const a = element("a", parent, "[" + url.hostname.replace(/^www\./, "") + "]");
        a.href = source.url;
        a.title = source.title;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        if (id === undefined) {
          a.textContent = "";
          child = a;
          break;
        }
        continue;
      }
      case "code":
        element("code", element("pre", parent), token.text);
        continue;
      case "codespan":
        element("code", parent, token.text);
        continue;
      case "image":
        parent.append(token.text);
        continue;
      case "text":
        if (token.tokens) child = parent;
        else parent.append(token.text);
        break;
      default:
        parent.append(token.text ?? token.raw);
        continue;
    }
    if (child) renderTokens(child, token.tokens || [], citations);
  }
}
export function renderBody(text, citations) {
  const body = document.createElement("div");
  body.className = "report";
  try {
    renderTokens(body, marked.lexer(withCitations(text, citations), { gfm: true, breaks: true }), citations);
  } catch {
    body.replaceChildren();
    element("p", body, text).style.whiteSpace = "pre-wrap";
  }
  return body;
}

const reader = document.getElementById("reader");
const page = document.getElementById("reader-body");
const copy = document.getElementById("reader-copy");
const save = document.getElementById("reader-save");
function openReader(body, text, citations, webSources) {
  page.replaceChildren(body.cloneNode(true));
  copy.textContent = "Kopieren";
  const urls = [...new Set(citations.map((c) => c.url))];
  let sources = urls.length ? "\n\n## Quellen\n\n" + urls.join("\n") : "";
  if (webSources.length) sources += "\n\n## In der Websuche aufgerufene Seiten\n\n" + webSources.join("\n");
  save.onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text + sources], { type: "text/markdown;charset=utf-8" }));
    a.download = "OrgadO - Analyse.md";
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  };
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(page.innerText + sources);
      copy.textContent = "Kopiert";
    } catch {
      const range = document.createRange(),
        selection = getSelection();
      range.selectNodeContents(page);
      selection.removeAllRanges();
      selection.addRange(range);
      copy.textContent = "Strg+C drücken";
    }
  };
  reader.showModal();
  page.scrollTop = 0;
}
reader.onclose = () => {
  page.replaceChildren();
  copy.onclick = save.onclick = null;
};
reader.onclick = (e) => {
  if (e.target === reader) reader.close();
};

export function renderReport(entry, { text, citations, researched, webSources = [] }, attachment) {
  const body = renderBody(text, citations);
  const links = webSources.filter(
    (url) => typeof url === "string" && url && validSource(url) && !citations.some((c) => c.url === url),
  );
  if (links.length) {
    const details = element("details", body);
    details.className = "search-links";
    element("summary", details, "Aufgerufene Webseiten (" + links.length + ")");
    element(
      "p",
      details,
      "Diese Seiten wurden bei der Suche berücksichtigt. Sie sind einzelnen Aussagen nicht direkt zugeordnet.",
    );
    const list = element("ul", details);
    for (const url of links) {
      const source = new URL(url);
      const a = element("a", element("li", list), source.hostname + source.pathname + source.search);
      a.href = source.href;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
    }
  } else if (researched && !citations.length) {
    const note = element(
      "p",
      body,
      attachment
        ? "Die zusätzliche Websuche lieferte keine verlinkbaren Quellen. Prüfe externe Angaben separat."
        : "Die Websuche lieferte keine verlinkbaren Quellen. Bitte prüfe externe Angaben vor der Übernahme.",
    );
    note.className = "search-note";
  }
  const head = document.createElement("header");
  head.append(entry.querySelector("strong"));
  const button = element("button", head);
  button.type = "button";
  button.innerHTML = icon("fit") + "Leseansicht";
  button.onclick = () => openReader(body, text, citations, links);
  entry.replaceChildren(head, body);
  return body;
}
