#!/usr/bin/env bash
# SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
# SPDX-License-Identifier: Apache-2.0

set -euo pipefail

fail() { printf 'Snowmoon Notebook: %s\n' "$*" >&2; exit 1; }

main() {
    local prefix="${HOME}/.local" archive= os arch asset tag expected actual install_dir target tool
    while [ "$#" -gt 0 ]; do
        case "$1" in
            --prefix|--archive)
                [ "$#" -ge 2 ] && [ -n "$2" ] || fail "$1 needs a path"
                if [ "$1" = --prefix ]; then prefix=$2; else archive=$2; fi
                shift ;;
            -h|--help)
                printf '%s\n' 'Usage: install.sh [--prefix DIR] [--archive FILE]' \
                    'Installs a checked prebuilt release. The default prefix is $HOME/.local.'
                return ;;
            *) fail "Unknown option $1. Use --help." ;;
        esac
        shift
    done
    case "$prefix" in /*) ;; *) prefix="$PWD/$prefix" ;; esac
    case "$(uname -s)" in
        Darwin) os=darwin ;;
        Linux) os=linux ;;
        *) fail 'The prebuilt installer supports macOS and Linux.' ;;
    esac
    case "$(uname -m)" in
        arm64|aarch64) arch=arm64 ;;
        x86_64|amd64) arch=x86_64 ;;
        *) fail 'Unsupported architecture. See the source build instructions.' ;;
    esac
    asset="snowmoon-notebook-$os-$arch.tar.gz"
    scratch=$(mktemp -d "${TMPDIR:-/tmp}/snowmoon-download.XXXXXX")
    staging= lock=
    trap 'rm -rf -- "$scratch"; if [ -n "$staging" ]; then rm -rf -- "$staging"; fi; if [ -n "$lock" ]; then rm -rf -- "$lock"; fi' EXIT
    trap 'exit 1' HUP INT TERM

    if [ -z "$archive" ]; then
        archive="$scratch/$asset"
        printf 'Downloading Snowmoon Notebook for %s/%s\n' "$os" "$arch"
        if command -v gh >/dev/null 2>&1 && gh auth status --hostname github.com >/dev/null 2>&1; then
            tag=$(gh release view --repo snowmoonml/notebook --json tagName --jq .tagName) \
                || fail 'No prebuilt release is available. See the source build instructions.'
            gh release download "$tag" --repo snowmoonml/notebook --dir "$scratch" --pattern "$asset" --pattern "$asset.sha256"
        else
            local latest=https://github.com/snowmoonml/notebook/releases/latest/download
            curl -fsSL "$latest/$asset" -o "$archive" \
                || fail 'No public binary is available for this platform. For the private repo, sign in with GitHub CLI.'
            curl -fsSL "$latest/$asset.sha256" -o "$archive.sha256"
        fi
    fi

    [ -f "$archive" ] && [ -f "$archive.sha256" ] || fail 'Both the release archive and its .sha256 file are required.'
    [ "$(basename -- "$archive")" = "$asset" ] || fail "This platform requires $asset"
    read -r expected _ < "$archive.sha256"
    if command -v sha256sum >/dev/null 2>&1; then actual=$(sha256sum "$archive")
    else actual=$(shasum -a 256 "$archive"); fi
    actual=${actual%% *}
    [ "$actual" = "$expected" ] || fail 'SHA-256 mismatch. Nothing was installed.'

    install_dir="$prefix/libexec/snowmoon-notebook-releases"
    target="$install_dir/$actual"
    mkdir -p -- "$prefix/bin" "$install_dir"
    mkdir -- "$install_dir/.install-lock" || fail 'Another Snowmoon install is using this prefix.'
    lock="$install_dir/.install-lock"
    if [ -e "$install_dir/current" ] && [ ! -L "$install_dir/current" ]; then
        fail "$install_dir/current is not a release symlink. Use a different prefix."
    fi
    for tool in snowmoon-notebook snowmoon-kernel; do
        cat > "$lock/$tool" <<'LAUNCHER'
#!/bin/sh
set -eu
bin=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
exec "$bin/../libexec/snowmoon-notebook-releases/current/bin/${0##*/}" "$@"
LAUNCHER
        chmod +x "$lock/$tool"
        launcher="$prefix/bin/$tool"
        [ ! -L "$launcher" ] || fail "An existing launcher is at $launcher. Use a different prefix."
        if [ -e "$launcher" ]; then
            [ -f "$launcher" ] && cmp -s "$lock/$tool" "$launcher" ||
                fail "An existing launcher is at $launcher. Use a different prefix."
        fi
    done
    if [ ! -d "$target" ]; then
        staging=$(mktemp -d "$install_dir/.partial.XXXXXX")
        tar -xzf "$archive" -C "$staging"
        "$staging/bin/snowmoon-notebook" --help >/dev/null
        (unset LUA_INIT LUA_INIT_5_1 LUA_PATH; "$staging/bin/snowmoon-kernel" --kernelspec) >/dev/null
        mv -- "$staging" "$target"
        staging=
    fi

    ln -s -- "$actual" "$lock/current"
    if [ "$os" = darwin ]; then
        mv -fh -- "$lock/current" "$install_dir/current"
    else
        mv -fT -- "$lock/current" "$install_dir/current"
    fi
    for tool in snowmoon-notebook snowmoon-kernel; do
        if [ ! -e "$prefix/bin/$tool" ]; then
            ln -- "$lock/$tool" "$prefix/bin/$tool"
        fi
    done
    printf 'Installed Snowmoon Notebook in %s/bin\n' "$prefix"
    if ! command -v snowmoon >/dev/null 2>&1; then
        printf '%s\n' 'Install the Snowmoon CLI and add it to PATH.'
    fi
    case ":$PATH:" in
        *":$prefix/bin:"*) ;;
        *) printf 'Add %q to PATH.\n' "$prefix/bin" ;;
    esac
    printf '%s\n' 'Run snowmoon notebook'
}

main "$@"
