/* Admin EverNews: login lewat server, artikel disimpan ke GitHub oleh Vercel Function. */
(() => {
  const CATS = ["Announcement", "Server Update", "Community", "Event", "Maintenance", "Development", "Other"];
  const ALLOWED_TAGS = ["h2", "h3", "p", "div", "br", "b", "strong", "i", "em", "ul", "ol", "li", "a", "img", "figure", "figcaption"];
  const ALLOWED_ATTR = ["href", "src", "alt", "title", "target", "rel"];
  const NO_TAGS = /<[^>]*>/g;

  const $ = (id) => document.getElementById(id);
  const el = {
    msg: $("msg"), login: $("login"), pass: $("pass"), dash: $("dash"), stats: $("stats"),
    rows: $("rows"), roNotice: $("roNotice"), newBtn: $("newBtn"), reloadBtn: $("reloadBtn"),
    dlJsonBtn: $("dlJsonBtn"), logout: $("logout"), edit: $("edit"), editTitle: $("editTitle"),
    title: $("title"), summary: $("summary"), category: $("category"), coverUrl: $("coverUrl"),
    cover: $("cover"), preview: $("preview"), previewWrap: $("coverPreviewWrap"),
    coverClear: $("coverClear"), editor: $("editor"), back: $("back")
  };

  let all = [];
  let cur = null;
  let writable = true;
  let busy = false;
  let cover = { url: "", file: null };
  let toastTimer = null;

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const stripHtml = (h) => String(h ?? "").replace(NO_TAGS, " ").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();
  const fmtDate = (d) => {
    if (!d) return "";
    const date = new Date(d);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
  };

  if (window.DOMPurify && !window.__everlightPurify) {
    window.__everlightPurify = true;
    window.DOMPurify.addHook("afterSanitizeAttributes", (node) => {
      if (node.tagName === "A") {
        const href = node.getAttribute("href") || "";
        if (/^https?:\/\//i.test(href)) {
          node.setAttribute("target", "_blank");
          node.setAttribute("rel", "noopener noreferrer");
        } else if (!href.startsWith("/") && !href.startsWith("#")) {
          node.removeAttribute("href");
        }
      }
      if (node.tagName === "IMG") node.setAttribute("loading", "lazy");
    });
  }

  // Returns sanitized HTML, or null when DOMPurify failed to load (fail closed).
  function sanitizeHtml(html) {
    if (!window.DOMPurify || typeof window.DOMPurify.sanitize !== "function") return null;
    return window.DOMPurify.sanitize(String(html ?? ""), { ALLOWED_TAGS, ALLOWED_ATTR });
  }

  function toast(text, kind = "info", sticky = false) {
    window.clearTimeout(toastTimer);
    if (!text) {
      el.msg.hidden = true;
      el.msg.textContent = "";
      return;
    }
    el.msg.textContent = text;
    el.msg.dataset.kind = kind;
    el.msg.hidden = false;
    if (!sticky && kind !== "error") {
      toastTimer = window.setTimeout(() => { el.msg.hidden = true; }, 6500);
    }
  }

  function show(view) {
    el.login.hidden = view !== "login";
    el.dash.hidden = view !== "dash";
    el.edit.hidden = view !== "edit";
  }

  async function api(path, options = {}) {
    const opts = { method: "GET", credentials: "same-origin", cache: "no-store", ...options };
    if (opts.body !== undefined && typeof opts.body !== "string") {
      opts.body = JSON.stringify(opts.body);
      opts.headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
    }
    let res;
    try {
      res = await fetch(path, opts);
    } catch {
      throw new Error("Tidak bisa terhubung ke server. Periksa koneksi internet lalu coba lagi.");
    }
    let data = null;
    try { data = await res.json(); } catch { /* non-JSON response */ }
    if (!res.ok) {
      const err = new Error((data && data.error) || ("Permintaan gagal (HTTP " + res.status + ")."));
      err.status = res.status;
      throw err;
    }
    return data || {};
  }

  function applyWritable() {
    el.roNotice.hidden = writable;
    document.querySelectorAll(".needs-write").forEach((b) => { b.disabled = !writable; });
    el.editor.setAttribute("contenteditable", writable && !busy ? "true" : "false");
  }

  function setBusy(on) {
    busy = on;
    document.querySelectorAll("main button, main input, main select, main textarea").forEach((c) => {
      c.disabled = on;
    });
    if (!on) {
      document.querySelectorAll("main input, main select, main textarea").forEach((c) => { c.disabled = false; });
      document.querySelectorAll("main button").forEach((b) => { b.disabled = false; });
      applyWritable();
    } else {
      el.editor.setAttribute("contenteditable", "false");
    }
  }

  function handleActionError(err) {
    setBusy(false);
    if (err && err.status === 401) {
      cur = null;
      show("login");
      toast("Sesi berakhir. Silakan login lagi.", "warn", true);
      return;
    }
    toast((err && err.message) || "Terjadi kesalahan. Coba lagi.", "error");
  }

  function renderRows() {
    const pub = all.filter((a) => a.status === "published").length;
    el.stats.textContent = `Total ${all.length} artikel · ${pub} terbit · ${all.length - pub} draft`;
    el.rows.innerHTML = all.map((a) => `
      <article class="article-row">
        <h3>${esc(a.title)}</h3>
        <div class="meta"><span class="badge ${a.status === "published" ? "badge-published" : "badge-draft"}">${a.status === "published" ? "Terbit" : "Draft"}</span> · ${esc(a.category)} · diubah ${esc(fmtDate(a.updated_at))}</div>
        <div class="row">
          <button type="button" class="needs-write" data-id="${esc(a.id)}" data-act="edit">Edit</button>
          <button type="button" class="needs-write" data-id="${esc(a.id)}" data-act="toggle">${a.status === "published" ? "Jadikan Draft" : "Publikasikan"}</button>
          <button type="button" class="needs-write danger" data-id="${esc(a.id)}" data-act="del">Hapus</button>
        </div>
      </article>`).join("") || '<p class="meta">Belum ada artikel. Klik "+ Buat Artikel" untuk menulis berita pertama.</p>';
    show("dash");
    applyWritable();
  }

  async function loadArticles(afterLogin = false) {
    setBusy(true);
    try {
      const data = await api("/api/admin/articles");
      all = Array.isArray(data.articles) ? data.articles : [];
      writable = data.writable !== false;
      setBusy(false);
      applyWritable();
      renderRows();
      if (!writable) {
        toast(data.message || "Mode baca saja: penyimpanan ke GitHub belum diatur di server.", "warn", true);
      } else if (afterLogin) {
        toast("Login berhasil.", "success");
      } else {
        toast("");
      }
    } catch (err) {
      if (err && err.status === 401) {
        setBusy(false);
        show("login");
        toast("Sesi berakhir. Silakan login lagi.", "warn", true);
        return;
      }
      all = [];
      writable = false;
      setBusy(false);
      applyWritable();
      renderRows();
      toast((err && err.message) || "Gagal memuat artikel.", "error");
    }
  }

  function updatePreview() {
    const src = cover.file ? cover.file.dataUrl : cover.url;
    if (src) {
      el.preview.src = src;
      el.previewWrap.hidden = false;
    } else {
      el.preview.removeAttribute("src");
      el.previewWrap.hidden = true;
    }
  }

  function openEditor(a) {
    if (!writable) return;
    cur = a || null;
    el.edit.reset();
    el.editTitle.textContent = a ? "Edit Artikel" : "Buat Artikel";
    el.title.value = a?.title || "";
    el.summary.value = a?.summary || "";
    el.category.value = CATS.includes(a?.category) ? a.category : CATS[0];

    const existingCover = typeof a?.cover_url === "string" ? a.cover_url.trim() : "";
    if (/^data:image\/(png|jpe?g|webp);base64,/i.test(existingCover)) {
      cover = { url: "", file: { dataUrl: existingCover, name: "cover.jpg" } };
      el.coverUrl.value = "";
    } else {
      cover = { url: existingCover, file: null };
      el.coverUrl.value = existingCover;
    }
    el.cover.value = "";
    updatePreview();

    if (a && a.content) {
      const safe = sanitizeHtml(a.content);
      if (safe === null) {
        el.editor.textContent = stripHtml(a.content);
        toast("Pemeriksa keamanan konten belum termuat. Muat ulang halaman sebelum menyimpan.", "warn", true);
      } else {
        el.editor.innerHTML = safe;
      }
    } else {
      el.editor.innerHTML = "";
    }

    toast("");
    show("edit");
    applyWritable();
    el.title.focus();
  }

  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Gambar tidak bisa dibaca. Coba file lain.")); };
      img.src = url;
    });
  }

  async function compressImage(file) {
    const img = await loadImage(file);
    const max = 1280;
    const scale = Math.min(1, max / img.naturalWidth, max / img.naturalHeight);
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    let quality = 0.85;
    let dataUrl = canvas.toDataURL("image/jpeg", quality);
    while (dataUrl.length * 0.75 > 700 * 1024 && quality > 0.45) {
      quality -= 0.1;
      dataUrl = canvas.toDataURL("image/jpeg", quality);
    }
    if (dataUrl.length * 0.75 > 1000 * 1024) {
      throw new Error("Gambar masih terlalu besar setelah dikompresi. Coba gambar lain.");
    }
    return dataUrl;
  }

  // Cover: URL field and file upload stay in sync; emptying the URL removes the cover.
  el.coverUrl.addEventListener("input", () => {
    cover.file = null;
    cover.url = el.coverUrl.value.trim();
    updatePreview();
  });
  el.coverClear.addEventListener("click", () => {
    cover = { url: "", file: null };
    el.coverUrl.value = "";
    el.cover.value = "";
    updatePreview();
    toast("Gambar utama dihapus. Simpan artikel untuk menerapkan.", "info");
  });
  el.cover.addEventListener("change", async () => {
    const f = el.cover.files && el.cover.files[0];
    if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/i.test(f.type)) {
      toast("Format gambar harus JPG, PNG, atau WebP.", "error");
      el.cover.value = "";
      return;
    }
    if (f.size > 8 * 1024 * 1024) {
      toast("Ukuran gambar terlalu besar (maksimal 8 MB sebelum dikompresi).", "error");
      el.cover.value = "";
      return;
    }
    try {
      const dataUrl = await compressImage(f);
      cover = { url: "", file: { dataUrl, name: f.name } };
      el.coverUrl.value = "";
      updatePreview();
      toast("Gambar siap diunggah. Klik Simpan Draft atau Publikasikan untuk menyimpan.", "info");
    } catch (err) {
      el.cover.value = "";
      toast((err && err.message) || "Gagal memproses gambar.", "error");
    }
  });

  el.login.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await api("/api/admin/login", { method: "POST", body: { password: el.pass.value } });
      el.login.reset();
      await loadArticles(true);
    } catch (err) {
      setBusy(false);
      toast((err && err.message) || "Login gagal.", "error");
      el.pass.focus();
      el.pass.select();
    }
  });

  el.logout.addEventListener("click", async () => {
    if (busy) return;
    setBusy(true);
    try { await api("/api/admin/logout", { method: "POST", body: {} }); } catch { /* ignore */ }
    all = [];
    cur = null;
    el.rows.innerHTML = "";
    setBusy(false);
    show("login");
    toast("Kamu sudah keluar.", "info");
    el.pass.focus();
  });

  el.newBtn.addEventListener("click", () => openEditor(null));
  el.reloadBtn.addEventListener("click", () => { if (!busy) loadArticles(); });
  el.back.addEventListener("click", () => {
    if (busy) return;
    cur = null;
    toast("");
    renderRows();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  el.dlJsonBtn.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(all, null, 2) + "\n"], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "articles.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("Cadangan articles.json diunduh.", "success");
  });

  el.rows.addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-act]");
    if (!btn || busy || !writable) return;
    const a = all.find((x) => x.id === btn.dataset.id);
    if (!a) return;

    if (btn.dataset.act === "edit") {
      openEditor(a);
      return;
    }

    if (btn.dataset.act === "toggle") {
      const next = a.status === "published" ? "draft" : "published";
      if (next === "draft" && !confirm(`Jadikan "${a.title}" sebagai draft? Artikel akan hilang dari halaman EverNews.`)) return;
      setBusy(true);
      try {
        const data = await api("/api/admin/articles", {
          method: "POST",
          body: {
            op: "save",
            article: {
              id: a.id, title: a.title, summary: a.summary, category: a.category,
              content: a.content, cover_url: a.cover_url || "", status: next,
              author_name: a.author_name || "Admin Everlight"
            }
          }
        });
        all = Array.isArray(data.articles) ? data.articles : all;
        setBusy(false);
        renderRows();
        toast(data.message || "Status artikel diperbarui.", "success");
      } catch (err) {
        handleActionError(err);
      }
      return;
    }

    if (btn.dataset.act === "del") {
      if (!confirm(`Hapus artikel "${a.title}"? Tindakan ini tidak bisa dibatalkan.`)) return;
      setBusy(true);
      try {
        const data = await api("/api/admin/articles", { method: "POST", body: { op: "delete", id: a.id } });
        all = Array.isArray(data.articles) ? data.articles : all;
        setBusy(false);
        renderRows();
        toast(data.message || "Artikel dihapus.", "success");
      } catch (err) {
        handleActionError(err);
      }
    }
  });

  el.edit.querySelectorAll("[data-cmd]").forEach((b) => {
    b.addEventListener("mousedown", (e) => e.preventDefault());
    b.addEventListener("click", () => {
      if (!writable || busy) return;
      el.editor.focus();
      const c = b.dataset.cmd;
      if (c === "h2" || c === "p") {
        document.execCommand("formatBlock", false, c);
      } else if (c === "createLink") {
        const u = window.prompt("Alamat link (diawali https://)");
        if (u === null) return;
        const url = u.trim();
        if (!url) return;
        if (!/^https?:\/\//i.test(url)) {
          toast("Link harus diawali https:// atau http://", "error");
          return;
        }
        document.execCommand("createLink", false, url);
      } else {
        document.execCommand(c, false, null);
      }
    });
  });

  el.editor.addEventListener("input", () => {
    if (el.editor.innerHTML === "<br>") el.editor.innerHTML = "";
  });
  el.editor.addEventListener("paste", (e) => {
    const text = e.clipboardData ? e.clipboardData.getData("text/plain") : "";
    if (!text) return;
    e.preventDefault();
    document.execCommand("insertText", false, text);
  });

  el.edit.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (busy || !writable) return;

    const title = el.title.value.trim();
    const summary = el.summary.value.trim();
    const category = el.category.value;
    if (!title) { toast("Judul artikel wajib diisi.", "error"); el.title.focus(); return; }
    if (title.length > 150) { toast("Judul artikel maksimal 150 karakter.", "error"); el.title.focus(); return; }
    if (!summary) { toast("Ringkasan singkat wajib diisi.", "error"); el.summary.focus(); return; }
    if (summary.length > 300) { toast("Ringkasan maksimal 300 karakter.", "error"); el.summary.focus(); return; }
    if (!CATS.includes(category)) { toast("Kategori tidak valid.", "error"); return; }

    const text = (el.editor.textContent || "").replace(/\u00a0/g, " ").trim();
    const hasImage = !!el.editor.querySelector("img");
    if (!text && !hasImage) {
      toast("Isi artikel masih kosong. Tulis beritanya dulu ya.", "error");
      el.editor.focus();
      return;
    }
    const content = sanitizeHtml(el.editor.innerHTML);
    if (content === null) {
      toast("Pemeriksa keamanan konten belum termuat. Muat ulang halaman lalu coba lagi.", "error");
      return;
    }

    const status = e.submitter && e.submitter.value === "published" ? "published" : "draft";
    const coverUrl = cover.file ? "" : cover.url;
    if (coverUrl && !/^(https?:\/\/[^\s]+|\/[^\s]*)$/i.test(coverUrl)) {
      toast("Alamat gambar utama tidak valid. Gunakan alamat yang diawali https:// atau unggah file gambar.", "error");
      el.coverUrl.focus();
      return;
    }

    setBusy(true);
    try {
      const data = await api("/api/admin/articles", {
        method: "POST",
        body: {
          op: "save",
          article: {
            id: cur ? cur.id : "",
            title, summary, category, content,
            cover_url: coverUrl,
            status,
            author_name: cur?.author_name || "Admin Everlight"
          },
          cover: cover.file ? { dataUrl: cover.file.dataUrl } : null
        }
      });
      all = Array.isArray(data.articles) ? data.articles : all;
      cur = null;
      setBusy(false);
      renderRows();
      toast(data.message || "Artikel tersimpan.", "success");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      if (err && err.status === 401) {
        show("login");
        setBusy(false);
        toast("Sesi berakhir. Silakan login lagi. Perubahan belum tersimpan di server.", "error");
        return;
      }
      handleActionError(err);
    }
  });

  async function init() {
    CATS.forEach((c) => el.category.add(new Option(c, c)));
    show("login");
    setBusy(true);
    try {
      const s = await api("/api/admin/session");
      if (s.authenticated) {
        await loadArticles();
      } else {
        setBusy(false);
        show("login");
        if (!s.configured) {
          toast("Login belum diatur: ADMIN_PASSWORD belum diisi di Environment Variables Vercel.", "warn", true);
        }
      }
    } catch (err) {
      setBusy(false);
      show("login");
      toast((err && err.message) || "Gagal memeriksa sesi login.", "error");
    }
  }

  init();
})();
