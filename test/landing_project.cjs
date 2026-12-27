// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "../landing");
const MIME = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
};

function serveLanding() {
  const server = http.createServer(async (request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, "http://127.0.0.1").pathname);
    const relative = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    const file = path.resolve(ROOT, relative);
    if (!file.startsWith(ROOT + path.sep) && file !== ROOT) {
      response.writeHead(403).end();
      return;
    }
    try {
      const data = await fs.readFile(file);
      response.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
      response.end(data);
    } catch {
      response.writeHead(404).end();
    }
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve({ server, origin: `http://127.0.0.1:${address.port}` });
    });
  });
}

async function main() {
  const { chromium } = require("playwright-core");
  const { server, origin } = await serveLanding();
  let browser;
  try {
    browser = await chromium.launch({
      executablePath: process.env.SNOWMOON_TEST_CHROME,
      headless: process.env.SNOWMOON_TEST_HEADED !== "1",
      slowMo: Number(process.env.SNOWMOON_TEST_SLOWMO) || undefined,
    });
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.setDefaultTimeout(15_000);
    await page.goto(origin);
    await page.waitForFunction(() => document.querySelector("h1")?.textContent?.includes("A local notebook"));

    assert.match(await page.locator("h1").innerText(), /^A local notebook\s+for Snowmoon ML\.$/);
    const github = page.getByRole("link", { name: /GitHub/ });
    assert.equal(await github.getAttribute("href"), "https://github.com/snowmoonml/notebook");
    assert.equal(await github.getAttribute("target"), "_blank");
    assert.ok((await github.getAttribute("rel"))?.includes("noopener"));
    const docs = page.getByRole("link", { name: "Docs", exact: true });
    assert.equal(await docs.getAttribute("href"), "https://docs.snowmoonml.com/notebook/");

    const command = "curl -fsSL https://github.com/snowmoonml/notebook/releases/latest/download/install.sh | bash";
    assert.equal((await page.locator("#install-command").innerText()).trim(), command);
    await page.locator("#copy-install").click();
    await page.waitForFunction(() => document.querySelector("#copy-install")?.textContent === "Copied");
    assert.equal(await page.locator("#copy-install").innerText(), "Copied");
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), command);

    await page.waitForFunction(() => {
      const image = document.querySelector(".preview, figure img");
      return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0;
    });
    const snow = await page.evaluate(() => {
      const canvas = document.querySelector("canvas[aria-hidden='true']");
      if (!(canvas instanceof HTMLCanvasElement)) return { width: 0, height: 0, painted: 0 };
      const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
      let painted = 0;
      for (let index = 3; index < pixels.length; index += 4) if (pixels[index]) painted++;
      return { width: canvas.width, height: canvas.height, painted };
    });
    assert.ok(snow.width > 0 && snow.height > 0 && snow.painted > 0, "pixel snow should paint on the canvas");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.deepEqual(errors, []);

    const mobile = await context.newPage();
    await mobile.setViewportSize({ width: 390, height: 844 });
    await mobile.goto(origin);
    await mobile.waitForFunction(() => document.querySelector("h1")?.textContent?.includes("A local notebook"));
    assert.ok(await mobile.getByRole("link", { name: "Docs", exact: true }).isVisible());
    assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await mobile.close();

    console.log("PASS Landing page: React bundle, copy command, GitHub link, preview image, snow, and mobile layout");
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
