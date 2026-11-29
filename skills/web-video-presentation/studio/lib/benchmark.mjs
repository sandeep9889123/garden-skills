import { randomInt, createHash } from "node:crypto";
import { evaluate } from "./quality.mjs";
import { escapeHtml as h } from "./model.mjs";
import { BASELINE_PROMPT, SYSTEM_PROMPT, PROMPT_VERSION } from "./ai.mjs";

export function planBenchmark(cases, trials = 1, maxCalls = 0) {
  if (
    !Array.isArray(cases) ||
    !cases.length ||
    cases.length > 20 ||
    !Number.isInteger(trials) ||
    trials < 1 ||
    trials > 5
  )
    throw new Error("Use 1–20 cases and 1–5 trials.");
  const ids = new Set();
  for (const c of cases) {
    if (typeof c.id !== "string" || ids.has(c.id) || !c.input)
      throw new Error("Cases need unique ids and draft inputs.");
    ids.add(c.id);
  }
  const calls = cases.length * trials * 2;
  return {
    cases: cases.length,
    trials,
    calls,
    withinBudget: calls <= maxCalls,
    promptVersion: PROMPT_VERSION,
    datasetHash: createHash("sha256")
      .update(JSON.stringify(cases))
      .digest("hex"),
    note: "Synthetic fixtures test the workflow. They do not establish customer value or better AI outputs.",
  };
}
export async function runBenchmark({
  cases,
  trials = 1,
  maxCalls,
  runDraft,
  conditions,
  coin = () => randomInt(2),
}) {
  const plan = planBenchmark(cases, trials, maxCalls);
  if (!plan.withinBudget)
    throw new Error(
      `This run needs ${plan.calls} provider calls. Increase the explicit --max-calls budget to execute.`,
    );
  const pairs = [];
  for (const item of cases)
    for (let trial = 0; trial < trials; trial++) {
      const variants = coin()
          ? ["enhanced", "baseline"]
          : ["baseline", "enhanced"],
        outputs = {};
      for (const variant of variants) {
        try {
          const result = await runDraft(
            item.input,
            variant === "baseline" ? BASELINE_PROMPT : SYSTEM_PROMPT,
          );
          outputs[variant] = { ...result, report: evaluate(result.spec) };
        } catch (error) {
          outputs[variant] = { error: error.message };
        }
      }
      const mapping = coin()
        ? { A: "enhanced", B: "baseline" }
        : { A: "baseline", B: "enhanced" };
      pairs.push({
        id: `${item.id}-${trial + 1}`,
        caseId: item.id,
        trial: trial + 1,
        input: item.input,
        holdout: Boolean(item.holdout),
        mapping,
        outputs,
      });
    }
  return {
    version: 1,
    createdAt: new Date().toISOString(),
    plan,
    conditions,
    pairs,
    limits: [
      "Rule checks are not a human preference result.",
      "Different returned model identifiers invalidate a controlled model comparison.",
      "Synthetic briefs do not establish community demand.",
    ],
  };
}
export function summarizeReviews(run, reviews) {
  if (!Array.isArray(reviews)) throw new Error("Reviews must be an array.");
  let enhanced = 0,
    baseline = 0,
    ties = 0;
  const seen = new Set();
  for (const review of reviews) {
    const pair = run.pairs.find((p) => p.id === review.pairId);
    if (
      !pair ||
      seen.has(review.pairId) ||
      !["A", "B", "equal"].includes(review.preference)
    )
      throw new Error("Unknown, duplicate, or invalid review.");
    if (pair.outputs.baseline.error || pair.outputs.enhanced.error)
      throw new Error(
        "Do not score failed generation pairs as a blinded preference.",
      );
    if (pair.outputs.baseline.model !== pair.outputs.enhanced.model)
      throw new Error(
        "Returned model identifiers differ. Exclude this uncontrolled pair.",
      );
    seen.add(review.pairId);
    if (review.preference === "equal") ties++;
    else if (pair.mapping[review.preference] === "enhanced") enhanced++;
    else baseline++;
  }
  const n = enhanced + baseline;
  let interval = null;
  if (n) {
    const z = 1.96,
      p = enhanced / n,
      den = 1 + (z * z) / n,
      center = (p + (z * z) / (2 * n)) / den,
      half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / den;
    interval = [Math.max(0, center - half), Math.min(1, center + half)];
  }
  return {
    reviewedPairs: reviews.length,
    enhancedPreferred: enhanced,
    baselinePreferred: baseline,
    ties,
    enhancedPreferenceRateExcludingTies: n ? enhanced / n : null,
    wilson95IntervalExcludingTies: interval,
    intervalAssumption:
      "The interval assumes independent non-tied judgments. Repeated cases or one reviewer can violate this assumption.",
    note: "Descriptive reviewer preference for these pairs. This does not establish population-level superiority or adoption.",
  };
}
export function blindReviewHtml(run) {
  const deck = (spec) =>
    spec.slides
      .map(
        (s, i) =>
          `<article><span>Scene ${i + 1}</span><h3>${h(s.title)}</h3><p>${h(s.body)}</p><ul>${s.bullets.map((b) => `<li>${h(b)}</li>`).join("")}</ul><details><summary>Notes and evidence</summary><p>${h(s.notes)}</p>${spec.evidence
            .filter((e) =>
              [
                ...s.evidenceIds,
                ...(s.claims || []).flatMap((c) => c.evidenceIds),
              ].includes(e.id),
            )
            .map(
              (e) =>
                `<p><b>${h(e.kind)}: ${h(e.label)}</b><br>${h(e.text)}<br>${h(e.source)}</p>`,
            )
            .join("")}</details></article>`,
      )
      .join("");
  const pairs = run.pairs.filter(
    (p) =>
      !p.outputs.baseline.error &&
      !p.outputs.enhanced.error &&
      p.outputs.baseline.model === p.outputs.enhanced.model,
  );
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Blind narrative review</title><style>body{font:16px/1.6 Arial,sans-serif;color:#173c31;background:#f4f6ef;max-width:1200px;margin:auto;padding:30px}h1,h2,h3{font-family:Georgia,serif}section{margin:35px 0;border-top:1px solid #bdc8b3;padding-top:20px}.pair{display:grid;grid-template-columns:1fr 1fr;gap:25px}.candidate,fieldset{background:white;border:1px solid #dce3d4;border-radius:8px;padding:20px}.candidate{max-height:650px;overflow:auto}article{border-bottom:1px solid #e3e8dd;padding:15px 0}article>span{font-size:12px;color:#78886b}label{margin-right:20px}textarea{width:100%;box-sizing:border-box;min-height:70px;margin-top:15px}button{background:#173c31;color:white;padding:14px;border:0;border-radius:7px;cursor:pointer}@media(max-width:700px){.pair{grid-template-columns:1fr}}</style></head><body><h1>Blind narrative review</h1><p>Compare clarity, source fidelity, and usefulness for the stated decision. This review covers content, not visual rendering. Variant identities are held in the separate run report.</p><form>${pairs.map((pair) => `<section data-pair="${h(pair.id)}"><h2>${h(pair.caseId)} · trial ${pair.trial}</h2><p><b>Audience:</b> ${h(pair.input.audience)}<br><b>Objective:</b> ${h(pair.input.objective)}</p><details><summary>Original brief and source material</summary><p>${h(pair.input.brief)}</p><pre style="white-space:pre-wrap">${h(pair.input.sources)}</pre></details><div class="pair">${["A", "B"].map((label) => `<div class="candidate"><h2>Candidate ${label}</h2>${deck(pair.outputs[pair.mapping[label]].spec)}</div>`).join("")}</div><fieldset><legend>Which would you use with less correction?</legend>${["A", "B", "equal"].map((label) => `<label><input type="radio" name="${h(pair.id)}" value="${label}" required>${label === "equal" ? "Equal" : label}</label>`).join("")}<textarea aria-label="Reason for preference" placeholder="Explain what affected your choice" required></textarea></fieldset></section>`).join("")}<button type="submit">Download review responses</button></form><script>document.querySelector('form').onsubmit=e=>{e.preventDefault();const reviews=[...document.querySelectorAll('[data-pair]')].map(section=>({pairId:section.dataset.pair,preference:section.querySelector('input:checked').value,reason:section.querySelector('textarea').value}));const url=URL.createObjectURL(new Blob([JSON.stringify(reviews,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='reviews.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);};</script></body></html>`;
}
