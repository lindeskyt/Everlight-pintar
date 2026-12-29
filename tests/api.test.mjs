import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startMockGitHub } from "../scripts/mock-github.mjs";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const seedArticles = JSON.parse(fs.readFileSync(path.join(ROOT, "data/articles.json"), "utf8"));
const TINY_PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const login = require("../api/admin/login.js");
const logout = require("../api/admin/logout.js");
const session = require("../api/admin/session.js");
const articlesHandler = require("../api/admin/articles.js");
const auth = require("../api/_lib/auth.js");

let ipCounter = 0;
const nextIp = () => `10.20.0.${++ipCounter}`;
const ADMIN_PW = "rahasia-uji-panjang";

function call(handler, { method = "GET", headers = {}, body, ip = "10.9.9.9" } = {}) {
  return new Promise((resolve, reject) => {
    const req = {
      method,
      headers: { host: "localhost", "x-forwarded-for": ip, ...headers },
      body,
      socket: { remoteAddress: ip },
      query: {}
    };
    const res = {
      statusCode: 200,
      headers: {},
      setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
      getHeader(k) { return this.headers[k.toLowerCase()]; },
      end(chunk) {
        let json = null;
        try { json = chunk ? JSON.parse(String(chunk)) : null; } catch { json = String(chunk); }
        resolve({ status: this.statusCode, headers: this.headers, body: json });
      }
    };
    Promise.resolve(handler(req, res)).catch(reject);
  });
}

const originHeaders = { origin: "http://localhost" };
const cookieFrom = (res) => {
  const raw = Array.isArray(res.headers["set-cookie"]) ? res.headers["set-cookie"][0] : res.headers["set-cookie"];
  return raw ? raw.split(";")[0] : "";
};
const baseArticle = (over = {}) => ({
  id: "",
  title: "Judul Uji",
  summary: "Ringkasan uji",
  category: "Event",
  content: "<p>Isi uji.</p>",
  cover_url: "",
  status: "published",
  author_name: "Admin Everlight",
  ...over
});

describe("auth helpers", () => {
  beforeEach(() => {
    process.env.ADMIN_PASSWORD = ADMIN_PW;
    delete process.env.SESSION_SECRET;
  });

  test("password dibandingkan dengan aman", () => {
    assert.equal(auth.checkPassword(ADMIN_PW), true);
    assert.equal(auth.checkPassword(ADMIN_PW + "x"), false);
    assert.equal(auth.checkPassword(""), false);
    assert.equal(auth.checkPassword(null), false);
  });

  test("token sesi valid, kedaluwarsa, dan menolak perubahan", () => {
    const token = auth.createToken();
    assert.ok(token);
    const now = Date.now();
    assert.equal(auth.verifyToken(token, now), true);
    assert.equal(auth.verifyToken(token + "x", now), false);
    assert.equal(auth.verifyToken("1.abc", now), false);
    const hours = auth.sessionHours();
    assert.equal(auth.verifyToken(token, now + hours * 3600 * 1000 + 1000), false);
  });

  test("mengganti password membatalkan token lama (tanpa SESSION_SECRET)", () => {
    const token = auth.createToken();
    process.env.ADMIN_PASSWORD = "password-baru-yang-lain";
    assert.equal(auth.verifyToken(token), false);
  });

  test("cookie sesi HttpOnly + SameSite=Strict dan Secure hanya di https", () => {
    const token = auth.createToken();
    const httpCookie = auth.buildSessionCookie(token, { headers: { host: "localhost" } });
    assert.match(httpCookie, /HttpOnly/);
    assert.match(httpCookie, /SameSite=Strict/);
    assert.match(httpCookie, /Path=\//);
    assert.doesNotMatch(httpCookie, /Secure/);
    const httpsCookie = auth.buildSessionCookie(token, { headers: { "x-forwarded-proto": "https" } });
    assert.match(httpsCookie, /; Secure/);
  });

  test("rate limit mengunci setelah 8 percobaan gagal", () => {
    auth.resetRateLimits();
    const ip = "10.0.0.99";
    for (let i = 0; i < 8; i++) {
      auth.recordFailure(ip);
      if (i < 7) assert.equal(auth.rateLimit(ip).blocked, false);
    }
    const limited = auth.rateLimit(ip);
    assert.equal(limited.blocked, true);
    assert.ok(limited.retryAfter > 0);
    auth.recordSuccess(ip);
    assert.equal(auth.rateLimit(ip).blocked, false);
    auth.resetRateLimits();
  });
});

describe("admin API dengan mock GitHub", () => {
  let mock;
  let adminCookie = "";
  let savedEnv;

  before(async () => {
    savedEnv = { ...process.env };
    mock = await startMockGitHub({ seed: { "data/articles.json": fs.readFileSync(path.join(ROOT, "data/articles.json")) } });
    process.env.ADMIN_PASSWORD = ADMIN_PW;
    process.env.GITHUB_TOKEN = "mock-token";
    process.env.GITHUB_REPO = "lindeskyt/Everlight-pintar";
    process.env.GITHUB_BRANCH = "main";
    process.env.GITHUB_API_BASE = mock.base;
    process.env.SESSION_SECRET = "test-session-secret-0123456789abcdef";
    delete process.env.ADMIN_SESSION_HOURS;
    auth.resetRateLimits();
  });

  after(async () => {
    await mock.close();
    for (const key of ["ADMIN_PASSWORD", "GITHUB_TOKEN", "GITHUB_REPO", "GITHUB_BRANCH", "GITHUB_API_BASE", "SESSION_SECRET", "ADMIN_SESSION_HOURS"]) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
  });

  test("sesi awal: belum login, server terkonfigurasi", async () => {
    const res = await call(session);
    assert.equal(res.status, 200);
    assert.equal(res.body.authenticated, false);
    assert.equal(res.body.configured, true);
  });

  test("login: validasi metode, origin, password kosong/salah", async () => {
    assert.equal((await call(login, { method: "GET" })).status, 405);
    assert.equal((await call(login, { method: "POST", headers: { origin: "http://evil.example" }, body: { password: ADMIN_PW } })).status, 403);
    assert.equal((await call(login, { method: "POST", headers: originHeaders, body: {} })).status, 400);
    const wrong = await call(login, { method: "POST", headers: originHeaders, body: { password: "salah" }, ip: nextIp() });
    assert.equal(wrong.status, 401);
    assert.equal(wrong.body.error, "Password salah.");
    assert.equal(cookieFrom(wrong), "");
  });

  test("login: rate limit setelah 8 kali salah", async () => {
    const ip = nextIp();
    for (let i = 0; i < 8; i++) {
      const r = await call(login, { method: "POST", headers: originHeaders, body: { password: "salah" }, ip });
      assert.equal(r.status, 401);
    }
    const blocked = await call(login, { method: "POST", headers: originHeaders, body: { password: ADMIN_PW }, ip });
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers["retry-after"]) > 0);
    assert.match(blocked.body.error, /Terlalu banyak percobaan/);
    // Different IP is not affected.
    const other = await call(login, { method: "POST", headers: originHeaders, body: { password: ADMIN_PW }, ip: nextIp() });
    assert.equal(other.status, 200);
  });

  test("login benar: cookie HttpOnly tersimpan, sesi aktif", async () => {
    const res = await call(login, { method: "POST", headers: originHeaders, body: { password: ADMIN_PW }, ip: nextIp() });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true });
    const setCookie = res.headers["set-cookie"];
    assert.match(setCookie, /^ev_admin=\d+\.[A-Za-z0-9_-]+;/);
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Strict/);
    assert.match(setCookie, /Max-Age=28800/);
    adminCookie = cookieFrom(res);

    const s = await call(session, { headers: { cookie: adminCookie } });
    assert.equal(s.body.authenticated, true);
  });

  test("artikel: tanpa sesi / cookie diubah ditolak 401", async () => {
    assert.equal((await call(articlesHandler)).status, 401);
    assert.equal((await call(articlesHandler, { method: "POST", headers: originHeaders, body: { op: "delete", id: "x" } })).status, 401);
    const tampered = adminCookie.slice(0, -2) + "xx";
    assert.equal((await call(articlesHandler, { headers: { cookie: tampered } })).status, 401);
    const s = await call(session, { headers: { cookie: tampered } });
    assert.equal(s.body.authenticated, false);
  });

  test("GET artikel: membaca dari repo (3 artikel), writable", async () => {
    const res = await call(articlesHandler, { headers: { cookie: adminCookie } });
    assert.equal(res.status, 200);
    assert.equal(res.body.writable, true);
    assert.equal(res.body.articles.length, 3);
    assert.equal(res.body.articles[0].id, "pembaruan-website-everlight");
  });

  test("simpan artikel: validasi input", async () => {
    const authHeaders = { cookie: adminCookie, ...originHeaders };
    const post = (body) => call(articlesHandler, { method: "POST", headers: authHeaders, body });
    const cases = [
      [{ op: "unknown" }, 400],
      [{ op: "save" }, 400],
      [{ op: "save", article: baseArticle({ title: "" }) }, 400],
      [{ op: "save", article: baseArticle({ title: "x".repeat(151) }) }, 400],
      [{ op: "save", article: baseArticle({ summary: "" }) }, 400],
      [{ op: "save", article: baseArticle({ summary: "x".repeat(301) }) }, 400],
      [{ op: "save", article: baseArticle({ category: "Hacking" }) }, 400],
      [{ op: "save", article: baseArticle({ content: "" }) }, 400],
      [{ op: "save", article: baseArticle({ content: "<p><br></p>" }) }, 400],
      [{ op: "save", article: baseArticle({ content: "<p>&nbsp;</p>" }) }, 400],
      [{ op: "save", article: baseArticle({ status: "deleted" }) }, 400],
      [{ op: "save", article: baseArticle({ cover_url: "javascript:alert(1)" }) }, 400],
      [{ op: "save", article: baseArticle({ cover_url: "data:image/png;base64,AAAA" }) }, 400],
      [{ op: "save", article: baseArticle({ cover_url: "https://example.com/a.png", id: "tidak-ada" }) }, 404],
      [{ op: "save", article: baseArticle({ content: "<p>ok</p>" }), cover: { dataUrl: "data:text/html;base64,PHNjcmlwdD4=" } }, 400],
      [{ op: "save", article: baseArticle(), cover: { dataUrl: "data:image/png;base64,AAAA" } }, 400],
      [{ op: "delete", id: "" }, 400],
      [{ op: "delete", id: "tidak-ada" }, 404]
    ];
    for (const [body, expected] of cases) {
      const res = await post(body);
      assert.equal(res.status, expected, JSON.stringify(body).slice(0, 120) + " -> " + JSON.stringify(res.body));
      assert.equal(typeof res.body.error, "string");
    }
    // Origin asing ditolak walau sudah login.
    const evil = await call(articlesHandler, { method: "POST", headers: { cookie: adminCookie, origin: "http://evil.example" }, body: { op: "delete", id: "x" } });
    assert.equal(evil.status, 403);
    // Repo tidak tersentuh oleh input tidak valid.
    assert.equal(mock.readJson("data/articles.json").length, 3);
  });

  test("simpan artikel baru + draft -> terbit -> draft (published_at dipertahankan)", async () => {
    const authHeaders = { cookie: adminCookie, ...originHeaders };
    const post = (body) => call(articlesHandler, { method: "POST", headers: authHeaders, body });

    const draftRes = await post({ op: "save", article: baseArticle({ title: "Artikel Draft Pertama", status: "draft" }) });
    assert.equal(draftRes.status, 200);
    const draft = draftRes.body.article;
    assert.equal(draft.status, "draft");
    assert.equal(draft.published_at, null);
    assert.equal(draft.slug, "artikel-draft-pertama");
    assert.equal(draft.id, "artikel-draft-pertama");
    assert.match(draftRes.body.message, /draft/i);
    assert.equal(draftRes.body.articles[0].id, draft.id);

    const pubRes = await post({ op: "save", article: baseArticle({ id: draft.id, title: "Artikel Draft Pertama", status: "published", content: "<p>Sudah siap terbit.</p>" }) });
    assert.equal(pubRes.status, 200);
    const published = pubRes.body.article;
    assert.equal(published.status, "published");
    assert.ok(published.published_at);
    assert.equal(published.content, "<p>Sudah siap terbit.</p>");
    assert.match(pubRes.body.message, /dipublikasikan/i);

    const unpubRes = await post({ op: "save", article: baseArticle({ id: draft.id, title: "Artikel Draft Pertama", status: "draft" }) });
    assert.equal(unpubRes.status, 200);
    assert.equal(unpubRes.body.article.status, "draft");
    assert.equal(unpubRes.body.article.published_at, published.published_at);

    const stored = mock.readJson("data/articles.json");
    assert.equal(stored.find((a) => a.id === draft.id).status, "draft");
  });

  test("judul sama menghasilkan slug unik (bukan menimpa)", async () => {
    const authHeaders = { cookie: adminCookie, ...originHeaders };
    const a = await call(articlesHandler, { method: "POST", headers: authHeaders, body: { op: "save", article: baseArticle({ title: "Artikel Draft Pertama" }) } });
    assert.equal(a.status, 200);
    assert.equal(a.body.article.slug, "artikel-draft-pertama-2");
    assert.equal(a.body.article.id, "artikel-draft-pertama-2");
  });

  test("upload cover: file masuk assets/uploads dan URL tersimpan; ganti cover menghapus file lama", async () => {
    const authHeaders = { cookie: adminCookie, ...originHeaders };
    const post = (body) => call(articlesHandler, { method: "POST", headers: authHeaders, body });

    const res = await post({ op: "save", article: baseArticle({ title: "Artikel Dengan Cover", cover_url: "https://example.com/diabaikan.png" }), cover: { dataUrl: TINY_PNG } });
    assert.equal(res.status, 200);
    const article = res.body.article;
    assert.match(article.cover_url, /^\/assets\/uploads\/artikel-dengan-cover-[a-z0-9]+-[a-f0-9]+\.png$/);
    const firstFile = article.cover_url.slice(1);
    assert.ok(mock.getFile(firstFile), "file cover pertama harus ada di repo");
    assert.deepEqual(mock.getFile(firstFile), Buffer.from(TINY_PNG.split(",")[1], "base64"));

    const res2 = await post({ op: "save", article: baseArticle({ id: article.id, title: "Artikel Dengan Cover", cover_url: "" }), cover: { dataUrl: TINY_PNG } });
    assert.equal(res2.status, 200);
    const second = res2.body.article.cover_url;
    assert.notEqual(second, article.cover_url);
    assert.equal(mock.getFile(firstFile), null, "cover lama harus dibersihkan");
    assert.ok(mock.getFile(second.slice(1)));

    // Hapus URL lewat input (tanpa upload) -> cover_url kosong, file tetap dipakai artikel? Tidak ada, jadi dibersihkan.
    const res3 = await post({ op: "save", article: baseArticle({ id: article.id, title: "Artikel Dengan Cover", cover_url: "" }) });
    assert.equal(res3.status, 200);
    assert.equal(res3.body.article.cover_url, "");
    assert.equal(mock.getFile(second.slice(1)), null, "cover yang dilepas harus dibersihkan");
  });

  test("hapus artikel + cover uploaded ikut dibersihkan", async () => {
    const authHeaders = { cookie: adminCookie, ...originHeaders };
    const post = (body) => call(articlesHandler, { method: "POST", headers: authHeaders, body });
    const created = await post({ op: "save", article: baseArticle({ title: "Artikel Untuk Dihapus" }), cover: { dataUrl: TINY_PNG } });
    const target = created.body.article;
    assert.ok(mock.getFile(target.cover_url.slice(1)));

    const del = await post({ op: "delete", id: target.id });
    assert.equal(del.status, 200);
    assert.match(del.body.message, /dihapus/i);
    assert.equal(del.body.articles.some((a) => a.id === target.id), false);
    assert.equal(mock.getFile(target.cover_url.slice(1)), null);
    assert.equal((await post({ op: "delete", id: target.id })).status, 404);
  });

  test("konflik 409 dari GitHub di-retry tanpa menggandakan artikel", async () => {
    const authHeaders = { cookie: adminCookie, ...originHeaders };
    const title = "Artikel Konflik";
    await mock.triggerConflictOnce();
    const before = mock.readJson("data/articles.json").length;
    const res = await call(articlesHandler, { method: "POST", headers: authHeaders, body: { op: "save", article: baseArticle({ title }) } });
    assert.equal(res.status, 200);
    const stored = mock.readJson("data/articles.json");
    assert.equal(stored.length, before + 1);
    assert.equal(stored.filter((a) => a.title === title).length, 1);
  });

  test("perubahan dari perangkat lain tidak tertimpa (merge dengan data terbaru)", async () => {
    const authHeaders = { cookie: adminCookie, ...originHeaders };
    const stored = mock.readJson("data/articles.json");
    stored.unshift({
      id: "dari-perangkat-lain", slug: "dari-perangkat-lain", title: "Ditambahkan dari Perangkat Lain",
      summary: "Tidak boleh hilang.", category: "Community", content: "<p>Tetap ada.</p>", cover_url: "",
      status: "published", author_name: "Admin Everlight", published_at: new Date().toISOString(), updated_at: new Date().toISOString()
    });
    mock.setFile("data/articles.json", JSON.stringify(stored, null, 2));

    const res = await call(articlesHandler, { method: "POST", headers: authHeaders, body: { op: "save", article: baseArticle({ title: "Disimpan Bersamaan" }) } });
    assert.equal(res.status, 200);
    const latest = mock.readJson("data/articles.json");
    assert.ok(latest.some((a) => a.id === "dari-perangkat-lain"), "artikel perangkat lain harus tetap ada");
    assert.ok(latest.some((a) => a.title === "Disimpan Bersamaan"));
  });

  test("logout menghapus cookie sesi", async () => {
    assert.equal((await call(logout, { method: "GET" })).status, 405);
    assert.equal((await call(logout, { method: "POST", headers: { origin: "http://evil.example", cookie: adminCookie } })).status, 403);
    const res = await call(logout, { method: "POST", headers: { cookie: adminCookie, ...originHeaders } });
    assert.equal(res.status, 200);
    assert.match(res.headers["set-cookie"], /^ev_admin=;/);
    assert.match(res.headers["set-cookie"], /Max-Age=0/);
    const s = await call(session, { headers: { cookie: "ev_admin=" } });
    assert.equal(s.body.authenticated, false);
  });

  test("server belum diatur: mode baca saja + pesan jelas", async () => {
    const had = { ...process.env };
    try {
      delete process.env.GITHUB_TOKEN;
      delete process.env.ADMIN_PASSWORD;
      // Sesi tetap valid karena SESSION_SECRET eksplisit dipakai.
      const list = await call(articlesHandler, { headers: { cookie: adminCookie } });
      assert.equal(list.status, 200);
      assert.equal(list.body.writable, false);
      assert.equal(list.body.articles.length, 3);
      assert.match(list.body.message, /GITHUB_TOKEN/);

      const save = await call(articlesHandler, { method: "POST", headers: { cookie: adminCookie, ...originHeaders }, body: { op: "save", article: baseArticle() } });
      assert.equal(save.status, 503);
      assert.match(save.body.error, /GITHUB_TOKEN/);

      const s = await call(session);
      assert.equal(s.body.configured, false);
      const l = await call(login, { method: "POST", headers: originHeaders, body: { password: "apa saja" }, ip: nextIp() });
      assert.equal(l.status, 500);
      assert.match(l.body.error, /ADMIN_PASSWORD/);
    } finally {
      Object.assign(process.env, had);
    }
  });
});
