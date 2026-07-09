/* =========================================================
   result.js — sections 11, 12, 13, 14 du cahier des charges
   Design calqué sur la maquette fournie (SIGPS / Acode) :
   score en /20, grille de correction à cartes colorées avec
   options lettrées (A-, B-, C-...), classement en tableau.
   ========================================================= */
const root = document.getElementById("result-root");
const LETTERS = ["A", "B", "C", "D", "E", "F"];

function letterOption(options, index) {
  if (index === null || index === undefined || !options[index]) return "—";
  return `${LETTERS[index] || index + 1}- ${options[index]}`;
}

function noteSur20(percentage) {
  return (percentage / 100 * 20).toFixed(2);
}

async function render() {
  const compId = Store.get("last_result_pointer");
  const result = compId ? Store.get("last_result_" + compId) : null;
  if (!result) {
    root.innerHTML = `<div class="empty-state">Aucun résultat disponible. Terminez une composition pour voir votre score ici.</div>`;
    return;
  }

  root.innerHTML = `
    <div class="card">
      <div class="identity-meta" style="font-size:16px;">Étudiant : <b>${escapeHtml(result.name)}</b>.</div>
      <div class="score-hero" style="padding-top:6px;">
        <div class="score-label">Note finale enregistrée :</div>
        <div class="score-value">${noteSur20(result.percentage)}/20</div>
        <div class="score-sub">(${result.correctCount}/${result.total})</div>
      </div>
    </div>

    <div class="btn-row" style="margin-bottom:6px;">
      <button class="btn btn-primary" id="btn-pdf">📄 Télécharger le PDF</button>
      <button class="btn btn-outline" id="btn-telegram">💬 Groupe Telegram</button>
    </div>

    <div class="section-title"><span class="icon">📋</span><h2>Grille de Correction</h2></div>
    <div id="detail-list"></div>

    <div class="section-title">
      <span class="icon">🏆</span><h2>Classement Général</h2>
      <span id="rank-updated" style="margin-left:auto;font-size:11px;color:var(--muted);font-weight:400;"></span>
    </div>
    <div id="ranking-zone"></div>
  `;

  const detailList = document.getElementById("detail-list");
  result.detail.forEach((q, i) => {
    const card = document.createElement("div");
    card.className = "correction-card " + (q.isCorrect ? "correct" : "incorrect");
    card.innerHTML = `
      <div class="q-title">Q${i + 1} : ${escapeHtml(q.text)}</div>
      <div class="q-line ok">✔️ Réponse correcte : ${escapeHtml(letterOption(q.options, q.correctIndex))}</div>
      <div class="q-line ${q.isCorrect ? "ok" : "ko"}">${q.isCorrect ? "✔️" : "❌"} Votre choix : ${escapeHtml(letterOption(q.options, q.chosen))}</div>
    `;
    detailList.appendChild(card);
  });

  document.getElementById("btn-pdf").addEventListener("click", () => downloadPdf(result));
  document.getElementById("btn-telegram").addEventListener("click", () => {
    const state = Store.get("last_state");
    const link = (state && state.telegramGroupUrl) || Store.get("setting_telegram") || "https://t.me/";
    openLink(link);
  });

  renderRanking(result);
  startRankingPolling(result);
}

/* ---------- Classement dynamique : actualisation périodique ---------- */
const RANK_POLL_MS = 15000;
let rankPollHandle = null;

function startRankingPolling(result) {
  stopRankingPolling();
  rankPollHandle = setInterval(() => renderRanking(result), RANK_POLL_MS);
}
function stopRankingPolling() {
  if (rankPollHandle) clearInterval(rankPollHandle);
  rankPollHandle = null;
}
document.addEventListener("visibilitychange", () => {
  const compId = Store.get("last_result_pointer");
  const result = compId ? Store.get("last_result_" + compId) : null;
  if (!result) return;
  if (document.hidden) stopRankingPolling();
  else { renderRanking(result); startRankingPolling(result); }
});

function openLink(url) {
  // window.open() est bloqué ou échoue silencieusement dans certains
  // navigateurs embarqués (aperçu local, WebView restreinte). location.href
  // est plus fiable en repli. Dans un vrai navigateur (Chrome, Safari, PWA
  // installée), les deux fonctionnent normalement.
  const win = window.open(url, "_blank");
  if (!win) window.location.href = url;
}

/* ---------- Export PDF (section 13) ---------- */
function downloadPdf(result) {
  if (!window.jspdf) {
    alert("Le module PDF n'a pas pu se charger (pas de réseau ?). Réessayez avec une connexion active.");
    return;
  }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const marginX = 48;
  const pageHeight = doc.internal.pageSize.getHeight();
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = 56;

  function ensureSpace(lineHeight) {
    if (y + lineHeight > pageHeight - 48) { doc.addPage(); y = 56; }
  }
  function writeLine(text, opts = {}) {
    const size = opts.size || 11;
    const bold = opts.bold || false;
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    const maxWidth = pageWidth - marginX * 2;
    const lines = doc.splitTextToSize(text, maxWidth);
    lines.forEach((line) => {
      ensureSpace(size * 1.4);
      doc.text(line, marginX, y);
      y += size * 1.4;
    });
  }

  writeLine("SmartCompo — Résultat de composition", { size: 16, bold: true });
  y += 6;
  writeLine(`Étudiant : ${result.name}${result.class ? " — " + result.class : ""}`, { bold: true });
  writeLine(`Composition : ${result.compositionTitle || ""}`);
  writeLine(`Date : ${new Date(result.date).toLocaleString("fr-FR")}`);
  writeLine(`Note finale : ${noteSur20(result.percentage)}/20  (${result.correctCount}/${result.total} bonnes réponses)`, { bold: true });
  writeLine(`Temps utilisé : ${formatTime(result.timeUsed)}`);
  y += 10;

  writeLine("Grille de correction", { size: 13, bold: true });
  y += 4;
  result.detail.forEach((q, i) => {
    ensureSpace(20);
    writeLine(`Q${i + 1} : ${q.text}`, { bold: true });
    writeLine(`Réponse correcte : ${letterOption(q.options, q.correctIndex)}`);
    writeLine(`Votre choix : ${letterOption(q.options, q.chosen)}  ${q.isCorrect ? "(correct)" : "(incorrect)"}`);
    if (q.explanation) writeLine(`Explication : ${q.explanation}`);
    y += 8;
  });

  const safeName = (result.name || "etudiant").replace(/[^a-z0-9]+/gi, "_").toLowerCase();
  doc.save(`resultat-${safeName}.pdf`);
}

/* ---------- Classement général (section 14) ---------- */
async function renderRanking(result) {
  const zone = document.getElementById("ranking-zone");
  let attempts;
  if (isDemoMode()) {
    attempts = collectDemoAttempts();
  } else {
    try {
      const res = await postAction("get_ranking", { compositionId: result.compositionId });
      attempts = (res && res.ranking) || [];
    } catch (e) {
      attempts = [];
    }
  }

  if (!attempts.some(a => a.name === result.name)) {
    attempts = [...attempts, { name: result.name, percentage: result.percentage, timeUsed: result.timeUsed }];
  }

  if (!attempts.length) {
    zone.innerHTML = `<div class="rank-card">Aucune note.</div>`;
    const updatedEl = document.getElementById("rank-updated");
    if (updatedEl) updatedEl.textContent = `🔄 ${new Date().toLocaleTimeString("fr-FR")}`;
    return;
  }

  const sorted = [...attempts].sort((a, b) => b.percentage - a.percentage || (a.timeUsed || 0) - (b.timeUsed || 0));
  const medals = ["🥇", "🥈", "🥉"];
  const rowsHtml = sorted.map((a, i) => {
    const isMe = a.name === result.name;
    const rankDisplay = medals[i] || (i + 1);
    return `
      <tr class="${isMe ? "me" : ""}">
        <td class="rank-cell">${rankDisplay}</td>
        <td>${escapeHtml(a.name)}</td>
        <td class="note">${noteSur20(a.percentage)}/20</td>
      </tr>
    `;
  }).join("");

  zone.innerHTML = `
    <div class="rank-table-wrap">
      <table class="rank-table">
        <thead><tr><th>Rang</th><th>Nom étudiant</th><th class="note">Note /20</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  `;
  const updatedEl = document.getElementById("rank-updated");
  if (updatedEl) updatedEl.textContent = `🔄 ${new Date().toLocaleTimeString("fr-FR")}`;
}

function collectDemoAttempts() {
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

function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, s => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[s]));
}

render();
