import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "../server.mjs";

const sample = JSON.parse(
  await readFile(new URL("../examples/launch.json", import.meta.url), "utf8"),
);
const server = createServer();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => {
  server.closeAllConnections();
  server.close();
});
const post = (url, spec, headers = {}) =>
  fetch(base + url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(spec),
  });
test("local workspace and public modules load", async () => {
  assert.equal((await fetch(base)).status, 200);
  assert.equal((await fetch(base + "/lib/model.mjs")).status, 200);
});
test("PowerPoint endpoint returns a downloadable PPTX", async () => {
  const response = await post("/api/export/pptx", sample);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /presentationml/);
  assert.match(
    response.headers.get("content-disposition"),
    /signal-product-launch\.pptx/,
  );
  assert.equal(
    Buffer.from(await response.arrayBuffer())
      .subarray(0, 2)
      .toString(),
    "PK",
  );
});
test("standalone HTML endpoint preserves the complete presentation", async () => {
  const response = await post("/api/export/html", sample);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Good product decisions/);
});
test("both exports block a broken evidence reference", async () => {
  const spec = structuredClone(sample);
  spec.slides[0].evidenceIds = ["missing"];
  for (const type of ["html", "pptx"])
    assert.equal((await post(`/api/export/${type}`, spec)).status, 422);
});
test("private files, server source, and traversal paths are unavailable", async () => {
  for (const route of [
    "/package.json",
    "/server.mjs",
    "/lib/pptx.mjs",
    "/public/../../server.mjs",
    "/public/%2e%2e%2fserver.mjs",
    "/public/%2e%2e%2fpackage.json",
  ])
    assert.equal((await fetch(base + route)).status, 404, route);
});
test("cross-origin requests and hostile hosts are rejected", async () => {
  assert.equal(
    (await post("/api/quality", sample, { Origin: "https://example.com" }))
      .status,
    403,
  );
  const status = await new Promise((resolve, reject) => {
    const request = http.get(
      base,
      { headers: { Host: "evil.example" } },
      (response) => {
        response.resume();
        resolve(response.statusCode);
      },
    );
    request.on("error", reject);
  });
  assert.equal(status, 403);
});
test("malformed JSON, incorrect content types, and oversized input fail clearly", async () => {
  assert.equal(
    (
      await fetch(base + "/api/quality", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{",
      })
    ).status,
    400,
  );
  assert.equal(
    (await fetch(base + "/api/quality", { method: "POST", body: "{}" })).status,
    415,
  );
  assert.equal(
    (
      await fetch(base + "/api/quality", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: " ".repeat(8 * 1024 * 1024 + 1),
      })
    ).status,
    413,
  );
});
test("UTF-8 source text survives request chunks splitting multibyte characters", async () => {
  const spec = structuredClone(sample);
  spec.title = "产品团队 🌱";
  const buffer = Buffer.from(JSON.stringify(spec));
  const result = await new Promise((resolve, reject) => {
    const request = http.request(
      base + "/api/export/html",
      { method: "POST", headers: { "Content-Type": "application/json" } },
      (response) => {
        const chunks = [];
        response.on("data", (chunk) => chunks.push(chunk));
        response.on("end", () =>
          resolve({
            status: response.statusCode,
            body: Buffer.concat(chunks).toString("utf8"),
          }),
        );
      },
    );
    request.on("error", reject);
    for (let i = 0; i < buffer.length; i += 7)
      request.write(buffer.subarray(i, i + 7));
    request.end();
  });
  assert.equal(result.status, 200);
  assert.match(result.body, /产品团队 🌱/);
});
