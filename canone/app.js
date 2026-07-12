"use strict";

/* =========================================================
   Dados do plano de leitura
========================================================= */
const BOOKS = [
  { key: "joao",     name: "João",                chapters: 21 },
  { key: "efesios",  name: "Efésios",              chapters: 6  },
  { key: "galatas",  name: "Gálatas",              chapters: 6  },
  { key: "colossenses", name: "Colossenses",       chapters: 4  },
  { key: "romanos",  name: "Romanos",              chapters: 16 },
  { key: "hebreus",  name: "Hebreus",              chapters: 13 },
  { key: "1joao",    name: "1 João",               chapters: 5  },
  { key: "lucas",    name: "Lucas",                chapters: 24 },
  { key: "marcos",   name: "Marcos",               chapters: 16 },
  { key: "mateus",   name: "Mateus",               chapters: 28 },
  { key: "atos",     name: "Atos dos Apóstolos",   chapters: 28 },
];
const TOTAL_CHAPTERS = BOOKS.reduce((s, b) => s + b.chapters, 0);
const bookByKey = (k) => BOOKS.find((b) => b.key === k);

/* =========================================================
   Estado e persistência
========================================================= */
const STORAGE_KEY = "canone-state-v1";

function defaultState() {
  return {
    theme: "dark",
    readAt: {},        // "joao-3" -> "2026-07-12"
    notes: {},          // "joao-3" -> "texto"
    journal: [],         // {id, date, title, text}
    prayers: [],          // {id, date, text, answered}
    favorites: [],          // {id, date, book, chapter, verse, text}
    lastPlanoBook: "joao",
  };
}

let state = loadState();

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    return Object.assign(defaultState(), parsed);
  } catch (e) {
    console.warn("Falha ao carregar estado salvo, iniciando novo.", e);
    return defaultState();
  }
}

let saveTimer = null;
function saveState() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      flashSaved();
    } catch (e) {
      console.warn("Falha ao salvar estado.", e);
    }
  }, 150);
}

function flashSaved() {
  // subtle no-op hook; toast is used for explicit user actions only
}

/* =========================================================
   Utilidades de data
========================================================= */
function todayStr(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function addDays(dateStr, delta) {
  const d = new Date(dateStr + "T00:00:00");
  d.setDate(d.getDate() + delta);
  return todayStr(d);
}
const WEEKDAY_SHORT = ["dom","seg","ter","qua","qui","sex","sáb"];
const MONTH_NAMES = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
function formatFriendly(dateStr) {
  const d = new Date(dateStr + "T00:00:00");
  return `${d.getDate()} de ${MONTH_NAMES[d.getMonth()]} de ${d.getFullYear()}`;
}
function formatShort(dateStr) {
  const d = new Date(dateStr + "T00:00:00");
  return `${String(d.getDate()).padStart(2,"0")}/${String(d.getMonth()+1).padStart(2,"0")}`;
}
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

/* =========================================================
   Consultas derivadas do estado
========================================================= */
function chaptersReadCount() {
  return Object.keys(state.readAt).length;
}
function chaptersReadInBook(bookKey) {
  const book = bookByKey(bookKey);
  let n = 0;
  for (let c = 1; c <= book.chapters; c++) if (state.readAt[`${bookKey}-${c}`]) n++;
  return n;
}
function currentBook() {
  for (const b of BOOKS) {
    if (chaptersReadInBook(b.key) < b.chapters) return b;
  }
  return BOOKS[BOOKS.length - 1];
}
function datesReadSet() {
  return new Set(Object.values(state.readAt));
}
function chaptersOnDate(dateStr) {
  return Object.entries(state.readAt)
    .filter(([, d]) => d === dateStr)
    .map(([key]) => key);
}
function computeStreak() {
  const dates = datesReadSet();
  if (dates.size === 0) return 0;
  let cursor = dates.has(todayStr()) ? todayStr() : addDays(todayStr(), -1);
  if (!dates.has(cursor)) return 0;
  let streak = 0;
  while (dates.has(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}
function weekCount() {
  const t = todayStr();
  let n = 0;
  for (let i = 0; i < 7; i++) {
    n += chaptersOnDate(addDays(t, -i)).length;
  }
  return n;
}

/* =========================================================
   DOM refs
========================================================= */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const viewTitle = $("#viewTitle");
const viewSubtitle = $("#viewSubtitle");

const VIEW_META = {
  dashboard: ["Início", "Seu progresso na Palavra, dia após dia."],
  plano: ["Plano de leitura", "Marque os capítulos conforme avança em cada livro."],
  calendario: ["Calendário", "Veja seus dias de leitura ao longo do mês."],
  diario: ["Diário espiritual", "Registre o que Deus tem falado com você."],
  oracoes: ["Pedidos de oração", "Guarde e acompanhe o que você está levando a Deus."],
  favoritos: ["Versículos favoritos", "Sua coleção pessoal de versículos marcantes."],
};

/* =========================================================
   Navegação entre telas
========================================================= */
function setView(view) {
  $$(".nav-item").forEach((btn) => btn.classList.toggle("is-active", btn.dataset.view === view));
  $$(".view").forEach((sec) => sec.classList.toggle("is-active", sec.dataset.viewPanel === view));
  const meta = VIEW_META[view];
  viewTitle.textContent = meta[0];
  viewSubtitle.textContent = meta[1];
  closeSearchResults();
  if (view === "dashboard") renderDashboard();
  if (view === "plano") renderPlano();
  if (view === "calendario") renderCalendar();
  if (view === "diario") renderJournal();
  if (view === "oracoes") renderPrayers();
  if (view === "favoritos") renderFavorites();
}
$$(".nav-item").forEach((btn) => btn.addEventListener("click", () => setView(btn.dataset.view)));

/* =========================================================
   Tema claro/escuro
========================================================= */
const themeToggle = $("#themeToggle");
function applyTheme(theme) {
  document.body.dataset.theme = theme;
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", theme === "dark" ? "#12172B" : "#EDE6D6");
}
applyTheme(state.theme);
themeToggle.addEventListener("click", () => {
  state.theme = state.theme === "dark" ? "light" : "dark";
  applyTheme(state.theme);
  saveState();
});

/* =========================================================
   Toast
========================================================= */
const toastEl = $("#toast");
let toastTimer = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  requestAnimationFrame(() => toastEl.classList.add("is-visible"));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove("is-visible");
    setTimeout(() => (toastEl.hidden = true), 300);
  }, 1800);
}

/* =========================================================
   DASHBOARD
========================================================= */
const SEAL_CIRCUMFERENCE = 2 * Math.PI * 88;
function renderDashboard() {
  const read = chaptersReadCount();
  const pct = Math.round((read / TOTAL_CHAPTERS) * 100);

  $("#chaptersRead").textContent = read;
  $("#chaptersTotal").textContent = TOTAL_CHAPTERS;
  $("#sealPct").textContent = `${pct}%`;

  const fillCircle = $("#sealFillCircle");
  fillCircle.style.strokeDasharray = SEAL_CIRCUMFERENCE.toFixed(1);
  fillCircle.style.strokeDashoffset = (SEAL_CIRCUMFERENCE * (1 - pct / 100)).toFixed(1);

  const cb = currentBook();
  const cbRead = chaptersReadInBook(cb.key);
  $("#sealLetter").textContent = read >= TOTAL_CHAPTERS ? "✓" : cb.name[0];
  $("#currentBookLabel").textContent =
    read >= TOTAL_CHAPTERS
      ? "Plano concluído! Que a Palavra continue moldando sua vida."
      : `Continue em ${cb.name} — ${cbRead}/${cb.chapters} capítulos`;

  const streak = computeStreak();
  $("#streakCount").textContent = streak;
  $("#streakFlame").textContent = streak >= 7 ? "🔥" : streak > 0 ? "🕯️" : "🕯️";

  $("#weekCount").textContent = weekCount();

  const dates = datesReadSet();
  $("#daysActive").textContent = dates.size;
  const avg = dates.size ? (read / dates.size).toFixed(1) : "0";
  $("#avgPerDay").textContent = `média de ${avg} cap./dia`;

  // week bars (last 7 days, oldest -> newest)
  const weekBarsEl = $("#weekBars");
  weekBarsEl.innerHTML = "";
  const counts = [];
  for (let i = 6; i >= 0; i--) counts.push(chaptersOnDate(addDays(todayStr(), -i)).length);
  const max = Math.max(1, ...counts);
  counts.forEach((c) => {
    const bar = document.createElement("div");
    bar.className = "week-bar";
    const fill = document.createElement("i");
    fill.style.height = `${(c / max) * 100}%`;
    bar.appendChild(fill);
    weekBarsEl.appendChild(bar);
  });

  // per-book progress
  const list = $("#booksProgressList");
  list.innerHTML = "";
  BOOKS.forEach((b) => {
    const r = chaptersReadInBook(b.key);
    const p = Math.round((r / b.chapters) * 100);
    const row = document.createElement("div");
    row.className = "book-row";
    row.innerHTML = `
      <span class="book-row-name">${b.name}</span>
      <span class="book-row-track"><span class="book-row-fill" style="width:${p}%"></span></span>
      <span class="book-row-pct">${p}%</span>
    `;
    row.style.cursor = "pointer";
    row.addEventListener("click", () => {
      state.lastPlanoBook = b.key;
      setView("plano");
    });
    list.appendChild(row);
  });
}

/* =========================================================
   PLANO DE LEITURA
========================================================= */
function renderPlano() {
  const tabsEl = $("#planoBookTabs");
  tabsEl.innerHTML = "";
  BOOKS.forEach((b) => {
    const r = chaptersReadInBook(b.key);
    const p = Math.round((r / b.chapters) * 100);
    const btn = document.createElement("button");
    btn.className = "plano-book-btn" + (b.key === state.lastPlanoBook ? " is-active" : "");
    btn.innerHTML = `
      <span class="pb-name">${b.name}</span>
      <span class="pb-track"><span class="pb-fill" style="width:${p}%"></span></span>
      <span class="pb-count">${r}/${b.chapters} capítulos</span>
    `;
    btn.addEventListener("click", () => {
      state.lastPlanoBook = b.key;
      renderPlano();
    });
    tabsEl.appendChild(btn);
  });

  const book = bookByKey(state.lastPlanoBook) || BOOKS[0];
  const detail = $("#planoDetail");
  const r = chaptersReadInBook(book.key);
  detail.innerHTML = `
    <div class="plano-detail-head">
      <h2>${book.name}</h2>
      <span class="pd-count">${r} de ${book.chapters} capítulos lidos</span>
    </div>
    <div class="chapters-grid" id="chaptersGrid"></div>
  `;
  const grid = $("#chaptersGrid", detail);
  for (let c = 1; c <= book.chapters; c++) {
    const key = `${book.key}-${c}`;
    const cell = document.createElement("button");
    cell.className = "chapter-cell" + (state.readAt[key] ? " is-read" : "");
    cell.textContent = c;
    if (state.notes[key]) {
      const dot = document.createElement("span");
      dot.className = "note-dot";
      cell.appendChild(dot);
    }
    cell.addEventListener("click", () => openNoteModal(book, c));
    grid.appendChild(cell);
  }
}

function toggleChapterRead(bookKey, chapter, forceValue) {
  const key = `${bookKey}-${chapter}`;
  const willRead = forceValue !== undefined ? forceValue : !state.readAt[key];
  if (willRead) {
    state.readAt[key] = todayStr();
  } else {
    delete state.readAt[key];
  }
  saveState();
  return willRead;
}

/* =========================================================
   Modal de anotação por capítulo
========================================================= */
const noteModal = $("#noteModal");
const noteModalTitle = $("#noteModalTitle");
const noteModalText = $("#noteModalText");
const noteModalToggle = $("#noteModalToggleRead");
let activeNoteKey = null;
let activeNoteCtx = null;

function openNoteModal(book, chapter) {
  const key = `${book.key}-${chapter}`;
  activeNoteKey = key;
  activeNoteCtx = { book, chapter };
  noteModalTitle.textContent = `${book.name} — Capítulo ${chapter}`;
  noteModalText.value = state.notes[key] || "";
  updateToggleReadButton();
  noteModal.hidden = false;
  noteModalText.focus();
}
function updateToggleReadButton() {
  const isRead = !!state.readAt[activeNoteKey];
  noteModalToggle.textContent = isRead ? "✓ Capítulo lido" : "Marcar como lido";
  noteModalToggle.classList.toggle("is-read", isRead);
}
function closeNoteModal() {
  noteModal.hidden = true;
  activeNoteKey = null;
  activeNoteCtx = null;
}
$("#noteModalClose").addEventListener("click", closeNoteModal);
noteModal.addEventListener("click", (e) => { if (e.target === noteModal) closeNoteModal(); });
noteModalToggle.addEventListener("click", () => {
  if (!activeNoteCtx) return;
  toggleChapterRead(activeNoteCtx.book.key, activeNoteCtx.chapter);
  updateToggleReadButton();
  renderPlano();
  renderDashboard();
});
$("#noteModalSave").addEventListener("click", () => {
  if (!activeNoteKey) return;
  const text = noteModalText.value.trim();
  if (text) state.notes[activeNoteKey] = text;
  else delete state.notes[activeNoteKey];
  saveState();
  renderPlano();
  showToast("Anotação salva");
  closeNoteModal();
});

/* =========================================================
   CALENDÁRIO
========================================================= */
let calCursor = new Date(); // month being viewed
function renderCalendar() {
  const y = calCursor.getFullYear();
  const m = calCursor.getMonth();
  $("#calMonthLabel").textContent = `${MONTH_NAMES[m][0].toUpperCase()}${MONTH_NAMES[m].slice(1)} de ${y}`;

  const grid = $("#calGrid");
  grid.innerHTML = "";
  const firstDay = new Date(y, m, 1);
  const startOffset = firstDay.getDay();
  const daysInMonth = new Date(y, m + 1, 0).getDate();

  for (let i = 0; i < startOffset; i++) {
    const filler = document.createElement("div");
    filler.className = "cal-day is-empty";
    grid.appendChild(filler);
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${y}-${String(m + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const count = chaptersOnDate(dateStr).length;
    const bucket = count === 0 ? 0 : count <= 2 ? 1 : count <= 5 ? 2 : 3;
    const cell = document.createElement("button");
    cell.className = "cal-day" + (dateStr === todayStr() ? " is-today" : "");
    cell.innerHTML = `<span>${day}</span><span class="dot dot-${bucket}"></span>`;
    cell.addEventListener("click", () => showDayDetail(dateStr));
    grid.appendChild(cell);
  }

  $("#calDayDetail").innerHTML = '<p class="empty-hint">Toque em um dia para ver o que foi lido.</p>';
}
$("#calPrev").addEventListener("click", () => {
  calCursor.setMonth(calCursor.getMonth() - 1);
  renderCalendar();
});
$("#calNext").addEventListener("click", () => {
  calCursor.setMonth(calCursor.getMonth() + 1);
  renderCalendar();
});
function showDayDetail(dateStr) {
  const keys = chaptersOnDate(dateStr);
  const box = $("#calDayDetail");
  if (keys.length === 0) {
    box.innerHTML = `<p class="empty-hint">Nenhuma leitura registrada em ${formatFriendly(dateStr)}.</p>`;
    return;
  }
  const items = keys
    .map((k) => {
      const [bookKey, chap] = k.split("-");
      return `<li>${bookByKey(bookKey).name} ${chap}</li>`;
    })
    .join("");
  box.innerHTML = `
    <p class="stat-label">${formatFriendly(dateStr)}</p>
    <ul style="margin:10px 0 0;padding-left:18px;font-size:13.5px;color:var(--text-dim);line-height:1.8;">${items}</ul>
  `;
}

/* =========================================================
   DIÁRIO ESPIRITUAL
========================================================= */
function renderJournal() {
  const list = $("#journalEntries");
  list.innerHTML = "";
  if (state.journal.length === 0) {
    list.innerHTML = '<p class="empty-hint">Nenhuma anotação ainda. Comece a registrar o que Deus fala com você.</p>';
    return;
  }
  [...state.journal]
    .sort((a, b) => b.id.localeCompare(a.id))
    .forEach((entry) => {
      const card = document.createElement("div");
      card.className = "entry-card";
      card.innerHTML = `
        <button class="entry-del" aria-label="Excluir anotação">✕</button>
        <p class="entry-date">${formatFriendly(entry.date)}</p>
        ${entry.title ? `<p class="entry-title">${escapeHtml(entry.title)}</p>` : ""}
        <p class="entry-text">${escapeHtml(entry.text)}</p>
      `;
      card.querySelector(".entry-del").addEventListener("click", () => {
        state.journal = state.journal.filter((e) => e.id !== entry.id);
        saveState();
        renderJournal();
      });
      list.appendChild(card);
    });
}
$("#journalForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const title = $("#journalTitle").value.trim();
  const text = $("#journalText").value.trim();
  if (!text) return;
  state.journal.push({ id: uid(), date: todayStr(), title, text });
  saveState();
  $("#journalTitle").value = "";
  $("#journalText").value = "";
  renderJournal();
  showToast("Anotação salva no diário");
});

/* =========================================================
   PEDIDOS DE ORAÇÃO
========================================================= */
function renderPrayers() {
  const activeList = $("#prayerActiveList");
  const answeredList = $("#prayerAnsweredList");
  activeList.innerHTML = "";
  answeredList.innerHTML = "";

  const sorted = [...state.prayers].sort((a, b) => b.id.localeCompare(a.id));
  const active = sorted.filter((p) => !p.answered);
  const answered = sorted.filter((p) => p.answered);

  if (active.length === 0) activeList.innerHTML = '<p class="empty-hint">Nenhum pedido ativo.</p>';
  if (answered.length === 0) answeredList.innerHTML = '<p class="empty-hint">Nenhum pedido respondido ainda.</p>';

  active.forEach((p) => activeList.appendChild(buildPrayerItem(p)));
  answered.forEach((p) => answeredList.appendChild(buildPrayerItem(p)));
}
function buildPrayerItem(p) {
  const el = document.createElement("div");
  el.className = "prayer-item" + (p.answered ? " is-answered" : "");
  el.innerHTML = `
    <button class="prayer-check" aria-label="Marcar como respondido">${p.answered ? "✓" : ""}</button>
    <p>${escapeHtml(p.text)}<span class="p-date">${formatFriendly(p.date)}</span></p>
    <button class="prayer-del" aria-label="Excluir pedido">✕</button>
  `;
  el.querySelector(".prayer-check").addEventListener("click", () => {
    p.answered = !p.answered;
    saveState();
    renderPrayers();
  });
  el.querySelector(".prayer-del").addEventListener("click", () => {
    state.prayers = state.prayers.filter((x) => x.id !== p.id);
    saveState();
    renderPrayers();
  });
  return el;
}
$("#prayerForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const text = $("#prayerText").value.trim();
  if (!text) return;
  state.prayers.push({ id: uid(), date: todayStr(), text, answered: false });
  saveState();
  $("#prayerText").value = "";
  renderPrayers();
  showToast("Pedido de oração adicionado");
});

/* =========================================================
   FAVORITOS
========================================================= */
function populateFavoriteBookSelect() {
  const sel = $("#favoriteBook");
  sel.innerHTML = BOOKS.map((b) => `<option value="${b.key}">${b.name}</option>`).join("");
}
function renderFavorites() {
  const grid = $("#favoritesGrid");
  grid.innerHTML = "";
  if (state.favorites.length === 0) {
    grid.innerHTML = '<p class="empty-hint">Nenhum versículo favoritado ainda.</p>';
    return;
  }
  [...state.favorites]
    .sort((a, b) => b.id.localeCompare(a.id))
    .forEach((f) => {
      const card = document.createElement("div");
      card.className = "fav-card";
      const book = bookByKey(f.book);
      card.innerHTML = `
        <button class="fav-del" aria-label="Remover favorito">✕</button>
        <p class="fav-text">${escapeHtml(f.text)}</p>
        <p class="fav-ref">${book ? book.name : f.book} ${f.chapter || ""}${f.verse ? ":" + f.verse : ""}</p>
      `;
      card.querySelector(".fav-del").addEventListener("click", () => {
        state.favorites = state.favorites.filter((x) => x.id !== f.id);
        saveState();
        renderFavorites();
      });
      grid.appendChild(card);
    });
}
$("#favoriteForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const text = $("#favoriteText").value.trim();
  if (!text) return;
  state.favorites.push({
    id: uid(),
    date: todayStr(),
    book: $("#favoriteBook").value,
    chapter: $("#favoriteChapter").value.trim(),
    verse: $("#favoriteVerse").value.trim(),
    text,
  });
  saveState();
  $("#favoriteChapter").value = "";
  $("#favoriteVerse").value = "";
  $("#favoriteText").value = "";
  renderFavorites();
  showToast("Versículo salvo nos favoritos");
});

/* =========================================================
   Busca
========================================================= */
const searchInput = $("#searchInput");
const searchResults = $("#searchResults");
function closeSearchResults() {
  searchResults.hidden = true;
  searchResults.innerHTML = "";
}
searchInput.addEventListener("input", () => {
  const q = searchInput.value.trim().toLowerCase();
  if (!q) return closeSearchResults();

  const results = [];

  BOOKS.forEach((b) => {
    if (b.name.toLowerCase().includes(q)) {
      results.push({ label: b.name, tag: `${b.chapters} caps.`, action: () => { state.lastPlanoBook = b.key; setView("plano"); } });
    }
    const chapMatch = q.match(/^(\d+)$/);
    if (chapMatch) {
      const c = parseInt(chapMatch[1], 10);
      if (c >= 1 && c <= b.chapters) {
        results.push({ label: `${b.name} ${c}`, tag: "capítulo", action: () => { state.lastPlanoBook = b.key; setView("plano"); openNoteModal(b, c); } });
      }
    }
  });

  Object.entries(state.notes).forEach(([key, text]) => {
    if (text.toLowerCase().includes(q)) {
      const [bookKey, chap] = key.split("-");
      const b = bookByKey(bookKey);
      results.push({ label: `${b.name} ${chap} — anotação`, tag: "nota", action: () => { state.lastPlanoBook = bookKey; setView("plano"); openNoteModal(b, parseInt(chap, 10)); } });
    }
  });

  state.journal.forEach((entry) => {
    const hay = `${entry.title || ""} ${entry.text}`.toLowerCase();
    if (hay.includes(q)) {
      results.push({ label: entry.title || entry.text.slice(0, 40), tag: "diário", action: () => setView("diario") });
    }
  });

  state.favorites.forEach((f) => {
    if (f.text.toLowerCase().includes(q)) {
      results.push({ label: f.text.slice(0, 44), tag: "favorito", action: () => setView("favoritos") });
    }
  });

  renderSearchResults(results.slice(0, 8));
});
function renderSearchResults(results) {
  if (results.length === 0) {
    searchResults.innerHTML = '<div class="search-result-item"><span>Nenhum resultado</span></div>';
    searchResults.hidden = false;
    return;
  }
  searchResults.innerHTML = "";
  results.forEach((r) => {
    const item = document.createElement("div");
    item.className = "search-result-item";
    item.innerHTML = `<span>${escapeHtml(r.label)}</span><span class="srtag">${r.tag}</span>`;
    item.addEventListener("click", () => {
      r.action();
      closeSearchResults();
      searchInput.value = "";
    });
    searchResults.appendChild(item);
  });
  searchResults.hidden = false;
}
document.addEventListener("click", (e) => {
  if (!e.target.closest(".topbar-search")) closeSearchResults();
});

/* =========================================================
   Utilidades
========================================================= */
function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

/* =========================================================
   Inicialização
========================================================= */
populateFavoriteBookSelect();
renderDashboard();
setView("dashboard");

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch((e) => console.warn("Falha ao registrar service worker", e));
  });
}
