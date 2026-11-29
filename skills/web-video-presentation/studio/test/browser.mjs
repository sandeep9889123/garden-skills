import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { once } from "node:events";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "../server.mjs";

const directory = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../test-results",
);
await mkdir(directory, { recursive: true });
const server = createServer();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
    : {}),
});
const errors = [],
  results = [];
try {
  const page = await browser.newPage({
    viewport: { width: 1512, height: 1000 },
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base);
  await page
    .getByRole("heading", { name: "Your next product story." })
    .waitFor();
  await page.locator(".main-stage .gs-stage").waitFor();
  assert.equal(await page.locator(".scene-thumb").count(), 6);
  for (let i = 0; i < 6; i++) {
    await page.locator(`[data-slide="${i}"]`).click();
    const geometry = await page
      .locator(".main-stage .gs-stage")
      .evaluate((el) => {
        const foot = el.querySelector(".gs-footer").getBoundingClientRect();
        const content = el.querySelector(".gs-content");
        return [...content.querySelectorAll("h1,p,li")].map((node) => ({
          tag: node.tagName,
          bottom: node.getBoundingClientRect().bottom,
          footer: foot.top,
          scroll: node.scrollHeight,
          client: node.clientHeight,
        }));
      });
    assert(
      geometry.every((g) => g.bottom <= g.footer - 4),
      `Scene ${i + 1} overlaps footer: ${JSON.stringify(geometry)}`,
    );
  }
  results.push("All six sample scenes fit within the web stage.");
  await page.locator('[data-slide="0"]').click();
  const headline = page.locator('[data-field="title"]');
  await headline.fill("A clearer product story");
  assert.equal(
    await page.locator(".main-stage h1").innerText(),
    "A clearer product story",
  );
  await page.reload();
  await page.locator(".main-stage h1").waitFor();
  assert.equal(
    await page.locator(".main-stage h1").innerText(),
    "A clearer product story",
  );
  results.push("Scene editing persists after reload.");
  await page.locator('[data-field="title"]').fill("");
  await page.reload();
  await page.locator('[data-field="title"]').waitFor();
  assert.equal(await page.locator('[data-field="title"]').inputValue(), "");
  await page.locator('[data-field="title"]').fill("A clearer product story");
  results.push(
    "An unfinished headline survives reload without discarding the draft.",
  );
  await page.getByRole("button", { name: "Present", exact: true }).click();
  await page.keyboard.press("ArrowRight");
  assert.match(
    await page.locator(".presentation-stage h1").innerText(),
    /Feedback is everywhere/,
  );
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".presentation-overlay").count(), 0);
  results.push("Presentation keyboard navigation and exit work.");
  for (const type of ["pptx", "html"]) {
    const downloadEvent = page.waitForEvent("download");
    await page.locator(`[data-action="${type}"]`).click();
    const download = await downloadEvent;
    const filename = path.join(directory, `browser-export.${type}`);
    await download.saveAs(filename);
    assert((await readFile(filename)).length > 1000);
  }
  results.push("Both export buttons produce nonempty files.");
  const offline = await browser.newPage();
  offline.on("pageerror", (error) => errors.push(error.message));
  await offline.goto("file://" + path.join(directory, "browser-export.html"));
  assert.match(await offline.locator("#count").innerText(), /1 \/ 6/);
  await offline.keyboard.press("End");
  assert.match(await offline.locator("#count").innerText(), /6 \/ 6/);
  await offline
    .getByRole("button", { name: "Speaker notes", exact: true })
    .click();
  assert.match(
    await offline.locator("#notes").innerText(),
    /Ask for volunteers/,
  );
  await offline.close();
  results.push(
    "Offline HTML navigation and speaker notes work without a server.",
  );
  await page
    .getByRole("button", { name: "Compare versions", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Save current as baseline", exact: true })
    .click();
  assert.equal(await page.locator(".comparison-table tbody tr").count(), 8);
  results.push("A baseline produces an inspectable eight-rule comparison.");
  await page
    .getByRole("button", { name: "Evidence library", exact: true })
    .click();
  const labelInput = page.locator('[data-record="0"][data-key="label"]');
  await labelInput.fill("Customer research pending");
  await page.getByRole("button", { name: "Story editor", exact: true }).click();
  await page.locator('[data-slide="1"]').click();
  assert.match(
    await page.locator(".main-stage .gs-refs").innerText(),
    /Customer research pending/,
  );
  results.push("Evidence changes propagate to referenced scenes.");
  await page.locator('[data-slide="0"]').click();
  await page.locator("#toast.visible").waitFor({ state: "hidden" });
  await page.screenshot({
    path: path.join(directory, "studio-desktop.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    "Mobile workspace overflows horizontally.",
  );
  await page.screenshot({
    path: path.join(directory, "studio-mobile.png"),
    fullPage: true,
  });
  results.push("Mobile layout fits a 390 px viewport.");
  await page.setViewportSize({ width: 1512, height: 1000 });
  await page
    .locator('[data-field="body"]')
    .fill("Repeated material ".repeat(40));
  await page.locator('[data-action="pptx"]').click();
  await page
    .getByRole("heading", { name: "Give every scene a closer look." })
    .waitFor();
  assert.match(
    await page.locator(".report-issue.error").first().innerText(),
    /density/i,
  );
  results.push("Overfilled scenes route to a blocking quality report.");
  assert.deepEqual(errors, []);
  await writeFile(
    path.join(directory, "browser-results.json"),
    JSON.stringify({ passed: results.length, results, errors }, null, 2),
  );
  console.log(JSON.stringify({ passed: results.length, results }, null, 2));
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
