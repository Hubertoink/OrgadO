import { rootId, vkTotals } from "./model.js";
import { freeSlot, nodeSVG } from "./cards.js";
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
export const minimumZoom = (width) => (width < 540 ? 0.82 : width < 960 ? 0.54 : 0.64);
const measure = document.createElement("canvas").getContext("2d");
const font = 'Inter, "Segoe UI", Arial, sans-serif';
function wrap(text, width, size, weight) {
  measure.font = weight + " " + size + "px " + font;
  const fits = (s) => measure.measureText(s).width <= width;
  let words = text.trim().split(/\s+/),
    line = "",
    lines = [];
  for (let word of words) {
    if (line && fits(line + " " + word)) {
      line += " " + word;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    while (!fits(word)) {
      const splits = {
        "Neckarstadt-West": "Neckar",
        Medienpädagogik: "Medien",
        Fachberatung: "Fach",
        Querschnitt: "Quer",
        Abteilungsleitung: "Abteilungs",
        Jugendförderung: "Jugend",
        Jugendtreff: "Jugend",
        Jugendhaus: "Jugend",
      };
      let cut = splits[word]?.length || word.lastIndexOf("-") + 1;
      if (cut === word.length || cut < 1 || !fits(word.slice(0, cut) + "-")) {
        cut = 1;
        while (cut + 1 < word.length && fits(word.slice(0, cut + 1) + "-")) cut++;
      }
      const part = word.slice(0, cut);
      lines.push(part + (part.endsWith("-") ? "" : "-"));
      word = word.slice(cut);
    }
    line = word;
  }
  if (line) lines.push(line);
  return lines;
}

export function layoutChart({ units, width, height, fullRows, autoFit, zoom, showVK = true, locks }) {
  const staffing = showVK ? vkTotals(units) : new Map();
  const root = units.find((u) => u.id === rootId);
  const short = height < 490,
    gutter = width < 800 ? 12 : 30;
  const gap = width < 850 ? 10 : width < 1450 ? 15 : 19;
  const groups = new Map();
  const staff = [];
  for (const node of units) {
    if (node.parent === rootId && node.type === "Stabsstelle" && node.staffLayout !== "line") {
      staff.push(node);
      continue;
    }
    if (!groups.has(node.parent)) groups.set(node.parent, []);
    groups.get(node.parent).push(node);
  }
  const branches = (groups.get(rootId) || []).length;
  const card = clamp(
    Math.floor((width - 2 * gutter - (branches - 1) * gap) / Math.max(1, branches)),
    width < 800 ? 108 : 119,
    171,
  );
  const rowHeights = [],
    dense = width < 880 && branches >= 6;
  const unitPrefix = (u) =>
    ["Stabsstelle", "Referat"].includes(u.type) ? [u.type, u.code].filter(Boolean).join(" · ") : u.code;
  function personLines(u, w) {
    if (!u.people?.length) return [];
    const first = u.people.find((p) => /leitung$/i.test(p.role)) || u.people[0];
    const extra = u.people.length - 1;
    return [
      ...wrap(first.role, w - 14, 11, 500),
      ...wrap(first.name + (extra ? " +" + extra : ""), w - 14, 12, 600),
    ];
  }
  function linesFor(u, w, size, bold) {
    if (["Jugendhaus", "Jugendtreff"].includes(u.type) && u.name.startsWith(u.type + " ")) {
      return [...wrap(u.type, w, size, 530), ...wrap(u.name.slice(u.type.length + 1), w, size, 530)];
    }
    return wrap(u.name, w, size, bold ? 610 : 530);
  }
  function prepare(u, level = 0, side = false) {
    const first = u.id === rootId,
      sg = u.type === "Sachgebiet";
    const children = (groups.get(u.id) || []).map((child) => prepare(child, level + 1));
    const stack =
      !fullRows && level > 0 && children.length > 1 && children.every((c) => !c.children.length && !c.sg);
    const w = first ? Math.max(dense ? 292 : 245, card * 1.72) : side ? 194 : card;
    const size = first
      ? dense
        ? 22
        : 18
      : sg
        ? dense
          ? 16
          : card < 124
            ? 14
            : 15
        : dense
          ? 15
          : card < 124
            ? 12.5
            : 13.5;
    const leading = Math.ceil(size * 1.25);
    const lines = linesFor(u, w - (first ? 76 : sg ? 12 : 10), size, sg || first);
    const prefix = first ? u.code || "Abteilungsleitung" : sg ? u.code || "Sachgebiet" : unitPrefix(u);
    const pre = wrap(prefix, w - (first ? 76 : 16), dense ? 14 : first ? 11.5 : 11, 540);
    const persons = personLines(u, w);
    const baseHeight = first
      ? Math.max(70, lines.length * leading + pre.length * 15 + 27)
      : sg
        ? Math.max(short ? 65 : 74, lines.length * leading + pre.length * 14 + 20)
        : Math.max(short ? 69 : 78, lines.length * leading + pre.length * 14 + (short ? 35 : 41));
    const vk = staffing.get(u.id);
    const badgeHeight = vk?.total === undefined ? 0 : 24;
    const h = baseHeight + badgeHeight + (persons.length ? persons.length * 15 + 10 : 0);
    const tw = Math.max(
      w,
      stack ? w : children.reduce((sum, c) => sum + c.tw, 0) + gap * (children.length - 1),
    );
    rowHeights[level] = Math.max(h, rowHeights[level] || 0);
    return {
      u,
      vk,
      badgeHeight,
      first,
      sg,
      children,
      stack,
      w,
      h,
      tw,
      size,
      leading,
      lines,
      pre,
      level,
      dense,
      persons,
    };
  }
  const rendered = [],
    edges = [];
  let far = 0;
  const round = (n) => Math.round(n * 10) / 10;
  function place(n, x, y, staffBottom = 0) {
    Object.assign(n, { x, y });
    n.h = rowHeights[n.level];
    rendered.push(n);
    const start = y + n.h;
    far = Math.max(far, start);
    if (!n.children.length) return;
    const splitStart = Math.max(start, staffBottom);
    const cy = splitStart + (n.first && !staffBottom ? (short ? 66 : 92) : short ? 50 : 68);
    if (n.stack) {
      const spine = x - n.w / 2 + 1;
      let next = cy,
        lastFork = 0;
      for (const c of n.children) {
        c.w -= 12;
        c.size = dense ? 15 : Math.min(13, c.size);
        c.lines = linesFor(c.u, c.w - (dense ? 6 : 10), c.size, false);
        c.pre = wrap(unitPrefix(c.u), c.w - 10, 11, 540);
        c.persons = personLines(c.u, c.w);
        c.h = Math.max(
          rowHeights[c.level],
          c.lines.length * c.leading +
            c.pre.length * 14 +
            c.badgeHeight +
            (short ? 35 : 41) +
            (c.persons.length ? c.persons.length * 15 + 10 : 0),
        );
        const fork = next + c.h / 2;
        Object.assign(c, { x: x + 6, y: next });
        rendered.push(c);
        far = Math.max(far, next + c.h);
        if (c === n.children[0]) {
          const mid = start + (cy - start) * 0.55;
          edges.push("M" + x + " " + start + " V" + mid + " H" + spine + " V" + fork);
        } else edges.push("M" + spine + " " + lastFork + " V" + fork);
        edges.push("M" + spine + " " + fork + " h11");
        lastFork = fork;
        next += c.h + (short ? 12 : 17);
      }
    } else {
      const total = n.children.reduce((sum, c) => sum + c.tw, 0) + (n.children.length - 1) * gap;
      let left = x - total / 2;
      for (const c of n.children) {
        place(c, left + c.tw / 2, cy);
        left += c.tw + gap;
      }
      if (n.children.length === 1) {
        edges.push("M" + x + " " + start + " V" + cy);
        return;
      }
      const a = n.children[0].x,
        b = n.children.at(-1).x,
        mid = round(splitStart + (cy - splitStart) * 0.54);
      edges.push(
        "M" + x + " " + start + " V" + mid + " M" + a + " " + cy + " V" + mid + " H" + b + " V" + cy,
      );
      n.children.slice(1, -1).forEach((c) => edges.push("M" + c.x + " " + mid + " V" + cy));
    }
  }
  function branch(unit) {
    rowHeights.length = rendered.length = edges.length = 0;
    far = 0;
    const tree = prepare(unit);
    let staffBottom = 0;
    if (unit === root && staff.length) {
      // Size each staff branch independently so its descendants never stretch the SG row.
      const mainRows = rowHeights.slice();
      far = tree.h;
      for (const u of staff) {
        rowHeights.length = 0;
        const side = prepare(u, 1, true);
        place(side, -side.tw / 2 - 36, far + (short ? 20 : 30));
        const fork = side.y + side.h / 2;
        edges.push(`M0 ${fork} H${side.x + side.w / 2}`);
        if (!tree.children.length && u === staff.at(-1)) edges.push(`M0 ${tree.h} V${fork}`);
        tree.tw = Math.max(tree.tw, 2 * (side.tw + 36));
      }
      staffBottom = far;
      rowHeights.splice(0, rowHeights.length, ...mainRows);
    }
    place(tree, 0, 0, staffBottom);
    const links =
      '<g class="links" fill="none" stroke="#a9b0bd" stroke-width="1.25"><path d="' +
      edges.join(" ") +
      '"/></g>';
    return { w: tree.tw, h: far, html: links + rendered.map((n) => nodeSVG(n, short, locks)).join("") };
  }
  const pad = width < 900 ? 12 : 24,
    main = branch(root);
  const mainBounds = {
    x: -main.w / 2 - pad,
    y: short ? -14 : -26,
    w: main.w + 2 * pad,
    h: main.h + (short ? 44 : 68),
  };
  const maxFit = Math.min((width - 1) / mainBounds.w, (height - 1) / mainBounds.h);
  const minimum = minimumZoom(width);
  if (autoFit) zoom = Math.min(1.12, Math.max(maxFit, minimum));
  let left = mainBounds.x,
    top = mainBounds.y,
    right = left + mainBounds.w,
    bottom = top + mainBounds.h;
  const occupied = rendered.map((n) => ({
    left: n.x - n.w / 2 - 6,
    right: n.x + n.w / 2 + 6,
    top: n.y - 9,
    bottom: n.y + n.h + 28,
  }));
  const free = (groups.get(null) || []).filter((u) => u !== root);
  const parts = [main.html];
  // The origin stays at the department, independent of pan, zoom and free branches.
  const viewW = Math.max(mainBounds.w, (width - 1) / zoom),
    viewH = Math.max(mainBounds.h, (height - 1) / zoom);
  const viewTop = top - (viewH - mainBounds.h) / 2;
  const cols = Math.max(1, Math.floor((viewW - 32) / (card + 32)));
  let auto = 0;
  for (const u of free.sort((a, b) => Number(!!b.position) - Number(!!a.position))) {
    const tree = branch(u);
    const preferred = u.position || { x: ((auto % cols) - (cols - 1) / 2) * (card + 32), y: viewTop + 42 };
    if (!u.position) auto++;
    const r = freeSlot(preferred, tree.w, tree.h, occupied);
    occupied.push(r);
    left = Math.min(left, r.left - 12);
    right = Math.max(right, r.right + 12);
    top = Math.min(top, r.top - 12);
    bottom = Math.max(bottom, r.bottom + 60);
    parts.push(
      '<g class="free" transform="translate(' +
        r.x +
        " " +
        r.y +
        ')">' +
        '<rect class="free-frame" x="' +
        (-tree.w / 2 - 6) +
        '" y="-6" width="' +
        (tree.w + 12) +
        '" height="' +
        (tree.h + 12) +
        '"/>' +
        '<text x="' +
        (-tree.w / 2 - 6) +
        '" y="-12" font-size="12" font-weight="600" fill="#875819">Ohne Zuordnung</text>' +
        tree.html +
        "</g>",
    );
  }
  if (free.length) {
    if (autoFit)
      zoom = Math.min(
        zoom,
        Math.max(minimum, Math.min((width - 1) / (right - left), (height - 1) / (bottom - top))),
      );
    left = Math.min(left, -viewW / 2);
    right = Math.max(right, viewW / 2);
    top = Math.min(top, viewTop);
    bottom = Math.max(bottom, viewTop + viewH);
  }
  return { mainBounds, zoom, left, top, right, bottom, viewTop, html: parts.join("") };
}
