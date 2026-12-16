import { formatVK, types, unitColors, peopleText } from "./model.js";
import { paths } from "./icons.js";
const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const label = (u) =>
  u ? (u.code && u.type === "Sachgebiet" ? u.code + " · " : "") + u.name : "Ohne Zuordnung";
function freeSlot(preferred, w, h, occupied) {
  const box = (x, y) => ({
    left: x - w / 2 - 9,
    right: x + w / 2 + 9,
    top: y - 27,
    bottom: y + h + 28,
    x,
    y,
  });
  const initial = box(preferred.x, preferred.y);
  const overlaps = (r) => initial.left < r.right && initial.right > r.left;
  const blockers = occupied.filter(overlaps).sort((a, b) => a.top - b.top);
  let below = initial,
    above = initial;
  for (const r of blockers) {
    if (below.top < r.bottom && below.bottom > r.top) below = box(initial.x, r.bottom + 27);
  }
  if (below === initial) return initial;
  for (let i = blockers.length - 1; i >= 0; i--) {
    const r = blockers[i];
    if (above.top < r.bottom && above.bottom > r.top) above = box(initial.x, r.top - h - 28);
  }
  return initial.y - above.y < below.y - initial.y ? above : below;
}
function nodeSVG(n, short, locks) {
  const { x, y, w, first, sg, lines, leading, size, pre, u, dense, persons } = n;
  const owner = locks?.owners.get(u.id);
  const fixed = locks?.fixed.has(u.id);
  const inherited = owner && owner !== u;
  const lockTitle = inherited
    ? "Gesperrt durch „" + label(owner) + "“"
    : (owner ? "Zweig entsperren" : "Zweig sperren") + " · " + label(u);
  const h = n.h - n.badgeHeight - (persons.length ? persons.length * 15 + 10 : 0);
  const { fill, ink, detail, symbol } = unitColors(u);
  const staffing = n.badgeHeight
    ? " · Erfasst insgesamt " +
      formatVK(n.vk.total) +
      " · Eigen " +
      formatVK(u.vk) +
      " · Untereinheiten " +
      formatVK(n.vk.subtotal)
    : "";
  const title =
    label(u) +
    " · " +
    u.type +
    (sg ? " · " + u.scope : "") +
    (u.people?.length ? " — " + peopleText(u) : "") +
    staffing +
    (u.tasks ? " — " + u.tasks.slice(0, 210) : "");
  const txt = (content, tx, ty, sz, weight, fill, anchor = "middle") =>
    '<text x="' +
    tx +
    '" y="' +
    ty +
    '" fill="' +
    fill +
    '" font-weight="' +
    weight +
    '" font-size="' +
    sz +
    '" text-anchor="' +
    anchor +
    '" dominant-baseline="central">' +
    esc(content) +
    "</text>";
  const glyph = (key, left, top, sz, stroke) =>
    '<g transform="translate(' +
    left +
    " " +
    top +
    ") scale(" +
    sz / 24 +
    ')" stroke="' +
    stroke +
    '" fill="none" stroke-width="1.7" stroke-linecap="butt" stroke-linejoin="miter"><path d="' +
    paths[key] +
    '"/></g>';
  let text = "";
  if (first) {
    const off = -w / 2 + 63,
      lineTop = h / 2 - (lines.length * leading + pre.length * 15 + 3) / 2;
    text +=
      '<rect x="' +
      (-w / 2 + 15) +
      '" y="' +
      (h / 2 - 18) +
      '" width="36" height="36" fill="' +
      ink +
      '" opacity=".1"/>';
    text += glyph("building", -w / 2 + 22, h / 2 - 11, 22, symbol);
    pre.forEach(
      (s, i) => (text += txt(s, off, lineTop + 7 + i * 15, dense ? 14 : 11.5, 480, detail, "start")),
    );
    lines.forEach(
      (s, i) =>
        (text += txt(s, off, lineTop + pre.length * 15 + 3 + leading * (i + 0.5), size, 610, ink, "start")),
    );
  } else if (sg) {
    const lineTop = h / 2 - (lines.length * leading + pre.length * 14 + 5) / 2;
    pre.forEach((s, i) => (text += txt(s, 0, lineTop + 7 + 14 * i, dense ? 13 : 11, 550, detail)));
    lines.forEach(
      (s, i) => (text += txt(s, 0, lineTop + pre.length * 14 + 5 + leading * (i + 0.5), size, 610, ink)),
    );
  } else {
    const ic = short ? 17 : 19,
      top = h / 2 - (ic + 5 + pre.length * 14 + lines.length * leading) / 2;
    text += glyph(types[u.type], -ic / 2, top, ic, symbol);
    pre.forEach((s, i) => (text += txt(s, 0, top + ic + 5 + (i + 0.5) * 14, 11, 500, detail)));
    lines.forEach(
      (s, i) => (text += txt(s, 0, top + ic + 5 + pre.length * 14 + leading * (i + 0.5), size, 530, ink)),
    );
  }
  if (persons.length) {
    text +=
      '<path stroke="' + ink + '" opacity=".22" d="M' + (-w / 2 + 10) + " " + h + "h" + (w - 20) + '"/>';
    persons.forEach(
      (s, i) => (text += txt(s, 0, h + 11 + 15 * i, i ? 12 : 11, i ? 600 : 500, i ? ink : detail)),
    );
  }
  if (n.badgeHeight) {
    const value = (n.vk.subtotal === undefined ? "" : "Σ ") + formatVK(n.vk.total);
    const width = Math.min(w - (owner && !inherited ? 33 : 8), Math.ceil(value.length * 8 + 14));
    const size = Math.min(13, (width - 8) / (value.length * 0.59));
    const badgeFill = ink === "#ffffff" ? "#ffffff" : "#263859";
    const badgeInk = ink === "#ffffff" ? "#263859" : "#ffffff";
    text =
      '<g transform="translate(0 ' +
      n.badgeHeight +
      ')">' +
      text +
      "</g>" +
      '<g class="vk-badge" transform="translate(4 4)" pointer-events="none"><rect x="' +
      -w / 2 +
      '" width="' +
      width +
      '" height="20" fill="' +
      badgeFill +
      '" opacity=".94"/>' +
      txt(value, (width - w) / 2, 10.5, size, 650, badgeInk) +
      "</g>";
  }
  const lock = !locks
    ? ""
    : '<g class="branch-lock' +
      (inherited ? " inherited" : owner ? " locked" : "") +
      '" transform="translate(' +
      (w / 2 - 9) +
      ' 4)" ' +
      (inherited
        ? 'aria-hidden="true"'
        : 'role="button" tabindex="0" data-lock="' + u.id + '" aria-label="' + esc(lockTitle) + '"') +
      "><title>" +
      esc(lockTitle) +
      '</title><g class="corner-face"><rect x="-13" y="-13" width="26" height="26"/>' +
      glyph(owner ? "lock" : "unlock", -9, -9, 18, "currentColor") +
      "</g></g>";
  const taskTitle = "Aufgaben · " + label(u);
  const tasks = !locks
    ? ""
    : '<g class="task-toggle" role="button" tabindex="0" aria-expanded="false" ' +
      'data-tasks="' +
      u.id +
      '" aria-label="' +
      esc(taskTitle) +
      '" transform="translate(' +
      (-w / 2 + 9) +
      " " +
      (n.h - 4) +
      ')">' +
      "<title>" +
      esc(taskTitle) +
      '</title><g class="corner-face"><rect x="-13" y="-13" width="26" height="26"/>' +
      glyph("document", -9, -9, 18, "currentColor") +
      "</g></g>";
  const port = dense ? 12 : first ? 10 : 9;
  const offset = first ? 14 : sg || n.children.length ? (dense ? 13 : 10) : 4;
  const always = first || sg || n.children.length > 0;
  return (
    '<g class="item" transform="translate(' +
    x +
    " " +
    y +
    ')"><g>' +
    '<g role="button" class="node' +
    (fixed ? " fixed" : "") +
    '" tabindex="0" data-node="' +
    u.id +
    '" aria-label="' +
    esc(
      label(u) +
        (owner ? " gesperrt, " : " bearbeiten, ") +
        u.type +
        (sg ? ", " + u.scope : "") +
        staffing +
        (u.people?.length ? ", " + peopleText(u) : ""),
    ) +
    '"><title>' +
    esc(title) +
    "</title>" +
    '<rect class="outline" x="' +
    (-w / 2 - 3) +
    '" y="-3" width="' +
    (w + 6) +
    '" height="' +
    (n.h + 6) +
    '"/>' +
    '<rect class="card" x="' +
    -w / 2 +
    '" y="0" width="' +
    w +
    '" height="' +
    n.h +
    '" fill="' +
    fill +
    '"/>' +
    text +
    "</g>" +
    lock +
    tasks +
    (owner
      ? ""
      : '<g transform="translate(0 ' +
        (n.h + offset) +
        ')" role="button" class="adder' +
        (always ? "" : " on-demand") +
        '" data-add="' +
        u.id +
        '" tabindex="0" aria-label="Einheit unter ' +
        esc(label(u)) +
        ' hinzufügen"><title>Einheit unter ' +
        esc(label(u)) +
        " hinzufügen</title>" +
        '<rect x="-16" y="-15" width="32" height="30" fill="transparent"/><rect class="port" x="' +
        -port +
        '" y="' +
        -port +
        '" width="' +
        port * 2 +
        '" height="' +
        port * 2 +
        '"/><path class="plus" d="M-3.5 0h7M0 -3.5v7"/></g>') +
    "</g></g>"
  );
}
export { esc, label, freeSlot, nodeSVG };
