// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs/promises");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const { pathToFileURL } = require("node:url");

async function main() {
  const args = process.argv.slice(2);
  assert.equal(args.length, 3,
    "Usage: node test/tour_project.cjs BRIDGE ENGINE_CHECKOUT DKJSON_FILE");
  const [bridge, engine, dkjson] = args.map((name) => path.resolve(name));
  const { chromium } = require("playwright-core");
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), "snowmoon-tour-"));
  let server, stopped, browser, serverError, serverOutput = "";
  try {
    await fs.copyFile(path.join(__dirname, "../examples/snowmoon-tour.ipynb"),
      path.join(workspace, "snowmoon-tour.ipynb"));
    await fs.copyFile(dkjson, path.join(workspace, "dkjson.lua"));
    const pixel = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAQottAAAAABJRU5ErkJggg==";
    const jupyterStyle = {
      nbformat: 4, nbformat_minor: 5,
      metadata: {
        kernelspec: { name: "snowmoon-lua", display_name: "Snowmoon LuaJIT", language: "lua" },
        language_info: { name: "lua", file_extension: ".lua", mimetype: "text/x-lua" },
        snowmoon: { title: "Saved Jupyter outputs" },
      },
      cells: [{
        id: "saved-outputs", cell_type: "code", metadata: {}, execution_count: 7, source: "return 'saved'",
        outputs: [
          { output_type: "display_data", metadata: {},
            data: { "text/html": '<table><thead><tr><th>setting</th><th>value</th></tr></thead><tbody><tr><td>optimizer</td><td>AdamW</td></tr></tbody></table><script>window.__snowmoonXss = true</script><a id="badlink" href="javascript:alert(1)">bad link</a><a href="https://example.com">ok link</a>',
              "text/plain": "<IPython.core.display.HTML object>" } },
          { output_type: "display_data", metadata: {},
            data: { "text/markdown": "**Markdown from Jupyter**", "text/plain": "<IPython.core.display.Markdown object>" } },
          { output_type: "display_data", metadata: {},
            data: { "image/png": pixel, "text/plain": "<Figure size 640x480 with 1 Axes>" } },
          { output_type: "display_data", metadata: {},
            data: { "application/vnd.jupyter.widget-view+json": { model_id: "abc", version_major: 2, version_minor: 0 },
              "text/plain": "FloatSlider(value=0.15)" } },
        ],
      }],
    };
    await fs.writeFile(path.join(workspace, "jupyter-style.ipynb"), JSON.stringify(jupyterStyle, null, 2));

    const reservation = net.createServer();
    reservation.listen(0, "127.0.0.1");
    await once(reservation, "listening");
    const { port } = reservation.address();
    await new Promise((resolve) => reservation.close(resolve));
    const origin = `http://127.0.0.1:${port}`;
    server = spawn(bridge, [String(port), "--workspace", workspace], {
      env: {
        ...process.env,
        LUA_PATH: `${engine}/?.lua;${workspace}/?.lua`,
        OPENBLAS_NUM_THREADS: "1",
      },
      stdio: ["ignore", "ignore", "pipe"],
    });
    stopped = new Promise((resolve) => server.once("close", resolve));
    server.on("error", (error) => { serverError = error; });
    server.stderr.on("data", (chunk) => { serverOutput += chunk; });
    for (let attempt = 0; ; ++attempt) {
      if (serverError) throw serverError;
      assert(attempt < 50 && server.exitCode === null, "Local bridge did not start");
      const ready = await fetch(origin).then((response) => response.ok, () => false);
      if (ready) break;
      await delay(100);
    }

    browser = await chromium.launch({
      executablePath: process.env.SNOWMOON_TEST_CHROME,
      headless: process.env.SNOWMOON_TEST_HEADED !== "1",
      slowMo: Number(process.env.SNOWMOON_TEST_SLOWMO) || undefined,
    });
    const page = await browser.newPage({ acceptDownloads: true });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("dialog", (dialog) => dialog.accept());
    page.setDefaultTimeout(30_000);
    await page.goto(origin);
    const cellsTab = page.getByRole("tab", { name: "Cells" });
    await cellsTab.waitFor();
    assert.equal(await cellsTab.getAttribute("aria-selected"), "true");
    const resizer = page.getByRole("button", { name: "Resize sidebar" });
    const startWidth = await page.locator(".sidebar").evaluate((node) => node.getBoundingClientRect().width);
    const resizeBox = await resizer.boundingBox();
    assert.ok(resizeBox);
    await page.mouse.move(resizeBox.x + resizeBox.width / 2, resizeBox.y + resizeBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(resizeBox.x + resizeBox.width / 2 + 64, resizeBox.y + resizeBox.height / 2, { steps: 4 });
    await page.mouse.up();
    const changedWidth = await page.locator(".sidebar").evaluate((node) => node.getBoundingClientRect().width);
    assert(changedWidth >= startWidth + 60, "dragging the sidebar resizer should widen the sidebar");
    const storedWidth = Number(await page.evaluate(() => localStorage.getItem("snowmoon.sidebar-width")));
    assert(Number.isFinite(storedWidth) && Math.abs(storedWidth - changedWidth) <= 1);
    await page.reload();
    await cellsTab.waitFor();
    const restoredWidth = await page.locator(".sidebar").evaluate((node) => node.getBoundingClientRect().width);
    assert(Math.abs(restoredWidth - storedWidth) <= 1, "sidebar width should persist across reloads");
    assert.equal(await cellsTab.getAttribute("aria-selected"), "true");
    await page.getByRole("button", { name: "Close sidebar", exact: true }).click();
    await page.waitForFunction(() => document.querySelector(".editor-layout")?.getAttribute("data-sidebar-open") === "false");
    await page.waitForFunction(() => document.querySelector(".sidebar")?.getBoundingClientRect().width < 1);
    assert.equal(await page.locator(".sidebar-resizer").count(), 0);
    await page.getByRole("button", { name: "Open sidebar", exact: true }).click();
    await page.waitForFunction(() => document.querySelector(".editor-layout")?.getAttribute("data-sidebar-open") === "true");
    await page.waitForFunction(() => document.querySelector(".sidebar")?.getBoundingClientRect().width > 100);
    await page.getByRole("tab", { name: "Project files" }).click();
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.getByRole("button", { name: "Copy full path for snowmoon-tour.ipynb", exact: true }).click();
    await page.getByText("Full path copied", { exact: true }).waitFor();
    const copiedPath = await page.evaluate(() => navigator.clipboard.readText());
    assert.equal(copiedPath, path.join(await fs.realpath(workspace), "snowmoon-tour.ipynb"));
    await page.getByRole("button", { name: "New file", exact: true }).click();
    const newFileInput = page.getByLabel("New file name", { exact: true });
    await newFileInput.fill("workspace-note.txt");
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await page.getByText("Created file workspace-note.txt", { exact: true }).waitFor();
    const createdFile = page.getByRole("button", { name: "Select file workspace-note.txt", exact: true });
    await createdFile.waitFor();
    assert.equal(await createdFile.getAttribute("aria-current"), "true");
    await page.getByRole("button", { name: "Project options", exact: true }).click();
    await page.getByRole("menuitem", { name: "New folder", exact: true }).click();
    const newFolderInput = page.getByLabel("New folder name", { exact: true });
    await newFolderInput.fill("scratch-folder");
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await page.getByText("Created folder scratch-folder", { exact: true }).waitFor();
    await page.getByText("scratch-folder", { exact: true }).waitFor();
    const tourButton = page.getByRole("button", { name: "Open notebook snowmoon-tour.ipynb", exact: true });
    await tourButton.click();
    await page.getByText("Opened from project", { exact: true }).waitFor();
    assert.equal(await page.getByRole("tab", { name: "Project files" }).getAttribute("aria-selected"), "true",
      "opening a notebook should keep the Project files tab selected");
    assert.equal(await tourButton.getAttribute("aria-current"), "true");
    await page.getByRole("button", { name: "Run all", exact: true }).click();
    const status = page.locator("#status");
    await page.waitForFunction(() => /All cells completed|Stopped on cell error|Disconnected/.test(
      document.querySelector("#status")?.textContent), null, { timeout: 30_000 });
    assert.equal(await status.innerText(), "All cells completed",
      (await page.locator(".output").allInnerTexts()).join("\n"));

    await page.getByText("Snowmoon\t0.1.0-1").waitFor();
    await page.getByText("Tensor [3] · bool · cpu", { exact: true }).waitFor();
    await page.getByText("Tensor [2] · int64 · cpu", { exact: true }).waitFor();
    await page.getByText("Tensor [3 × 2] · float32 · cpu", { exact: true }).waitFor();
    await page.getByText("Tensor [3] · float32 · cpu · requires_grad", { exact: true }).waitFor();
    await page.getByText(/Custom gradient:\s+12/).waitFor();
    await page.getByText("Rich outputs", { exact: false }).first().waitFor();
    await page.getByText("Plain text output from snowmoon.display", { exact: true }).waitFor();
    await page.waitForFunction(() => {
      const node = document.querySelector("#cells > section:last-of-type .output");
      if (!node) return false;
      const rect = node.getBoundingClientRect();
      return rect.top >= 0 && rect.bottom <= window.innerHeight;
    }, null, { timeout: 3000 });

    const training = page.getByRole("region", { name: "Cell 9" });
    await training.getByText("Learned line: y = 2.0000x + 1.0000", { exact: true }).waitFor();
    await training.getByRole("columnheader", { name: "setting", exact: true }).waitFor();
    await training.getByRole("cell", { name: "SGD", exact: true }).waitFor();
    await training.getByRole("img", { name: /Mean squared error by update/ }).waitFor();
    const overflowing = await page.locator(".cm-scroller").evaluateAll((nodes) =>
      nodes.filter((node) => node.scrollWidth > node.clientWidth + 1).length);
    assert.equal(overflowing, 0, "long Lua lines should wrap inside the cell");

    const selector = page.getByLabel("Optimizer");
    await selector.selectOption("AdamW");
    await delay(100);
    await page.waitForFunction(() => document.querySelector("#status")?.textContent === "Widget updated",
      null, { timeout: 10_000 });
    await page.getByLabel("Quiet training").check();
    await delay(100);
    await page.waitForFunction(() => document.querySelector("#status")?.textContent === "Widget updated",
      null, { timeout: 10_000 });
    await page.getByLabel("Steps").fill("40");
    await page.getByLabel("Steps").press("Tab");
    await delay(100);
    await page.waitForFunction(() => document.querySelector("#status")?.textContent === "Widget updated",
      null, { timeout: 10_000 });
    await page.getByLabel("Run label").fill("pytorch parity");
    await page.getByLabel("Run label").press("Tab");
    await delay(100);
    await page.waitForFunction(() => document.querySelector("#status")?.textContent === "Widget updated",
      null, { timeout: 10_000 });
    await page.locator('summary[aria-label="Cell 9 actions"]').click();
    await page.getByRole("button", { name: "Run from here", exact: true }).click();
    await page.waitForFunction(() => /Finished running from here|Stopped on cell error|Disconnected/.test(
      document.querySelector("#status")?.textContent), null, { timeout: 30_000 });
    assert.equal(await status.innerText(), "Finished running from here",
      (await page.locator(".output").allInnerTexts()).join("\n"));
    const trainingOutput = await training.locator(".output").innerText();
    assert(!trainingOutput.includes("Learned line:"), "quiet training still printed the learned line");
    await training.getByRole("cell", { name: "AdamW", exact: true }).waitFor();
    await training.getByRole("cell", { name: "40", exact: true }).waitFor();
    await training.getByRole("cell", { name: "pytorch parity", exact: true }).waitFor();

    await page.getByLabel("Notebook options").click();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export HTML", exact: true }).click();
    const html = await fs.readFile(await (await download).path(), "utf8");
    assert.match(html, /<th>setting<\/th>/);
    assert.match(html, /<td>AdamW<\/td>/);
    assert.match(html, /<td>pytorch parity<\/td>/);
    assert.match(html, /<strong>Rich outputs<\/strong>/);
    assert.match(html, /<figcaption>Tensor \[3\] · bool · cpu<\/figcaption>/);

    await page.getByRole("tab", { name: "Project files" }).click();
    await page.getByRole("button", { name: "Open notebook jupyter-style.ipynb", exact: true }).click();
    await page.getByText("Opened from project", { exact: true }).waitFor();
    await page.getByRole("columnheader", { name: "setting", exact: true }).waitFor();
    await page.getByRole("cell", { name: "AdamW", exact: true }).waitFor();
    await page.locator(".markdown-output strong", { hasText: "Markdown from Jupyter" }).waitFor();
    await page.locator('.output img[alt="<Figure size 640x480 with 1 Axes>"]').waitFor();
    await page.getByText("FloatSlider(value=0.15)", { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => window.__snowmoonXss), undefined);
    const links = await page.locator(".html-output a").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href")));
    assert.deepEqual(links, [null, "https://example.com"]);
    await page.getByLabel("Notebook options").click();
    const savedDownload = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export HTML", exact: true }).click();
    const savedHtml = await fs.readFile(await (await savedDownload).path(), "utf8");
    assert.match(savedHtml, /<td>AdamW<\/td>/);
    assert.match(savedHtml, /<strong>Markdown from Jupyter<\/strong>/);
    assert.doesNotMatch(savedHtml, /<script/);
    assert.doesNotMatch(savedHtml, /javascript:/);

    await page.getByLabel("Notebook options").click();
    await page.getByRole("button", { name: "New notebook", exact: true }).click();
    await page.locator("#notebook-title").waitFor();
    const editor = page.locator(".cm-content").first();
    await editor.click();
    await page.keyboard.type("snowmoon.sl");
    await page.keyboard.press("Control+Space");
    await page.locator(".cm-tooltip-autocomplete").waitFor();
    await page.locator(".cm-tooltip-autocomplete li").filter({ hasText: /^slider$/ }).waitFor();
    await page.keyboard.press("Escape");
    await page.getByLabel("Lua cell 1").fill("local start = os.clock(); while os.clock() - start < 1.5 do end\nreturn 'timed'");
    await page.getByRole("tab", { name: "Cells" }).click();
    await page.getByRole("button", { name: "Run cell", exact: true }).click();
    await page.locator(".cell-state").filter({ hasText: /^running 0\.[0-9]s$/ }).waitFor({ timeout: 1500 });
    const runningLink = page.locator('.outline a[data-state="running"]');
    await runningLink.waitFor({ timeout: 1500 });
    assert.equal(await runningLink.count(), 1);
    assert.notEqual(await runningLink.evaluate((node) => getComputedStyle(node).boxShadow), "none");
    await page.locator(".cell-state").filter({ hasText: /^ran in 1\.[0-9]+s$/ }).waitFor({ timeout: 5000 });
    await page.locator('.outline a[data-state="ran"]').waitFor();

    await page.getByLabel("Lua cell 1").fill(
      "for i = 1, 120 do\n    print(('Result line %03d | many lines in the last cell should all be reachable'):format(i))\nend\nreturn 'FINAL RESULT VALUE'");
    await page.getByRole("button", { name: "Run cell", exact: true }).click();
    await page.locator(".cell-state").filter({ hasText: /^ran in / }).waitFor({ timeout: 5000 });
    await page.waitForFunction(() => {
      const stream = document.querySelector(".stream-output");
      if (!stream) return false;
      return stream.scrollHeight - stream.scrollTop - stream.clientHeight < 8;
    }, null, { timeout: 3000 });
    const streamCheck = await page.locator(".stream-output").evaluate((stream) => {
      const text = stream.firstElementChild.firstChild;
      const range = document.createRange();
      range.setStart(text, text.length - 60);
      range.setEnd(text, text.length);
      const lineRect = range.getBoundingClientRect();
      const rect = stream.getBoundingClientRect();
      return { visible: lineRect.bottom <= rect.bottom + 1 && lineRect.top >= rect.top - 1,
        scrollTop: stream.scrollTop, text: stream.textContent };
    });
    assert.equal(streamCheck.visible, true);
    assert(streamCheck.text.includes("Result line 120"));
    assert.deepEqual(errors, []);
    console.log("PASS Notebook tour and saved Jupyter outputs: previews, rich HTML/Markdown, widgets, rerun, sanitization, export, and completion");
  } catch (error) {
    if (serverOutput) console.error(serverOutput);
    throw error;
  } finally {
    try {
      await browser?.close();
    } finally {
      if (server?.pid && server.exitCode === null && server.signalCode === null) server.kill("SIGTERM");
      if (stopped) await stopped;
      await fs.rm(workspace, { recursive: true, force: true });
    }
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
