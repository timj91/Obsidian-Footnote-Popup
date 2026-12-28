import { setIcon } from "obsidian";
import type { Writing } from "./writing";

export interface PopupOptions {
	doc: Document;
	label: string;
	/** Where the marker is on screen, or null when it isn't drawn at the moment. */
	spot: () => DOMRect | null;
	/** The boxes already open, to stay clear of. */
	others: () => Box[];
	writing: (host: HTMLElement, onChange: () => void) => Writing;
	/** The check mark, Escape, or Cmd and Enter. */
	onDone: () => void;
	onFocus: () => void;
	onBlur: () => void;
	/** The person went to another app; the box stays, its text should be safe. */
	onAway: () => void;
	/** On a phone or tablet: buttons for what needs keys elsewhere. */
	touch: boolean;
	/** The lowest line on screen that the keyboard leaves free. */
	free: () => number;
}

export interface Box { left: number; top: number; right: number; bottom: number }
interface Screen { width: number; height: number; top: number; left: number }

const GAP = 6;
const EDGE = 8;
const WIDTH = 420;
/** What the app around Obsidian tells about the keyboard on screen. */
export const KEYBOARD = ["keyboardWillShow", "keyboardDidShow", "keyboardWillHide", "keyboardDidHide"];

const onButton = (target: EventTarget | null) => (target as Element | null)?.closest?.("button") != null;

/** The box itself, next to its marker. It knows nothing about notes. */
export class Popup {
	readonly el: HTMLElement;
	/** Dragged somewhere by hand, and so staying there. */
	moved = false;
	private readonly writing: Writing;
	private readonly win: Window;
	private spot: () => DOMRect | null;
	private last: Box = { left: 100, top: 100, right: 100, bottom: 100 };
	/** Where the box sits from its marker: beside its foot, or its head when `up`. */
	private seat: { x: number; y: number; up: boolean } | null = null;
	private open = true;
	private readonly cleanups: (() => void)[] = [];

	constructor(private readonly options: PopupOptions) {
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
		setIcon(close, "check");
		bar.append(name);
		if (options.touch) {
			bar.classList.add("is-touch");
			for (const [icon, title, way] of [["undo-2", "Undo", -1], ["redo-2", "Redo", 1]] as const) {
				const button = doc.createElement("button");
				button.className = "footnote-popup-step clickable-icon";
				button.type = "button";
				button.setAttribute("aria-label", title);
				setIcon(button, icon);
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
		this.on(this.el, "keydown", (e) => this.onKey(e as KeyboardEvent), true);
		this.on(this.el, "focusin", () => options.onFocus());
		this.on(this.el, "focusout", () => {
			this.win.setTimeout(() => {
				// leaving the app isn't leaving the box
				if (!this.open || this.hasFocus || !doc.hasFocus()) return;
				this.writing.rest();
				options.onBlur();
			}, 0);
		});
		this.on(bar, "pointerdown", (e) => this.drag(e as PointerEvent, bar));
		// keeps the cursor in the text, and the keyboard up, while the bar is pressed
		this.on(bar, "mousedown", (e) => e.preventDefault());
		bar.addEventListener("touchstart", (e) => {
			if (!onButton(e.target)) e.preventDefault();
		}, { passive: false });
		// a finger moving in the box isn't a swipe that opens Obsidian's sidebars
		this.el.dataset.ignoreSwipe = "true";
		for (const type of ["touchstart", "touchmove", "touchend"]) this.on(this.el, type, (e) => e.stopPropagation());
		this.on(doc, "scroll", (e) => {
			if (!this.el.contains(e.target as Node | null)) this.place();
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

	get text(): string {
		return this.writing.text;
	}

	/** Whether the text was last changed by Undo or Redo. */
	get undone(): boolean {
		return this.writing.undone;
	}

	get hasFocus(): boolean {
		return this.el.contains(this.el.ownerDocument.activeElement);
	}

	get box(): Box {
		return this.el.getBoundingClientRect();
	}

	replace(text: string): void {
		this.writing.replace(text);
	}

	focus(): void {
		this.writing.focus();
	}

	toggle(mark: string): void {
		this.writing.toggle(mark);
	}

	/** Belongs to another marker of the same footnote from now on. */
	goTo(spot: () => DOMRect | null): void {
		this.spot = spot;
		this.seat = null;
		this.place();
	}

	destroy(): void {
		this.open = false;
		for (const undo of this.cleanups.splice(0)) undo();
		this.writing.destroy();
		this.el.remove();
	}

	private on(target: EventTarget, type: string, run: (e: Event) => void, capture = false): void {
		target.addEventListener(type, run, capture);
		this.cleanups.push(() => target.removeEventListener(type, run, capture));
	}

	private onKey(e: KeyboardEvent): void {
		if (e.isComposing || e.defaultPrevented) return;
		const mod = e.metaKey || e.ctrlKey;
		const mark = mod && !e.shiftKey && !e.altKey ? { b: "**", i: "*" }[e.key.toLowerCase()] : undefined;
		if (e.key === "Escape" || (e.key === "Enter" && mod)) this.options.onDone();
		else if (mark) this.toggle(mark);
		else return;
		e.preventDefault();
		e.stopPropagation();
	}

	private drag(e: PointerEvent, bar: HTMLElement): void {
		if (e.button !== 0 || onButton(e.target)) return;
		const from = this.box;
		const move = (m: PointerEvent) => {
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
			// then the drag ends where the mouse leaves the bar
		}
		bar.addEventListener("pointermove", move);
		bar.addEventListener("pointerup", end);
		bar.addEventListener("pointercancel", end);
	}

	private screen(): Screen {
		const view = this.win.visualViewport;
		// the clock and battery lie over the top of a tablet's screen
		const top = (view?.offsetTop ?? 0) + (this.options.touch ? 20 : 0);
		const bottom = Math.min((view?.offsetTop ?? 0) + (view?.height ?? this.win.innerHeight), this.options.free());
		return {
			width: view?.width ?? this.win.innerWidth,
			height: Math.max(bottom - top, 120),
			top,
			left: view?.offsetLeft ?? 0,
		};
	}

	/** Puts the box at a spot, or as near to it as the screen allows. */
	private put(left: number, top: number): void {
		const screen = this.screen();
		const most = { left: screen.left + screen.width - this.el.offsetWidth - EDGE, top: screen.top + screen.height - this.el.offsetHeight - EDGE };
		this.el.style.left = `${Math.max(screen.left + EDGE, Math.min(left, most.left))}px`;
		this.el.style.top = `${Math.max(screen.top + EDGE, Math.min(top, most.top))}px`;
	}

	private place(): void {
		const screen = this.screen();
		this.el.style.setProperty("--footnote-popup-room", `${screen.height - 2 * EDGE}px`);
		this.el.style.width = `${Math.min(WIDTH, screen.width - 2 * EDGE)}px`;
		if (this.moved) return this.put(parseFloat(this.el.style.left), parseFloat(this.el.style.top));
		// Obsidian may not be drawing the marker now; its last place on screen is still right
		const marker = (this.last = this.spot() ?? this.last);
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
}

/**
 * Below the marker, or above it when there is no room, always fully on screen
 * and clear of the boxes already there where the screen is big enough.
 */
export function placeBox(marker: Box | { left: number; top: number; bottom: number }, height: number, screen: Screen, others: Box[] = []): { left: number; top: number; width: number; up: boolean } {
	const width = Math.min(WIDTH, screen.width - 2 * EDGE);
	const min = { left: screen.left + EDGE, top: screen.top + EDGE };
	const max = { left: screen.left + screen.width - width - EDGE, top: screen.top + screen.height - height - EDGE };
	const near = Math.max(min.left, Math.min(marker.left - 16, max.left));
	const below = marker.bottom + GAP;
	const above = marker.top - GAP - height;

	const spots: { left: number; top: number }[] = [];
	for (const left of [near, ...others.flatMap((o) => [o.right + GAP, o.left - GAP - width])]) {
		for (const top of [below, above, ...others.flatMap((o) => [o.bottom + GAP, o.top - GAP - height])]) spots.push({ left, top });
	}
	const clear = (s: { left: number; top: number }) => {
		if (s.left < min.left || s.left > max.left || s.top < min.top || s.top > max.top) return false;
		// its own marker stays in sight
		if (s.top < marker.bottom && s.top + height > marker.top && s.left <= marker.left && s.left + width >= marker.left) return false;
		return others.every((o) => s.left >= o.right || s.left + width <= o.left || s.top >= o.bottom || s.top + height <= o.top);
	};
	const far = (s: { left: number; top: number }) => Math.abs(s.left - near) + (s.top >= marker.bottom ? s.top - below : 0.5 + above - s.top);
	const best = spots.filter(clear).sort((a, b) => far(a) - far(b))[0];
	if (best) return { ...best, width, up: best.top < marker.top };
	// no room: over the others, but a little to the side so that each can be seen
	const step = 28 * others.length;
	const top = below <= max.top ? below : above >= min.top ? above : max.top;
	return { left: Math.max(min.left, Math.min(near + step, max.left)), top: Math.max(min.top, Math.min(top + step, max.top)), width, up: top === above };
}
