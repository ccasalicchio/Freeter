#!/usr/bin/env bash
# Copyright: (c) 2026, Freeter contributors
# GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
#
# Uploads the packaged installers in <dir> to the release with id <release-id>.
# The CD jobs upload by id because looking a draft up by tag (what
# electron-builder's GitHub publisher does) can miss it while GitHub's API
# lags; each platform job then created its own draft (3.0.0-alpha.5/.6).
# An asset that is already there (a re-run job) is replaced.
#
# usage: upload-release-assets.sh <release-id> <dir>
# env:   GITHUB_TOKEN, GITHUB_REPOSITORY (owner/name)
set -euo pipefail

id="${1:?release id}"
dir="${2:?artifact dir}"
api="https://api.github.com/repos/$GITHUB_REPOSITORY/releases"
uploads="https://uploads.github.com/repos/$GITHUB_REPOSITORY/releases/$id/assets"
auth=(-H "Authorization: Bearer $GITHUB_TOKEN" -H "Accept: application/vnd.github+json")

shopt -s nullglob
files=("$dir"/*.msi "$dir"/*.zip "$dir"/*.tar.xz "$dir"/*.dmg "$dir"/*.dmg.blockmap "$dir"/latest*.yml)
if [ ${#files[@]} -eq 0 ]; then
  echo "::error::no installers found in $dir"
  exit 1
fi

delete_existing() {
  local name="$1" asset_id
  asset_id=$(curl -sSf "${auth[@]}" "$api/$id/assets?per_page=100" \
    | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const a=JSON.parse(s).find(x=>x.name===process.argv[1]);if(a)console.log(a.id)})" "$name")
  if [ -n "$asset_id" ]; then
    echo "replacing existing $name"
    curl -sSf -X DELETE "${auth[@]}" "$api/assets/$asset_id" >/dev/null
  fi
}

for f in "${files[@]}"; do
  name=$(basename "$f")
  for attempt in 1 2 3 4; do
    code=$(curl -sS -o upload-response.json -w '%{http_code}' -X POST "${auth[@]}" \
      -H "Content-Type: application/octet-stream" --data-binary @"$f" \
      "$uploads?name=$name" || echo 000)
    if [ "$code" = 201 ]; then
      echo "uploaded $name"
      break
    fi
    if [ "$code" = 422 ]; then
      delete_existing "$name"
    elif [ "$attempt" = 4 ]; then
      echo "::error::uploading $name failed with HTTP $code: $(cat upload-response.json)"
      exit 1
    else
      echo "uploading $name: HTTP $code, retrying"
      sleep $((attempt * 10))
    fi
  done
  if [ "$code" != 201 ]; then
    echo "::error::could not upload $name (HTTP $code)"
    exit 1
  fi
done
rm -f upload-response.json
