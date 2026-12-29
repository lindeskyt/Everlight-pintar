/* In-memory mock of the GitHub Contents API, for local development and tests only. */
import http from "node:http";
import crypto from "node:crypto";

export async function startMockGitHub({ seed = {}, port = 0 } = {}) {
  const files = new Map();
  let conflictOnce = false;
  let writeCount = 0;
  const newSha = () => crypto.randomBytes(20).toString("hex");

  const setFile = (path, value) => {
    const buffer = Buffer.isBuffer(value) ? value : Buffer.from(String(value), "utf8");
    files.set(path, { buffer, sha: newSha() });
  };
  for (const [path, value] of Object.entries(seed)) setFile(path, value);

  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const url = new URL(req.url, "http://localhost");
      const send = (status, data) => {
        res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(data));
      };

      if (url.pathname === "/__mock/conflict-once" && req.method === "POST") {
        conflictOnce = true;
        return send(200, { ok: true });
      }
      if (url.pathname === "/__mock/files" && req.method === "GET") {
        return send(200, {
          files: Object.fromEntries([...files].map(([p, f]) => [p, f.buffer.toString("base64")])),
          writeCount
        });
      }

      const m = /^\/repos\/([^/]+\/[^/]+)\/contents\/(.+)$/.exec(url.pathname);
      if (!m) return send(404, { message: "Not Found" });
      const path = m[2].split("/").map(decodeURIComponent).join("/");

      if (req.method === "GET") {
        const f = files.get(path);
        if (!f) return send(404, { message: "Not Found" });
        const content = f.buffer.toString("base64").replace(/(.{60})/g, "$1\n");
        return send(200, { path, sha: f.sha, size: f.buffer.length, encoding: "base64", content });
      }

      let body = {};
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      } catch {
        return send(400, { message: "Invalid JSON" });
      }

      if (req.method === "PUT") {
        const existing = files.get(path);
        if (path === "data/articles.json" && conflictOnce) {
          conflictOnce = false;
          return send(409, { message: `data/articles.json does not match ${existing ? existing.sha : ""}` });
        }
        if (existing) {
          if (!body.sha) return send(422, { message: 'Invalid request.\n\n"sha" wasn\'t supplied.' });
          if (body.sha !== existing.sha) return send(409, { message: "data does not match" });
        } else if (body.sha) {
          return send(409, { message: "sha given but file does not exist" });
        }
        if (typeof body.content !== "string") return send(422, { message: "content missing" });
        const buffer = Buffer.from(body.content, "base64");
        const entry = { buffer, sha: newSha() };
        files.set(path, entry);
        writeCount += 1;
        return send(existing ? 200 : 201, { content: { path, sha: entry.sha }, commit: { sha: newSha() } });
      }

      if (req.method === "DELETE") {
        const existing = files.get(path);
        if (!existing) return send(404, { message: "Not Found" });
        if (!body.sha || body.sha !== existing.sha) return send(409, { message: "sha mismatch" });
        files.delete(path);
        writeCount += 1;
        return send(200, { content: null, commit: { sha: newSha() } });
      }

      return send(405, { message: "Method not allowed" });
    });
  });

  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  return {
    base,
    files,
    setFile,
    getFile(path) {
      const f = files.get(path);
      return f ? f.buffer : null;
    },
    readJson(path) {
      const f = files.get(path);
      return f ? JSON.parse(f.buffer.toString("utf8")) : null;
    },
    async triggerConflictOnce() {
      await fetch(base + "/__mock/conflict-once", { method: "POST" });
    },
    getWriteCount() {
      return writeCount;
    },
    close() {
      return new Promise((resolve) => server.close(resolve));
    }
  };
}
