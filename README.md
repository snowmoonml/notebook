# Snowmoon Notebook

A local browser notebook and standalone Jupyter kernel for LuaJIT. Run Lua
cells, write Markdown, inspect typed tensors and rich outputs, explore results
with widgets and plots, and save your work as `.ipynb` or HTML.

## Install

Put the Snowmoon ML CLI on `PATH` as `snowmoon` to launch Notebook with
`snowmoon notebook`. See the [engine installation instructions](https://github.com/snowmoonml/snowmoonml#install).

### Prebuilt release

If [GitHub Releases](https://github.com/snowmoonml/notebook/releases) has an
archive for your platform, download and run the installer. It verifies the
archive checksum before installing the browser app and standalone Jupyter kernel.

```sh
curl -fsSL https://github.com/snowmoonml/notebook/releases/latest/download/install.sh -o snowmoon-notebook-install.sh &&
  bash snowmoon-notebook-install.sh
```

### Build from source

Clone Notebook and run the dependency setup and source installer.

```sh
git clone https://github.com/snowmoonml/notebook.git
cd notebook
./scripts/install-from-source.sh
```

The launcher installs to `$HOME/.local/bin`. Add that directory to `PATH`
if needed. For supported systems, custom prefixes, and prebuilt release
installation when archives are available, see the [installation guide](docs/guide.md#install).

## Usage

Launch with

```sh
snowmoon notebook
```

Open [http://127.0.0.1:8765](http://127.0.0.1:8765). Use **Shift+Enter** to run
a cell. Try `x = 2 + 3` in one cell and `x * 10` in the next. The notebook
displays `50`.

Use `snowmoon notebook --workspace .` to open the current folder. Lua runs
from the workspace, and its contents appear under **Project files**.

## Development installation

Use `make build` to compile from the checkout, or `make run` to build and
launch. See [CONTRIBUTING.md](CONTRIBUTING.md) for prerequisites, tests, and
the project layout.

## Examples and Jupyter

- [Snowmoon ML tour](examples/snowmoon-tour.ipynb) is a self-contained tour of
  the current engine API: typed tensors and views, autograd, `sm.vmap`, custom
  gradients, modules, widgets, and rich output.
- [Fit a line with Snowmoon](examples/fit-a-line.ipynb) trains a small model and
  plots its loss. Set up the [Snowmoon ML module path](docs/guide.md#use-snowmoon-ml)
  and choose **Run all**.
- [Install the standalone LuaJIT kernel](docs/guide.md#install-the-jupyter-kernel)
  to use Snowmoon in an existing Jupyter installation.
- The [Notebook guide](docs/guide.md) covers file handling, widgets, rich
  output, typed tensor previews, and larger examples.
- [PyTorch and Jupyter comparison](docs/pytorch-comparison.md) records numerical
  parity results and Notebook interoperability gaps against a PyTorch notebook.

## License

Snowmoon Notebook is licensed under the [Apache License 2.0](LICENSE).
See the [original xeus-lua BSD notice](LICENSE-BSD-3-Clause) and
[editor attribution](third-party/editor-notice.txt) for third-party terms.
