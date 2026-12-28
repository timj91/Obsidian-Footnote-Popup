set -e
cd "$(dirname "$0")/.."
npx tsc --noEmit -p .
npx esbuild src/footnotes.ts --format=esm --outfile=out/footnotes.mjs --log-level=error
npx esbuild src/popup.ts --bundle --alias:obsidian=./test/fake-obsidian.ts --format=esm --outfile=out/popup.mjs --log-level=error
npx esbuild test/entry.ts --bundle --alias:obsidian=./test/fake-obsidian.ts --format=esm --outfile=out/bundle.mjs --log-level=error
npx esbuild src/markers.ts --bundle --alias:obsidian=./test/fake-obsidian.ts --format=esm --outfile=out/markers.mjs --log-level=error
node --test --test-reporter=spec test/*.test.mjs
