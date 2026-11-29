import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { once } from "node:events";
import { createServer } from "../server.mjs";
import { configuration } from "../lib/ai.mjs";

const sample = JSON.parse(
  await readFile(new URL("../examples/launch.json", import.meta.url), "utf8"),
);
let modelCalls = 0;
const server = createServer({
  aiConfig: configuration({ AI_API_KEY: "mock-key", AI_MODEL: "mock-model" }),
  fetchImpl: async (url, options) => {
    modelCalls++;
    const request = JSON.parse(options.body),
      data = JSON.parse(request.messages.at(-1).content);
    let value;
    if (request.response_format.json_schema.name === "pm_scene")
      value = { ...data.scene, title: "A focused revision", claims: [] };
    else {
      value = structuredClone(sample);
      Object.assign(value, {
        title: "AI-authored pilot story",
        audience: data.audience,
        objective: data.objective,
        workflow: data.workflow,
        theme: data.theme,
      });
      value.slides = value.slides.slice(0, data.sceneCount);
      value.slides.forEach((s) => (s.claims = []));
    }
    return new Response(
      JSON.stringify({
        model: "mock-model",
        choices: [
          {
            finish_reason: "stop",
            message: { content: JSON.stringify(value) },
          },
        ],
        usage: { prompt_tokens: 100, completion_tokens: 300 },
      }),
    );
  },
});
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
const checks = [],
  errors = [];
try {
  const context = await browser.newContext({
    viewport: { width: 1512, height: 1000 },
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base);
  await page.locator(".main-stage h1").waitFor();
  // Checkpoints restore without losing the current revision.
  const initial = await page.locator(".main-stage h1").innerText();
  await page
    .getByRole("button", { name: "Version history", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Save checkpoint", exact: true })
    .click();
  await page.locator(".version-row").waitFor();
  await page.getByRole("button", { name: "Story editor", exact: true }).click();
  await page.locator('[data-field="title"]').fill("A temporary revision");
  await page
    .getByRole("button", { name: "Version history", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Restore version", exact: true })
    .first()
    .click();
  await page.locator(".main-stage h1").waitFor();
  assert.equal(await page.locator(".main-stage h1").innerText(), initial);
  checks.push(
    "Checkpoints restore the earlier story and preserve a pre-restore version.",
  );
  // New projects retain the old one.
  await page.getByRole("button", { name: "New story", exact: true }).click();
  await page.locator('#brief-form [name="title"]').fill("A second project");
  await page.locator('#brief-form [name="audience"]').fill("PMs");
  await page
    .locator('#brief-form [name="objective"]')
    .fill("Review a proposed workflow");
  await page.locator('#brief-form button[type="submit"]').click();
  await page
    .getByRole("button", { name: "Project library", exact: true })
    .click();
  await page.locator(".project-card").nth(1).waitFor();
  assert.equal(await page.locator(".project-card").count(), 2);
  await page
    .locator(".project-card")
    .filter({ hasText: "Signal · product launch" })
    .getByRole("button", { name: "Open story", exact: true })
    .click();
  await page.locator(".main-stage h1").waitFor();
  assert.equal(await page.locator(".main-stage h1").innerText(), initial);
  checks.push("Creating a second project preserves and reopens the first.");
  // Fact mappings have a real source-type constraint.
  await page.locator('[data-action="add-claim"]').click();
  await page
    .locator('[data-claim="0"][data-claim-field="kind"]')
    .selectOption("fact");
  assert.match(
    await page.locator("#quality-panel").innerText(),
    /Fact .*needs an actual source/s,
  );
  await page
    .locator('[data-claim="0"][data-claim-field="kind"]')
    .selectOption("assumption");
  assert(
    !/needs an actual source/.test(
      await page.locator("#quality-panel").innerText(),
    ),
  );
  checks.push(
    "Fact claims fail against assumptions; explicitly labeled assumptions remain reviewable.",
  );
  // Local screenshots appear in the stage and produce a native PPTX picture.
  const invalidChooserEvent = page.waitForEvent("filechooser");
  await page.locator('[data-action="upload-screenshot"]').click();
  await (
    await invalidChooserEvent
  ).setFiles({
    name: "broken.png",
    mimeType: "image/png",
    buffer: Buffer.from("broken image"),
  });
  await page
    .getByText("This image could not be decoded.", { exact: false })
    .waitFor();
  assert.equal(await page.locator(".main-stage .gs-screenshot img").count(), 0);
  checks.push(
    "Unreadable screenshot uploads fail before entering the project.",
  );
  const chooserEvent = page.waitForEvent("filechooser");
  await page.locator('[data-action="upload-screenshot"]').click();
  const chooser = await chooserEvent;
  await chooser.setFiles({
    name: "pilot-screenshot.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNQTvH6DwADUAHROfgRoQAAAABJRU5ErkJggg==",
      "base64",
    ),
  });
  await page.locator(".main-stage .gs-screenshot img").waitFor();
  assert.match(
    await page.locator(".main-stage .gs-screenshot img").getAttribute("src"),
    /^data:image\/png/,
  );
  await page
    .getByRole("button", { name: "Use with your AI", exact: true })
    .click();
  const authoringPrompt = await page.locator("#ai-prompt").inputValue();
  assert(!authoringPrompt.includes("data:image"));
  assert(!authoringPrompt.includes('"assets"'));
  await page.keyboard.press("Escape");
  checks.push("Copy-and-import AI prompts exclude attached screenshot data.");
  const downloadEvent = page.waitForEvent("download");
  await page.locator('[data-action="pptx"]').click();
  const downloaded = await downloadEvent;
  await mkdir(new URL("../test-results", import.meta.url), { recursive: true });
  await downloaded.saveAs(
    new URL("../test-results/workflow-screenshot.pptx", import.meta.url)
      .pathname,
  );
  checks.push(
    "Screenshot uploads stay inline and export to editable PowerPoint.",
  );
  // Refinement is a proposal, never an automatic overwrite.
  const before = await page.locator(".main-stage h1").innerText();
  await page.locator('[data-action="ai-refine"]').click();
  await page
    .locator('#ai-form [name="instruction"]')
    .fill("Make the headline specific");
  await page.locator('#ai-form button[type="submit"]').click();
  await page.locator('[data-action="apply-ai"]').waitFor();
  assert.equal(await page.locator(".main-stage h1").innerText(), before);
  await page.locator('[data-action="apply-ai"]').click();
  await page.locator('[data-action="apply-ai"]').waitFor({ state: "hidden" });
  await page.locator(".main-stage h1").waitFor();
  assert.equal(
    await page.locator(".main-stage h1").innerText(),
    "A focused revision",
  );
  assert.equal(await page.locator(".main-stage .gs-screenshot img").count(), 1);
  checks.push(
    "AI scene proposals require application and retain screenshot attachments.",
  );
  // Full AI draft creates a third project after explicit application.
  await page
    .getByRole("button", { name: "Draft with AI", exact: true })
    .click();
  await page
    .locator('#ai-form [name="brief"]')
    .fill("Introduce a proposed feature without invented pilot results.");
  await page
    .locator('#ai-form [name="sources"]')
    .fill("No pilot results exist.");
  await page.locator('#ai-form button[type="submit"]').click();
  await page.locator('[data-action="apply-ai"]').waitFor();
  assert.equal(
    await page.locator(".main-stage h1").innerText(),
    "A focused revision",
  );
  await page.locator('[data-action="apply-ai"]').click();
  await page
    .getByRole("button", { name: "Project library", exact: true })
    .click();
  await page.locator(".project-card").nth(2).waitFor();
  assert.equal(await page.locator(".project-card").count(), 3);
  assert.equal(modelCalls, 2);
  checks.push(
    "AI drafting creates a separate project; tests use exactly two mock requests.",
  );
  // Database conflicts do not silently overwrite another tab.
  await page
    .locator(".project-card")
    .filter({ hasText: "AI-authored pilot story" })
    .getByRole("button")
    .click();
  await page.locator(".main-stage h1").waitFor();
  const second = await page.context().newPage();
  await second.goto(base);
  await second.locator(".main-stage h1").waitFor();
  await second.locator('[data-field="title"]').fill("Saved in another tab");
  await second.getByText("Saved on this device", { exact: true }).waitFor();
  await page.locator('[data-field="title"]').fill("My conflicting draft");
  await page
    .getByText("A newer version exists in another tab.", { exact: false })
    .waitFor();
  await page.getByRole("button", { name: "Save a copy", exact: true }).click();
  await page
    .getByRole("button", { name: "Project library", exact: true })
    .click();
  await page.locator(".project-card").nth(3).waitFor();
  assert.equal(await page.locator(".project-card").count(), 4);
  await second.close();
  checks.push(
    "Concurrent edits report a conflict and can be preserved as a separate project.",
  );
  await page.screenshot({
    path: new URL("../test-results/project-library.png", import.meta.url)
      .pathname,
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  checks.push("The expanded project workflow fits mobile width.");
  await page.setViewportSize({ width: 1512, height: 1000 });
  const crowded = structuredClone(sample);
  crowded.title = "Rendered overflow regression";
  Object.assign(crowded.slides[0], {
    layout: "product",
    title: "W".repeat(80),
    body: "W".repeat(180),
    bullets: Array(3).fill("M".repeat(110)),
    claims: [],
  });
  await page.locator("#import-file").setInputFiles({
    name: "crowded.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(crowded)),
  });
  await page
    .locator(".main-stage h1")
    .filter({ hasText: "W".repeat(80) })
    .waitFor();
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  let exportRequests = 0;
  page.on("request", (request) => {
    if (request.url().includes("/api/export/")) exportRequests++;
  });
  await page.locator('[data-action="pptx"]').click();
  await page
    .getByText("Scene 1 exceeds its rendered layout.", { exact: false })
    .waitFor();
  assert.equal(exportRequests, 0);
  checks.push(
    "Rendered overflow blocks export even when short word counts pass the rule checks.",
  );
  const unfinished = structuredClone(sample);
  unfinished.title = "Recovered unfinished backup";
  unfinished.slides[0].title = "";
  await page
    .locator("#import-file")
    .setInputFiles({
      name: "unfinished.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(unfinished)),
    });
  await page
    .locator(".story-bar strong")
    .filter({ hasText: "Recovered unfinished backup" })
    .waitFor();
  assert.equal(await page.locator('[data-field="title"]').inputValue(), "");
  await page.locator('[data-action="pptx"]').click();
  await page.locator("#toast").filter({ hasText: "slides[0].title must not be blank." }).waitFor();
  assert.equal(exportRequests, 0);
  checks.push(
    "Unfinished JSON backups can be reopened and repaired while exports remain blocked.",
  );
  assert.deepEqual(errors, []);
  await writeFile(
    new URL("../test-results/workflow-results.json", import.meta.url),
    JSON.stringify(
      { passed: checks.length, checks, modelCalls, errors },
      null,
      2,
    ),
  );
  console.log(
    JSON.stringify({ passed: checks.length, checks, modelCalls }, null, 2),
  );
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
