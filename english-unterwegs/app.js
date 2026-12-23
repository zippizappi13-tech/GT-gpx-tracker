"use strict";
/* English unterwegs – Lernlogik, Punkte, Tests. Fortschritt nur lokal im Browser. */
const STORE_KEY = "english-unterwegs-v1";
const DAILY_GOAL = 30;
const POINTS = { listen: 2, known: 5, correct: 10, goalBonus: 10 };

const ALL = [];
TOPICS.forEach(t => t.sentences.forEach((s, i) => ALL.push({
  id: t.id + "-" + i, topicId: t.id, topicTitle: t.title, de: s[0], en: s[1], pron: s[2]
})));

function todayKey(d) {
  d = d || new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return Object.assign(defaultState(), JSON.parse(raw));
  } catch (e) { /* privater Modus o.ä. */ }
  return defaultState();
}
function defaultState() {
  return { points: 0, known: {}, listened: {}, days: {}, goalBonusDays: {}, testsDone: 0, correctTotal: 0, answeredTotal: 0, sound: true, seenBadges: null };
}
let state = loadState();
function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {} }

function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg; el.classList.add("show");
  clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove("show"), 2600);
}
/* ---------- Feiern wie bei Duolingo ---------- */
const PRAISE = ["Great job!", "Well done!", "Excellent!", "Perfect!", "Wonderful!", "Keep going!"];
const reducedMotion = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let lastBigCelebration = 0;
function jubelSound(big) {
  if (state.sound === false) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    jubelSound.ctx = jubelSound.ctx || new AC();
    const ctx = jubelSound.ctx;
    if (ctx.state === "suspended") ctx.resume();
    const notes = big ? [523.25, 659.25, 783.99, 1046.5] : [659.25, 783.99];
    notes.forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine"; o.frequency.value = f;
      const t = ctx.currentTime + i * 0.11;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.4);
    });
  } catch (e) { /* kein Ton, kein Problem */ }
}
function confetti(big) {
  if (reducedMotion()) return;
  const box = document.createElement("div");
  box.className = "confetti-box"; box.setAttribute("aria-hidden", "true");
  const colors = ["#1d5c4d", "#c98a1b", "#e4572e", "#2e86ab", "#f2c14e", "#7fb069"];
  const n = big ? 130 : 42;
  for (let i = 0; i < n; i++) {
    const p = document.createElement("i");
    p.style.left = Math.random() * 100 + "%";
    p.style.background = colors[i % colors.length];
    p.style.animationDelay = (Math.random() * 0.35) + "s";
    p.style.animationDuration = (1.6 + Math.random() * 1.4) + "s";
    p.style.transform = "rotate(" + Math.random() * 360 + "deg)";
    if (i % 3 === 0) p.style.borderRadius = "50%";
    box.appendChild(p);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 3800);
}
function celebrate(big, msg) {
  if (big) lastBigCelebration = Date.now();
  confetti(big);
  jubelSound(big);
  if (msg) {
    const b = document.createElement("div");
    b.className = "celebrate-banner" + (big ? " big" : "");
    b.setAttribute("role", "status");
    b.textContent = msg;
    document.body.appendChild(b);
    requestAnimationFrame(() => b.classList.add("show"));
    setTimeout(() => { b.classList.remove("show"); setTimeout(() => b.remove(), 400); }, big ? 3400 : 2200);
  }
  const pill = document.getElementById("pointsPill");
  if (pill) { pill.classList.remove("pulse"); void pill.offsetWidth; pill.classList.add("pulse"); }
}
function checkNewBadges() {
  const got = badges().filter(b => b.got).map(b => b.name);
  if (!Array.isArray(state.seenBadges)) { state.seenBadges = got; save(); return; }
  const fresh = got.filter(n => !state.seenBadges.includes(n));
  if (fresh.length) {
    state.seenBadges = got; save();
    const b = badges().find(x => x.name === fresh[0]);
    setTimeout(() => celebrate(true, b.ic + " Neues Abzeichen: " + b.name + "!"), 450);
  }
}
function award(n, reason) {
  if (!n) return;
  const prevPoints = state.points, prevLevel = level().cur.name;
  state.points += n;
  const day = todayKey();
  state.days[day] = (state.days[day] || 0) + n;
  save(); updatePill(prevPoints);
  toast("⭐ +" + n + " Punkte" + (reason ? " – " + reason : ""));
  const newLevel = level().cur.name;
  if (newLevel !== prevLevel) {
    setTimeout(() => celebrate(true, "🧭 Neue Etappe: " + newLevel + "!"), 350);
  }
  checkNewBadges();
  if (state.days[day] >= DAILY_GOAL && !state.goalBonusDays[day]) {
    state.goalBonusDays[day] = true; save();
    setTimeout(() => {
      celebrate(true, "🎉 Tagesziel geschafft! Great job!");
      award(POINTS.goalBonus, "Tagesziel-Bonus");
    }, 800);
  }
}
function updatePill(from) {
  const el = document.getElementById("pointsPill");
  const target = state.points;
  if (typeof from !== "number" || from === target || reducedMotion()) {
    el.textContent = "⭐ " + target + " Punkte"; return;
  }
  const t0 = performance.now(), dur = 650;
  const step = (t) => {
    const k = Math.min(1, (t - t0) / dur);
    el.textContent = "⭐ " + Math.round(from + (target - from) * k) + " Punkte";
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function streak() {
  let count = 0; const d = new Date();
  if (!state.days[todayKey(d)]) d.setDate(d.getDate() - 1); // heute noch nichts: Serie von gestern zählt noch
  while (state.days[todayKey(d)]) { count++; d.setDate(d.getDate() - 1); }
  return count;
}
function level() {
  let cur = LEVELS[0], next = null;
  for (let i = 0; i < LEVELS.length; i++) {
    if (state.points >= LEVELS[i].points) { cur = LEVELS[i]; next = LEVELS[i + 1] || null; }
  }
  return { cur, next };
}
function sentenceOfDay() {
  const now = new Date();
  const dayNum = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 86400000);
  return ALL[dayNum % ALL.length];
}
function motivationOfDay() {
  const now = new Date();
  const dayNum = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 86400000);
  return MOTIVATION[dayNum % MOTIVATION.length];
}

/* ---------- Sprache ---------- */
/* Natürliche Stimme: MP3 je Satz, themenweise in audio/<thema>.js (Base64),
   wird beim ersten Anhören geladen und danach vom Service Worker gecacht.
   Fallback: Browser-Stimme (speechSynthesis). */
const audioLoads = {};
let currentAudio = null;
function loadTopicAudio(topicId) {
  if (window.__ENG_AUDIO && Object.keys(window.__ENG_AUDIO).some(k => k.startsWith(topicId + "-"))) {
    return Promise.resolve(true);
  }
  if (!audioLoads[topicId]) {
    audioLoads[topicId] = new Promise(resolve => {
      const sc = document.createElement("script");
      sc.src = "audio/" + topicId + ".js";
      sc.onload = () => resolve(true);
      sc.onerror = () => { delete audioLoads[topicId]; resolve(false); };
      document.head.appendChild(sc);
    });
  }
  return audioLoads[topicId];
}
function speakSentence(sentence, slow) {
  loadTopicAudio(sentence.topicId).then(ok => {
    const src = ok && window.__ENG_AUDIO && window.__ENG_AUDIO[sentence.id];
    if (!src) { speak(sentence.en, slow); return; }
    try {
      if (currentAudio) { currentAudio.pause(); }
      if ("speechSynthesis" in window) speechSynthesis.cancel();
      currentAudio = new Audio(src);
      currentAudio.playbackRate = slow ? 0.72 : 1;
      if ("preservesPitch" in currentAudio) currentAudio.preservesPitch = true;
      const p = currentAudio.play();
      if (p && p.catch) p.catch(() => speak(sentence.en, slow));
    } catch (e) { speak(sentence.en, slow); }
  });
}
function speak(text, slow) {
  try {
    const u = new SpeechSynthesisUtterance(text.replace(/…/g, ""));
    u.lang = "en-GB"; u.rate = slow ? 0.62 : 0.88;
    const voices = speechSynthesis.getVoices();
    const v = voices.find(x => x.lang && x.lang.toLowerCase().startsWith("en-gb")) ||
              voices.find(x => x.lang && x.lang.toLowerCase().startsWith("en"));
    if (v) u.voice = v;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  } catch (e) { toast("Ton geht auf diesem Gerät leider nicht."); }
}
if ("speechSynthesis" in window) speechSynthesis.getVoices();

function listen(sentence, slow) {
  speakSentence(sentence, slow);
  const key = sentence.id + "@" + todayKey();
  if (!state.listened[key]) {
    state.listened[key] = true; save();
    award(POINTS.listen, "gut zugehört");
  }
}

/* ---------- Hilfen ---------- */
const app = document.getElementById("app");
function esc(s) { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function topicById(id) { return TOPICS.find(t => t.id === id); }
function topicProgress(t) {
  const total = t.sentences.length;
  const done = t.sentences.filter((s, i) => state.known[t.id + "-" + i]).length;
  return { done, total, pct: Math.round(done / total * 100) };
}
function setNav(name) {
  document.querySelectorAll(".bottomnav button").forEach(b => b.classList.toggle("active", b.dataset.nav === name));
  window.scrollTo(0, 0);
}
document.querySelectorAll(".bottomnav button").forEach(b => {
  b.addEventListener("click", () => {
    const n = b.dataset.nav;
    if (n === "home") viewHome();
    else if (n === "topics") viewTopics();
    else if (n === "test") viewTestChoice();
    else viewSuccess();
  });
});

function sentenceCard(s) {
  const known = !!state.known[s.id];
  return `<div class="sentence ${known ? "known" : ""}" id="card-${s.id}">
    <p class="de">${esc(s.de)}</p>
    <p class="en">${esc(s.en)}</p>
    <p class="pron">🗣️ Sprich: „${esc(s.pron)}“</p>
    <div class="btn-row">
      <button type="button" class="btn small" data-listen="${s.id}">🔊 Anhören</button>
      <button type="button" class="btn small secondary" data-slow="${s.id}">🐢 Langsam</button>
    </div>
    <button type="button" class="btn known-btn ${known ? "on" : ""}" data-known="${s.id}">
      ${known ? "✓ Kann ich schon" : "Kann ich – als gelernt markieren (+5 Punkte)"}
    </button>
  </div>`;
}
function wireSentenceCards(root) {
  root.querySelectorAll("[data-listen]").forEach(b => b.addEventListener("click", () =>
    listen(ALL.find(s => s.id === b.dataset.listen), false)));
  root.querySelectorAll("[data-slow]").forEach(b => b.addEventListener("click", () =>
    listen(ALL.find(s => s.id === b.dataset.slow), true)));
  root.querySelectorAll("[data-known]").forEach(b => b.addEventListener("click", () => {
    const id = b.dataset.known;
    if (state.known[id]) { delete state.known[id]; save(); }
    else { state.known[id] = true; save(); award(POINTS.known, "Satz gelernt"); }
    const card = document.getElementById("card-" + id);
    if (card) { const s = ALL.find(x => x.id === id); card.outerHTML = sentenceCard(s);
      const fresh = document.getElementById("card-" + id); if (fresh) wireSentenceCards(fresh); }
    const prog = document.getElementById("topicProgress");
    if (prog && currentTopic) {
      const p = topicProgress(currentTopic);
      prog.innerHTML = progressHtml(p);
    }
  }));
}
function progressHtml(p) {
  return `<div class="bar"><i style="width:${p.pct}%"></i></div>
          <p style="margin:4px 0">${p.done} von ${p.total} Sätzen gelernt (${p.pct}&nbsp;%)</p>`;
}

/* ---------- Ansichten ---------- */
let currentTopic = null;

function viewHome() {
  setNav("home"); currentTopic = null;
  const dayPts = state.days[todayKey()] || 0;
  const pct = Math.min(100, Math.round(dayPts / DAILY_GOAL * 100));
  const circ = 2 * Math.PI * 44;
  const lv = level(); const sod = sentenceOfDay();
  const knownCount = Object.keys(state.known).length;
  app.innerHTML = `
    <h1>Guten Tag! 👋</h1>
    <p class="lead">Englisch lernen in kleinen Schritten – für Reisen, Pferde, Radfahren und den VW-Bus.</p>
    <div class="card goal-row">
      <svg class="ring" viewBox="0 0 104 104" role="img" aria-label="Tagesziel ${dayPts} von ${DAILY_GOAL} Punkten">
        <circle cx="52" cy="52" r="44" fill="none" stroke="#e3f0ea" stroke-width="12"/>
        <circle cx="52" cy="52" r="44" fill="none" stroke="#1d5c4d" stroke-width="12" stroke-linecap="round"
          stroke-dasharray="${circ}" stroke-dashoffset="${circ * (1 - pct / 100)}" transform="rotate(-90 52 52)"/>
        <text x="52" y="50" text-anchor="middle">${dayPts}/${DAILY_GOAL}</text>
        <text x="52" y="70" text-anchor="middle" style="font-size:13px;font-weight:400">Punkte heute</text>
      </svg>
      <div class="goal-info">
        <div class="big">${dayPts >= DAILY_GOAL ? "🎉 Tagesziel geschafft!" : "Ihr Tagesziel: " + DAILY_GOAL + " Punkte"}</div>
        <p style="margin:6px 0">Noch ${Math.max(0, DAILY_GOAL - dayPts)} Punkte – ein kleiner Test reicht schon.</p>
        <p style="margin:6px 0"><strong>${esc(lv.cur.name)}</strong>${lv.next ? " · noch " + (lv.next.points - state.points) + " Punkte bis zur nächsten Etappe" : ""}</p>
      </div>
    </div>
    <div class="stat-row">
      <div class="stat"><div class="num">⭐ ${state.points}</div><div class="lbl">Punkte gesamt</div></div>
      <div class="stat"><div class="num">🔥 ${streak()}</div><div class="lbl">Tage in Folge</div></div>
      <div class="stat"><div class="num">✓ ${knownCount}</div><div class="lbl">Sätze gelernt</div></div>
    </div>
    <div class="card"><p class="motivation">„${esc(motivationOfDay())}“</p></div>
    <button type="button" class="btn" id="goLearn">📖 Sätze lernen</button>
    <button type="button" class="btn gold" id="goTest">✏️ Kleinen Test machen (+10 Punkte je Antwort)</button>
    <h2>🌞 Satz des Tages</h2>
    <p class="lead">Aus dem Thema „${esc(sod.topicTitle)}“ – einfach anhören und nachsprechen.</p>
    ${sentenceCard(sod)}
    <h2>Themen</h2>
    <div class="topic-grid">${TOPICS.map(topicCardHtml).join("")}</div>
    ${helpHtml()}`;
  wireSentenceCards(app); wireTopicCards();
  document.getElementById("goLearn").addEventListener("click", viewTopics);
  document.getElementById("goTest").addEventListener("click", viewTestChoice);
}
function topicCardHtml(t) {
  const p = topicProgress(t);
  return `<button type="button" class="topic-card" data-topic="${t.id}">
    <span class="ic" aria-hidden="true">${t.icon}</span>
    <span class="tt"><strong>${esc(t.title)}</strong>
    <small>${p.done} von ${p.total} Sätzen gelernt${p.done === p.total ? " · ✓ fertig" : ""}</small>
    <span class="bar" style="display:block"><i style="width:${p.pct}%"></i></span></span>
    <span class="arrow" aria-hidden="true">›</span></button>`;
}
function wireTopicCards() {
  app.querySelectorAll("[data-topic]").forEach(b => b.addEventListener("click", () => viewTopic(b.dataset.topic)));
}
function helpHtml() {
  return `<div class="card help">
    <h2 style="margin-top:0">📱 Als App auf den Startbildschirm</h2>
    <p>Dann öffnen Sie die Seite wie eine App – auch ohne Internet.</p>
    <p><strong>iPhone &amp; iPad (Safari):</strong></p>
    <ol><li>Unten auf „Teilen“ tippen (Quadrat mit Pfeil nach oben).</li>
    <li>„Zum Home-Bildschirm“ wählen.</li><li>Oben rechts „Hinzufügen“ tippen.</li></ol>
    <p><strong>Android-Handy (Chrome):</strong></p>
    <ol><li>Oben rechts auf die drei Punkte ⋮ tippen.</li>
    <li>„Zum Startbildschirm hinzufügen“ bzw. „App installieren“ wählen.</li></ol>
    <p>Ihre Punkte werden automatisch auf diesem Gerät gespeichert – ganz ohne Anmeldung.</p>
  </div>`;
}

function viewTopics() {
  setNav("topics"); currentTopic = null;
  app.innerHTML = `<h1>📖 Was möchten Sie lernen?</h1>
    <p class="lead">Tippen Sie auf ein Thema. Jeder Satz hat einen Anhören-Knopf.</p>
    <div class="topic-grid">${TOPICS.map(topicCardHtml).join("")}</div>`;
  wireTopicCards();
}

function viewTopic(id) {
  setNav("topics");
  const t = topicById(id); currentTopic = t;
  const sentences = ALL.filter(s => s.topicId === id);
  app.innerHTML = `
    <button type="button" class="back-btn" id="back">← Zurück zu den Themen</button>
    <h1>${t.icon} ${esc(t.title)}</h1>
    <p class="lead">${esc(t.intro)}</p>
    <div class="card" id="topicProgress">${progressHtml(topicProgress(t))}</div>
    <p class="lead">🔊 Anhören, laut nachsprechen, dann „Kann ich“ drücken – das gibt 5 Punkte.</p>
    ${sentences.map(sentenceCard).join("")}
    <button type="button" class="btn gold" id="topicTest">✏️ Test zu diesem Thema machen</button>
    <button type="button" class="back-btn" id="back2">← Zurück zu den Themen</button>`;
  wireSentenceCards(app);
  document.getElementById("back").addEventListener("click", viewTopics);
  document.getElementById("back2").addEventListener("click", viewTopics);
  document.getElementById("topicTest").addEventListener("click", () => startTest(id));
}

/* ---------- Test ---------- */
function viewTestChoice() {
  setNav("test"); currentTopic = null;
  app.innerHTML = `<h1>✏️ Kleiner Test</h1>
    <p class="lead">8 kurze Fragen. Jede richtige Antwort gibt <strong>10 Punkte</strong>. Fehler sind kein Problem – die richtige Antwort wird gezeigt.</p>
    <button type="button" class="btn gold" id="mixedTest">🎲 Gemischter Test (alle Themen)</button>
    <h2>Oder ein Thema wählen:</h2>
    <div class="topic-grid">${TOPICS.map(t => `
      <button type="button" class="topic-card" data-test-topic="${t.id}">
        <span class="ic" aria-hidden="true">${t.icon}</span>
        <span class="tt"><strong>${esc(t.title)}</strong><small>Test mit 8 Fragen</small></span>
        <span class="arrow" aria-hidden="true">›</span></button>`).join("")}
    </div>`;
  document.getElementById("mixedTest").addEventListener("click", () => startTest(null));
  app.querySelectorAll("[data-test-topic]").forEach(b =>
    b.addEventListener("click", () => startTest(b.dataset.testTopic)));
}

function makeQuestions(topicId) {
  const pool = topicId ? ALL.filter(s => s.topicId === topicId) : ALL;
  const picked = shuffle(pool).slice(0, 8);
  const kinds = ["de-en", "en-de", "listen", "gap"];
  return picked.map((s, i) => {
    const kind = kinds[i % kinds.length];
    const others = shuffle(ALL.filter(x => x.id !== s.id)).slice(0, 3);
    if (kind === "de-en") return { kind, s, prompt: "Wie heißt das auf Englisch?", main: s.de,
      options: shuffle([s.en, ...others.map(o => o.en)]), correct: s.en };
    if (kind === "en-de") return { kind, s, prompt: "Was bedeutet dieser Satz?", main: s.en,
      options: shuffle([s.de, ...others.map(o => o.de)]), correct: s.de };
    if (kind === "listen") return { kind, s, prompt: "Hören Sie gut zu. Was bedeutet der Satz?", main: null,
      options: shuffle([s.de, ...others.map(o => o.de)]), correct: s.de };
    // Lückensatz: längstes Wort herausnehmen
    const words = s.en.replace(/[.,!?]/g, "").split(" ");
    let idx = 0; words.forEach((w, j) => { if (w.length > words[idx].length) idx = j; });
    const word = words[idx];
    const gapText = s.en.replace(word, "______");
    const wordPool = [...new Set(ALL.flatMap(x => x.en.replace(/[.,!?]/g, "").split(" "))
      .filter(w => w.length > 3 && w.toLowerCase() !== word.toLowerCase()))];
    const distract = shuffle(wordPool).slice(0, 3);
    return { kind, s, prompt: "Welches Wort fehlt?", main: gapText,
      options: shuffle([word, ...distract]), correct: word };
  });
}

let quiz = null;
function startTest(topicId) {
  setNav("test");
  quiz = { topicId, questions: makeQuestions(topicId), i: 0, score: 0, mistakes: [] };
  showQuestion();
}
function showQuestion() {
  const q = quiz.questions[quiz.i];
  const kindLabel = { "de-en": "Übersetzen", "en-de": "Verstehen", "listen": "Hörfrage", "gap": "Lückensatz" }[q.kind];
  app.innerHTML = `<div class="quiz-wrap">
    <button type="button" class="back-btn" id="quitTest">← Test beenden</button>
    <p class="quiz-kind">${kindLabel} · Frage ${quiz.i + 1} von ${quiz.questions.length} · ⭐ ${quiz.score} Punkte in diesem Test</p>
    <div class="bar"><i style="width:${Math.round(quiz.i / quiz.questions.length * 100)}%"></i></div>
    <p class="quiz-q">${esc(q.prompt)}</p>
    ${q.main ? `<div class="card"><p class="quiz-q" style="margin:0">${esc(q.main)}</p></div>` : ""}
    ${q.kind === "listen" ? `<div class="btn-row">
        <button type="button" class="btn small" id="playQ">🔊 Satz anhören</button>
        <button type="button" class="btn small secondary" id="playQSlow">🐢 Langsam anhören</button></div>` : ""}
    <div id="answers">${q.options.map(o =>
      `<button type="button" class="answer" data-answer="${esc(o)}">${esc(o)}</button>`).join("")}</div>
    <div id="feedback"></div>
  </div>`;
  document.getElementById("quitTest").addEventListener("click", viewTestChoice);
  if (q.kind === "listen") {
    document.getElementById("playQ").addEventListener("click", () => speakSentence(q.s, false));
    document.getElementById("playQSlow").addEventListener("click", () => speakSentence(q.s, true));
    speakSentence(q.s, false);
  }
  app.querySelectorAll("[data-answer]").forEach(b => b.addEventListener("click", () => answer(b, q)));
}
function answer(btn, q) {
  const chosen = btn.dataset.answer;
  const right = chosen === q.correct;
  app.querySelectorAll("[data-answer]").forEach(b => {
    b.disabled = true;
    if (b.dataset.answer === q.correct) b.classList.add("correct");
    else if (b === btn) b.classList.add("wrong");
  });
  state.answeredTotal++;
  if (right) {
    quiz.score += POINTS.correct; state.correctTotal++; save();
    award(POINTS.correct, "richtig!");
    if (Date.now() - lastBigCelebration > 600) celebrate(false, null);
  } else {
    quiz.mistakes.push(q); save();
  }
  const last = quiz.i === quiz.questions.length - 1;
  document.getElementById("feedback").innerHTML = `
    <div class="feedback ${right ? "good" : "bad"}">
      ${right ? "🎉 " + PRAISE[Math.floor(Math.random() * PRAISE.length)] + " Richtig! +10 Punkte" : "Nicht ganz – kein Problem, so lernt man. 🌱"}<br>
      <strong>${esc(q.s.en)}</strong><br>${esc(q.s.de)}<br>
      <span>🗣️ „${esc(q.s.pron)}“</span>
    </div>
    <div class="btn-row">
      <button type="button" class="btn small secondary" id="hearIt">🔊 Satz anhören</button>
    </div>
    <button type="button" class="btn" id="nextQ">${last ? "Zum Ergebnis →" : "Weiter zur nächsten Frage →"}</button>`;
  document.getElementById("hearIt").addEventListener("click", () => speakSentence(q.s, false));
  document.getElementById("nextQ").addEventListener("click", () => {
    quiz.i++;
    if (quiz.i < quiz.questions.length) showQuestion(); else showResult();
  });
  document.getElementById("nextQ").focus();
}
function showResult() {
  state.testsDone++; save();
  const total = quiz.questions.length;
  const rightCount = total - quiz.mistakes.length;
  const msg = rightCount === total ? "Alle richtig – großartig! 🏆" :
    rightCount >= total - 2 ? "Sehr gut gemacht! Weiter so. 🌻" :
    "Gut geübt! Jeder Versuch bringt Sie weiter. 🌱";
  app.innerHTML = `<div class="quiz-wrap">
    <div class="big-emoji">${rightCount >= total - 2 ? "🏆" : "🌻"}</div>
    <h1 class="center">${msg}</h1>
    <div class="stat-row">
      <div class="stat"><div class="num">${rightCount}/${total}</div><div class="lbl">richtig</div></div>
      <div class="stat"><div class="num">⭐ ${quiz.score}</div><div class="lbl">Punkte im Test</div></div>
      <div class="stat"><div class="num">⭐ ${state.points}</div><div class="lbl">Punkte gesamt</div></div>
    </div>
    ${quiz.mistakes.length ? `<h2>Diese Sätze noch einmal ansehen:</h2>
      ${quiz.mistakes.map(q => sentenceCard(q.s)).join("")}` : ""}
    <button type="button" class="btn gold" id="again">✏️ Noch ein Test</button>
    <button type="button" class="btn secondary" id="toHome">🏠 Zur Startseite</button>
  </div>`;
  wireSentenceCards(app);
  if (rightCount >= total - 2) setTimeout(() => celebrate(true, rightCount === total ? "🏆 Perfect! Alle richtig!" : "🌻 Well done! Test geschafft!"), 250);
  else setTimeout(() => celebrate(false, "🌱 Gut geübt – weiter so!"), 250);
  checkNewBadges();
  document.getElementById("again").addEventListener("click", viewTestChoice);
  document.getElementById("toHome").addEventListener("click", viewHome);
}

/* ---------- Punkte & Erfolge ---------- */
function badges() {
  const knownCount = Object.keys(state.known).length;
  const topicDone = TOPICS.some(t => topicProgress(t).done === t.sentences.length);
  return [
    { ic: "🌱", name: "Erster Schritt", desc: "Ersten Satz gelernt", got: knownCount >= 1 },
    { ic: "⭐", name: "50 Punkte", desc: "50 Punkte gesammelt", got: state.points >= 50 },
    { ic: "🌟", name: "150 Punkte", desc: "150 Punkte gesammelt", got: state.points >= 150 },
    { ic: "💫", name: "300 Punkte", desc: "300 Punkte gesammelt", got: state.points >= 300 },
    { ic: "✏️", name: "Erster Test", desc: "Einen Test beendet", got: state.testsDone >= 1 },
    { ic: "🏅", name: "Test-Profi", desc: "5 Tests beendet", got: state.testsDone >= 5 },
    { ic: "📖", name: "Thema geschafft", desc: "Ein ganzes Thema gelernt", got: topicDone },
    { ic: "🔥", name: "Dranbleiberin", desc: "3 Tage in Folge gelernt", got: streak() >= 3 },
    { ic: "🧭", name: "Weite Welt", desc: "500 Punkte gesammelt", got: state.points >= 500 }
  ];
}
function viewSuccess() {
  setNav("success"); currentTopic = null;
  const lv = level();
  const dayPts = state.days[todayKey()] || 0;
  const knownCount = Object.keys(state.known).length;
  const nextPct = lv.next ? Math.round((state.points - lv.cur.points) / (lv.next.points - lv.cur.points) * 100) : 100;
  app.innerHTML = `
    <h1>🏆 Ihre Punkte &amp; Erfolge</h1>
    <div class="card center">
      <div class="big-emoji">⭐</div>
      <p style="font-size:34px;font-weight:800;margin:0">${state.points} Punkte</p>
      <p style="font-size:21px;margin:6px 0"><strong>${esc(lv.cur.name)}</strong></p>
      ${lv.next ? `<div class="bar"><i style="width:${nextPct}%"></i></div>
        <p>Noch ${lv.next.points - state.points} Punkte bis „${esc(lv.next.name)}“</p>`
        : `<p>Die letzte Etappe ist erreicht – wunderbar!</p>`}
    </div>
    <div class="stat-row">
      <div class="stat"><div class="num">🔥 ${streak()}</div><div class="lbl">Tage in Folge</div></div>
      <div class="stat"><div class="num">${dayPts}/${DAILY_GOAL}</div><div class="lbl">Punkte heute</div></div>
      <div class="stat"><div class="num">✓ ${knownCount}</div><div class="lbl">Sätze gelernt</div></div>
    </div>
    <div class="card">
      <h2 style="margin-top:0">So sammeln Sie Punkte</h2>
      <p>🔊 Satz anhören: <strong>2 Punkte</strong><br>
      ✓ „Kann ich“ drücken: <strong>5 Punkte</strong><br>
      ✏️ Testfrage richtig: <strong>10 Punkte</strong><br>
      🎉 Tagesziel (${DAILY_GOAL} Punkte) erreicht: <strong>10 Bonuspunkte</strong></p>
    </div>
    <h2>Abzeichen</h2>
    <div class="badge-grid">${badges().map(b => `
      <div class="badge ${b.got ? "got" : ""}"><div class="ic">${b.ic}</div>
      <strong>${esc(b.name)}</strong><small>${esc(b.desc)}${b.got ? " · ✓ geschafft" : ""}</small></div>`).join("")}
    </div>
    <h2>Fortschritt je Thema</h2>
    <div class="topic-grid">${TOPICS.map(topicCardHtml).join("")}</div>
    ${helpHtml()}
    <p class="center"><button type="button" class="btn secondary" id="soundToggle">${state.sound === false ? "🔇 Jubel-Sound: aus – antippen zum Einschalten" : "🔔 Jubel-Sound: an – antippen zum Ausschalten"}</button></p>
    <p class="center"><button type="button" class="reset-link" id="resetAll">Fortschritt und Punkte zurücksetzen</button></p>`;
  wireTopicCards();
  document.getElementById("soundToggle").addEventListener("click", () => {
    state.sound = state.sound === false ? true : false; save(); viewSuccess();
    if (state.sound) jubelSound(false);
  });
  document.getElementById("resetAll").addEventListener("click", () => {
    if (confirm("Wirklich alle Punkte und den Fortschritt löschen?")) {
      state = defaultState(); save(); updatePill(); viewSuccess(); toast("Alles zurückgesetzt. Neuer Anfang! 🌱");
    }
  });
}

/* ---------- Start ---------- */
updatePill();
viewHome();
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}
