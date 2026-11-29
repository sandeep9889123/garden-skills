import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { validatePresentation, createStarter, slug } from "../lib/model.mjs";
import { evaluate, compare } from "../lib/quality.mjs";
import { exportHtml, renderScene } from "../lib/render.mjs";

const sample = JSON.parse(
  await readFile(new URL("../examples/launch.json", import.meta.url), "utf8"),
);
const copy = () => structuredClone(sample);
test("fictional sample passes rules while retaining its disclosure and human-review limits", () => {
  const r = evaluate(sample);
  assert.equal(r.status, "ready-for-review");
  assert.equal(r.checks.filter((c) => c.pass).length, 8);
  assert(r.issues.some((i) => i.code === "sample-content"));
  assert(r.limitations.some((x) => x.includes("accuracy")));
});
test("missing evidence references block exports instead of silently disappearing", () => {
  const s = copy();
  s.slides[0].evidenceIds = ["missing"];
  assert.equal(evaluate(s).status, "blocked");
  assert(
    evaluate(s).issues.some(
      (i) => i.code === "broken-reference" && i.slideId === s.slides[0].id,
    ),
  );
});
test("numeric claims without any provenance are blocked", () => {
  const s = copy();
  s.slides[0].title = "Reduced editing time by 40%";
  s.slides[0].evidenceIds = [];
  assert(
    evaluate(s).issues.some(
      (i) => i.code === "numeric-claim" && i.severity === "error",
    ),
  );
});
test("a target remains a target in the rendered scene", () => {
  const s = copy();
  s.slides[0].evidenceIds = ["pilot"];
  assert.match(renderScene(s), /target: Pilot learning goal/);
});
test("overfilled layouts block export", () => {
  const s = copy();
  s.slides[0].body = "Repeated content. ".repeat(40);
  assert.equal(evaluate(s).status, "blocked");
});
for (const layout of ["product", "steps", "evidence"])
  test(`${layout} layout rejects four cards`, () => {
    const s = copy();
    s.slides[0].layout = layout;
    s.slides[0].bullets = ["one", "two", "three", "four"];
    assert(evaluate(s).issues.some((i) => i.code === "bullet-count"));
  });
test("missing speaker notes are visible as review work", () => {
  const s = copy();
  s.slides[0].notes = "";
  assert.equal(evaluate(s).status, "needs-review");
  assert.equal(evaluate(s).checks.find((c) => c.id === "notes").pass, false);
});
test("invalid and adversarial schemas fail with readable errors", () => {
  for (const input of [
    null,
    [],
    {},
    { ...sample, theme: "__proto__" },
    { ...sample, slides: [null] },
    { ...sample, evidence: [null] },
    { ...sample, slides: [] },
  ])
    assert(validatePresentation(input).length);
});
test("duplicate identifiers are rejected", () => {
  const s = copy();
  s.slides[1].id = s.slides[0].id;
  assert(validatePresentation(s).some((x) => x.includes("Duplicate scene")));
});
test("starter creation preserves authored fields and labels unvalidated inputs", () => {
  const s = createStarter({
    title: "Approval workflow",
    audience: "Design PMs",
    objective: "Review a proposed flow",
    problem: "Requests wait too long",
    solution: "A shared queue",
    ask: "Join a pilot",
    workflow: "review",
  });
  assert.deepEqual(validatePresentation(s), []);
  assert.equal(s.slides[1].title, "Requests wait too long");
  assert.equal(s.evidence[0].kind, "assumption");
  assert.equal(evaluate(s).status, "needs-review");
});
test("exported HTML escapes imported text and safely embeds its JSON", () => {
  const s = copy();
  s.slides[0].title = "</script><script>window.injected=true</script>";
  s.title = "<img src=x onerror=alert(1)>";
  const html = exportHtml(s);
  assert(!html.includes("<script>window.injected=true</script>"));
  assert(!html.includes("<img src=x onerror=alert(1)>"));
  assert(html.includes("&lt;script&gt;"));
  assert(html.includes("\\u003c/script>"));
});
test("offline HTML has all scenes, keyboard navigation, and notes without external assets", () => {
  const html = exportHtml(sample);
  assert.equal(
    (html.match(/class="scene"/g) || []).length,
    sample.slides.length,
  );
  assert.match(html, /ArrowRight/);
  assert.match(html, /Speaker notes/);
  assert(!/<(?:script|link|img)[^>]+(?:src|href)="https?:/i.test(html));
});
test("comparison reports check changes without claiming measured AI quality", () => {
  const before = copy();
  before.slides[0].notes = "";
  const r = compare(before, sample);
  assert.equal(r.ruleScoreDelta, 12);
  assert.equal(r.comparable, true);
  assert.match(r.caveat, /does not establish AI quality/);
  const other = copy();
  other.audience = "Different audience";
  assert.equal(compare(other, sample).comparable, false);
});
test("export filenames do not contain paths or shell characters", () => {
  assert.equal(slug("../../My deck; $(id)"), "my-deck-id");
  assert.equal(slug("展示"), "presentation");
});
