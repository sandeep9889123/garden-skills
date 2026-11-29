import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "../server.mjs";
import { configuration } from "../lib/ai.mjs";
const sample = JSON.parse(
  await readFile(new URL("../examples/launch.json", import.meta.url), "utf8"),
);
const input = {
  brief: "Draft a pilot story",
  sources: "No results collected.",
  audience: sample.audience,
  objective: sample.objective,
  workflow: sample.workflow,
  theme: sample.theme,
  sceneCount: 6,
};
const config = configuration({
  AI_API_KEY: "only-a-test-key",
  AI_MODEL: "fake-model",
});
const result = () =>
  new Response(
    JSON.stringify({
      model: "fake-model",
      choices: [
        { finish_reason: "stop", message: { content: JSON.stringify(sample) } },
      ],
      usage: { prompt_tokens: 20, completion_tokens: 30 },
    }),
  );
test("AI routes keep secrets server-side, reject cross-origin calls and bound concurrency", async () => {
  let release, started;
  const ready = new Promise((resolve) => (started = resolve));
  const server = createServer({
    aiConfig: config,
    fetchImpl: async () => {
      started();
      return new Promise((resolve) => (release = () => resolve(result())));
    },
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const caps = await (await fetch(base + "/api/capabilities")).text();
    assert(!caps.includes(config.key));
    assert.equal(JSON.parse(caps).configured, true);
    const options = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    };
    assert.equal(
      (
        await fetch(base + "/api/ai/draft", {
          ...options,
          headers: { ...options.headers, Origin: "https://evil.example" },
        })
      ).status,
      403,
    );
    const pending = fetch(base + "/api/ai/draft", options);
    await ready;
    assert.equal((await fetch(base + "/api/ai/draft", options)).status, 429);
    release();
    const response = await pending;
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.spec.slides.length, 6);
    assert(!JSON.stringify(data).includes(config.key));
    assert.equal((await fetch(base + "/lib/ai.mjs")).status, 404);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
test("unconfigured AI reports the missing configuration without making a request", async () => {
  let calls = 0;
  const server = createServer({
    aiConfig: configuration({}),
    fetchImpl: async () => {
      calls++;
    },
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/api/ai/draft`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      },
    );
    assert.equal(response.status, 503);
    assert.equal(calls, 0);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
