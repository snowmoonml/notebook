# Snowmoon Notebook guide

See the [README](../README.md) for the quickest way to launch a notebook.

## One-command install

The installer selects a release archive for the operating system and CPU,
checks its SHA-256, and installs the two launchers under `$HOME/.local/bin`.
The archive contains the browser app, the pinned LuaJIT kernel, dkjson, and
its native dependencies. A platform needs a matching published archive.

For a public GitHub repository, the installer can be fetched directly.

```sh
curl -fsSL https://raw.githubusercontent.com/snowmoonml/notebook/main/install.sh | bash
```

While this repo is private, use the authenticated GitHub CLI command in the
[README](../README.md). For an offline install, keep the archive and its
`.sha256` file together and pass the archive to the installer. Both forms
accept `--prefix DIR`.

```sh
./install.sh --archive ./snowmoon-notebook-darwin-arm64.tar.gz
```

If `$HOME/.local/bin` is outside your `PATH`, launch Notebook with
`"$HOME/.local/bin/snowmoon-notebook"` or add the directory to `PATH`.

## Build from source

Run `./scripts/install-from-source.sh` to set up dependencies, build, and install
from the checkout. Add `--build-only` to build in `build/browser` without
installing the launchers. The setup uses Homebrew on Apple Silicon Mac and APT on
Debian 12+ or Ubuntu 24.04+. Homebrew's setup or APT may ask for administrator
access. Pass `--skip-system-deps` to use build dependencies you already have.

Use a 64-bit macOS or Linux host. Install Git, Make, CMake 3.24+, pkg-config,
a C compiler, and the development libraries for ZeroMQ, libgd, and OpenSSL.
The kernel needs [dkjson](https://dkolf.de/dkjson-lua/) on the LuaJIT module
path. Install LuaRocks if you want the build to fetch dkjson into `build/rocks`.

The browser build also needs a C++17 compiler, nlohmann_json, Node.js, and
pnpm. Run `make build` from the checkout. It builds the pinned LuaJIT, installs
dkjson if needed, installs the locked web dependencies, and compiles the
bridge in `build/browser`. The frontend dependency install runs again when the
manifest or lockfile changes, or when `node_modules` is removed. CMake caches
CivetWeb and rebuilds changed inputs in parallel. `make run` builds and starts
the bridge in the foreground.
Use `make run PORT=9000` for a different port or
`make run WORKSPACE=./examples` to open the examples as a project.

For libraries outside the default search paths, set `PKG_CONFIG_PATH` for
ZeroMQ and libgd and set `CMAKE_PREFIX_PATH` to the dependency prefix. You can
pass additional CMake options with `CMAKE_ARGS` when running Make, or configure
and build manually with the following commands.

```sh
make luajit
luajit_prefix="$PWD/build/luajit/$(cat third-party/luajit.commit)/install"
luarocks --lua-dir="$luajit_prefix" --lua-version=5.1 \
  --tree="$PWD/build/rocks" install dkjson 2.11-1
export LUA_PATH="$PWD/build/rocks/share/lua/5.1/?.lua;${LUA_PATH:-;}"

pnpm --dir bridge/web install --frozen-lockfile
cmake -S . -B build/browser -DSNOWMOON_BUILD_BRIDGE=ON
cmake --build build/browser --parallel
```

### Install the browser launcher

After `make build`, install to a user-owned prefix and put its `bin`
directory on `PATH`. If you installed dkjson in `build/rocks`, keep that Lua
module path available in the shell that launches Notebook.

```sh
cmake --install build/browser --prefix "$HOME/.local" --component SnowmoonRuntime
export PATH="$HOME/.local/bin:$PATH"
export LUA_PATH="$PWD/build/rocks/share/lua/5.1/?.lua;${LUA_PATH:-;}"
snowmoon-notebook
```

The bridge serves a local loopback address. Lua cells run with your OS
permissions, so open notebooks you trust.

### Install the Jupyter kernel

Run `make luajit` and set up dkjson as shown above. From the same checkout,
configure a separate build with the browser bridge off.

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
needed for the browser bridge build only.

### Run the tests

Use `ctest --test-dir build/browser --output-on-failure` after building the
browser app, or point CTest at `build/kernel` for the standalone build. Export
`LUA_PATH` as shown above if using checkout-local dkjson. The suite tests
signed Jupyter messages, kernel execution, interrupts, and the installed
launcher. Use `-DSNOWMOON_ML_DIR=/path/to/snowmoon-engine` at configure time
to add the tensor integration test.

### Build a release archive

Build natively on the platform the archive targets. The build fetches and
bundles dkjson in the archive.

```sh
make build BROWSER_BUILD=build/release BUNDLE_DKJSON=1 \
  CMAKE_ARGS='-DCMAKE_BUILD_TYPE=Release -DSNOWMOON_PORTABLE=ON'
./scripts/package-release.sh build/release
```

Upload both the archive and its matching `.sha256` file from `build/releases/`
to the same GitHub release. The asset name includes the operating system and
CPU architecture. Build on the oldest OS version you intend to support and
use native libraries compatible with that version. Verify each archive on its
target before publishing it.

### Use Snowmoon ML

Add an absolute path to the engine checkout to `LUA_PATH` before starting
Notebook. An installed engine's `share/lua/5.1/?.lua` works too.

```sh
export LUA_PATH="/path/to/snowmoon-engine/?.lua;${LUA_PATH:-;}"
```

## Cell execution and interrupts

Use **Shift+Enter** to run the current cell. **Run all** uses the current
LuaJIT session, while **Restart and run all** starts a fresh one. Choose
**Run from here** in a Lua cell's actions menu to run it and the Lua cells
below it. To move focus out of a cell editor, press **Escape** then **Tab**.

By default, **Stop** restarts the kernel. Set `SNOWMOON_INTERRUPTIBLE=1`
before starting the bridge to let Lua code stop cooperatively and preserve
session state. This mode runs LuaJIT in interpreter mode and falls back to
a restart when a blocking native call prevents the cell from responding.

To register a second kernel with cooperative interrupts enabled in Jupyter,
run these commands from the Notebook checkout after installing the kernel.

```sh
mkdir -p build/kernelspec/snowmoon-lua-interruptible
SNOWMOON_INTERRUPTIBLE=1 "$HOME/.local/bin/snowmoon-kernel" --kernelspec \
  > build/kernelspec/snowmoon-lua-interruptible/kernel.json
jupyter kernelspec install --user build/kernelspec/snowmoon-lua-interruptible
```

For a standalone kernel build using Make, use `make luajit-kernel` and
`make test-luajit-kernel`. The launcher accepts a Jupyter connection file as
`./kernel-lua/launch -f connection.json`. The `SNOWMOON_ZMQ_LIB` and
`SNOWMOON_CRYPTO_LIB` variables can point to shared libraries when your
loader needs explicit paths.

## Notebook files

Use **Open** to load Jupyter `.ipynb` notebooks containing Lua and
Markdown cells. Use **Save**, **Ctrl+S**, or **⌘S** to save. **Notebook
options** contains **New notebook**, **Save As**, and export commands.
Chromium can save directly to a chosen file and autosave after edits when
write access is available. Other browsers use file upload and download.
An external disk edit pauses autosave. Use **Save As** to keep a copy.

Snowmoon keeps a browser draft for recovery. After a reload, **Open** or
**Save** lets you select a file again. Opening a notebook restores its
cells and recorded outputs without running Lua. **Export .ipynb**
downloads an editable copy. **Export HTML** downloads a static report
with rendered Markdown, Lua source, and supported text and image outputs.
Live widgets are recreated by running their Lua cells.
New notebooks target the `snowmoon-lua` kernelspec.

## Existing-folder workspace

Start the bridge with an existing project folder:

```sh
./build/snowmoon-bridge 8765 --workspace "/path/to/project"
```

Open the sidebar from the button beside the Snowmoon logo, then select **Project files**.
Click a folder to navigate, use **Back** to go up one level, or filter the current folder by name. Use **Import files**
to add files to the current subfolder, **Copy** for a relative path, or
the download icon to download a file. Click an `.ipynb` name to open it directly in the
editor. **Save** lets you choose a destination for edits to notebooks opened from the
sidebar. Imports preserve existing files with the same
name. Symbolic links are skipped by the file browser. The list refreshes
after a cell runs, and **Refresh** picks up changes made in Finder or
another editor.

Every kernel in that bridge process starts in the chosen project folder.
For example, `io.open("data/input.csv")` resolves relative to that
folder, regardless of which notebook you opened. The file browser stays
within the selected folder. Trusted Lua code runs with your usual OS
file permissions. To reopen a project, start the bridge with the same
folder.

Each process owns one persistent LuaJIT state. `print`, `io.write`,
`io.stdout:write` and `io.stderr:write` publish notebook streams. Syntax
and runtime errors are sent back as error replies. An expression or an
explicit `return` displays each scalar and tensor result in order. For example, set
`x = 2 + 3` in one cell and run `x * 10` in the next to display `50`.
Interactive stdin and code completion are outside the current scope.

The Lua test client sends signed requests over real ZeroMQ sockets to a
separate kernel process. It checks execution, output, slider comms, and the
heartbeat during a busy cell.

## Rich output

For tensor previews, install [Snowmoon ML](https://github.com/snowmoonml/snowmoon-engine)
on LuaJIT's module path. When using a checkout, set
`LUA_PATH='/absolute/path/to/snowmoon-engine/?.lua;;'` before launching the
bridge or kernel. The absolute path works from any notebook workspace.
Pass `-DSNOWMOON_ML_DIR=/absolute/path/to/snowmoon-engine` when configuring
CMake to include the tensor integration test.

With Snowmoon ML on `LUA_PATH`, open [Fit a line with Snowmoon](../examples/fit-a-line.ipynb)
and use **Run all** to train a small model. The notebook has a learning-rate slider,
an actual training-loss plot, and a tensor preview of the final predictions.

[Shakespeare training project](../examples/shakespeare-training.ipynb) exercises a
larger workflow with a real text corpus, streamed training logs, checkpoint
resume, and a validation-loss comparison. Long logs scroll inside the cell and
remain complete when exported. Put the Snowmoon engine checkout on
`LUA_PATH` and fetch the corpus there with
`sh examples/tiny_gpt/fetch_shakespeare.sh build/tiny-shakespeare.txt`.
Set `SNOWMOON_SHAKESPEARE` for a corpus at a different path.

The Chromium project check ran 120 updates, restored update 80 from disk,
and reproduced the last 40 updates exactly. The training log occupied a
240-pixel scrollable panel at the tested viewport and kept all 120 update
lines through `.ipynb` export and reopen.

To repeat this check against a locally built engine artifact, install the engine
rock into an empty LuaRocks tree with the pinned LuaJIT. Build the bridge
and prepare the corpus in the engine checkout as above. Then run from the
Notebook checkout with a local Chromium or Chrome executable and the path
to the kernel's `dkjson.lua` dependency.

```sh
npm install --no-save --prefix build/browser-test playwright-core@1.65.2
NODE_PATH="$PWD/build/browser-test/node_modules" \
SNOWMOON_TEST_CHROME="/path/to/chrome" \
node test/shakespeare_project.cjs build/snowmoon-bridge /path/to/snowmoon-engine \
    /path/to/lua-rocks-tree/share/lua/5.1 /path/to/dkjson.lua build/shakespeare-release
```

The check stages the example and corpus in a temporary workspace and verifies
the engine module resolves from the installed tree. It exercises streamed
training logs, checkpoint resume, HTML export, and reopening the exported
`.ipynb`. The report directory holds both exports and the update-80 checkpoint.
Set `SNOWMOON_KERNEL_LAUNCHER` to an installed launcher to exercise that kernel
with the browser bridge.

[Shakespeare LayerNorm memory](../examples/shakespeare-layer-norm-memory.ipynb)
compares the training speed and allocation peaks of the centered-value and
row-statistics paths. Open it in the engine's extracted LayerNorm comparison
directory. It checks that both training traces and validation scores match.

Use `require("snowmoon")` for the ML library. Returning a tensor publishes a
bounded preview with shape, dtype, device, and values. The preview is saved
with the notebook and included in HTML exports.

```lua
local sm = require("snowmoon")
local matrix = sm.tensor({1, 2, 3, 4, 5, 6}, {2, 3})
return matrix:transpose(1, 2)
```

Call `snowmoon.display(mime_type, payload)` in a cell. JSON is parsed into
structured Jupyter output. For images, the payload is an already base64-encoded
PNG or JPEG. A client can choose how to render the output.

```lua
snowmoon.display("application/json", [[{"kind":"line","values":[3,2,1]}]])
-- snowmoon.display("image/png", base64_png)
```

`snowmoon.plot(values, title)` draws a line plot. Pass a Lua array of finite
numbers and an optional title. The horizontal axis uses Lua's one-based
indices. The kernel renders a PNG in native C using libgd. Snowmoon includes
the image in `.ipynb` files and HTML exports.

```lua
snowmoon.plot({0.81, 0.57, 0.39, 0.28}, "Training loss")
```

`snowmoon.audio(path, title)` embeds a WAV file up to 1 MiB with playback
controls. The clip travels with the `.ipynb` and HTML exports. The
[Speech Commands project](../examples/speech-commands.ipynb) uses it to review
keyword-spotting errors. Open the notebook in a workspace containing the
checkpoint, predictions manifest, and clips from the engine’s Speech Commands
project replay.

[LibriSpeech transcription review](../examples/librispeech-transcription.ipynb)
pairs the original held-out audio with reference and model transcripts. Use the
engine’s transcription review workspace to rerun the saved checkpoint on each
WAV and compare the results with the CLI. Set the **Recording** slider to an
utterance number and rerun the review cell to hear one clip. Zero shows all five.
Each clip shows word and character edits, decoded length, and blank frames. The
five-clip view also reports sample WER and CER using the engine evaluator's metrics.

[LibriSpeech training comparison](../examples/librispeech-training.ipynb) opens the
engine's `asr-training.tsv` report. It shows paired Snowmoon and LibTorch metrics
at each validation checkpoint and plots Snowmoon's CTC loss and character errors.
Include `asr-update-times.tsv` to compare update latency and encoded frames per
second. A matching `asr-update-times-repeat.tsv` pools a second timing run.
To compare the native CTC path, include `asr-update-times-native.tsv` and,
optionally, `asr-update-times-native-repeat.tsv` for the same batches.

[LibriSpeech training step profile](../examples/librispeech-step-profile.ipynb)
reads `asr-step-before.tsv` and `asr-step-after.tsv` from the engine benchmark. It
compares median time per phase and plots the time saved for CTC and the whole step.
Include `where.tsv` and `bias.tsv` to compare the individual CPU optimizations
alongside the baseline and their combined result.

[LibriSpeech CUDA step profile](../examples/librispeech-cuda-profile.ipynb) opens
`asr-cuda-profile.tsv` and compares host CTC time with synchronized CUDA phases
and whole-step latency. It can show the three host alignment configurations
or the matched four-worker host and CUDA alignment runs.

[LibriSpeech CUDA training replay](../examples/librispeech-cuda-replay.ipynb)
uses `asr-cuda-updates.tsv` and `asr-cuda-validation.tsv` to compare update time,
throughput, and validation agreement across 32 changing batches.

[CUDA CTC alignment comparison](../examples/librispeech-ctc-alignment.ipynb) reads
the `fused-1`, `fused-2`, `split-1`, and `split-2` results for fused versus
split alignment. Use `split-1`, `split-2`, `packed-1`, and `packed-2` for dense
versus packed split alignment. The notebook compares latency, throughput, and
GPU memory while checking the validation checkpoints agree.

## Slider

```lua
gain = snowmoon.slider("Gain", 0, 10, 1, 3) -- label, min, max, step, initial
-- In a later cell:
print(gain:get())
gain:set(5)
```

The built-in browser frontend sends changes over a Jupyter comm and
updates its readout when Lua changes the value. Labels identify sliders
within a session, so rerunning the defining cell preserves the value.
Rerun downstream cells to use the new value.

## Attribution

Earlier versions adapted xeus-lua at commit `757dc51` under the BSD 3-Clause
license. The current kernel implements the Jupyter wire protocol in LuaJIT.
See the [editor attribution](../third-party/editor-notice.txt) for the bundled editor.
