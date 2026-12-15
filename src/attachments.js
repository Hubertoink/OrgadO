import { unzipSync } from "fflate";
import { icon } from "./icons.js";
import { maxBytes, maxParts, mimes, detect } from "./media.js";
const $ = (id) => document.getElementById(id);
const limit =
  "Maximal vier Dateien und 12 MB einschließlich eingebetteter Bilder. Bitte die Vorlage verkleinern oder einen Bildausschnitt verwenden.";
function encode(bytes) {
  let raw = "";
  for (let i = 0; i < bytes.length; i += 32768) raw += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(raw);
}
function xml(bytes) {
  const text = new TextDecoder().decode(bytes);
  if (/<!DOCTYPE/i.test(text)) throw Error();
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.querySelector("parsererror")) throw Error();
  return doc;
}
// Only extract raster images referenced by the main document. Never follow external links.
function wordImages(bytes, remaining) {
  let count = 0,
    budget = 6 * 1024 * 1024;
  const docs = unzipSync(bytes, {
    filter: (entry) => {
      if (++count > 3000) throw Error();
      if (!["word/document.xml", "word/_rels/document.xml.rels"].includes(entry.name)) return false;
      if ((budget -= entry.originalSize) < 0) throw Error(limit);
      return true;
    },
  });
  const body = xml(docs["word/document.xml"]);
  const rels = docs["word/_rels/document.xml.rels"];
  const used = new Set();
  for (const node of body.querySelectorAll("blip, imagedata")) {
    for (const a of node.attributes) if (["embed", "id"].includes(a.localName)) used.add(a.value);
  }
  const names = new Set();
  let warning = !!body.querySelector("wsp, txbxContent, relIds, shape, chart");
  if (rels)
    for (const rel of xml(rels).getElementsByTagNameNS("*", "Relationship")) {
      if (!used.has(rel.getAttribute("Id")) || rel.getAttribute("TargetMode") === "External") continue;
      const target = rel.getAttribute("Target") || "";
      if (/^(?:\/word\/)?media\/[^/\\]+$/i.test(target))
        names.add(target.startsWith("/") ? target.slice(1) : "word/" + target);
    }
  if (names.size >= maxParts) throw Error(limit);
  const pictures = unzipSync(bytes, {
    filter: (entry) => {
      if (!names.has(entry.name)) return false;
      if ((remaining -= entry.originalSize) < 0) throw Error(limit);
      return true;
    },
  });
  const images = [];
  for (const name of names) {
    const pic = pictures[name],
      kind = pic && detect(pic);
    if (!mimes[kind]?.startsWith("image/")) warning = true;
    else images.push({ kind, name: name.split("/").pop(), bytes: pic });
  }
  return { images, warning: warning || used.size > images.length };
}
export function attachFiles(update, canEdit) {
  const picker = $("agent-files"),
    list = $("agent-attachments"),
    error = $("agent-file-error"),
    pane = $("agent");
  let files = [],
    busy = false,
    version = 0;
  function render() {
    list.replaceChildren();
    for (const file of files) {
      const row = document.createElement("div"),
        name = document.createElement("span"),
        remove = document.createElement("button");
      const image = file.parts.find((p) => mimes[p.kind].startsWith("image/"));
      if (image) {
        const thumb = document.createElement("img");
        thumb.alt = "";
        thumb.src = "data:" + mimes[image.kind] + ";base64," + image.data;
        row.append(thumb);
      }
      name.textContent =
        file.name +
        (file.parts.length > 1
          ? " · " +
            (file.parts.length - 1) +
            (file.parts.length === 2 ? " eingebettetes Bild" : " eingebettete Bilder")
          : "");
      if (file.warning)
        name.append(
          document.createElement("br"),
          "Word-Formen oder Grafiken können fehlen. Für die Anordnung bitte PDF oder Screenshot ergänzen.",
        );
      remove.type = "button";
      remove.className = "square";
      remove.setAttribute("aria-label", file.name + " entfernen");
      remove.innerHTML = icon("close");
      remove.onclick = () => {
        files = files.filter((f) => f !== file);
        error.textContent = "";
        render();
      };
      row.append(name, remove);
      list.append(row);
    }
    $("agent-file-hint").hidden = !files.length;
    update();
  }
  async function add(incoming) {
    if (!canEdit() || busy || !incoming.length) return;
    const token = ++version;
    busy = true;
    update();
    error.textContent = "Anhang wird gelesen …";
    try {
      const next = [...files];
      let total = next.reduce((sum, f) => sum + f.size, 0);
      if (next.length + incoming.length > 4) throw Error(limit);
      for (const file of incoming) {
        if ((total += file.size) > maxBytes) throw Error(limit);
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (token !== version) return;
        const kind = detect(bytes);
        if (!kind || ((kind === "docx" || kind === "doc") && !file.name.toLowerCase().endsWith("." + kind)))
          throw Error("Bitte PNG, JPG, WebP, Word (.docx oder .doc) oder PDF anhängen.");
        const { images, warning } =
          kind === "docx" ? wordImages(bytes, maxBytes - total) : { images: [], warning: kind === "doc" };
        const size = images.reduce((sum, p) => sum + p.bytes.length, 0);
        total += size;
        if (total > maxBytes) throw Error(limit);
        const parts = [{ name: file.name, kind, bytes }, ...images].map((p) => ({
          name: p.name,
          kind: p.kind,
          data: encode(p.bytes),
        }));
        next.push({ name: file.name, parts, warning, size: size + file.size });
      }
      if (next.flatMap((f) => f.parts).length > maxParts) throw Error(limit);
      files = next;
      error.textContent = "";
    } catch (e) {
      if (token === version)
        error.textContent =
          e.message === limit || e.message.startsWith("Bitte ")
            ? e.message
            : "Datei nicht lesbar. Bitte als PDF oder Bild versuchen.";
    } finally {
      if (token === version) {
        busy = false;
        render();
        $("agent-input").focus();
      }
    }
  }
  $("agent-attach").onclick = () => picker.click();
  picker.onchange = () => {
    add([...picker.files]);
    picker.value = "";
  };
  pane.addEventListener("paste", (e) => {
    if (!canEdit() || !e.clipboardData.files.length) return;
    e.preventDefault();
    add([...e.clipboardData.files]);
  });
  pane.ondragover = (e) => {
    if (e.dataTransfer.types.includes("Files")) {
      e.preventDefault();
      e.dataTransfer.dropEffect = canEdit() ? "copy" : "none";
    }
  };
  pane.ondrop = (e) => {
    e.preventDefault();
    add([...e.dataTransfer.files]);
  };
  return {
    parts: () => files.flatMap((f) => f.parts),
    names: () => files.map((f) => f.name),
    get busy() {
      return busy;
    },
    disable(value) {
      $("agent-attach").disabled = value || busy;
      list.querySelectorAll("button").forEach((b) => (b.disabled = value || busy));
    },
    clear() {
      version++;
      busy = false;
      files = [];
      error.textContent = "";
      render();
    },
  };
}
