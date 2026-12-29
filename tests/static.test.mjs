import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));
const PAGES = ["index.html", "evernews/index.html", "admin/index.html", "404.html"];

const localRefs = (html) => {
  const refs = [];
  for (const m of html.matchAll(/(?:src|href)="(\/[^"#?]*)/g)) refs.push(m[1]);
  for (const m of html.matchAll(/srcset="([^"]+)"/g)) {
    for (const part of m[1].split(",")) refs.push(part.trim().split(/\s+/)[0]);
  }
  return refs;
};

test("semua halaman: tanpa script/style inline (kompatibel CSP script-src 'self')", () => {
  for (const page of PAGES) {
    const html = read(page);
    // Every <script> must load an external same-origin file and have no inline body.
    for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      assert.match(m[1], /\bsrc="\/assets\/[^"]+\.js"/, `${page}: script tanpa src lokal`);
      assert.equal(m[2].trim(), "", `${page}: script inline ditemukan`);
      assert.doesNotMatch(m[1], /\bon[a-z]+\s*=/i, `${page}: atribut event handler inline`);
    }
    assert.doesNotMatch(html, /\sstyle\s*=\s*["']/i, `${page}: atribut style= inline`);
    assert.doesNotMatch(html, /<style\b/i, `${page}: blok <style> inline`);
    assert.doesNotMatch(html, /\son[a-z]+\s*=\s*["']/i, `${page}: event handler inline (on*)`);
    assert.doesNotMatch(html, /javascript:/i, `${page}: URL javascript:`);
  }
});

test("semua halaman: referensi aset lokal ada dan tidak ada file Supabase/lama", () => {
  for (const page of PAGES) {
    const html = read(page);
    for (const ref of localRefs(html)) {
      assert.ok(exists(ref.slice(1)), `${page}: aset hilang ${ref}`);
    }
    assert.doesNotMatch(html, /\/api\/article|\/api\/config|assets\/js\/app\.js/, `${page}: masih memakai API/JS lama`);
    assert.doesNotMatch(html, /supabase/i, `${page}: masih menyebut Supabase`);
  }
  for (const gone of ["supabase", "api/article.js", "api/config.js", "assets/js/app.js"]) {
    assert.equal(exists(gone), false, `${gone} seharusnya sudah dihapus`);
  }
});

test("semua halaman: header/drawer statis ada, skip link, satu h1, metadata dasar", () => {
  for (const page of PAGES) {
    const html = read(page);
    assert.match(html, /class="skip-link" href="#konten"/, `${page}: skip link`);
    assert.match(html, /<main[^>]*id="konten"/, `${page}: target skip link`);
    assert.equal((html.match(/id="elBurger"/g) || []).length, 1, `${page}: tombol menu`);
    assert.equal((html.match(/id="elDrawer"/g) || []).length, 1, `${page}: drawer`);
    assert.equal((html.match(/id="elDrawer"[^>]*\binert\b/) || []).length, 1, `${page}: drawer awalnya inert`);
    assert.match(html, /id="elBurger"[^>]*aria-controls="elDrawer"/, `${page}: aria-controls`);
    assert.match(html, /<button[^>]*id="ebFab"[^>]*aria-haspopup="dialog"/, `${page}: tombol EverBot`);
    const h1Count = (html.match(/<h1\b/g) || []).length;
    if (page === "admin/index.html") assert.ok(h1Count >= 1, "admin: tiap tampilan punya h1");
    else assert.equal(h1Count, 1, `${page}: harus tepat satu h1`);
    assert.match(html, /<html lang="id">/);
    assert.match(html, /<meta name="viewport"/);
    assert.match(html, /rel="icon" href="\/favicon.ico"/);
    assert.match(html, /<script src="\/assets\/js\/theme\.js"><\/script>/);
  }
  assert.match(read("admin/index.html"), /<meta name="robots" content="noindex, nofollow">/);
});

test("halaman publik: canonical, OG/Twitter, dan evernews memuat DOMPurify lokal", () => {
  for (const page of ["index.html", "evernews/index.html"]) {
    const html = read(page);
    assert.match(html, /<link rel="canonical" href="https:\/\/www\.everlightsmp\.my\.id/);
    assert.match(html, /property="og:title"/);
    assert.match(html, /name="twitter:card"/);
    assert.doesNotMatch(html, /cdn\.jsdelivr|unpkg\.com|cdnjs/i, `${page}: masih memuat CDN pihak ketiga untuk script`);
  }
  assert.match(read("evernews/index.html"), /<script src="\/assets\/vendor\/dompurify\.min\.js"><\/script>/);
  assert.match(read("admin/index.html"), /<script src="\/assets\/vendor\/dompurify\.min\.js"><\/script>/);
  assert.ok(exists("assets/vendor/DOMPURIFY-LICENSE.txt"));
  assert.ok(exists("assets/vendor/dompurify.min.js"));
});

test("home: countdown tidak spam aria-live; logo punya dimensi; gambar punya width/height", () => {
  const html = read("index.html");
  const panel = html.slice(html.indexOf('class="count-panel'), html.indexOf('id="endedMessage"'));
  assert.doesNotMatch(panel, /aria-live/, "angka countdown tidak boleh aria-live");
  assert.match(html, /id="endedMessage"[^>]*role="status"[^>]*aria-live="polite"[^>]*hidden/);
  assert.match(html, /<img class="hero-logo"[^>]*width="430" height="430"/);
  assert.match(html, /<img class="evermoon-logo"[^>]*width="1200" height="400"/);
  assert.match(read("assets/css/home.css"), /\.ended/);
  assert.match(read("assets/css/theme.css"), /\[hidden\]\s*\{\s*display:\s*none\s*!important/);
});

test("tanggal Evermoon konsisten: 5 Januari 2027 pukul 09.00 WIB", () => {
  assert.match(read("index.html"), /Berakhir pada 5 Januari 2027 · 09\.00 WIB/);
  assert.match(read("assets/js/home.js"), /new Date\("2027-01-05T09:00:00\+07:00"\)/);
  const ebotJs = read("assets/js/everbot-nav.js");
  assert.match(ebotJs, /Hitung mundur 5 Jan 2027/);
  assert.match(ebotJs, /Countdown Evermoon berakhir pada <b>5 Januari 2027 pukul 09\.00 WIB<\/b>/);
  assert.match(read("api/_lib/everbot.js"), /Countdown Evermoon di beranda berakhir pada 5 Januari 2027 pukul 09\.00 WIB/);
  const articles = JSON.parse(read("data/articles.json"));
  const closing = articles.find((a) => a.id === "evermoon-countdown");
  assert.ok(closing, "artikel penutupan Evermoon harus ada");
  assert.match(closing.content, /5 Januari 2027 pukul 09\.00 WIB/);
  for (const file of ["index.html", "assets/js/home.js", "assets/js/everbot-nav.js", "api/_lib/everbot.js", "data/articles.json", "tests/chat.test.mjs"]) {
    assert.doesNotMatch(read(file), /15 Januari 2027|15 Jan 2027|2027-01-15|23\.59 WIB|23:59:59/, `${file}: masih memuat tanggal/jam lama`);
  }
});

test("JS: tidak ada password/token hardcoded atau localStorage artikel/draft", () => {
  const jsFiles = [
    "assets/js/admin.js", "assets/js/evernews.js", "assets/js/everbot-nav.js",
    "assets/js/theme.js", "assets/js/home.js"
  ];
  for (const file of jsFiles) {
    const js = read(file);
    assert.doesNotMatch(js, /Everlight jaya|ADMIN_PW|everlight_gh_cfg|everlight_gh_articles_draft|github_pat_|localStorage\.setItem\(["'](token|gh_)/i, `${file}: sisa kode lama`);
    assert.doesNotMatch(js, /\sstyle\s*=\s*["']/i, `${file}: style= inline di markup JS`);
    assert.doesNotMatch(js, /\son(click|error|load|submit|input)\s*=\s*["']/i, `${file}: handler inline di markup JS`);
    assert.doesNotMatch(js, /unescape\(encodeURIComponent|btoa\(/, `${file}: base64 deprecated`);
  }
  assert.match(read("assets/js/admin.js"), /credentials:\s*"same-origin"/);
  const ebotJs = read("assets/js/everbot-nav.js");
  assert.match(ebotJs, /const ruleAnswer = /);
  assert.match(ebotJs, /fetch\("\/api\/chat"/);
  assert.match(ebotJs, /botBubble\.textContent = result\.reply/);
  assert.doesNotMatch(ebotJs, /(botBubble|bubble)\.innerHTML\s*=\s*(result|reply|data)\b/);
  assert.doesNotMatch(ebotJs, /AI_API_KEY|GRIPHUB_API_KEY|WUSROUTER_API_KEY|sk-[A-Za-z0-9_-]{10,}/);
  assert.doesNotMatch(ebotJs, /localStorage/);
  assert.doesNotMatch(ebotJs, /includes\(["']wa["']\)|Online/);
  assert.doesNotMatch(ebotJs, /createElement\(["']header|\.el-header["']\)\.remove|body\.prepend/);
});

test("EverBot AI: proxy server, tanpa kunci di browser, DeepSeek V4.1 Flash + backup GPT 6 Luna via Griphub", () => {
  assert.ok(exists("api/chat.js"));
  assert.ok(exists("api/_lib/everbot.js"));
  const ebotLib = read("api/_lib/everbot.js");
  assert.match(ebotLib, /https:\/\/griphubrouter\.web\.id\/v1/);
  assert.match(ebotLib, /const DEFAULT_MODEL = "deepseek-v4\.1-flash"/);
  assert.match(ebotLib, /const DEFAULT_BACKUP_MODEL = "gpt-6-luna"/);
  assert.match(ebotLib, /process\.env\.AI_API_KEY/);
  assert.match(ebotLib, /process\.env\.GRIPHUB_API_KEY/);
  assert.match(ebotLib, /5 Januari 2027/);
  assert.match(ebotLib, /chat\.whatsapp\.com/);
  assert.doesNotMatch(ebotLib, /wusrouter/i, "EverBot tidak boleh masih memakai WusRouter");
  // Kunci asli tidak boleh ikut tersimpan di repo.
  assert.doesNotMatch(ebotLib + read("api/chat.js"), /sk-[A-Za-z0-9_-]{20,}/);
  // Browser hanya memanggil endpoint same-origin; CSP tetap mengizinkan connect-src 'self'.
  const v = JSON.parse(read("vercel.json"));
  assert.equal(v.functions["api/chat.js"].maxDuration >= 24, true, "maxDuration harus cukup untuk model utama + cadangan");
  const global = v.headers.find((h) => h.source === "/(.*)");
  const csp = global.headers.find((h) => h.key === "Content-Security-Policy").value;
  assert.match(csp, /connect-src 'self'/);
  const envExample = read(".env.example");
  for (const key of ["AI_API_KEY", "AI_BASE_URL", "AI_MODEL", "AI_BACKUP_MODEL", "AI_TIMEOUT_MS"]) assert.match(envExample, new RegExp(key));
  assert.match(envExample, /https:\/\/griphubrouter\.web\.id\/v1/);
  assert.match(envExample, /deepseek-v4\.1-flash/);
  assert.match(envExample, /gpt-6-luna/);
  assert.doesNotMatch(envExample, /wusrouter/i);
  const readme = read("README.md");
  assert.match(readme, /AI_API_KEY/);
  assert.match(readme, /deepseek-v4\.1-flash/);
  assert.match(readme, /gpt-6-luna/);
  assert.match(readme, /griphubrouter\.web\.id/);
  assert.doesNotMatch(readme, /wusrouter/i);
});

test("everbot: pola kata 'wa' tidak cocok dengan 'waktu' (regex word-boundary)", () => {
  const js = read("assets/js/everbot-nav.js");
  const rulesBlock = js.slice(js.indexOf("const RULES"), js.indexOf("const DEFAULT_ANSWER"));
  assert.doesNotMatch(rulesBlock, /\.includes\(/);
  const rules = [];
  for (const m of rulesBlock.matchAll(/test:\s*\/(.+?)\/([a-z]*),\s*answer:/g)) rules.push(new RegExp(m[1], m[2]));
  assert.ok(rules.length >= 5, "aturan EverBot harus terbaca");
  assert.ok(rules.length >= 5, "aturan EverBot harus terbaca");
  const waOnly = rules.filter((r) => r.test("waktu"));
  assert.equal(waOnly.length, 0, "kata 'waktu' tidak boleh memicu aturan apa pun");
  assert.ok(rules.some((r) => r.test("Gimana cara gabung WA?")));
  const wa = rulesBlock.match(/test:\s*\/(.+?)\/i,\s*answer:[^\n]*WhatsApp/);
  assert.ok(wa && new RegExp(wa[1], "i").test("gabung WA dong"));
});

test("CSS: variabel kontras aman, tidak ada opasitas 0 permanen untuk reveal, reduced-motion dihormati", () => {
  const home = read("assets/css/home.css");
  assert.doesNotMatch(home, /\.reveal\s*\{[^}]*opacity:\s*0\s*;/, "reveal tidak boleh default opacity:0");
  assert.match(home, /prefers-reduced-motion:\s*reduce/);
  assert.doesNotMatch(home, /overflow-x:\s*hidden/);
  assert.match(read("assets/css/everbot-nav.css"), /@media \(prefers-reduced-motion|transition: transform \.26s/);
  // Chosen colors (WCAG AA >= 4.5).
  const lum = (hex) => {
    const c = hex.match(/[0-9a-f]{2}/gi).map((x) => parseInt(x, 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const pairs = {
    "B8400A/ffffff": 4.5, "B8400A/F8F6F2": 4.5, "5E5B70/ffffff": 4.5, "5E5B70/F8F6F2": 4.5,
    "5E5B70/FFFDF9": 4.5, "ffffff/B8400A": 4.5, "ffffff/047857": 4.5, "FFBD59/14132b": 4.5,
    "b8b5cc/14132b": 4.5, "b8b5cc/1e1d3d": 4.5, "ffffff/1e1d3d": 4.5, "45435e/F8F6F2": 4.5,
    "5E5B70/fff7ea": 4.5, "b8b5cc/262348": 4.5, "292844/fff7ea": 4.5, "ecebfa/262348": 4.5
  };
  for (const [pair, min] of Object.entries(pairs)) {
    const [a, b] = pair.split("/");
    assert.ok(ratio(a, b) >= min, `${a} di atas ${b} hanya ${ratio(a, b).toFixed(2)}`);
  }
});

test("data artikel: JSON valid, 3 artikel, field wajib, tanpa zero-width space", () => {
  const list = JSON.parse(read("data/articles.json"));
  assert.ok(Array.isArray(list));
  assert.equal(list.length, 3);
  assert.equal(new Set(list.map((a) => a.id)).size, 3);
  assert.equal(new Set(list.map((a) => a.slug)).size, 3);
  const cats = ["Announcement", "Server Update", "Community", "Event", "Maintenance", "Development", "Other"];
  for (const a of list) {
    for (const key of ["id", "slug", "title", "summary", "category", "content", "status", "author_name", "published_at", "updated_at"]) {
      assert.ok(key in a, `${a.id}: field ${key} hilang`);
    }
    assert.ok(a.title.length >= 1 && a.title.length <= 150);
    assert.ok(a.summary.length >= 1 && a.summary.length <= 300);
    assert.ok(cats.includes(a.category));
    assert.equal(a.status, "published");
    assert.doesNotMatch(JSON.stringify(a), /[\u200b\u200c\u200d\ufeff]/, `${a.id}: masih ada zero-width space`);
    assert.doesNotMatch(a.content, /<(script|iframe|style|object|embed)\b/i);
  }
  const merged = list.find((a) => a.id === "pembaruan-website-everlight");
  assert.ok(merged, "artikel gabungan dari website live harus ada");
  assert.match(merged.content, /Navigasi Baru di Kiri Atas/);
});

test("vercel.json & robots & sitemap & 404 & vercelignore", () => {
  const v = JSON.parse(read("vercel.json"));
  assert.equal("rewrites" in v, false, "rewrite Supabase harus dihapus");
  const global = v.headers.find((h) => h.source === "/(.*)");
  const keys = Object.fromEntries(global.headers.map((h) => [h.key, h.value]));
  assert.match(keys["Content-Security-Policy"], /script-src 'self'/);
  assert.doesNotMatch(keys["Content-Security-Policy"], /unsafe-inline|unsafe-eval/);
  assert.equal(keys["X-Content-Type-Options"], "nosniff");
  assert.equal(keys["X-Frame-Options"], "DENY");
  assert.match(keys["Referrer-Policy"], /strict-origin/);
  assert.ok(keys["Permissions-Policy"]);
  assert.ok(v.headers.find((h) => h.source === "/admin/(.*)").headers.find((x) => x.key === "X-Robots-Tag").value.includes("noindex"));
  assert.ok(v.headers.find((h) => h.source === "/api/(.*)").headers.find((x) => x.key === "Cache-Control").value.includes("no-store"));
  assert.ok(v.headers.find((h) => h.source === "/assets/uploads/(.*)").headers.find((x) => x.key === "Cache-Control").value.includes("immutable"));
  assert.match(read("robots.txt"), /Disallow: \/admin/);
  assert.match(read("robots.txt"), /Sitemap: https:\/\/www\.everlightsmp\.my\.id\/sitemap\.xml/);
  assert.match(read("sitemap.xml"), /<loc>https:\/\/www\.everlightsmp\.my\.id\/evernews<\/loc>/);
  assert.match(read("404.html"), /Halaman tidak ditemukan/);
  const ignore = read(".vercelignore");
  for (const item of ["README.md", "scripts", "tests", "package.json", ".env.local"]) assert.match(ignore, new RegExp(item.replace(".", "\\.")));
  assert.ok(exists("favicon.ico") && exists("apple-touch-icon.png"));
  assert.ok(fs.statSync(path.join(ROOT, "assets/vendor/dompurify.min.js")).size > 20000);
});
