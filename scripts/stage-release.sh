#!/bin/bash
# Tests and builds the version in manifest.json, and puts its files on the branch release-files-VERSION.
# scripts/publish-release.sh turns that branch into a GitHub release.
# Run it from a clean, pushed main. Needs git and Node.
set -euo pipefail
cd "$(dirname "$0")/.."
V=$(node -p 'require("./manifest.json").version')
B=release-files-$V NOTES=release-notes/$V.md
[ "$V" = "$(node -p 'require("./package.json").version')" ] || { echo "manifest.json and package.json name different versions."; exit 1; }
[ -s "$NOTES" ] || { echo "$NOTES is missing."; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "There are uncommitted changes."; exit 1; }
git fetch -q origin main
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || { echo "This isn't the main that is on GitHub."; exit 1; }
if git ls-remote --exit-code origin "refs/tags/$V" >/dev/null; then echo "$V is already released."; exit 1; fi

npm ci && npm test && npm run test:built
T=$(mktemp -d) && trap 'rm -rf "$T"' EXIT
cp dist/main.js dist/manifest.json dist/styles.css "$T"
cp "$NOTES" "$T/NOTES.md"
git rev-parse HEAD > "$T/COMMIT"
(cd "$T" && if command -v sha256sum >/dev/null; then sha256sum main.js manifest.json styles.css; else shasum -a 256 main.js manifest.json styles.css; fi > SHA256SUMS)
# a branch of its own, with no history, made without touching the checked-out files
export GIT_INDEX_FILE="$T/.index"
git --work-tree="$T" add -f main.js manifest.json styles.css NOTES.md COMMIT SHA256SUMS
C=$(git commit-tree "$(git write-tree)" -m "Files for release $V")
git push origin "$C:refs/heads/$B"
echo "Staged $V on $B"
