/* =========================================================
   app.js — logique partagée (config, stockage, synchronisation)
   =========================================================
   IMPORTANT SÉCURITÉ (voir cahier des charges v1.2, section 9bis
   et section 12) :
   - En production, APPS_SCRIPT_URL doit pointer vers le
     déploiement Web App Apps Script (voir /backend/Code.gs).
   - Tant que APPS_SCRIPT_URL est vide, l'application tourne en
     MODE DÉMO : données lues depuis /json/*.json en local, codes
     et correction calculés dans le navigateur. Ce mode est
     PRATIQUE POUR DÉVELOPPER MAIS PAS SÉCURISÉ : ne pas l'utiliser
     pour un vrai examen (les bonnes réponses sont visibles dans
     le fichier JSON chargé par le navigateur).
   ========================================================= */

const CONFIG = {
  APPS_SCRIPT_URL: "https://script.google.com/macros/s/AKfycbxClFN_qr-VpuXu6l4m9iHCbXQzPdgikBC6OHdlnFuvefUrymu25vFDeczba3qaplHUog/exec",
  SYNC_RETRY_MS: 15000,
};

const Store = {
  get(key, fallback = null) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* quota / privacy mode */ }
  },
  remove(key) { try { localStorage.removeItem(key); } catch (e) {} },
};

function getDeviceId() {
  let id = Store.get("device_id");
  if (!id) {
    id = "dev-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
    Store.set("device_id", id);
  }
  return id;
}

function isDemoMode() {
  return !CONFIG.APPS_SCRIPT_URL;
}

function formatTime(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

/* ---------- Synchronisation avec le backend (section 9bis) ---------- */
// fetchState() renvoie : { compositions: [...], studentCode, editorCode, syncedAt, source }
async function fetchState() {
  if (isDemoMode()) {
    const local = await fetch("json/sample-composition.json").then(r => r.json()).catch(() => null);
    const editorList = Store.get("demo_compositions", local ? [local] : []);
    const state = {
      compositions: editorList,
      studentCode: "DEMO-" + new Date().toISOString().slice(0, 10).replace(/-/g, ""),
      editorCode: "EDIT-DEMO",
      syncedAt: new Date().toISOString(),
      source: "demo",
    };
    Store.set("last_state", state);
    return state;
  }
  try {
    const res = await fetch(`${CONFIG.APPS_SCRIPT_URL}?action=sync&device=${getDeviceId()}`);
    if (!res.ok) throw new Error("network");
    const state = await res.json();
    state.source = "network";
    Store.set("last_state", state);
    return state;
  } catch (e) {
    const cached = Store.get("last_state");
    if (cached) { cached.source = "cache"; return cached; }
    return { compositions: [], studentCode: null, editorCode: null, syncedAt: null, source: "empty" };
  }
}

/* ---------- File d'attente hors-ligne (section 9) ---------- */
function queueAction(action, payload) {
  const queue = Store.get("offline_queue", []);
  queue.push({ action, payload, queuedAt: new Date().toISOString() });
  Store.set("offline_queue", queue);
}

async function flushQueue() {
  if (isDemoMode()) return;
  const queue = Store.get("offline_queue", []);
  if (!queue.length) return;
  const remaining = [];
  for (const item of queue) {
    try {
      await postAction(item.action, item.payload, { skipQueue: true });
    } catch (e) {
      remaining.push(item);
    }
  }
  Store.set("offline_queue", remaining);
}

async function postAction(action, payload, opts = {}) {
  if (isDemoMode()) return { ok: true, demo: true };
  try {
    const res = await fetch(CONFIG.APPS_SCRIPT_URL, {
      method: "POST",
      // Content-Type volontairement "text/plain" : Apps Script ne gère pas les
      // requêtes CORS "preflight" (OPTIONS) déclenchées par "application/json".
      // Le corps reste du JSON valide, lu tel quel côté serveur (e.postData.contents).
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action, device: getDeviceId(), ...payload }),
    });
    if (!res.ok) throw new Error("network");
    return await res.json();
  } catch (e) {
    if (!opts.skipQueue) queueAction(action, payload);
    throw e;
  }
}

/* ---------- Bandeau d'état de synchronisation ---------- */
function renderSyncBanner(el, state) {
  if (!el) return;
  el.classList.remove("offline", "demo");
  if (state.source === "demo") {
    el.classList.add("demo");
    el.textContent = "🧪 Mode démo — données locales, non sécurisées (voir README backend).";
  } else if (state.source === "cache" || state.source === "empty") {
    el.classList.add("offline");
    el.textContent = state.syncedAt
      ? `📴 Hors-ligne — dernière synchronisation : ${new Date(state.syncedAt).toLocaleString("fr-FR")}`
      : "📴 Hors-ligne — aucune donnée synchronisée pour l'instant.";
  } else {
    el.textContent = `✅ Synchronisé à ${new Date(state.syncedAt).toLocaleTimeString("fr-FR")}`;
  }
}

/* ---------- PWA : enregistrement du Service Worker ---------- */
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("service-worker.js").catch(() => {});
  });
}

// Tentative de synchronisation de la file d'attente à intervalle régulier
window.addEventListener("online", flushQueue);
setInterval(flushQueue, CONFIG.SYNC_RETRY_MS);
