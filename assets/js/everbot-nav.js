/* Everlight shared navigation drawer + EverBot widget (works with static header/drawer markup). */
(() => {
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  const FAB_LABEL = '<span class="eb-dot" aria-hidden="true"></span><span class="eb-fab-label">EverBot</span>';

  const BOT_HTML = `
    <div class="eb-overlay" id="ebOverlay" hidden>
      <div class="eb-panel" id="ebPanel" role="dialog" aria-modal="true" aria-labelledby="ebTitle" tabindex="-1">
        <div class="eb-head">
          <div class="eb-av" aria-hidden="true">🤖</div>
          <div>
            <div class="eb-title" id="ebTitle">EverBot</div>
            <div class="eb-sub">Asisten AI Everlight</div>
          </div>
          <button class="eb-close" id="ebClose" type="button" aria-label="Tutup EverBot">✕</button>
        </div>
        <div class="eb-body" id="ebBody" aria-live="polite">
          <div class="eb-bubble">
            Halo! Aku <b>EverBot</b>, asisten AI <b>Everlight Community</b> 👋<br>
            Semua menu ada di tombol <b>garis tiga (☰) di kiri atas</b>. Tanya apa saja soal Everlight, atau kunjungi fitur berikut:
          </div>
          <div class="eb-grid">
            <a class="eb-feat" href="/#beranda"><b>🏠 Beranda</b><span>Halaman utama Everlight</span></a>
            <a class="eb-feat" href="/#evermoon"><b>🌙 Countdown Evermoon</b><span>Hitung mundur 15 Jan 2027</span></a>
            <a class="eb-feat" href="/evernews"><b>📰 EverNews</b><span>Berita &amp; update komunitas</span></a>
            <a class="eb-feat" href="/admin"><b>🔐 Admin Panel</b><span>Kelola berita (khusus admin)</span></a>
            <a class="eb-feat" href="https://chat.whatsapp.com/HsZYXrLAd8C6iNQIwjjcjN" target="_blank" rel="noopener noreferrer"><b>💬 WhatsApp Grup</b><span>Gabung komunitas resmi</span></a>
            <a class="eb-feat" href="https://tiktok.com/@everlight_smp" target="_blank" rel="noopener noreferrer"><b>🎵 TikTok Official</b><span>@everlight_smp</span></a>
          </div>
        </div>
        <form class="eb-foot" id="ebForm">
          <label class="sr-only" for="ebInput">Tanya EverBot</label>
          <input id="ebInput" type="text" placeholder="Tanya EverBot apa saja soal Everlight..." autocomplete="off" maxlength="300">
          <button class="eb-send" id="ebSend" type="submit">Kirim</button>
        </form>
      </div>
    </div>`;

  const isHome = () => {
    const p = location.pathname;
    return p === "/" || p === "/index.html";
  };

  const focusablesIn = (container) =>
    Array.from(container.querySelectorAll(FOCUSABLE)).filter((el) => !el.hidden && el.offsetParent !== null);

  const trapTab = (event, container) => {
    if (event.key !== "Tab") return;
    const items = focusablesIn(container);
    if (!items.length) {
      event.preventDefault();
      container.focus();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && (document.activeElement === first || !container.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !container.contains(document.activeElement))) {
      event.preventDefault();
      first.focus();
    }
  };

  const setInert = (selectors, on) => {
    selectors.forEach((sel) => {
      document.querySelectorAll(sel).forEach((el) => {
        try { el.inert = on; } catch { /* older browser */ }
      });
    });
  };

  const setBackgroundInertForBot = (on) => {
    setInert([".el-header", "main", "footer", ".el-backdrop", ".el-drawer", ".eb-fab", ".skip-link"], on);
  };

  const init = () => {
    if (window.EverlightTheme) window.EverlightTheme.sync();

    const burger = document.getElementById("elBurger");
    const drawer = document.getElementById("elDrawer");
    const backdrop = document.getElementById("elBackdrop");
    const fab = document.getElementById("ebFab");
    if (!drawer || !backdrop || !burger || !fab) return;

    // Build EverBot widget (dialog markup is identical on every page).
    const holder = document.createElement("div");
    holder.innerHTML = BOT_HTML;
    const overlay = holder.firstElementChild;
    document.body.appendChild(fab);
    document.body.appendChild(overlay);
    fab.innerHTML = FAB_LABEL;
    fab.setAttribute("aria-haspopup", "dialog");
    fab.setAttribute("aria-controls", "ebOverlay");

    const panel = document.getElementById("ebPanel");
    const body = document.getElementById("ebBody");
    const input = document.getElementById("ebInput");
    const themeBtn = document.getElementById("elThemeBtn");
    const drawerBot = document.getElementById("elDrawerBot");

    let lastDrawerFocus = null;
    let lastBotFocus = null;

    const syncScrollLock = () => {
      const locked = drawer.classList.contains("open") || !overlay.hidden;
      document.documentElement.classList.toggle("scroll-lock", locked);
    };

    const openDrawer = () => {
      lastDrawerFocus = document.activeElement instanceof HTMLElement ? document.activeElement : burger;
      drawer.classList.add("open");
      drawer.removeAttribute("inert");
      drawer.setAttribute("aria-hidden", "false");
      backdrop.classList.add("open");
      backdrop.setAttribute("aria-hidden", "false");
      burger.classList.add("open");
      burger.setAttribute("aria-expanded", "true");
      burger.setAttribute("aria-label", "Tutup menu navigasi");
      syncScrollLock();
      const first = drawer.querySelector(".el-drawer-close");
      if (first) first.focus();
    };

    const closeDrawer = (returnFocus = true) => {
      if (!drawer.classList.contains("open")) return;
      drawer.classList.remove("open");
      drawer.setAttribute("inert", "");
      drawer.setAttribute("aria-hidden", "true");
      backdrop.classList.remove("open");
      backdrop.setAttribute("aria-hidden", "true");
      burger.classList.remove("open");
      burger.setAttribute("aria-expanded", "false");
      burger.setAttribute("aria-label", "Buka menu navigasi");
      syncScrollLock();
      if (returnFocus) {
        const target = lastDrawerFocus && document.contains(lastDrawerFocus) ? lastDrawerFocus : burger;
        if (target === backdrop) burger.focus(); else target.focus();
      }
    };

    const openBot = () => {
      if (!overlay.hidden) return;
      lastBotFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      overlay.hidden = false;
      setBackgroundInertForBot(true);
      syncScrollLock();
      panel.focus();
    };

    const closeBot = () => {
      if (overlay.hidden) return;
      overlay.hidden = true;
      setBackgroundInertForBot(false);
      // The closed drawer must always stay inert, even after the background inert flags are cleared.
      if (drawer.classList.contains("open")) {
        drawer.removeAttribute("inert");
        drawer.setAttribute("aria-hidden", "false");
      } else {
        drawer.setAttribute("inert", "");
        drawer.setAttribute("aria-hidden", "true");
      }
      syncScrollLock();
      let target = lastBotFocus;
      if (!target || !document.contains(target) || target === document.body || !target.offsetParent || target.closest("[inert]")) {
        target = fab;
      }
      if (typeof target.focus === "function") target.focus();
    };

    burger.addEventListener("click", () => {
      if (drawer.classList.contains("open")) closeDrawer();
      else openDrawer();
    });
    backdrop.addEventListener("click", () => closeDrawer());
    const drawerClose = document.getElementById("elDrawerClose");
    if (drawerClose) drawerClose.addEventListener("click", () => closeDrawer());
    drawer.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => closeDrawer(false)));
    if (themeBtn) themeBtn.addEventListener("click", () => {
      if (window.EverlightTheme) window.EverlightTheme.toggle();
      closeDrawer();
    });
    if (drawerBot) drawerBot.addEventListener("click", () => {
      closeDrawer(false);
      openBot();
    });

    fab.addEventListener("click", () => openBot());
    document.getElementById("ebClose").addEventListener("click", closeBot);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) closeBot(); });
    overlay.querySelectorAll(".eb-feat").forEach((a) => a.addEventListener("click", () => closeBot()));

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (!overlay.hidden) { e.preventDefault(); closeBot(); }
        else if (drawer.classList.contains("open")) { e.preventDefault(); closeDrawer(); }
        return;
      }
      if (e.key === "Tab") {
        if (!overlay.hidden) trapTab(e, panel);
        else if (drawer.classList.contains("open")) trapTab(e, drawer);
      }
    });

    // EverBot replies: word-boundary matching avoids false positives such as "waktu" containing "wa".
    const RULES = [
      { test: /\b(admin|password|pw|login|masuk)\b/i, answer: "Admin Panel bisa dibuka lewat menu <b>garis tiga (☰) → Admin Panel</b>. Halaman itu hanya untuk admin dan dilindungi password." },
      { test: /\b(evernews|berita|artikel|news)\b/i, answer: "Buka <b>EverNews</b> di menu garis tiga (☰) kiri atas untuk membaca dan mencari berita komunitas." },
      { test: /\b(evermoon|countdown|hitung\s+mundur)\b/i, answer: "Countdown Evermoon berakhir pada <b>15 Januari 2027 pukul 23.59 WIB</b>. Hitung mundurnya ada di bagian Evermoon pada beranda." },
      { test: /\b(tiktok)\b/i, answer: "TikTok resmi Everlight: <b>@everlight_smp</b> (tautan ada di menu garis tiga)." },
      { test: /\b(wa|whatsapp|grup|gabung|komunitas)\b/i, answer: "Tautan grup WhatsApp resmi tersedia di Beranda dan di menu garis tiga (☰)." },
      { test: /\b(halo|hai|hi|hello|pagi|siang|sore|malam)\b/i, answer: "Halo juga! 👋 Silakan tanya soal fitur website Everlight, misalnya \"EverNews\", \"countdown\", atau \"WhatsApp\"." },
      { test: /\b(terima\s*kasih|makasih|thanks|thank\s*you)\b/i, answer: "Sama-sama! 😊 Semoga betah di Everlight Community." }
    ];
    const DEFAULT_ANSWER = "Di Everlight ada fitur: <b>Beranda</b>, <b>Countdown Evermoon</b>, <b>Komunitas &amp; WhatsApp</b>, <b>EverNews</b>, <b>Admin Panel</b>, <b>TikTok Official</b>, dan <b>Mode Gelap/Terang</b>. Semuanya ada di menu garis tiga (☰) kiri atas!";

    // Chat history lives only in memory (never written to browser storage) and is trimmed to the last 10 turns.
    const MAX_HISTORY = 10;
    const AI_CLIENT_TIMEOUT_MS = 28000;
    let aiHistory = [];
    let aiBusy = false;

    const form = document.getElementById("ebForm");
    const sendBtn = document.getElementById("ebSend");

    const appendBubble = (className, text) => {
      const bubble = document.createElement("div");
      bubble.className = "eb-bubble" + (className ? " " + className : "");
      if (text !== undefined) bubble.textContent = text;
      body.appendChild(bubble);
      body.scrollTop = body.scrollHeight;
      return bubble;
    };

    const ruleAnswer = (question) => {
      const rule = RULES.find((r) => r.test.test(question));
      return rule ? rule.answer : DEFAULT_ANSWER;
    };

    // Ask the server-side AI proxy. Any failure returns { kind: "fallback" } so the built-in answers still work.
    const askAi = async (messages) => {
      const options = {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages })
      };
      if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
        options.signal = AbortSignal.timeout(AI_CLIENT_TIMEOUT_MS);
      }
      let res;
      try { res = await fetch("/api/chat", options); } catch { return { kind: "fallback" }; }
      let data = null;
      try { data = await res.json(); } catch { data = null; }
      if (res.status === 429) {
        const msg = data && typeof data.error === "string" && data.error.length <= 200
          ? data.error
          : "EverBot lagi banyak ditanya nih. Coba lagi beberapa menit lagi ya.";
        return { kind: "busy", message: msg };
      }
      if (res.ok && data && data.ok === true && typeof data.reply === "string" && data.reply.trim()) {
        return { kind: "ai", reply: data.reply.trim() };
      }
      return { kind: "fallback" };
    };

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const q = input.value.trim();
      if (!q || aiBusy) return;
      aiBusy = true;
      if (sendBtn) sendBtn.disabled = true;
      input.value = "";
      appendBubble("user", q);
      const pendingHistory = aiHistory.concat({ role: "user", content: q }).slice(-MAX_HISTORY);
      const botBubble = appendBubble("ai typing", "EverBot sedang mengetik");

      const result = await askAi(pendingHistory);
      botBubble.classList.remove("typing");
      if (result.kind === "ai") {
        // AI replies are always rendered as plain text, never as HTML.
        botBubble.textContent = result.reply;
        aiHistory = pendingHistory.concat({ role: "assistant", content: result.reply.slice(0, 2000) }).slice(-MAX_HISTORY);
      } else if (result.kind === "busy") {
        botBubble.textContent = result.message;
      } else {
        // AI belum diatur / offline / error: pakai jawaban bawaan (HTML statis yang tepercaya).
        botBubble.className = "eb-bubble";
        botBubble.innerHTML = ruleAnswer(q);
      }
      body.scrollTop = body.scrollHeight;
      aiBusy = false;
      if (sendBtn) sendBtn.disabled = false;
      if (!overlay.hidden) input.focus();
    });

    // Auto-greeting: once per browser session, only on the home page without a #section hash.
    try {
      if (isHome() && !location.hash && !sessionStorage.getItem("everbot_greeted")) {
        sessionStorage.setItem("everbot_greeted", "1");
        openBot();
      }
    } catch { /* storage disabled: don't auto-open */ }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
