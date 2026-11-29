# Evaluate an improvement before claiming it

The fixtures cover a launch with no results, a stakeholder tradeoff, and a
walkthrough with an uncertain numeric target. They are synthetic, not customer
research. A `holdout` flag identifies a reserve case. Keep real evaluation cases
out of prompt iteration and keep private material out of Git.

Plan first, with no provider requests:

```bash
node benchmark.mjs --trials 2
```

Execute only after configuring a model, with an explicit provider-call budget:

```bash
node --env-file=.env.local benchmark.mjs --execute --trials 2 --max-calls 12 --out output/experiment
```

Three cases, two trials and two variants make 12 provider calls. The baseline
and enhanced prompts use the same JSON contract, model, input, and output-token
cap. Each pair has randomized execution order and A/B assignment. The report
records the dataset hash, prompt version, returned model identifiers, latency,
token usage, failures, and rule checks. There are no automatic retries.

Open `output/experiment/blind-review.html` for a human content review. Keep the
separate `run.json` away from a reviewer until their preferences are recorded.
The page hides variant identity; its A/B content is still inspectable. It evaluates
clarity, fidelity to source material, and usefulness for the decision. Visual
quality needs a separate review of rendered HTML and PowerPoint.

Download the review responses and summarize them:

```bash
node benchmark.mjs score output/experiment/run.json reviews.json
```

Counts and preference rates describe these reviewed pairs. The Wilson interval
assumes independent non-tied judgments, which repeated cases and a single reviewer
can violate. Do not turn a small fixture run into a population-level quality claim.
Failed pairs and pairs with different returned model identifiers remain visible
in the run and are excluded from the blind packet and preference scoring.

No paid model evaluation or human-preference result is bundled with this code.
Automated tests use mock responses to verify the harness, not to establish that
the enhanced prompt produces better outputs.
