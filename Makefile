# SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
# SPDX-License-Identifier: Apache-2.0

LUAJIT_REVISION := $(shell cat third-party/luajit.commit)
LUAJIT_BUILD := build/luajit/$(LUAJIT_REVISION)
LUAJIT_SOURCE := $(LUAJIT_BUILD)/source
LUAJIT_PREFIX := $(CURDIR)/$(LUAJIT_BUILD)/install
LUAJIT := $(LUAJIT_PREFIX)/bin/luajit
BROWSER_BUILD ?= build/browser
PORT ?= 8765
WORKSPACE ?=
CMAKE_ARGS ?=
BUNDLE_DKJSON ?= 0
DKJSON := build/rocks/share/lua/5.1/dkjson.lua
WEB_DEPS := bridge/web/node_modules/.snowmoon-ready
ROCK_TREE := $(CURDIR)/build/rocks
NOTEBOOK_LUA_PATH = $(ROCK_TREE)/share/lua/5.1/?.lua;$${LUA_PATH:-;}
install_dkjson = luarocks --lua-dir="$(LUAJIT_PREFIX)" --lua-version=5.1 --tree="$(ROCK_TREE)" install dkjson 2.11-1
ifeq ($(shell uname -s),Darwin)
export MACOSX_DEPLOYMENT_TARGET ?= 11.0
endif

.PHONY: luajit luajit-kernel test-luajit-kernel build browser run landing
luajit: $(LUAJIT_BUILD)/install/.ready

build: luajit $(WEB_DEPS) $(if $(filter 1,$(BUNDLE_DKJSON)),$(DKJSON))
	@LUA_PATH="$(NOTEBOOK_LUA_PATH)" "$(LUAJIT)" -e 'require("dkjson")' >/dev/null 2>&1 || $(install_dkjson)
	cmake -S . -B "$(BROWSER_BUILD)" -DSNOWMOON_BUILD_BRIDGE=ON \
		$(if $(filter 1,$(BUNDLE_DKJSON)),-DSNOWMOON_DKJSON_FILE="$(CURDIR)/$(DKJSON)") $(CMAKE_ARGS)
	cmake --build "$(BROWSER_BUILD)" --parallel

$(DKJSON): | luajit
	$(install_dkjson)

$(WEB_DEPS): bridge/web/package.json bridge/web/pnpm-lock.yaml
	pnpm --dir bridge/web install --frozen-lockfile --prefer-offline
	touch "$@"

browser: build

landing:
	pnpm --dir landing install --frozen-lockfile --prefer-offline
	pnpm --dir landing typecheck
	pnpm --dir landing build

run: export SNOWMOON_RUN_PORT = $(PORT)
run: export SNOWMOON_RUN_WORKSPACE = $(WORKSPACE)
run: build
	@set -- --port "$$SNOWMOON_RUN_PORT"; \
	if [ -n "$$SNOWMOON_RUN_WORKSPACE" ]; then set -- "$$@" --workspace "$$SNOWMOON_RUN_WORKSPACE"; fi; \
	LUA_PATH="$(NOTEBOOK_LUA_PATH)" exec "$(BROWSER_BUILD)/snowmoon-bridge" "$$@"

luajit-kernel: luajit build/luajit-kernel/heartbeat.so

build/luajit-kernel/heartbeat.so: kernel-lua/heartbeat.c kernel-lua/line_plot.c kernel-lua/line_plot.h Makefile
	mkdir -p "$(@D)"
	$(CC) -std=c99 -O2 -Wall -Wextra -shared -fPIC -pthread $$(pkg-config --cflags libzmq gdlib) \
		-Wl,-rpath,$$(pkg-config --variable=libdir libzmq) -o "$@" $(filter %.c,$^) $$(pkg-config --libs libzmq gdlib) -lm

test-luajit-kernel: luajit-kernel
	sh test/test_luajit_kernel.sh "$(LUAJIT)"

$(LUAJIT_BUILD)/install/.ready:
	mkdir -p "$(LUAJIT_SOURCE)"
	git -C "$(LUAJIT_SOURCE)" init -q
	git -C "$(LUAJIT_SOURCE)" cat-file -e "$(LUAJIT_REVISION)^{commit}" 2>/dev/null || \
		git -C "$(LUAJIT_SOURCE)" fetch --no-tags https://luajit.org/git/luajit.git refs/heads/v2.1
	git -C "$(LUAJIT_SOURCE)" checkout --quiet --detach "$(LUAJIT_REVISION)"
	$(MAKE) -C "$(LUAJIT_SOURCE)" PREFIX="$(LUAJIT_PREFIX)"
	$(MAKE) -C "$(LUAJIT_SOURCE)" PREFIX="$(LUAJIT_PREFIX)" install
	"$(LUAJIT)" -e 'assert(require("ffi").abi("gc64"), "Snowmoon requires GC64")'
	touch "$@"
