#!/usr/bin/env bash
# SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
# SPDX-License-Identifier: Apache-2.0

set -euo pipefail

fail() { printf 'Snowmoon Notebook: %s\n' "$*" >&2; exit 1; }

install_macos_dependencies() {
    local brew package brew_prefix openssl_prefix
    local packages=(cmake pkgconf zeromq gd openssl@3 nlohmann-json node@22 luarocks)
    local missing=()
    brew=$(command -v brew || true)
    if [ -z "$brew" ]; then
        if [ "$(uname -m)" = arm64 ]; then brew=/opt/homebrew/bin/brew
        else brew=/usr/local/bin/brew; fi
    fi
    if [ ! -x "$brew" ]; then
        [ "$(uname -m)" = arm64 ] || fail 'Homebrew bootstrap requires Apple Silicon. On Intel, use existing build dependencies with --skip-system-deps.'
        printf '%s\n' 'Installing Homebrew to set up the native build dependencies.'
        curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh -o "$scratch/homebrew.sh"
        if ( : </dev/tty ) 2>/dev/null; then
            /bin/bash "$scratch/homebrew.sh" </dev/tty
        else
            /bin/bash "$scratch/homebrew.sh"
        fi
    fi
    [ -x "$brew" ] || fail 'Homebrew is unavailable. Follow its setup instructions and rerun the installer.'
    for package in "${packages[@]}"; do
        if [ -z "$("$brew" list --versions "$package" 2>/dev/null || true)" ]; then missing+=("$package"); fi
    done
    if [ "${#missing[@]}" -gt 0 ]; then
        HOMEBREW_NO_AUTO_UPDATE=1 HOMEBREW_NO_INSTALL_CLEANUP=1 "$brew" install "${missing[@]}"
    fi
    brew_prefix=$("$brew" --prefix)
    openssl_prefix=$("$brew" --prefix openssl@3)
    export PATH="$("$brew" --prefix node@22)/bin:$brew_prefix/bin:$PATH"
    export PKG_CONFIG_PATH="$brew_prefix/lib/pkgconfig:$openssl_prefix/lib/pkgconfig${PKG_CONFIG_PATH:+:$PKG_CONFIG_PATH}"
    export CMAKE_PREFIX_PATH="$brew_prefix:$openssl_prefix${CMAKE_PREFIX_PATH:+:$CMAKE_PREFIX_PATH}"
}

install_linux_dependencies() {
    local package
    local packages=(build-essential ca-certificates cmake curl git libgd-dev libssl-dev libzmq3-dev
                    luarocks nlohmann-json3-dev nodejs npm pkg-config)
    local missing=() apt=(apt-get)
    command -v apt-get >/dev/null 2>&1 || fail 'Automatic Linux setup uses APT. Install the listed build dependencies and rerun with --skip-system-deps.'
    for package in "${packages[@]}"; do
        if [ "$(dpkg-query -W -f='${db:Status-Status}' "$package" 2>/dev/null || true)" != installed ]; then
            missing+=("$package")
        fi
    done
    if [ "${#missing[@]}" -eq 0 ]; then return; fi
    if [ "$(id -u)" -ne 0 ]; then
        command -v sudo >/dev/null 2>&1 || fail 'Install the APT build dependencies as an administrator, then rerun.'
        apt=(sudo apt-get)
    fi
    printf 'Installing required APT packages: %s\n' "${missing[*]}"
    "${apt[@]}" update
    "${apt[@]}" install -y --no-install-recommends "${missing[@]}"
}

main() {
    local prefix="${HOME}/.local" install_system=1 build_only=0 source_dir command build_dir
    while [ "$#" -gt 0 ]; do
        case "$1" in
            --prefix)
                [ "$#" -ge 2 ] && [ -n "$2" ] || fail '--prefix needs a directory'
                prefix=$2; shift ;;
            --skip-system-deps) install_system=0 ;;
            --build-only) build_only=1 ;;
            -h|--help)
                printf '%s\n' 'Usage: scripts/install-from-source.sh [--build-only | --prefix DIR] [--skip-system-deps]' \
                    'Builds Snowmoon Notebook and installs it under $HOME/.local by default.'
                return ;;
            *) fail "Unknown option $1. Use --help." ;;
        esac
        shift
    done
    case "$prefix" in /*) ;; *) prefix="$PWD/$prefix" ;; esac
    source_dir=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
    [ -f "$source_dir/third-party/luajit.commit" ] || fail 'Run scripts/install-from-source.sh from the Notebook checkout.'

    scratch=$(mktemp -d "${TMPDIR:-/tmp}/snowmoon-install.XXXXXX")
    trap 'rm -rf -- "$scratch"' EXIT
    if [ "$install_system" -eq 1 ]; then
        case "$(uname -s)" in
            Darwin) install_macos_dependencies ;;
            Linux) install_linux_dependencies ;;
            *) fail 'Use macOS or Linux for a native Notebook build.' ;;
        esac
    fi
    for command in curl git make cc c++ cmake pkg-config node npm luarocks; do
        command -v "$command" >/dev/null 2>&1 || fail "Missing build tool: $command"
    done
    cd "$source_dir"
    if [ "$(pnpm --version 2>/dev/null || true)" != 9.0.0 ]; then
        npm install --prefix "$scratch/tools" --no-audit --no-fund pnpm@9.0.0
        export PATH="$scratch/tools/node_modules/.bin:$PATH"
    fi

    if [ "$build_only" -eq 1 ]; then
        make build BUNDLE_DKJSON=1
        return
    fi
    build_dir=build/source-install
    make build BROWSER_BUILD="$build_dir" BUNDLE_DKJSON=1 \
        CMAKE_ARGS="-DBUILD_TESTING=OFF -DCMAKE_BUILD_TYPE=Release ${CMAKE_ARGS:-}"
    cmake --install "$build_dir" --prefix "$prefix" --component SnowmoonRuntime
    "$prefix/bin/snowmoon-notebook" --help >/dev/null
    "$prefix/bin/snowmoon-kernel" --kernelspec >/dev/null

    printf '\nInstalled Snowmoon Notebook in %s/bin\n' "$prefix"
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
