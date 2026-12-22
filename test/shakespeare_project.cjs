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
  assert.equal(args.length, 5,
    "Usage: node test/shakespeare_project.cjs BRIDGE ENGINE_CHECKOUT INSTALLED_LUA_MODULES DKJSON_FILE REPORT_DIR");
  const [bridge, engine, modules, dkjson, reports] = args.map((name) => path.resolve(name));
  const engineModule = path.join(await fs.realpath(modules), "snowmoon.lua");
  assert.notEqual(engineModule, path.join(await fs.realpath(engine), "snowmoon.lua"), "Expected the installed Snowmoon library");
  await fs.access(engineModule);
  const { chromium } = require("playwright-core");
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), "snowmoon-shakespeare-"));
  let server, stopped, browser, serverError, serverOutput = "";
  try {
    const filename = "shakespeare-training.ipynb";
    const example = JSON.parse(await fs.readFile(path.join(__dirname, "../examples", filename), "utf8"));
    const replayFilename = "shakespeare-restart.ipynb";
    example.cells.find((cell) => cell.id === "train").source += `
local reference = assert(io.open('shakespeare-reference.log', 'wb'))
for step = 81, 120 do
    assert(reference:write(('%a %a\\n'):format(losses[step], norms[step])))
end
assert(reference:write(('%a\\n'):format(final_validation)))
assert(reference:close())
checkpoint_test_kernel_marker = true`;
    await fs.writeFile(path.join(workspace, filename), JSON.stringify(example));
    const replay = {
      ...example,
      cells: [example.cells.find((cell) => cell.id === "setup"), {
        id: "verify-fresh-kernel", cell_type: "code", metadata: {}, execution_count: null, outputs: [],
        source: `
assert(checkpoint_test_kernel_marker == nil, 'expected a fresh LuaJIT environment')
local resumed = new_training(data, config, 'cpu', 4, 4)
resumed:load(checkpoint_path, 120)
assert(resumed.step == 80, 'wrong checkpoint update')
local reference = assert(io.open('shakespeare-reference.log', 'rb'))
for step = 81, 120 do
    local loss, norm = resumed:update()
    assert(('%a %a'):format(loss, norm) == reference:read('*l'), 'replay diverged at ' .. step)
end
assert(('%a'):format(resumed:validation(4)) == reference:read('*l'), 'validation diverged')
assert(reference:close())
print('Fresh kernel matched all 40 resumed updates exactly')`,
      }],
    };
    await fs.writeFile(path.join(workspace, replayFilename), JSON.stringify(replay));
    for (const file of [
      "examples/training_checkpoint.lua",
      "examples/data_fingerprint.lua",
      "examples/tiny_gpt/shakespeare_data.lua",
      "examples/tiny_gpt/shakespeare_char_model.lua",
      "examples/tiny_gpt/shakespeare_char_training.lua",
      "examples/tiny_gpt/shakespeare_checkpoint.lua",
      "build/tiny-shakespeare.txt",
    ]) {
      const target = path.join(workspace, file);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.copyFile(path.join(engine, file), target);
    }
    await fs.copyFile(dkjson, path.join(workspace, "dkjson.lua"));

    const reservation = net.createServer();
    reservation.listen(0, "127.0.0.1");
    await once(reservation, "listening");
    const { port } = reservation.address();
    await new Promise((resolve) => reservation.close(resolve));
    const origin = `http://127.0.0.1:${port}`;
    server = spawn(bridge, [String(port), "--workspace", workspace], {
      env: {
        ...process.env,
        LUA_INIT: 'assert(package.searchpath("snowmoon", package.path) == os.getenv("SNOWMOON_TEST_ENGINE_MODULE"), "expected the installed Snowmoon module")',
        LUA_INIT_5_1: "", LUA_CPATH: "", LUA_CPATH_5_1: "",
        LUA_PATH: `${path.dirname(engineModule)}/?.lua;${workspace}/?.lua`, LUA_PATH_5_1: "",
        OPENBLAS_NUM_THREADS: "1",
        SNOWMOON_SHAKESPEARE: path.join(workspace, "build/tiny-shakespeare.txt"),
        SNOWMOON_TEST_ENGINE_MODULE: engineModule,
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

    browser = await chromium.launch({ executablePath: process.env.SNOWMOON_TEST_CHROME });
    const page = await browser.newPage({ acceptDownloads: true });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("dialog", (dialog) => dialog.accept());
    page.setDefaultTimeout(150_000);
    await page.goto(origin);
    await page.getByRole("tab", { name: "Project files" }).click();
    await page.getByRole("button", { name: `Open notebook ${filename}`, exact: true }).click();
    await page.getByText("Opened from project", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Run all", exact: true }).click();
    const status = page.locator("#status");
    const failure = status.filter({ hasText: /Stopped on cell error|Disconnected/ });
    const training = page.getByRole("region", { name: "Cell 3" }).locator(".output pre");
    await training.filter({ hasText: /Update\s+40 \/ 120/ }).or(failure).first().waitFor();
    assert.match(await status.innerText(), /running/i, (await page.locator(".output").allInnerTexts()).join("\n"));
    await page.waitForFunction(() => /All cells completed|Stopped on cell error|Disconnected/.test(
      document.querySelector("#status")?.textContent));
    assert.equal(await status.innerText(), "All cells completed", (await page.locator(".output").allInnerTexts()).join("\n"));
    const log = await training.textContent();
    assert.equal(log.match(/^Update/gm)?.length, 120);
    assert.match(log, /Update 120 \/ 120/);
    await page.getByText("Checkpoint replay matched all 40 updates exactly", { exact: true }).waitFor();
    await page.getByRole("img", { name: /Shakespeare training loss/ }).waitFor();
    const checkpoint = path.join(workspace, "shakespeare-project.chk");
    assert((await fs.stat(checkpoint)).size > 0, "Expected a saved checkpoint");

    async function exportFile(label) {
      await page.getByLabel("Notebook options").click();
      const download = page.waitForEvent("download");
      await page.getByRole("button", { name: label, exact: true }).click();
      return fs.readFile(await (await download).path());
    }
    const bytes = await exportFile("Export .ipynb");
    const snapshot = JSON.parse(bytes);
    assert.equal(snapshot.cells.find((cell) => cell.id === "train").outputs[0].text, log);
    await page.locator('input[type=file][accept=".ipynb"]').setInputFiles({
      name: "shakespeare-results.ipynb", mimeType: "application/x-ipynb+json", buffer: bytes,
    });
    await page.getByText("Opened from disk", { exact: true }).waitFor();
    assert.equal(await training.textContent(), log);
    await page.getByRole("img", { name: /Shakespeare training loss/ }).waitFor();
    const html = await exportFile("Export HTML");
    const htmlPath = path.join(workspace, "shakespeare-results.html");
    await fs.writeFile(htmlPath, html);
    const report = await browser.newPage();
    await report.goto(pathToFileURL(htmlPath).href);
    await report.getByText("Checkpoint replay matched all 40 updates exactly", { exact: true }).waitFor();
    await report.getByRole("img", { name: /Shakespeare training loss/ }).waitFor();

    await page.getByRole("tab", { name: "Project files" }).click();
    await page.getByRole("button", { name: `Open notebook ${replayFilename}`, exact: true }).click();
    await page.getByText("Opened from project", { exact: true }).waitFor();
    await page.getByLabel("Notebook options").click();
    await page.getByRole("button", { name: "Restart and run all", exact: true }).click();
    const replayResult = page.getByText("Fresh kernel matched all 40 resumed updates exactly", { exact: true });
    await replayResult.or(failure).first().waitFor();
    assert(await replayResult.isVisible(), (await page.locator(".output").allInnerTexts()).join("\n"));
    assert.deepEqual(errors, []);

    await fs.mkdir(reports, { recursive: true });
    await fs.writeFile(path.join(reports, "shakespeare-results.ipynb"), bytes);
    await fs.copyFile(htmlPath, path.join(reports, "shakespeare-results.html"));
    await fs.copyFile(checkpoint, path.join(reports, "shakespeare-project.chk"));
    console.log(log.split("\n").filter((line) => /^Update 120|^Validation/.test(line)).join("\n"));
    console.log("PASS installed Snowmoon, 120 streamed updates, 40 exact updates after a kernel restart, and both notebook exports");
  } catch (error) {
    if (serverOutput) console.error(serverOutput);
    throw error;
  } finally {
    try {
      await browser?.close();
    } finally {
      if (server?.pid && server.exitCode === null && server.signalCode === null) server.kill("SIGTERM");
      await stopped;
      await fs.rm(workspace, { recursive: true, force: true });
    }
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
