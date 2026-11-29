#!/usr/bin/env node
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { assertPresentation } from "./lib/model.mjs";
import { evaluate, compare } from "./lib/quality.mjs";
import { exportHtml } from "./lib/render.mjs";

const [command, input, ...args] = process.argv.slice(2);
try {
  if (!["check", "build", "compare"].includes(command) || !input)
    throw new Error(
      "Usage: node cli.mjs check <presentation.json> | build <presentation.json> --out <directory> | compare <baseline.json> <candidate.json>",
    );
  const spec = assertPresentation(JSON.parse(await readFile(input, "utf8")));
  if (command === "compare") {
    if (!args[0]) throw new Error("A candidate JSON file is required.");
    const candidate = assertPresentation(
      JSON.parse(await readFile(args[0], "utf8")),
    );
    console.log(JSON.stringify(compare(spec, candidate), null, 2));
  } else {
    const report = evaluate(spec);
    if (command === "check") console.log(JSON.stringify(report, null, 2));
    else {
      const outIndex = args.indexOf("--out");
      if (outIndex < 0 || !args[outIndex + 1])
        throw new Error("Specify --out <directory>.");
      if (report.status === "blocked")
        throw new Error("Fix blocking checks before building.");
      const { exportPptx } = await import("./lib/pptx.mjs");
      const out = path.resolve(args[outIndex + 1]);
      await mkdir(out, { recursive: true });
      await writeFile(path.join(out, "presentation.html"), exportHtml(spec));
      await writeFile(
        path.join(out, "presentation.pptx"),
        await exportPptx(spec),
      );
      await writeFile(
        path.join(out, "quality.json"),
        JSON.stringify(report, null, 2),
      );
      await writeFile(
        path.join(out, "presentation.json"),
        JSON.stringify(spec, null, 2),
      );
      console.log(
        `Created editable PowerPoint, offline HTML, presentation JSON, and rule report in ${out}`,
      );
    }
    if (report.status === "blocked") process.exitCode = 1;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
