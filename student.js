/* =========================================================
   student.js — flux de composition (sections 6, 7, 8, 9, 4bis)
   ========================================================= */
const GRACE_PERIOD_MS = 60 * 1000;

const els = {
  sync: document.getElementById("sync-banner"),
  stepIdentity: document.getElementById("step-identity"),
  stepExam: document.getElementById("step-exam"),
  stepResume: document.getElementById("step-resume"),
  name: document.getElementById("input-name"),
  klass: document.getElementById("input-class"),
  btnStart: document.getElementById("btn-start"),
  timerGlobal: document.getElementById("timer-global"),
  timerQuestion: document.getElementById("timer-question"),
  progressFill: document.getElementById("progress-fill"),
  qMeta: document.getElementById("question-meta"),
  qText: document.getElementById("question-text"),
  optionsList: document.getElementById("options-list"),
  btnPrev: document.getElementById("btn-prev"),
  btnNext: document.getElementById("btn-next"),
  resumeSeconds: document.getElementById("resume-seconds"),
  btnResume: document.getElementById("btn-resume"),
};

let state = null;      // { composition, attempt }
let tickHandle = null;
let hiddenAt = null;
let graceHandle = null;

function attemptKey(compId) { return `attempt_${compId}`; }

async function init() {
  if (!Store.get("student_code_verified")) { window.location.href = "index.html"; return; }
  const syncState = await fetchState();
  renderSyncBanner(els.sync, syncState);
  const active = (syncState.compositions || []).find(c => c.status === "active");
  if (!active) {
    els.stepIdentity.innerHTML = `<div class="empty-state">Aucune composition active pour le moment. Revenez plus tard.</div>`;
    return;
  }
  const existing = Store.get(attemptKey(active.compositionId));
  state = { composition: active, attempt: existing };

  if (existing && existing.status === "submitted") {
    window.location.href = "result.html";
    return;
  }
  if (existing && existing.status === "in_progress") {
    resumeOrPrompt();
    return;
  }
  els.btnStart.addEventListener("click", startAttempt);
}

function startAttempt() {
  const name = els.name.value.trim();
  const klass = els.klass.value.trim();
  if (!name || !klass) { alert("Merci de renseigner votre nom et votre classe."); return; }

  const now = Date.now();
  const attempt = {
    compositionId: state.composition.compositionId,
    name, class: klass,
    device: getDeviceId(),
    startedAt: now,
    endsAt: now + state.composition.duration * 1000,
    currentIndex: 0,
    answers: {},
    questionEndsAt: state.composition.timePerQuestion
      ? now + state.composition.timePerQuestion * 1000
      : null,
    status: "in_progress",
  };
  state.attempt = attempt;
  Store.set(attemptKey(attempt.compositionId), attempt);
  postAction("start_attempt", { compositionId: attempt.compositionId, name, class: klass }).catch(() => {});

  els.stepIdentity.style.display = "none";
  els.stepExam.style.display = "block";
  renderQuestion();
  startTimers();
}

function resumeOrPrompt() {
  els.stepIdentity.style.display = "none";
  els.stepExam.style.display = "block";
  renderQuestion();
  startTimers();
}

function currentQuestion() {
  return state.composition.questions[state.attempt.currentIndex];
}

function renderQuestion() {
  const q = currentQuestion();
  const total = state.composition.questions.length;
  els.qMeta.textContent = `Question ${state.attempt.currentIndex + 1}/${total}`;
  els.qText.textContent = q.text;
  els.progressFill.style.width = `${Math.round(((state.attempt.currentIndex) / total) * 100)}%`;
  els.optionsList.innerHTML = "";
  q.options.forEach((opt, i) => {
    const btn = document.createElement("button");
    btn.className = "option" + (state.attempt.answers[q.id] === i ? " selected" : "");
    btn.textContent = opt;
    btn.addEventListener("click", () => selectAnswer(q.id, i));
    els.optionsList.appendChild(btn);
  });
  els.btnPrev.disabled = state.attempt.currentIndex === 0;
}

function selectAnswer(qid, index) {
  state.attempt.answers[qid] = index;
  persist();
  renderQuestion();
}

function persist() {
  Store.set(attemptKey(state.attempt.compositionId), state.attempt);
}

function goNext() {
  const total = state.composition.questions.length;
  if (state.attempt.currentIndex < total - 1) {
    state.attempt.currentIndex++;
    if (state.composition.timePerQuestion) {
      state.attempt.questionEndsAt = Date.now() + state.composition.timePerQuestion * 1000;
    }
    persist();
    renderQuestion();
  } else {
    submitAttempt();
  }
}
function goPrev() {
  if (state.attempt.currentIndex > 0) {
    state.attempt.currentIndex--;
    persist();
    renderQuestion();
  }
}
els.btnNext.addEventListener("click", goNext);
els.btnPrev.addEventListener("click", goPrev);

function startTimers() {
  clearInterval(tickHandle);
  tickHandle = setInterval(tick, 1000);
  tick();
}

function tick() {
  const now = Date.now();
  const globalRemaining = (state.attempt.endsAt - now) / 1000;
  els.timerGlobal.textContent = formatTime(globalRemaining);
  setTimerClass(els.timerGlobal, globalRemaining);
  if (globalRemaining <= 0) { submitAttempt(); return; }

  if (state.composition.timePerQuestion) {
    const qRemaining = (state.attempt.questionEndsAt - now) / 1000;
    els.timerQuestion.style.display = "inline-flex";
    els.timerQuestion.textContent = "Q " + formatTime(qRemaining);
    setTimerClass(els.timerQuestion, qRemaining);
    if (qRemaining <= 0) goNext();
  } else {
    els.timerQuestion.style.display = "none";
  }
}

function setTimerClass(el, remaining) {
  el.classList.remove("warn", "danger");
  if (remaining <= 10) el.classList.add("danger");
  else if (remaining <= 30) el.classList.add("warn");
}

/* ---------- Gestion des interruptions (section 8) ---------- */
document.addEventListener("visibilitychange", () => {
  if (!state || !state.attempt || state.attempt.status !== "in_progress") return;
  if (document.hidden) {
    hiddenAt = Date.now();
    Store.set("hidden_at_" + state.attempt.compositionId, hiddenAt);
  } else {
    checkGraceOnReturn();
  }
});

function checkGraceOnReturn() {
  const key = "hidden_at_" + state.attempt.compositionId;
  const storedHiddenAt = Store.get(key);
  if (!storedHiddenAt) return;
  const elapsed = Date.now() - storedHiddenAt;
  Store.remove(key);
  if (elapsed > GRACE_PERIOD_MS) {
    submitAttempt();
  }
  // sinon : reprise normale silencieuse, les timers ont continué de tourner
}

window.addEventListener("beforeunload", () => {
  if (state && state.attempt && state.attempt.status === "in_progress") {
    Store.set("hidden_at_" + state.attempt.compositionId, Date.now());
  }
});

/* ---------- Soumission et correction (section 12) ---------- */
async function submitAttempt() {
  if (!state.attempt || state.attempt.status !== "in_progress") return;
  clearInterval(tickHandle);
  state.attempt.status = "submitted";
  state.attempt.finishedAt = Date.now();
  state.attempt.timeUsed = Math.round((state.attempt.finishedAt - state.attempt.startedAt) / 1000);
  persist();

  let result;
  try {
    result = await postAction("submit_attempt", {
      compositionId: state.attempt.compositionId,
      name: state.attempt.name,
      class: state.attempt.class,
      answers: state.attempt.answers,
      timeUsed: state.attempt.timeUsed,
    });
  } catch (e) {
    result = null; // sera mis en file d'attente ; correction locale de secours ci-dessous
  }

  if (!result || result.demo) {
    // NOTE SÉCURITÉ : correction locale utilisée uniquement en mode démo /
    // hors-ligne temporaire. En production, le corrigé officiel vient
    // toujours du serveur (voir cahier des charges §12).
    result = correctLocally();
  }
  Store.set("last_result_" + state.attempt.compositionId, result);
  Store.set("last_result_pointer", state.attempt.compositionId);
  window.location.href = "result.html";
}

function correctLocally() {
  const questions = state.composition.questions;
  let correctCount = 0;
  const detail = questions.map(q => {
    const chosen = state.attempt.answers[q.id];
    const isCorrect = chosen === q.correctIndex;
    if (isCorrect) correctCount++;
    return {
      id: q.id, text: q.text, options: q.options,
      chosen, correctIndex: q.correctIndex, isCorrect,
      explanation: q.explanation,
    };
  });
  const total = questions.length;
  return {
    compositionId: state.attempt.compositionId,
    name: state.attempt.name, class: state.attempt.class,
    compositionTitle: state.composition.title,
    score: correctCount, total,
    percentage: Math.round((correctCount / total) * 100),
    correctCount, incorrectCount: total - correctCount,
    timeUsed: state.attempt.timeUsed,
    rank: null,
    detail,
    date: new Date().toISOString(),
  };
}

init();
