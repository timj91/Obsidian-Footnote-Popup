import { tidy } from "./footnotes";

const MOST = 100;

/**
 * The texts one footnote has had since Obsidian started. An editor forgets its
 * steps when its box closes; this lets Undo and Redo go on in the next box.
 */
export class History {
	private texts: string[] = [];
	private at = 0;

	/** The text one step back (-1) or on (1) from the given one, or null when there is none. */
	step(from: string, way: -1 | 1): string | null {
		// a text that came from elsewhere, such as a sync, isn't ours to take back
		if (!this.find(tidy(from))) return null;
		const next = this.texts[this.at + way];
		if (next === undefined) return null;
		this.at += way;
		return next;
	}

	/** Undo in a box is about to go further back than the box: keeps what was undone there for Redo. */
	keep(from: string, undone: string): void {
		if (tidy(undone) === tidy(from)) return;
		if (!this.find(tidy(from))) this.reset(from);
		this.add(tidy(undone), false);
	}

	/** The note has a new text. `undone` tells that it was reached by Undo or Redo, not by typing. */
	saved(before: string, after: string, undone: boolean): void {
		const was = tidy(before);
		const is = tidy(after);
		if (this.texts[this.at] === is) return;
		if (undone && this.find(is)) return;
		if (!this.find(was)) this.reset(was);
		this.add(is, true);
	}

	/** Starts over, from a text that holds changes from elsewhere. */
	reset(text: string): void {
		this.texts = [tidy(text)];
		this.at = 0;
	}

	private add(text: string, go: boolean): void {
		this.texts.splice(this.at + 1, this.texts.length, text);
		if (go) this.at++;
		const extra = this.texts.length - MOST;
		if (extra > 0) {
			this.texts.splice(0, extra);
			this.at -= extra;
		}
	}

	/** Goes to the nearest place with this text, looking back first. */
	private find(text: string): boolean {
		if (this.texts[this.at] === text) return true;
		let i = this.at;
		while (--i >= 0 && this.texts[i] !== text);
		if (i < 0) i = this.texts.indexOf(text, this.at);
		if (i < 0) return false;
		this.at = i;
		return true;
	}
}

/** Which way a key press goes through the history, if it does. */
export function wayOf(e: KeyboardEvent): -1 | 1 | 0 {
	if (!(e.metaKey || e.ctrlKey) || e.altKey || e.isComposing) return 0;
	const key = e.key.toLowerCase();
	if (key === "z") return e.shiftKey ? 1 : -1;
	return key === "y" && e.ctrlKey && !e.shiftKey ? 1 : 0;
}
