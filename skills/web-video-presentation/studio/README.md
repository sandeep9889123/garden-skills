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
- Keep a library of projects, save checkpoints, and restore versions.
- Edit and reorder scenes, attach screenshots, and write speaker notes.
- Keep sources, assumptions, and targets distinct in an evidence library.
- Preview scenes, present with arrow keys, and exit with Escape.
- Export a self-contained interactive HTML file and a PowerPoint with editable
  native text/shapes. Speaker notes and provenance travel with both outputs.
- Save/import the JSON specification and compare a saved baseline with revisions.
- Draft or refine a single scene with an optional configured AI model.
- Map individual claims to sources, assumptions, and targets.
- Use a supplied authoring prompt with your existing AI tool, then import its JSON.

The “new story” form creates a structured starter using the text you provide.
Optional in-app AI drafting and scene refinement use a model configured on the local
server. A proposal requires review and application. AI never runs on autosave.
There is no analytics service or remote project account.
The sample project is fictional and contains no customer findings or measured
performance results. Projects persist in IndexedDB on the same local origin, with up to 25 checkpoints
per project. A small recovery journal protects interrupted edits. Other-tab writes
produce a conflict instead of silently overwriting the saved project. Download JSON
for durable copies. Clearing browser storage removes the library.
Unfinished JSON backups can be reopened for editing; exports still require
complete, valid content.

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

Eight inspectable rules cover structure, text budgets, scene references, speaker
notes, placeholders, claim-to-source mappings, screenshots, and source quotes.
Facts require source records. AI-authored quantitative assertions need claim
mappings. When original source material is available, source records must quote it
verbatim. These checks establish traceability, not semantic support. Error-level checks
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

Browser tests cover editing and interrupted reloads, scene fit, navigation, both
exports, offline HTML, evidence, comparisons, mobile layout, project switching,
checkpoints, claim repair, screenshot uploads, AI proposals, and tab conflicts.
Provider tests use mock responses and make no paid API requests. Set
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to use an existing Chromium installation.

Tests generate temporary files in ignored `test-results/`. The root validation
workflow retains the original release checks and adds a separate Studio job.
New forks have no release tags, so CI fetches published tags from the upstream
repository to validate inherited download links. Set the GitHub repository
variable `RELEASE_DOWNLOAD_REPOSITORY` if publishing releases from a new owner.

## Optional model connection

Copy `.env.example` to `.env.local`, set `AI_MODEL` and `AI_API_KEY`, then run:

```bash
node --env-file=.env.local server.mjs
```

The default endpoint is OpenAI Chat Completions. An operator may configure an
HTTPS endpoint supporting the same strict JSON-schema contract through
`AI_BASE_URL`. HTTP is permitted only on loopback for local providers. Model
compatibility depends on that endpoint. Keys stay on the local server and are
never returned to the browser. Do not paste keys into the source, project JSON,
or an issue. `.env.local` is ignored by Git.

The drafting dialog states what will be sent. Only an explicit generation or
refinement action sends submitted text and evidence. Screenshots remain local.
Requests have a timeout, an output-token cap, and no automatic retries. Cap input
characters with `AI_MAX_INPUT_CHARACTERS`. Close the generating dialog to cancel. Provider charges depend on the selected
model and account. No paid model calls were used for the automated validation.

The JSON-schema integration follows the [official structured-output contract](https://developers.openai.com/api/docs/guides/structured-outputs).

## Product and evaluation evidence

See [product hypotheses](./PRODUCT-NOTES.md) for the observed gaps and the evidence
still needed. See [paired benchmarks](./benchmarks/README.md) to plan a budgeted
comparison and collect blinded content preferences. `npm run benchmark:plan` makes
no provider requests. The included cases are synthetic and provide no adoption
or measured quality-improvement result.
