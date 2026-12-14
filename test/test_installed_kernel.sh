#!/bin/sh
set -eu

scratch=$(mktemp -d /tmp/sminstall.XXXXXX)
trap 'rm -rf "$scratch"' EXIT
trap 'exit 1' HUP INT TERM

unset DESTDIR
"$1" --install "$2" --prefix "$scratch/original prefix"
prefix="$scratch/relocated prefix"
mv "$scratch/original prefix" "$prefix"
if [ "${5:-OFF}" = ON ]; then
    output=$("$prefix/$4/snowmoon-notebook" --help)
    case "$output" in 'Usage: snowmoon-notebook '*) ;; *) printf '%s\n' "$output" >&2; exit 1 ;; esac
fi
sh test/test_luajit_kernel.sh "$3" "$prefix/$4/snowmoon-kernel" tcp
