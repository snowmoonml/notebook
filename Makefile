LUAJIT_REVISION := $(shell cat third-party/luajit.commit)
LUAJIT_BUILD := build/luajit/$(LUAJIT_REVISION)
LUAJIT_SOURCE := $(LUAJIT_BUILD)/source
LUAJIT_PREFIX := $(CURDIR)/$(LUAJIT_BUILD)/install
LUAJIT := $(LUAJIT_PREFIX)/bin/luajit
ifeq ($(shell uname -s),Darwin)
export MACOSX_DEPLOYMENT_TARGET ?= 11.0
endif

.PHONY: luajit luajit-kernel test-luajit-kernel
luajit: $(LUAJIT_BUILD)/install/.ready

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
