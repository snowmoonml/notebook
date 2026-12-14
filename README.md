# Snowmoon Notebook

A local browser notebook and standalone Jupyter kernel for LuaJIT. Run Lua
cells, write Markdown, explore results with sliders and plots, and save
your work as `.ipynb` or HTML.

## Install

Put the [Snowmoon ML](https://github.com/snowmoonml/snowmoon-engine) CLI
on `PATH` as `snowmoon`. Then, from the Notebook checkout, install Notebook
and its build dependencies in one step.

```sh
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

- [Fit a line with Snowmoon](examples/fit-a-line.ipynb) trains a small model and
  plots its loss. Set up the [Snowmoon ML module path](docs/guide.md#use-snowmoon-ml)
  and choose **Run all**.
- [Install the standalone LuaJIT kernel](docs/guide.md#install-the-jupyter-kernel)
  to use Snowmoon in an existing Jupyter installation.
- The [Notebook guide](docs/guide.md) covers file handling, widgets, rich
  output, and larger examples.

## License

Snowmoon Notebook uses the [BSD 3-Clause license](LICENSE).
See the [editor attribution](third-party/editor-notice.txt) for bundled code.
