# Garden PM Studio

A local workspace for PMs to turn a product story into an editable PowerPoint
deck and an interactive web presentation from the same content.

This extension builds on ConardLi's Garden Skills presentation workflow, its
fixed 16:9 stage and scaled-frame pattern, and its practice of explicit review.
The original React/TTS scaffold remains available alongside this standalone editor.
The extension adds structured PM content, native editable deck output, evidence
labels, rule reports, and version comparisons. See [LICENSE](../../../LICENSE).

## Start

Node.js 20 or newer is required. From the repository root:

```bash
npm run pm:install
npm run pm:start
```

Open `http://127.0.0.1:4173`. Set `PORT` to change the port. The server binds only
to loopback, rejects cross-origin writes, and is intended for a local machine.
Do not expose it as a hosted service without adding authentication, deployment
controls, and appropriate input/rate limits.

## What you can do

- Start a product launch, stakeholder review, or feature walkthrough.
- Edit scene content, layout, theme, and speaker notes.
- Keep sources, assumptions, and targets distinct in an evidence library.
- Preview scenes, present with arrow keys, and exit with Escape.
- Export a self-contained interactive HTML file and a PowerPoint with editable
  native text/shapes. Speaker notes and provenance travel with both outputs.
- Save/import the JSON specification and compare a saved baseline with revisions.
- Use a supplied authoring prompt with your existing AI tool, then import its JSON.

There is no connected model, external API call, analytics, or remote account.
The “new story” form creates a structured starter using the text you provide.
The sample project is fictional and contains no customer findings or measured
performance results. Stories persist in browser storage on the same local origin;
download JSON for durable copies. Clearing browser storage removes local drafts.

## Command line

From this directory:

```bash
npm run demo
node cli.mjs check examples/launch.json
node cli.mjs build examples/launch.json --out output/launch
node cli.mjs compare baseline.json candidate.json
```

See [`../references/PM-STUDIO.md`](../references/PM-STUDIO.md) for the specification
and authoring contract. Generated exports go into the ignored `output/` directory.

## Quality claims and limits

Five inspectable rules cover valid structure, readable text budgets, attached
evidence references, speaker notes, and placeholder markers. Error-level checks
block exports. Rule scores do not verify factual accuracy, source support, visual
taste, user preference, or hiring value. A source label is an author's annotation,
not an independent verification result.

Visual fidelity needs review in each target application. The HTML and PowerPoint
use different renderers, so their typography and layout can vary. PowerPoint text
uses Georgia and Arial with application font fallback. Google Slides can import
PPTX, but direct native publishing is not included. TTS and video rendering remain
in the original Garden workflows; Studio exports interactive HTML and PPTX.

No benchmarked improvement over the original Garden prompts or user adoption is
claimed. Those require controlled repeated model runs and actual PM feedback.
The comparison screen reports changes in rule checks only. A reproducible model
benchmark can use the same JSON contract, identical briefs, fixed model/tool/budget
conditions, held-out tasks, and blinded human review.

## Tests

```bash
npm test
npx playwright install chromium
npm run test:browser
```

The browser smoke test covers editing and reload persistence, scene fit for the
sample, presentation navigation, both downloads, offline HTML, evidence propagation,
baseline comparison, mobile width, and export blocking. Set
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to use an existing Chromium installation.

Tests generate temporary files in ignored `test-results/`. The root validation
workflow retains the original release checks and adds a separate Studio job.
New forks have no release tags, so CI fetches published tags from the upstream
repository to validate inherited download links. Set the GitHub repository
variable `RELEASE_DOWNLOAD_REPOSITORY` if publishing releases from a new owner.
