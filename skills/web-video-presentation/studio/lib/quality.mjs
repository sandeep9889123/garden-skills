import { validatePresentation } from "./model.mjs";

// Rule results describe observable properties. They do not verify factual truth,
// visual taste, market demand, or whether a source actually supports a claim.
export function evaluate(spec) {
  const issues = [];
  const add = (code, severity, message, slideId = null) =>
    issues.push({ code, severity, message, slideId });
  const invalid = validatePresentation(spec);
  if (invalid.length)
    return {
      status: "blocked",
      ruleScore: 0,
      issues: invalid.map((message) => ({
        code: "schema",
        severity: "error",
        message,
        slideId: null,
      })),
      checks: [],
      limitations: ["Input did not pass structural validation."],
    };
  const evidence = new Map(spec.evidence.map((e) => [e.id, e]));
  let withReferences = 0;
  for (const s of spec.slides) {
    const words = [s.title, s.body, ...s.bullets]
      .join(" ")
      .trim()
      .split(/\s+/u)
      .filter(Boolean);
    if (s.title.length > 90)
      add(
        "title-length",
        "warning",
        "Shorten this headline to 90 characters or fewer for comfortable reading.",
        s.id,
      );
    if (
      words.length > 90 ||
      s.body.length > 380 ||
      s.bullets.some((b) => b.length > 120)
    )
      add(
        "density",
        "error",
        "This scene exceeds the supported layout text budget. Split it before exporting.",
        s.id,
      );
    const bulletLimit = ["steps", "product", "evidence"].includes(s.layout)
      ? 3
      : 4;
    if (s.bullets.length > bulletLimit)
      add(
        "bullet-count",
        "error",
        `This layout supports at most ${bulletLimit} bullets. Split the scene.`,
        s.id,
      );
    if (!s.notes.trim())
      add(
        "speaker-notes",
        "warning",
        "Add speaker notes so the story works beyond the screen.",
        s.id,
      );
    const refs = s.evidenceIds.map((id) => evidence.get(id)).filter(Boolean);
    if (refs.length) withReferences++;
    if (!s.evidenceIds.length)
      add(
        "missing-reference",
        "warning",
        "Attach a source, assumption, or target to make provenance explicit.",
        s.id,
      );
    for (const id of s.evidenceIds)
      if (!evidence.has(id))
        add(
          "broken-reference",
          "error",
          `Evidence reference "${id}" does not exist.`,
          s.id,
        );
    if (
      /\b\d+(?:\.\d+)?\s*(?:%|percent|x\b|users?\b|customers?\b)/i.test(
        words.join(" "),
      ) &&
      !refs.length
    )
      add(
        "numeric-claim",
        "error",
        "A numeric claim needs a source or an explicit assumption/target label.",
        s.id,
      );
    if (/\b(TODO|TBD|PLACEHOLDER|lorem ipsum)\b/i.test(words.join(" ")))
      add(
        "placeholder",
        "warning",
        "Replace placeholder content before sharing.",
        s.id,
      );
  }
  const hasNotes = spec.slides.every((s) => s.notes.trim());
  const unverified = spec.evidence.filter((e) => e.kind !== "source");
  if (spec.sample)
    add(
      "sample-content",
      "info",
      "This is fictional sample content, not customer evidence or measured results.",
    );
  if (unverified.length)
    add(
      "unverified-inputs",
      "info",
      `${unverified.length} evidence record(s) are assumptions or targets. Labels are preserved in both formats.`,
    );
  const checks = [
    { id: "structure", label: "Valid presentation structure", pass: true },
    {
      id: "density",
      label: "Readable text budget",
      pass: !issues.some((i) =>
        ["density", "title-length", "bullet-count"].includes(i.code),
      ),
    },
    {
      id: "references",
      label: "Evidence references attached",
      pass:
        withReferences === spec.slides.length &&
        !issues.some((i) => i.code === "broken-reference"),
    },
    { id: "notes", label: "Speaker notes on every scene", pass: hasNotes },
    {
      id: "placeholders",
      label: "No placeholder markers",
      pass: !issues.some((i) => i.code === "placeholder"),
    },
  ];
  return {
    status: issues.some((i) => i.severity === "error")
      ? "blocked"
      : issues.some((i) => i.severity === "warning")
        ? "needs-review"
        : "ready-for-review",
    ruleScore: Math.round(
      (checks.filter((c) => c.pass).length / checks.length) * 100,
    ),
    checks,
    issues,
    evidenceCoverage: {
      referencedScenes: withReferences,
      totalScenes: spec.slides.length,
    },
    limitations: [
      "Rule score measures these five checks only.",
      "Attached sources have not been checked for accuracy or support.",
      "Visual quality and usefulness require human review.",
    ],
  };
}
export function compare(baseline, candidate) {
  const before = evaluate(baseline),
    after = evaluate(candidate);
  return {
    evaluationType: "deterministic-output-checks",
    baseline: before,
    candidate: after,
    ruleScoreDelta: after.ruleScore - before.ruleScore,
    comparable:
      baseline.workflow === candidate.workflow &&
      baseline.audience === candidate.audience,
    caveat:
      "This comparison does not establish AI quality improvement or user preference. Keep briefs, models, tools, and budgets consistent for a model benchmark.",
  };
}
