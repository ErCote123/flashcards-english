let deck = [];
let queue = [];
let current = null;
let fileLoaded = false;

const el = (id) => document.getElementById(id);

const fileInput = el("fileInput");
const directionSel = el("direction");
const typeFilterSel = el("typeFilter");
const practiceModeSel = el("practiceMode");
const shuffleChk = el("shuffle");

const startBtn = el("startBtn");
const showBtn = el("showBtn");
const knowBtn = el("knowBtn");
const dontKnowBtn = el("dontKnowBtn");
const nextBtn = el("nextBtn");
const resetStatsBtn = el("resetStatsBtn");

const card = el("card");
const labelTop = el("labelTop");
const promptEl = el("prompt");
const answerEl = el("answer");

const progressEl = el("progress");
const hitsEl = el("hits");
const missesEl = el("misses");

const STATS_KEY = "flashcards_stats_v1";
const WORD_STATS_KEY = "flashcards_word_stats_v1";

/* ------------------- Stats globales ------------------- */

function loadStats(){
  try { return JSON.parse(localStorage.getItem(STATS_KEY)) || {hits:0, misses:0}; }
  catch { return {hits:0, misses:0}; }
}
function saveStats(s){ localStorage.setItem(STATS_KEY, JSON.stringify(s)); }
function renderStats(){
  const s = loadStats();
  hitsEl.textContent = s.hits;
  missesEl.textContent = s.misses;
}
renderStats();

/* ------------------- Stats por palabra ------------------- */

function loadWordStats(){
  try { return JSON.parse(localStorage.getItem(WORD_STATS_KEY)) || {}; }
  catch { return {}; }
}
function saveWordStats(ws){
  localStorage.setItem(WORD_STATS_KEY, JSON.stringify(ws));
}
function cardKey(c){ return `${c.en}||${c.es}`; }
function bumpWordStat(c, known){
  const ws = loadWordStats();
  const k = cardKey(c);
  const cur = ws[k] || {hits:0, misses:0};
  if(known) cur.hits++; else cur.misses++;
  ws[k] = cur;
  saveWordStats(ws);
}
function getWordStat(c){
  const ws = loadWordStats();
  return ws[cardKey(c)] || {hits:0, misses:0};
}

/* ------------------- CSV/JSON ------------------- */

function splitCSVLine(line){
  const out = [];
  let cur = "";
  let inQ = false;
  for(let i=0;i<line.length;i++){
    const ch = line[i];
    if(ch === '"'){ inQ = !inQ; continue; }
    if(ch === "," && !inQ){ out.push(cur); cur=""; continue; }
    cur += ch;
  }
  out.push(cur);
  return out;
}

function parseCSV(text){
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if(lines.length < 2) return [];
  const header = splitCSVLine(lines[0]).map(s => s.trim().toLowerCase());
  const enIdx = header.indexOf("english") >= 0 ? header.indexOf("english") : header.indexOf("en");
  const esIdx = header.indexOf("spanish") >= 0 ? header.indexOf("spanish") : header.indexOf("es");
  if(enIdx === -1 || esIdx === -1) return [];

  const out = [];
  for(let i=1;i<lines.length;i++){
    const cols = splitCSVLine(lines[i]);
    const en = (cols[enIdx] ?? "").trim();
    const es = (cols[esIdx] ?? "").trim();
    if(en && es) out.push({en, es});
  }
  return out;
}

async function loadFile(file){
  const text = await file.text();
  const name = file.name.toLowerCase();
  if(name.endsWith(".json")){
    const data = JSON.parse(text);
    return (Array.isArray(data) ? data : [])
      .map(x => ({en: x.en?.trim(), es: x.es?.trim()}))
      .filter(x => x.en && x.es);
  }
  return parseCSV(text);
}

/* ------------------- Detección phrasal ------------------- */

function detectType(en){
  const s = en.trim().toLowerCase();
  const parts = s.split(/\s+/).filter(Boolean);
  if(parts.length < 2) return "vocab";

  const particles = new Set([
    "up","down","out","in","on","off","over","away","back","around","along","through",
    "into","onto","from","with","without","about","across","aside","behind","under"
  ]);

  if(particles.has(parts[1])) return "phrasal";
  if(parts.length >= 3 && particles.has(parts[2])) return "phrasal";
  return "vocab";
}

/* ------------------- Sesión ------------------- */

function shuffle(arr){
  for(let i=arr.length-1;i>0;i--){
    const j = Math.floor(Math.random()*(i+1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function directionForCard(){
  const mode = directionSel.value;
  if(mode === "mix") return Math.random() < 0.5 ? "en-es" : "es-en";
  return mode;
}

function setButtons(enabled){
  showBtn.disabled = !enabled;
  knowBtn.disabled = !enabled;
  dontKnowBtn.disabled = !enabled;
  nextBtn.disabled = !enabled;
}

let progressTotal = 0;
let progressDone = 0;

function buildQueue(){
  const typeFilter = typeFilterSel?.value || "all";
  const practiceMode = practiceModeSel?.value || "normal";
  const ws = loadWordStats();

  let filtered = deck;

  if(typeFilter === "vocab") filtered = deck.filter(c => c.type === "vocab");
  if(typeFilter === "phrasal") filtered = deck.filter(c => c.type === "phrasal");

  if(practiceMode === "hard"){
    const scored = filtered.map(c => {
      const st = ws[cardKey(c)] || {hits:0, misses:0};
      return {c, misses: st.misses || 0, hits: st.hits || 0};
    });

    scored.sort((a,b) => (b.misses - a.misses) || (a.hits - b.hits));
    const TOP_N = 40;

    const onlyFailed = scored.filter(x => x.misses > 0).slice(0, TOP_N).map(x => x.c);
    filtered = onlyFailed.length ? onlyFailed : filtered;
  }

  queue = filtered.map(c => ({...c}));
  if(shuffleChk.checked) shuffle(queue);
}

function pickCard(){
  if(queue.length === 0) return null;
  return queue.shift();
}

function startSession(){
  buildQueue();
  current = pickCard();
  card.classList.remove("hidden");

  progressDone = 0;
  progressTotal = queue.length + (current ? 1 : 0);

  renderCard();
  progressEl.textContent = `${progressDone}/${progressTotal}`;

  setButtons(!!current);
}

function renderCard(){
  answerEl.classList.remove("visible");

  if(!current){
    labelTop.textContent = "Fin";
    promptEl.textContent = "No hay más tarjetas.";
    answerEl.textContent = "";
    setButtons(false);
    return;
  }

  const dir = directionForCard();
  const tipoTxt = current.type === "phrasal" ? "Phrasal verb" : "Vocabulario";
  const st = getWordStat(current);

  labelTop.textContent =
    (dir === "en-es" ? "Inglés → Español" : "Español → Inglés") +
    ` · ${tipoTxt} · Fallos:${st.misses} Aciertos:${st.hits}`;

  if(dir === "en-es"){
    promptEl.textContent = current.en;
    answerEl.textContent = current.es;
  } else {
    promptEl.textContent = current.es;
    answerEl.textContent = current.en;
  }
}

/* ------------------- Eventos ------------------- */

resetStatsBtn.addEventListener("click", () => {
  localStorage.removeItem(STATS_KEY);
  localStorage.removeItem(WORD_STATS_KEY);
  renderStats();
  alert("Estadísticas reiniciadas.");
});

startBtn.addEventListener("click", async () => {
  const file = fileInput.files?.[0];
  if(!file){
    alert("Elige un archivo CSV o JSON primero.");
    return;
  }

  const raw = await loadFile(file);
  deck = raw.map(c => ({...c, type: detectType(c.en)}));
  fileLoaded = true;
  startSession();
});

[typeFilterSel, practiceModeSel, directionSel, shuffleChk].forEach(x => {
  x?.addEventListener("change", () => {
    if(!fileLoaded || deck.length === 0) return;
    startSession();
  });
});

showBtn.addEventListener("click", () => {
  if(!current) return;
  answerEl.classList.add("visible");
});

function mark(known){
  if(!current) return;

  const s = loadStats();
  if(known) s.hits++; else s.misses++;
  saveStats(s);
  renderStats();

  bumpWordStat(current, known);

  if(!known){
    queue.push(current);
    progressTotal++;
  } else {
    progressDone++;
  }

  current = pickCard();
  renderCard();
  progressEl.textContent = `${progressDone}/${progressTotal}`;

  if(!current) setButtons(false);
}

knowBtn.addEventListener("click", () => mark(true));
dontKnowBtn.addEventListener("click", () => mark(false));

nextBtn.addEventListener("click", () => {
  if(!current) return;
  progressDone++;
  current = pickCard();
  renderCard();
  progressEl.textContent = `${progressDone}/${progressTotal}`;
});
