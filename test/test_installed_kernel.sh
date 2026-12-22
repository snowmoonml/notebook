#!/bin/sh
# SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
# SPDX-License-Identifier: Apache-2.0

set -eu

scratch=$(mktemp -d /tmp/sminstall.XXXXXX)
trap 'rm -rf "$scratch"' EXIT
trap 'exit 1' HUP INT TERM

unset DESTDIR
"$1" --install "$2" --prefix "$scratch/original prefix" --component SnowmoonRuntime
prefix="$scratch/relocated prefix"
mv "$scratch/original prefix" "$prefix"
if [ "${5:-OFF}" = ON ]; then
    output=$("$prefix/$4/snowmoon-notebook" --help)
    case "$output" in 'Usage: snowmoon notebook '*) ;; *) printf '%s\n' "$output" >&2; exit 1 ;; esac
fi
if [ -n "${6:-}" ]; then
    (unset LUA_PATH LUA_INIT LUA_INIT_5_1; "$prefix/$4/snowmoon-kernel" --kernelspec) > "$scratch/bundled-kernel.json"
    grep -q '"display_name":"Snowmoon LuaJIT"' "$scratch/bundled-kernel.json"
fi
sh test/test_luajit_kernel.sh "$3" "$prefix/$4/snowmoon-kernel" tcp
