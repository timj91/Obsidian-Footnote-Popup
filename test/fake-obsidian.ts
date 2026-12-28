// Stands in for the Obsidian app in tests: real CodeMirror editors, a file system in memory.
import { StateField, EditorState } from "@codemirror/state";
import { EditorView, Decoration, WidgetType, keymap } from "@codemirror/view";
import { history, historyKeymap, undo } from "@codemirror/commands";

export const notices: string[] = [];
export class Notice { constructor(public message: string) { notices.push(message); } }
export const setIcon = () => {};
export const Platform = { isMobile: false };
export class TFile { constructor(public path: string) {} }
export const editorLivePreviewField = StateField.define<boolean>({ create: () => true, update: (v) => v });

class Events {
	private on_: Record<string, ((...a: any[]) => void)[]> = {};
	on(name: string, f: (...a: any[]) => void) { (this.on_[name] ??= []).push(f); return { name, f }; }
	trigger(name: string, ...a: any[]) { for (const f of this.on_[name] ?? []) f(...a); }
}
export class Vault extends Events {
	files = new Map<TFile, string>(); writes = 0;
	async read(f: TFile) { if (!this.files.has(f)) throw new Error("no file"); return this.files.get(f)!; }
	cachedRead(f: TFile) { return this.read(f); }
	async modify(f: TFile, s: string) { this.files.set(f, s); this.writes++; this.trigger("modify", f); }
	async process(f: TFile, fn: (s: string) => string) {
		const was = await this.read(f); const now = fn(was);
		if (now !== was) await this.modify(f, now); return now;
	}
}
export class Editor {
	constructor(public cm: EditorView) {}
	getValue() { return this.cm.state.doc.toString(); }
	getLine(n: number) { return this.cm.state.doc.line(n + 1).text; }
	getCursor() { return this.offsetToPos(this.cm.state.selection.main.head); }
	offsetToPos(o: number) { const l = this.cm.state.doc.lineAt(o); return { line: l.number - 1, ch: o - l.from }; }
	posToOffset(p: any) { return this.cm.state.doc.line(p.line + 1).from + p.ch; }
	replaceRange(insert: string, a: any, b: any) { this.cm.dispatch({ changes: { from: this.posToOffset(a), to: this.posToOffset(b), insert } }); }
	focus() { this.cm.focus(); }
	undo() { undo(this.cm); }
}
export class Component {
	kids: Component[] = []; loaded = false;
	load() { this.loaded = true; } unload() { this.loaded = false; this.onunload(); for (const k of this.kids) k.unload(); }
	onunload() {} addChild(k: any) { this.kids.push(k); k.load(); return k; }
}
export const MarkdownRenderer = { fail: false, async render(_app: any, text: string, el: HTMLElement) { if (MarkdownRenderer.fail) throw new Error("no"); el.innerHTML = "<p>" + text.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\[\[(.+?)\]\]/g, '<a class="internal-link" data-href="$1" href="$1">$1</a>') + "</p>"; } };
export class Scope { keys: any[] = []; constructor(public parent?: any) {} register(mods: string[], key: string, f: any) { this.keys.push({ mods, key, f }); } }
/** Obsidian's internal editor: takes the focus claim of the whole app for its owner, at once and a moment later. */
class InnerEditor extends Component {
	cm: EditorView; editor = { inner: true };
	constructor(public app: any, host: HTMLElement, public owner: any) {
		super();
		const box = document.createElement("div"); box.className = "markdown-source-view is-live-preview"; host.append(box);
		this.cm = new EditorView({ parent: box, state: this.state("") });
		this.cm.contentDOM.tabIndex = 0;
		this.cm.contentDOM.addEventListener("focus", () => { app.workspace.activeEditor = this.owner; app.claims++; setTimeout(() => { app.workspace.activeEditor = this.owner; app.claims++; }, 30); });
		app.inner.push(this);
	}
	state(doc: string) { return EditorState.create({ doc, extensions: [history(), keymap.of(historyKeymap), EditorView.contentAttributes.of({ tabindex: "0" }), EditorView.updateListener.of((u) => { if (u.docChanged) this.app.workspace.trigger("editor-change", this.editor, this.owner); })] }); }
	set(text: string, clear?: boolean) { if (this.app.badSet) throw new Error("changed"); if (clear && !this.app.ignoresClear) this.cm.setState(this.state(text)); else this.cm.dispatch({ changes: { from: 0, to: this.cm.state.doc.length, insert: text } }); }
	onunload() { this.cm.destroy(); }
}
class EmbedEditor extends InnerEditor {}
function embedRegistry(app: any) { return { embedByExtension: { md: (ctx: any) => { const e: any = new Component(); e.showEditor = () => { e.editMode = new EmbedEditor(app, ctx.containerEl, {}); app.inner.pop(); app.workspace.activeEditor = {}; }; return e; } } }; }
class Html extends WidgetType {
	constructor(public html: string) { super(); }
	eq(o: Html) { return o.html === this.html; }
	toDOM() { const d = document.createElement("div"); d.className = "cm-embed-block"; d.innerHTML = this.html; return d; }
}
const sup = (label: string, shown: string) =>
	`<sup class="footnote-ref" data-footnote-id="fnref-${shown}-x"><a class="footnote-link" href="#fn-${shown}-x" data-footref="${label}">${shown}</a></sup>`;
const render = (text: string) => { let n = 0; const seen: string[] = []; let inl = 0;
	return text.replace(/\^\[[^\]]*\]|\[\^([^\]\s]+)\](?!:)/g, (m, l) => { if (!l) return sup(`[inline${inl++}`, String(++n)); if (!seen.includes(l)) { seen.push(l); n++; } return sup(l.toLowerCase(), String(seen.indexOf(l) + 1)); }); };
/** How a cell of a table shows a marker: versions of Obsidian differ, and what 1.16 does isn't known. */
export const table = { style: "sup" as "sup" | "bare" | "text" | "span" | "number" };
const plainMd = (t: string) => t.replace(/\*\*(.+?)\*\*/g, "$1").replace(/\\\|/g, "|").replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1");
const inCell = (src: string) => { let n = 0; return plainMd(table.style === "sup" ? render(src) : src.replace(/\^\[[^\]]*\]|\[\^([^\]\s]+)\]/g, (_m, l) => { n++; const shown = l ?? "*";
	return { bare: `<sup class="footnote-ref"><a>[${n}]</a></sup>`, text: shown, number: String(n), span: `<span class="cm-footref">${shown}</span>` }[table.style as "bare"]; })); };
/** A table: a block with drawn cells. A press on a cell puts an editor in it, on pointerdown, as the real one may do. */
class Table extends WidgetType {
	constructor(public text: string) { super(); }
	eq(o: Table) { return o.text === this.text; }
	ignoreEvent() { return true; }
	toDOM() {
		const d = document.createElement("div"); d.className = "cm-embed-block cm-table-widget"; const rows = this.text.split("\n"); rows.splice(1, 1);
		const cells = rows.map((r) => r.replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim()));
		const tr = (r: string[], tag: string) => `<tr>${r.map((c) => `<${tag}><div class="table-cell-wrapper">${inCell(c)}</div></${tag}>`).join("")}</tr>`;
		d.innerHTML = `<table><thead>${tr(cells[0], "th")}</thead><tbody>${cells.slice(1).map((r) => tr(r, "td")).join("")}</tbody></table>`;
		d.querySelectorAll("tr").forEach((row, r) => row.querySelectorAll<HTMLElement>("th, td").forEach((cell, c) => cell.addEventListener("pointerdown", () => {
			if (cell.querySelector(".cm-editor")) return;
			const wrap = document.createElement("div"); wrap.className = "table-cell-wrapper"; cell.append(wrap);
			const f = StateField.define<any>({ create: decorations, update: (_v, t) => decorations(t.state), provide: (x) => EditorView.decorations.from(x) });
			new EditorView({ parent: wrap, state: EditorState.create({ doc: cells[r][c], extensions: [f] }) });
		})));
		return d;
	}
}
/** Draws markers the way Obsidian 1.16 does, and callouts and tables as blocks of their own. */
function decorations(state: EditorState) {
	const out: any[] = []; const doc = state.doc;
	for (let i = 1; i <= doc.lines; i++) {
		const l = doc.line(i);
		if (/^(> \[!|\|)/.test(l.text)) {
			let j = i; const first = l.text[0];
			while (j < doc.lines && doc.line(j + 1).text.startsWith(first)) j++;
			const text = doc.sliceString(l.from, doc.line(j).to);
			out.push(Decoration.replace({ widget: first === "|" ? new Table(text) : new Html(render(text)), block: true }).range(l.from, doc.line(j).to)); i = j; continue;
		}
		for (const m of l.text.matchAll(/\[\^([^\]\s]+)\]/g)) {
			const at = l.from + m.index!;
			out.push(Decoration.mark({ class: "cm-footref cm-formatting" }).range(at, at + 2));
			out.push(Decoration.mark({ class: "cm-footref" }).range(at + 2, at + 2 + m[1].length));
			out.push(Decoration.mark({ class: "cm-footref-label is-collapsed" }).range(at + 2, at + 2 + m[1].length));
			out.push(Decoration.mark({ class: "cm-footref cm-formatting" }).range(at + 2 + m[1].length, at + m[0].length));
		}
	}
	return Decoration.set(out, true);
}
export class MarkdownView {
	file: TFile | null; containerEl = document.createElement("div"); mode: "source" | "preview"; editor: Editor; data: string;
	constructor(public app: any, file: TFile, mode: "source" | "preview", live = true) {
		this.file = file; this.mode = mode; this.data = app.vault.files.get(file).replace(/\r\n/g, "\n");
		this.containerEl.className = "workspace-leaf-content"; document.body.append(this.containerEl);
		const src = document.createElement("div"); src.className = "markdown-source-view" + (live ? " is-live-preview" : ""); this.containerEl.append(src);
		const field = StateField.define<any>({ create: decorations, update: (_v, tr) => decorations(tr.state), provide: (f) => EditorView.decorations.from(f) });
		this.editor = new Editor(new EditorView({ parent: src, state: EditorState.create({ doc: this.data, extensions: [
			history(), editorLivePreviewField.init(() => live), field,
			EditorView.updateListener.of((u) => { if (u.docChanged) { this.data = this.editor.getValue(); app.workspace.trigger("editor-change", this.editor, this); } }),
		] }) }));
		if (mode === "preview") { src.remove(); this.drawReading(); app.vault.on("modify", (f: TFile) => { if (f === this.file) { this.data = app.vault.files.get(f); this.drawReading(); } }); }
		app.leaves.push({ view: this });
	}
	drawReading() { this.containerEl.innerHTML = `<div class="markdown-preview-view">${render(this.data)}</div>`; }
	getMode() { return this.mode; }
	getViewData() { return this.data; }
	async save() { await this.app.vault.modify(this.file, this.data); }
}
export class Plugin {
	commands: any[] = []; offs: (() => void)[] = [];
	constructor(public app: any) {}
	registerDomEvent(el: any, type: string, f: any, o: any) { el.addEventListener(type, f, o); this.offs.push(() => el.removeEventListener(type, f, o)); }
	registerEvent() {}
	register(f: () => void) { this.offs.push(f); }
	addCommand(c: any) { this.commands.push(c); }
}
export function makeApp() {
	const leaves: any[] = [];
	const app: any = { vault: new Vault(), leaves, inner: [], claims: 0, scope: new Scope(), scopes: [], opened: [] };
	app.keymap = { pushScope: (s: any) => app.scopes.push(s), popScope: (s: any) => { app.scopes = app.scopes.filter((x: any) => x !== s); } };
	app.workspace = Object.assign(new Events(), { activeEditor: null as any, getLeavesOfType: () => leaves, containerEl: document.body, iterateAllLeaves: (f: any) => leaves.forEach(f), getActiveViewOfType: () => leaves[0]?.view ?? null, openLinkText: async (l: string) => { app.opened.push(l); } });
	app.embedRegistry = embedRegistry(app);
	return app;
}
