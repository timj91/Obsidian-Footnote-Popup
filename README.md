# Footnote Popup

An Obsidian plugin that does one thing: click a footnote marker, and the footnote opens in a small box next to it, to read and edit.

- Works while editing (Live Preview), in tables and callouts, and in Reading view.
- The box shows formatted Markdown while you read and type.
- Several boxes can be open at once. Drag one by its top edge and it stays open while you work in the note.
- Esc, Cmd+Enter or the check mark saves and closes one box. A click elsewhere saves and closes every box that wasn't dragged.
- Undo and Redo go on where the last box of the same footnote stopped, until Obsidian closes. They never touch the rest of the note.
- Changes only the footnote you edited. It never renumbers or deletes anything.
- A marker without a footnote opens an empty box, and what you write is added at the end of the note.
- If the footnote changed elsewhere while the box was open, both texts are kept.
- Not yet: footnotes written inside the sentence, `^[like this]`, and footnote text inside list items.

## Files

- `src/footnotes.ts` finds and rewrites footnotes in text. It doesn't need Obsidian.
- `src/markers.ts` finds the marker under the mouse, in text, tables and callouts.
- `src/writing.ts` is what's inside a box: Obsidian's own editor, or drawn text with a plain field when that editor isn't available.
- `src/history.ts` remembers each footnote's earlier texts for Undo and Redo.
- `src/popup.ts` is the box around it.
- `src/main.ts` connects the two to Obsidian.
- `npm install`, then `npm test` and `npm run build`. The finished plugin lands in `dist/`.

Status: test version 0.2.1, 28 December 2026. Tested outside Obsidian, against a stand-in for the app. Its reading of notes was compared with answers recorded from Obsidian by the Footnote Shortcut project (Comprehensive-Jason/obsidian-footnotes). To run that comparison, set `ANSWERS` to that project's `test/obsidian-answers` folder.

## Credits

Ideas came from Footnote Inline Editor (kebl3541) and Footnote Shortcut. No code was copied from either.

The way to put Obsidian's own editor in a box, and the care it takes to keep that editor from being taken for the open note, follow Better Footnote (AlcatrazYU, MIT). Its license is in `licenses/better-footnote.txt`. Obsidian doesn't document this editor, so an update could take it away. The box then falls back to drawn text and a plain field.
