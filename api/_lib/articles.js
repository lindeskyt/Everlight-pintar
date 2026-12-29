/* Article validation + save/delete operations (called only after auth check). */
const crypto = require("crypto");
const store = require("./github");
const { AppError } = store;

const CATS = ["Announcement", "Server Update", "Community", "Event", "Maintenance", "Development", "Other"];
const LIMIT = { title: 150, summary: 300, content: 100000, author: 80, coverUrl: 1000 };
const MAX_COVER_BYTES = 1.5 * 1024 * 1024;
const MAX_COVER_DATA_URL = 2.2 * 1024 * 1024;

function isPlainObject(v) {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function trimText(v) {
  return typeof v === "string" ? v.replace(/\u0000/g, "").trim() : "";
}

function slugify(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function uniqueSlug(articles, base) {
  const root = base || "berita";
  let slug = root;
  let n = 2;
  while (articles.some((a) => a && (a.slug === slug || a.id === slug))) {
    slug = `${root}-${n}`;
    n += 1;
  }
  return slug;
}

function validateFields(input) {
  if (!isPlainObject(input)) throw new AppError(400, "Data artikel tidak valid.");
  const title = trimText(input.title).replace(/\s+/g, " ");
  const summary = trimText(input.summary).replace(/\s+/g, " ");
  const category = trimText(input.category);
  const content = typeof input.content === "string" ? input.content.trim() : "";
  const coverUrl = trimText(input.cover_url);
  const status = input.status === "published" ? "published" : "draft";
  const authorName = trimText(input.author_name).replace(/\s+/g, " ").slice(0, LIMIT.author) || "Admin Everlight";
  const id = trimText(input.id).slice(0, 100);

  if (!title) throw new AppError(400, "Judul artikel wajib diisi.");
  if (title.length > LIMIT.title) throw new AppError(400, `Judul artikel maksimal ${LIMIT.title} karakter.`);
  if (!summary) throw new AppError(400, "Ringkasan singkat wajib diisi.");
  if (summary.length > LIMIT.summary) throw new AppError(400, `Ringkasan maksimal ${LIMIT.summary} karakter.`);
  if (!CATS.includes(category)) throw new AppError(400, "Kategori artikel tidak valid.");
  if (!content) throw new AppError(400, "Isi artikel masih kosong.");
  if (content.length > LIMIT.content) throw new AppError(400, "Isi artikel terlalu panjang (maksimal 100.000 karakter).");
  const textOnly = content.replace(/<[^>]*>/g, "").replace(/&nbsp;/gi, " ").replace(/\s+/g, "");
  if (!textOnly && !/<img\b/i.test(content)) throw new AppError(400, "Isi artikel masih kosong. Tulis beritanya dulu ya.");
  if (coverUrl) {
    if (coverUrl.length > LIMIT.coverUrl) throw new AppError(400, "Alamat gambar utama terlalu panjang.");
    if (!/^(https?:\/\/[^\s]+|\/[^\s]*)$/i.test(coverUrl)) {
      throw new AppError(400, "Alamat gambar utama tidak valid. Gunakan alamat yang diawali https:// atau unggah file gambar.");
    }
  }
  if (input.status !== "draft" && input.status !== "published") {
    throw new AppError(400, "Status artikel tidak valid.");
  }
  return { id, title, summary, category, content, coverUrl, status, authorName };
}

/* Verify the decoded bytes really are the declared image type (magic numbers). */
function isRealImage(buffer, subtype) {
  if (subtype === "jpeg") return buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (subtype === "png") {
    const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    return buffer.length > sig.length && sig.every((b, i) => buffer[i] === b);
  }
  if (subtype === "webp") {
    return buffer.length > 12 && buffer.toString("latin1", 0, 4) === "RIFF" && buffer.toString("latin1", 8, 12) === "WEBP";
  }
  return false;
}

function parseCoverDataUrl(dataUrl) {
  if (typeof dataUrl !== "string") throw new AppError(400, "Data gambar utama tidak valid.");
  if (dataUrl.length > MAX_COVER_DATA_URL) throw new AppError(400, "Gambar utama terlalu besar. Coba gambar lain atau perkecil dulu.");
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl);
  if (!m) throw new AppError(400, "Format gambar utama tidak didukung. Gunakan JPG, PNG, atau WebP.");
  const subtype = m[1].toLowerCase();
  const ext = subtype === "jpeg" ? "jpg" : subtype;
  const buffer = Buffer.from(m[2].replace(/\s+/g, ""), "base64");
  if (!buffer.length) throw new AppError(400, "Data gambar utama kosong.");
  if (buffer.length > MAX_COVER_BYTES) throw new AppError(400, "Gambar utama terlalu besar (maksimal 1,5 MB setelah dikompresi).");
  if (!isRealImage(buffer, subtype)) {
    throw new AppError(400, "Isi file gambar tidak cocok dengan formatnya. Unggah ulang gambar JPG, PNG, atau WebP.");
  }
  return { buffer, ext };
}

function buildArticle({ existing, id, slug, f, coverUrl, now }) {
  const publishedAt = existing
    ? (existing.published_at || (f.status === "published" ? now : null))
    : (f.status === "published" ? now : null);
  return {
    id,
    slug,
    title: f.title,
    summary: f.summary,
    category: f.category,
    content: f.content,
    cover_url: coverUrl || "",
    status: f.status,
    author_name: (existing && existing.author_name) || f.authorName,
    published_at: publishedAt,
    updated_at: now
  };
}

async function cleanupCover(cfg, articles, coverUrl) {
  if (typeof coverUrl !== "string" || !coverUrl.startsWith("/assets/uploads/")) return;
  if (articles.some((a) => a && a.cover_url === coverUrl)) return;
  await store.deleteFileIfExists(cfg, coverUrl.slice(1), "Hapus gambar lama EverNews");
}

async function saveArticle(payload) {
  const cfg = store.requireConfig();
  const f = validateFields(payload.article);
  let uploadedPath = "";

  if (payload.cover) {
    const { buffer, ext } = parseCoverDataUrl(payload.cover.dataUrl);
    const base = slugify(f.title).slice(0, 40) || "berita";
    const filename = `assets/uploads/${base}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}.${ext}`;
    try {
      await store.putFile(cfg, filename, buffer, `Upload gambar EverNews: ${f.title}`.slice(0, 120));
    } catch (err) {
      if (err && err.expose) throw err;
      throw new AppError(502, "Gagal mengunggah gambar utama ke GitHub. Coba lagi.");
    }
    uploadedPath = "/" + filename;
  }

  const oldCovers = [];
  try {
    const outcome = await store.updateArticles(cfg, (current, now) => {
      const existing = f.id ? current.find((a) => a && a.id === f.id) : null;
      if (f.id && !existing) {
        throw new AppError(404, "Artikel tidak ditemukan. Mungkin sudah dihapus dari perangkat lain. Klik \"Muat ulang\" lalu coba lagi.");
      }
      const slug = existing ? existing.slug : uniqueSlug(current, slugify(f.title));
      const id = existing ? existing.id : slug;
      const coverUrl = uploadedPath || f.coverUrl;
      const article = buildArticle({ existing, id, slug, f, coverUrl, now });
      const articles = existing
        ? current.map((a) => (a && a.id === existing.id ? article : a))
        : [article, ...current];
      if (existing && existing.cover_url && existing.cover_url !== coverUrl) oldCovers.push(existing.cover_url);
      return { articles, result: article };
    }, `EverNews: ${f.id ? "perbarui" : "tambah"} artikel "${f.title}"`.slice(0, 120));

    for (const old of oldCovers) await cleanupCover(cfg, outcome.articles, old);

    return {
      articles: outcome.articles,
      article: outcome.result,
      message: outcome.result.status === "published"
        ? "Artikel berhasil dipublikasikan! Tayang di website sekitar 30 detik."
        : "Artikel tersimpan sebagai draft."
    };
  } catch (err) {
    if (uploadedPath) await store.deleteFileIfExists(cfg, uploadedPath.slice(1), "Batalkan upload gambar EverNews");
    throw err;
  }
}

async function deleteArticle(payload) {
  const cfg = store.requireConfig();
  const id = trimText(payload.id);
  if (!id) throw new AppError(400, "ID artikel tidak valid.");

  const outcome = await store.updateArticles(cfg, (current) => {
    const target = current.find((a) => a && a.id === id);
    if (!target) throw new AppError(404, "Artikel tidak ditemukan. Mungkin sudah dihapus dari perangkat lain.");
    return { articles: current.filter((a) => a && a.id !== id), result: target };
  }, "EverNews: hapus artikel");

  await cleanupCover(cfg, outcome.articles, outcome.result.cover_url);
  return { articles: outcome.articles, article: outcome.result, message: "Artikel dihapus." };
}

module.exports = { CATS, validateFields, parseCoverDataUrl, slugify, saveArticle, deleteArticle };
