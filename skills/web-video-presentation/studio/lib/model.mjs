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

export function validatePresentation(value) {
  const errors = [];
  const object = (x) =>
    x !== null && typeof x === "object" && !Array.isArray(x);
  const text = (x, name, max, required = false) => {
    if (typeof x !== "string" || x.length > max)
      errors.push(`${name} must be text of at most ${max} characters.`);
    else if (required && !x.trim()) errors.push(`${name} must not be blank.`);
  };
  if (!object(value)) return ["Presentation must be a JSON object."];
  if (value.version !== 1) errors.push("version must be 1.");
  text(value.title, "title", 160, true);
  text(value.audience, "audience", 300, true);
  text(value.objective, "objective", 600, true);
  if (!Object.hasOwn(WORKFLOWS, value.workflow))
    errors.push("Unknown workflow.");
  if (!Object.hasOwn(THEMES, value.theme)) errors.push("Unknown theme.");
  if (value.sample !== undefined && typeof value.sample !== "boolean")
    errors.push("sample must be a boolean.");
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
      if (!LAYOUTS.includes(s.layout))
        errors.push(`Unknown layout on scene ${i + 1}.`);
      if (
        !Array.isArray(s.bullets) ||
        s.bullets.length > 8 ||
        s.bullets.some((x) => typeof x !== "string" || x.length > 500)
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
