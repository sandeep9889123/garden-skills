import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { validatePresentation } from "../lib/model.mjs";
import { evaluate } from "../lib/quality.mjs";
import { exportPptx } from "../lib/pptx.mjs";
import { exportHtml } from "../lib/render.mjs";
const sample = JSON.parse(
  await readFile(new URL("../examples/launch.json", import.meta.url), "utf8"),
);
const png =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNQTvH6DwADUAHROfgRoQAAAABJRU5ErkJggg==";
test("a fact cannot use an assumption or target as its source", () => {
  const spec = structuredClone(sample);
  spec.slides[0].claims = [
    {
      id: "fact",
      text: spec.slides[0].body,
      kind: "fact",
      evidenceIds: ["concept", "pilot"],
    },
  ];
  assert(evaluate(spec).issues.some((i) => i.code === "unsupported-fact"));
  assert.equal(evaluate(spec).status, "blocked");
});
test("source attachment stays explicitly unreviewed even when fact checks pass", () => {
  const spec = structuredClone(sample);
  spec.evidence.push({
    id: "memo",
    kind: "source",
    label: "Supplied concept memo",
    text: spec.slides[0].body,
    source: "Provided text, section 1",
  });
  spec.slides[0].claims = [
    {
      id: "fact",
      text: spec.slides[0].body,
      kind: "fact",
      evidenceIds: ["memo"],
    },
  ];
  const report = evaluate(spec);
  assert.equal(report.claimCoverage.factsWithSourceRecords, 1);
  assert.equal(report.claimCoverage.semanticSupport, "unreviewed");
  assert(!report.issues.some((i) => i.code === "unsupported-fact"));
});
test("claim mappings drift visibly when the scene text changes", () => {
  const spec = structuredClone(sample);
  spec.slides[0].claims = [
    {
      id: "old",
      text: "Content that no longer exists",
      kind: "assumption",
      evidenceIds: ["concept"],
    },
  ];
  assert(evaluate(spec).issues.some((i) => i.code === "claim-not-visible"));
});
test("claim-level missing references block exports", () => {
  const spec = structuredClone(sample);
  spec.slides[0].claims = [
    {
      id: "bad",
      text: spec.slides[0].body,
      kind: "fact",
      evidenceIds: ["missing"],
    },
  ];
  assert.equal(evaluate(spec).status, "blocked");
});
test("AI-authored numeric assertions need explicit claim mappings even with scene references", () => {
  const spec = structuredClone(sample);
  spec.slides[0].title = "Target: reduce setup time by 20%";
  spec.slides[0].claims = [];
  assert(evaluate(spec).issues.some((i) => i.code === "unmapped-number"));
  spec.slides[0].claims = [
    {
      id: "target",
      text: spec.slides[0].title,
      kind: "target",
      evidenceIds: ["pilot"],
    },
  ];
  assert(!evaluate(spec).issues.some((i) => i.code === "unmapped-number"));
});
test("AI-supplied source records must quote the authoring material exactly", () => {
  const spec = structuredClone(sample);
  spec.sourceMaterial = "Original memo says no measured results exist.";
  spec.evidence[1] = {
    ...spec.evidence[1],
    kind: "source",
    text: "Invented quote about customer results",
  };
  assert(evaluate(spec).issues.some((i) => i.code === "source-quote"));
  spec.evidence[1].text = "no measured results exist.";
  assert(!evaluate(spec).issues.some((i) => i.code === "source-quote"));
});
test("an unfinished draft can be recovered without becoming exportable", () => {
  const spec = structuredClone(sample);
  spec.slides[0].title = "";
  spec.slides[0].bullets = Array(9).fill("Draft idea");
  assert(validatePresentation(spec).length);
  assert.deepEqual(validatePresentation(spec, { draft: true }), []);
  assert.equal(evaluate(spec).status, "blocked");
});
test("external images, SVG, wrong signatures and missing screenshot references fail", () => {
  for (const data of [
    "https://example.com/image.png",
    "data:image/svg+xml;base64,PHN2Zz4=",
    "data:image/png;base64,AAAA",
  ]) {
    const spec = {
      ...structuredClone(sample),
      assets: [{ id: "image", alt: "Test", data }],
    };
    assert(validatePresentation(spec).length);
  }
  const spec = structuredClone(sample);
  spec.slides[0].assetId = "missing";
  assert.equal(evaluate(spec).status, "blocked");
});
test("screenshots and claim labels survive native PPTX and offline HTML export", async () => {
  const spec = structuredClone(sample);
  spec.assets = [{ id: "image", alt: "Fictional test screenshot", data: png }];
  spec.slides[0].assetId = "image";
  spec.slides[0].claims = [
    {
      id: "proposal",
      text: spec.slides[0].body,
      kind: "assumption",
      evidenceIds: ["concept"],
    },
  ];
  const html = exportHtml(spec);
  assert(html.includes(png));
  assert.match(html, /support unreviewed/);
  assert.match(html, /Fictional test screenshot/);
  const dir = await mkdtemp(path.join(tmpdir(), "garden-image-"));
  try {
    const file = path.join(dir, "image.pptx");
    await writeFile(file, await exportPptx(spec));
    const xml = execFileSync("unzip", ["-p", file, "ppt/slides/slide1.xml"], {
      encoding: "utf8",
    });
    assert.match(xml, /<p:pic>/);
    assert.match(xml, /Fictional test screenshot/);
    const notes = execFileSync(
      "unzip",
      ["-p", file, "ppt/notesSlides/notesSlide1.xml"],
      { encoding: "utf8" },
    );
    assert.match(notes, /CLAIM \(assumption, support unreviewed\)/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
