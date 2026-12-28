import test from "node:test"; import assert from "node:assert/strict"; import { placeBox } from "../out/popup.mjs";
const s = { width: 1200, height: 800, top: 0, left: 0 };
test("below the marker", () => assert.deepEqual(placeBox({ left: 300, top: 100, bottom: 120 }, 80, s), { left: 284, top: 126, width: 420, up: false }));
test("above it at the bottom of the screen", () => assert.equal(placeBox({ left: 300, top: 760, bottom: 780 }, 80, s).top, 674));
test("inside the right edge", () => assert.equal(placeBox({ left: 1190, top: 1, bottom: 20 }, 80, s).left, 772));
test("narrow screen, keyboard up", () => { const p = placeBox({ left: 200, top: 300, bottom: 320 }, 150, { width: 380, height: 330, top: 0, left: 0 }); assert.equal(p.width, 364); assert.equal(p.left, 8); assert.equal(p.top, 144); });
test("too tall for either side", () => assert.equal(placeBox({ left: 10, top: 200, bottom: 220 }, 390, { ...s, height: 400 }).top, 8));
test("several boxes don't cover each other or a marker", () => {
	const open = []; const spots = [[300, 100], [420, 100], [310, 260], [700, 420], [320, 700], [900, 90]];
	for (const [left, top] of spots.slice(0, 4)) { const m = { left, top, right: left + 10, bottom: top + 20 }; const p = placeBox(m, 90, s, open); const b = { left: p.left, top: p.top, right: p.left + p.width, bottom: p.top + 90 }; assert.ok(b.left >= 8 && b.right <= 1192 && b.top >= 8 && b.bottom <= 792); for (const o of open) assert.ok(b.left >= o.right || b.right <= o.left || b.top >= o.bottom || b.bottom <= o.top, "overlap"); open.push(b); }
});
test("no room left: still on screen, a little aside", () => { const full = [{ left: 0, top: 0, right: 1200, bottom: 800 }]; const p = placeBox({ left: 300, top: 100, bottom: 120 }, 80, s, full); assert.equal(p.left, 312); assert.equal(p.top, 154); });
