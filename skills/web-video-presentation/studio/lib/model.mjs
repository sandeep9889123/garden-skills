export const WORKFLOWS = {
  launch: {
    name: "Product launch",
    labels: [
      "The opportunity",
      "The problem",
      "The product",
      "How it works",
      "The evidence",
      "The next step",
    ],
  },
  review: {
    name: "Stakeholder review",
    labels: [
      "The decision",
      "Context",
      "Options",
      "Tradeoffs",
      "Evidence",
      "The ask",
    ],
  },
  walkthrough: {
    name: "Feature walkthrough",
    labels: [
      "The promise",
      "Before",
      "After",
      "The walkthrough",
      "What to watch",
      "Try it",
    ],
  },
};
export const THEMES = {
  garden: {
    name: "Garden editorial",
    background: "#F2F3ED",
    foreground: "#173C31",
    accent: "#D3F26A",
    muted: "#65736C",
    paper: "#FFFFFF",
  },
  midnight: {
    name: "Midnight keynote",
    background: "#142923",
    foreground: "#F0F3E9",
    accent: "#CDF476",
    muted: "#B0C1B7",
    paper: "#203B32",
  },
  ink: {
    name: "Ink & paper",
    background: "#F4F0E8",
    foreground: "#242422",
    accent: "#E9AE7F",
    muted: "#706A62",
    paper: "#FFFCF7",
  },
};
export const LAYOUTS = [
  "cover",
  "split",
  "product",
  "steps",
  "evidence",
  "closing",
];
export function slug(value) {
  return (
    String(value)
      .normalize("NFKD")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase()
      .slice(0, 70) || "presentation"
  );
}
export function escapeHtml(value = "") {
  return String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}

// Keep the visible provenance legible. Full record labels, excerpts, and claim
// mappings travel in speaker notes, even when a scene references many records.
export function provenanceSummary(scene, refs) {
  const detail = refs.map((e) => `${e.kind}: ${e.label}`).join(" · ");
  const claims = scene.claims?.length
    ? `Claims: ${[...new Set(scene.claims.map((c) => c.kind))].join(", ")} · support unreviewed`
    : "";
  const full = [detail, claims].filter(Boolean).join(" · ");
  if (!full) return "Draft · evidence pending";
  if (full.length <= 145) return full;
  const counts = ["source", "assumption", "target"]
    .map((kind) => [kind, refs.filter((e) => e.kind === kind).length])
    .filter(([, count]) => count)
    .map(([kind, count]) => `${kind}: ${count}`)
    .join(" · ");
  return [counts, claims, "Details in notes"].filter(Boolean).join(" · ");
}

export function validatePresentation(value, { draft = false } = {}) {
  const errors = [];
  const object = (x) =>
    x !== null && typeof x === "object" && !Array.isArray(x);
  const text = (x, name, max, required = false) => {
    if (typeof x !== "string" || (!draft && x.length > max))
      errors.push(`${name} must be text of at most ${max} characters.`);
    else if (!draft && required && !x.trim())
      errors.push(`${name} must not be blank.`);
  };
  if (!object(value)) return ["Presentation must be a JSON object."];
  if (value.version !== 1) errors.push("version must be 1.");
  text(value.title, "title", 160, true);
  text(value.audience, "audience", 300, true);
  text(value.objective, "objective", 600, true);
  if (value.sourceMaterial !== undefined)
    text(value.sourceMaterial, "sourceMaterial", 30000);
  if (!Object.hasOwn(WORKFLOWS, value.workflow))
    errors.push("Unknown workflow.");
  if (!Object.hasOwn(THEMES, value.theme)) errors.push("Unknown theme.");
  if (value.sample !== undefined && typeof value.sample !== "boolean")
    errors.push("sample must be a boolean.");
  if (value.assets !== undefined) {
    if (!Array.isArray(value.assets) || value.assets.length > 12)
      errors.push("assets must contain at most 12 images.");
    else {
      const assetIds = new Set();
      let total = 0;
      for (const [i, asset] of value.assets.entries()) {
        if (!object(asset)) {
          errors.push(`assets[${i}] must be an object.`);
          continue;
        }
        text(asset.id, `assets[${i}].id`, 80, true);
        text(asset.alt, `assets[${i}].alt`, 300, true);
        if (assetIds.has(asset.id))
          errors.push(`Duplicate asset id: ${asset.id}`);
        assetIds.add(asset.id);
        const data = asset.data;
        if (
          typeof data !== "string" ||
          data.length > 1500000 ||
          !/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(
            data,
          ) ||
          !(
            data.startsWith("data:image/png;base64,iVBORw0KGgo") ||
            data.startsWith("data:image/jpeg;base64,/9j/")
          )
        )
          errors.push(
            `assets[${i}] must be an inline PNG or JPEG of at most 1.5 MB encoded.`,
          );
        if (typeof data === "string") total += data.length;
      }
      if (total > 5000000)
        errors.push("Combined images exceed the 5 MB encoded limit.");
    }
  }
  if (!Array.isArray(value.evidence) || value.evidence.length > 100)
    errors.push("evidence must be an array of at most 100 records.");
  else {
    const ids = new Set();
    value.evidence.forEach((e, i) => {
      if (!object(e)) {
        errors.push(`evidence[${i}] must be an object.`);
        return;
      }
      text(e.id, `evidence[${i}].id`, 80, true);
      if (ids.has(e.id)) errors.push(`Duplicate evidence id: ${e.id}`);
      ids.add(e.id);
      text(e.label, `evidence[${i}].label`, 180, true);
      text(e.text, `evidence[${i}].text`, 2000, true);
      text(e.source, `evidence[${i}].source`, 1000, true);
      if (!["source", "assumption", "target"].includes(e.kind))
        errors.push(
          `evidence[${i}].kind must be source, assumption, or target.`,
        );
    });
  }
  if (
    !Array.isArray(value.slides) ||
    !value.slides.length ||
    value.slides.length > 30
  )
    errors.push("slides must contain 1 to 30 scenes.");
  else {
    const ids = new Set();
    value.slides.forEach((s, i) => {
      if (!object(s)) {
        errors.push(`slides[${i}] must be an object.`);
        return;
      }
      text(s.id, `slides[${i}].id`, 80, true);
      if (ids.has(s.id)) errors.push(`Duplicate scene id: ${s.id}`);
      ids.add(s.id);
      text(s.title, `slides[${i}].title`, 240, true);
      text(s.eyebrow, `slides[${i}].eyebrow`, 80);
      text(s.body, `slides[${i}].body`, 2000);
      text(s.notes, `slides[${i}].notes`, 6000);
      if (s.assetId !== undefined && s.assetId !== null)
        text(s.assetId, `slides[${i}].assetId`, 80, true);
      if (s.claims !== undefined) {
        if (!Array.isArray(s.claims) || s.claims.length > 12)
          errors.push(`Scene ${i + 1} supports at most 12 claims.`);
        else {
          const claimIds = new Set();
          s.claims.forEach((c, j) => {
            if (!object(c)) {
              errors.push(`Scene ${i + 1}, claim ${j + 1} must be an object.`);
              return;
            }
            text(c.id, `slides[${i}].claims[${j}].id`, 80, true);
            text(c.text, `slides[${i}].claims[${j}].text`, 500, true);
            if (claimIds.has(c.id))
              errors.push(`Duplicate claim id in scene ${i + 1}.`);
            claimIds.add(c.id);
            if (!["fact", "assumption", "target"].includes(c.kind))
              errors.push(`Unknown claim kind in scene ${i + 1}.`);
            if (
              !Array.isArray(c.evidenceIds) ||
              c.evidenceIds.length > 20 ||
              c.evidenceIds.some((id) => typeof id !== "string")
            )
              errors.push(`Invalid claim evidence in scene ${i + 1}.`);
          });
        }
      }
      if (!LAYOUTS.includes(s.layout))
        errors.push(`Unknown layout on scene ${i + 1}.`);
      if (
        !Array.isArray(s.bullets) ||
        (!draft && s.bullets.length > 8) ||
        s.bullets.some(
          (x) => typeof x !== "string" || (!draft && x.length > 500),
        )
      )
        errors.push(
          `Scene ${i + 1} needs at most 8 text bullets, each at most 500 characters.`,
        );
      if (
        !Array.isArray(s.evidenceIds) ||
        s.evidenceIds.length > 20 ||
        s.evidenceIds.some((x) => typeof x !== "string")
      )
        errors.push(
          `Scene ${i + 1} needs an evidenceIds array of at most 20 strings.`,
        );
    });
  }
  return errors;
}
export function assertPresentation(spec) {
  const errors = validatePresentation(spec);
  if (errors.length) throw new Error(errors.join("\n"));
  return spec;
}
export function createStarter({
  title,
  audience,
  objective,
  problem,
  solution,
  ask,
  workflow = "launch",
  theme = "garden",
}) {
  const kind = Object.hasOwn(WORKFLOWS, workflow) ? workflow : "launch";
  const labels = WORKFLOWS[kind].labels;
  const headlines = [
    title || "Your next product story",
    problem || "Describe the user problem",
    solution || "Show the proposed solution",
    "Make the experience concrete",
    "What do we know so far?",
    ask || "Make the next step explicit",
  ];
  return {
    version: 1,
    title: title || "Untitled product story",
    audience: audience || "Define your audience",
    objective:
      objective || "Define what the audience needs to understand or decide",
    workflow: kind,
    theme: Object.hasOwn(THEMES, theme) ? theme : "garden",
    sample: false,
    evidence: [
      {
        id: "brief",
        label: "Initial product brief",
        kind: "assumption",
        source: "Author-provided brief, pending validation",
        text:
          [problem, solution, ask].filter(Boolean).join("\n") ||
          "Initial draft, add supporting evidence before sharing.",
      },
    ],
    slides: labels.map((label, i) => ({
      id: `scene-${i + 1}`,
      layout: LAYOUTS[i],
      eyebrow: label,
      title: headlines[i],
      body: i === 0 ? objective || "" : "",
      bullets: [],
      notes: "",
      evidenceIds: ["brief"],
    })),
  };
}
