#!/bin/sh
# SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
# SPDX-License-Identifier: Apache-2.0

set -eu

scratch=$(mktemp -d /tmp/smlua.XXXXXX)
kernel=
cleanup() {
    if [ -n "$kernel" ]; then
        kill "$kernel" 2>/dev/null || :
        wait "$kernel" 2>/dev/null || :
    fi
    rm -rf "$scratch"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

"$1" test/kernel_connection.lua "${3:-ipc}" "$scratch/k" > "$scratch/connection.json"
if [ -n "${SNOWMOON_TEST_ML:-}" ]; then
    export LUA_PATH="$SNOWMOON_TEST_ML/?.lua;${LUA_PATH:-;}"
fi
launcher=${2:-kernel-lua/launch}
launcher=$(CDPATH='' cd -- "$(dirname -- "$launcher")" && pwd)/$(basename -- "$launcher")
"$launcher" --kernelspec > "$scratch/kernel.json"
(cd "$scratch" && exec "$launcher" -f connection.json) > "$scratch/kernel.log" 2>&1 &
kernel=$!
if ! "$1" test/luajit_wire.lua "$scratch/connection.json" "$scratch/kernel.json" "$launcher"; then
    cat "$scratch/kernel.log" >&2
    exit 1
fi
wait "$kernel"
kernel=
