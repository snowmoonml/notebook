# Contributing to Snowmoon Notebook

## Build and run locally

From the checkout, use `make build` with the build dependencies already
installed. To set up the dependencies and build in one command, run
`./scripts/install-from-source.sh --build-only`. See the [source build guide](docs/guide.md#build-from-source).

```sh
make run
```

Open [http://127.0.0.1:8765](http://127.0.0.1:8765). Use
`make run WORKSPACE=./examples` to open the example notebooks as a project,
or `make run PORT=9000` if the default port is in use.

## Run the tests

Run the suite after building. The module path below includes checkout-local
dkjson if the build installed it there.

```sh
LUA_PATH="$PWD/build/rocks/share/lua/5.1/?.lua;${LUA_PATH:-;}" \
  ctest --test-dir build/browser --output-on-failure
```

The suite covers signed Jupyter messages, cell execution, interrupts, and
the installed launcher. For a kernel-only build, point CTest at
`build/kernel`. To include tensor integration, configure with
`-DSNOWMOON_ML_DIR=/path/to/snowmoon-engine`.

For frontend changes, also run `pnpm --dir bridge/web typecheck`.
The browser checks in [`test/tour_project.cjs`](test/tour_project.cjs) and
[`test/shakespeare_project.cjs`](test/shakespeare_project.cjs) use
`playwright-core` and a local Chromium or Chrome executable; see the
[Notebook guide](docs/guide.md#rich-output) for commands.
Include steps to reproduce UI bugs and the browser you tested.

## Project layout

- [`kernel-lua/`](kernel-lua/) runs Lua cells and implements the Jupyter protocol.
- [`bridge/`](bridge/) serves the browser app and connects it to the kernel.
- [`bridge/web/`](bridge/web/) contains the React notebook editor: `app/` holds the typed store and notebook controller, `layout/` the shell, sidebar, toolbar, and status bar, `cells/` the editors, widgets, and outputs, `workspace/` the project file browser, and `documents/` notebook/export/sanitization logic.

## Build a release archive

Build natively on the target platform. Use the oldest OS version you intend
to support and native libraries compatible with that version. The build
fetches and bundles dkjson.

```sh
make build BROWSER_BUILD=build/release BUNDLE_DKJSON=1 \
  CMAKE_ARGS='-DCMAKE_BUILD_TYPE=Release -DSNOWMOON_PORTABLE=ON'
./scripts/package-release.sh build/release
```

Verify `bash install.sh --archive PATH --prefix DIR` in a clean prefix on
the target platform, then upload `install.sh`, the archive, and its matching
`.sha256` file to the same GitHub release.
