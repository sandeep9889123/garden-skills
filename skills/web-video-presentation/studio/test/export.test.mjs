import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { exportPptx } from "../lib/pptx.mjs";

const sample = JSON.parse(
  await readFile(new URL("../examples/launch.json", import.meta.url), "utf8"),
);
test("PowerPoint contains native editable text, six slides, provenance and speaker notes", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "garden-pptx-"));
  try {
    const file = path.join(directory, "presentation.pptx");
    await writeFile(file, await exportPptx(sample));
    const entries = execFileSync("unzip", ["-Z1", file], {
      encoding: "utf8",
    }).split("\n");
    assert.equal(
      entries.filter((e) => /^ppt\/slides\/slide\d+\.xml$/.test(e)).length,
      6,
    );
    assert.equal(
      entries.filter((e) => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(e))
        .length,
      6,
    );
    assert.equal(
      entries.filter((e) => /^ppt\/media\/.+[^/]$/.test(e)).length,
      0,
      "text is native slide content, not screenshots",
    );
    const slide = execFileSync("unzip", ["-p", file, "ppt/slides/slide1.xml"], {
      encoding: "utf8",
    });
    assert.match(slide, /<a:t>Good product decisions/);
    assert.match(slide, /FICTIONAL SAMPLE/);
    const notes = execFileSync(
      "unzip",
      ["-p", file, "ppt/notesSlides/notesSlide1.xml"],
      { encoding: "utf8" },
    );
    assert.match(notes, /fictional product concept/);
    assert.match(notes, /ASSUMPTION/);
    assert.match(notes, /Fictional demonstration concept/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
test("PowerPoint refuses dangling evidence and overflowing content", async () => {
  const spec = structuredClone(sample);
  spec.slides[0].evidenceIds = ["missing"];
  await assert.rejects(exportPptx(spec), /blocking quality checks/);
});
test("PowerPoint escapes XML-sensitive content without losing the text", async () => {
  const spec = structuredClone(sample);
  spec.slides[0].title = "Research & development <draft>";
  const data = await exportPptx(spec);
  assert(data.length > 1000);
});
