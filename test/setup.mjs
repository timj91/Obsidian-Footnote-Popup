import assert from "node:assert/strict"; import { JSDOM } from "jsdom";
export const dom = new JSDOM("<!doctype html><body></body>", { pretendToBeVisual: true });
export const w = dom.window;
for (const k of ["document", "HTMLElement", "Node", "Element", "MutationObserver", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame", "Event", "MouseEvent", "KeyboardEvent", "DOMParser", "Text", "Range", "Window"]) globalThis[k] = typeof w[k] === "function" && !/^[A-Z]/.test(k) ? w[k].bind(w) : w[k];
globalThis.window = w; Object.defineProperty(globalThis, "navigator", { value: { clipboard: { text: null, async writeText(t) { this.text = t; } }, userAgent: "x", platform: "MacIntel", vendor: "" }, configurable: true });
const rect = { left: 100, top: 100, bottom: 120, right: 110, width: 10, height: 20 };
globalThis.DOMRect = class { constructor(x, y, a, b) { Object.assign(this, { left: x, top: y, right: x + a, bottom: y + b, width: a, height: b }); } };
w.Range.prototype.getClientRects = () => [rect]; /** Text in a table counts 10 pixels to a letter. */
w.Range.prototype.getBoundingClientRect = function () { return this.startContainer.parentElement?.closest("td, th") ? new DOMRect(this.startOffset * 10, 100, (this.endOffset - this.startOffset) * 10, 20) : rect; };
const { default: FootnotePopup, fake } = await import(process.env.BUNDLE ?? "../out/bundle.mjs");
export const { makeApp, TFile, MarkdownView, notices, table, MarkdownRenderer, Platform } = fake;
export const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));

import { after } from "node:test";
let open = null;
/** An open box keeps a timer going, which would keep the tests from ending. */
const finish = () => { open?.onunload(); open?.offs.forEach((off) => off()); open = null; };
after(finish);
export function setup(text, { mode = "source", live = true, tweak = setup.tweak } = {}) {
	finish(); document.body.innerHTML = ""; notices.length = 0; navigator.clipboard.text = null;
	const app = makeApp(); const file = new TFile("note.md"); app.vault.files.set(file, text);
	tweak?.(app); const view = new MarkdownView(app, file, mode, live); const plugin = new FootnotePopup(app); plugin.onload(); open = plugin;
	app.workspace.activeEditor = view;
	const boxes = () => [...document.querySelectorAll(".footnote-popup")];
	const named = (l) => boxes().find((b) => b.querySelector(".footnote-popup-name").textContent === `Footnote ${l}`);
	/** The text in a box, whichever kind of editor it has. */
	const wrapBox = (b) => { const f = b.querySelector("textarea"); const i = app.inner.find((x) => b.contains(x.cm.dom)); return { el: b, cm: i?.cm, focusEl: f ? (f.hidden ? b.querySelector(".footnote-popup-view") : f) : i.cm.contentDOM, get value() { return f ? f.value : i.cm.state.doc.toString(); }, set value(s) { if (f) { f.value = s; f.dispatchEvent(new w.Event("input", { bubbles: true })); } else i.cm.dispatch({ changes: { from: 0, to: i.cm.state.doc.length, insert: s }, userEvent: "input" }); } }; };
	const box = (l) => { const b = l ? named(l) : boxes().find((x) => x.contains(document.activeElement)) ?? boxes().at(-1); return b ? wrapBox(b) : null; };
	const press = (el, o = {}) => { assert.ok(el, "element to press"); const res = {};
		for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) { const e = new w.MouseEvent(t, { bubbles: true, cancelable: true, button: 0, ...o }); el.dispatchEvent(e); res[t] = e.defaultPrevented; } return res; };
	const markers = (l) => [...view.containerEl.querySelectorAll(".cm-footref-label")].filter((e) => e.textContent === l);
	const drawn = (l) => [...view.containerEl.querySelectorAll(`[data-footref="${l}"]`)];
	const type = (s, l) => { box(l).value = s; };
	const key = (k, o = {}) => box().focusEl.dispatchEvent(new w.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...o }));
	const away = () => press(document.body);
	const note = () => view.editor.getValue(); const disk = () => app.vault.files.get(file);
	return { app, file, view, plugin, box, boxes, named, press, markers, drawn, type, key, away, note, disk };
}
export const rectangle = rect;
export const N = "Alpha[^1] and beta[^2], again[^1].\n\n[^1]: one\n[^2]: two\n    more\n\n    last";
