#!/usr/bin/env bash
# npm run package:host (Phase 7D): the zip that is uploaded to the host and
# unzipped in the app's folder there. Only what the running app uses (owner,
# 2026-12-25): the startup file, the package list and lock file, the
# settings file, all taken from HEAD (git archive), so nothing uncommitted
# gets in; and the production build in .next without its cache. No docs,
# source, tests or scripts: the build holds the compiled app. On the host,
# cPanel's "Run NPM Install" installs the packages for its own system.
# The zip and the build log go in deploy/ (owner, 2026-12-25), which git
# ignores.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -n "$(git status --porcelain)" ]; then
  echo "Refusing to package: commit or put away every change first, so the build is the committed code."
  exit 1
fi

commit="$(git rev-parse --short HEAD)"
out="deploy"
zip_file="$out/Tavren Holt-$commit.zip"
mkdir -p "$out"
rm -f "$zip_file"

echo "Building commit $commit for production..."
rm -rf .next
npx next build > "$out/build.log" 2>&1 || { echo "The build failed: see $out/build.log"; exit 1; }

# Nothing from this computer may be baked into the built pages.
if grep -rIl --include='*.html' --include='*.body' --include='*.rsc' -e 'localhost' -e '/Users/' .next/server 2>/dev/null | head -1 | grep -q .; then
  echo "Refusing to package: a built page mentions localhost or a path on this computer."
  exit 1
fi

RUNTIME_FILES=(app.js package.json package-lock.json next.config.mjs)
git archive --format=zip -o "$zip_file" HEAD "${RUNTIME_FILES[@]}"
zip -qr "$zip_file" .next -x '.next/cache/*' -x '.next/trace' -x '.next/trace-build'

# The zip holds those files and .next, nothing else.
if unzip -Z1 "$zip_file" | grep -vE '^\.next/' | grep -vxE 'app\.js|package\.json|package-lock\.json|next\.config\.mjs' | head -1 | grep -q .; then
  echo "Refusing: the zip holds a file that must stay on this computer."
  rm -f "$zip_file"
  exit 1
fi

echo "Packaged: $zip_file ($(du -h "$zip_file" | cut -f1), $(unzip -Z1 "$zip_file" | wc -l | tr -d ' ') files, commit $commit)."
