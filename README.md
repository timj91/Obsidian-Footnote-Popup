# Footnote Popup

Click or tap a footnote marker, and the footnote opens in a small box next to it, ready to read and edit.

![An Obsidian note with four footnote popups open, each with its name at the top and a check mark to close it](images/one-popup.png)

*Several footnotes open at once, one of them from a marker in a table.*

## What it does

- Opens footnotes from markers in text, tables and callouts, while editing (Live Preview) and in Reading view.
- Shows formatted Markdown in the box while you read and type, lists included.
- Grows with the text, stays on screen, and scrolls when a footnote gets long.
- Keeps several boxes open at once.
- Changes only the footnote you edited. It never renumbers, moves or deletes footnotes.
- Keeps both texts if the footnote changed elsewhere, for example through a sync, while you were typing in the box.

![A footnote popup just below the marker it belongs to, with two asterisks on each side of its bold words](images/several-popups.png)

*The box opens at the marker. Markdown signs show only where the cursor is.*

![A long footnote with a bullet list and italic, struck-out and bold words in a popup, and a second popup below a callout](images/long-footnote.png)

*A long footnote being written, and a second one opened from a callout.*

## How to use it

| To | Do this |
| --- | --- |
| Open a footnote | Click or tap its marker |
| Save and close one box | Press Esc or Cmd/Ctrl+Enter, or click the check mark or the marker |
| Save and close all boxes | Click anywhere else |
| Keep a box open while you work in the note | Drag it by its top edge |
| Make text bold or italic | Cmd/Ctrl+B or Cmd/Ctrl+I |
| Undo or redo | Cmd/Ctrl+Z or Cmd/Ctrl+Shift+Z. On a phone or tablet, tap the arrows in the box |
| Write a missing footnote | Click the marker and type. The footnote is added at the end of the note |
| Get what Obsidian does on a click | Cmd/Ctrl-click the marker |

What you write goes into the note when the box closes or you move to something else. Undo in a box also takes back edits from earlier boxes of the same footnote, until you quit Obsidian. It doesn't touch the rest of the note.

In Source mode a click only places the cursor. Use the command **Open footnote at cursor** there. The command has no hotkey until you give it one.

## What it doesn't do yet

- Open footnotes written inside the sentence, `^[like this]`.
- Open footnotes whose text is part of a list in the note. Lists inside a footnote work.

It has been tried on macOS and on an iPhone. iPad, Android, Windows and Linux are untested.

## Good to know

The box uses Obsidian's own editor, which Obsidian doesn't document for plugins. An Obsidian update could make that editor unavailable. The box then shows the formatted text, and a click on it opens a plain text field. Footnotes are saved the same way in both cases.

If a text can't be saved as one footnote, the note stays as it was, and the text is copied to the clipboard with a message.

The plugin makes no network connections, needs no account and collects nothing.

## Install

In Obsidian, open **Settings → Community plugins → Browse**, search for **Footnote Popup**, then choose **Install** and **Enable**.

To install it by hand, download `main.js`, `manifest.json` and `styles.css` from the latest release into the folder `.obsidian/plugins/footnote-popup` in your vault. Then switch the plugin on under **Settings → Community plugins**.

It needs Obsidian 1.14.4 or later.

## Build it yourself

`npm install`, then `npm test` and `npm run build`. The plugin lands in `dist/`. `npm run test:built` builds it and runs the same checks on the finished file.

The tests run outside Obsidian, against a stand-in for the app in `test/fake-obsidian.ts`. One of them compares how the plugin reads notes with answers recorded from Obsidian by [Footnote Shortcut](https://github.com/Comprehensive-Jason/obsidian-footnotes). It runs when `ANSWERS` points to that project's `test/obsidian-answers` folder.

## Credits

- [Better Footnote](https://github.com/AlcatrazYU/better-footnote) by AlcatrazYU (MIT): the way to put Obsidian's editor in a box, and to keep that editor from being taken for the open note. Its license is in [licenses/better-footnote.txt](licenses/better-footnote.txt).
- Footnote Inline Editor by kebl3541, and Footnote Shortcut: ideas. No code was copied from either.

## License

[MIT](LICENSE)
