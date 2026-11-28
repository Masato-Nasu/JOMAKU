#!/bin/sh
set -eu
cd "$(dirname "$0")"
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
cp ../index.html "$stage/"
npx --yes wrangler@4 pages deploy "$stage" --project-name masato-jomaku --branch main
