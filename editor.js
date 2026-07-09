/* =========================================================
   editor.js — sections 3 (Mode Éditeur), 15, 15bis, 16
   ========================================================= */
if (!Store.get("editor_code_verified")) { window.location.href = "index.html"; }

const nav = document.querySelectorAll(".nav-item");
const views = {
  accueil: document.getElementById("view-accueil"),
  create: document.getElementById("view-create"),
  stats: document.getElementById("view-stats"),
  reglages: document.getElementById("view-reglages"),
};

function showView(name) {
  Object.values(views).forEach(v => v.style.display = "none");
  views[name].style.display = "block";
  nav.forEach(b => b.classList.toggle("active", b.dataset.view === name));
}
nav.forEach(b => b.addEventListener("click", () => showView(b.dataset.view)));

/* ---------- Chargement / synchronisation ---------- */
const syncBanner = document.getElementById("sync-banner");
let compositions = [];

async function loadCompositions() {
  const state = await fetchState();
  renderSyncBanner(syncBanner, state);
  compositions = state.compositions || [];
  renderList();
  renderStats();
}

function persistDemo() {
  if (isDemoMode()) Store.set("demo_compositions", compositions);
}

function renderList() {
  const el = document.getElementById("comp-list");
  if (!compositions.length) {
    el.innerHTML = `<div class="empty-state">Aucune composition créée.</div>`;
    return;
  }
  el.innerHTML = "";
  compositions.forEach(c => {
    const row = document.createElement("div");
    row.className = "comp-row";
    row.innerHTML = `
      <div>
        <div style="font-weight:600;">${escapeHtml(c.title)}</div>
        <div style="font-size:12px;color:var(--muted);">${c.questions.length} questions · ${Math.round(c.duration/60)} min</div>
      </div>
      <div style="display:flex;align-items:center;gap:10px;">
        <span class="comp-status ${c.status === 'active' ? 'active' : 'inactive'}">${c.status === 'active' ? 'Active' : 'Inactive'}</span>
        <button class="btn btn-outline" data-toggle="${c.compositionId}" style="width:auto;padding:8px 12px;background:var(--panel);color:var(--text);border:1px solid var(--panel-border);">
          ${c.status === 'active' ? 'Désactiver' : 'Publier'}
        </button>
      </div>
    `;
    el.appendChild(row);
  });
  el.querySelectorAll("[data-toggle]").forEach(btn => {
    btn.addEventListener("click", () => toggleComposition(btn.dataset.toggle));
  });
}

async function toggleComposition(id) {
  const comp = compositions.find(c => c.compositionId === id);
  if (!comp) return;
  const newStatus = comp.status === "active" ? "inactive" : "active";
  // Une seule composition active à la fois (cohérent avec §9bis : diffusion automatique)
  if (newStatus === "active") compositions.forEach(c => { if (c !== comp) c.status = "inactive"; });
  comp.status = newStatus;
  persistDemo();
  renderList();
  try {
    await postAction("set_composition_status", { compositionId: id, status: newStatus });
  } catch (e) { /* mis en file d'attente, sera synchronisé (section 9) */ }
}

/* ---------- Création ---------- */
document.getElementById("btn-create").addEventListener("click", () => showView("create"));
document.getElementById("btn-cancel-create").addEventListener("click", () => showView("accueil"));

document.getElementById("btn-save-create").addEventListener("click", async () => {
  const title = document.getElementById("new-title").value.trim();
  const description = document.getElementById("new-desc").value.trim();
  const duration = parseInt(document.getElementById("new-duration").value, 10) * 60;
  const timePerQuestion = parseInt(document.getElementById("new-tpq").value, 10) || 0;
  let questions;
  try {
    questions = JSON.parse(document.getElementById("new-questions").value);
    if (!Array.isArray(questions) || !questions.length) throw new Error("empty");
  } catch (e) {
    alert("Le champ Questions doit contenir un JSON valide (voir /json/sample-composition.json).");
    return;
  }
  if (!title) { alert("Le titre est obligatoire."); return; }

  const comp = {
    compositionId: "comp-" + Date.now().toString(36),
    title, description, duration, timePerQuestion,
    status: "inactive", questions,
  };
  compositions.push(comp);
  persistDemo();
  try { await postAction("create_composition", comp); } catch (e) {}
  renderList();
  showView("accueil");
});

/* ---------- Import / Export JSON (section 16) ---------- */
document.getElementById("btn-export").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(compositions, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `compositions-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

document.getElementById("btn-import").addEventListener("click", () => document.getElementById("file-import").click());
document.getElementById("file-import").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    const incoming = Array.isArray(data) ? data : [data];
    incoming.forEach(c => {
      if (!c.compositionId) c.compositionId = "comp-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      if (!c.status) c.status = "inactive";
      compositions.push(c);
    });
    persistDemo();
    try { await postAction("import_compositions", { compositions: incoming }); } catch (err) {}
    renderList();
    alert(`${incoming.length} composition(s) importée(s).`);
  } catch (err) {
    alert("Fichier JSON invalide.");
  }
  e.target.value = "";
});

/* ---------- Stats (section 15) — classement complet, dynamique ---------- */
async function renderStats() {
  const grid = document.getElementById("stats-grid");
  const rankingList = document.getElementById("ranking-list");
  const active = compositions.find(c => c.status === "active") || compositions[0];

  if (!active) {
    grid.innerHTML = "";
    rankingList.className = "empty-state";
    rankingList.textContent = "Aucune composition pour afficher des statistiques.";
    return;
  }

  let attempts;
  if (isDemoMode()) {
    attempts = collectDemoAttempts();
  } else {
    try {
      const res = await postAction("get_ranking", { compositionId: active.compositionId });
      attempts = (res && res.ranking) || [];
    } catch (e) {
      attempts = [];
    }
  }

  const total = attempts.length;
  const avg = total ? Math.round(attempts.reduce((s, a) => s + a.percentage, 0) / total) : 0;
  const best = total ? Math.max(...attempts.map(a => a.percentage)) : 0;
  const worst = total ? Math.min(...attempts.map(a => a.percentage)) : 0;
  grid.innerHTML = `
    <div class="stat-box"><div class="value">${total}</div><div class="label">Copies terminées</div></div>
    <div class="stat-box"><div class="value">${avg}%</div><div class="label">Moyenne générale</div></div>
    <div class="stat-box"><div class="value">${best}%</div><div class="label">Meilleure note</div></div>
    <div class="stat-box"><div class="value">${worst}%</div><div class="label">Plus faible note</div></div>
  `;

  if (!total) { rankingList.className = "empty-state"; rankingList.textContent = "Aucune tentative enregistrée."; return; }
  rankingList.className = "";
  const sorted = [...attempts].sort((a, b) => b.percentage - a.percentage || (a.timeUsed || 0) - (b.timeUsed || 0));
  const medals = ["🥇", "🥈", "🥉"];
  rankingList.innerHTML = sorted.map((a, i) => `
    <div class="comp-row"><div>${medals[i] || "#" + (i + 1)} — ${escapeHtml(a.name)}</div><div>${(a.percentage / 100 * 20).toFixed(2)}/20</div></div>
  `).join("");
}

/* Actualisation automatique du classement toutes les 20 s pendant que
   l'onglet Stats est ouvert (voir cahier des charges §15, note quotas Apps Script) */
setInterval(() => {
  if (views.stats.style.display !== "none" && !document.hidden) renderStats();
}, 20000);

function collectDemoAttempts() {
  // En mode démo, les résultats sont dispersés en localStorage (last_result_*)
  const results = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && key.startsWith("last_result_") && key !== "last_result_pointer") {
      const r = Store.get(key);
      if (r) results.push(r);
    }
  }
  return results;
}

/* ---------- Réglages ---------- */
document.getElementById("setting-telegram").value = Store.get("setting_telegram", "");
document.getElementById("setting-backend").value = CONFIG.APPS_SCRIPT_URL;
document.getElementById("btn-save-settings").addEventListener("click", () => {
  Store.set("setting_telegram", document.getElementById("setting-telegram").value.trim());
  alert("Réglages enregistrés. Pour changer l'URL backend de façon durable, éditez CONFIG.APPS_SCRIPT_URL dans js/app.js.");
});

function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, s => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[s]));
}

loadCompositions();
