# The checks of the box again, on the finished dist/main.js: once with the editor's Undo in reach, and once without.
set -e
cd "$(dirname "$0")/.."
cm=./node_modules/@codemirror
same="--alias:@codemirror/state=$cm/state/dist/index.js --alias:@codemirror/view=$cm/view/dist/index.js"
common="--bundle --alias:obsidian=./test/fake-obsidian.ts --format=esm --log-level=error"
npx esbuild test/entry-built.ts $common $same --alias:@codemirror/commands=$cm/commands/dist/index.js --outfile=out/built.mjs
npx esbuild test/entry-built.ts $common $same --outfile=out/built-apart.mjs
for bundle in built built-apart; do BUNDLE=../out/$bundle.mjs node --test --test-reporter=spec test/app.test.mjs test/boxes.test.mjs test/undo.test.mjs test/touch.test.mjs; done
