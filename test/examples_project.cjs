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

async function main() {
  const args = process.argv.slice(2);
  assert.equal(args.length, 3,
    "Usage: node test/examples_project.cjs BRIDGE ENGINE_CHECKOUT DKJSON_FILE");
  const [bridge, engine, dkjson] = args.map((name) => path.resolve(name));
  const { chromium } = require("playwright-core");
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), "snowmoon-examples-"));
  let server, stopped, browser, serverOutput = "";
  try {
    for (const file of await fs.readdir(path.join(__dirname, "../examples"))) {
      if (file.endsWith(".ipynb"))
        await fs.copyFile(path.join(__dirname, "../examples", file), path.join(workspace, file));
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
        LUA_PATH: `${engine}/?.lua;${workspace}/?.lua`,
        OPENBLAS_NUM_THREADS: "1",
      },
      stdio: ["ignore", "ignore", "pipe"],
    });
    stopped = new Promise((resolve) => server.once("close", resolve));
    server.stderr.on("data", (chunk) => { serverOutput += chunk; });
    for (let attempt = 0; ; ++attempt) {
      assert(attempt < 50 && server.exitCode === null, "Local bridge did not start");
      if (await fetch(origin).then((response) => response.ok, () => false)) break;
      await delay(100);
    }

    browser = await chromium.launch({
      executablePath: process.env.SNOWMOON_TEST_CHROME,
      headless: process.env.SNOWMOON_TEST_HEADED !== "1",
    });
    const page = await browser.newPage();
    page.on("dialog", (dialog) => dialog.accept());
    page.setDefaultTimeout(60_000);
    await page.goto(origin);
    const names = (await fs.readdir(workspace)).filter((name) => name.endsWith(".ipynb")).sort();
    for (const name of names) {
      await page.getByRole("tab", { name: "Project files" }).click();
      await page.getByRole("button", { name: `Open notebook ${name}`, exact: true }).click();
      await page.getByText("Opened from project", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Run all", exact: true }).click();
      await page.waitForFunction(() => /All cells completed|Stopped on cell error|Disconnected/.test(
        document.querySelector("#status")?.textContent || ""), null, { timeout: 60_000 });
      const status = await page.locator("#status").innerText();
      assert.equal(status, "All cells completed",
        `${name}: ${(await page.locator(".output").allInnerTexts()).join("\n").slice(0, 4000)}`);
      await page.waitForFunction(() => {
        const outputs = [...document.querySelectorAll("#cells > section:last-of-type .output > *")];
        if (!outputs.length) return true;
        const rect = outputs.at(-1).getBoundingClientRect();
        return rect.top >= 0 && rect.bottom <= window.innerHeight;
      }, null, { timeout: 3000 });
      console.log("PASS", name);
    }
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
