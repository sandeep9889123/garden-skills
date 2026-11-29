import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { exportPptx } from "./lib/pptx.mjs";
import { exportHtml } from "./lib/render.mjs";
import { evaluate } from "./lib/quality.mjs";
import { assertPresentation, slug } from "./lib/model.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));
const mime = {
  ".html": "text/html; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};
export function createServer() {
  return http.createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    // Local-only service. Reject cross-origin writes and DNS-rebinding hosts.
    const host = req.headers.host || "";
    if (!/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host)) {
      res.writeHead(403);
      res.end("Local connections only.");
      return;
    }
    if (req.headers.origin && req.headers.origin !== `http://${host}`) {
      res.writeHead(403);
      res.end("Cross-origin requests are disabled.");
      return;
    }
    try {
      const url = new URL(req.url, `http://${host}`);
      if (
        req.method === "POST" &&
        ["/api/export/pptx", "/api/export/html", "/api/quality"].includes(
          url.pathname,
        )
      ) {
        if (
          !(req.headers["content-type"] || "").startsWith("application/json")
        ) {
          res.writeHead(415);
          res.end("Send application/json.");
          return;
        }
        if (Number(req.headers["content-length"]) > 512 * 1024) {
          req.resume();
          res.writeHead(413);
          res.end("Presentation exceeds the 512 KB limit.");
          return;
        }
        const chunks = [];
        let bytes = 0,
          tooLarge = false;
        await new Promise((resolve, reject) => {
          req.on("data", (chunk) => {
            bytes += chunk.length;
            if (bytes > 512 * 1024) tooLarge = true;
            else chunks.push(chunk);
          });
          req.on("end", resolve);
          req.on("error", reject);
        });
        if (tooLarge) {
          res.writeHead(413);
          res.end("Presentation exceeds the 512 KB limit.");
          return;
        }
        const spec = assertPresentation(
          JSON.parse(Buffer.concat(chunks).toString("utf8")),
        );
        const report = evaluate(spec);
        if (url.pathname === "/api/quality") {
          res.writeHead(200, { "Content-Type": mime[".json"] });
          res.end(JSON.stringify(report));
          return;
        }
        if (report.status === "blocked") {
          res.writeHead(422, { "Content-Type": mime[".json"] });
          res.end(
            JSON.stringify({
              error: "Fix blocking checks before exporting.",
              report,
            }),
          );
          return;
        }
        const pptx = url.pathname.endsWith("pptx");
        const content = pptx ? await exportPptx(spec) : exportHtml(spec);
        res.writeHead(200, {
          "Content-Type": pptx
            ? "application/vnd.openxmlformats-officedocument.presentationml.presentation"
            : mime[".html"],
          "Content-Disposition": `attachment; filename="${slug(spec.title)}.${pptx ? "pptx" : "html"}"`,
        });
        res.end(content);
        return;
      }
      if (!["GET", "HEAD"].includes(req.method)) {
        res.writeHead(405, { Allow: "GET, HEAD, POST" });
        res.end("Method not allowed.");
        return;
      }
      let target;
      if (url.pathname === "/") target = path.join(root, "public/index.html");
      else if (/^\/(public|lib|examples)\//.test(url.pathname)) {
        // Export implementation and package dependencies are never served.
        const decoded = decodeURIComponent(url.pathname);
        target = path.resolve(root, `.${decoded}`);
        const allowed =
          ["public", "examples"].some((dir) =>
            target.startsWith(path.join(root, dir) + path.sep),
          ) ||
          ["model.mjs", "render.mjs", "quality.mjs"].some(
            (file) => target === path.join(root, "lib", file),
          );
        if (!allowed) {
          res.writeHead(404);
          res.end("Not found.");
          return;
        }
      }
      if (!target || !(await stat(target)).isFile()) {
        res.writeHead(404);
        res.end("Not found.");
        return;
      }
      res.writeHead(200, {
        "Content-Type":
          mime[path.extname(target)] || "application/octet-stream",
      });
      res.end(req.method === "HEAD" ? undefined : await readFile(target));
    } catch (error) {
      const status =
        error.code === "ENOENT" || error.code === "ENOTDIR" ? 404 : 400;
      res.writeHead(status, { "Content-Type": mime[".json"] });
      res.end(
        JSON.stringify({
          error: status === 404 ? "Not found." : error.message,
        }),
      );
    }
  });
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const port = Number(process.env.PORT || 4173);
  createServer().listen(port, "127.0.0.1", () =>
    console.log(`Garden PM Studio: http://127.0.0.1:${port}`),
  );
}
