/* Everlight theme loader: runs in <head> before paint to prevent theme flash. */
(() => {
  const root = document.documentElement;
  root.classList.add("js");

  const media = typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-color-scheme: dark)")
    : null;

  const stored = () => {
    try {
      const v = localStorage.getItem("theme");
      return v === "dark" || v === "light" ? v : null;
    } catch {
      return null;
    }
  };

  const syncUi = (theme) => {
    const label = document.getElementById("elThemeLabel");
    if (label) label.textContent = theme === "dark" ? "☀️ Mode Terang" : "🌙 Mode Gelap";
    const btn = document.getElementById("elThemeBtn");
    if (btn) btn.setAttribute("aria-label", theme === "dark" ? "Ganti ke mode terang" : "Ganti ke mode gelap");
  };

  const apply = (theme, persist) => {
    const next = theme === "dark" ? "dark" : "light";
    root.dataset.theme = next;
    if (persist) {
      try { localStorage.setItem("theme", next); } catch { /* storage disabled */ }
    }
    syncUi(next);
  };

  const initial = stored();
  apply(initial || (media && media.matches ? "dark" : "light"), false);

  if (media && typeof media.addEventListener === "function") {
    media.addEventListener("change", (e) => {
      if (!stored()) apply(e.matches ? "dark" : "light", false);
    });
  }

  window.EverlightTheme = {
    toggle() {
      apply(root.dataset.theme === "dark" ? "light" : "dark", true);
    },
    sync() {
      apply(root.dataset.theme === "dark" ? "dark" : "light", false);
    }
  };
})();
