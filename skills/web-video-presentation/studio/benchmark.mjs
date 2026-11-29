#!/usr/bin/env node
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { configuration, draft } from "./lib/ai.mjs";
import {
  planBenchmark,
  runBenchmark,
  blindReviewHtml,
  summarizeReviews,
} from "./lib/benchmark.mjs";

try {
  const args = process.argv.slice(2),
    value = (flag, fallback) =>
      args.includes(flag) ? args[args.indexOf(flag) + 1] : fallback;
  if (args[0] === "score") {
    if (!args[1] || !args[2])
      throw new Error(
        "Usage: node benchmark.mjs score <run.json> <reviews.json>",
      );
    console.log(
      JSON.stringify(
        summarizeReviews(
          JSON.parse(await readFile(args[1], "utf8")),
          JSON.parse(await readFile(args[2], "utf8")),
        ),
        null,
        2,
      ),
    );
  } else {
    const cases = JSON.parse(
      await readFile(
        value("--cases", new URL("./benchmarks/cases.json", import.meta.url)),
        "utf8",
      ),
    );
    const trials = Number(value("--trials", "1")),
      maxCalls = Number(value("--max-calls", "0"));
    const plan = planBenchmark(cases, trials, maxCalls);
    console.log(JSON.stringify(plan, null, 2));
    if (args.includes("--execute")) {
      const config = configuration();
      if (!plan.withinBudget)
        throw new Error(
          "The plan exceeds --max-calls. No provider requests were made.",
        );
      if (!config.configured)
        throw new Error("Configure AI_MODEL and AI_API_KEY to execute.");
      const out = path.resolve(value("--out", "output/benchmark"));
      await mkdir(out, { recursive: true });
      const run = await runBenchmark({
        cases,
        trials,
        maxCalls,
        conditions: {
          model: config.model,
          maxOutputTokens: config.maxTokens,
          timeoutMs: config.timeoutMs,
          providerOrigin: new URL(config.endpoint).origin,
        },
        runDraft: (input, systemPrompt) =>
          draft(input, { config, systemPrompt }),
      });
      await writeFile(path.join(out, "run.json"), JSON.stringify(run, null, 2));
      await writeFile(
        path.join(out, "blind-review.html"),
        blindReviewHtml(run),
      );
      console.log(`Saved run and blinded content-review packet in ${out}`);
    } else
      console.log(
        "Plan only. Add --execute with an explicit --max-calls budget to make paid provider requests.",
      );
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
