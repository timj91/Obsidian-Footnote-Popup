import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync, readdirSync, existsSync } from "node:fs";
import { applyEdit, findDefinitions, lookUp, referenceAt, referencesOnLine, difference } from "../out/footnotes.mjs";
const edit = (note, label, after) => { const f = lookUp(note, label); return applyEdit(note, { label, before: f.kind === "found" ? f.definition.text : null, after }); };
const ok = (note, label, after) => { const r = edit(note, label, after); assert.equal(r.kind, "saved", JSON.stringify(r)); return r.note; };

test("one line", () => assert.equal(ok("a[^1] b[^2]\n\n[^1]: one\n[^2]: two\n", "1", "uno"), "a[^1] b[^2]\n\n[^1]: uno\n[^2]: two\n"));
test("several paragraphs come out without indentation and go back with it", () => {
	const n = "a[^1]\n\n[^1]: one\n    more\n\n    second\n    - x\n        - y\n\nAfter.";
	assert.equal(lookUp(n, "1").definition.text, "one\nmore\n\nsecond\n- x\n    - y");
	assert.equal(ok(n, "1", "one\nmore\n\nsecond!\n- x\n    - y\n\nthird"), "a[^1]\n\n[^1]: one\n    more\n\n    second!\n    - x\n        - y\n\n    third\n\nAfter.");
});
test("tabs stay tabs", () => assert.equal(ok("a[^1]\n\n[^1]: one\n\n\ttwo", "1", "one\n\ntwo\n\nthree"), "a[^1]\n\n[^1]: one\n\n\ttwo\n\n\tthree"));
test("untouched lines keep their spacing", () => assert.equal(ok("a[^1]\n\n[^1]: one\n  odd indent\nplain", "1", "ONE\nodd indent\nplain"), "a[^1]\n\n[^1]: ONE\n  odd indent\nplain"));
test("an empty line in the middle ties the rest on again", () => { const n = ok("a[^1]\n\n[^1]: one\nplain\n\nNext", "1", "one\n\nplain"); assert.equal(n, "a[^1]\n\n[^1]: one\n\n    plain\n\nNext"); });
test("same footnote used twice", () => assert.equal(ok("a[^1] b[^1]\n\n[^1]: one", "1", "x"), "a[^1] b[^1]\n\n[^1]: x"));
test("emptied text keeps the footnote", () => assert.equal(ok("a[^1]\n\n[^1]: one\n[^2]: two", "1", ""), "a[^1]\n\n[^1]: \n[^2]: two"));
test("missing text is added at the end, next to the others", () => {
	assert.equal(ok("a[^1] b[^2]\n\n[^1]: one\n", "2", "two"), "a[^1] b[^2]\n\n[^1]: one\n[^2]: two\n");
	assert.equal(ok("a[^x]", "x", "p\n\nq"), "a[^x]\n\n[^x]: p\n\n    q");
	assert.equal(edit("a[^x]", "x", "  ").kind, "unchanged"); });
test("in a quote or callout", () => { const n = "> [!note] T\n> a[^1]\n>\n> [^1]: one\n> more\n\nEnd";
	assert.equal(ok(n, "1", "one\nmore\n\nthree"), "> [!note] T\n> a[^1]\n>\n> [^1]: one\n> more\n>\n>     three\n\nEnd"); });
test("marker in a table, text below", () => assert.equal(ok("| a | b |\n| --- | --- |\n| x[^1] | y |\n\n[^1]: one", "1", "z"), "| a | b |\n| --- | --- |\n| x[^1] | y |\n\n[^1]: z"));
test("code that looks like a footnote is left alone", () => { const n = "```\n[^1]: code\n```\n\na[^1]\n\n[^1]: real"; assert.equal(ok(n, "1", "new"), n.replace("real", "new")); });
test("text that Obsidian doesn't take for a footnote is never doubled", () => { assert.equal(lookUp("a[^1]\n[^1]: glued", "1").kind, "unreadable"); assert.equal(lookUp("- a[^1]\n  - [^1]: in list", "1").kind, "unreadable"); assert.equal(edit("a[^1]\n[^1]: glued", "1", "x").kind, "refused"); });
test("a marker before a colon is still a marker", () => { assert.deepEqual(referencesOnLine("as he said[^1]: yes").map((r) => r.label), ["1"]); assert.equal(referencesOnLine("[^1]: text").length, 0); });
test("two markers side by side", () => { assert.equal(referenceAt("x[^1][^2]", 5).label, "2"); assert.equal(referenceAt("x[^1][^2]", 4).label, "1"); });
test("changed meanwhile: both texts are kept", () => { const r = applyEdit("a[^1]\n\n[^1]: theirs", { label: "1", before: "old", after: "mine" }); assert.equal(r.merged, true); assert.equal(r.note, "a[^1]\n\n[^1]: theirs\n\n    mine"); });
test("other parts changed meanwhile: only the footnote is touched", () => assert.equal(applyEdit("NEW a[^1]\n\n[^1]: old", { label: "1", before: "old", after: "mine" }).note, "NEW a[^1]\n\n[^1]: mine"));
test("renumbered meanwhile: the text finds its footnote", () => assert.equal(applyEdit("z[^1] a[^2]\n\n[^1]: added\n[^2]: old", { label: "1", before: "old", after: "mine" }).note, "z[^1] a[^2]\n\n[^1]: added\n[^2]: mine"));
test("deleted meanwhile", () => { assert.equal(applyEdit("a", { label: "1", before: "old", after: "mine" }).kind, "gone"); assert.equal(applyEdit("a[^1]", { label: "1", before: "old", after: "mine" }).note, "a[^1]\n\n[^1]: mine"); });
test("text that would become a second footnote is refused", () => assert.notEqual(edit("a[^1]\n\n[^1]: one", "1", "[^2]: sly").note, "a[^1]\n\n[^1]: [^2]: sly"));
test("Windows line endings", () => assert.equal(ok("a[^1]\r\n\r\n[^1]: one\r\n[^2]: two\r\n", "1", "x\n\ny"), "a[^1]\r\n\r\n[^1]: x\r\n\r\n    y\r\n[^2]: two\r\n"));
test("a very long footnote doesn't swallow the next one", () => assert.ok(ok("a[^1]\n\n[^1]: one\n[^2]: two", "1", "word ".repeat(300)).endsWith("word\n\n[^2]: two")));
test("an open code block doesn't swallow the next one", () => assert.ok(ok("a[^1]\n\n[^1]: one\n[^2]: two", "1", "x\n```\ny").endsWith("    y\n\n[^2]: two")));
test("only the smallest stretch changes", () => assert.deepEqual(difference("abcdef", "abXdef"), { from: 2, to: 3, insert: "X" }));

const dir = process.env.ANSWERS;
test("notes recorded from Obsidian: edits never touch anything else", { skip: !dir || !existsSync(dir) }, () => {
	const texts = ["x", "", "one\n\ntwo", "- a\n    - b\n\nend", "l1\nl2\n\n\nl3", "```\ncode\n\nmore\n```", "# h\ntext", "> q\n\np", "| a | b |\n| - | - |\n| c | d |", "1. a\n2. b", "text\n---\nmore", "a\n%%\nb", "[^9]: no"];
	let saved = 0, refused = 0;
	for (const f of readdirSync(dir)) for (const c of JSON.parse(readFileSync(`${dir}/${f}`, "utf8"))) for (const d of findDefinitions(c.text)) for (const t of [...texts, d.text + "\n\nadded", "new " + d.text]) {
		const r = edit(c.text, d.label, t);
		if (r.kind !== "saved") { refused += r.kind === "refused"; continue; }
		saved++;
		const target = lookUp(c.text, d.label).definition;
		const a = c.text.split("\n"), b = r.note.split("\n");
		assert.deepEqual(b.slice(0, target.start), a.slice(0, target.start));
		const tail = a.slice(target.end + 1); assert.deepEqual(tail.length ? b.slice(-tail.length) : [], tail);
		assert.equal(lookUp(r.note, d.label).definition.text, t.replace(/\s+$/, "").replace(/^\s*\n|^[ \t]+/, ""));
		const back = edit(r.note, d.label, target.text); // and back again
		if (back.kind === "saved") assert.equal(lookUp(back.note, d.label).definition.text.trim(), target.text.trim());
	}
	console.log({ saved, refused }); assert.ok(saved > 20000);
});
