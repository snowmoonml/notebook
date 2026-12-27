#!/usr/bin/env bash
# SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
# SPDX-License-Identifier: Apache-2.0

set -euo pipefail

build=${1:-build/release}
output=${2:-build/releases}
scratch=$(mktemp -d "${TMPDIR:-/tmp}/snowmoon-release.XXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
case "$(uname -s)" in
    Darwin) os=darwin ;;
    Linux) os=linux ;;
    *) printf '%s\n' 'Release packaging supports macOS and Linux.' >&2; exit 1 ;;
esac
case "$(uname -m)" in
    arm64|aarch64) arch=arm64 ;;
    x86_64|amd64) arch=x86_64 ;;
    *) printf '%s\n' 'Unsupported architecture.' >&2; exit 1 ;;
esac

archive="snowmoon-notebook-$os-$arch.tar.gz"
cmake --install "$build" --component SnowmoonRuntime --prefix "$scratch/notebook"
test -f "$scratch/notebook/libexec/snowmoon-notebook/dkjson.lua"
test -e "$scratch/notebook/libexec/snowmoon-notebook/runtime-zmq"
test -e "$scratch/notebook/libexec/snowmoon-notebook/runtime-crypto"
"$scratch/notebook/bin/snowmoon-notebook" --help >/dev/null
(unset LUA_PATH LUA_INIT LUA_INIT_5_1; "$scratch/notebook/bin/snowmoon-kernel" --kernelspec) >/dev/null
mkdir -p -- "$output"
COPYFILE_DISABLE=1 tar -czf "$output/$archive" -C "$scratch/notebook" bin libexec share
cp "$(dirname -- "$0")/../install.sh" "$output/install.sh"
(
    cd -- "$output"
    if command -v sha256sum >/dev/null 2>&1; then sha256sum "$archive"; else shasum -a 256 "$archive"; fi
) > "$output/$archive.sha256"
printf '%s\n' "$output/$archive" "$output/$archive.sha256" "$output/install.sh"
