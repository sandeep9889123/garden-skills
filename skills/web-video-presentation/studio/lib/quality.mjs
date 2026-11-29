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
  const assets = new Map((spec.assets || []).map((a) => [a.id, a]));
  let claimCount = 0,
    factsLinked = 0;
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
    const refs = [
      ...new Set([
        ...s.evidenceIds,
        ...(s.claims || []).flatMap((c) => c.evidenceIds),
      ]),
    ]
      .map((id) => evidence.get(id))
      .filter(Boolean);
    if (spec.sourceMaterial !== undefined) {
      const original = spec.sourceMaterial.replace(/\s+/g, " ").trim();
      for (const source of refs.filter((e) => e.kind === "source"))
        if (!original.includes(source.text.replace(/\s+/g, " ").trim()))
          add(
            "source-quote",
            "error",
            `Source record “${source.label}” is not an exact excerpt of the supplied source material. Repair the quote or add the original material.`,
            s.id,
          );
    }
    for (const claim of s.claims || []) {
      claimCount++;
      const claimRefs = claim.evidenceIds
        .map((id) => evidence.get(id))
        .filter(Boolean);
      for (const id of claim.evidenceIds)
        if (!evidence.has(id))
          add(
            "claim-reference",
            "error",
            `Claim “${claim.text}” refers to missing evidence: ${id}.`,
            s.id,
          );
      if (claim.kind === "fact") {
        if (!claimRefs.some((e) => e.kind === "source"))
          add(
            "unsupported-fact",
            "error",
            `Fact “${claim.text}” needs an actual source record. Assumptions and targets cannot support a fact.`,
            s.id,
          );
        else factsLinked++;
      }
      if (
        ![s.title, s.body, ...s.bullets]
          .join(" ")
          .replace(/\s+/g, " ")
          .includes(claim.text.replace(/\s+/g, " "))
      )
        add(
          "claim-not-visible",
          "warning",
          `Claim “${claim.text}” is not an exact excerpt of the visible scene. Update its mapping.`,
          s.id,
        );
    }
    if (s.assetId && !assets.has(s.assetId))
      add(
        "missing-asset",
        "error",
        "The screenshot attached to this scene is missing.",
        s.id,
      );
    if (
      s.assetId &&
      (words.length > 65 || s.body.length > 200 || s.bullets.length > 3)
    )
      add(
        "visual-density",
        "error",
        "A screenshot scene supports 65 visible words, 200 body characters, and three bullets. Split the content.",
        s.id,
      );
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
      !refs.length &&
      !(s.claims || []).some((c) =>
        c.evidenceIds.some((id) => evidence.has(id)),
      )
    )
      add(
        "numeric-claim",
        "error",
        "A numeric claim needs a source or an explicit assumption/target label.",
        s.id,
      );
    if (Array.isArray(s.claims)) {
      const quantitative = [
        ...words
          .join(" ")
          .matchAll(
            /(?:[$€₹£]\s*\d[\d,.]*|\b\d+(?:\.\d+)?\s*(?:%|percent|users?\b|customers?\b|hours?\b|minutes?\b|days?\b))/gi,
          ),
      ].map((m) => m[0].replace(/\s+/g, " "));
      if (
        quantitative.some(
          (value) =>
            !s.claims.some((c) => c.text.replace(/\s+/g, " ").includes(value)),
        )
      )
        add(
          "unmapped-number",
          "error",
          "Map each quantitative assertion to an exact claim excerpt and label it as a fact, assumption, or target.",
          s.id,
        );
    }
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
    {
      id: "claims",
      label: "Facts linked to source records",
      pass: !issues.some((i) =>
        [
          "unsupported-fact",
          "claim-reference",
          "claim-not-visible",
          "numeric-claim",
          "unmapped-number",
        ].includes(i.code),
      ),
    },
    {
      id: "assets",
      label: "Screenshots attached and within budget",
      pass: !issues.some((i) =>
        ["missing-asset", "visual-density"].includes(i.code),
      ),
    },
    {
      id: "source-quotes",
      label: "Supplied source quotes traceable",
      pass: !issues.some((i) => i.code === "source-quote"),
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
    claimCoverage: {
      declaredClaims: claimCount,
      factsWithSourceRecords: factsLinked,
      semanticSupport: "unreviewed",
    },
    limitations: [
      "Rule score measures observable checks only.",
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
