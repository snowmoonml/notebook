# Snowmoon Notebook

A local browser notebook and standalone Jupyter kernel for LuaJIT. Run Lua
cells, write Markdown, explore results with sliders and plots, and save
your work as `.ipynb` or HTML.

## Install

The installer downloads a prebuilt release for your platform and checks its
SHA-256. Once an archive for your platform appears in
[Releases](https://github.com/snowmoonml/notebook/releases), use GitHub CLI
with repo access.

```sh
gh api --hostname github.com -H 'Accept: application/vnd.github.raw+json' repos/snowmoonml/notebook/contents/install.sh | bash
```

See the [installation guide](docs/guide.md#one-command-install) for offline
installation and custom prefixes.

## Build from source

```sh
make build
```

With the [build tools](docs/guide.md#build-from-source) available, this prepares
the pinned dependencies and builds Notebook in `build/browser`. Use `make run`
to build and launch in one command. To set up the system dependencies as part
of the build, run `./scripts/install-from-source.sh --build-only`.

## Run Notebook

```sh
snowmoon-notebook
```

```text
Snowmoon Notebook: http://127.0.0.1:8765
```

Open [http://127.0.0.1:8765](http://127.0.0.1:8765). Use **Shift+Enter** to run
a cell. Try `x = 2 + 3` in one cell and `x * 10` in the next. The notebook
displays `50`.

## Open a project

Open an existing folder with the `--workspace` option.

```sh
snowmoon-notebook --workspace .
```

The workspace is the starting directory for Lua and appears in **Project files**.
Use `snowmoon-notebook` by itself to start without choosing a project.
From a checkout, `make run WORKSPACE=./examples` opens the same project.
If you installed the [Snowmoon ML launcher](https://github.com/snowmoonml/snowmoon-engine),
`snowmoon notebook --workspace ./examples` works too.

## Examples and Jupyter

- [Fit a line with Snowmoon](examples/fit-a-line.ipynb) trains a small model and
  plots its loss. Set up the [Snowmoon ML module path](docs/guide.md#use-snowmoon-ml)
  and choose **Run all**.
- [Install the standalone LuaJIT kernel](docs/guide.md#install-the-jupyter-kernel)
  to use Snowmoon in an existing Jupyter installation.
- The [Notebook guide](docs/guide.md) covers file handling, widgets, rich
  output, and larger examples.

## Contribute

Run `make build` to build the browser app and
`ctest --test-dir build/browser --output-on-failure` to test it. The guide
explains the [test dependencies and commands](docs/guide.md#run-the-tests).

Start in [`kernel-lua/`](kernel-lua/) for Lua execution and Jupyter messaging,
[`bridge/`](bridge/) for the local server, or [`bridge/web/`](bridge/web/) for
the React editor. Run `pnpm --dir bridge/web typecheck` for frontend changes
and include a short reproduction for UI bugs.

Snowmoon Notebook uses the [BSD 3-Clause license](LICENSE).
See the [editor attribution](third-party/editor-notice.txt) for bundled code.
