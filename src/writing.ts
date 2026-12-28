import { historyField, redo, redoDepth, undo, undoDepth } from "@codemirror/commands";
import { StateEffect, Transaction } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { App, Component, MarkdownFileInfo, MarkdownRenderer, TFile } from "obsidian";
import { difference } from "./footnotes";
import { History, wayOf } from "./history";

/** The part of a box that shows the footnote's text and takes the typing. */
export interface Writing {
	readonly text: string;
	/** Whether the text was last changed by Undo or Redo. */
	readonly undone: boolean;
	/** Shows a newer text of the same footnote. */
	replace(text: string): void;
	focus(): void;
	/** Puts ** or * around the selection, or takes it away. */
	toggle(mark: string): void;
	/** Undo (-1) or Redo (1), for the buttons on a screen without keys. */
	step(way: -1 | 1): void;
	/** The keyboard went elsewhere. */
	rest(): void;
	destroy(): void;
}

export interface WritingOptions {
	app: App;
	file: TFile;
	host: HTMLElement;
	text: string;
	/** What Undo goes on with after the last step of this box. */
	history: History;
	/** The text or its height may have changed. */
	onChange: () => void;
}

/** Obsidian's own editor where this version lets a plugin have one, otherwise drawn text that turns into a plain field. */
export function writingIn(options: WritingOptions): Writing {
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

// ---- Obsidian's own editor ---------------------------------------------------

/** The few parts of Obsidian's internals this file relies on. None of them are in its documentation. */
interface AppWithEmbeds {
	embedRegistry?: { embedByExtension?: { md?: (context: object, file: null, subpath: string) => Embed } };
}
interface Embed extends Component {
	editable: boolean;
	editMode?: object;
	showEditor(): void;
}
interface Internal extends Component {
	cm: EditorView;
	editor: unknown;
	set(text: string): void;
}
type InternalClass = new (app: App, host: HTMLElement, owner: object) => Internal;

const known = new WeakMap<App, InternalClass | null>();

/**
 * Obsidian has no official way to put its editor in a box. This one, found by
 * plugin makers and used by Better Footnote among others, asks for an embedded
 * note and takes the kind of editor from it. Null when any step is missing.
 */
function liveEditor(app: App, host: HTMLElement): InternalClass | null {
	const before = known.get(app);
	if (before !== undefined) return before;
	let found: InternalClass | null = null;
	let embed: Embed | null = null;
	const active = app.workspace.activeEditor;
	try {
		const make = (app as AppWithEmbeds).embedRegistry?.embedByExtension?.md;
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
		// it was only borrowed
	}
	const giveBack = () => {
		const now: (object & { editMode?: object }) | null = app.workspace.activeEditor;
		if (now && now !== active && (now === embed || now.editMode === embed?.editMode)) app.workspace.activeEditor = active;
	};
	if (app.workspace.activeEditor !== active) app.workspace.activeEditor = active;
	for (const ms of [0, 60, 180]) window.setTimeout(giveBack, ms);
	known.set(app, found);
	return found;
}

/** The general editor that the one of an embedded note builds on. */
function kindOf(editor: object | undefined): InternalClass | null {
	if (!editor) return null;
	const own = Object.getPrototypeOf(editor) as object;
	const general = Object.getPrototypeOf(own) as (Partial<Internal> & { constructor?: unknown }) | null;
	return typeof general?.set === "function" && typeof general.constructor === "function" ? (general.constructor as InternalClass) : null;
}

class LiveWriting implements Writing {
	private readonly inner: Internal;
	private readonly owner: MarkdownFileInfo;
	private readonly watch: number;
	/** How many steps the editor itself had when the box opened, or when it last went to another text. */
	private loaded = 0;
	/** The text the box opened with, or last went to. */
	private base: string;
	/** What the box held before Undo began, for Redo. */
	private furthest: string | null = null;
	undone = false;
	/** Whether what the editor could redo belongs to a text the box has left. */
	private stale = false;
	private gone = false;

	constructor(private readonly options: WritingOptions, Live: InternalClass) {
		const { app, file, host, text } = options;
		const own = () => (this.gone ? null : file);
		let inner: Internal | null = null;
		// what the editor takes for the note it is part of
		const owner = {
			app,
			scroll: 0,
			editMode: null as Internal | null,
			hoverPopover: null,
			showSearch() {},
			toggleMode() {},
			onMarkdownScroll() {},
			getMode: () => "source",
			get editor() { return inner?.editor; },
			get file() { return own(); },
			get path() { return own()?.path ?? ""; },
		};
		this.owner = owner as unknown as MarkdownFileInfo;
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
				effects: StateEffect.appendConfig.of(EditorView.updateListener.of((update) => {
					this.release();
					for (const tr of update.transactions) {
						if (!tr.docChanged || tr.annotation(Transaction.addToHistory) === false) continue;
						const now = tr.isUserEvent("undo") || tr.isUserEvent("redo");
						if (now && !this.undone) this.furthest = tr.startState.doc.toString();
						if (!now) {
							this.furthest = null;
							this.stale = false;
						}
						this.undone = now;
					}
					if (!this.gone && (update.docChanged || update.geometryChanged)) options.onChange();
				})),
			});
			this.loaded = undoDepth(inner.cm.state);
			const go = (e: Event, way: -1 | 1 | 0) => {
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

	get text(): string {
		return this.inner.cm.state.doc.toString();
	}

	replace(text: string): void {
		const change = difference(this.text, text);
		if (!change) return;
		this.base = text;
		// not a step of the person's own, so Undo leaves it alone
		this.inner.cm.dispatch({ changes: change, annotations: Transaction.addToHistory.of(false) });
	}

	focus(): void {
		this.inner.cm.focus();
		this.releaseSoon();
	}

	toggle(mark: string): void {
		const { main } = this.inner.cm.state.selection;
		const { from, to, insert, start, end } = wrap(this.text, main.from, main.to, mark);
		this.inner.cm.dispatch({ changes: { from, to, insert }, selection: { anchor: start, head: end }, userEvent: "input" });
	}

	rest(): void {
		this.release();
	}

	destroy(): void {
		this.destroyInner(this.inner);
	}

	private get reachable(): boolean {
		return this.inner.cm.state.field(historyField, false) !== undefined;
	}

	/** Whether the editor counts its steps out of reach. It then does them itself, up to where the box started. */
	private leaveToEditor(way: -1 | 1): boolean {
		if (this.reachable) return false;
		return way < 0 ? this.text !== this.base : this.undone && !this.stale;
	}

	/** Undo and Redo: through the typing in this box, and beyond it through earlier boxes of the same footnote. */
	step(way: -1 | 1): void {
		const { cm } = this.inner;
		const { history } = this.options;
		// never past the text the box opened with, because before that the editor was empty
		if (way < 0 && undoDepth(cm.state) > this.loaded) return void undo(cm);
		if (way > 0 && !this.stale && redoDepth(cm.state) > 0) return void redo(cm);
		const from = this.text;
		const undoneHere = !this.stale && (this.reachable ? redoDepth(cm.state) > 0 : this.undone);
		if (way < 0 && undoneHere && this.furthest !== null) history.keep(from, this.furthest);
		let text: string | null;
		if (this.leaveToEditor(way)) {
			// a button can't press the editor's own keys, so all typing in this box counts as one step
			if (way < 0) history.keep(this.base, from);
			else if (this.furthest !== null) history.keep(from, this.furthest);
			text = way < 0 ? this.base : history.step(from, way);
		} else text = history.step(from, way);
		if (text === null) return;
		this.replace(text);
		const change = difference(from, text);
		if (change) cm.dispatch({ selection: { anchor: change.from + change.insert.length }, scrollIntoView: true });
		this.loaded = undoDepth(cm.state);
		this.base = text;
		this.stale = true;
		this.undone = true;
	}

	/**
	 * With the cursor in it, the editor presents itself to all of Obsidian as
	 * the open note. Anything that then saves "the open note" would write one
	 * footnote over the whole file, so that claim is taken back at once, always.
	 */
	private release(): void {
		const { workspace } = this.options.app;
		if (workspace.activeEditor === this.owner) workspace.activeEditor = null;
	}

	private releaseSoon(): void {
		this.release();
		for (const ms of [0, 60, 180]) window.setTimeout(() => this.release(), ms);
	}

	private destroyInner(inner: Internal | null): void {
		window.clearInterval(this.watch);
		this.releaseSoon();
		try {
			inner?.unload();
		} catch (error) {
			console.warn("Footnote Popup: the editor did not close cleanly", error);
		}
		// whoever still holds on to it finds no file to write to
		this.gone = true;
	}
}

// ---- Without it --------------------------------------------------------------

/** The text as Obsidian draws it; a click turns it into a plain field, and leaving the box turns it back. */
class PlainWriting implements Writing {
	private readonly field: HTMLTextAreaElement;
	private readonly view: HTMLElement;
	private drawing: Component | null = null;
	/** The text the field started from; its own Undo goes no further back. */
	private base: string;
	undone = false;
	/** Whether the last Undo or Redo went to a text from an earlier box. */
	private stepped = false;

	constructor(private readonly options: WritingOptions) {
		const { host, text } = options;
		const doc = host.ownerDocument;
		this.field = doc.createElement("textarea");
		this.field.className = "footnote-popup-field";
		this.field.placeholder = "Write the footnote…";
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
			// the field does its own steps, until it is back where it started
			if (way === 0 || (!this.field.hidden && (this.text !== this.base || (way > 0 && this.undone && !this.stepped)))) return;
			e.preventDefault();
			e.stopPropagation();
			this.step(way);
		}, true);
		this.view = doc.createElement("div");
		this.view.className = "footnote-popup-view markdown-rendered";
		this.view.tabIndex = 0;
		this.view.addEventListener("click", (e) => {
			const link = (e.target as HTMLElement).closest<HTMLAnchorElement>("a");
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

	get text(): string {
		return this.field.value;
	}

	replace(text: string): void {
		const at = Math.min(this.field.selectionStart, text.length);
		this.field.value = this.base = text;
		this.field.setSelectionRange(at, at);
		if (!this.view.hidden) this.draw();
		else this.changed();
	}

	focus(): void {
		(this.view.hidden ? this.field : this.view).focus({ preventScroll: true });
		this.changed();
	}

	toggle(mark: string): void {
		if (this.field.hidden) return;
		const { from, to, insert, start, end } = wrap(this.text, this.field.selectionStart, this.field.selectionEnd, mark);
		this.field.setRangeText(insert, from, to);
		this.field.setSelectionRange(start, end);
		this.changed();
	}

	step(way: -1 | 1): void {
		const { history } = this.options;
		const from = this.text;
		const typed = way < 0 && from !== this.base;
		if (typed) history.keep(this.base, from);
		const next = typed ? this.base : history.step(from, way);
		if (next === null) return;
		this.replace(next);
		this.undone = this.stepped = true;
	}

	rest(): void {
		if (this.view.hidden && this.text.trim()) this.draw();
	}

	destroy(): void {
		this.drawing?.unload();
	}

	private write(): void {
		this.view.hidden = true;
		this.field.hidden = false;
		this.field.focus({ preventScroll: true });
		this.field.setSelectionRange(this.text.length, this.text.length);
		this.changed();
	}

	private draw(): void {
		this.drawing?.unload();
		const drawing = (this.drawing = new Component());
		drawing.load();
		this.view.replaceChildren();
		this.view.hidden = false;
		this.field.hidden = true;
		const { app, file } = this.options;
		MarkdownRenderer.render(app, this.text, this.view, file.path, drawing).then(
			() => this.changed(),
			() => { if (this.drawing === drawing) this.write(); },
		);
		this.changed();
	}

	private changed(): void {
		if (!this.field.hidden) {
			this.field.style.removeProperty("height");
			this.field.style.height = `${this.field.scrollHeight}px`;
		}
		this.options.onChange();
	}
}

/** What to change to put a mark around a selection, or to take it off, and what is selected afterwards. */
export function wrap(text: string, a: number, b: number, mark: string): { from: number; to: number; insert: string; start: number; end: number } {
	const size = mark.length;
	const chosen = text.slice(a, b);
	// the stars around a word: 1 is italic, 2 is bold, 3 is both
	const stars = Math.min(/\**$/.exec(text.slice(0, a))![0].length, /^\**/.exec(text.slice(b))![0].length);
	const on = size === 1 ? stars === 1 || stars >= 3 : stars >= 2;
	return on
		? { from: a - size, to: b + size, insert: chosen, start: a - size, end: b - size }
		: { from: a, to: b, insert: mark + chosen + mark, start: a + size, end: b + size };
}
