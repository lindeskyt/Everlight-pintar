/* GitHub Contents API wrapper. The token stays on the server (Vercel env vars). */
const LOCAL_ARTICLES = require("../../data/articles.json");

const DEFAULT_REPO = "lindeskyt/Everlight-pintar";
const DEFAULT_BRANCH = "main";
const ARTICLES_PATH = "data/articles.json";

class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.expose = true;
  }
}

class ConflictError extends AppError {
  constructor(message = "Data di GitHub baru saja berubah dari perangkat lain.") {
    super(409, message);
    this.name = "ConflictError";
    this.conflict = true;
  }
}

function config() {
  const token = String(process.env.GITHUB_TOKEN || "").trim();
  const repo = String(process.env.GITHUB_REPO || DEFAULT_REPO).trim();
  const branch = String(process.env.GITHUB_BRANCH || DEFAULT_BRANCH).trim() || DEFAULT_BRANCH;
  const apiBase = String(process.env.GITHUB_API_BASE || "https://api.github.com").replace(/\/+$/, "");
  const repoValid = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo);
  return { token, repo, branch, apiBase, configured: Boolean(token && repoValid) };
}

function requireConfig() {
  const cfg = config();
  if (!cfg.configured) {
    throw new AppError(503, "Penyimpanan ke GitHub belum diatur di server. Isi GITHUB_TOKEN di Environment Variables Vercel, lalu deploy ulang.");
  }
  return cfg;
}

function encodePath(filePath) {
  return String(filePath).split("/").map(encodeURIComponent).join("/");
}

async function ghRequest(cfg, apiPath, options = {}) {
  const headers = {
    Authorization: `Bearer ${cfg.token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "Everlight-Website-Admin"
  };
  const init = { method: options.method || "GET", headers };
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(options.body);
  }
  if (typeof AbortSignal !== "undefined" && AbortSignal.timeout) init.signal = AbortSignal.timeout(20000);
  try {
    return await fetch(cfg.apiBase + apiPath, init);
  } catch {
    throw new AppError(502, "Tidak bisa terhubung ke GitHub. Coba lagi beberapa saat lagi.");
  }
}

async function toAppError(res) {
  let data = null;
  try { data = await res.json(); } catch { /* ignore */ }
  const msg = String((data && data.message) || "");
  if (res.status === 401) return new AppError(502, "GITHUB_TOKEN tidak valid atau sudah kedaluwarsa. Periksa lagi di Environment Variables Vercel.");
  if (res.status === 403) {
    if (/rate limit/i.test(msg)) return new AppError(503, "Batas permintaan GitHub sedang tercapai. Coba lagi beberapa menit lagi.");
    return new AppError(502, "Token GitHub tidak punya izin untuk membaca/menulis repo. Pastikan izinnya \"Contents: Read and write\".");
  }
  if (res.status === 404) return new AppError(502, "Repo GitHub tidak ditemukan atau token tidak punya akses ke repo tersebut.");
  if (res.status === 409) return new ConflictError();
  if (res.status === 429) return new AppError(503, "Terlalu banyak permintaan ke GitHub. Coba lagi sebentar lagi.");
  if (res.status === 422 && /sha/i.test(msg)) return new ConflictError();
  return new AppError(502, `GitHub menolak permintaan (HTTP ${res.status}). Coba lagi.`);
}

async function getFile(cfg, filePath, { allowMissing = false } = {}) {
  const res = await ghRequest(cfg, `/repos/${cfg.repo}/contents/${encodePath(filePath)}?ref=${encodeURIComponent(cfg.branch)}`);
  if (res.status === 404) {
    if (allowMissing) return null;
    throw new AppError(502, `File ${filePath} tidak ditemukan di repo GitHub.`);
  }
  if (!res.ok) throw await toAppError(res);
  const data = await res.json();
  if (!data || typeof data.content !== "string" || data.encoding !== "base64") {
    throw new AppError(502, `File ${filePath} di GitHub tidak bisa dibaca (mungkin terlalu besar).`);
  }
  return { sha: data.sha, buffer: Buffer.from(data.content.replace(/\s+/g, ""), "base64") };
}

async function putFile(cfg, filePath, buffer, message, sha) {
  const body = {
    message: String(message || "Update via Admin EverNews").slice(0, 200),
    content: Buffer.from(buffer).toString("base64"),
    branch: cfg.branch
  };
  if (sha) body.sha = sha;
  const res = await ghRequest(cfg, `/repos/${cfg.repo}/contents/${encodePath(filePath)}`, { method: "PUT", body });
  if (!res.ok) throw await toAppError(res);
  try { return await res.json(); } catch { return {}; }
}

/* Best-effort cleanup for old uploaded covers. Never throws. */
async function deleteFileIfExists(cfg, filePath, message) {
  try {
    const file = await getFile(cfg, filePath, { allowMissing: true });
    if (!file) return false;
    const res = await ghRequest(cfg, `/repos/${cfg.repo}/contents/${encodePath(filePath)}`, {
      method: "DELETE",
      body: { message: String(message || "Hapus file lama EverNews").slice(0, 200), sha: file.sha, branch: cfg.branch }
    });
    return res.ok;
  } catch {
    return false;
  }
}

function parseArticles(buffer) {
  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(buffer).toString("utf8"));
  } catch {
    throw new AppError(502, "File data/articles.json di GitHub rusak (bukan JSON yang valid). Perbaiki dulu file tersebut di GitHub.");
  }
  if (!Array.isArray(parsed)) {
    throw new AppError(502, "File data/articles.json di GitHub tidak berisi daftar artikel.");
  }
  return parsed;
}

async function readArticles(cfg) {
  const file = await getFile(cfg, ARTICLES_PATH, { allowMissing: true });
  if (!file) return [];
  return parseArticles(file.buffer);
}

async function listForAdmin() {
  const cfg = config();
  if (!cfg.configured) {
    return {
      articles: JSON.parse(JSON.stringify(LOCAL_ARTICLES)),
      writable: false,
      message: "Mode baca saja: GITHUB_TOKEN belum diatur di Environment Variables Vercel, jadi artikel belum bisa disimpan."
    };
  }
  return { articles: await readArticles(cfg), writable: true };
}

/*
 * Read-modify-write against GitHub with retry on conflicts.
 * The mutator receives the freshest article list, so saving one article never overwrites
 * changes made to other articles from another device.
 */
async function updateArticles(cfg, mutator, message) {
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const file = await getFile(cfg, ARTICLES_PATH, { allowMissing: true });
    const current = file ? parseArticles(file.buffer) : [];
    const now = new Date().toISOString();
    const outcome = await mutator(current, now);
    if (!outcome || !Array.isArray(outcome.articles)) throw new Error("mutator harus mengembalikan articles");
    const buffer = Buffer.from(JSON.stringify(outcome.articles, null, 2) + "\n", "utf8");
    try {
      await putFile(cfg, ARTICLES_PATH, buffer, message, file ? file.sha : undefined);
      return outcome;
    } catch (err) {
      lastError = err;
      if (err && err.conflict && attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw lastError || new ConflictError();
}

module.exports = {
  AppError,
  ConflictError,
  config,
  requireConfig,
  getFile,
  putFile,
  deleteFileIfExists,
  readArticles,
  listForAdmin,
  updateArticles,
  ARTICLES_PATH
};
