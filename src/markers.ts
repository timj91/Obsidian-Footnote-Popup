import { EditorView } from "@codemirror/view";
import { editorLivePreviewField } from "obsidian";
import { referenceAt, sameLabel } from "./footnotes";

/** A footnote marker in a note, found under the mouse. */
export interface Marker {
	label: string;
	/** What was clicked. */
	el: HTMLElement;
	/** Tells this marker from another one of the same footnote. */
	place: string | HTMLElement;
	/** Where it is on screen now, or null when it isn't drawn. */
	spot: () => DOMRect | null;
}

const DRAWN = "sup.footnote-ref";
const TYPED = ".cm-footref, .cm-footref-label";
/** Whatever a version of Obsidian may turn a marker in a table into. */
const LIKE = "sup, [data-footref], [class*='footnote'], [class*='footref']";
/** Notes shown inside another note or a preview belong to a different file. */
const FOREIGN = ".markdown-embed, .internal-embed .markdown-preview-view, .hover-popover, .canvas-node, .footnote-popup";

/** A spot on screen, from a mouse or a finger. */
export interface Spot {
	target: EventTarget | null;
	clientX: number;
	clientY: number;
	/** How far from a marker a press still counts, in pixels: a marker is smaller than a fingertip. */
	reach?: number;
}

/** What a near miss may not take over. */
const TAKEN = "a, button, input, textarea, select, .clickable-icon, .footnote-popup";

export function markerAt(spot: Spot): Marker | null {
	const exact = markerOn(spot);
	const node = spot.target as Node | null;
	if (exact || !spot.reach || !node || !("nodeType" in node)) return exact;
	const el = node.nodeType === 1 ? (node as HTMLElement) : node.parentElement;
	const doc = el?.ownerDocument;
	if (!el || !doc?.elementFromPoint || el.closest(TAKEN)) return null;
	for (const far of [spot.reach / 2, spot.reach]) {
		// sideways first, because lines of text are close together
		for (const [x, y] of [[-1, 0], [1, 0], [0, -0.7], [0, 0.7], [-0.7, -0.5], [0.7, -0.5], [-0.7, 0.5], [0.7, 0.5]]) {
			const near = { clientX: spot.clientX + x * far, clientY: spot.clientY + y * far };
			const found = markerOn({ target: doc.elementFromPoint(near.clientX, near.clientY), ...near });
			if (found) return found;
		}
	}
	return null;
}

function markerOn(e: Spot): Marker | null {
	const node = e.target as Node | null;
	if (!node || !("nodeType" in node)) return null;
	const el = node.nodeType === 1 ? (node as HTMLElement) : node.parentElement;
	if (!el || el.closest(FOREIGN)) return null;

	const typed = el.closest<HTMLElement>(TYPED);
	// a table is drawn by Obsidian as one block, except the cell being typed in, which is an editor
	const cell = el.closest<HTMLElement>("td, th");
	const block = cell?.closest<HTMLElement>(".cm-table-widget, .cm-embed-block:not(.cm-callout)");
	const editor = el.closest<HTMLElement>(".cm-editor");
	if (cell && block && editor && !cell.contains(editor)) return inTable(el, cell, block, editor, e);
	if (typed) return inEditor(typed, cell);
	const drawn = el.closest<HTMLElement>(DRAWN);
	return drawn && inDrawing(drawn);
}

const rectOf = (el: HTMLElement) => () => (el.isConnected ? el.getBoundingClientRect() : null);

/** Reading view, and callouts while editing. */
function inDrawing(el: HTMLElement): Marker | null {
	const label = nameOn(el);
	return label ? { label, el, place: el, spot: rectOf(el) } : null;
}

/** The footnote's name where Obsidian wrote it on the marker. Footnotes inside the sentence are called "[inline0" and so on. */
function nameOn(el: HTMLElement): string | null {
	const from = el.closest("[data-footref]") ?? el.querySelector("[data-footref]");
	const name = from?.getAttribute("data-footref");
	return name && !name.startsWith("[inline") ? name : null;
}

/** Text in an editor: the note itself, or one cell of a table. */
function inEditor(el: HTMLElement, cell: HTMLElement | null): Marker | null {
	const dom = el.closest<HTMLElement>(".cm-editor");
	const cm = dom && EditorView.findFromDOM(dom);
	if (!cm) return null;
	// Source mode shows the plain text, and there a click should only place the cursor
	if (!el.closest(".is-live-preview") && cm.state.field(editorLivePreviewField, false) !== true) return null;
	const pos = cm.posAtDOM(el);
	const line = cm.state.doc.lineAt(pos);
	const ref = referenceAt(line.text, pos - line.from);
	if (!ref) return null;
	const at = line.from + ref.from;
	const spot = () => {
		if (el.isConnected) return el.getBoundingClientRect();
		// drawn anew, or scrolled out of the note and back
		if (!cm.dom.isConnected || at >= cm.state.doc.length) return null;
		const now = cm.state.doc.lineAt(at);
		if (!sameLabel(referenceAt(now.text, at - now.from)?.label ?? "", ref.label)) return null;
		try {
			const box = cm.coordsAtPos(at);
			return box && new DOMRect(box.left, box.top, 0, box.bottom - box.top);
		} catch {
			return null; // the note is just being drawn
		}
	};
	return { label: ref.label, el, place: `${cell ? "cell " : ""}${at}`, spot };
}

// ---- Tables ----------------------------------------------------------------

/**
 * Obsidian draws a table's cells one by one, and what a marker becomes there
 * differs by version: a real marker, some other element, or just its number as
 * text. So the name comes from the note's own text for that cell.
 */
function inTable(el: HTMLElement, cell: HTMLElement, block: HTMLElement, editor: HTMLElement, e: Spot): Marker | null {
	const cm = EditorView.findFromDOM(editor);
	const table = cell.closest("table");
	const row = cell.closest("tr");
	if (!cm || !table || !row) return null;
	const area = cell.querySelector<HTMLElement>(":scope > .table-cell-wrapper") ?? cell;
	const start = cm.posAtDOM(block);
	const r = Array.from(table.querySelectorAll("tr")).indexOf(row);
	const c = Array.from(row.children).filter((x) => x.matches("td, th")).indexOf(cell);
	const marker = (label: string, n: number, on: HTMLElement, spot: () => DOMRect | null): Marker => ({ label, el: on, spot, place: `table ${start} ${r} ${c} ${n}` });

	const all = Array.from(area.querySelectorAll<HTMLElement>(LIKE)).filter((x) => !x.parentElement?.closest(LIKE) || !area.contains(x.parentElement.closest(LIKE)));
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
		const n = all.length === marks.length ? all.indexOf(pressed) : only(marks.map((m, i) => (m.label !== null && sameLabel(m.label, shown) ? i : -1)).filter((i) => i >= 0));
		// one marker in the note's text, and something like one on screen
		const label = (marks[n] ?? (marks.length === 1 && !pressed.matches("sup:not([class])") ? marks[0] : null))?.label;
		return label ? marker(label, n, pressed, rectOf(pressed)) : null;
	}
	// just text: is the mouse on one of the numbers?
	for (const { n, range } of numbersIn(area, source, marks)) {
		const label = marks[n].label;
		const spot = () => (range.startContainer.isConnected ? range.getBoundingClientRect() : null);
		const box = spot();
		if (!label || !box) continue;
		const inside = e.clientX >= box.left - 3 && e.clientX <= box.right + 3 && e.clientY >= box.top - 3 && e.clientY <= box.bottom + 3;
		if (inside) return marker(label, n, area, spot);
	}
	return null;
}

const only = (found: number[]) => (found.length === 1 ? found[0] : -1);

/** What the note says in one cell; rows are counted as drawn, so without the line of dashes. */
export function cellSource(text: string, row: number, column: number): string | null {
	const rows: string[] = [];
	for (const line of text.split("\n", 2000)) {
		const s = line.replace(/^[\s>]*/, "").trimEnd();
		if (s === "") break;
		rows.push(s);
	}
	if (!rows[1] || !/^[|\s:-]+$/.test(rows[1])) return null;
	rows.splice(1, 1);
	const s = rows[row];
	if (s === undefined) return null;
	// "\|" is a line in the text, not the edge of a cell
	const cells = (s.replace(/^\|/, "") + "|").match(/(?:\\.|[^\\|])*\|/g) ?? [];
	return cells[column]?.slice(0, -1) ?? null;
}

interface Mark {
	/** Null for a footnote written inside the sentence, which has no text elsewhere. */
	label: string | null;
	from: number;
	to: number;
}

function marksIn(source: string): Mark[] {
	return Array.from(source.matchAll(/\^\[[^\]]*\]|\[\^([^\]\s]+)\]/g), (m) => ({ label: m[1] ?? null, from: m.index, to: m.index + m[0].length }));
}

/** Roughly what a piece of Markdown looks like once drawn. */
function drawnText(s: string): string {
	return s
		.replace(/!?\[\[(?:[^\]|]*\\?\|)?([^\]]*)\]\]/g, "$1")
		.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
		.replace(/\\(.)/g, "$1")
		.replace(/[*_~`=]/g, "");
}

const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Finds the numbers that stand for markers in a cell drawn as plain text, by the words in front of them. */
function numbersIn(area: HTMLElement, source: string, marks: Mark[]): { n: number; range: Range }[] {
	const doc = area.ownerDocument;
	const nodes: { node: Text; at: number }[] = [];
	let text = "";
	const walk = (el: Node) => {
		for (const child of Array.from(el.childNodes)) {
			if (child.nodeType === 3) {
				nodes.push({ node: child as Text, at: text.length });
				text += child.textContent ?? "";
			} else walk(child);
		}
	};
	walk(area);
	const out: { n: number; range: Range }[] = [];
	let done = 0;
	let last = 0;
	for (const [n, mark] of marks.entries()) {
		const words = drawnText(source.slice(last, mark.from)).trimStart();
		last = mark.to;
		const name = mark.label ? `\\[\\^${literal(mark.label)}\\]|${literal(mark.label)}|` : "";
		// as many of the words in front as can be found; Obsidian may draw some differently
		let found: RegExpExecArray | null = null;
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
