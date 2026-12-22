# PyTorch and Jupyter comparison

This note records a parity comparison between Snowmoon ML, Snowmoon Notebook,
and an equivalent PyTorch notebook. The goal is to find gaps in the Notebook
experience while confirming that numerical behavior matches a mature framework.

## Environment

- Snowmoon ML `0.1.0-1` on the pinned LuaJIT 2.1 commit, CPU backend.
- Snowmoon Notebook built from this checkout.
- PyTorch `2.16.0` CPU on Python 3.12.13.
- The PyTorch notebook was executed with `nbclient` and a Python `ipykernel`.
  The equivalent Lua cells were executed in Snowmoon Notebook in a browser.

## Numerical parity

The same inputs, initial weights, optimizer settings, and update counts were
used in both engines.

| Check | Result |
| --- | --- |
| Transpose, slice, row sums, softmax, matmul | Matched |
| Autograd gradients and float64 matmul loss | Matched |
| Linear regression, SGD, 80 updates | Matched; final `w=2`, `b≈1`, loss `9 → 0` |
| Linear regression, AdamW, 80 updates | Matched; worst delta `1.2e-7` |
| MLP `4 → 8 → 3`, ReLU, cross-entropy, AdamW, 30 updates | Loss trajectory and weights matched; worst absolute delta `1.2e-7` |
| `vmap` over a vector | Matched |

The largest absolute difference across all compared values was `1.19e-7`
(float32 rounding), including loss trajectories and parameter values.

### Behavioral differences found

- **Index base:** Snowmoon indices and class targets are one-based; PyTorch
  class targets are zero-based. The comparison converted labels with `+1`.
- **Dtype conversion:** `sm.arange` defaults to `int64`. Snowmoon accepts
  `{dtype="float32"}` on creation, while an explicit integer-to-float cast is
  not supported outside bool conversions.
- **Gradcheck defaults:** `sm.testing.gradcheck` has float32-friendly defaults
  and checks a function directly. `torch.autograd.gradcheck` expects
  double-precision inputs (and `requires_grad=True`). Both frameworks detect
  real gradient errors, but the ergonomics differ.
- **Module API:** Snowmoon exposes `sm.nn.ReLU()` as a module and
  `sm.nn.Linear` with `[output, input]` weights, matching PyTorch's Linear
  layout while differing in call syntax.
- **Randomness and seeding:** Both support deterministic generators, but their
  default initialization and RNG values are not interchangeable. Parity checks
  supplied explicit initial weights instead of relying on same-seed draws.

## Notebook output comparison

A PyTorch notebook mirroring the Snowmoon ML tour produced these output forms:

| PyTorch/Jupyter output | Snowmoon Notebook handling |
| --- | --- |
| `text/plain` tensor repr | Structured tensor preview with dtype, device, shape, `requires_grad`, views, and bounded values |
| `text/markdown` (`IPython.display.Markdown`) | Rendered Markdown, preferred over the `text/plain` placeholder |
| `text/html` (`IPython.display.HTML`, pandas tables) | Rendered through an allowlist sanitizer; tables, lists, links, and basic formatting survive; scripts, styles, forms, embedded content, and unsafe URLs are removed |
| `image/png` (matplotlib figure) | Rendered inline and in HTML exports |
| `application/vnd.jupyter.widget-view+json` | Falls back to `text/plain`; live ipywidgets JavaScript views are not implemented |
| `stream` stdout/stderr | Merged scrollable stream output |

If a saved notebook contains a PyTorch-style `text/html` table plus a
`text/plain` placeholder such as `<IPython.core.display.HTML object>`, Snowmoon
Notebook now renders the sanitized table instead of the placeholder.

### Widget comparison

PyTorch notebooks typically use `ipywidgets` for controls. Snowmoon Notebook
ships dependency-free built-in widgets over Jupyter comms:

- `snowmoon.slider(label, min, max, step, initial)`
- `snowmoon.number(label, min, max, step, initial)`
- `snowmoon.toggle(label, initial)`
- `snowmoon.select(label, options, initial)`
- `snowmoon.text(label, initial)`

They support `:get()`, `:set(value)`, persistence by type and label across cell
reruns, clamping/validation in the kernel, and inactive state after reset.
`ipywidgets` still has a wider scope: buttons with callbacks, `observe`
handlers, progress bars, arbitrary HTML widgets, and persistent widget state
metadata in `.ipynb` files.

### Plotting and rich display

- PyTorch notebooks usually install `matplotlib` or another Python plotting
  library. Snowmoon Notebook includes `snowmoon.plot(values, title)` with no
  Python dependency and embeds the PNG in `.ipynb` and HTML exports.
- Snowmoon also provides native `snowmoon.table`, `snowmoon.audio`,
  `snowmoon.display` (`application/json`, `text/plain`, `text/markdown`,
  `text/html`, `image/png`, `image/jpeg`, `image/svg+xml`), and bounded previews
  for tensors and plain Lua tables.
- `text/html` outputs are sanitized and rendered, so pandas/IPython HTML tables
  and saved Jupyter HTML outputs work inside Snowmoon Notebook.
- Missing relative to a full Jupyter stack: multi-series axes, scatter/bar
  charts, math/LaTeX rendering, and arbitrary HTML widgets.

### Kernel and editor gaps

- Snowmoon now implements basic completion and inspection: globals, Lua
  keywords, loaded module names, dotted module/table fields, and simple value or
  function summaries, wired through bridge requests to CodeMirror autocomplete.
  It does not yet provide local-variable completion, signature help, or full
  API documentation like a Python/Jedi kernel.
- Snowmoon opens Lua/LuaJIT kernelspec notebooks and rejects notebooks that
  declare a foreign kernel (such as Python) before execution. This is a safety
  choice, but it means a raw PyTorch `.ipynb` cannot be opened as an editable
  Snowmoon notebook; its saved outputs can still be exercised through a Lua
  notebook containing equivalent output bundles.
- Live `application/vnd.jupyter.widget-view+json` outputs from saved Python
  notebooks render only their `text/plain` fallback.

## Takeaways

Snowmoon's numerical core matches PyTorch for the tested CPU tensor, autograd,
optimizer, and small-model workflows. The main Notebook improvements from this
comparison were interoperable rich-output handling (especially sanitized
`text/html` and Markdown precedence over Jupyter `text/plain` placeholders),
typed tensor previews for every engine dtype and device, and a built-in widget
set with text input. The largest remaining Notebook gaps are
deeper kernel introspection (locals and signature help), ipywidgets-compatible
callbacks/state, richer plotting, and broader Jupyter protocol coverage.
