// Finds and rewrites footnotes in Markdown text. No Obsidian imports, so every
// rule here can be tested on its own.
//
// The aim is to agree with how Obsidian itself reads a note. Where a footnote
// sits somewhere this file can't follow (inside a list item, for one), it says
// "unreadable" instead of guessing, and the plugin then leaves the note alone.

export interface Definition {
	/** The name between "[^" and "]", as written. */
	label: string;
	/** First and last line of the footnote, counted from 0, both included. */
	start: number;
	end: number;
	/** What stands in front of the text on the first line: "[^1]: ", or "> [^1]: " in a quote. */
	head: string;
	/** The quote marks in front of every line, or "" outside a quote. */
	quote: string;
	/** The footnote's text, without the label and the indentation. */
	text: string;
}

export interface Reference {
	label: string;
	/** Columns of "[" and just past "]". */
	from: number;
	to: number;
}

const LABEL = /^( {0,3})\[\^([^\]\s]+)\]:/;
const QUOTE = /^ {0,3}> ?/;
const FENCE = /^ {0,3}(`{3,}(?!.*`)|~{3,})/;
const HEADING = /^ {0,3}#{1,6}([ \t]|$)/;
const RULE = /^ {0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const BULLET = /^ {0,3}[-*+]([ \t]|$)/;
const NUMBERED = /^ {0,3}\d{1,9}[.)]([ \t]|$)/;
const NUMBERED_ONE = /^ {0,3}1[.)]([ \t]|$)/;
const HTML = /^ {0,3}<(?:!--|\/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|meta|nav|noframes|ol|optgroup|option|p|param|pre|script|section|source|style|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)\b|\?|![A-Z])/i;
const LINK_DEFINITION = /^ {0,3}\[(?!\^)[^\]]+\]:[ \t]*\S/;
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-*:?\s*)*$/;
const INDENTED = /^(?: {4}| {0,3}\t)/;
const CALLOUT = /^\[![^\]]+\][+-]?([ \t]|$)/;

const blank = (s: string) => s.trim() === "";
export const sameLabel = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** A line without the carriage return a Windows file leaves at its end. */
const bare = (s: string) => (s.endsWith("\r") ? s.slice(0, -1) : s);

/** One line as a container (the note, or a quote in it) sees it. */
interface Line {
	/** Its number in the note. */
	n: number;
	/** The quote marks taken off its front. */
	quote: string;
	/** The rest of it. */
	s: string;
}

/** Whether a line starts a block of its own, and so ends the paragraph of a footnote above it. */
function startsBlock(lines: Line[], i: number): boolean {
	const s = lines[i].s;
	if (HEADING.test(s) || RULE.test(s) || FENCE.test(s) || HTML.test(s)) return true;
	if (BULLET.test(s) || NUMBERED_ONE.test(s) || QUOTE.test(s) || LABEL.test(s)) return true;
	if (opensMath(s) || LINK_DEFINITION.test(s)) return true;
	return tableAt(lines, i);
}

/** A line that opens a block of math. "$$ x $$" on one line is part of the text. */
const opensMath = (s: string) => /^ {0,3}\$\$/.test(s) && !/^ {0,3}\$\$.*\S.*\$\$/.test(s);

function tableAt(lines: Line[], i: number): boolean {
	const head = lines[i].s;
	const rule = lines[i + 1]?.s;
	return (
		rule !== undefined &&
		head.includes("|") &&
		rule.includes("-") &&
		rule.includes("|") &&
		TABLE_RULE.test(rule) &&
		head.startsWith("|") === rule.startsWith("|")
	);
}

/** The line that closes the block opened on line `i`, or the last line when nothing closes it. */
function closing(lines: Line[], i: number, closes: (s: string) => boolean): number {
	for (let j = i + 1; j < lines.length; j++) if (closes(lines[j].s)) return j;
	return lines.length - 1;
}

function fenceEnd(lines: Line[], i: number): number {
	const mark = FENCE.exec(lines[i].s)![1];
	const close = new RegExp(`^ {0,3}${mark[0] === "`" ? "`" : "~"}{${mark.length},}[ \\t]*$`);
	return closing(lines, i, (s) => close.test(s));
}

/** The last line of a footnote whose label is on line `i`. */
function definitionEnd(lines: Line[], i: number, afterLabel: string): number {
	let end = i;
	// "[^1]:" with nothing at all behind it does not run on into the next line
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
		// an underlined line is a heading, not the footnote's
		if (/^(-+|=+)$/.test(lines[j + 1]?.s ?? "")) break;
		end = j;
	}
	return end;
}

function scan(lines: Line[], out: Definition[], paragraph = false): void {
	// paragraph: whether the line above is running text, which a label can't interrupt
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
			const close = closing(lines, i, (t) => t.includes("%%"));
			const t = lines[close].s;
			paragraph = close > i && !blank(t.slice(t.indexOf("%%") + 2)); // text behind the closing mark
			i = close + 1;
			continue;
		}
		if (/^ {0,3}<!--/.test(s)) {
			i = s.includes("-->") ? i + 1 : closing(lines, i, (t) => t.includes("-->")) + 1;
			paragraph = false;
			continue;
		}
		if (!paragraph && HTML.test(s)) {
			// some HTML runs to its closing tag, the rest to the next empty line
			const tag = /^ {0,3}<(script|pre|style)\b/i.exec(s)?.[1];
			if (tag) i = s.includes("</") ? i : closing(lines, i, (t) => t.toLowerCase().includes(`</${tag.toLowerCase()}`));
			while (i < lines.length && !blank(lines[i].s)) i++;
			continue;
		}
		if (HEADING.test(s) || (!paragraph && RULE.test(s))) {
			paragraph = false;
			i++;
			continue;
		}
		if (paragraph && (/^(-+|=+)$/.test(s) || RULE.test(s))) {
			paragraph = false; // an underlined heading, or a line across the page
			i++;
			continue;
		}
		if (QUOTE.test(s)) {
			const inner: Line[] = [];
			let text = false;
			while (i < lines.length) {
				const t = lines[i].s;
				const m = QUOTE.exec(t);
				if (m) {
					const rest = t.slice(m[0].length);
					inner.push({ n: lines[i].n, quote: lines[i].quote + m[0], s: rest });
					text = !blank(rest);
				} else if (text && !blank(t) && !startsBlockInQuote(lines, i)) {
					// a line that carries the quote's last paragraph on without a mark of its own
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
			i++; // indented code
			continue;
		}
		// a label line is a footnote even with a table behind its label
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
			if (next !== undefined && /^(-+|=+)$/.test(next)) {
				i += 2; // Obsidian takes the label line for a heading here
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

function startsBlockInQuote(lines: Line[], i: number): boolean {
	const s = lines[i].s;
	return (
		HEADING.test(s) || RULE.test(s) || FENCE.test(s) || HTML.test(s) || BULLET.test(s) ||
		NUMBERED_ONE.test(s) || /^\s*%%[^%]*$/.test(s) || opensMath(s) || INDENTED.test(s)
	);
}

function scanQuote(lines: Line[], out: Definition[]): void {
	// the title line of a callout stands alone
	if (lines.length > 0 && CALLOUT.test(lines[0].s)) lines = lines.slice(1);
	scan(lines, out);
}

/** The line after a list. Footnotes inside list items are left alone, so only the end matters. */
function listEnd(lines: Line[], i: number): number {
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

function read(lines: Line[], start: number, end: number, label: RegExpExecArray): Definition {
	const first = lines[start];
	const after = first.s.slice(label[0].length);
	const space = /^[ \t]*/.exec(after)![0];
	const text = [after.slice(space.length)];
	for (let i = start + 1; i <= end; i++) text.push(outdent(lines[i].s));
	return {
		label: label[2],
		start: first.n,
		end: lines[end].n,
		head: first.quote + label[0] + space,
		quote: first.quote,
		text: text.join("\n"),
	};
}

/** A line of a footnote without the one step of indentation that ties it to the footnote. */
function outdent(s: string): string {
	if (blank(s)) return "";
	return s.replace(/^(?: {0,3}\t| {1,4})/, "");
}

/** Every footnote text in the note that this file can follow, in order. */
export function findDefinitions(note: string): Definition[] {
	const lines = note.split("\n").map((s, n) => ({ n, quote: "", s: bare(s) }));
	// the properties at the top of a note
	const close = lines[0].s === "---" ? lines.findIndex((l, i) => i > 0 && l.s.startsWith("---")) : -1;
	const out: Definition[] = [];
	scan(lines.slice(close + 1), out, close > 0 && !blank(lines[close].s.slice(3)));
	return out;
}

export type Lookup =
	| { kind: "found"; definition: Definition }
	/** The note has no text for this footnote anywhere. */
	| { kind: "missing" }
	/** Something like "[^1]:" is there, but not where this file can follow it. */
	| { kind: "unreadable" };

export function lookUp(note: string, label: string): Lookup {
	const all = findDefinitions(note).filter((d) => sameLabel(d.label, label));
	// of several texts with one name, Obsidian shows the last
	if (all.length > 0) return { kind: "found", definition: all[all.length - 1] };
	const before = note.toLowerCase().split(`[^${label.toLowerCase()}]:`).slice(0, -1);
	const looksLikeOne = before.some((s) => s === "" || /[\s>\]:]$/.test(s));
	return { kind: looksLikeOne ? "unreadable" : "missing" };
}

/** Every "[^name]" on a line that points to a footnote. A label at the start of its text isn't one. */
export function referencesOnLine(line: string): Reference[] {
	const out: Reference[] = [];
	const re = /\[\^([^\]\s]+)\]/g;
	for (let m = re.exec(line); m; m = re.exec(line)) {
		const to = m.index + m[0].length;
		if (line[to] === ":" && /^[\s>]*$/.test(line.slice(0, m.index))) continue;
		out.push({ label: m[1], from: m.index, to });
	}
	return out;
}

/** The reference that covers column `col`, counting its first column and not the one after it. */
export function referenceAt(line: string, col: number, loose = false): Reference | null {
	const all = referencesOnLine(line);
	return all.find((r) => col >= r.from && col < r.to) ?? (loose ? all.find((r) => col === r.to) ?? null : null);
}

// ---- Writing -------------------------------------------------------------

/** What the popup hands over when it saves. */
export interface Edit {
	label: string;
	/** The footnote's text when the popup last read it, or null when it had none. */
	before: string | null;
	after: string;
}

export type Result =
	/** `merged` is true when the footnote had changed elsewhere and both texts were kept. */
	| { kind: "saved"; note: string; label: string; text: string; merged: boolean }
	| { kind: "unchanged" }
	/** The footnote is no longer in the note at all. */
	| { kind: "gone" }
	/** Obsidian would not read the result as this one footnote, so nothing was changed. */
	| { kind: "refused" };

/** The popup's text as it goes into the note: no empty lines at either end. */
export function tidy(text: string): string {
	return text.replace(/\r\n?/g, "\n").replace(/^\s*\n/, "").replace(/\s+$/, "").replace(/^[ \t]+/, "");
}

export function applyEdit(note: string, edit: Edit): Result {
	const after = tidy(edit.after);
	if (edit.before !== null && after === tidy(edit.before)) return { kind: "unchanged" };
	if (edit.before === null && after === "") return { kind: "unchanged" };

	const found = lookUp(note, edit.label);
	if (found.kind === "unreadable") return { kind: "refused" };
	let target = found.kind === "found" ? found.definition : null;

	if (edit.before !== null && target?.text !== edit.before && edit.before !== "") {
		// another plugin may have renumbered the footnotes: the text tells which one it was
		const moved = findDefinitions(note).filter((d) => d.text === edit.before);
		if (moved.length === 1) target = moved[0];
	}
	if (target === null) {
		const used = note.split("\n").some((l) => referencesOnLine(l).some((r) => sameLabel(r.label, edit.label)));
		if (after.split("\n").some((l) => LABEL.test(l))) return { kind: "refused" };
		return used ? create(note, edit.label, after) : { kind: "gone" };
	}
	if (target.text === after) return { kind: "unchanged" };

	// "[^2]: ..." typed into the popup would start a footnote of its own
	const old = target.text.split("\n");
	if (after.split("\n").some((l) => LABEL.test(l) && !old.includes(l))) return { kind: "refused" };

	const clash = target.text !== (edit.before ?? "") && tidy(target.text) !== "";
	const text = clash ? `${target.text}\n\n${after}` : after;
	return write(note, target, text, clash);
}

const outcome = (note: string, label: string, text: string, merged: boolean): Result => ({
	kind: "saved", note, label, text, merged,
});

function write(note: string, d: Definition, text: string, merged: boolean): Result {
	const lines = note.split("\n");
	const raw = lines.slice(d.start, d.end + 1);
	const eol = raw[0].endsWith("\r") ? "\r" : "";
	const step = raw.slice(1).some((l) => l.slice(d.quote.length).startsWith("\t")) ? "\t" : "    ";
	const line = (s: string, i: number) => {
		const quote = i > 0 && s === "" ? d.quote.trimEnd() : d.quote;
		return (i === 0 ? headFor(d, s) + s : quote + (s === "" ? "" : step + s)) + eol;
	};

	const was = d.text.split("\n");
	const now = text.split("\n");
	// lines that stay the same keep every space they had
	let top = 0;
	while (top < was.length && top < now.length && was[top] === now[top]) top++;
	let tail = 0;
	while (tail < was.length - top && tail < now.length - top && was[was.length - 1 - tail] === now[now.length - 1 - tail]) tail++;
	// the first line carries the label, so it never counts as part of the tail
	tail = Math.min(tail, was.length - 1, now.length - 1);
	const sparing = [
		...raw.slice(0, top),
		...now.slice(top, now.length - tail).map((s, i) => line(s, top + i)),
		...raw.slice(raw.length - tail, raw.length),
	];
	for (const body of [sparing, now.map(line)]) {
		for (const gap of [false, true]) {
			if (gap && d.end + 1 >= lines.length) continue;
			const next = [...lines.slice(0, d.start), ...body, ...(gap ? [d.quote.trimEnd() + eol] : []), ...lines.slice(d.end + 1)].join("\n");
			if (!gap && needsGap(body, lines[d.end + 1])) continue;
			if (holds(note, next, d, text)) return outcome(next, d.label, text, merged);
		}
	}
	return { kind: "refused" };
}

/** The label, with a space behind it when there is text to follow. */
const headFor = (d: Definition, s: string) => (s !== "" && d.head.endsWith(":") ? `${d.head} ` : d.head);

/**
 * Whether the line right below has to be pushed off with an empty line. Obsidian
 * looks for the next footnote only in the first 1,024 characters of this one,
 * and a code, math or comment block left open would swallow what follows.
 */
function needsGap(body: string[], below: string | undefined): boolean {
	if (below === undefined || blank(below.replace(/^[\s>]+/, ""))) return false;
	const text = body.join("\n");
	const odd = (re: RegExp) => (text.match(re)?.length ?? 0) % 2 === 1;
	return text.length > 1000 || odd(/```/g) || odd(/~~~/g) || odd(/\$\$/g) || odd(/%%/g);
}

/** Reads the new note back: this footnote must hold `text`, and every other one what it held before. */
function holds(before: string, after: string, d: Definition, text: string): boolean {
	const key = (x: Definition) => `${x.label.toLowerCase()}\n${x.text}`;
	const was = findDefinitions(before);
	const at = was.findIndex((x) => x.start === d.start);
	const now = findDefinitions(after);
	return (
		now.length === was.length &&
		now.every((x, i) => (i === at ? x.text === text && x.label === d.label : key(x) === key(was[i])))
	);
}

/** Adds the text of a footnote that has a marker and no text yet, at the end of the note. */
function create(note: string, label: string, text: string): Result {
	const eol = /\r\n/.test(note) ? "\r\n" : "\n";
	const body = note.replace(/\s+$/, "");
	const rest = note.slice(body.length);
	const all = findDefinitions(note);
	const lastLine = body.split("\n").length - 1;
	const last = all[all.length - 1];
	const joins = last !== undefined && last.end === lastLine && last.quote === "" && last.text.length < 900;
	const lines = text.split("\n").map((s, i) => (i === 0 ? `[^${label}]: ${s}` : s === "" ? "" : `    ${s}`));
	const next = body + (joins ? eol : eol + eol) + lines.join(eol) + rest;
	const now = findDefinitions(next);
	const made = now[now.length - 1];
	const kept = all.every((x, i) => now[i]?.label === x.label && now[i]?.text === x.text);
	if (!kept || now.length !== all.length + 1 || !sameLabel(made.label, label) || made.text !== text) return { kind: "refused" };
	return outcome(next, label, text, false);
}

/** The smallest stretch that turns `a` into `b`. */
export function difference(a: string, b: string): { from: number; to: number; insert: string } | null {
	if (a === b) return null;
	let from = 0;
	while (from < a.length && from < b.length && a[from] === b[from]) from++;
	let end = 0;
	while (end < a.length - from && end < b.length - from && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
	return { from, to: a.length - end, insert: b.slice(from, b.length - end) };
}
