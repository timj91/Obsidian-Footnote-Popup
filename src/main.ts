import { EditorView } from "@codemirror/view";
import { Editor, MarkdownView, Notice, Platform, Plugin, Scope, TFile } from "obsidian";
import { applyEdit, difference, lookUp, referenceAt, sameLabel } from "./footnotes";
import { History } from "./history";
import { Marker, markerAt, Spot } from "./markers";
import { KEYBOARD, Popup } from "./popup";
import { writingIn } from "./writing";

/** One open box, and what it needs to know to save. */
interface Session {
	popup: Popup;
	view: MarkdownView;
	file: TFile;
	label: string;
	/** The footnote's text as last read from the note, or null when it has none yet. */
	before: string | null;
	/** Whether the note was being edited, rather than read, when the box opened. */
	editing: boolean;
	/** The marker it was opened from, when that was a click. */
	marker: Marker | null;
}

interface Hit {
	view: MarkdownView;
	marker: Marker;
}

/** Parts of Obsidian that lie over the note, and can belong to an open box. */
const OVER = ".footnote-popup, .suggestion-container, .menu, .modal-container, .prompt, .popover, .notice";

/** How near a marker a finger has to come, how far it may slide, and how long it may stay, to count as a tap. */
const REACH = 10;
const SLIDE = 10;
const LONG = 700;

export default class FootnotePopupPlugin extends Plugin {
	/** The open boxes; the one used last comes last. */
	private boxes: Session[] = [];
	/** The marker under a press that has begun. */
	private pressing: Hit | null = null;
	/** Whether the press going on now was on a marker, and has done its work. */
	private pressed = false;
	/** A finger on the screen that may turn out to be a tap. */
	private touch: { hit: Hit | null; target: Node | null; x: number; y: number; at: number } | null = null;
	private tappedAt = 0;
	/** The height of the keyboard on screen, and that of the window without it. */
	private keyboard = { height: 0, full: 0 };
	/** Per note and footnote, so that Undo goes on when a box is opened again. */
	private histories = new WeakMap<TFile, Map<string, History>>();
	/** Obsidian's shortcuts while the cursor is in a box. */
	private keys: Scope | null = null;
	/** Saves that write to the file run one after the other. */
	private saving: Promise<void> = Promise.resolve();

	onload(): void {
		// the main window, and any window of its own a note was in when the plugin was switched on
		const { workspace } = this.app;
		const windows = new Set([workspace.containerEl.ownerDocument]);
		workspace.iterateAllLeaves((leaf) => { windows.add(leaf.view.containerEl.ownerDocument); });
		for (const doc of windows) this.listen(doc);
		if (Platform.isMobile) this.listenToKeyboard(window);
		this.registerEvent(this.app.workspace.on("window-open", (win) => this.listen(win.doc)));

		this.addCommand({
			id: "open-at-cursor",
			name: "Open footnote at cursor",
			editorCallback: (editor, ctx) => {
				if (ctx instanceof MarkdownView) this.openAtCursor(editor, ctx);
			},
		});

		// a box belongs to one note in one tab: when that goes, the box saves and goes too
		const check = () => {
			for (const s of [...this.boxes]) {
				if (s.view.file !== s.file || !s.view.containerEl.isConnected || isEditing(s.view) !== s.editing) this.close(s, false);
			}
		};
		this.registerEvent(this.app.workspace.on("file-open", check));
		this.registerEvent(this.app.workspace.on("active-leaf-change", check));
		this.registerEvent(this.app.workspace.on("layout-change", check));

		// the note can change while a box is open: another box or pane, a sync, another plugin
		const changed = (file: TFile, onDisk: boolean) => {
			for (const s of [...this.boxes]) {
				if (s.file !== file) continue;
				if (s.editing && s.view.file === file) this.refresh(s, s.view.editor.getValue());
				else if (!s.editing && onDisk) void this.refreshFromFile(s);
			}
		};
		this.registerEvent(
			this.app.workspace.on("editor-change", (_editor, info) => {
				// the editor inside a box reports here too, and isn't the note
				if (info instanceof MarkdownView && info.file) changed(info.file, false);
			}),
		);
		this.registerEvent(this.app.vault.on("modify", (file) => { if (file instanceof TFile) changed(file, true); }));
		this.registerEvent(
			this.app.workspace.on("quit", (tasks) => {
				const were = [...this.boxes];
				this.closeAll();
				tasks.addPromise(this.saving);
				for (const view of new Set(were.filter((s) => s.editing && s.view.file === s.file).map((s) => s.view))) tasks.addPromise(view.save());
			}),
		);
	}

	onunload(): void {
		this.closeAll();
	}

	// ---- Clicks ----------------------------------------------------------

	private listen(doc: Document): void {
		// before Obsidian sees them, so that a press doesn't also jump, move the cursor or start typing in a table
		const first = { capture: true };
		this.listenToFingers(doc);
		this.registerDomEvent(doc, "pointerdown", (e) => {
			if (e.pointerType === "touch" || e.pointerType === "pen") {
				// may be the start of a scroll: the touch tells, further on
				if (this.hit(e, REACH)) e.stopPropagation();
				return;
			}
			this.pressed = false;
			this.pressing = this.hit(e);
			if (this.pressing) e.stopPropagation();
			else this.pressedOutside(e.target as Node | null);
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
		for (const type of ["pointerup", "mouseup"] as const) {
			this.registerDomEvent(doc, type, (e) => {
				if (this.pressed) e.stopPropagation();
			}, first);
		}
		this.registerDomEvent(doc, "click", (e) => {
			if (this.afterTap(e)) return;
			const done = this.pressed;
			this.pressed = false;
			// a click without a press comes from a keyboard or a screen reader
			const hit = done ? null : this.hit(e);
			if (!done && !hit) return;
			stop(e);
			if (hit) this.press(hit);
		}, first);
		this.registerDomEvent(doc, "focusin", () => {
			const last = this.boxes[this.boxes.length - 1];
			if (this.keys && last && !this.boxes.some((o) => o.popup.hasFocus)) this.leave(last);
		}, first);
		// Obsidian's own preview would cover the box
		this.registerDomEvent(doc, "mouseover", (e) => {
			if (this.boxes.length > 0 && markerAt(e)) e.stopPropagation();
		}, first);
	}

	/** Taps are worked out from the touch itself, so that a scroll that starts on a marker or beside a box does nothing. */
	private listenToFingers(doc: Document): void {
		this.registerDomEvent(doc, "touchstart", (e) => {
			this.touch = null;
			this.tappedAt = 0;
			const finger = e.touches[0];
			if (e.touches.length !== 1 || !finger) return;
			const { target, clientX: x, clientY: y } = finger;
			const hit = this.hit({ target, clientX: x, clientY: y, button: 0, metaKey: e.metaKey, ctrlKey: e.ctrlKey, altKey: e.altKey, shiftKey: e.shiftKey }, REACH);
			this.touch = { hit, target: target as Node, x, y, at: Date.now() };
			if (!hit) return;
			e.stopPropagation();
			// where the text can be typed in, the system would put the cursor there before the finger is up
			if (isEditing(hit.view) && e.cancelable) e.preventDefault();
		}, { capture: true, passive: false });
		this.registerDomEvent(doc, "touchmove", (e) => {
			const finger = e.touches[0];
			if (this.touch && finger && Math.hypot(finger.clientX - this.touch.x, finger.clientY - this.touch.y) > SLIDE) this.touch = null;
		}, { capture: true, passive: true });
		this.registerDomEvent(doc, "touchcancel", () => { this.touch = null; }, { capture: true });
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
	private afterTap(e: MouseEvent): boolean {
		if (Date.now() - this.tappedAt > 800 || (e.target as Element | null)?.closest?.(".footnote-popup")) return false;
		stop(e);
		return true;
	}

	/** The keyboard on screen: some systems shrink the window for it, others only say how high it is. */
	private listenToKeyboard(win: Window): void {
		this.keyboard = { height: 0, full: win.innerHeight };
		for (const type of KEYBOARD) {
			const run = (e: Event) => {
				this.keyboard.height = type.endsWith("Show") ? Number((e as { keyboardHeight?: number }).keyboardHeight ?? 0) : 0;
			};
			win.addEventListener(type, run, true);
			this.register(() => win.removeEventListener(type, run, true));
		}
		// turned, or put beside another app
		this.registerDomEvent(win, "resize", () => {
			if (this.keyboard.height === 0) this.keyboard.full = win.innerHeight;
		}, { capture: true });
	}

	/** The lowest line on screen that keyboard and toolbar leave free. */
	private free(doc: Document): number {
		if (!Platform.isMobile) return Infinity;
		const { height, full } = this.keyboard;
		const bar = doc.querySelector(".mobile-toolbar")?.getBoundingClientRect();
		const above = bar && bar.height > 0 && bar.top > 200 ? bar.top : Infinity;
		return Math.min(height > 0 ? full - height : Infinity, above);
	}

	/** The footnote marker under a plain click or tap, if it is one this plugin handles. */
	private hit(e: Spot & Pick<MouseEvent, "button" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">, reach = 0): Hit | null {
		if (e.button !== 0 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return null;
		const marker = markerAt({ target: e.target, clientX: e.clientX, clientY: e.clientY, reach });
		if (!marker) return null;
		const view = this.viewOf(marker.el);
		return view?.file ? { marker, view } : null;
	}

	private viewOf(el: HTMLElement): MarkdownView | null {
		for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
			const { view } = leaf;
			if (view instanceof MarkdownView && view.containerEl.contains(el)) return view;
		}
		return null;
	}

	/** A marker works like a switch: it opens its box, and closes it when pressed again. */
	private press({ view, marker }: Hit): void {
		const own = this.boxes.find((s) => s.view === view && s.marker && (s.marker.el === marker.el && s.marker.label === marker.label || s.marker.place === marker.place));
		if (own && sameLabel(own.label, marker.label)) this.close(own, true);
		else this.open(view, marker.label, marker.spot, marker);
	}

	/** A press elsewhere closes the boxes, except those that were dragged to a place of their own. */
	private pressedOutside(target: Node | null): void {
		if (this.boxes.length === 0) return;
		const el = target && target.nodeType === 1 ? (target as HTMLElement) : target?.parentElement;
		if (el?.closest(OVER)) return;
		for (const s of [...this.boxes]) if (!s.popup.moved) this.close(s, false);
	}

	private openAtCursor(editor: Editor, view: MarkdownView): void {
		// a cell of a table is an editor of its own
		const inside = view.containerEl.ownerDocument.activeElement?.closest<HTMLElement>(".cm-table-widget .cm-editor");
		const cm = inside ? EditorView.findFromDOM(inside) : (editor as unknown as { cm?: EditorView }).cm;
		const cursor = editor.getCursor();
		const at = inside && cm ? cm.state.selection.main.head : editor.posToOffset(cursor);
		const line = inside && cm ? cm.state.doc.lineAt(at) : null;
		const ref = line ? referenceAt(line.text, at - line.from, true) : referenceAt(editor.getLine(cursor.line), cursor.ch, true);
		if (!ref) {
			new Notice("Put the cursor in a footnote marker first.");
			return;
		}
		const box = cm?.coordsAtPos(at);
		const spot = box ? new DOMRect(box.left, box.top, 0, box.bottom - box.top) : new DOMRect(100, 100, 0, 0);
		this.open(view, ref.label, () => spot, null);
	}

	// ---- Opening and closing ---------------------------------------------

	private open(view: MarkdownView, label: string, spot: () => DOMRect | null, marker: Marker | null): void {
		const { file } = view;
		if (!file) return;
		const already = this.boxes.find((s) => s.file === file && sameLabel(s.label, label));
		if (already?.view === view) {
			already.marker = marker;
			if (!already.popup.moved) already.popup.goTo(spot);
			already.popup.focus();
			return;
		}
		// the same footnote in another tab: one box at a time writes to it
		if (already) this.close(already, false);

		const editing = isEditing(view);
		const found = lookUp(editing ? view.editor.getValue() : view.getViewData(), label);
		if (found.kind === "unreadable") {
			new Notice(
				`Footnote ${label} can't be edited in a popup. Its text needs a line of its own, outside any list, with an empty line above it.`,
				8000,
			);
			return;
		}
		hidePreview(view);
		const before = found.kind === "found" ? found.definition.text : null;
		const s = { view, file, label, before, editing, marker } as Session;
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
			touch: Platform.isMobile,
			free: () => this.free(view.containerEl.ownerDocument),
		});
		this.boxes.push(s);
		s.popup.focus();
		// in Reading view the tab can be a moment behind the file
		if (!editing) void this.refreshFromFile(s);
	}

	private close(s: Session, refocus: boolean): void {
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

	private closeAll(): void {
		for (const s of [...this.boxes]) this.close(s, false);
	}

	/** The cursor is in this box now. */
	private enter(s: Session): void {
		this.boxes = [...this.boxes.filter((o) => o !== s), s];
		for (const o of this.boxes) o.popup.el.classList.toggle("is-front", o === s);
		if (!this.keys) {
			this.keys = new Scope(this.app.scope);
			const run = (mods: ("Mod")[], key: string, act: (popup: Popup) => void) =>
				this.keys?.register(mods, key, (e) => {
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
		// other shortcuts for text would otherwise change the note behind the box
		const { workspace } = this.app;
		if (workspace.activeEditor === s.view) workspace.activeEditor = null;
	}

	private done(popup: Popup): void {
		const s = this.boxes.find((o) => o.popup === popup);
		if (s) this.close(s, true);
	}

	private leave(s: Session): void {
		if (!this.boxes.includes(s)) return;
		this.save(s, false);
		if (!this.boxes.some((o) => o.popup.hasFocus)) this.releaseKeys(s.view);
	}

	private releaseKeys(view: MarkdownView): void {
		if (this.keys) this.app.keymap.popScope(this.keys);
		this.keys = null;
		const { workspace } = this.app;
		if (!workspace.activeEditor && workspace.getActiveViewOfType(MarkdownView) === view) workspace.activeEditor = view;
	}

	// ---- Reading the note again ------------------------------------------

	private refresh(s: Session, note: string): void {
		if (!this.boxes.includes(s)) return;
		const found = lookUp(note, s.label);
		if (found.kind !== "found" || found.definition.text === s.before) return;
		// never under the person's fingers: with typing in the popup, saving sorts it out
		if (s.popup.text !== (s.before ?? "")) return;
		s.before = found.definition.text;
		s.popup.replace(s.before);
	}

	private async refreshFromFile(s: Session): Promise<void> {
		await this.saving;
		this.refresh(s, await this.app.vault.cachedRead(s.file));
	}

	// ---- Saving ----------------------------------------------------------

	/** While the box stays open, a text that can't go in the note simply stays in the box. */
	private save(s: Session, last: boolean): void {
		const after = s.popup.text;
		if (after === (s.before ?? "")) return;
		if (s.editing && s.view.file === s.file && s.view.containerEl.isConnected && isEditing(s.view)) this.saveInEditor(s, after, last);
		else {
			const { undone } = s.popup;
			this.saving = this.saving.then(() => this.saveInFile(s, after, last, undone));
		}
	}

	/** Through the editor, as one step that Undo takes back. */
	private saveInEditor(s: Session, after: string, last: boolean): void {
		const { editor } = s.view;
		const note = editor.getValue();
		const result = applyEdit(note, { label: s.label, before: s.before, after });
		if (result.kind === "saved") {
			const change = difference(note, result.note);
			// noted first, because the edit below reports back as a change to the note
			this.remember(s, result, s.popup.undone);
			if (!change) return;
			// while a cell of a table is being typed in, Obsidian's editor may answer for that cell
			const whole = s.view.containerEl.querySelector(".cm-table-widget .cm-editor") ? mainEditor(s.view, note) : null;
			if (whole) whole.dispatch({ changes: change, userEvent: "input" });
			else editor.replaceRange(change.insert, editor.offsetToPos(change.from), editor.offsetToPos(change.to));
		} else if (last && result.kind !== "unchanged") rescue(s, after, result.kind);
	}

	/** Through the file, when the note is being read or is no longer in its tab. */
	private async saveInFile(s: Session, after: string, last: boolean, undone: boolean): Promise<void> {
		const { vault } = this.app;
		try {
			if (s.view.file === s.file) await this.settled(s);
			const results: ReturnType<typeof applyEdit>[] = [];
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
	private async settled(s: Session): Promise<void> {
		for (let i = 0; i < 30; i++) {
			if (s.view.getViewData() === (await this.app.vault.read(s.file))) return;
			await new Promise((done) => window.setTimeout(done, 100));
		}
	}

	private historyOf(file: TFile, label: string): History {
		let all = this.histories.get(file);
		if (!all) this.histories.set(file, (all = new Map<string, History>()));
		const name = label.toLowerCase();
		let one = all.get(name);
		if (!one) all.set(name, (one = new History()));
		return one;
	}

	private remember(s: Session, saved: { label: string; text: string; merged: boolean }, undone: boolean): void {
		const history = this.historyOf(s.file, s.label);
		// the footnote got another name in the note: its history goes along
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
		new Notice(`Footnote ${saved.label} had changed in the meantime, so it now holds both texts.`, 8000);
	}
}

/** The text couldn't go into the note, so it goes where the person can get it back. */
function rescue(s: Session, text: string, why: "gone" | "refused" | "failed"): void {
	const reason = {
		gone: `Footnote ${s.label} is no longer in the note.`,
		refused: `Footnote ${s.label} was not changed, because Obsidian would not read this text as one footnote.`,
		failed: `Footnote ${s.label} could not be saved.`,
	}[why];
	const copy = navigator.clipboard?.writeText(text) ?? Promise.reject(new Error("no clipboard"));
	copy.then(
		() => new Notice(`${reason} What you typed is on the clipboard.`, 15000),
		() => new Notice(`${reason} What you typed:\n\n${text}`, 0),
	);
}

/** Takes away the preview Obsidian shows when the mouse rests on a marker. */
function hidePreview(view: MarkdownView): void {
	for (const parent of [view, view.previewMode]) {
		const preview = parent?.hoverPopover as unknown as { hide?: () => void } | null | undefined;
		preview?.hide?.();
	}
}

const isEditing = (view: MarkdownView) => view.getMode() === "source";

/** The editor of the note itself, if it holds the note as expected. */
function mainEditor(view: MarkdownView, note: string): EditorView | null {
	const dom = view.containerEl.querySelector<HTMLElement>(".markdown-source-view .cm-editor");
	const cm = dom && EditorView.findFromDOM(dom);
	return cm?.state.doc.toString() === note ? cm : null;
}

function stop(e: Event): void {
	e.preventDefault();
	e.stopPropagation();
}
