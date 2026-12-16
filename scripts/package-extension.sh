#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
output=${1:-.build}
mkdir -p "$output"
staging=$(mktemp -d "$output/store-zip.XXXXXX")
trap 'rm -rf "$staging"' EXIT

set -- manifest.json background.js image-validation.js setup.html setup.js \
  selected-tabs.js clean-link.js preview.html preview.js \
  icon-16.png icon-32.png icon-48.png icon-128.png logo-light.svg logo-dark.svg
for file do
  cp "dist/$file" "$staging/$file"
done

(
  cd "$staging"
  # Keep ZIP metadata independent of checkout times and file modes.
  export TZ=UTC0
  chmod 644 "$@"
  touch -t 198001010000 "$@"
  zip -q -MM -X airdrop-extension.zip "$@"
  shasum -a 256 airdrop-extension.zip > airdrop-extension.zip.sha256
)
mv "$staging/airdrop-extension.zip" "$staging/airdrop-extension.zip.sha256" "$output/"
