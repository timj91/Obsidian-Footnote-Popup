"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  default: () => FootnotePopupPlugin
});
module.exports = __toCommonJS(main_exports);
var import_view3 = require("@codemirror/view");
var import_obsidian4 = require("obsidian");

// src/footnotes.ts
var LABEL = /^( {0,3})\[\^([^\]\s]+)\]:/;
var QUOTE = /^ {0,3}> ?/;
var FENCE = /^ {0,3}(`{3,}(?!.*`)|~{3,})/;
var HEADING = /^ {0,3}#{1,6}([ \t]|$)/;
var RULE = /^ {0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/;
var BULLET = /^ {0,3}[-*+]([ \t]|$)/;
var NUMBERED = /^ {0,3}\d{1,9}[.)]([ \t]|$)/;
var NUMBERED_ONE = /^ {0,3}1[.)]([ \t]|$)/;
var HTML = /^ {0,3}<(?:!--|\/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|meta|nav|noframes|ol|optgroup|option|p|param|pre|script|section|source|style|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)\b|\?|![A-Z])/i;
var LINK_DEFINITION = /^ {0,3}\[(?!\^)[^\]]+\]:[ \t]*\S/;
var TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-*:?\s*)*$/;
var INDENTED = /^(?: {4}| {0,3}\t)/;
var CALLOUT = /^\[![^\]]+\][+-]?([ \t]|$)/;
var blank = (s) => s.trim() === "";
var sameLabel = (a, b) => a.toLowerCase() === b.toLowerCase();
var bare = (s) => s.endsWith("\r") ? s.slice(0, -1) : s;
function startsBlock(lines, i) {
  const s = lines[i].s;
  if (HEADING.test(s) || RULE.test(s) || FENCE.test(s) || HTML.test(s)) return true;
  if (BULLET.test(s) || NUMBERED_ONE.test(s) || QUOTE.test(s) || LABEL.test(s)) return true;
  if (opensMath(s) || LINK_DEFINITION.test(s)) return true;
  return tableAt(lines, i);
}
var opensMath = (s) => /^ {0,3}\$\$/.test(s) && !/^ {0,3}\$\$.*\S.*\$\$/.test(s);
function tableAt(lines, i) {
  const head = lines[i].s;
  const rule = lines[i + 1]?.s;
  return rule !== void 0 && head.includes("|") && rule.includes("-") && rule.includes("|") && TABLE_RULE.test(rule) && head.startsWith("|") === rule.startsWith("|");
}
function closing(lines, i, closes) {
  for (let j = i + 1; j < lines.length; j++) if (closes(lines[j].s)) return j;
  return lines.length - 1;
}
function fenceEnd(lines, i) {
  const mark = FENCE.exec(lines[i].s)[1];
  const close = new RegExp(`^ {0,3}${mark[0] === "`" ? "`" : "~"}{${mark.length},}[ \\t]*$`);
  return closing(lines, i, (s) => close.test(s));
}
function definitionEnd(lines, i, afterLabel) {
  let end = i;
  let open = afterLabel !== "";
  for (let j = i + 1; j < lines.length; j++) {
    const s = lines[j].s;
    if (blank(s)) {
      open = false;
      continue;
    }
    if (INDENTED.test(s)) {
      end = j;
      open = true;
      continue;
    }
    if (!open || startsBlock(lines, j)) break;
    if (/^(-+|=+)$/.test(lines[j + 1]?.s ?? "")) break;
    end = j;
  }
  return end;
}
function scan(lines, out, paragraph = false) {
  let i = 0;
  while (i < lines.length) {
    const s = lines[i].s;
    if (blank(s)) {
      paragraph = false;
      i++;
      continue;
    }
    if (FENCE.test(s)) {
      i = fenceEnd(lines, i) + 1;
      paragraph = false;
      continue;
    }
    if (opensMath(s)) {
      i = closing(lines, i, (t) => /\$\$\s*$/.test(t)) + 1;
      paragraph = false;
      continue;
    }
    if (/^\s*%%[^%]*$/.test(s)) {
      const close = closing(lines, i, (t2) => t2.includes("%%"));
      const t = lines[close].s;
      paragraph = close > i && !blank(t.slice(t.indexOf("%%") + 2));
      i = close + 1;
      continue;
    }
    if (/^ {0,3}<!--/.test(s)) {
      i = s.includes("-->") ? i + 1 : closing(lines, i, (t) => t.includes("-->")) + 1;
      paragraph = false;
      continue;
    }
    if (!paragraph && HTML.test(s)) {
      const tag = /^ {0,3}<(script|pre|style)\b/i.exec(s)?.[1];
      if (tag) i = s.includes("</") ? i : closing(lines, i, (t) => t.toLowerCase().includes(`</${tag.toLowerCase()}`));
      while (i < lines.length && !blank(lines[i].s)) i++;
      continue;
    }
    if (HEADING.test(s) || !paragraph && RULE.test(s)) {
      paragraph = false;
      i++;
      continue;
    }
    if (paragraph && (/^(-+|=+)$/.test(s) || RULE.test(s))) {
      paragraph = false;
      i++;
      continue;
    }
    if (QUOTE.test(s)) {
      const inner = [];
      let text = false;
      while (i < lines.length) {
        const t = lines[i].s;
        const m = QUOTE.exec(t);
        if (m) {
          const rest = t.slice(m[0].length);
          inner.push({ n: lines[i].n, quote: lines[i].quote + m[0], s: rest });
          text = !blank(rest);
        } else if (text && !blank(t) && !startsBlockInQuote(lines, i)) {
          inner.push({ n: lines[i].n, quote: lines[i].quote, s: t });
        } else break;
        i++;
      }
      scanQuote(inner, out);
      paragraph = false;
      continue;
    }
    if (BULLET.test(s) || (paragraph ? NUMBERED_ONE : NUMBERED).test(s)) {
      i = listEnd(lines, i);
      paragraph = false;
      continue;
    }
    if (!paragraph && INDENTED.test(s)) {
      i++;
      continue;
    }
    const label = LABEL.exec(s);
    if (!paragraph && tableAt(lines, i) && !(label && INDENTED.test(lines[i + 1].s))) {
      const piped = s.startsWith("|");
      i += 2;
      while (i < lines.length) {
        const row = lines[i].s;
        if (blank(row) || !row.includes("|") || row.startsWith("|") !== piped) break;
        i++;
      }
      continue;
    }
    if (label && !paragraph) {
      const after = s.slice(label[0].length);
      const next = lines[i + 1]?.s;
      if (next !== void 0 && /^(-+|=+)$/.test(next)) {
        i += 2;
        continue;
      }
      const end = definitionEnd(lines, i, after);
      out.push(read(lines, i, end, label));
      i = end + 1;
      continue;
    }
    paragraph = true;
    i++;
  }
}
function startsBlockInQuote(lines, i) {
  const s = lines[i].s;
  return HEADING.test(s) || RULE.test(s) || FENCE.test(s) || HTML.test(s) || BULLET.test(s) || NUMBERED_ONE.test(s) || /^\s*%%[^%]*$/.test(s) || opensMath(s) || INDENTED.test(s);
}
function scanQuote(lines, out) {
  if (lines.length > 0 && CALLOUT.test(lines[0].s)) lines = lines.slice(1);
  scan(lines, out);
}
function listEnd(lines, i) {
  let gap = false;
  let j = i + 1;
  for (; j < lines.length; j++) {
    const s = lines[j].s;
    if (blank(s)) {
      gap = true;
      continue;
    }
    if (BULLET.test(s) || NUMBERED.test(s)) {
      if (RULE.test(s)) break;
      gap = false;
      continue;
    }
    if (/^\s/.test(s)) {
      gap = false;
      continue;
    }
    if (gap || HEADING.test(s) || RULE.test(s) || FENCE.test(s) || QUOTE.test(s) || HTML.test(s)) break;
  }
  return j;
}
function read(lines, start, end, label) {
  const first = lines[start];
  const after = first.s.slice(label[0].length);
  const space = /^[ \t]*/.exec(after)[0];
  const text = [after.slice(space.length)];
  for (let i = start + 1; i <= end; i++) text.push(outdent(lines[i].s));
  return {
    label: label[2],
    start: first.n,
    end: lines[end].n,
    head: first.quote + label[0] + space,
    quote: first.quote,
    text: text.join("\n")
  };
}
function outdent(s) {
  if (blank(s)) return "";
  return s.replace(/^(?: {0,3}\t| {1,4})/, "");
}
function findDefinitions(note) {
  const lines = note.split("\n").map((s, n) => ({ n, quote: "", s: bare(s) }));
  const close = lines[0].s === "---" ? lines.findIndex((l, i) => i > 0 && l.s.startsWith("---")) : -1;
  const out = [];
  scan(lines.slice(close + 1), out, close > 0 && !blank(lines[close].s.slice(3)));
  return out;
}
function lookUp(note, label) {
  const all = findDefinitions(note).filter((d) => sameLabel(d.label, label));
  if (all.length > 0) return { kind: "found", definition: all[all.length - 1] };
  const before = note.toLowerCase().split(`[^${label.toLowerCase()}]:`).slice(0, -1);
  const looksLikeOne = before.some((s) => s === "" || /[\s>\]:]$/.test(s));
  return { kind: looksLikeOne ? "unreadable" : "missing" };
}
function referencesOnLine(line) {
  const out = [];
  const re = /\[\^([^\]\s]+)\]/g;
  for (let m = re.exec(line); m; m = re.exec(line)) {
    const to = m.index + m[0].length;
    if (line[to] === ":" && /^[\s>]*$/.test(line.slice(0, m.index))) continue;
    out.push({ label: m[1], from: m.index, to });
  }
  return out;
}
function referenceAt(line, col, loose = false) {
  const all = referencesOnLine(line);
  return all.find((r) => col >= r.from && col < r.to) ?? (loose ? all.find((r) => col === r.to) ?? null : null);
}
function tidy(text) {
  return text.replace(/\r\n?/g, "\n").replace(/^\s*\n/, "").replace(/\s+$/, "").replace(/^[ \t]+/, "");
}
function applyEdit(note, edit) {
  const after = tidy(edit.after);
  if (edit.before !== null && after === tidy(edit.before)) return { kind: "unchanged" };
  if (edit.before === null && after === "") return { kind: "unchanged" };
  const found = lookUp(note, edit.label);
  if (found.kind === "unreadable") return { kind: "refused" };
  let target = found.kind === "found" ? found.definition : null;
  if (edit.before !== null && target?.text !== edit.before && edit.before !== "") {
    const moved = findDefinitions(note).filter((d) => d.text === edit.before);
    if (moved.length === 1) target = moved[0];
  }
  if (target === null) {
    const used = note.split("\n").some((l) => referencesOnLine(l).some((r) => sameLabel(r.label, edit.label)));
    if (after.split("\n").some((l) => LABEL.test(l))) return { kind: "refused" };
    return used ? create(note, edit.label, after) : { kind: "gone" };
  }
  if (target.text === after) return { kind: "unchanged" };
  const old = target.text.split("\n");
  if (after.split("\n").some((l) => LABEL.test(l) && !old.includes(l))) return { kind: "refused" };
  const clash = target.text !== (edit.before ?? "") && tidy(target.text) !== "";
  const text = clash ? `${target.text}

${after}` : after;
  return write(note, target, text, clash);
}
var outcome = (note, label, text, merged) => ({
  kind: "saved",
  note,
  label,
  text,
  merged
});
function write(note, d, text, merged) {
  const lines = note.split("\n");
  const raw = lines.slice(d.start, d.end + 1);
  const eol = raw[0].endsWith("\r") ? "\r" : "";
  const step = raw.slice(1).some((l) => l.slice(d.quote.length).startsWith("	")) ? "	" : "    ";
  const line = (s, i) => {
    const quote = i > 0 && s === "" ? d.quote.trimEnd() : d.quote;
    return (i === 0 ? headFor(d, s) + s : quote + (s === "" ? "" : step + s)) + eol;
  };
  const was = d.text.split("\n");
  const now = text.split("\n");
  let top = 0;
  while (top < was.length && top < now.length && was[top] === now[top]) top++;
  let tail = 0;
  while (tail < was.length - top && tail < now.length - top && was[was.length - 1 - tail] === now[now.length - 1 - tail]) tail++;
  tail = Math.min(tail, was.length - 1, now.length - 1);
  const sparing = [
    ...raw.slice(0, top),
    ...now.slice(top, now.length - tail).map((s, i) => line(s, top + i)),
    ...raw.slice(raw.length - tail, raw.length)
  ];
  for (const body of [sparing, now.map(line)]) {
    for (const gap of [false, true]) {
      if (gap && d.end + 1 >= lines.length) continue;
      const next = [...lines.slice(0, d.start), ...body, ...gap ? [d.quote.trimEnd() + eol] : [], ...lines.slice(d.end + 1)].join("\n");
      if (!gap && needsGap(body, lines[d.end + 1])) continue;
      if (holds(note, next, d, text)) return outcome(next, d.label, text, merged);
    }
  }
  return { kind: "refused" };
}
var headFor = (d, s) => s !== "" && d.head.endsWith(":") ? `${d.head} ` : d.head;
function needsGap(body, below) {
  if (below === void 0 || blank(below.replace(/^[\s>]+/, ""))) return false;
  const text = body.join("\n");
  const odd = (re) => (text.match(re)?.length ?? 0) % 2 === 1;
  return text.length > 1e3 || odd(/```/g) || odd(/~~~/g) || odd(/\$\$/g) || odd(/%%/g);
}
function holds(before, after, d, text) {
  const key = (x) => `${x.label.toLowerCase()}
${x.text}`;
  const was = findDefinitions(before);
  const at = was.findIndex((x) => x.start === d.start);
  const now = findDefinitions(after);
  return now.length === was.length && now.every((x, i) => i === at ? x.text === text && x.label === d.label : key(x) === key(was[i]));
}
function create(note, label, text) {
  const eol = /\r\n/.test(note) ? "\r\n" : "\n";
  const body = note.replace(/\s+$/, "");
  const rest = note.slice(body.length);
  const all = findDefinitions(note);
  const lastLine = body.split("\n").length - 1;
  const last = all[all.length - 1];
  const joins = last !== void 0 && last.end === lastLine && last.quote === "" && last.text.length < 900;
  const lines = text.split("\n").map((s, i) => i === 0 ? `[^${label}]: ${s}` : s === "" ? "" : `    ${s}`);
  const next = body + (joins ? eol : eol + eol) + lines.join(eol) + rest;
  const now = findDefinitions(next);
  const made = now[now.length - 1];
  const kept = all.every((x, i) => now[i]?.label === x.label && now[i]?.text === x.text);
  if (!kept || now.length !== all.length + 1 || !sameLabel(made.label, label) || made.text !== text) return { kind: "refused" };
  return outcome(next, label, text, false);
}
function difference(a, b) {
  if (a === b) return null;
  let from = 0;
  while (from < a.length && from < b.length && a[from] === b[from]) from++;
  let end = 0;
  while (end < a.length - from && end < b.length - from && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  return { from, to: a.length - end, insert: b.slice(from, b.length - end) };
}

// src/history.ts
var MOST = 100;
var History = class {
  constructor() {
    this.texts = [];
    this.at = 0;
  }
  /** The text one step back (-1) or on (1) from the given one, or null when there is none. */
  step(from, way) {
    if (!this.find(tidy(from))) return null;
    const next = this.texts[this.at + way];
    if (next === void 0) return null;
    this.at += way;
    return next;
  }
  /** Undo in a box is about to go further back than the box: keeps what was undone there for Redo. */
  keep(from, undone) {
    if (tidy(undone) === tidy(from)) return;
    if (!this.find(tidy(from))) this.reset(from);
    this.add(tidy(undone), false);
  }
  /** The note has a new text. `undone` tells that it was reached by Undo or Redo, not by typing. */
  saved(before, after, undone) {
    const was = tidy(before);
    const is = tidy(after);
    if (this.texts[this.at] === is) return;
    if (undone && this.find(is)) return;
    if (!this.find(was)) this.reset(was);
    this.add(is, true);
  }
  /** Starts over, from a text that holds changes from elsewhere. */
  reset(text) {
    this.texts = [tidy(text)];
    this.at = 0;
  }
  add(text, go) {
    this.texts.splice(this.at + 1, this.texts.length, text);
    if (go) this.at++;
    const extra = this.texts.length - MOST;
    if (extra > 0) {
      this.texts.splice(0, extra);
      this.at -= extra;
    }
  }
  /** Goes to the nearest place with this text, looking back first. */
  find(text) {
    if (this.texts[this.at] === text) return true;
    let i = this.at;
    while (--i >= 0 && this.texts[i] !== text) ;
    if (i < 0) i = this.texts.indexOf(text, this.at);
    if (i < 0) return false;
    this.at = i;
    return true;
  }
};
function wayOf(e) {
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.isComposing) return 0;
  const key = e.key.toLowerCase();
  if (key === "z") return e.shiftKey ? 1 : -1;
  return key === "y" && e.ctrlKey && !e.shiftKey ? 1 : 0;
}

// src/markers.ts
var import_view = require("@codemirror/view");
var import_obsidian = require("obsidian");
var DRAWN = "sup.footnote-ref";
var TYPED = ".cm-footref, .cm-footref-label";
var LIKE = "sup, [data-footref], [class*='footnote'], [class*='footref']";
var FOREIGN = ".markdown-embed, .internal-embed .markdown-preview-view, .hover-popover, .canvas-node, .footnote-popup";
var TAKEN = "a, button, input, textarea, select, .clickable-icon, .footnote-popup";
function markerAt(spot) {
  const exact = markerOn(spot);
  const node = spot.target;
  if (exact || !spot.reach || !node || !("nodeType" in node)) return exact;
  const el = node.nodeType === 1 ? node : node.parentElement;
  const doc = el?.ownerDocument;
  if (!el || !doc?.elementFromPoint || el.closest(TAKEN)) return null;
  for (const far of [spot.reach / 2, spot.reach]) {
    for (const [x, y] of [[-1, 0], [1, 0], [0, -0.7], [0, 0.7], [-0.7, -0.5], [0.7, -0.5], [-0.7, 0.5], [0.7, 0.5]]) {
      const near = { clientX: spot.clientX + x * far, clientY: spot.clientY + y * far };
      const found = markerOn({ target: doc.elementFromPoint(near.clientX, near.clientY), ...near });
      if (found) return found;
    }
  }
  return null;
}
function markerOn(e) {
  const node = e.target;
  if (!node || !("nodeType" in node)) return null;
  const el = node.nodeType === 1 ? node : node.parentElement;
  if (!el || el.closest(FOREIGN)) return null;
  const typed = el.closest(TYPED);
  const cell = el.closest("td, th");
  const block = cell?.closest(".cm-table-widget, .cm-embed-block:not(.cm-callout)");
  const editor = el.closest(".cm-editor");
  if (cell && block && editor && !cell.contains(editor)) return inTable(el, cell, block, editor, e);
  if (typed) return inEditor(typed, cell);
  const drawn = el.closest(DRAWN);
  return drawn && inDrawing(drawn);
}
var rectOf = (el) => () => el.isConnected ? el.getBoundingClientRect() : null;
function inDrawing(el) {
  const label = nameOn(el);
  return label ? { label, el, place: el, spot: rectOf(el) } : null;
}
function nameOn(el) {
  const from = el.closest("[data-footref]") ?? el.querySelector("[data-footref]");
  const name = from?.getAttribute("data-footref");
  return name && !name.startsWith("[inline") ? name : null;
}
function inEditor(el, cell) {
  const dom = el.closest(".cm-editor");
  const cm = dom && import_view.EditorView.findFromDOM(dom);
  if (!cm) return null;
  if (!el.closest(".is-live-preview") && cm.state.field(import_obsidian.editorLivePreviewField, false) !== true) return null;
  const pos = cm.posAtDOM(el);
  const line = cm.state.doc.lineAt(pos);
  const ref = referenceAt(line.text, pos - line.from);
  if (!ref) return null;
  const at = line.from + ref.from;
  const spot = () => {
    if (el.isConnected) return el.getBoundingClientRect();
    if (!cm.dom.isConnected || at >= cm.state.doc.length) return null;
    const now = cm.state.doc.lineAt(at);
    if (!sameLabel(referenceAt(now.text, at - now.from)?.label ?? "", ref.label)) return null;
    try {
      const box = cm.coordsAtPos(at);
      return box && new DOMRect(box.left, box.top, 0, box.bottom - box.top);
    } catch {
      return null;
    }
  };
  return { label: ref.label, el, place: `${cell ? "cell " : ""}${at}`, spot };
}
function inTable(el, cell, block, editor, e) {
  const cm = import_view.EditorView.findFromDOM(editor);
  const table = cell.closest("table");
  const row = cell.closest("tr");
  if (!cm || !table || !row) return null;
  const area = cell.querySelector(":scope > .table-cell-wrapper") ?? cell;
  const start = cm.posAtDOM(block);
  const r = Array.from(table.querySelectorAll("tr")).indexOf(row);
  const c = Array.from(row.children).filter((x) => x.matches("td, th")).indexOf(cell);
  const marker = (label, n, on, spot) => ({ label, el: on, spot, place: `table ${start} ${r} ${c} ${n}` });
  const all = Array.from(area.querySelectorAll(LIKE)).filter((x) => !x.parentElement?.closest(LIKE) || !area.contains(x.parentElement.closest(LIKE)));
  const pressed = all.find((x) => x.contains(el));
  if (pressed) {
    const name = nameOn(pressed) ?? pressed.querySelector("[data-footref]");
    if (typeof name === "string") return marker(name, all.indexOf(pressed), pressed, rectOf(pressed));
    if (name) return null;
  }
  const source = cellSource(cm.state.doc.sliceString(start), r, c);
  if (source === null) return null;
  const marks = marksIn(source);
  if (pressed) {
    const shown = pressed.textContent?.replace(/^\[\^?|\]$/g, "").trim() ?? "";
    const n = all.length === marks.length ? all.indexOf(pressed) : only(marks.map((m, i) => m.label !== null && sameLabel(m.label, shown) ? i : -1).filter((i) => i >= 0));
    const label = (marks[n] ?? (marks.length === 1 && !pressed.matches("sup:not([class])") ? marks[0] : null))?.label;
    return label ? marker(label, n, pressed, rectOf(pressed)) : null;
  }
  for (const { n, range } of numbersIn(area, source, marks)) {
    const label = marks[n].label;
    const spot = () => range.startContainer.isConnected ? range.getBoundingClientRect() : null;
    const box = spot();
    if (!label || !box) continue;
    const inside = e.clientX >= box.left - 3 && e.clientX <= box.right + 3 && e.clientY >= box.top - 3 && e.clientY <= box.bottom + 3;
    if (inside) return marker(label, n, area, spot);
  }
  return null;
}
var only = (found) => found.length === 1 ? found[0] : -1;
function cellSource(text, row, column) {
  const rows = [];
  for (const line of text.split("\n", 2e3)) {
    const s2 = line.replace(/^[\s>]*/, "").trimEnd();
    if (s2 === "") break;
    rows.push(s2);
  }
  if (!rows[1] || !/^[|\s:-]+$/.test(rows[1])) return null;
  rows.splice(1, 1);
  const s = rows[row];
  if (s === void 0) return null;
  const cells = (s.replace(/^\|/, "") + "|").match(/(?:\\.|[^\\|])*\|/g) ?? [];
  return cells[column]?.slice(0, -1) ?? null;
}
function marksIn(source) {
  return Array.from(source.matchAll(/\^\[[^\]]*\]|\[\^([^\]\s]+)\]/g), (m) => ({ label: m[1] ?? null, from: m.index, to: m.index + m[0].length }));
}
function drawnText(s) {
  return s.replace(/!?\[\[(?:[^\]|]*\\?\|)?([^\]]*)\]\]/g, "$1").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\\(.)/g, "$1").replace(/[*_~`=]/g, "");
}
var literal = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function numbersIn(area, source, marks) {
  const doc = area.ownerDocument;
  const nodes = [];
  let text = "";
  const walk = (el) => {
    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType === 3) {
        nodes.push({ node: child, at: text.length });
        text += child.textContent ?? "";
      } else walk(child);
    }
  };
  walk(area);
  const out = [];
  let done = 0;
  let last = 0;
  for (const [n, mark] of marks.entries()) {
    const words = drawnText(source.slice(last, mark.from)).trimStart();
    last = mark.to;
    const name = mark.label ? `\\[\\^${literal(mark.label)}\\]|${literal(mark.label)}|` : "";
    let found = null;
    for (const count of [16, 6, 2]) {
      const front = literal(words.slice(-count)).replace(/\s+/g, "\\s+");
      found ??= new RegExp(`${words ? front : "^\\s*"}(${name}\\[?\\d+\\]?)`, "i").exec(text.slice(done));
    }
    if (!found) continue;
    const to = done + found.index + found[0].length;
    const from = to - found[1].length;
    done = to;
    const node = nodes.filter((x) => x.at <= from).pop();
    if (!node || to > node.at + node.node.length) continue;
    const range = doc.createRange();
    range.setStart(node.node, from - node.at);
    range.setEnd(node.node, to - node.at);
    out.push({ n, range });
  }
  return out;
}

// src/popup.ts
var import_obsidian2 = require("obsidian");
var GAP = 6;
var EDGE = 8;
var WIDTH = 420;
var KEYBOARD = ["keyboardWillShow", "keyboardDidShow", "keyboardWillHide", "keyboardDidHide"];
var onButton = (target) => target?.closest?.("button") != null;
var Popup = class {
  constructor(options) {
    this.options = options;
    /** Dragged somewhere by hand, and so staying there. */
    this.moved = false;
    this.last = { left: 100, top: 100, right: 100, bottom: 100 };
    /** Where the box sits from its marker: beside its foot, or its head when `up`. */
    this.seat = null;
    this.open = true;
    this.cleanups = [];
    const { doc, label } = options;
    this.win = doc.defaultView ?? window;
    this.spot = options.spot;
    this.el = doc.createElement("div");
    this.el.className = "footnote-popup";
    this.el.setAttribute("role", "dialog");
    this.el.setAttribute("aria-label", `Footnote ${label}`);
    const bar = doc.createElement("div");
    bar.className = "footnote-popup-bar";
    const name = doc.createElement("div");
    name.className = "footnote-popup-name";
    name.textContent = `Footnote ${label}`;
    const close = doc.createElement("button");
    close.className = "footnote-popup-close clickable-icon";
    close.type = "button";
    close.setAttribute("aria-label", "Save and close");
    (0, import_obsidian2.setIcon)(close, "check");
    bar.append(name);
    if (options.touch) {
      bar.classList.add("is-touch");
      for (const [icon, title, way] of [["undo-2", "Undo", -1], ["redo-2", "Redo", 1]]) {
        const button = doc.createElement("button");
        button.className = "footnote-popup-step clickable-icon";
        button.type = "button";
        button.setAttribute("aria-label", title);
        (0, import_obsidian2.setIcon)(button, icon);
        this.on(button, "click", () => {
          this.writing.step(way);
          this.focus();
        });
        bar.append(button);
      }
    }
    bar.append(close);
    const body = doc.createElement("div");
    body.className = "footnote-popup-body";
    this.el.append(bar, body);
    doc.body.append(this.el);
    this.writing = options.writing(body, () => this.place());
    this.on(close, "click", () => options.onDone());
    this.on(this.el, "keydown", (e) => this.onKey(e), true);
    this.on(this.el, "focusin", () => options.onFocus());
    this.on(this.el, "focusout", () => {
      this.win.setTimeout(() => {
        if (!this.open || this.hasFocus || !doc.hasFocus()) return;
        this.writing.rest();
        options.onBlur();
      }, 0);
    });
    this.on(bar, "pointerdown", (e) => this.drag(e, bar));
    this.on(bar, "mousedown", (e) => e.preventDefault());
    bar.addEventListener("touchstart", (e) => {
      if (!onButton(e.target)) e.preventDefault();
    }, { passive: false });
    this.el.dataset.ignoreSwipe = "true";
    for (const type of ["touchstart", "touchmove", "touchend"]) this.on(this.el, type, (e) => e.stopPropagation());
    this.on(doc, "scroll", (e) => {
      if (!this.el.contains(e.target)) this.place();
    }, true);
    this.on(this.win, "resize", () => this.place());
    if (this.win.visualViewport) {
      this.on(this.win.visualViewport, "resize", () => this.place());
      this.on(this.win.visualViewport, "scroll", () => this.place());
    }
    for (const type of KEYBOARD) this.on(this.win, type, () => this.place());
    this.on(this.win, "blur", () => options.onAway());
    this.on(doc, "visibilitychange", () => {
      if (doc.visibilityState === "hidden") options.onAway();
    });
    this.place();
  }
  get text() {
    return this.writing.text;
  }
  /** Whether the text was last changed by Undo or Redo. */
  get undone() {
    return this.writing.undone;
  }
  get hasFocus() {
    return this.el.contains(this.el.ownerDocument.activeElement);
  }
  get box() {
    return this.el.getBoundingClientRect();
  }
  replace(text) {
    this.writing.replace(text);
  }
  focus() {
    this.writing.focus();
  }
  toggle(mark) {
    this.writing.toggle(mark);
  }
  /** Belongs to another marker of the same footnote from now on. */
  goTo(spot) {
    this.spot = spot;
    this.seat = null;
    this.place();
  }
  destroy() {
    this.open = false;
    for (const undo2 of this.cleanups.splice(0)) undo2();
    this.writing.destroy();
    this.el.remove();
  }
  on(target, type, run, capture = false) {
    target.addEventListener(type, run, capture);
    this.cleanups.push(() => target.removeEventListener(type, run, capture));
  }
  onKey(e) {
    if (e.isComposing || e.defaultPrevented) return;
    const mod = e.metaKey || e.ctrlKey;
    const mark = mod && !e.shiftKey && !e.altKey ? { b: "**", i: "*" }[e.key.toLowerCase()] : void 0;
    if (e.key === "Escape" || e.key === "Enter" && mod) this.options.onDone();
    else if (mark) this.toggle(mark);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
  drag(e, bar) {
    if (e.button !== 0 || onButton(e.target)) return;
    const from = this.box;
    const move = (m) => {
      const x = m.clientX - e.clientX;
      const y = m.clientY - e.clientY;
      if (!this.moved && Math.hypot(x, y) < 4) return;
      this.moved = true;
      this.el.classList.add("is-moved");
      this.put(from.left + x, from.top + y);
    };
    const end = () => {
      bar.removeEventListener("pointermove", move);
      bar.removeEventListener("pointerup", end);
      bar.removeEventListener("pointercancel", end);
    };
    try {
      bar.setPointerCapture(e.pointerId);
    } catch {
    }
    bar.addEventListener("pointermove", move);
    bar.addEventListener("pointerup", end);
    bar.addEventListener("pointercancel", end);
  }
  screen() {
    const view = this.win.visualViewport;
    const top = (view?.offsetTop ?? 0) + (this.options.touch ? 20 : 0);
    const bottom = Math.min((view?.offsetTop ?? 0) + (view?.height ?? this.win.innerHeight), this.options.free());
    return {
      width: view?.width ?? this.win.innerWidth,
      height: Math.max(bottom - top, 120),
      top,
      left: view?.offsetLeft ?? 0
    };
  }
  /** Puts the box at a spot, or as near to it as the screen allows. */
  put(left, top) {
    const screen = this.screen();
    const most = { left: screen.left + screen.width - this.el.offsetWidth - EDGE, top: screen.top + screen.height - this.el.offsetHeight - EDGE };
    this.el.style.left = `${Math.max(screen.left + EDGE, Math.min(left, most.left))}px`;
    this.el.style.top = `${Math.max(screen.top + EDGE, Math.min(top, most.top))}px`;
  }
  place() {
    const screen = this.screen();
    this.el.style.setProperty("--footnote-popup-room", `${screen.height - 2 * EDGE}px`);
    this.el.style.width = `${Math.min(WIDTH, screen.width - 2 * EDGE)}px`;
    if (this.moved) return this.put(parseFloat(this.el.style.left), parseFloat(this.el.style.top));
    const marker = this.last = this.spot() ?? this.last;
    const height = this.el.offsetHeight;
    if (this.seat) {
      const left = marker.left + this.seat.x;
      const top = this.seat.up ? marker.top - this.seat.y - height : marker.bottom + this.seat.y;
      if (top >= screen.top + EDGE && top + height <= screen.top + screen.height - EDGE) return this.put(left, top);
    }
    const at = placeBox(marker, height, screen, this.options.others());
    this.seat = { x: at.left - marker.left, y: at.up ? marker.top - at.top - height : at.top - marker.bottom, up: at.up };
    this.put(at.left, at.top);
  }
};
function placeBox(marker, height, screen, others = []) {
  const width = Math.min(WIDTH, screen.width - 2 * EDGE);
  const min = { left: screen.left + EDGE, top: screen.top + EDGE };
  const max = { left: screen.left + screen.width - width - EDGE, top: screen.top + screen.height - height - EDGE };
  const near = Math.max(min.left, Math.min(marker.left - 16, max.left));
  const below = marker.bottom + GAP;
  const above = marker.top - GAP - height;
  const spots = [];
  for (const left of [near, ...others.flatMap((o) => [o.right + GAP, o.left - GAP - width])]) {
    for (const top2 of [below, above, ...others.flatMap((o) => [o.bottom + GAP, o.top - GAP - height])]) spots.push({ left, top: top2 });
  }
  const clear = (s) => {
    if (s.left < min.left || s.left > max.left || s.top < min.top || s.top > max.top) return false;
    if (s.top < marker.bottom && s.top + height > marker.top && s.left <= marker.left && s.left + width >= marker.left) return false;
    return others.every((o) => s.left >= o.right || s.left + width <= o.left || s.top >= o.bottom || s.top + height <= o.top);
  };
  const far = (s) => Math.abs(s.left - near) + (s.top >= marker.bottom ? s.top - below : 0.5 + above - s.top);
  const best = spots.filter(clear).sort((a, b) => far(a) - far(b))[0];
  if (best) return { ...best, width, up: best.top < marker.top };
  const step = 28 * others.length;
  const top = below <= max.top ? below : above >= min.top ? above : max.top;
  return { left: Math.max(min.left, Math.min(near + step, max.left)), top: Math.max(min.top, Math.min(top + step, max.top)), width, up: top === above };
}

// src/writing.ts
var import_commands = require("@codemirror/commands");
var import_state = require("@codemirror/state");
var import_view2 = require("@codemirror/view");
var import_obsidian3 = require("obsidian");
function writingIn(options) {
  const Live = liveEditor(options.app, options.host);
  if (Live) {
    try {
      return new LiveWriting(options, Live);
    } catch (error) {
      console.warn("Footnote Popup: Obsidian's editor did not start, using a plain field", error);
      known.set(options.app, null);
      options.host.replaceChildren();
    }
  }
  return new PlainWriting(options);
}
var known = /* @__PURE__ */ new WeakMap();
function liveEditor(app, host) {
  const before = known.get(app);
  if (before !== void 0) return before;
  let found = null;
  let embed = null;
  const active = app.workspace.activeEditor;
  try {
    const make = app.embedRegistry?.embedByExtension?.md;
    if (!make) throw new Error("no embedded notes");
    embed = make({ app, containerEl: host.ownerDocument.createElement("div"), state: {} }, null, "");
    embed.load();
    embed.editable = true;
    embed.showEditor();
    found = kindOf(embed.editMode);
  } catch (error) {
    console.warn("Footnote Popup: Obsidian's editor is not available, using a plain field", error);
  }
  try {
    embed?.unload();
  } catch {
  }
  const giveBack = () => {
    const now = app.workspace.activeEditor;
    if (now && now !== active && (now === embed || now.editMode === embed?.editMode)) app.workspace.activeEditor = active;
  };
  if (app.workspace.activeEditor !== active) app.workspace.activeEditor = active;
  for (const ms of [0, 60, 180]) window.setTimeout(giveBack, ms);
  known.set(app, found);
  return found;
}
function kindOf(editor) {
  if (!editor) return null;
  const own = Object.getPrototypeOf(editor);
  const general = Object.getPrototypeOf(own);
  return typeof general?.set === "function" && typeof general.constructor === "function" ? general.constructor : null;
}
var LiveWriting = class {
  constructor(options, Live) {
    this.options = options;
    /** How many steps the editor itself had when the box opened, or when it last went to another text. */
    this.loaded = 0;
    /** What the box held before Undo began, for Redo. */
    this.furthest = null;
    this.undone = false;
    /** Whether what the editor could redo belongs to a text the box has left. */
    this.stale = false;
    this.gone = false;
    const { app, file, host, text } = options;
    const own = () => this.gone ? null : file;
    let inner = null;
    const owner = {
      app,
      scroll: 0,
      editMode: null,
      hoverPopover: null,
      showSearch() {
      },
      toggleMode() {
      },
      onMarkdownScroll() {
      },
      getMode: () => "source",
      get editor() {
        return inner?.editor;
      },
      get file() {
        return own();
      },
      get path() {
        return own()?.path ?? "";
      }
    };
    this.owner = owner;
    this.base = text;
    this.watch = window.setInterval(() => this.release(), 80);
    try {
      this.inner = inner = new Live(app, host, owner);
      owner.editMode = inner;
      inner.load();
      inner.set(text);
      if (this.text !== text) throw new Error("the editor shows another text");
      inner.cm.dispatch({
        selection: { anchor: text.length },
        effects: import_state.StateEffect.appendConfig.of(import_view2.EditorView.updateListener.of((update) => {
          this.release();
          for (const tr of update.transactions) {
            if (!tr.docChanged || tr.annotation(import_state.Transaction.addToHistory) === false) continue;
            const now = tr.isUserEvent("undo") || tr.isUserEvent("redo");
            if (now && !this.undone) this.furthest = tr.startState.doc.toString();
            if (!now) {
              this.furthest = null;
              this.stale = false;
            }
            this.undone = now;
          }
          if (!this.gone && (update.docChanged || update.geometryChanged)) options.onChange();
        }))
      });
      this.loaded = (0, import_commands.undoDepth)(inner.cm.state);
      const go = (e, way) => {
        if (way === 0 || this.leaveToEditor(way)) return;
        e.preventDefault();
        e.stopPropagation();
        this.step(way);
      };
      host.addEventListener("keydown", (e) => go(e, wayOf(e)), true);
      host.addEventListener("beforeinput", (e) => go(e, e.inputType === "historyUndo" ? -1 : e.inputType === "historyRedo" ? 1 : 0), true);
      host.addEventListener("focusin", () => this.releaseSoon());
    } catch (error) {
      this.destroyInner(inner);
      throw error;
    }
  }
  get text() {
    return this.inner.cm.state.doc.toString();
  }
  replace(text) {
    const change = difference(this.text, text);
    if (!change) return;
    this.base = text;
    this.inner.cm.dispatch({ changes: change, annotations: import_state.Transaction.addToHistory.of(false) });
  }
  focus() {
    this.inner.cm.focus();
    this.releaseSoon();
  }
  toggle(mark) {
    const { main } = this.inner.cm.state.selection;
    const { from, to, insert, start, end } = wrap(this.text, main.from, main.to, mark);
    this.inner.cm.dispatch({ changes: { from, to, insert }, selection: { anchor: start, head: end }, userEvent: "input" });
  }
  rest() {
    this.release();
  }
  destroy() {
    this.destroyInner(this.inner);
  }
  get reachable() {
    return this.inner.cm.state.field(import_commands.historyField, false) !== void 0;
  }
  /** Whether the editor counts its steps out of reach. It then does them itself, up to where the box started. */
  leaveToEditor(way) {
    if (this.reachable) return false;
    return way < 0 ? this.text !== this.base : this.undone && !this.stale;
  }
  /** Undo and Redo: through the typing in this box, and beyond it through earlier boxes of the same footnote. */
  step(way) {
    const { cm } = this.inner;
    const { history } = this.options;
    if (way < 0 && (0, import_commands.undoDepth)(cm.state) > this.loaded) return void (0, import_commands.undo)(cm);
    if (way > 0 && !this.stale && (0, import_commands.redoDepth)(cm.state) > 0) return void (0, import_commands.redo)(cm);
    const from = this.text;
    const undoneHere = !this.stale && (this.reachable ? (0, import_commands.redoDepth)(cm.state) > 0 : this.undone);
    if (way < 0 && undoneHere && this.furthest !== null) history.keep(from, this.furthest);
    let text;
    if (this.leaveToEditor(way)) {
      if (way < 0) history.keep(this.base, from);
      else if (this.furthest !== null) history.keep(from, this.furthest);
      text = way < 0 ? this.base : history.step(from, way);
    } else text = history.step(from, way);
    if (text === null) return;
    this.replace(text);
    const change = difference(from, text);
    if (change) cm.dispatch({ selection: { anchor: change.from + change.insert.length }, scrollIntoView: true });
    this.loaded = (0, import_commands.undoDepth)(cm.state);
    this.base = text;
    this.stale = true;
    this.undone = true;
  }
  /**
   * With the cursor in it, the editor presents itself to all of Obsidian as
   * the open note. Anything that then saves "the open note" would write one
   * footnote over the whole file, so that claim is taken back at once, always.
   */
  release() {
    const { workspace } = this.options.app;
    if (workspace.activeEditor === this.owner) workspace.activeEditor = null;
  }
  releaseSoon() {
    this.release();
    for (const ms of [0, 60, 180]) window.setTimeout(() => this.release(), ms);
  }
  destroyInner(inner) {
    window.clearInterval(this.watch);
    this.releaseSoon();
    try {
      inner?.unload();
    } catch (error) {
      console.warn("Footnote Popup: the editor did not close cleanly", error);
    }
    this.gone = true;
  }
};
var PlainWriting = class {
  constructor(options) {
    this.options = options;
    this.drawing = null;
    this.undone = false;
    /** Whether the last Undo or Redo went to a text from an earlier box. */
    this.stepped = false;
    const { host, text } = options;
    const doc = host.ownerDocument;
    this.field = doc.createElement("textarea");
    this.field.className = "footnote-popup-field";
    this.field.placeholder = "Write the footnote\u2026";
    this.field.rows = 1;
    this.field.spellcheck = true;
    this.field.value = this.base = text;
    this.field.addEventListener("input", (e) => {
      this.undone = /^history/.test(e.inputType ?? "");
      this.stepped = false;
      this.changed();
    });
    host.addEventListener("keydown", (e) => {
      const way = wayOf(e);
      if (way === 0 || !this.field.hidden && (this.text !== this.base || way > 0 && this.undone && !this.stepped)) return;
      e.preventDefault();
      e.stopPropagation();
      this.step(way);
    }, true);
    this.view = doc.createElement("div");
    this.view.className = "footnote-popup-view markdown-rendered";
    this.view.tabIndex = 0;
    this.view.addEventListener("click", (e) => {
      const link = e.target.closest("a");
      if (!link) return this.write();
      const inside = link.classList.contains("internal-link") ? link.getAttribute("data-href") : null;
      if (!inside) return;
      e.preventDefault();
      void options.app.workspace.openLinkText(inside, options.file.path, e.metaKey || e.ctrlKey);
    });
    this.view.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || e.metaKey || e.ctrlKey || e.target !== this.view) return;
      e.preventDefault();
      this.write();
    });
    host.append(this.field, this.view);
    if (text) this.draw();
    else this.view.hidden = true;
  }
  get text() {
    return this.field.value;
  }
  replace(text) {
    const at = Math.min(this.field.selectionStart, text.length);
    this.field.value = this.base = text;
    this.field.setSelectionRange(at, at);
    if (!this.view.hidden) this.draw();
    else this.changed();
  }
  focus() {
    (this.view.hidden ? this.field : this.view).focus({ preventScroll: true });
    this.changed();
  }
  toggle(mark) {
    if (this.field.hidden) return;
    const { from, to, insert, start, end } = wrap(this.text, this.field.selectionStart, this.field.selectionEnd, mark);
    this.field.setRangeText(insert, from, to);
    this.field.setSelectionRange(start, end);
    this.changed();
  }
  step(way) {
    const { history } = this.options;
    const from = this.text;
    const typed = way < 0 && from !== this.base;
    if (typed) history.keep(this.base, from);
    const next = typed ? this.base : history.step(from, way);
    if (next === null) return;
    this.replace(next);
    this.undone = this.stepped = true;
  }
  rest() {
    if (this.view.hidden && this.text.trim()) this.draw();
  }
  destroy() {
    this.drawing?.unload();
  }
  write() {
    this.view.hidden = true;
    this.field.hidden = false;
    this.field.focus({ preventScroll: true });
    this.field.setSelectionRange(this.text.length, this.text.length);
    this.changed();
  }
  draw() {
    this.drawing?.unload();
    const drawing = this.drawing = new import_obsidian3.Component();
    drawing.load();
    this.view.replaceChildren();
    this.view.hidden = false;
    this.field.hidden = true;
    const { app, file } = this.options;
    import_obsidian3.MarkdownRenderer.render(app, this.text, this.view, file.path, drawing).then(
      () => this.changed(),
      () => {
        if (this.drawing === drawing) this.write();
      }
    );
    this.changed();
  }
  changed() {
    if (!this.field.hidden) {
      this.field.style.removeProperty("height");
      this.field.style.height = `${this.field.scrollHeight}px`;
    }
    this.options.onChange();
  }
};
function wrap(text, a, b, mark) {
  const size = mark.length;
  const chosen = text.slice(a, b);
  const stars = Math.min(/\**$/.exec(text.slice(0, a))[0].length, /^\**/.exec(text.slice(b))[0].length);
  const on = size === 1 ? stars === 1 || stars >= 3 : stars >= 2;
  return on ? { from: a - size, to: b + size, insert: chosen, start: a - size, end: b - size } : { from: a, to: b, insert: mark + chosen + mark, start: a + size, end: b + size };
}

// src/main.ts
var OVER = ".footnote-popup, .suggestion-container, .menu, .modal-container, .prompt, .popover, .notice";
var REACH = 10;
var SLIDE = 10;
var LONG = 700;
var FootnotePopupPlugin = class extends import_obsidian4.Plugin {
  constructor() {
    super(...arguments);
    /** The open boxes; the one used last comes last. */
    this.boxes = [];
    /** The marker under a press that has begun. */
    this.pressing = null;
    /** Whether the press going on now was on a marker, and has done its work. */
    this.pressed = false;
    /** A finger on the screen that may turn out to be a tap. */
    this.touch = null;
    this.tappedAt = 0;
    /** The height of the keyboard on screen, and that of the window without it. */
    this.keyboard = { height: 0, full: 0 };
    /** Per note and footnote, so that Undo goes on when a box is opened again. */
    this.histories = /* @__PURE__ */ new WeakMap();
    /** Obsidian's shortcuts while the cursor is in a box. */
    this.keys = null;
    /** Saves that write to the file run one after the other. */
    this.saving = Promise.resolve();
  }
  onload() {
    const { workspace } = this.app;
    const windows = /* @__PURE__ */ new Set([workspace.containerEl.ownerDocument]);
    workspace.iterateAllLeaves((leaf) => {
      windows.add(leaf.view.containerEl.ownerDocument);
    });
    for (const doc of windows) this.listen(doc);
    if (import_obsidian4.Platform.isMobile) this.listenToKeyboard(window);
    this.registerEvent(this.app.workspace.on("window-open", (win) => this.listen(win.doc)));
    this.addCommand({
      id: "open-at-cursor",
      name: "Open footnote at cursor",
      editorCallback: (editor, ctx) => {
        if (ctx instanceof import_obsidian4.MarkdownView) this.openAtCursor(editor, ctx);
      }
    });
    const check = () => {
      for (const s of [...this.boxes]) {
        if (s.view.file !== s.file || !s.view.containerEl.isConnected || isEditing(s.view) !== s.editing) this.close(s, false);
      }
    };
    this.registerEvent(this.app.workspace.on("file-open", check));
    this.registerEvent(this.app.workspace.on("active-leaf-change", check));
    this.registerEvent(this.app.workspace.on("layout-change", check));
    const changed = (file, onDisk) => {
      for (const s of [...this.boxes]) {
        if (s.file !== file) continue;
        if (s.editing && s.view.file === file) this.refresh(s, s.view.editor.getValue());
        else if (!s.editing && onDisk) void this.refreshFromFile(s);
      }
    };
    this.registerEvent(
      this.app.workspace.on("editor-change", (_editor, info) => {
        if (info instanceof import_obsidian4.MarkdownView && info.file) changed(info.file, false);
      })
    );
    this.registerEvent(this.app.vault.on("modify", (file) => {
      if (file instanceof import_obsidian4.TFile) changed(file, true);
    }));
    this.registerEvent(
      this.app.workspace.on("quit", (tasks) => {
        const were = [...this.boxes];
        this.closeAll();
        tasks.addPromise(this.saving);
        for (const view of new Set(were.filter((s) => s.editing && s.view.file === s.file).map((s) => s.view))) tasks.addPromise(view.save());
      })
    );
  }
  onunload() {
    this.closeAll();
  }
  // ---- Clicks ----------------------------------------------------------
  listen(doc) {
    const first = { capture: true };
    this.listenToFingers(doc);
    this.registerDomEvent(doc, "pointerdown", (e) => {
      if (e.pointerType === "touch" || e.pointerType === "pen") {
        if (this.hit(e, REACH)) e.stopPropagation();
        return;
      }
      this.pressed = false;
      this.pressing = this.hit(e);
      if (this.pressing) e.stopPropagation();
      else this.pressedOutside(e.target);
    }, first);
    this.registerDomEvent(doc, "mousedown", (e) => {
      this.pressed = false;
      if (this.afterTap(e)) return;
      const hit = this.pressing ?? this.hit(e);
      this.pressing = null;
      if (!hit) return;
      stop(e);
      this.pressed = true;
      this.press(hit);
    }, first);
    for (const type of ["pointerup", "mouseup"]) {
      this.registerDomEvent(doc, type, (e) => {
        if (this.pressed) e.stopPropagation();
      }, first);
    }
    this.registerDomEvent(doc, "click", (e) => {
      if (this.afterTap(e)) return;
      const done = this.pressed;
      this.pressed = false;
      const hit = done ? null : this.hit(e);
      if (!done && !hit) return;
      stop(e);
      if (hit) this.press(hit);
    }, first);
    this.registerDomEvent(doc, "focusin", () => {
      const last = this.boxes[this.boxes.length - 1];
      if (this.keys && last && !this.boxes.some((o) => o.popup.hasFocus)) this.leave(last);
    }, first);
    this.registerDomEvent(doc, "mouseover", (e) => {
      if (this.boxes.length > 0 && markerAt(e)) e.stopPropagation();
    }, first);
  }
  /** Taps are worked out from the touch itself, so that a scroll that starts on a marker or beside a box does nothing. */
  listenToFingers(doc) {
    this.registerDomEvent(doc, "touchstart", (e) => {
      this.touch = null;
      this.tappedAt = 0;
      const finger = e.touches[0];
      if (e.touches.length !== 1 || !finger) return;
      const { target, clientX: x, clientY: y } = finger;
      const hit = this.hit({ target, clientX: x, clientY: y, button: 0, metaKey: e.metaKey, ctrlKey: e.ctrlKey, altKey: e.altKey, shiftKey: e.shiftKey }, REACH);
      this.touch = { hit, target, x, y, at: Date.now() };
      if (!hit) return;
      e.stopPropagation();
      if (isEditing(hit.view) && e.cancelable) e.preventDefault();
    }, { capture: true, passive: false });
    this.registerDomEvent(doc, "touchmove", (e) => {
      const finger = e.touches[0];
      if (this.touch && finger && Math.hypot(finger.clientX - this.touch.x, finger.clientY - this.touch.y) > SLIDE) this.touch = null;
    }, { capture: true, passive: true });
    this.registerDomEvent(doc, "touchcancel", () => {
      this.touch = null;
    }, { capture: true });
    this.registerDomEvent(doc, "touchend", (e) => {
      const tap = this.touch;
      this.touch = null;
      if (!tap || Date.now() - tap.at > LONG) return;
      if (!tap.hit) return this.pressedOutside(tap.target);
      this.tappedAt = Date.now();
      e.stopPropagation();
      if (e.cancelable) e.preventDefault();
      this.press(tap.hit);
    }, { capture: true, passive: false });
  }
  /** Swallows the click some systems send after a tap that has done its work. */
  afterTap(e) {
    if (Date.now() - this.tappedAt > 800 || e.target?.closest?.(".footnote-popup")) return false;
    stop(e);
    return true;
  }
  /** The keyboard on screen: some systems shrink the window for it, others only say how high it is. */
  listenToKeyboard(win) {
    this.keyboard = { height: 0, full: win.innerHeight };
    for (const type of KEYBOARD) {
      const run = (e) => {
        this.keyboard.height = type.endsWith("Show") ? Number(e.keyboardHeight ?? 0) : 0;
      };
      win.addEventListener(type, run, true);
      this.register(() => win.removeEventListener(type, run, true));
    }
    this.registerDomEvent(win, "resize", () => {
      if (this.keyboard.height === 0) this.keyboard.full = win.innerHeight;
    }, { capture: true });
  }
  /** The lowest line on screen that keyboard and toolbar leave free. */
  free(doc) {
    if (!import_obsidian4.Platform.isMobile) return Infinity;
    const { height, full } = this.keyboard;
    const bar = doc.querySelector(".mobile-toolbar")?.getBoundingClientRect();
    const above = bar && bar.height > 0 && bar.top > 200 ? bar.top : Infinity;
    return Math.min(height > 0 ? full - height : Infinity, above);
  }
  /** The footnote marker under a plain click or tap, if it is one this plugin handles. */
  hit(e, reach = 0) {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return null;
    const marker = markerAt({ target: e.target, clientX: e.clientX, clientY: e.clientY, reach });
    if (!marker) return null;
    const view = this.viewOf(marker.el);
    return view?.file ? { marker, view } : null;
  }
  viewOf(el) {
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      const { view } = leaf;
      if (view instanceof import_obsidian4.MarkdownView && view.containerEl.contains(el)) return view;
    }
    return null;
  }
  /** A marker works like a switch: it opens its box, and closes it when pressed again. */
  press({ view, marker }) {
    const own = this.boxes.find((s) => s.view === view && s.marker && (s.marker.el === marker.el && s.marker.label === marker.label || s.marker.place === marker.place));
    if (own && sameLabel(own.label, marker.label)) this.close(own, true);
    else this.open(view, marker.label, marker.spot, marker);
  }
  /** A press elsewhere closes the boxes, except those that were dragged to a place of their own. */
  pressedOutside(target) {
    if (this.boxes.length === 0) return;
    const el = target && target.nodeType === 1 ? target : target?.parentElement;
    if (el?.closest(OVER)) return;
    for (const s of [...this.boxes]) if (!s.popup.moved) this.close(s, false);
  }
  openAtCursor(editor, view) {
    const inside = view.containerEl.ownerDocument.activeElement?.closest(".cm-table-widget .cm-editor");
    const cm = inside ? import_view3.EditorView.findFromDOM(inside) : editor.cm;
    const cursor = editor.getCursor();
    const at = inside && cm ? cm.state.selection.main.head : editor.posToOffset(cursor);
    const line = inside && cm ? cm.state.doc.lineAt(at) : null;
    const ref = line ? referenceAt(line.text, at - line.from, true) : referenceAt(editor.getLine(cursor.line), cursor.ch, true);
    if (!ref) {
      new import_obsidian4.Notice("Put the cursor in a footnote marker first.");
      return;
    }
    const box = cm?.coordsAtPos(at);
    const spot = box ? new DOMRect(box.left, box.top, 0, box.bottom - box.top) : new DOMRect(100, 100, 0, 0);
    this.open(view, ref.label, () => spot, null);
  }
  // ---- Opening and closing ---------------------------------------------
  open(view, label, spot, marker) {
    const { file } = view;
    if (!file) return;
    const already = this.boxes.find((s2) => s2.file === file && sameLabel(s2.label, label));
    if (already?.view === view) {
      already.marker = marker;
      if (!already.popup.moved) already.popup.goTo(spot);
      already.popup.focus();
      return;
    }
    if (already) this.close(already, false);
    const editing = isEditing(view);
    const found = lookUp(editing ? view.editor.getValue() : view.getViewData(), label);
    if (found.kind === "unreadable") {
      new import_obsidian4.Notice(
        `Footnote ${label} can't be edited in a popup. Its text needs a line of its own, outside any list, with an empty line above it.`,
        8e3
      );
      return;
    }
    hidePreview(view);
    const before = found.kind === "found" ? found.definition.text : null;
    const s = { view, file, label, before, editing, marker };
    s.popup = new Popup({
      doc: view.containerEl.ownerDocument,
      label,
      spot,
      others: () => this.boxes.filter((o) => o !== s).map((o) => o.popup.box),
      writing: (host, onChange) => writingIn({ app: this.app, file, host, text: before ?? "", history: this.historyOf(file, label), onChange }),
      onDone: () => this.close(s, true),
      onFocus: () => this.enter(s),
      onBlur: () => this.leave(s),
      onAway: () => this.save(s, false),
      touch: import_obsidian4.Platform.isMobile,
      free: () => this.free(view.containerEl.ownerDocument)
    });
    this.boxes.push(s);
    s.popup.focus();
    if (!editing) void this.refreshFromFile(s);
  }
  close(s, refocus) {
    if (!this.boxes.includes(s)) return;
    const had = s.popup.hasFocus;
    this.boxes = this.boxes.filter((o) => o !== s);
    this.save(s, true);
    s.popup.destroy();
    if (had) this.releaseKeys(s.view);
    if (!refocus) return;
    const next = this.boxes.filter((o) => o.view === s.view && !o.popup.moved).pop();
    if (next) next.popup.focus();
    else if (s.editing && s.view.file === s.file) s.view.editor.focus();
  }
  closeAll() {
    for (const s of [...this.boxes]) this.close(s, false);
  }
  /** The cursor is in this box now. */
  enter(s) {
    this.boxes = [...this.boxes.filter((o) => o !== s), s];
    for (const o of this.boxes) o.popup.el.classList.toggle("is-front", o === s);
    if (!this.keys) {
      this.keys = new import_obsidian4.Scope(this.app.scope);
      const run = (mods, key, act) => this.keys?.register(mods, key, (e) => {
        const box = this.boxes.find((o) => o.popup.hasFocus);
        if (!box || e.isComposing) return;
        act(box.popup);
        return false;
      });
      run([], "Escape", (popup) => this.done(popup));
      run(["Mod"], "Enter", (popup) => this.done(popup));
      run(["Mod"], "b", (popup) => popup.toggle("**"));
      run(["Mod"], "i", (popup) => popup.toggle("*"));
      this.app.keymap.pushScope(this.keys);
    }
    const { workspace } = this.app;
    if (workspace.activeEditor === s.view) workspace.activeEditor = null;
  }
  done(popup) {
    const s = this.boxes.find((o) => o.popup === popup);
    if (s) this.close(s, true);
  }
  leave(s) {
    if (!this.boxes.includes(s)) return;
    this.save(s, false);
    if (!this.boxes.some((o) => o.popup.hasFocus)) this.releaseKeys(s.view);
  }
  releaseKeys(view) {
    if (this.keys) this.app.keymap.popScope(this.keys);
    this.keys = null;
    const { workspace } = this.app;
    if (!workspace.activeEditor && workspace.getActiveViewOfType(import_obsidian4.MarkdownView) === view) workspace.activeEditor = view;
  }
  // ---- Reading the note again ------------------------------------------
  refresh(s, note) {
    if (!this.boxes.includes(s)) return;
    const found = lookUp(note, s.label);
    if (found.kind !== "found" || found.definition.text === s.before) return;
    if (s.popup.text !== (s.before ?? "")) return;
    s.before = found.definition.text;
    s.popup.replace(s.before);
  }
  async refreshFromFile(s) {
    await this.saving;
    this.refresh(s, await this.app.vault.cachedRead(s.file));
  }
  // ---- Saving ----------------------------------------------------------
  /** While the box stays open, a text that can't go in the note simply stays in the box. */
  save(s, last) {
    const after = s.popup.text;
    if (after === (s.before ?? "")) return;
    if (s.editing && s.view.file === s.file && s.view.containerEl.isConnected && isEditing(s.view)) this.saveInEditor(s, after, last);
    else {
      const { undone } = s.popup;
      this.saving = this.saving.then(() => this.saveInFile(s, after, last, undone));
    }
  }
  /** Through the editor, as one step that Undo takes back. */
  saveInEditor(s, after, last) {
    const { editor } = s.view;
    const note = editor.getValue();
    const result = applyEdit(note, { label: s.label, before: s.before, after });
    if (result.kind === "saved") {
      const change = difference(note, result.note);
      this.remember(s, result, s.popup.undone);
      if (!change) return;
      const whole = s.view.containerEl.querySelector(".cm-table-widget .cm-editor") ? mainEditor(s.view, note) : null;
      if (whole) whole.dispatch({ changes: change, userEvent: "input" });
      else editor.replaceRange(change.insert, editor.offsetToPos(change.from), editor.offsetToPos(change.to));
    } else if (last && result.kind !== "unchanged") rescue(s, after, result.kind);
  }
  /** Through the file, when the note is being read or is no longer in its tab. */
  async saveInFile(s, after, last, undone) {
    const { vault } = this.app;
    try {
      if (s.view.file === s.file) await this.settled(s);
      const results = [];
      await vault.process(s.file, (note) => {
        const tried = applyEdit(note, { label: s.label, before: s.before, after });
        results.push(tried);
        return tried.kind === "saved" ? tried.note : note;
      });
      const result = results.pop();
      if (!result) return;
      if (result.kind === "saved") this.remember(s, result, undone);
      else if (last && result.kind !== "unchanged") rescue(s, after, result.kind);
    } catch (error) {
      console.error("Footnote Popup could not save", error);
      if (last) rescue(s, after, "failed");
    }
  }
  /** Waits for Obsidian to write what was typed in the tab just before, for three seconds at most. */
  async settled(s) {
    for (let i = 0; i < 30; i++) {
      if (s.view.getViewData() === await this.app.vault.read(s.file)) return;
      await new Promise((done) => window.setTimeout(done, 100));
    }
  }
  historyOf(file, label) {
    let all = this.histories.get(file);
    if (!all) this.histories.set(file, all = /* @__PURE__ */ new Map());
    const name = label.toLowerCase();
    let one = all.get(name);
    if (!one) all.set(name, one = new History());
    return one;
  }
  remember(s, saved, undone) {
    const history = this.historyOf(s.file, s.label);
    if (!sameLabel(s.label, saved.label)) {
      this.histories.get(s.file)?.delete(s.label.toLowerCase());
      this.histories.get(s.file)?.set(saved.label.toLowerCase(), history);
    }
    if (saved.merged) history.reset(saved.text);
    else history.saved(s.before ?? "", saved.text, undone);
    s.label = saved.label;
    s.before = saved.text;
    if (!saved.merged) return;
    if (this.boxes.includes(s)) s.popup.replace(saved.text);
    new import_obsidian4.Notice(`Footnote ${saved.label} had changed in the meantime, so it now holds both texts.`, 8e3);
  }
};
function rescue(s, text, why) {
  const reason = {
    gone: `Footnote ${s.label} is no longer in the note.`,
    refused: `Footnote ${s.label} was not changed, because Obsidian would not read this text as one footnote.`,
    failed: `Footnote ${s.label} could not be saved.`
  }[why];
  const copy = navigator.clipboard?.writeText(text) ?? Promise.reject(new Error("no clipboard"));
  copy.then(
    () => new import_obsidian4.Notice(`${reason} What you typed is on the clipboard.`, 15e3),
    () => new import_obsidian4.Notice(`${reason} What you typed:

${text}`, 0)
  );
}
function hidePreview(view) {
  for (const parent of [view, view.previewMode]) {
    const preview = parent?.hoverPopover;
    preview?.hide?.();
  }
}
var isEditing = (view) => view.getMode() === "source";
function mainEditor(view, note) {
  const dom = view.containerEl.querySelector(".markdown-source-view .cm-editor");
  const cm = dom && import_view3.EditorView.findFromDOM(dom);
  return cm?.state.doc.toString() === note ? cm : null;
}
function stop(e) {
  e.preventDefault();
  e.stopPropagation();
}
