# Snowmoon Notebook

Snowmoon Notebook is a local browser notebook and standalone Jupyter kernel
for LuaJIT. Work with Lua and Markdown cells, inspect tensors, explore data with
sliders and plots, and save your work as `.ipynb` or export it to HTML.
Each browser tab runs its cells in a separate native LuaJIT process.

## Run in the browser

Use a 64-bit macOS or Linux host. The build needs Git, Make, C and C++17
compilers, CMake 3.24+, pkg-config, ZeroMQ, libgd, OpenSSL, nlohmann_json,
Node.js, and pnpm. The kernel also needs the [dkjson Lua module](https://dkolf.de/dkjson-lua/).
Use the instructions below to install it locally with LuaRocks, or put an
existing `dkjson.lua` on LuaJIT's module path.

Run these commands from the checkout.

```sh
make luajit
luajit_prefix="$PWD/build/luajit/$(cat third-party/luajit.commit)/install"
luarocks --lua-dir="$luajit_prefix" --lua-version=5.1 \
  --tree="$PWD/build/rocks" install dkjson
export LUA_PATH="$PWD/build/rocks/share/lua/5.1/?.lua;;"

pnpm --dir bridge/web install --frozen-lockfile
cmake -S . -B build -DSNOWMOON_BUILD_BRIDGE=ON
cmake --build build --parallel
./build/snowmoon-bridge
```

If your libraries are in a custom prefix, set `PKG_CONFIG_PATH` for ZeroMQ
and libgd and pass `-DCMAKE_PREFIX_PATH=/path/to/prefix` to CMake. CMake fetches
the pinned CivetWeb HTTP server during configuration.

Open [http://127.0.0.1:8765](http://127.0.0.1:8765). Press **Shift+Enter** to run
a cell. Try `x = 2 + 3` in one cell and `x * 10` in the next to see the kernel
reuse the variable and display `50`.

### Install the browser launcher

```sh
cmake --install build --prefix "$HOME/.local"
export PATH="$HOME/.local/bin:$PATH"
snowmoon-notebook --workspace "$PWD/examples"
```

The workspace sets the starting directory for Lua and the **Project files**
sidebar. The bridge serves the local loopback address. Lua cells run with
your OS permissions, so open notebooks you trust.

If the [Snowmoon ML launcher](https://github.com/snowmoonml/snowmoon-engine)
is also on `PATH`, you can use `snowmoon notebook --workspace "$PWD/examples"`.

## Use the Jupyter kernel

For a kernel-only build, run `make luajit` and set up dkjson as above.
Then configure a separate build directory with the browser bridge off.

```sh
cmake -S . -B build/kernel -DSNOWMOON_BUILD_BRIDGE=OFF
cmake --build build/kernel --parallel
cmake --install build/kernel --prefix "$HOME/.local"
mkdir -p build/kernelspec/snowmoon-lua
"$HOME/.local/bin/snowmoon-kernel" --kernelspec > build/kernelspec/snowmoon-lua/kernel.json
jupyter kernelspec install --user build/kernelspec/snowmoon-lua
```

Select **Snowmoon LuaJIT** in Jupyter. Keep dkjson on the module path in the
environment that launches Jupyter. Node.js, pnpm, and nlohmann_json are
build dependencies of the browser bridge only.

## Train a model in a notebook

Add an absolute path to a Snowmoon ML checkout to `LUA_PATH` before starting the
bridge or Jupyter. An installed engine's `share/lua/5.1/?.lua` works too.

```sh
export LUA_PATH="/path/to/snowmoon-engine/?.lua;${LUA_PATH:-;}"
```

Open [Fit a line with Snowmoon](examples/fit-a-line.ipynb) and choose
**Run all**. Then change the learning-rate slider and run from the training
cell to see how it changes the loss curve. The [Notebook guide](docs/guide.md)
covers file handling, interrupts, widgets, rich outputs, and larger examples.

## Contribute

- Run `ctest --test-dir build --output-on-failure` for the browser build, or
  point CTest to `build/kernel` for the standalone kernel build. The suite
  tests signed messages, kernel execution, interrupts, and the installed kernel.
  Set `-DSNOWMOON_ML_DIR=/path/to/snowmoon-engine` at configure time to enable
  the tensor integration test.
- Run `pnpm --dir bridge/web typecheck` for frontend changes. Include a short
  reproduction and a screenshot or recording for a visible UI change.
- Start in [`kernel-lua/`](kernel-lua/) for Lua execution and Jupyter messaging,
  [`bridge/`](bridge/) for the local server, or [`bridge/web/`](bridge/web/) for
  the React editor and notebook file handling.

Snowmoon Notebook uses the [BSD 3-Clause license](LICENSE).
See the [editor attribution](third-party/editor-notice.txt) for bundled code.
