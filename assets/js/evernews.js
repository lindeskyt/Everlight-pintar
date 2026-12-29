/* EverNews public list + accessible reader modal */
(() => {
  const CATS = ["Announcement", "Server Update", "Community", "Event", "Maintenance", "Development", "Other"];
  const ALLOWED_TAGS = ["h2", "h3", "p", "div", "br", "b", "strong", "i", "em", "ul", "ol", "li", "a", "img", "figure", "figcaption"];
  const ALLOWED_ATTR = ["href", "src", "alt", "title", "target", "rel"];
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  const $ = (id) => document.getElementById(id);
  const q = $("q");
  const cat = $("cat");
  const msg = $("msg");
  const list = $("list");
  const readerModal = $("readerModal");
  const readerBox = $("readerBox");
  const readerClose = $("readerClose");
  const readerMeta = $("readerMeta");
  const readerTitle = $("readerTitle");
  const readerImg = $("readerImg");
  const readerBody = $("readerBody");

  let all = [];
  let lastFocus = null;

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtDate = (d) => {
    if (!d) return "";
    const date = new Date(d);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
  };
  const stripHtml = (h) => String(h ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  const safeImgUrl = (u) => (typeof u === "string" && /^(https?:\/\/[^\s]+|\/[^\s]*)$/i.test(u.trim()) ? u.trim() : "");
  const searchable = (a) => `${a.title || ""} ${a.summary || ""} ${stripHtml(a.content)}`.toLowerCase();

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

  CATS.forEach((c) => cat.add(new Option(c, c)));

  function render() {
    const s = q.value.trim().toLowerCase();
    const filtered = all
      .filter((a) => a && a.status === "published")
      .filter((a) => !cat.value || a.category === cat.value)
      .filter((a) => !s || searchable(a).includes(s))
      .sort((a, b) => new Date(b.published_at || b.updated_at || 0) - new Date(a.published_at || a.updated_at || 0));

    msg.textContent = filtered.length ? "" : (all.some((a) => a && a.status === "published") ? "Belum ada berita yang cocok." : "Belum ada berita yang diterbitkan.");
    list.innerHTML = filtered.map((a) => {
      const img = safeImgUrl(a.cover_url);
      return `
        <article class="card" data-id="${esc(a.id)}">
          ${img ? `<img src="${esc(img)}" alt="" loading="lazy" width="600" height="338">` : ""}
          <div class="meta"><span class="tag">${esc(a.category)}</span> · ${esc(fmtDate(a.published_at || a.updated_at))}</div>
          <h2><button type="button" class="card-open" data-id="${esc(a.id)}">${esc(a.title)}</button></h2>
          <p>${esc(a.summary)}</p>
          <div class="meta">${esc(a.author_name || "Admin Everlight")}</div>
        </article>`;
    }).join("");
  }

  function setBackgroundInert(on) {
    document.querySelectorAll(".el-header, main, footer, .eb-fab").forEach((el) => {
      try { el.inert = on; } catch { /* older browser */ }
    });
  }

  function openReader(a, trigger) {
    lastFocus = trigger || document.activeElement;
    readerMeta.innerHTML = `<span class="tag">${esc(a.category)}</span> · ${esc(fmtDate(a.published_at || a.updated_at))} · ${esc(a.author_name || "Admin Everlight")}`;
    readerTitle.textContent = a.title || "";
    const img = safeImgUrl(a.cover_url);
    if (img) {
      readerImg.src = img;
      readerImg.hidden = false;
    } else {
      readerImg.hidden = true;
      readerImg.removeAttribute("src");
    }

    if (window.DOMPurify) {
      readerBody.innerHTML = window.DOMPurify.sanitize(String(a.content ?? ""), { ALLOWED_TAGS, ALLOWED_ATTR });
    } else {
      // Fail closed: without DOMPurify, show plain text instead of injecting raw HTML.
      readerBody.textContent = stripHtml(a.content);
    }

    readerModal.hidden = false;
    document.documentElement.classList.add("scroll-lock");
    setBackgroundInert(true);
    readerBox.focus();
  }

  function closeReader() {
    if (readerModal.hidden) return;
    readerModal.hidden = true;
    document.documentElement.classList.remove("scroll-lock");
    setBackgroundInert(false);
    if (lastFocus && document.contains(lastFocus) && typeof lastFocus.focus === "function") {
      lastFocus.focus();
    }
  }

  list.addEventListener("click", (e) => {
    const card = e.target.closest("article[data-id]");
    if (!card) return;
    const a = all.find((x) => x && x.id === card.dataset.id);
    if (!a) return;
    openReader(a, card.querySelector(".card-open"));
  });

  readerClose.addEventListener("click", closeReader);
  readerModal.addEventListener("click", (e) => { if (e.target === readerModal) closeReader(); });

  document.addEventListener("keydown", (e) => {
    if (readerModal.hidden) return;
    if (e.key === "Escape") {
      e.preventDefault();
      closeReader();
      return;
    }
    if (e.key === "Tab") {
      const items = Array.from(readerBox.querySelectorAll(FOCUSABLE)).filter((el) => !el.hidden && el.offsetParent !== null);
      if (!items.length) {
        e.preventDefault();
        readerBox.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === readerBox)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  q.addEventListener("input", render);
  cat.addEventListener("change", render);

  (async () => {
    try {
      const res = await fetch("/data/articles.json", { cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      if (!Array.isArray(data)) throw new Error("Format data tidak valid");
      all = data;
      render();
    } catch {
      all = [];
      list.innerHTML = "";
      msg.textContent = "Gagal memuat berita. Periksa koneksi internet lalu muat ulang halaman.";
    }
  })();
})();
