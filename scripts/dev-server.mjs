/*
 * Local development server: serves the static site + /api/* handlers with the same
 * security headers as vercel.json. Run with --mock-github to use an in-memory fake
 * GitHub repository (no real GitHub writes). Not deployed (.vercelignore).
 *
 * Usage: node scripts/dev-server.mjs [--mock-github] [--port 4173]
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { startMockGitHub } from "./mock-github.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const require = createRequire(import.meta.url);

// Load .env.local if present (simple KEY=VALUE lines) without overriding real env vars.
const envFile = path.join(ROOT, ".env.local");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) continue;
    let value = m[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    if (!(m[1] in process.env)) process.env[m[1]] = value;
  }
}

const args = process.argv.slice(2);
const useMock = args.includes("--mock-github");
const portArgIndex = args.indexOf("--port");
const PORT = Number((portArgIndex >= 0 && args[portArgIndex + 1]) || process.env.PORT || 4173);

let mock = null;
if (useMock) {
  const seed = { "data/articles.json": fs.readFileSync(path.join(ROOT, "data", "articles.json")) };
  mock = await startMockGitHub({ seed });
  process.env.GITHUB_API_BASE = mock.base;
  process.env.GITHUB_TOKEN = process.env.GITHUB_TOKEN || "mock-token";
  process.env.GITHUB_REPO = process.env.GITHUB_REPO || "lindeskyt/Everlight-pintar";
  process.env.GITHUB_BRANCH = process.env.GITHUB_BRANCH || "main";
  process.env.ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "rahasia-uji";
  console.log(`[dev] Mock GitHub at ${mock.base} (in-memory, tidak menyentuh GitHub asli)`);
}

const vercelConfig = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"));

function matchSource(source, pathname) {
  if (source === "/(.*)") return true;
  if (source.endsWith("/(.*)")) {
    const prefix = source.slice(0, -4);
    return pathname === prefix || pathname.startsWith(prefix + "/");
  }
  return pathname === source;
}

function applyVercelHeaders(pathname, res) {
  for (const rule of vercelConfig.headers || []) {
    if (!matchSource(rule.source, pathname)) continue;
    for (const { key, value } of rule.headers) {
      // upgrade-insecure-requests would break local http development.
      res.setHeader(key, key.toLowerCase() === "content-security-policy" ? value.replace(/;\s*upgrade-insecure-requests/g, "") : value);
    }
  }
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".woff2": "font/woff2"
};

const API_ROUTES = {
  "/api/chat": "../api/chat.js",
  "/api/admin/login": "../api/admin/login.js",
  "/api/admin/logout": "../api/admin/logout.js",
  "/api/admin/session": "../api/admin/session.js",
  "/api/admin/articles": "../api/admin/articles.js"
};

const BLOCKED_PREFIXES = ["/.git", "/.env", "/node_modules", "/tests/", "/scripts/", "/package", "/README", "/vercel.json", "/.vercelignore"];

function sendText(res, status, text, type = "text/plain; charset=utf-8") {
  res.statusCode = status;
  res.setHeader("Content-Type", type);
  res.end(text);
}

function serveFile(res, filePath, status = 200) {
  const ext = path.extname(filePath).toLowerCase();
  res.statusCode = status;
  res.setHeader("Content-Type", MIME[ext] || "application/octet-stream");
  res.end(fs.readFileSync(filePath));
}

function serve404(req, res) {
  const wantsHtml = String(req.headers.accept || "").includes("text/html");
  const custom = path.join(ROOT, "404.html");
  if (wantsHtml && fs.existsSync(custom)) return serveFile(res, custom, 404);
  return sendText(res, 404, "NOT_FOUND");
}

async function readBody(req, limit = 5 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  let url;
  try {
    url = new URL(req.url, "http://localhost");
  } catch {
    return sendText(res, 400, "Bad Request");
  }
  const pathname = decodeURIComponent(url.pathname);

  try {
    // API functions
    if (pathname.startsWith("/api/")) {
      applyVercelHeaders(pathname, res);
      const target = API_ROUTES[pathname];
      if (!target) return sendJson(res, 404, { error: "API tidak ditemukan." });
      const raw = await readBody(req);
      req.query = Object.fromEntries(url.searchParams);
      if (raw.length) {
        const type = String(req.headers["content-type"] || "");
        if (type.includes("application/json")) {
          try { req.body = JSON.parse(raw.toString("utf8")); } catch { req.body = null; }
        } else {
          req.body = raw.toString("utf8");
        }
      }
      delete require.cache[require.resolve(target)];
      const handler = require(target);
      await handler(req, res);
      if (!res.writableEnded) res.end();
      return;
    }

    applyVercelHeaders(pathname, res);

    if (BLOCKED_PREFIXES.some((p) => pathname.startsWith(p)) || pathname.includes("/.")) {
      return sendText(res, 404, "NOT_FOUND");
    }

    // /assets/uploads/* that exist only in the mock repo (uploaded covers in dev mode)
    if (mock && pathname.startsWith("/assets/uploads/")) {
      const uploaded = mock.getFile(pathname.slice(1));
      if (uploaded) {
        res.statusCode = 200;
        res.setHeader("Content-Type", MIME[path.extname(pathname).toLowerCase()] || "application/octet-stream");
        return res.end(uploaded);
      }
    }

    let rel = pathname;
    if (rel === "/") rel = "/index.html";
    else if (rel.endsWith("/")) rel += "index.html";
    let filePath = path.resolve(ROOT, "." + rel);
    if (!filePath.startsWith(ROOT + path.sep) && filePath !== ROOT) return sendText(res, 403, "Forbidden");

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      const indexCandidate = path.join(filePath, "index.html");
      if (fs.existsSync(indexCandidate) && fs.statSync(indexCandidate).isFile()) {
        filePath = indexCandidate;
      } else if (!path.extname(rel)) {
        return serve404(req, res);
      } else if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        // fallthrough
      } else {
        return serve404(req, res);
      }
    }
    if (!fs.statSync(filePath).isFile()) return serve404(req, res);
    if (!res.getHeader("Cache-Control")) res.setHeader("Cache-Control", "no-cache");
    return serveFile(res, filePath);
  } catch (err) {
    console.error("[dev] error:", err);
    if (!res.headersSent) sendText(res, 500, "Internal Server Error");
    else res.end();
  }
});

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(data));
}

server.listen(PORT, "127.0.0.1", () => {
  console.log(`[dev] Everlight lokal: http://127.0.0.1:${PORT}`);
  if (!process.env.ADMIN_PASSWORD) console.log("[dev] ADMIN_PASSWORD belum diset: login admin akan menampilkan pesan belum diatur.");
});

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, async () => {
    server.close();
    if (mock) await mock.close();
    process.exit(0);
  });
}
