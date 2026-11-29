import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  planBenchmark,
  runBenchmark,
  blindReviewHtml,
  summarizeReviews,
} from "../lib/benchmark.mjs";
const sample = JSON.parse(
  await readFile(new URL("../examples/launch.json", import.meta.url), "utf8"),
);
const cases = [
  {
    id: "brief",
    input: {
      brief: "Original brief",
      sources: "No measured results.",
      audience: sample.audience,
      objective: sample.objective,
    },
  },
];
test("benchmark planning makes required calls and dataset identity explicit", () => {
  const plan = planBenchmark(cases, 2, 4);
  assert.equal(plan.calls, 4);
  assert.equal(plan.withinBudget, true);
  assert.equal(plan.datasetHash, planBenchmark(cases, 2, 4).datasetHash);
});
test("an insufficient explicit call budget prevents all model execution", async () => {
  let calls = 0;
  await assert.rejects(
    runBenchmark({
      cases,
      maxCalls: 1,
      runDraft: async () => {
        calls++;
      },
    }),
    /explicit/,
  );
  assert.equal(calls, 0);
});
test("paired runs preserve conditions and randomized identities for blinded review", async () => {
  let calls = 0;
  const run = await runBenchmark({
    cases,
    maxCalls: 2,
    conditions: { model: "fake-model", maxOutputTokens: 1000 },
    coin: () => 1,
    runDraft: async (input, prompt) => {
      calls++;
      return {
        spec: sample,
        model: "fake-model",
        usage: { inputTokens: 50, outputTokens: 100 },
        latencyMs: 25,
      };
    },
  });
  assert.equal(calls, 2);
  assert.deepEqual(run.pairs[0].mapping, { A: "enhanced", B: "baseline" });
  const html = blindReviewHtml(run);
  assert.match(html, /Candidate A/);
  assert(!html.includes('"mapping"'));
  assert(!html.includes("fake-model"));
  const summary = summarizeReviews(run, [
    { pairId: "brief-1", preference: "A" },
  ]);
  assert.equal(summary.enhancedPreferred, 1);
  assert.equal(summary.reviewedPairs, 1);
  assert(summary.wilson95IntervalExcludingTies[0] < 0.5);
  assert.throws(
    () =>
      summarizeReviews(run, [
        { pairId: "brief-1", preference: "A" },
        { pairId: "brief-1", preference: "B" },
      ]),
    /duplicate/,
  );
});
test("failed generations remain in the run and are excluded from preference scoring", async () => {
  let calls = 0;
  const run = await runBenchmark({
    cases,
    maxCalls: 2,
    coin: () => 0,
    runDraft: async () => {
      calls++;
      if (calls === 1) throw new Error("Provider failed");
      return { spec: sample, model: "fake" };
    },
  });
  assert.equal(run.pairs[0].outputs.baseline.error, "Provider failed");
  assert.throws(
    () => summarizeReviews(run, [{ pairId: "brief-1", preference: "A" }]),
    /failed generation/,
  );
  assert.equal(
    summarizeReviews(run, []).enhancedPreferenceRateExcludingTies,
    null,
  );
});
test("different returned model identifiers cannot become a controlled preference result", async () => {
  let calls = 0;
  const run = await runBenchmark({
    cases,
    maxCalls: 2,
    coin: () => 0,
    runDraft: async () => ({ spec: sample, model: `model-${++calls}` }),
  });
  assert.throws(
    () => summarizeReviews(run, [{ pairId: "brief-1", preference: "A" }]),
    /model identifiers differ/,
  );
  assert(!blindReviewHtml(run).includes('data-pair="brief-1"'));
});
