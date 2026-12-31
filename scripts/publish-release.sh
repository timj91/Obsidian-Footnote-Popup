#!/bin/bash
# Creates the GitHub release VERSION from the branch release-files-VERSION, which scripts/stage-release.sh makes.
#   scripts/publish-release.sh 1.0.0
# Obsidian needs the tag to be the version alone, with no "v". Needs git and a signed-in gh.
set -euo pipefail
V=${1:?which version?} REPO=${REPO:-timj91/Obsidian-Footnote-Popup}
[[ "$V" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "A version looks like 1.0.0."; exit 1; }
B=release-files-$V URL=${URL:-https://github.com/$REPO.git}
sum() { if command -v sha256sum >/dev/null; then sha256sum -c "$1"; else shasum -a 256 -c "$1"; fi; }
T=$(mktemp -d) && trap 'rm -rf "$T"' EXIT

if gh release view "$V" -R "$REPO" >/dev/null 2>&1; then echo "$V is already released, or waits as a draft. Nothing was changed."; exit 1; fi
git clone -q --depth 1 --branch "$B" "$URL" "$T/in"
cd "$T/in" && sum SHA256SUMS
grep -q "\"version\": \"$V\"" manifest.json || { echo "manifest.json names another version."; exit 1; }
# a draft first, so that nobody sees a release with files missing
gh release create "$V" main.js manifest.json styles.css -R "$REPO" --draft --target "$(cat COMMIT)" --title "$V" --notes-file NOTES.md
gh release edit "$V" -R "$REPO" --draft=false --latest
mkdir "$T/back" && cd "$T/back" && gh release download "$V" -R "$REPO" && sum "$T/in/SHA256SUMS"
echo "Released: https://github.com/$REPO/releases/tag/$V"
# the release has the files now
gh api -X DELETE "repos/$REPO/git/refs/heads/$B" && echo "Deleted the branch $B"
