(() => {
  const isHome = location.pathname === "/" || location.pathname.endsWith("/index.html") && !location.pathname.includes("/evernews") && !location.pathname.includes("/admin");
  const logoSrc = "/logo.png";

  function toggleTheme() {
    const r = document.documentElement;
    r.dataset.theme = r.dataset.theme === "dark" ? "light" : "dark";
    try { localStorage.setItem("theme", r.dataset.theme); } catch {}
    syncThemeLabel();
  }
  function syncThemeLabel() {
    const el = document.getElementById("elThemeLabel");
    if (el) el.textContent = document.documentElement.dataset.theme === "dark" ? "☀️ Mode Terang" : "🌙 Mode Gelap";
  }

  document.addEventListener("DOMContentLoaded", () => {
    const oldHeader = document.querySelector("header");
    if (oldHeader) oldHeader.remove();

    const header = document.createElement("header");
    header.className = "el-header";
    header.innerHTML = `
      <div class="el-nav-wrap">
        <div class="el-nav-left">
          <button class="el-burger" id="elBurger" type="button" aria-label="Buka menu navigasi" aria-expanded="false">
            <span></span><span></span><span></span>
          </button>
          <a class="el-brand" href="/">
            <img src="${logoSrc}" alt="Logo Everlight">
            <span class="el-brand-name">Everlight</span>
          </a>
        </div>
      </div>`;
    document.body.prepend(header);

    const drawerWrap = document.createElement("div");
    drawerWrap.innerHTML = `
      <div class="el-backdrop" id="elBackdrop"></div>
      <aside class="el-drawer" id="elDrawer" aria-label="Menu utama">
        <div class="el-drawer-head">
          <a class="el-brand" href="/"><img src="${logoSrc}" alt="Everlight"><span class="el-brand-name">Everlight</span></a>
          <button class="el-drawer-close" id="elDrawerClose" type="button" aria-label="Tutup menu">✕</button>
        </div>
        <div class="el-drawer-label">Navigasi</div>
        <nav class="el-drawer-menu">
          <a class="el-drawer-item" href="/#beranda">🏠 Beranda</a>
          <a class="el-drawer-item" href="/#evermoon">🌙 Countdown Evermoon</a>
          <a class="el-drawer-item" href="/#komunitas">💬 Komunitas</a>
          <a class="el-drawer-item" href="/evernews">📰 EverNews</a>
          <a class="el-drawer-item" href="/admin">🔐 Admin Panel</a>
        </nav>
        <div class="el-drawer-div"></div>
        <div class="el-drawer-label">Tautan Resmi</div>
        <div class="el-drawer-menu">
          <a class="el-drawer-item" href="https://chat.whatsapp.com/HsZYXrLAd8C6iNQIwjjcjN" target="_blank" rel="noopener noreferrer">📱 Gabung Grup WhatsApp ↗</a>
          <a class="el-drawer-item" href="https://tiktok.com/@everlight_smp" target="_blank" rel="noopener noreferrer">🎵 TikTok Official ↗</a>
        </div>
        <div class="el-drawer-div"></div>
        <div class="el-drawer-label">Asisten & Tampilan</div>
        <div class="el-drawer-menu">
          <button class="el-drawer-item" type="button" id="elDrawerBot">🤖 Tanya EverBot</button>
          <button class="el-drawer-item" type="button" id="elThemeBtn"><span id="elThemeLabel">🌙 Mode Gelap</span></button>
        </div>
      </aside>
      <button class="eb-fab" id="ebFab" type="button"><span class="eb-dot"></span>🤖 EverBot</button>
      <div class="eb-overlay" id="ebOverlay" ${isHome ? "" : "hidden"}>
        <div class="eb-panel" role="dialog" aria-modal="true" aria-label="EverBot">
          <div class="eb-head">
            <div class="eb-av">🤖</div>
            <div>
              <div style="font:700 18px/1.1 Fraunces,Georgia,serif;">EverBot</div>
              <div style="font-size:11px;color:#ffe3b8;margin-top:3px;"><span class="eb-dot"></span> Online • Pemandu Everlight</div>
            </div>
            <button class="eb-close" id="ebClose" type="button" aria-label="Tutup EverBot">✕</button>
          </div>
          <div class="eb-body" id="ebBody">
            <div class="eb-bubble">
              Halo! Aku <b>EverBot</b> 👋 Selamat datang di <b>Everlight Community</b>!<br>
              Semua menu sudah dirapikan ke tombol <b>garis tiga (☰) di kiri atas</b>. Berikut semua fitur website yang bisa langsung kamu kunjungi:
            </div>
            <div class="eb-grid">
              <a class="eb-feat" href="/#beranda"><b>🏠 Beranda</b><span>Halaman utama Everlight</span></a>
              <a class="eb-feat" href="/#evermoon"><b>🌙 Countdown Evermoon</b><span>Hitung mundur 15 Jan 2027</span></a>
              <a class="eb-feat" href="/evernews"><b>📰 EverNews</b><span>Berita & update komunitas</span></a>
              <a class="eb-feat" href="/admin"><b>🔐 Admin Panel</b><span>Kelola berita (ber-password)</span></a>
              <a class="eb-feat" href="https://chat.whatsapp.com/HsZYXrLAd8C6iNQIwjjcjN" target="_blank" rel="noopener noreferrer"><b>💬 WhatsApp Grup</b><span>Gabung komunitas resmi</span></a>
              <a class="eb-feat" href="https://tiktok.com/@everlight_smp" target="_blank" rel="noopener noreferrer"><b>🎵 TikTok Official</b><span>@everlight_smp</span></a>
            </div>
          </div>
          <form class="eb-foot" id="ebForm">
            <input id="ebInput" type="text" placeholder="Tanya EverBot seputar fitur..." autocomplete="off">
            <button class="eb-send" type="submit">Kirim</button>
          </form>
        </div>
      </div>`;
    document.body.append(drawerWrap);
    syncThemeLabel();

    const burger = document.getElementById("elBurger");
    const drawer = document.getElementById("elDrawer");
    const backdrop = document.getElementById("elBackdrop");
    const ebOverlay = document.getElementById("ebOverlay");

    const closeDrawer = () => {
      drawer.classList.remove("open");
      backdrop.classList.remove("open");
      burger.classList.remove("open");
      burger.setAttribute("aria-expanded", "false");
    };
    burger.onclick = () => {
      const open = drawer.classList.toggle("open");
      backdrop.classList.toggle("open", open);
      burger.classList.toggle("open", open);
      burger.setAttribute("aria-expanded", String(open));
    };
    backdrop.onclick = closeDrawer;
    document.getElementById("elDrawerClose").onclick = closeDrawer;
    drawer.querySelectorAll("a").forEach(a => a.addEventListener("click", closeDrawer));
    document.getElementById("elThemeBtn").onclick = () => { toggleTheme(); closeDrawer(); };
    document.getElementById("elDrawerBot").onclick = () => { closeDrawer(); ebOverlay.hidden = false; };
    document.getElementById("ebFab").onclick = () => { ebOverlay.hidden = false; };
    document.getElementById("ebClose").onclick = () => { ebOverlay.hidden = true; };
    ebOverlay.onclick = e => { if (e.target === ebOverlay) ebOverlay.hidden = true; };
    ebOverlay.querySelectorAll(".eb-feat").forEach(a => a.addEventListener("click", () => { ebOverlay.hidden = true; }));

    const ebBody = document.getElementById("ebBody");
    const ebInput = document.getElementById("ebInput");
    document.getElementById("ebForm").onsubmit = e => {
      e.preventDefault();
      const q = ebInput.value.trim();
      if (!q) return;
      const u = document.createElement("div");
      u.className = "eb-bubble user";
      u.textContent = q;
      ebBody.appendChild(u);

      const low = q.toLowerCase();
      let ans = "Di Everlight ada fitur: <b>Beranda</b>, <b>Countdown Evermoon</b>, <b>Komunitas & WhatsApp</b>, <b>EverNews</b>, <b>Admin Panel (ber-password)</b>, <b>TikTok Official</b>, dan <b>Mode Gelap/Terang</b>. Semuanya ada di menu garis tiga (☰) kiri atas!";
      if (low.includes("admin") || low.includes("pw") || low.includes("password")) ans = "Admin Panel bisa dibuka lewat menu <b>garis tiga (☰) → Admin Panel</b> dan dilindungi password.";
      else if (low.includes("evernews") || low.includes("berita")) ans = "Buka <b>EverNews</b> di menu garis tiga (☰) kiri atas untuk membaca dan mencari berita komunitas.";
      else if (low.includes("evermoon") || low.includes("countdown")) ans = "Countdown Evermoon berakhir pada <b>15 Januari 2027 pukul 23.59 WIB</b>.";
      else if (low.includes("tiktok")) ans = "TikTok resmi Everlight: <b>@everlight_smp</b> (tautan ada di menu garis tiga).";
      else if (low.includes("wa") || low.includes("whatsapp")) ans = "Tautan grup WhatsApp resmi tersedia di Beranda dan di menu garis tiga (☰).";

      const b = document.createElement("div");
      b.className = "eb-bubble";
      b.innerHTML = ans;
      ebBody.appendChild(b);
      ebInput.value = "";
      ebBody.scrollTop = ebBody.scrollHeight;
    };
  });
})();
