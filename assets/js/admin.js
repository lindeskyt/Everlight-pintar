const ADMIN_PW = 'Everlight jaya';
const CATS = ['Announcement','Server Update','Community','Event','Maintenance','Development','Other'];
const DRAFT_KEY = 'everlight_gh_articles_draft';
const GH_CFG_KEY = 'everlight_gh_cfg';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtDate = d => d ? new Date(d).toLocaleString('id-ID', {dateStyle:'medium', timeStyle:'short'}) : '';
const clean = h => window.DOMPurify
  ? DOMPurify.sanitize(h, {ALLOWED_TAGS:['h2','h3','p','div','br','b','strong','i','em','ul','ol','li','a','img','figure','figcaption'], ALLOWED_ATTR:['href','src','alt']})
  : h;

let all = [], cur = null, coverData = '';
CATS.forEach(c => category.add(new Option(c, c)));
const show = el => [login, dash, edit].forEach(x => x.hidden = x !== el);
const isUnlocked = () => { try { return sessionStorage.getItem('everlight_admin_unlocked') === '1'; } catch { return false; } };
const setUnlocked = v => { try { v ? sessionStorage.setItem('everlight_admin_unlocked', '1') : sessionStorage.removeItem('everlight_admin_unlocked'); } catch {} };

function saveLocal() {
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify(all)); } catch {}
}

function getGhCfg() {
  try {
    return JSON.parse(localStorage.getItem(GH_CFG_KEY) || '{}');
  } catch {
    return {};
  }
}

function loadGhCfg() {
  const cfg = getGhCfg();
  if (cfg.repo) ghRepo.value = cfg.repo;
  if (cfg.branch) ghBranch.value = cfg.branch;
  if (cfg.token) ghToken.value = cfg.token;
}

async function loadArticles() {
  try {
    const cached = localStorage.getItem(DRAFT_KEY);
    if (cached) {
      all = JSON.parse(cached);
      renderRows();
      return;
    }
  } catch {}
  try {
    const res = await fetch('/data/articles.json?v=' + Date.now(), { cache: 'no-store' });
    all = res.ok ? await res.json() : [];
  } catch {
    all = [];
  }
  renderRows();
}

function renderRows() {
  const pub = all.filter(a => a.status === 'published').length;
  stats.textContent = `Total ${all.length} · Terbit ${pub} · Draft ${all.length - pub}`;
  rows.innerHTML = all.map(a => `
    <div class="card">
      <b>${esc(a.title)}</b>
      <div class="meta">${a.status === 'published' ? 'Terbit' : 'Draft'} · ${esc(a.category)} · diubah ${fmtDate(a.updated_at)}</div>
      <div class="row">
        <button type="button" data-id="${esc(a.id)}" data-act="edit">Edit</button>
        <button type="button" data-id="${esc(a.id)}" data-act="toggle">${a.status === 'published' ? 'Jadikan Draft' : 'Publikasikan'}</button>
        <button type="button" data-id="${esc(a.id)}" data-act="del">Hapus</button>
      </div>
    </div>`).join('') || '<p>Belum ada artikel.</p>';
  show(dash);
}

function openEditor(a) {
  cur = a;
  edit.reset();
  title.value = a?.title || '';
  summary.value = a?.summary || '';
  category.value = a?.category || CATS[0];
  coverUrl.value = (a?.cover_url && !a.cover_url.startsWith('data:')) ? a.cover_url : '';
  coverData = a?.cover_url || '';
  editor.innerHTML = clean(a?.content || '<p>Tulis berita di sini...</p>');
  preview.src = coverData || '';
  preview.hidden = !coverData;
  msg.textContent = '';
  show(edit);
}

async function pushToGitHub(silentIfNoCfg = false) {
  const repo = (ghRepo.value || getGhCfg().repo || '').trim();
  const branch = (ghBranch.value || getGhCfg().branch || 'main').trim();
  const token = (ghToken.value || getGhCfg().token || '').trim();
  if (!repo || !token) {
    if (!silentIfNoCfg) {
      msg.textContent = 'Isi "username/nama-repo" dan GitHub Token di Pengaturan GitHub (cukup sekali!), atau klik Download articles.json.';
    } else {
      msg.textContent = 'Tersimpan lokal. Isi Pengaturan GitHub sekali agar tombol Publikasikan langsung tayang otomatis!';
    }
    return false;
  }
  msg.textContent = 'Mempublikasikan ke GitHub...';
  const apiUrl = `https://api.github.com/repos/${repo}/contents/data/articles.json`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json'
  };
  try {
    let sha = undefined;
    const getRes = await fetch(apiUrl + `?ref=${encodeURIComponent(branch)}`, { headers });
    if (getRes.ok) {
      const existing = await getRes.json();
      sha = existing.sha;
    }
    const contentB64 = btoa(unescape(encodeURIComponent(JSON.stringify(all, null, 2))));
    const putRes = await fetch(apiUrl, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        message: 'Auto-publish EverNews via Admin Panel',
        content: contentB64,
        branch,
        ...(sha ? { sha } : {})
      })
    });
    if (!putRes.ok) {
      const err = await putRes.json().catch(() => ({}));
      throw new Error(err.message || ('HTTP ' + putRes.status));
    }
    msg.textContent = 'Berhasil dipublikasikan! Vercel memperbarui web (~30 detik), lalu semua orang langsung bisa lihat.';
    return true;
  } catch (e) {
    msg.textContent = 'Gagal kirim ke GitHub: ' + e.message;
    return false;
  }
}

cover.onchange = () => {
  const f = cover.files[0];
  if (!f) return;
  if (f.size > 1500000) {
    msg.textContent = 'Disarankan ukuran gambar di bawah 1.5 MB agar JSON ringan.';
  }
  const r = new FileReader();
  r.onload = () => {
    coverData = String(r.result);
    preview.src = coverData;
    preview.hidden = false;
  };
  r.readAsDataURL(f);
};

coverUrl.oninput = () => {
  const u = coverUrl.value.trim();
  if (/^https?:\/\//i.test(u)) {
    coverData = u;
    preview.src = u;
    preview.hidden = false;
  }
};

login.onsubmit = e => {
  e.preventDefault();
  if (pass.value === ADMIN_PW) {
    setUnlocked(true);
    login.reset();
    msg.textContent = 'Login berhasil.';
    loadGhCfg();
    loadArticles();
  } else {
    msg.textContent = 'Password salah.';
  }
};

logout.onclick = () => { setUnlocked(false); msg.textContent = ''; show(login); };
newBtn.onclick = () => openEditor(null);
back.onclick = () => { msg.textContent = ''; renderRows(); };

saveGhCfg.onclick = () => {
  const cfg = { repo: ghRepo.value.trim(), branch: ghBranch.value.trim() || 'main', token: ghToken.value.trim() };
  try { localStorage.setItem(GH_CFG_KEY, JSON.stringify(cfg)); } catch {}
  msg.textContent = 'Pengaturan GitHub disimpan! Sekarang tiap klik Publikasikan akan langsung tayang otomatis.';
};

dlJsonBtn.onclick = () => {
  const blob = new Blob([JSON.stringify(all, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'articles.json';
  a.click();
  msg.textContent = 'File articles.json diunduh. Upload ke folder data/ di GitHub lalu Commit agar live di Vercel!';
};

pushGhBtn.onclick = () => pushToGitHub(false);

rows.onclick = async e => {
  const { id, act } = e.target.dataset;
  if (!act) return;
  const a = all.find(x => x.id === id);
  if (!a) return;
  if (act === 'edit') return openEditor(a);
  if (act === 'del' && !confirm(`Hapus "${a.title}"?`)) return;
  if (act === 'del') {
    all = all.filter(x => x.id !== id);
  } else {
    a.status = a.status === 'published' ? 'draft' : 'published';
    a.updated_at = new Date().toISOString();
    if (a.status === 'published' && !a.published_at) a.published_at = a.updated_at;
  }
  saveLocal();
  renderRows();
  await pushToGitHub(true);
};

edit.querySelectorAll('[data-cmd]').forEach(b => {
  b.onmousedown = e => e.preventDefault();
  b.onclick = () => {
    editor.focus();
    const c = b.dataset.cmd;
    if (c === 'h2' || c === 'p') document.execCommand('formatBlock', false, c);
    else if (c === 'createLink') {
      const u = prompt('Alamat link (https://…)');
      if (/^https?:\/\//.test(u || '')) document.execCommand(c, false, u);
    } else document.execCommand(c);
  };
});

edit.onsubmit = async e => {
  e.preventDefault();
  if (!editor.textContent.trim()) {
    msg.textContent = 'Isi artikel masih kosong.';
    return;
  }
  const now = new Date().toISOString();
  const status = e.submitter?.value || 'draft';
  const row = {
    title: title.value.trim(),
    summary: summary.value.trim(),
    category: category.value,
    content: clean(editor.innerHTML),
    cover_url: coverData || coverUrl.value.trim(),
    status,
    author_name: 'Admin Everlight',
    updated_at: now
  };
  if (cur) {
    const idx = all.findIndex(x => x.id === cur.id);
    if (idx >= 0) all[idx] = { ...all[idx], ...row, published_at: status === 'published' ? (all[idx].published_at || now) : all[idx].published_at };
  } else {
    const slug = (row.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'berita') + '-' + Date.now().toString(36);
    all.unshift({ id: slug, slug, published_at: status === 'published' ? now : null, ...row });
  }
  saveLocal();
  renderRows();
  await pushToGitHub(true);
};

if (isUnlocked()) {
  loadGhCfg();
  loadArticles();
} else {
  show(login);
}
