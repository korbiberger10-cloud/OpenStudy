(() => {
  'use strict';

  const { icon, SUBJECT_COLORS, SUBJECT_ICON_KEYS, engine, starterData } = window.OpenStudy;
  const {
    esc,
    uid,
    localDateKey,
    addDays,
    diffDays,
    formatRelativeDate,
    formatDueLabel,
    formatInterval,
    shuffle,
    createCard,
    scheduleCard,
    previewIntervals,
    getCardStatus,
    isCardDue,
    computeSetStats,
    computeOverallMastery,
    computeSrsTiers,
    computeStreak,
    buildQuizQuestion,
    gradeTypedAnswer,
    extractKeywords,
    analyzeMaterial,
    parseDelimitedCards,
    formatSetAsCSV,
    formatSetAsTSV,
    formatSetAsMarkdown,
    migrateState,
    clamp,
    buildStudyQueue,
    buildLearningPlan,
    matchesSearch,
    normalizeForSearch,
    sortSets,
    summarizeStudySession,
    summarizeActivity,
    parseBackupPayload,
    lastNDays,
    formatMinutes,
    safeStorage,
    formatCardHtml,
    buildAnswerScaffold,
    hasClozeSyntax,
    stripClozeSyntax,
    setHaystack
  } = engine;

  const STORE_KEY = 'openstudy.v2';
  const LEGACY_KEY = 'openstudy.v1';
  const FOCUS_KEY = 'openstudy.focus';
  const REMINDER_KEY = 'openstudy.reminder';
  const RING_CIRCUMFERENCE = 2 * Math.PI * 38; // 238.76

  const MODE_LABELS = {
    cards: 'Karteikarten',
    quiz: 'Quiz',
    write: 'Schreiben',
    match: 'Zuordnen',
    focus: 'Fokus-Timer'
  };

  const PAGE_LABELS = {
    home: 'Heute',
    library: 'Bibliothek',
    plan: 'Planer',
    progress: 'Statistik'
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  // ---- Application State ----

  const storage = safeStorage('localStorage');
  let storageBlocked = !storage;

  let state = loadState();
  let currentPage = 'home';
  let activeSetId = null;
  let activeDetailTab = 'cards';
  let activeDetailScope = 'all';
  let detailSearchTerm = '';
  let detailCardFilter = 'all';
  let detailHideAnswers = false;

  let activeFilter = 'Alle';
  let activeSubject = null;
  let librarySearchTerm = '';
  let librarySort = 'recent';
  let progressPeriod = '7';
  let masterySubject = 'ALL';
  let notificationsOpen = false;

  let modalPreviousFocus = null;
  let modalCancelHook = null;
  let studyPreviousFocus = null;
  let palettePreviousFocus = null;
  let paletteItems = [];
  let paletteIndex = 0;

  let study = null;
  let studyClockInterval = null;

  // Fokus-Timer: eine Uhr, zwei Orte (Popover im Topbar + Widget in der Seitenspalte)
  const focusTimer = {
    presetMinutes: 25,
    remainingSec: 25 * 60,
    elapsedTotalSec: 0,
    elapsedLoggedSec: 0,
    running: false,
    intervalId: null,
    lastTickAt: 0,
    breakMode: false
  };

  function readStorage(key) {
    if (!storage) return null;
    try {
      return storage.getItem(key);
    } catch {
      return null;
    }
  }

  function writeStorage(key, value) {
    if (!storage) return false;
    try {
      storage.setItem(key, value);
      storageBlocked = false;
      return true;
    } catch {
      storageBlocked = true;
      return false;
    }
  }

  function loadState() {
    const todayKey = localDateKey();
    const rawV2 = readStorage(STORE_KEY);
    if (rawV2) {
      try {
        return migrateState(JSON.parse(rawV2), starterData.createDefaultState, todayKey);
      } catch {
        // Nie stillschweigend verwerfen – beschädigte Daten als Kopie sichern.
        writeStorage(`openstudy.corrupt.${Date.now()}`, rawV2);
      }
    }
    const rawV1 = readStorage(LEGACY_KEY);
    if (rawV1) {
      try {
        const migrated = migrateState(JSON.parse(rawV1), starterData.createDefaultState, todayKey);
        writeStorage(STORE_KEY, JSON.stringify(migrated));
        return migrated;
      } catch {
        writeStorage(`openstudy.corrupt.v1.${Date.now()}`, rawV1);
      }
    }
    return starterData.createDefaultState(todayKey);
  }

  function save() {
    const ok = writeStorage(STORE_KEY, JSON.stringify(state));
    if (!ok && storageBlocked) {
      toast(
        storage
          ? 'Speicher voll – bitte exportiere ein Backup und lösche alte Notizen.'
          : 'Dieser Browser blockiert lokalen Speicher. Änderungen gelten nur bis zum Neuladen.',
        { type: 'error', duration: 6000 }
      );
    }
    return ok;
  }

  function storageUsageBytes() {
    const str = readStorage(STORE_KEY) || JSON.stringify(state);
    try {
      return new Blob([str]).size;
    } catch {
      return str.length * 2;
    }
  }

  async function storageQuotaInfo() {
    const used = storageUsageBytes();
    try {
      if (navigator.storage?.estimate) {
        const { usage, quota } = await navigator.storage.estimate();
        if (quota) return { used, quota, pct: Math.min(100, (used / quota) * 100) };
      }
    } catch {
      /* nicht verfügbar */
    }
    return { used, quota: 5 * 1024 * 1024, pct: Math.min(100, (used / (5 * 1024 * 1024)) * 100) };
  }

  // ---- Kleine, wiederverwendbare Helfer ----

  function getSet(id) {
    return state.sets.find((s) => s.id === id) || null;
  }

  function getSubjectMeta(name) {
    const found = state.subjects.find((s) => s.name === name);
    return found || { name: name || 'Allgemein', color: 'slate', icon: 'bookOpen' };
  }

  function ensureSubject(name, color = 'sky', iconKey = 'bookOpen') {
    const clean = String(name || '').trim().slice(0, 32);
    if (!clean) return 'Allgemein';
    const existing = state.subjects.find((s) => s.name.toLocaleLowerCase('de') === clean.toLocaleLowerCase('de'));
    if (!existing) {
      state.subjects.push({ name: clean, color, icon: iconKey });
      return clean;
    }
    return existing.name;
  }

  function addRecent(id) {
    state.recent = [id, ...state.recent.filter((x) => x !== id)].slice(0, 25);
  }

  function logActivity({ minutes = 0, cards = 0, correct = 0, dateKey = localDateKey() }) {
    if (!state.activityLog[dateKey]) {
      state.activityLog[dateKey] = { minutes: 0, cards: 0, correct: 0 };
    }
    const entry = state.activityLog[dateKey];
    entry.minutes += minutes;
    entry.cards += cards;
    entry.correct += correct;
    state.totals.minutes += minutes;
    state.totals.cards += cards;
    state.totals.correct += correct;
  }

  function dateLong(date) {
    return new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }).format(date);
  }

  function weekdayShort(dateOrKey) {
    const d = typeof dateOrKey === 'string' ? engine.parseDateKey(dateOrKey) : dateOrKey;
    return new Intl.DateTimeFormat('de-DE', { weekday: 'short' }).format(d).replace('.', '');
  }

  function dayMonthShort(dateOrKey) {
    const d = typeof dateOrKey === 'string' ? engine.parseDateKey(dateOrKey) : dateOrKey;
    return new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' }).format(d).replace('.', '');
  }

  function todayGoal() {
    return state.profile.dailyGoalMinutes || 20;
  }

  function openTasks() {
    return state.tasks.filter((t) => !t.done);
  }

  function nextExam() {
    const todayKey = localDateKey();
    return state.exams
      .filter((ex) => diffDays(todayKey, ex.date) >= 0)
      .sort((a, b) => a.date.localeCompare(b.date))[0] || null;
  }

  /** Baut eine aus vier Segmenten bestehende SRS-Leiste (gemeistert → neu). */
  function srsBarMarkup(tiers, { height = 0 } = {}) {
    const total = tiers.total || 0;
    const style = height ? ` style="height:${height}px"` : '';
    if (!total) {
      return `<div class="srs-bar" role="img" aria-label="Noch keine Karten"${style}><span class="srs-seg-mastered" style="width:0"></span></div>`;
    }
    const segment = (cls, n) =>
      n > 0 ? `<span class="${cls}" style="width:${(n / total) * 100}%"></span>` : '';
    return `<div class="srs-bar" role="img" aria-label="${tiers.mastered} gemeistert, ${tiers.consolidated} gefestigt, ${tiers.learning} im Aufbau, ${tiers.fresh} neu"${style}>${
      segment('srs-seg-mastered', tiers.mastered) +
      segment('srs-seg-consolidated', tiers.consolidated) +
      segment('srs-seg-learning', tiers.learning)
    }</div>`;
  }

  function srsDotsMarkup(box) {
    const value = clamp(Number(box) || 0, 0, 4);
    return `<span class="srs-dots" role="img" aria-label="SM-2 Stufe ${value} von 4">${[1, 2, 3, 4]
      .map((n) => `<i class="${n <= value ? 'on' : ''}"></i>`)
      .join('')}</span>`;
  }

  // ---- Theme ----

  function resolvedTheme() {
    const pref = state.profile.theme || 'light';
    if (pref === 'system') {
      return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return pref;
  }

  function applyTheme() {
    const active = resolvedTheme();
    document.documentElement.setAttribute('data-theme', active);
    const meta = $('#meta-theme-color');
    if (meta) meta.setAttribute('content', active === 'dark' ? '#131413' : '#f6f4ef');
    const toggleBtn = $('#theme-toggle');
    if (toggleBtn) {
      const pref = state.profile.theme || 'light';
      const next = pref === 'light' ? 'dark' : pref === 'dark' ? 'system' : 'light';
      toggleBtn.innerHTML = icon(active === 'dark' ? 'sun' : 'moon', 18);
      toggleBtn.title = `Design: ${themeCycleLabel(pref)} · weiter zu ${themeCycleLabel(next)}`;
      toggleBtn.setAttribute('aria-label', toggleBtn.title);
    }
  }

  function themeCycleLabel(pref) {
    return pref === 'system' ? 'Systemdesign' : pref === 'dark' ? 'Dunkles Design' : 'Helles Design';
  }

  function toggleThemeQuick() {
    const current = state.profile.theme || 'light';
    const next = current === 'light' ? 'dark' : current === 'dark' ? 'system' : 'light';
    state.profile.theme = next;
    save();
    applyTheme();
    toast(`${themeCycleLabel(next)} aktiv.`);
  }

  // ---- Icons & Toasts ----

  function hydrateIcons(root = document) {
    $$('[data-icon]', root).forEach((el) => {
      const name = el.dataset.icon;
      const size = Number(el.dataset.size) || 18;
      if (name && !el.querySelector('svg')) el.innerHTML = icon(name, size);
    });
  }

  function toast(message, { type = '', duration = 3400, undo = null } = {}) {
    const region = $('#toast-region');
    if (!region) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`.trim();
    const span = document.createElement('span');
    span.textContent = message;
    el.appendChild(span);

    let timer = null;
    const remove = () => {
      if (timer) clearTimeout(timer);
      el.remove();
    };

    if (typeof undo === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toast-undo';
      btn.textContent = 'Rückgängig';
      btn.addEventListener('click', () => {
        undo();
        remove();
      });
      el.appendChild(btn);
      duration = Math.max(duration, 5200);
    }

    region.appendChild(el);
    [...region.children].slice(0, -3).forEach((node) => node.remove());
    timer = setTimeout(remove, clamp(duration, 1500, 9000));
    if (type === 'error') el.setAttribute('role', 'alert');
  }

  // ---- Backup & Download ----

  function buildBackupPayload() {
    return JSON.stringify(
      { app: 'OpenStudy', version: engine.STORE_VERSION, exportedAt: new Date().toISOString(), data: state },
      null,
      2
    );
  }

  function exportFullBackup() {
    downloadFile(`openstudy-backup-${localDateKey()}.json`, buildBackupPayload(), 'application/json;charset=utf-8');
    toast('Backup heruntergeladen.', { type: 'success' });
  }

  function downloadFile(filename, content, mimeType = 'text/plain;charset=utf-8') {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function slugify(str) {
    return String(str || 'lernset')
      .toLocaleLowerCase('de')
      .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'lernset';
  }

  // ---- Navigation ----

  function setMobileSidebar(open) {
    $('#sidebar').classList.toggle('mobile-open', open);
    $('#sidebar-backdrop').classList.toggle('hidden', !open);
    $('#mobile-menu').setAttribute('aria-expanded', String(open));
  }

  function updateBreadcrumbs() {
    const nav = $('#breadcrumbs');
    if (!nav) return;
    if (currentPage === 'detail' && activeSetId) {
      const set = getSet(activeSetId);
      nav.innerHTML = `
        <button type="button" class="crumb-root" data-page="home">OpenStudy</button>
        <span class="crumb-slash" aria-hidden="true">/</span>
        <button type="button" class="crumb-link" data-page="library">Bibliothek</button>
        <span class="crumb-slash" aria-hidden="true">/</span>
        <b id="breadcrumb-current">${esc(set ? set.title : 'Lernset')}</b>
      `;
      return;
    }
    nav.innerHTML = `
      <button type="button" class="crumb-root" data-page="home">OpenStudy</button>
      <span class="crumb-slash" aria-hidden="true">/</span>
      <b id="breadcrumb-current">${esc(PAGE_LABELS[currentPage] || 'Heute')}</b>
    `;
  }

  function goPage(name, { setId = null, resetSubject = true } = {}) {
    if (name === 'detail') {
      const target = setId ? getSet(setId) : getSet(activeSetId);
      if (!target) {
        goPage('library');
        return;
      }
      if (activeSetId !== target.id) {
        activeSetId = target.id;
        activeDetailTab = 'cards';
        activeDetailScope = 'all';
        detailSearchTerm = '';
        detailCardFilter = 'all';
        detailHideAnswers = false;
      }
      addRecent(target.id);
      save();
    }

    currentPage = name;
    if (name !== 'library' && resetSubject) activeSubject = null;

    $$('.page').forEach((p) => p.classList.toggle('active-page', p.id === `page-${name}`));
    const navKey = name === 'detail' ? 'library' : name;
    $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.page === navKey));
    $$('.mbn-item').forEach((b) => b.classList.toggle('active', b.dataset.page === navKey));

    closeNotifications();
    toggleFocusPopover(false);
    setMobileSidebar(false);
    renderSubjects();
    renderSidebarMeta();
    updateBreadcrumbs();

    if (name === 'home') renderHome();
    if (name === 'library') renderLibrary();
    if (name === 'detail') renderDetail();
    if (name === 'plan') renderPlan();
    if (name === 'progress') renderProgress();

    updateDocumentTitle();
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  }

  function updateDocumentTitle() {
    const label = currentPage === 'detail' ? getSet(activeSetId)?.title || 'Lernset' : PAGE_LABELS[currentPage];
    if (label) document.title = `${label} · OpenStudy`;
  }

  // ---- Sidebar: Profil, Fächer, Zähler ----

  function renderProfileBadges() {
    const name = state.profile.name || 'Lernender';
    const initial = name.charAt(0).toLocaleUpperCase('de') || 'L';
    const tone = `tone-${state.profile.avatarColor || 'peach'}`;
    const sbAvatar = $('#sidebar-avatar');
    if (sbAvatar) {
      sbAvatar.textContent = initial;
      sbAvatar.className = `avatar ${tone}`;
    }
    const sbName = $('#sidebar-name');
    if (sbName) sbName.textContent = name;
  }

  function renderSidebarMeta() {
    const todayKey = localDateKey();
    const minutes = state.activityLog[todayKey]?.minutes || 0;
    const goal = todayGoal();
    const meta = $('#sidebar-goal-meta');
    if (meta) {
      meta.textContent = `${minutes} / ${goal} Min. heute`;
      const pct = Math.min(100, Math.round((minutes / Math.max(1, goal)) * 100));
      meta.title = `Tagesziel: ${pct}% erreicht`;
    }

    const setCount = $('#set-count');
    if (setCount) setCount.textContent = String(state.sets.length);

    const due = computeOverallMastery(state.sets, todayKey).due;
    const dueBadge = $('#home-due-badge');
    if (dueBadge) {
      dueBadge.textContent = String(due);
      dueBadge.classList.toggle('hidden', due === 0);
    }

    const openCount = openTasks().length;
    const planBadge = $('#plan-badge');
    if (planBadge) {
      planBadge.textContent = String(openCount);
      planBadge.classList.toggle('hidden', openCount === 0);
    }
  }

  function renderSubjects() {
    const list = $('#subject-list');
    if (!list) return;
    list.innerHTML = state.subjects
      .map((s) => {
        const count = state.sets.filter((set) => set.subject === s.name).length;
        const isActive = currentPage === 'library' && activeSubject === s.name;
        return `
          <button type="button" class="subject-item ${isActive ? 'subject-active' : ''}"
            data-subject="${esc(s.name)}" title="${esc(s.name)} · ${count} Lernset${count === 1 ? '' : 's'}"
            aria-label="Nach Fach ${esc(s.name)} filtern (${count} Lernsets)">
            <i class="subject-dot dot-${esc(s.color || 'slate')}"></i>
            <span class="subject-item-name">${esc(s.name)}</span>
            <span class="subject-item-count">${count}</span>
          </button>
        `;
      })
      .join('');
  }

  // ---- Lernsets: Karten & Listen ----

  function setCardMarkup(set, listView = false) {
    const stats = computeSetStats(set);
    const meta = getSubjectMeta(set.subject);
    const tiers = computeSrsTiers([set]);
    const lastLabel = set.lastStudiedAt ? formatRelativeDate(set.lastStudiedAt) : 'Noch neu';
    const dueBadge = stats.total === 0
      ? `<span class="badge badge-new">Leer</span>`
      : stats.due > 0
        ? `<span class="badge badge-due">${stats.due} fällig</span>`
        : `<span class="badge badge-done">Aktuell</span>`;

    if (listView) {
      return `
        <article class="set-card" data-open-set="${esc(set.id)}" tabindex="0" aria-label="${esc(set.title)} öffnen">
          <span class="subject-icon tone-${esc(meta.color)}">${icon(meta.icon, 20)}</span>
          <div class="set-card-main">
            <h3 class="set-title">${esc(set.title)}</h3>
            <div class="set-meta">
              <span>${esc(set.subject)}</span>
              <span>·</span>
              <span>${stats.total} Karte${stats.total === 1 ? '' : 'n'}</span>
              <span>·</span>
              <span>${esc(lastLabel)}</span>
              ${dueBadge}
            </div>
          </div>
          <div class="set-progress-wrap">
            <div class="set-progress-head"><span>Beherrschung</span><b>${stats.progress}%</b></div>
            ${srsBarMarkup(tiers)}
          </div>
          <div class="set-list-actions">
            <button type="button" class="favorite-button ${set.favorite ? 'favorited' : ''}" data-favorite="${esc(set.id)}" aria-label="${set.favorite ? 'Aus Merkliste entfernen' : 'Auf Merkliste setzen'}">
              ${icon(set.favorite ? 'starFilled' : 'star', 17)}
            </button>
            <button type="button" class="set-action ${stats.due > 0 ? 'has-due' : ''}" data-study="${esc(set.id)}" data-study-scope="${stats.due > 0 ? 'due' : 'all'}">Lernen</button>
          </div>
        </article>
      `;
    }

    return `
      <article class="set-card" data-open-set="${esc(set.id)}" tabindex="0" aria-label="${esc(set.title)} öffnen">
        <div class="set-card-top">
          <span class="subject-icon tone-${esc(meta.color)}">${icon(meta.icon, 20)}</span>
          <div class="set-card-top-right">
            ${dueBadge}
            <button type="button" class="favorite-button ${set.favorite ? 'favorited' : ''}" data-favorite="${esc(set.id)}" aria-label="${set.favorite ? 'Aus Merkliste entfernen' : 'Auf Merkliste setzen'}">
              ${icon(set.favorite ? 'starFilled' : 'star', 17)}
            </button>
          </div>
        </div>
        <h3 class="set-title" title="${esc(set.title)}">${esc(set.title)}</h3>
        <div class="set-meta">
          <span>${esc(set.subject)}</span>
          <span>·</span>
          <span>${esc(lastLabel)}</span>
        </div>
        <div class="set-progress-wrap">
          <div class="set-progress-head">
            <span>Beherrschung</span>
            <b>${stats.progress}%</b>
          </div>
          ${srsBarMarkup(tiers)}
        </div>
        <div class="set-footer">
          <span class="card-count">${stats.total} Karte${stats.total === 1 ? '' : 'n'} · ${stats.mastered} sitzen</span>
          <button type="button" class="set-action ${stats.due > 0 ? 'has-due' : ''}" data-study="${esc(set.id)}" data-study-scope="${stats.due > 0 ? 'due' : 'all'}">
            ${stats.due > 0 ? 'Lernen' : 'Üben'} →
          </button>
        </div>
      </article>
    `;
  }

  function emptyStateMarkup({ icon: iconName = 'layers', title, text, actions = '' }) {
    return `
      <div class="empty-state">
        <div class="empty-icon" data-icon="${esc(iconName)}" data-size="22"></div>
        <h3>${esc(title)}</h3>
        <p>${esc(text)}</p>
        ${actions ? `<div class="empty-actions">${actions}</div>` : ''}
      </div>
    `;
  }

  // ---- Aufgaben-Zeile (Home & Planer teilen sich das Markup) ----

  function taskItemMarkup(task) {
    const linked = task.setId ? getSet(task.setId) : null;
    const modeLabel = MODE_LABELS[task.mode] || 'Karteikarten';
    return `
      <div class="task-item ${task.done ? 'done' : ''}">
        <button type="button" class="task-check ${task.done ? 'checked' : ''}" data-toggle-task="${esc(task.id)}"
          aria-pressed="${task.done}" aria-label="${task.done ? 'Als offen markieren' : 'Als erledigt markieren'}">
          ${task.done ? icon('check', 12) : ''}
        </button>
        <div class="task-body">
          <span class="task-title">${esc(task.title)}</span>
          <span class="task-meta">${esc(task.subject || linked?.subject || 'Allgemein')} · ${Number(task.minutes) || 10} min${linked ? ` · ${esc(modeLabel)}` : ''}</span>
        </div>
        <div class="task-actions">
          ${linked && !task.done ? `<button type="button" class="set-action" data-study="${esc(linked.id)}" data-study-mode="${esc(task.mode || 'cards')}">Starten</button>` : ''}
          <button type="button" class="icon-button subtle-icon-btn" data-delete-task="${esc(task.id)}" title="Aufgabe entfernen" aria-label="Aufgabe entfernen">${icon('x', 15)}</button>
        </div>
      </div>
    `;
  }

  function quickTaskFormMarkup(placeholder) {
    return `
      <form class="quick-task-form" data-quick-task-form novalidate>
        <span class="qte-plus" data-icon="plus" data-size="14"></span>
        <input type="text" name="title" maxlength="90" autocomplete="off" placeholder="${esc(placeholder)}" aria-label="Neue Aufgabe">
        <button type="submit" class="button primary-button btn-xs">Hinzufügen</button>
      </form>
    `;
  }

  function addTaskFromInput(input) {
    const title = String(input?.value || '').trim();
    if (!title) return false;
    state.tasks.push({
      id: uid('task'),
      title: title.slice(0, 90),
      setId: null,
      subject: 'Allgemein',
      mode: 'cards',
      minutes: 10,
      done: false,
      date: localDateKey()
    });
    save();
    return true;
  }

  // ---- Seite: Heute ----

  function renderHome() {
    const now = new Date();
    const todayKey = localDateKey(now);
    const hour = now.getHours();
    const greeting = hour < 11 ? 'Guten Morgen' : hour < 18 ? 'Guten Tag' : 'Guten Abend';
    const userName = state.profile.name && state.profile.name !== 'Lernender' ? `, ${state.profile.name}` : '';
    const overall = computeOverallMastery(state.sets, todayKey);
    const goal = todayGoal();
    const todayMinutes = state.activityLog[todayKey]?.minutes || 0;
    const streak = computeStreak(state.activityLog, todayKey);

    $('#home-heading').textContent = `${greeting}${userName}`;
    $('#date-label').textContent = dateLong(now);

    const dueText = overall.due > 0
      ? `${overall.due} Karte${overall.due === 1 ? '' : 'n'} warten heute auf eine kurze Wiederholung.`
      : state.sets.length
        ? 'Nichts überfällig – ein guter Moment für eine freie Runde oder neues Material.'
        : 'Lege dein erstes Lernset an und baue dir einen eigenen Lernrhythmus.';
    $('#home-subtitle').textContent = dueText;

    const ctaLabel = $('#home-primary-cta-label');
    if (ctaLabel) {
      ctaLabel.textContent = overall.due > 0
        ? `Fällige wiederholen (${Math.min(10, overall.due)})`
        : 'Freie Runde starten';
    }

    renderHomeDesk(overall, goal, todayMinutes, streak);
    renderHomePlan();
    renderHomeStreak(streak, todayKey);
    renderGoalWidget(goal, todayMinutes, streak);
    renderFocusTimerUI();
    renderHomeForecast(todayKey);
    renderContinueSets();

    const streakPill = $('#home-streak-pill');
    if (streakPill) {
      const show = streak.current > 0;
      streakPill.classList.toggle('hidden', !show);
      if (show) {
        streakPill.innerHTML = `<span data-icon="flame" data-size="13"></span><b>${streak.current}</b> ${streak.current === 1 ? 'Tag' : 'Tage'} in Folge`;
        hydrateIcons(streakPill);
      }
    }

    renderSidebarMeta();
    renderNotificationsBadge();
  }

  function renderContinueSets() {
    const mount = $('#continue-sets');
    if (!mount) return;
    if (!state.sets.length) {
      mount.innerHTML = emptyStateMarkup({
        icon: 'layers',
        title: 'Dein Lernraum ist noch leer',
        text: 'Erstelle ein Lernset aus Notizen, Markdown oder einer CSV-Liste – alles bleibt lokal.',
        actions: '<button type="button" class="button primary-button" data-new="true">Erstes Lernset anlegen</button>'
      });
      hydrateIcons(mount);
      return;
    }
    const sorted = state.sets.slice().sort((a, b) => {
      const ia = state.recent.indexOf(a.id);
      const ib = state.recent.indexOf(b.id);
      return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
    });
    mount.innerHTML = sorted.slice(0, 3).map((s) => setCardMarkup(s)).join('');
  }

  /** Der tägliche Arbeitstisch: Kennzahlen, Prüfungsband und Etappen. */
  function renderHomeDesk(overall, goal, todayMinutes, streak) {
    const mount = $('#home-desk');
    if (!mount) return;
    const todayKey = localDateKey();
    const tiers = computeSrsTiers(state.sets);

    const dueSets = state.sets
      .map((s) => ({ s, stats: computeSetStats(s, todayKey) }))
      .filter((x) => x.stats.due > 0)
      .sort((a, b) => b.stats.due - a.stats.due);

    const plan = buildLearningPlan(
      dueSets.map(({ s, stats }) => ({ id: s.id, title: s.title, subject: s.subject, due: stats.due })),
      { dailyGoalMinutes: goal }
    );

    const exam = nextExam();
    const examDays = exam ? diffDays(todayKey, exam.date) : null;
    const examBar = exam
      ? `<div class="desk-exam-bar">
           <span class="desk-exam-bar-left">
             <span data-icon="award" data-size="14"></span>
             <span class="desk-exam-tag">${examDays === 0 ? 'HEUTE' : examDays === 1 ? 'MORGEN' : `IN ${examDays} TAGEN`}</span>
             <span><b>${esc(exam.title)}</b> · ${esc(exam.subject)}</span>
           </span>
           <button type="button" class="text-link" data-go="plan">Plan ansehen →</button>
         </div>`
      : '';

    const metrics = `
      <div class="desk-metrics">
        <div class="desk-metric-cell"><span>Heute fällig</span><b class="${overall.due ? 'tone-due' : ''}">${overall.due}</b></div>
        <div class="desk-metric-cell"><span>Karten gesamt</span><b>${overall.total}</b></div>
        <div class="desk-metric-cell"><span>Sicher beherrscht</span><b>${tiers.masteredPct}%</b></div>
        <div class="desk-metric-cell"><span>Tagesziel</span><b>${todayMinutes}<small style="font-size:11px;color:var(--muted)"> / ${goal} min</small></b></div>
      </div>
    `;

    const stages = plan.blocks.length
      ? `<div class="desk-stages">
           <div class="desk-stages-head">
             <span>Deine Etappen für die nächsten ${plan.totalMinutes} Minuten</span>
             <button type="button" class="button primary-button btn-xs" data-launch-plan="1">
               ${icon('play', 12)}<span>Ganze Etappenfolge</span>
             </button>
           </div>
           <ol class="stage-list">
             ${plan.blocks.map((b, idx) => `
               <li class="stage-row">
                 <span class="stage-num">${String(idx + 1).padStart(2, '0')}</span>
                 <span class="stage-copy" data-open-set="${esc(b.setId)}" title="Lernset öffnen">
                   <b>${esc(b.title)}</b>
                   <small>${esc(b.subject)} · ${esc(MODE_LABELS[b.mode] || 'Karteikarten')} · ca. ${b.cards} Karten</small>
                 </span>
                 <span class="stage-meta-pill">${b.minutes} min</span>
                 <button type="button" class="set-action" data-study="${esc(b.setId)}" data-study-mode="${esc(b.mode)}" data-study-scope="due">Starten</button>
               </li>
             `).join('')}
           </ol>
           <p class="desk-margin-note">
             <span>${esc(starterData.QUOTES[state.quoteIndex % starterData.QUOTES.length].text)}</span>
             <button type="button" class="ghost-inline-btn" id="next-quote-btn" aria-label="Anderen Merksatz zeigen">Anderer Satz</button>
           </p>
         </div>`
      : '';

    const clearState = !plan.blocks.length
      ? `<div class="desk-stages">
           <div class="empty-state" style="padding:26px 16px 18px">
             <div class="empty-icon" data-icon="${overall.due ? 'flag' : 'checkCircle'}" data-size="22"></div>
             <h3>${overall.due ? 'Nur noch schwierige Karten' : 'Alles im grünen Bereich'}</h3>
             <p>${overall.due
               ? 'Für heute ist die Wiederholungslast verteilt. Markierte Karten kannst du zusätzlich in einer freien Runde festigen.'
               : state.sets.length
                 ? `Nichts ist überfällig. ${streak.current > 0 ? `Deine Serie steht bei ${streak.current} Tagen.` : 'Ein kurzer Durchgang hält die Intervalle stabil.'}`
                 : 'Sobald du ein Lernset anlegst, erscheint hier dein Tagesplan.'}</p>
             <div class="empty-actions">
               <button type="button" class="button primary-button btn-sm" data-quick-review="1">Freie Runde üben</button>
               ${state.sets.length ? '<button type="button" class="button secondary-button btn-sm" data-new="true">Neues Set anlegen</button>' : ''}
             </div>
           </div>
         </div>`
      : '';

    mount.innerHTML = `
      <section class="desk-panel ${plan.blocks.length ? '' : 'is-clear'}" aria-labelledby="home-desk-title">
        <div class="desk-top">
          <div class="desk-intro">
            <h2 id="home-desk-title">${plan.blocks.length ? 'Heute am Schreibtisch' : 'Heute ist Luft'}</h2>
            <p>${plan.blocks.length
              ? `Aus ${dueSets.length} Lernset${dueSets.length === 1 ? '' : 's'} ergibt sich eine ruhige Etappenfolge – jede Etappe startet direkt im passenden Modus.`
              : 'Keine fälligen Karten. Du kannst frei üben, ein Set aufräumen oder neues Material einsortieren.'}</p>
          </div>
          ${plan.blocks.length ? `<button type="button" class="button secondary-button btn-sm hide-xs" data-focus-preset="${Math.max(15, Math.min(45, plan.totalMinutes))}">
            ${icon('clock', 14)}<span>${plan.totalMinutes} min fokussiert</span>
          </button>` : ''}
        </div>
        ${metrics}
        ${examBar}
        ${stages}
        ${clearState}
      </section>
    `;
    hydrateIcons(mount);
  }

  function renderHomePlan() {
    const mount = $('#home-plan-container');
    if (!mount) return;
    const open = openTasks();
    const done = state.tasks.filter((t) => t.done);
    const subtitle = $('#home-plan-subtitle');
    if (subtitle) {
      subtitle.textContent = open.length
        ? `${open.length} offen · ${done.length} erledigt`
        : done.length
          ? `Alles erledigt · ${done.length} abgehakt`
          : 'Noch keine Aufgaben';
    }
    const list = [...open, ...done].slice(0, 5);
    mount.innerHTML = `
      <div class="quick-task-panel">
        ${quickTaskFormMarkup('Aufgabe für heute notieren …')}
        ${list.length
          ? `<div class="quick-task-list">${list.map((t) => taskItemMarkup(t)).join('')}</div>`
          : `<div class="quick-task-empty">Noch nichts geplant. Notiere oben, was heute dran ist – oder lass dir im Planer Vorschläge aus fälligen Karten bauen.</div>`}
      </div>
    `;
    hydrateIcons(mount);
    const form = $('[data-quick-task-form]', mount);
    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('input[name="title"]', form);
      if (!addTaskFromInput(input)) {
        input?.focus();
        return;
      }
      renderHomePlan();
      renderSidebarMeta();
      const next = $('[data-quick-task-form] input[name="title"]');
      next?.focus();
    });
  }

  function renderHomeStreak(streak, todayKey) {
    const count = $('#streak-count');
    if (count) count.textContent = streak.current === 1 ? '1 Tag Serie' : `${streak.current} Tage Serie`;
    const hint = $('#streak-hint');
    if (hint) {
      hint.textContent = streak.studiedToday
        ? `Heute gesichert · Bestwert ${streak.best}`
        : streak.current > 0
          ? 'Heute lernen hält die Serie'
          : 'Erste Einheit startet die Serie';
    }
    const dots = $('#streak-dots');
    if (!dots) return;
    dots.innerHTML = Array.from({ length: 7 }, (_, i) => {
      const key = addDays(todayKey, -(6 - i));
      const entry = state.activityLog[key] || {};
      const done = (entry.minutes || 0) > 0 || (entry.cards || 0) > 0;
      const d = engine.parseDateKey(key);
      const label = `${weekdayShort(d)} ${dayMonthShort(d)}`;
      return `<span class="day-pill ${done ? 'done' : ''} ${i === 6 ? 'today-dot' : ''}" title="${esc(label)}: ${entry.minutes || 0} min, ${entry.cards || 0} Karten">
        <span>${esc(weekdayShort(d).charAt(0))}</span><i></i>
      </span>`;
    }).join('');
  }

  function renderGoalWidget(goal, todayMinutes, streak) {
    const ratio = goal > 0 ? Math.min(1, todayMinutes / goal) : 0;
    const circle = $('#goal-ring-circle');
    if (circle) {
      circle.style.strokeDashoffset = (RING_CIRCUMFERENCE * (1 - ratio)).toFixed(2);
      circle.classList.toggle('goal-met', todayMinutes >= goal);
    }
    const minutesEl = $('#goal-minutes');
    if (minutesEl) minutesEl.textContent = String(todayMinutes);
    const targetEl = $('#goal-target-label');
    if (targetEl) targetEl.textContent = `/ ${goal} min`;

    const status = $('#goal-status');
    const copy = $('#goal-copy-text');
    if (status && copy) {
      if (todayMinutes >= goal) {
        status.textContent = 'Tagesziel erreicht';
        copy.textContent = 'Alles Weitere ist Zugabe – gönn dir eine Pause.';
      } else if (todayMinutes > 0) {
        status.textContent = `Noch ${goal - todayMinutes} Minuten`;
        copy.textContent = streak.current > 0 ? 'Deine Serie ist heute schon gesichert.' : 'Du bist mittendrin – bleib dran.';
      } else {
        status.textContent = 'Noch nichts gezählt';
        copy.textContent = `Schon ${Math.min(goal, 10)} Minuten Wiederholung bringen dich heute weiter.`;
      }
    }
  }

  function renderHomeForecast(todayKey) {
    const mount = $('#home-forecast-mini');
    if (!mount) return;
    const days = Array.from({ length: 7 }, (_, i) => {
      const key = addDays(todayKey, i);
      let count = 0;
      for (const set of state.sets) {
        for (const card of set.cards) {
          if (i === 0 ? isCardDue(card, todayKey) : card.dueAt === key) count += 1;
        }
      }
      return { key, count, isToday: i === 0 };
    });
    const max = Math.max(4, ...days.map((d) => d.count));
    mount.innerHTML = `
      <div class="mini-forecast-bars">
        ${days.map((d) => `
          <div class="mf-col ${d.isToday ? 'is-today' : ''}" title="${esc(weekdayShort(d.key))} ${esc(dayMonthShort(d.key))}: ${d.count} Karten">
            <span class="mf-val">${d.count}</span>
            <span class="mf-track"><span class="mf-fill" style="height:${Math.max(6, Math.round((d.count / max) * 100))}%"></span></span>
            <span class="mf-day">${esc(d.isToday ? 'Heute' : weekdayShort(d.key).slice(0, 2))}</span>
          </div>
        `).join('')}
      </div>
      <p class="mini-forecast-note">${days.slice(1).reduce((sum, d) => sum + d.count, 0)} Karten in den nächsten sechs Tagen geplant.</p>
    `;
  }

  // ---- Seite: Bibliothek ----

  function renderLibrary() {
    const todayKey = localDateKey();
    const term = librarySearchTerm.trim();

    const libInput = $('#library-search');
    if (libInput && libInput.value !== librarySearchTerm) libInput.value = librarySearchTerm;
    $('#clear-library-search')?.classList.toggle('hidden', !librarySearchTerm);
    $('#library-slash-hint')?.classList.toggle('hidden', Boolean(librarySearchTerm) || document.activeElement === libInput);

    $('#all-count').textContent = state.sets.length;
    $('#due-sets-count').textContent = state.sets.filter((s) => computeSetStats(s, todayKey).due > 0).length;
    $('#fav-count').textContent = state.sets.filter((s) => s.favorite).length;

    // Fach-Pillen
    const pills = $('#library-subject-pills');
    if (pills) {
      const counts = new Map();
      state.sets.forEach((s) => counts.set(s.subject, (counts.get(s.subject) || 0) + 1));
      const options = state.subjects.filter((sub) => counts.get(sub.name) || activeSubject === sub.name);
      pills.innerHTML = `
        <button type="button" class="sub-filter-pill ${activeSubject ? '' : 'active'}" data-filter-subject="">
          Alle Fächer <span class="sub-filter-count">${state.sets.length}</span>
        </button>
        ${options.map((sub) => `
          <button type="button" class="sub-filter-pill ${activeSubject === sub.name ? 'active' : ''}" data-filter-subject="${esc(sub.name)}">
            <i class="subject-dot dot-${esc(sub.color)}"></i>${esc(sub.name)}
            <span class="sub-filter-count">${counts.get(sub.name) || 0}</span>
          </button>
        `).join('')}
      `;
    }

    // Filter-Tabs
    $$('[data-filter]').forEach((btn) => {
      const sel = btn.dataset.filter === activeFilter;
      btn.classList.toggle('selected', sel);
      btn.setAttribute('aria-selected', String(sel));
    });

    // Chips
    const chips = [];
    if (activeSubject) {
      chips.push(`<span class="filter-chip">Fach: ${esc(activeSubject)}<button type="button" id="clear-subject-chip" aria-label="Fachfilter entfernen">×</button></span>`);
    }
    if (term) {
      chips.push(`<span class="filter-chip">Suche: „${esc(term)}“<button type="button" id="clear-term-chip" aria-label="Suchfilter entfernen">×</button></span>`);
    }
    if (activeFilter !== 'Alle') {
      chips.push(`<span class="filter-chip">Status: ${esc(activeFilter)}<button type="button" id="clear-status-chip" aria-label="Statusfilter entfernen">×</button></span>`);
    }
    const chipBox = $('#active-filter-chips');
    if (chipBox) chipBox.innerHTML = chips.join('');

    // Sortierung
    const sortSelect = $('#sort-select');
    if (sortSelect && sortSelect.value !== librarySort) sortSelect.value = librarySort;

    let list = state.sets.slice();
    if (activeSubject) list = list.filter((s) => s.subject === activeSubject);
    if (activeFilter === 'Fällig') list = list.filter((s) => computeSetStats(s, todayKey).due > 0);
    if (activeFilter === 'Favoriten') list = list.filter((s) => s.favorite);
    if (activeFilter === 'Zuletzt gelernt') list = list.filter((s) => Boolean(s.lastStudiedAt) || state.recent.includes(s.id));
    if (term) list = list.filter((s) => matchesSearch(term, setHaystack(s)));
    list = sortSets(list, librarySort, { recent: state.recent, todayKey });

    const isList = state.viewMode === 'list';
    const grid = $('#library-grid');
    grid.classList.toggle('list-view', isList);
    grid.innerHTML = list.map((s) => setCardMarkup(s, isList)).join('');
    grid.classList.toggle('hidden', list.length === 0);
    hydrateIcons(grid);

    $('#view-grid-btn').classList.toggle('active', !isList);
    $('#view-list-btn').classList.toggle('active', isList);
    $('#view-grid-btn').setAttribute('aria-pressed', String(!isList));
    $('#view-list-btn').setAttribute('aria-pressed', String(isList));

    const hasFilters = Boolean(activeSubject || term || activeFilter !== 'Alle');
    $('#empty-library').classList.toggle('hidden', list.length > 0);
    $('#reset-filters-btn').classList.toggle('hidden', !hasFilters);
    $('#empty-library-text').textContent = hasFilters
      ? `Für „${term || activeSubject || activeFilter}“ gibt es keine Treffer. Prüfe die Schreibweise oder setze die Filter zurück.`
      : 'Du hast noch keine Lernsets. Aus Notizen, Markdown oder CSV wird in wenigen Sekunden ein Lernset.';
    hydrateIcons($('#empty-library'));

    renderSidebarMeta();
    renderSubjects();
  }

  // ---- Seite: Lernset-Detail ----

  function getScopedCards(set, scope) {
    const todayKey = localDateKey();
    if (scope === 'due') return set.cards.filter((c) => isCardDue(c, todayKey));
    if (scope === 'starred') return set.cards.filter((c) => c.starred);
    return set.cards;
  }

  function filteredDetailCards(set) {
    const todayKey = localDateKey();
    const q = detailSearchTerm.trim().toLocaleLowerCase('de');
    return set.cards.filter((c) => {
      if (detailCardFilter === 'due' && !isCardDue(c, todayKey)) return false;
      if (detailCardFilter === 'mastered' && getCardStatus(c) !== 'mastered') return false;
      if (detailCardFilter === 'starred' && !c.starred) return false;
      if (q && !`${c.q} ${c.a} ${c.hint || ''}`.toLocaleLowerCase('de').includes(q)) return false;
      return true;
    });
  }

  function cardRowMarkup(card) {
    const todayKey = localDateKey();
    const isDue = isCardDue(card, todayKey);
    return `
      <article class="card-row-item" data-card-id="${esc(card.id)}">
        <div class="card-row-col">
          <small>Frage</small>
          <div class="card-row-q">${formatCardHtml(card.q)}</div>
          ${card.hint ? `<div class="card-row-hint">Hinweis: ${esc(card.hint)}</div>` : ''}
        </div>
        <div class="card-row-col">
          <small>Antwort</small>
          <div class="card-row-a ${detailHideAnswers ? 'blurred' : ''}" data-peek-answer title="${detailHideAnswers ? 'Antippen zum Aufdecken' : ''}">${formatCardHtml(card.a)}</div>
        </div>
        <div class="card-row-meta">
          <div class="card-row-badges">
            ${srsDotsMarkup(card.box)}
            <span class="badge ${isDue ? 'badge-due' : 'badge-new'}">${esc(formatDueLabel(card, todayKey))}</span>
          </div>
          <div class="card-row-actions">
            <button type="button" class="icon-button subtle-icon-btn" data-speak-text="${esc(`${card.q}. ${card.a}`)}" title="Vorlesen" aria-label="Karte vorlesen">${icon('volume', 15)}</button>
            <button type="button" class="icon-button subtle-icon-btn" data-star-card="${esc(card.id)}" title="${card.starred ? 'Markierung lösen' : 'Als schwierig markieren'}" aria-label="Karte markieren">${icon(card.starred ? 'flagFilled' : 'flag', 15)}</button>
            <button type="button" class="icon-button subtle-icon-btn" data-edit-card="${esc(card.id)}" title="Bearbeiten" aria-label="Karte bearbeiten">${icon('edit', 15)}</button>
            <button type="button" class="icon-button subtle-icon-btn" data-delete-card="${esc(card.id)}" title="Löschen" aria-label="Karte löschen">${icon('trash', 15)}</button>
          </div>
        </div>
      </article>
    `;
  }

  /** Rendert nur die Kartenliste – so bleibt der Fokus in Suchfeld und Composer. */
  function renderDetailCardList() {
    const mount = $('#detail-card-list');
    const set = getSet(activeSetId);
    if (!mount || !set) return;
    const cards = filteredDetailCards(set);
    const metaRow = $('#detail-list-meta');
    const stats = computeSetStats(set);
    if (metaRow) {
      metaRow.innerHTML = `
        <span>${cards.length} von ${set.cards.length} Karten sichtbar${detailSearchTerm.trim() ? ` · Suche „${esc(detailSearchTerm.trim())}“` : ''}</span>
        <span>${stats.due} fällig · ${stats.mastered} gefestigt</span>
      `;
    }
    if (!cards.length) {
      mount.innerHTML = emptyStateMarkup({
        icon: 'fileText',
        title: 'Keine Karten in dieser Ansicht',
        text: 'Passe Suche oder Filter an – oder schreibe direkt oben eine neue Karte.',
        actions: '<button type="button" class="button secondary-button btn-sm" data-card-filter-reset="1">Filter zurücksetzen</button>'
      });
      hydrateIcons(mount);
      return;
    }
    mount.innerHTML = `<div class="card-list">${cards.map(cardRowMarkup).join('')}</div>`;
  }

  function renderDetail() {
    const root = $('#detail-root');
    const set = getSet(activeSetId);
    if (!set) {
      goPage('library');
      return;
    }

    const todayKey = localDateKey();
    const stats = computeSetStats(set, todayKey);
    const tiers = computeSrsTiers([set]);
    const meta = getSubjectMeta(set.subject);

    if (activeDetailScope === 'due' && stats.due === 0) activeDetailScope = 'all';
    if (activeDetailScope === 'starred' && stats.starred === 0) activeDetailScope = 'all';
    const scopeCount = getScopedCards(set, activeDetailScope).length;
    const canMatch = scopeCount >= 2;

    let tabContent = '';
    if (activeDetailTab === 'cards') {
      const keywords = (set.keywords?.length ? set.keywords : extractKeywords(`${set.summary || ''} ${set.cards.map((c) => c.a).join(' ')}`, 8)).slice(0, 10);
      tabContent = `
        <form class="quick-card-composer" id="quick-card-form" data-set-id="${esc(set.id)}">
          <div class="quick-card-composer-head">
            <span><b>Karte direkt einsortieren</b> · Strg + ↵ speichert</span>
            <span class="qcc-count" id="quick-card-count">${set.cards.length} Karten im Set</span>
          </div>
          <div class="quick-card-grid">
            <input id="qcc-q" name="q" maxlength="300" placeholder="Frage oder Begriff" aria-label="Frage oder Begriff" required>
            <input id="qcc-a" name="a" maxlength="800" placeholder="Antwort oder Erklärung" aria-label="Antwort oder Erklärung" required>
            <input id="qcc-h" name="hint" maxlength="160" placeholder="Hinweis (optional)" aria-label="Optionaler Hinweis">
            <button type="submit" class="button primary-button btn-sm">${icon('plus', 14)}<span>Hinzufügen</span></button>
          </div>
        </form>

        <div class="cards-toolbar">
          <label class="inline-search-box" style="max-width:340px">
            ${icon('search', 16)}
            <input id="detail-card-search" type="search" value="${esc(detailSearchTerm)}" placeholder="Karten durchsuchen …" aria-label="Karten durchsuchen">
          </label>
          <div class="toolbar-right" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <select id="detail-card-filter" class="mini-select" aria-label="Kartenstatus filtern">
              <option value="all" ${detailCardFilter === 'all' ? 'selected' : ''}>Alle (${set.cards.length})</option>
              <option value="due" ${detailCardFilter === 'due' ? 'selected' : ''}>Fällig (${stats.due})</option>
              <option value="mastered" ${detailCardFilter === 'mastered' ? 'selected' : ''}>Gefestigt (${stats.mastered})</option>
              <option value="starred" ${detailCardFilter === 'starred' ? 'selected' : ''}>Markiert (${stats.starred})</option>
            </select>
            <button type="button" class="button secondary-button btn-sm" id="toggle-hide-answers" aria-pressed="${detailHideAnswers}">
              ${icon(detailHideAnswers ? 'eye' : 'eyeOff', 15)}
              <span>${detailHideAnswers ? 'Antworten zeigen' : 'Antworten verbergen'}</span>
            </button>
            <button type="button" class="button secondary-button btn-sm" id="detail-add-card">
              ${icon('edit', 15)}<span>Mit Optionen</span>
            </button>
          </div>
        </div>

        ${keywords.length ? `
          <div class="detail-keyword-row">
            <span class="dk-label">Begriffe</span>
            ${keywords.map((k) => `<button type="button" class="keyword-pill" data-keyword-filter="${esc(k)}">${esc(k)}</button>`).join('')}
          </div>
        ` : ''}

        <div class="list-meta-row" id="detail-list-meta"></div>
        <div id="detail-card-list"></div>
      `;
    } else if (activeDetailTab === 'sheet') {
      const kws = set.keywords?.length ? set.keywords : extractKeywords(`${set.summary || ''} ${set.cards.map((c) => c.a).join(' ')}`, 8);
      tabContent = `
        <div class="sheet-card">
          <div class="sheet-head">
            <h3>Kurzzusammenfassung</h3>
            <button type="button" class="button secondary-button btn-xs" id="edit-set-meta-inline">${icon('edit', 13)} Bearbeiten</button>
          </div>
          <p class="detail-summary-lead">${esc(set.summary || 'Für dieses Lernset ist noch keine Zusammenfassung hinterlegt. Über „Bearbeiten“ kannst du deine Kernpunkte festhalten – sie erscheint dann hier und im PDF.')}</p>
          ${kws.length ? `
            <div style="margin-top:16px">
              <span class="small-overline">Schlüsselbegriffe</span>
              <div class="keyword-pills">${kws.map((k) => `<span class="keyword-pill">${esc(k)}</span>`).join('')}</div>
            </div>
          ` : ''}
        </div>
        ${set.sourceText ? `
          <div class="sheet-card">
            <h3>Ursprüngliche Notizen</h3>
            <p style="white-space:pre-wrap;font-size:13.5px">${esc(set.sourceText)}</p>
          </div>
        ` : ''}
        <div class="sheet-card">
          <div class="sheet-head">
            <h3>Lernzettel · ${set.cards.length} Punkte</h3>
            <button type="button" class="button secondary-button btn-sm" id="print-sheet-btn">${icon('printer', 15)} Drucken / PDF</button>
          </div>
          <ol class="sheet-numbered">
            ${set.cards.map((c) => `
              <li>
                <b>${formatCardHtml(c.q)}</b>
                <span>${formatCardHtml(c.a)}</span>
              </li>
            `).join('')}
          </ol>
        </div>
      `;
    } else {
      tabContent = `
        <div class="settings-action-grid">
          <div class="settings-action-card">
            <div>
              <h4>Teilen &amp; sichern</h4>
              <p>CSV für Anki oder Excel, TSV für Kartenimport, Markdown als Lernzettel oder JSON für ein anderes Gerät.</p>
            </div>
            <div class="settings-btn-row">
              <button type="button" class="button secondary-button btn-sm" data-export-set="csv">${icon('download', 14)} CSV</button>
              <button type="button" class="button secondary-button btn-sm" data-export-set="tsv">${icon('download', 14)} Anki (TSV)</button>
              <button type="button" class="button secondary-button btn-sm" data-export-set="md">${icon('download', 14)} Markdown</button>
              <button type="button" class="button secondary-button btn-sm" data-export-set="json">${icon('download', 14)} JSON</button>
            </div>
          </div>
          <div class="settings-action-card">
            <div>
              <h4>Kopie &amp; Ausdruck</h4>
              <p>Erstelle eine Vorlage mit denselben Karten oder drucke den Lernzettel direkt als PDF.</p>
            </div>
            <div class="settings-btn-row">
              <button type="button" class="button secondary-button btn-sm" id="duplicate-set-btn">${icon('copy', 14)} Duplizieren</button>
              <button type="button" class="button secondary-button btn-sm" id="print-sheet-btn-2">${icon('printer', 14)} Drucken</button>
            </div>
          </div>
          <div class="settings-action-card">
            <div>
              <h4>Lernstand zurücksetzen</h4>
              <p>Alle SM-2-Stufen und Wiederholungstermine dieses Sets beginnen wieder bei „Neu“. Karten bleiben erhalten.</p>
            </div>
            <div class="settings-btn-row">
              <button type="button" class="button secondary-button btn-sm" id="reset-set-progress-btn">${icon('refresh', 14)} Fortschritt zurücksetzen</button>
            </div>
          </div>
          <div class="settings-action-card">
            <div>
              <h4>Lernset löschen</h4>
              <p>Entfernt das Set mit allen Karten dauerhaft von diesem Gerät. Ein Backup vorher ist eine gute Idee.</p>
            </div>
            <div class="settings-btn-row">
              <button type="button" class="button danger-button btn-sm" id="delete-set-detail-btn">${icon('trash', 14)} Endgültig löschen</button>
            </div>
          </div>
        </div>
      `;
    }

    root.innerHTML = `
      <div class="detail-back-row">
        <button type="button" class="button ghost-button btn-sm" data-page="library">
          ${icon('arrowLeft', 16)}<span>Bibliothek</span>
        </button>
        <div class="detail-top-actions">
          <button type="button" class="button secondary-button btn-sm" data-favorite="${esc(set.id)}">
            ${icon(set.favorite ? 'starFilled' : 'star', 15)}
            <span>${set.favorite ? 'Gemerkt' : 'Merken'}</span>
          </button>
          <button type="button" class="button secondary-button btn-sm" id="edit-set-meta-btn">
            ${icon('edit', 15)}<span>Metadaten</span>
          </button>
        </div>
      </div>

      <article class="detail-hero">
        <div class="detail-hero-top">
          <div class="detail-title-group">
            <span class="subject-icon tone-${esc(meta.color)}">${icon(meta.icon, 24)}</span>
            <div style="min-width:0">
              <span class="badge badge-tone-${esc(meta.color)}">${esc(set.subject)}</span>
              <h1>${esc(set.title)}</h1>
              <div class="detail-meta-row">
                <span>${set.lastStudiedAt ? `Zuletzt gelernt ${esc(formatRelativeDate(set.lastStudiedAt))}` : 'Noch nicht gelernt'}</span>
                <span>·</span>
                <span>${set.minutes || 0} min insgesamt</span>
                <span>·</span>
                <span>angelegt ${esc(formatRelativeDate(set.createdAt))}</span>
              </div>
            </div>
          </div>
        </div>

        <div class="detail-stats-strip">
          <div class="detail-stat-cell"><b>${stats.progress}%</b><span>Beherrschung</span></div>
          <div class="detail-stat-cell"><b>${stats.due}</b><span>Heute fällig</span></div>
          <div class="detail-stat-cell"><b>${stats.mastered}</b><span>Gefestigt</span></div>
          <div class="detail-stat-cell"><b>${stats.total}</b><span>Karten gesamt</span></div>
        </div>

        ${srsBarMarkup(tiers, { height: 8 })}
        <div class="srs-legend-row">
          <span><i class="srs-swatch srs-seg-mastered"></i>${tiers.mastered} gefestigt</span>
          <span><i class="srs-swatch srs-seg-consolidated"></i>${tiers.consolidated} im Aufbau</span>
          <span><i class="srs-swatch srs-seg-learning"></i>${tiers.learning} neu gelernt</span>
          <span><i class="srs-swatch srs-swatch-fresh"></i>${tiers.fresh} unbearbeitet</span>
        </div>

        <div class="scope-row">
          <span class="small-overline">Lernumfang</span>
          <div class="scope-pills" role="group" aria-label="Kartenauswahl">
            <button type="button" class="scope-pill ${activeDetailScope === 'all' ? 'active' : ''}" data-detail-scope="all">Alle (${stats.total})</button>
            <button type="button" class="scope-pill ${activeDetailScope === 'due' ? 'active' : ''}" data-detail-scope="due" ${stats.due === 0 ? 'disabled' : ''}>Fällige (${stats.due})</button>
            <button type="button" class="scope-pill ${activeDetailScope === 'starred' ? 'active' : ''}" data-detail-scope="starred" ${stats.starred === 0 ? 'disabled' : ''}>Markierte (${stats.starred})</button>
          </div>
        </div>

        <div class="mode-launcher-grid">
          <button type="button" class="mode-launch-card primary-launch" data-launch-mode="cards" ${scopeCount === 0 ? 'disabled' : ''}>
            <span class="mode-launch-icon">${icon('layers', 20)}</span>
            <div><b>Karteikarten</b><small>SM-2 &amp; 3D-Umdrehen</small></div>
          </button>
          <button type="button" class="mode-launch-card" data-launch-mode="quiz" ${scopeCount === 0 ? 'disabled' : ''}>
            <span class="mode-launch-icon">${icon('quiz', 20)}</span>
            <div><b>Quiz</b><small>Multiple Choice</small></div>
          </button>
          <button type="button" class="mode-launch-card" data-launch-mode="write" ${scopeCount === 0 ? 'disabled' : ''}>
            <span class="mode-launch-icon">${icon('type', 20)}</span>
            <div><b>Schreibmodus</b><small>Aktiv formulieren</small></div>
          </button>
          <button type="button" class="mode-launch-card" data-launch-mode="match" ${!canMatch ? 'disabled' : ''}>
            <span class="mode-launch-icon">${icon('puzzle', 20)}</span>
            <div><b>Zuordnen</b><small>${canMatch ? 'Paare auf Zeit' : 'ab 2 Karten'}</small></div>
          </button>
        </div>
      </article>

      <div class="detail-tabs" role="tablist">
        <button type="button" class="filter-tab ${activeDetailTab === 'cards' ? 'selected' : ''}" data-detail-tab="cards" role="tab" aria-selected="${activeDetailTab === 'cards'}">
          Karten <span>${set.cards.length}</span>
        </button>
        <button type="button" class="filter-tab ${activeDetailTab === 'sheet' ? 'selected' : ''}" data-detail-tab="sheet" role="tab" aria-selected="${activeDetailTab === 'sheet'}">
          Lernzettel
        </button>
        <button type="button" class="filter-tab ${activeDetailTab === 'settings' ? 'selected' : ''}" data-detail-tab="settings" role="tab" aria-selected="${activeDetailTab === 'settings'}">
          Export &amp; Optionen
        </button>
      </div>

      ${tabContent}
    `;

    if (activeDetailTab === 'cards') {
      renderDetailCardList();

      const searchEl = $('#detail-card-search');
      searchEl?.addEventListener('input', (e) => {
        detailSearchTerm = e.target.value;
        renderDetailCardList();
      });

      $('#detail-card-filter')?.addEventListener('change', (e) => {
        detailCardFilter = e.target.value;
        renderDetailCardList();
      });

      const form = $('#quick-card-form');
      form?.addEventListener('submit', (e) => {
        e.preventDefault();
        const q = $('#qcc-q').value.trim();
        const a = $('#qcc-a').value.trim();
        const hint = $('#qcc-h').value.trim();
        if (!q || !a) {
          toast('Bitte Frage und Antwort ausfüllen.', { type: 'error' });
          (!q ? $('#qcc-q') : $('#qcc-a'))?.focus();
          return;
        }
        const duplicate = set.cards.find((c) => normalizeForSearch(c.q) === normalizeForSearch(q));
        if (duplicate) {
          toast('Diese Frage gibt es schon – bearbeite besser die vorhandene Karte.', { type: 'error' });
          return;
        }
        set.cards.push(createCard({ q, a, hint }));
        if (set.keywords && set.keywords.length < 12) {
          const extra = extractKeywords(`${q} ${a}`, 3).filter((k) => !set.keywords.includes(k));
          set.keywords.push(...extra.slice(0, 3));
        }
        save();
        $('#qcc-q').value = '';
        $('#qcc-a').value = '';
        $('#qcc-h').value = '';
        $('#qcc-q').focus();
        const countEl = $('#quick-card-count');
        if (countEl) countEl.textContent = `${set.cards.length} Karten im Set`;
        renderDetailCardList();
        renderSubjects();
        renderSidebarMeta();
        toast('Karte hinzugefügt.', { type: 'success' });
      });
    } else if (activeDetailTab === 'sheet') {
      hydrateIcons(root);
    } else {
      hydrateIcons(root);
    }
  }

  // ---- Seite: Planer ----

  function renderPlan() {
    const root = $('#plan-root');
    if (!root) return;
    const todayKey = localDateKey();
    const goal = todayGoal();

    const open = openTasks();
    const done = state.tasks.filter((t) => t.done);
    const ordered = [...open, ...done];
    const plannedMinutes = open.reduce((sum, t) => sum + (Number(t.minutes) || 0), 0);

    const dueSets = state.sets
      .map((s) => ({ set: s, stats: computeSetStats(s, todayKey) }))
      .filter((x) => x.stats.due > 0)
      .sort((a, b) => b.stats.due - a.stats.due);

    const forecast = Array.from({ length: 7 }, (_, i) => {
      const key = addDays(todayKey, i);
      let count = 0;
      for (const s of state.sets) {
        for (const c of s.cards) {
          if (i === 0 ? isCardDue(c, todayKey) : c.dueAt === key) count += 1;
        }
      }
      return { key, count, isToday: i === 0 };
    });
    const maxForecast = Math.max(4, ...forecast.map((f) => f.count));

    const exams = state.exams.slice().sort((a, b) => a.date.localeCompare(b.date));
    const examCallout = (() => {
      const next = nextExam();
      if (!next) return '';
      const days = diffDays(todayKey, next.date);
      const linked = next.setId ? getSet(next.setId) : null;
      const stats = linked ? computeSetStats(linked, todayKey) : null;
      const openCards = stats ? stats.total - stats.mastered : 0;
      const pace = linked && days > 0 ? Math.max(1, Math.ceil(openCards / days)) : 0;
      return `
        <div class="exam-callout">
          <div class="exam-callout-count"><b>${days === 0 ? 'Heute' : days}</b><small>${days === 0 ? '' : days === 1 ? 'Tag' : 'Tage'}</small></div>
          <div class="exam-callout-copy">
            <b>${esc(next.title)}</b>
            <span>${esc(next.subject)} · ${esc(new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long' }).format(engine.parseDateKey(next.date)))}${pace ? ` · ca. ${pace} Karte${pace === 1 ? '' : 'n'} pro Tag bis dahin` : ''}</span>
          </div>
          ${linked ? `<button type="button" class="button secondary-button btn-sm" data-study="${esc(linked.id)}" data-study-scope="due">Jetzt üben</button>` : ''}
        </div>
      `;
    })();

    root.innerHTML = `
      <div class="plan-layout">
        <div>
          <article class="plan-panel">
            <div class="plan-panel-head">
              <div>
                <h2>Aufgaben</h2>
                <small>${open.length} offen · ${done.length} erledigt${plannedMinutes ? ` · ca. ${plannedMinutes} min geplant` : ''}</small>
              </div>
              <button type="button" class="button secondary-button btn-xs" id="auto-plan-btn">
                ${icon('sparkles', 13)}<span>Aus fälligen vorschlagen</span>
              </button>
            </div>
            ${quickTaskFormMarkup('Aufgabe notieren – z. B. Vokabeln wiederholen …')}
            <div id="plan-task-list" class="quick-task-list" style="margin:0 -20px -20px">
              ${ordered.length
                ? ordered.map((t) => taskItemMarkup(t)).join('')
                : `<div class="quick-task-empty">Noch keine Aufgaben. Tippe oben eine Zeile – oder lass dir Vorschläge aus fälligen Karten bauen.</div>`}
            </div>
          </article>

          <article class="plan-panel">
            <div class="plan-panel-head">
              <div>
                <h2>Fällige Lernsets</h2>
                <small>Sortiert nach offenen Karten</small>
              </div>
              ${dueSets.length ? `<button type="button" class="button primary-button btn-xs" id="plan-mixed-review">Gemischt · ${Math.min(10, dueSets.reduce((n, d) => n + d.stats.due, 0))} Karten</button>` : ''}
            </div>
            ${dueSets.length
              ? dueSets.map(({ set, stats }) => {
                  const m = getSubjectMeta(set.subject);
                  return `
                    <div class="task-item">
                      <span class="subject-icon tone-${esc(m.color)}" style="width:34px;height:34px;border-radius:8px">${icon(m.icon, 17)}</span>
                      <div class="task-body">
                        <span class="task-title">${esc(set.title)}</span>
                        <span class="task-meta">${esc(set.subject)} · ${stats.due} fällig von ${stats.total} · ${stats.progress}% beherrscht</span>
                      </div>
                      <button type="button" class="set-action has-due" data-study="${esc(set.id)}" data-study-scope="due">Wiederholen</button>
                    </div>
                  `;
                }).join('')
              : `<p class="field-help" style="margin:0">Alle Karten sind heute auf dem neuesten Stand. Ein guter Zeitpunkt für ein neues Set.</p>`}
          </article>
        </div>

        <div>
          ${examCallout}
          <article class="plan-panel">
            <div class="plan-panel-head">
              <div>
                <h2>7-Tage-Vorschau</h2>
                <small>Tagesziel ${goal} min berücksichtigt</small>
              </div>
            </div>
            <div class="forecast-bars">
              ${forecast.map((f) => `
                <div class="forecast-col ${f.isToday ? 'is-today' : ''}" title="${esc(weekdayShort(f.key))} ${esc(dayMonthShort(f.key))}: ${f.count} Karten">
                  <span class="forecast-num">${f.count}</span>
                  <div class="forecast-track">
                    <div class="forecast-fill" style="height:${f.count ? Math.max(10, Math.round((f.count / maxForecast) * 100)) : 4}%"></div>
                  </div>
                  <span class="forecast-day">${esc(f.isToday ? 'Heute' : weekdayShort(f.key).slice(0, 2))}</span>
                </div>
              `).join('')}
            </div>
          </article>

          <article class="plan-panel">
            <div class="plan-panel-head">
              <div>
                <h2>Prüfungstermine</h2>
                <small>Countdown und empfohlenes Tagestempo</small>
              </div>
            </div>
            ${exams.length
              ? `<div class="exam-list">
                  ${exams.map((ex) => {
                    const days = diffDays(todayKey, ex.date);
                    const linked = ex.setId ? getSet(ex.setId) : null;
                    const stats = linked ? computeSetStats(linked, todayKey) : null;
                    const unmastered = stats ? stats.total - stats.mastered : 0;
                    const pace = linked && days > 0 ? Math.max(1, Math.ceil(unmastered / days)) : 0;
                    return `
                      <div class="exam-card">
                        <div class="exam-countdown ${days <= 5 ? 'urgent' : ''}">
                          <b>${days < 0 ? 'Vorbei' : days === 0 ? 'Heute' : days}</b>
                          ${days > 0 ? `<small>${days === 1 ? 'Tag' : 'Tage'}</small>` : ''}
                        </div>
                        <div class="exam-info">
                          <b>${esc(ex.title)}</b>
                          <small>${esc(ex.subject)} · ${esc(dayMonthShort(ex.date))} ${engine.parseDateKey(ex.date).getFullYear()}</small>
                          ${pace > 0 ? `<small class="pace-hint">Empfehlung: ca. ${pace} Karte${pace === 1 ? '' : 'n'} pro Tag</small>` : ''}
                        </div>
                        ${linked ? `<button type="button" class="icon-button subtle-icon-btn" data-open-set="${esc(linked.id)}" title="Lernset öffnen" aria-label="Lernset öffnen">${icon('arrowUpRight', 16)}</button>` : ''}
                        <button type="button" class="icon-button subtle-icon-btn" data-delete-exam="${esc(ex.id)}" aria-label="Prüfung entfernen" title="Entfernen">${icon('trash', 15)}</button>
                      </div>
                    `;
                  }).join('')}
                </div>`
              : `<p class="field-help" style="margin:0">Noch kein Termin eingetragen. Mit Datum und Lernset berechnet OpenStudy ein realistisches Tagespensum.</p>`}
          </article>
        </div>
      </div>
    `;

    hydrateIcons(root);

    const form = $('[data-quick-task-form]', root);
    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('input[name="title"]', form);
      if (!addTaskFromInput(input)) {
        input?.focus();
        return;
      }
      renderPlan();
      renderSidebarMeta();
      $('[data-quick-task-form] input[name="title"]')?.focus();
    });
  }

  // ---- Seite: Statistik ----

  function renderProgress() {
    const todayKey = localDateKey();
    const goal = todayGoal();

    $$('#progress-period-group .seg-btn').forEach((btn) => {
      const active = btn.dataset.period === progressPeriod;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    const daysCount = progressPeriod === 'all' ? 30 : Number(progressPeriod) || 7;
    const dayKeys = lastNDays(daysCount, todayKey);
    const isAll = progressPeriod === 'all';
    const periodStats = isAll
      ? summarizeActivity(state.activityLog, Object.keys(state.activityLog).sort(), {
          dailyGoalMinutes: goal,
          totals: state.totals
        })
      : summarizeActivity(state.activityLog, dayKeys, { dailyGoalMinutes: goal });

    const streak = computeStreak(state.activityLog, todayKey);
    const periodLabel = isAll ? 'GESAMT' : `LETZTE ${daysCount} TAGE`;
    const bestDayLabel = periodStats.bestDay.key ? dayMonthShort(periodStats.bestDay.key) : null;
    const accuracy = periodStats.accuracy;

    $('#progress-stats').innerHTML = `
      <article class="stat-card">
        <span class="stat-label">Lernzeit · ${periodLabel}</span>
        <b>${periodStats.minutes}<small>min</small></b>
        <p><span class="positive">${periodStats.goalDays}×</span> Tagesziel erreicht${bestDayLabel ? ` · bester Tag ${esc(bestDayLabel)}` : ''}</p>
      </article>
      <article class="stat-card">
        <span class="stat-label">Wiederholte Karten</span>
        <b>${periodStats.cards}</b>
        <p>${periodStats.activeDays > 0 ? `Ø ${formatMinutes(periodStats.avgMinutes)} pro aktivem Tag` : 'Noch keine aktiven Tage im Zeitraum'}</p>
      </article>
      <article class="stat-card">
        <span class="stat-label">Trefferquote</span>
        <b>${accuracy !== null ? `${accuracy}<small>%</small>` : '—'}</b>
        <p>${accuracy !== null ? `${Math.min(periodStats.correct, periodStats.cards)} von ${periodStats.cards} sicher abgerufen` : 'Starte eine Runde für echte Daten'}</p>
      </article>
      <article class="stat-card">
        <span class="stat-label">Lernserie</span>
        <b>${streak.current}<small>${streak.current === 1 ? 'Tag' : 'Tage'}</small></b>
        <p>Bestwert ${streak.best} ${streak.best === 1 ? 'Tag' : 'Tage'}${streak.studiedToday ? ' · heute gesichert' : ''}</p>
      </article>
    `;

    // Balkendiagramm
    const chartDays = isAll ? lastNDays(30, todayKey) : dayKeys;
    const chartMinutes = chartDays.map((k) => state.activityLog[k]?.minutes || 0);
    const chartTotal = chartMinutes.reduce((a, b) => a + b, 0);
    const rawMax = Math.max(goal, ...chartMinutes, 15);
    const yMax = Math.ceil(rawMax / 15) * 15;
    const yTicks = [yMax, Math.round(yMax * 0.66), Math.round(yMax * 0.33), 0];
    const goalBottomPct = Math.min(98, (goal / yMax) * 100);

    $('#chart-subtitle').textContent = isAll
      ? 'Verlauf der letzten 30 Tage'
      : `Aktivität der letzten ${daysCount} Tage · Ziel ${goal} min`;
    $('#chart-total').textContent = `${chartTotal} min · Ø ${formatMinutes(chartDays.length ? chartTotal / chartDays.length : 0)} / Tag`;

    const barsHtml = chartDays.map((k, idx) => {
      const entry = state.activityLog[k] || { minutes: 0, cards: 0 };
      const mins = entry.minutes || 0;
      const pct = mins > 0 ? Math.max(4, (mins / yMax) * 100) : 1.5;
      const d = engine.parseDateKey(k);
      let shortLabel = '';
      if (chartDays.length <= 7) shortLabel = weekdayShort(d).slice(0, 2);
      else if (chartDays.length <= 14) shortLabel = idx % 2 === 0 || idx === chartDays.length - 1 ? String(d.getDate()) : '';
      else shortLabel = idx % 5 === 0 || idx === chartDays.length - 1 ? `${d.getDate()}.${d.getMonth() + 1}.` : '';
      const tip = `${weekdayShort(d)} ${dayMonthShort(d)}: ${mins} min · ${entry.cards || 0} Karten`;
      const cls = ['chart-day', k === todayKey ? 'current' : '', mins >= goal ? 'goal-hit' : ''].filter(Boolean).join(' ');
      return `
        <div class="${cls}">
          <div class="bar-tooltip">${esc(tip)}</div>
          <div class="bar-track"><div class="bar-fill" style="height:${pct.toFixed(1)}%"></div></div>
          <span class="chart-day-label">${esc(shortLabel)}</span>
        </div>
      `;
    }).join('');

    $('#weekly-chart').innerHTML = `
      <div class="chart">
        <div class="chart-y-labels">${yTicks.map((t) => `<span>${t}</span>`).join('')}</div>
        <div class="chart-plot">
          <div class="chart-grid-lines"><i></i><i></i><i></i><i></i></div>
          <div class="chart-goal-line" style="bottom:calc(26px + (100% - 26px) * ${(goalBottomPct / 100).toFixed(3)})">
            <span>Ziel ${goal} min</span>
          </div>
          <div class="chart-bars">${barsHtml}</div>
        </div>
      </div>
    `;

    // Wissensstand nach Stufe (4 Segmente)
    const mFilter = $('#mastery-subject-filter');
    if (mFilter) {
      const names = state.subjects.map((s) => s.name);
      if (masterySubject !== 'ALL' && !names.includes(masterySubject)) masterySubject = 'ALL';
      mFilter.innerHTML = `<option value="ALL">Alle Fächer</option>${names
        .map((n) => `<option value="${esc(n)}" ${masterySubject === n ? 'selected' : ''}>${esc(n)}</option>`)
        .join('')}`;
      mFilter.value = masterySubject;
    }

    const masterySets = masterySubject === 'ALL' ? state.sets : state.sets.filter((s) => s.subject === masterySubject);
    const tiers = computeSrsTiers(masterySets);
    const r = 58;
    const c = 2 * Math.PI * r;
    const len = (n) => (tiers.total ? (n / tiers.total) * c : 0);
    const arcs = [
      { cls: 'arc-mastered', n: tiers.mastered, color: 'var(--accent)' },
      { cls: 'arc-consolidated', n: tiers.consolidated, color: 'var(--srs-mid)' },
      { cls: 'arc-learning', n: tiers.learning, color: 'var(--warning)' }
    ];
    let offsetAcc = 0;
    const arcMarkup = arcs.map(({ n, color, cls }) => {
      const l = len(n);
      const dash = `<circle class="${cls}" cx="74" cy="74" r="${r}" fill="none" stroke="${color}" stroke-width="15" stroke-dasharray="${l.toFixed(2)} ${c.toFixed(2)}" stroke-dashoffset="${(-offsetAcc).toFixed(2)}"/>`;
      offsetAcc += l;
      return l > 0 ? dash : '';
    }).join('');

    $('#mastery-body').innerHTML = `
      <div class="donut-svg-wrap">
        <svg viewBox="0 0 148 148" role="img" aria-label="${tiers.mastered} von ${tiers.total} Karten gefestigt">
          <circle cx="74" cy="74" r="${r}" fill="none" stroke="var(--line-soft)" stroke-width="15"/>
          ${arcMarkup}
        </svg>
        <div class="donut-center">
          <b>${tiers.masteredPct}%</b>
          <small>gefestigt</small>
        </div>
      </div>
      <div class="mastery-legend">
        <div class="legend-row"><i style="background:var(--accent)"></i><span>Gefestigt · Stufe 4</span><b>${tiers.mastered}</b></div>
        <div class="legend-row"><i style="background:var(--srs-mid)"></i><span>Im Aufbau · Stufe 2–3</span><b>${tiers.consolidated}</b></div>
        <div class="legend-row"><i style="background:var(--warning)"></i><span>Frisch gelernt · Stufe 1</span><b>${tiers.learning}</b></div>
        <div class="legend-row"><i style="background:var(--line-strong)"></i><span>Unbearbeitet</span><b>${tiers.fresh}</b></div>
        <div class="legend-row legend-total"><span>Karten gesamt</span><b>${tiers.total}</b></div>
      </div>
    `;

    // Beherrschung nach Fach
    const rows = state.subjects
      .map((sub) => {
        const sets = state.sets.filter((s) => s.subject === sub.name);
        return { sub, ov: computeOverallMastery(sets, todayKey), setCount: sets.length };
      })
      .filter((row) => row.setCount > 0);

    $('#subject-breakdown').innerHTML = rows.length
      ? rows.map(({ sub, ov, setCount }) => `
          <div class="sb-row">
            <div class="sb-head">
              <span class="sb-name"><i class="subject-dot dot-${esc(sub.color)}"></i>${esc(sub.name)}</span>
              <span class="sb-meta">${setCount} Set${setCount === 1 ? '' : 's'} · ${ov.due} fällig · <b>${ov.progressPct}%</b></span>
            </div>
            ${srsBarMarkup(computeSrsTiers(state.sets.filter((s) => s.subject === sub.name)))}
          </div>
        `).join('')
      : `<p class="field-help" style="margin:0">Noch keine Fächer mit Karten.</p>`;

    // 8-Wochen-Heatmap mit Wochentagszeilen
    $('#activity-heatmap').innerHTML = buildHeatmapMatrix(todayKey, goal);

    // Sitzungsprotokoll
    const sessions = state.sessions.slice(0, 8);
    $('#session-history').innerHTML = sessions.length
      ? sessions.map((sess) => {
          const acc = sess.reviewed > 0 ? Math.round((sess.correct / sess.reviewed) * 100) : null;
          const exists = sess.setId && getSet(sess.setId);
          return `
            <div class="session-row">
              <div class="session-row-left">
                <span class="badge badge-learning">${esc(MODE_LABELS[sess.mode] || 'Lernen')}</span>
                <div style="min-width:0">
                  ${exists
                    ? `<button type="button" class="session-link" data-open-set="${esc(sess.setId)}">${esc(sess.setTitle)}</button>`
                    : `<b>${esc(sess.setTitle)}</b>`}
                  <small>${esc(sess.subject || 'Gemischt')} · ${esc(formatRelativeDate(sess.at))}</small>
                </div>
              </div>
              <div class="session-row-right">
                ${acc !== null ? `<span class="badge ${acc >= 75 ? 'badge-done' : 'badge-due'}">${sess.correct}/${sess.reviewed}</span>` : ''}
                <span>${sess.minutes} min</span>
              </div>
            </div>
          `;
        }).join('')
      : `<div class="quick-task-empty">Noch keine abgeschlossenen Einheiten. Eine kurze Runde heute reicht für den ersten Eintrag.</div>`;
  }

  function buildHeatmapMatrix(todayKey, goal) {
    const today = engine.parseDateKey(todayKey);
    const dow = (today.getDay() + 6) % 7; // Montag = 0
    const startKey = addDays(todayKey, -(dow + 49));
    const weekdayLabels = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
    const cols = [];
    for (let w = 0; w < 8; w++) {
      const cells = [];
      for (let d = 0; d < 7; d++) {
        const key = addDays(startKey, w * 7 + d);
        const future = diffDays(todayKey, key) > 0;
        const mins = state.activityLog[key]?.minutes || 0;
        const level = future ? 'future' : mins === 0 ? 0 : mins < goal * 0.5 ? 1 : mins < goal ? 2 : 3;
        const tip = `${weekdayShort(key)} ${dayMonthShort(key)}: ${mins} min`;
        cells.push(`<i class="hm-cell ${level === 'future' ? 'hm-future' : `hm-${level}`} ${key === todayKey ? 'is-today' : ''}" title="${esc(tip)}"></i>`);
      }
      cols.push(`<div class="hm-col">${cells.join('')}</div>`);
    }
    return `
      <div class="heatmap-matrix">
        <div class="hm-weekdays" aria-hidden="true">${weekdayLabels.map((l) => `<span>${l}</span>`).join('')}</div>
        <div class="heatmap-grid">${cols.join('')}</div>
      </div>
    `;
  }

  // ---- Fokus-Timer ----

  function formatMMSS(totalSec) {
    const s = Math.max(0, Math.floor(totalSec));
    const mm = String(Math.floor(s / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  }

  function focusPhaseLabel() {
    return focusTimer.breakMode ? 'Kurze Pause' : 'Arbeitsphase';
  }

  function renderFocusTimerUI() {
    const txt = formatMMSS(focusTimer.remainingSec);

    // Alle Uhren synchron halten
    $$('#focus-clock, #topbar-timer-text, #focus-popover .popover-clock').forEach((el) => {
      el.textContent = txt;
    });

    const pill = $('#topbar-timer-pill');
    if (pill) {
      const active = focusTimer.running || focusTimer.elapsedTotalSec > 0 || focusTimer.breakMode;
      pill.classList.toggle('is-active', active && !focusTimer.breakMode);
      pill.classList.toggle('is-break', focusTimer.breakMode && active);
      pill.setAttribute('aria-expanded', String(!$('#focus-popover')?.classList.contains('hidden')));
      pill.title = `${focusPhaseLabel()} · ${txt}${focusTimer.running ? ' (läuft)' : ''}`;
    }

    $$('[data-focus-preset]').forEach((b) => {
      const active = !focusTimer.breakMode && Number(b.dataset.focusPreset) === focusTimer.presetMinutes;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    $$('[data-focus-break]').forEach((b) => {
      b.classList.toggle('active', focusTimer.breakMode);
      b.setAttribute('aria-pressed', String(focusTimer.breakMode));
    });

    const toggleLabel = focusTimer.running ? 'Pause' : focusTimer.elapsedTotalSec > 0 ? 'Weiter' : 'Start';
    $$('#focus-toggle, #focus-popover [data-focus-toggle]').forEach((btn) => {
      const next = `${focusTimer.running ? 'pause' : 'play'}|${toggleLabel}`;
      if (btn.dataset.focusState !== next) {
        btn.dataset.focusState = next;
        btn.innerHTML = btn.id === 'focus-toggle'
          ? `${icon(focusTimer.running ? 'pause' : 'play', 13)}<span>${toggleLabel}</span>`
          : `${icon(focusTimer.running ? 'pause' : 'play', 13)} ${toggleLabel}`;
      }
      btn.setAttribute('aria-pressed', String(focusTimer.running));
    });

    const phase = $('#focus-phase-label');
    if (phase) phase.textContent = focusPhaseLabel();

    const widget = $('#focus-widget');
    if (widget) {
      widget.classList.toggle('is-running', focusTimer.running);
      widget.classList.toggle('is-break', focusTimer.breakMode);
    }

    const note = $('#focus-note-text');
    if (note) {
      note.textContent = focusTimer.breakMode
        ? 'Pause ohne Karten – Minuten zählen nur während der Arbeitsphase.'
        : focusTimer.running
          ? 'Läuft. Arbeitsminuten fließen automatisch in dein Tagesziel.'
          : 'Arbeitsminuten fließen automatisch in dein Tagesziel ein.';
    }

    updateProgressBar();
  }

  function updateProgressBar() {
    const total = Math.max(1, focusTimer.presetMinutes * 60);
    const pct = clamp(((total - focusTimer.remainingSec) / total) * 100, 0, 100);
    $$('#focus-progress-fill, #focus-popover .popover-fill').forEach((bar) => {
      bar.style.width = `${pct.toFixed(1)}%`;
    });

    if (document.title && currentPage) {
      const pageLabel = currentPage === 'detail' ? getSet(activeSetId)?.title || 'Lernset' : PAGE_LABELS[currentPage] || 'OpenStudy';
      const base = `${pageLabel} · OpenStudy`;
      if (!study) document.title = focusTimer.running ? `${formatMMSS(focusTimer.remainingSec)} · ${base}` : base;
    }
  }

  function persistFocusTimer() {
    if (!storage) return;
    try {
      if (!focusTimer.running && focusTimer.elapsedTotalSec === 0 && focusTimer.remainingSec === focusTimer.presetMinutes * 60) {
        storage.removeItem(FOCUS_KEY);
        return;
      }
      storage.setItem(FOCUS_KEY, JSON.stringify({
        presetMinutes: focusTimer.presetMinutes,
        remainingSec: focusTimer.remainingSec,
        elapsedTotalSec: focusTimer.elapsedTotalSec,
        elapsedLoggedSec: focusTimer.elapsedLoggedSec,
        running: focusTimer.running,
        breakMode: focusTimer.breakMode,
        lastTick: Date.now()
      }));
    } catch {
      /* Speicher optional */
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (!focusTimer.running) return;
    if (!document.hidden) {
      const now = Date.now();
      const delta = clamp(Math.round((now - (focusTimer.lastTickAt || now)) / 1000), 0, 3600);
      focusTimer.lastTickAt = now;
      focusTimer.remainingSec = Math.max(0, focusTimer.remainingSec - delta);
      if (!focusTimer.breakMode) focusTimer.elapsedTotalSec += delta;
      if (focusTimer.remainingSec <= 0) completeFocusBlock();
      else renderFocusTimerUI();
    }
  });

  function restoreFocusTimer() {
    const raw = readStorage(FOCUS_KEY);
    if (!raw) return;
    try {
      const saved = JSON.parse(raw);
      const preset = clamp(Number(saved.presetMinutes) || 25, 1, 180);
      focusTimer.presetMinutes = preset;
      focusTimer.remainingSec = clamp(Number(saved.remainingSec) || preset * 60, 0, preset * 60);
      focusTimer.elapsedTotalSec = Math.max(0, Number(saved.elapsedTotalSec) || 0);
      focusTimer.elapsedLoggedSec = Math.min(focusTimer.elapsedTotalSec, Math.max(0, Number(saved.elapsedLoggedSec) || 0));
      focusTimer.breakMode = Boolean(saved.breakMode);
      if (saved.running && saved.lastTick) {
        const away = clamp(Math.floor((Date.now() - Number(saved.lastTick)) / 1000), 0, preset * 60 * 4);
        if (away > 0) {
          focusTimer.remainingSec = Math.max(0, focusTimer.remainingSec - away);
          if (!focusTimer.breakMode) focusTimer.elapsedTotalSec += away;
        }
        focusTimer.running = false; // niemals ohne Nutzerinteraktion automatisch starten
        if (focusTimer.remainingSec === 0) focusTimer.remainingSec = preset * 60;
        toast(`Fokus-Timer bereit: noch ${formatMMSS(focusTimer.remainingSec)}.`);
      }
    } catch {
      /* defekten Timerzustand ignorieren */
    }
  }

  function flushFocusMinutes(force = false) {
    if (focusTimer.breakMode) return 0;
    const unlogged = focusTimer.elapsedTotalSec - focusTimer.elapsedLoggedSec;
    const mins = Math.floor(unlogged / 60);
    if (mins >= 1 || (force && unlogged >= 30)) {
      const credit = Math.max(1, mins);
      focusTimer.elapsedLoggedSec += credit * 60;
      logActivity({ minutes: credit });
      save();
      if (currentPage === 'home') renderHome();
      if (currentPage === 'progress') renderProgress();
      return credit;
    }
    return 0;
  }

  function startFocusInterval() {
    if (focusTimer.intervalId) clearInterval(focusTimer.intervalId);
    focusTimer.lastTickAt = Date.now();
    focusTimer.intervalId = setInterval(() => {
      const now = Date.now();
      const delta = clamp(Math.round((now - (focusTimer.lastTickAt || now)) / 1000), 0, 5);
      focusTimer.lastTickAt = now;
      focusTimer.remainingSec -= delta;
      if (!focusTimer.breakMode) focusTimer.elapsedTotalSec += delta;
      if (focusTimer.remainingSec <= 0) {
        completeFocusBlock();
        return;
      }
      if (focusTimer.elapsedTotalSec % 30 === 0) persistFocusTimer();
      renderFocusTimerUI();
    }, 500);
  }

  function stopFocusInterval() {
    if (focusTimer.intervalId) clearInterval(focusTimer.intervalId);
    focusTimer.intervalId = null;
  }

  function completeFocusBlock() {
    stopFocusInterval();
    focusTimer.running = false;
    focusTimer.remainingSec = 0;
    renderFocusTimerUI();
    const wasBreak = focusTimer.breakMode;
    const credit = flushFocusMinutes(true);
    if (wasBreak) {
      toast('Pause vorbei – bereit für die nächste Runde?', { type: 'info', duration: 5200 });
    } else {
      state.sessions.unshift({
        id: uid('sess'),
        setId: null,
        setTitle: `${focusTimer.presetMinutes}-Minuten-Fokusblock`,
        subject: 'Fokus',
        mode: 'focus',
        minutes: focusTimer.presetMinutes,
        reviewed: 0,
        correct: 0,
        at: new Date().toISOString()
      });
      state.sessions = state.sessions.slice(0, 60);
      save();
      toast(`Fokusblock geschafft – +${credit || focusTimer.presetMinutes} Minuten notiert.`, { type: 'success', duration: 5000 });
    }
    focusTimer.remainingSec = focusTimer.presetMinutes * 60;
    focusTimer.elapsedTotalSec = 0;
    focusTimer.elapsedLoggedSec = 0;
    persistFocusTimer();
    if (currentPage === 'home') renderHome();
    if (currentPage === 'progress') renderProgress();
    renderFocusTimerUI();
  }

  function toggleFocusTimer() {
    if (focusTimer.running) {
      stopFocusInterval();
      focusTimer.running = false;
      const logged = flushFocusMinutes(false);
      persistFocusTimer();
      if (logged > 0) toast(`${logged} Fokus-Minute${logged === 1 ? '' : 'n'} zum Tagesziel gezählt.`, { type: 'success' });
      renderFocusTimerUI();
      return;
    }
    if (focusTimer.remainingSec <= 0) focusTimer.remainingSec = focusTimer.presetMinutes * 60;
    focusTimer.running = true;
    startFocusInterval();
    persistFocusTimer();
    renderFocusTimerUI();
  }

  function setFocusPreset(minutes, { isBreak = false } = {}) {
    const preset = clamp(Math.round(Number(minutes) || 25), 1, 180);
    if (focusTimer.running) {
      stopFocusInterval();
      focusTimer.running = false;
      flushFocusMinutes(false);
    }
    focusTimer.breakMode = isBreak;
    focusTimer.presetMinutes = preset;
    focusTimer.remainingSec = preset * 60;
    focusTimer.elapsedTotalSec = 0;
    focusTimer.elapsedLoggedSec = 0;
    persistFocusTimer();
    renderFocusTimerUI();
    if (isBreak) toast(`${preset} Minuten Pause eingestellt.`);
  }

  // ---- Fokus-Popover (Topbar) ----

  function focusPopoverMarkup() {
    return `
      <div class="popover-head">
        <h3>Fokus-Timer</h3>
        <span class="phase-tag">${focusPhaseLabel()}</span>
      </div>
      <div class="focus-display" style="padding:10px 0 6px">
        <b class="focus-clock popover-clock">${formatMMSS(focusTimer.remainingSec)}</b>
      </div>
      <div class="focus-progress-track" aria-hidden="true" style="margin-bottom:10px">
        <div class="focus-progress-fill popover-fill"></div>
      </div>
      <div class="focus-preset-pills" style="margin-top:0">
        <button type="button" class="preset-pill ${!focusTimer.breakMode && focusTimer.presetMinutes === 15 ? 'active' : ''}" data-focus-preset="15">15</button>
        <button type="button" class="preset-pill ${!focusTimer.breakMode && focusTimer.presetMinutes === 25 ? 'active' : ''}" data-focus-preset="25">25</button>
        <button type="button" class="preset-pill ${!focusTimer.breakMode && focusTimer.presetMinutes === 45 ? 'active' : ''}" data-focus-preset="45">45</button>
        <button type="button" class="preset-pill preset-pill-break ${focusTimer.breakMode ? 'active' : ''}" data-focus-break="5">Pause</button>
      </div>
      <div class="popover-actions">
        <button type="button" class="button primary-button btn-sm" data-focus-toggle>${focusTimer.running ? `${icon('pause', 13)} Pause` : `${icon('play', 13)} Start`}</button>
        <button type="button" class="button ghost-button btn-sm" data-focus-reset>${icon('refresh', 13)} Zurücksetzen</button>
        <button type="button" class="text-link" data-go="progress">Statistik →</button>
      </div>
    `;
  }

  function renderFocusPopover() {
    const pop = $('#focus-popover');
    if (!pop) return;
    pop.innerHTML = focusPopoverMarkup();
    updateProgressBar();
  }

  function toggleFocusPopover(force) {
    const pop = $('#focus-popover');
    const pill = $('#topbar-timer-pill');
    if (!pop || !pill) return;
    const willOpen = typeof force === 'boolean' ? force : pop.classList.contains('hidden');
    if (willOpen) renderFocusPopover();
    pop.classList.toggle('hidden', !willOpen);
    pill.setAttribute('aria-expanded', String(willOpen));
  }

  // ---- Hinweise ----

  function buildAlerts() {
    const todayKey = localDateKey();
    const alerts = [];
    const overall = computeOverallMastery(state.sets, todayKey);
    const todayMins = state.activityLog[todayKey]?.minutes || 0;
    const goal = todayGoal();
    const streak = computeStreak(state.activityLog, todayKey);

    if (overall.due > 0) {
      alerts.push({
        id: `due-${todayKey}`,
        tone: 'mint',
        icon: 'zap',
        title: `${overall.due} Karte${overall.due === 1 ? '' : 'n'} fällig`,
        body: 'Eine kurze Runde von fünf Minuten hält die Intervalle stabil.',
        actionLabel: 'Jetzt wiederholen',
        action: 'quick-review'
      });
    }
    if (!streak.studiedToday && streak.current > 0) {
      alerts.push({
        id: `streak-${todayKey}`,
        tone: 'peach',
        icon: 'flame',
        title: `Serie von ${streak.current} Tagen sichern`,
        body: 'Eine einzige abgeschlossene Einheit heute reicht.',
        actionLabel: 'Schnell starten',
        action: 'quick-review'
      });
    }
    if (todayMins >= goal && todayMins > 0) {
      alerts.push({
        id: `goal-${todayKey}`,
        tone: 'sky',
        icon: 'checkCircle',
        title: 'Tagesziel erreicht',
        body: `Heute stehen ${todayMins} von ${goal} Minuten im Protokoll.`
      });
    }
    for (const ex of state.exams) {
      const days = diffDays(todayKey, ex.date);
      if (days >= 0 && days <= 7) {
        alerts.push({
          id: `exam-${ex.id}-${todayKey}`,
          tone: 'amber',
          icon: 'award',
          title: days === 0 ? `Heute: ${ex.title}` : `In ${days} Tag${days === 1 ? '' : 'en'}: ${ex.title}`,
          body: `${ex.subject} · ruhig die Kernkarten wiederholen statt alles neu zu lesen.`,
          actionLabel: 'Zum Planer',
          action: 'go-plan'
        });
      }
    }
    return alerts.filter((a) => !state.dismissedAlerts.includes(a.id));
  }

  function renderNotificationsBadge() {
    const dot = $('#bell-dot');
    if (dot) dot.classList.toggle('hidden', buildAlerts().length === 0);
  }

  function renderNotificationsPopover() {
    const pop = $('#notifications-popover');
    if (!pop) return;
    const alerts = buildAlerts();
    pop.innerHTML = `
      <div class="popover-head">
        <h3>Heute im Blick</h3>
        ${alerts.length ? '<button type="button" class="text-link" id="dismiss-all-alerts">Alle gelesen</button>' : ''}
      </div>
      ${alerts.length ? `
        <div class="notif-list">
          ${alerts.map((a) => `
            <div class="notif-item">
              <span class="notif-icon subject-icon tone-${esc(a.tone)}">${icon(a.icon, 15)}</span>
              <div class="notif-body">
                <b>${esc(a.title)}</b>
                <p>${esc(a.body)}</p>
                ${a.action ? `<button type="button" class="notif-action" data-notif-action="${esc(a.action)}">${esc(a.actionLabel)} →</button>` : ''}
              </div>
              <button type="button" class="icon-button subtle-icon-btn" style="width:24px;height:24px" data-dismiss-alert="${esc(a.id)}" aria-label="Hinweis ausblenden">${icon('x', 13)}</button>
            </div>
          `).join('')}
        </div>
      ` : `<div class="notif-empty">Alles ruhig – keine offenen Hinweise.</div>`}
    `;
  }

  function toggleNotifications() {
    const pop = $('#notifications-popover');
    const opening = pop.classList.contains('hidden');
    if (opening) {
      renderNotificationsPopover();
      pop.classList.remove('hidden');
      $('#notification-button').setAttribute('aria-expanded', 'true');
      toggleFocusPopover(false);
    } else {
      closeNotifications();
    }
  }

  function closeNotifications() {
    $('#notifications-popover')?.classList.add('hidden');
    $('#notification-button')?.setAttribute('aria-expanded', 'false');
  }

  // ---- Dialoge ----

  function openModal(html, { size = '' } = {}) {
    if (typeof modalCancelHook === 'function') {
      const hook = modalCancelHook;
      modalCancelHook = null;
      hook();
    }
    const backdrop = $('#modal-backdrop');
    if (backdrop.classList.contains('hidden')) modalPreviousFocus = document.activeElement;
    const dialog = $('#modal');
    dialog.className = `modal ${size}`.trim();
    $('#modal-content').innerHTML = html;
    if (!$('#modal-title')) {
      const heading = $('#modal-content h2');
      if (heading) heading.id = 'modal-title';
      else dialog.removeAttribute('aria-labelledby');
    }
    backdrop.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    toggleFocusPopover(false);
    closeNotifications();

    const controls = $$('#modal input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), #modal textarea, #modal select')
      .filter((el) => !el.closest('.hidden') && !el.disabled);
    const emptyField = controls.find((el) => ['INPUT', 'TEXTAREA'].includes(el.tagName) && !el.value);
    const firstInput = emptyField || controls[0];
    if (firstInput) {
      firstInput.focus();
      if (firstInput.tagName === 'INPUT' && firstInput.type === 'text' && firstInput.value) firstInput.select();
    } else {
      $('#modal-close').focus();
    }
  }

  function closeModal() {
    if (typeof modalCancelHook === 'function') {
      const hook = modalCancelHook;
      modalCancelHook = null;
      hook();
    }
    $('#modal-backdrop').classList.add('hidden');
    if ($('#study-overlay').classList.contains('hidden') && $('#palette-backdrop').classList.contains('hidden')) {
      document.body.style.overflow = '';
    }
    if (modalPreviousFocus && typeof modalPreviousFocus.focus === 'function' && document.contains(modalPreviousFocus)) {
      modalPreviousFocus.focus();
    }
    modalPreviousFocus = null;
  }

  function confirmDialog({ kicker = 'BITTE BESTÄTIGEN', title, message, confirmLabel = 'Bestätigen', danger = false }) {
    return new Promise((resolve) => {
      let settled = false;
      const settle = (val) => {
        if (settled) return;
        settled = true;
        modalCancelHook = null;
        resolve(val);
      };
      openModal(
        `
        <div class="modal-kicker">${esc(kicker)}</div>
        <h2 id="modal-title">${esc(title)}</h2>
        <p class="modal-intro">${esc(message)}</p>
        <div class="modal-actions">
          <button type="button" class="button secondary-button" id="confirm-cancel">Abbrechen</button>
          <button type="button" class="button ${danger ? 'danger-button' : 'primary-button'}" id="confirm-ok">${esc(confirmLabel)}</button>
        </div>
        `,
        { size: 'modal-sm' }
      );
      modalCancelHook = () => settle(false);
      const finish = (value) => {
        settle(value);
        closeModal();
      };
      $('#confirm-cancel').addEventListener('click', () => finish(false));
      $('#confirm-ok').addEventListener('click', () => finish(true));
      $('#modal').addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && $('#confirm-ok')) {
          e.preventDefault();
          finish(true);
        }
      });
      $('#confirm-ok').focus();
    });
  }

  // ---- Neues Lernset (Text / Manuell / CSV) ----

  function openCreateSetModal(initialTab = 'text') {
    const draft = {
      tab: initialTab,
      step: 'input',
      title: '',
      subject: state.subjects[0]?.name || 'Allgemein',
      text: '',
      maxCards: 12,
      csvText: '',
      csvDelim: 'auto',
      manualCards: [
        { q: '', a: '', hint: '' },
        { q: '', a: '', hint: '' }
      ],
      preview: null
    };

    const subjectOptions = (selected) =>
      state.subjects.map((s) => `<option value="${esc(s.name)}" ${s.name === selected ? 'selected' : ''}>${esc(s.name)}</option>`).join('') +
      '<option value="__new">+ Neues Fach anlegen …</option>';

    function renderStep() {
      if (draft.step === 'preview' && draft.preview) {
        const pv = draft.preview;
        openModal(
          `
          <div class="modal-kicker">VORSCHAU · ${pv.cards.length} KARTEN</div>
          <h2 id="modal-title">${esc(draft.title || 'Neues Lernset')}</h2>
          <p class="modal-intro">Prüfe und verfeinere die lokal erkannten Karten, bevor du speicherst.</p>

          <div class="form-field">
            <label for="pv-summary">Zusammenfassung</label>
            <textarea id="pv-summary" style="min-height:76px">${esc(pv.summary)}</textarea>
          </div>

          ${pv.keywords.length ? `
            <div class="preview-box" style="padding:10px 14px">
              <span class="small-overline">Erkannte Schlüsselbegriffe</span>
              <div class="keyword-pills" style="margin-top:6px">
                ${pv.keywords.map((k) => `<span class="keyword-pill">${esc(k)}</span>`).join('')}
              </div>
            </div>
          ` : ''}

          <div class="pv-list-head">
            <span class="small-overline">Karteikarten (${pv.cards.length})</span>
            <button type="button" class="button secondary-button btn-xs" id="pv-add-card">${icon('plus', 13)} Karte ergänzen</button>
          </div>
          <div class="preview-cards-list" id="pv-cards-list">
            ${pv.cards.map((c, idx) => `
              <div class="preview-card-item" data-pv-idx="${idx}">
                <div class="preview-card-head">
                  <span>Karte ${idx + 1}</span>
                  <button type="button" class="icon-button subtle-icon-btn" style="width:26px;height:26px" data-pv-remove="${idx}" aria-label="Karte entfernen">${icon('trash', 14)}</button>
                </div>
                <input type="text" data-pv-q="${idx}" value="${esc(c.q)}" placeholder="Frage / Begriff">
                <textarea data-pv-a="${idx}" placeholder="Antwort">${esc(c.a)}</textarea>
              </div>
            `).join('')}
          </div>

          <div class="modal-actions">
            <button type="button" class="button secondary-button spacer" id="pv-back">${icon('arrowLeft', 14)} Zurück</button>
            <button type="button" class="button secondary-button" data-close>Abbrechen</button>
            <button type="button" class="button primary-button" id="pv-save">Lernset speichern (${pv.cards.length})</button>
          </div>
          `,
          { size: 'modal-lg' }
        );

        const syncPvInputs = () => {
          pv.summary = $('#pv-summary').value.trim();
          pv.cards.forEach((c, idx) => {
            const qEl = $(`[data-pv-q="${idx}"]`);
            const aEl = $(`[data-pv-a="${idx}"]`);
            if (qEl) c.q = qEl.value;
            if (aEl) c.a = aEl.value;
          });
        };

        $('#pv-back').addEventListener('click', async () => {
          syncPvInputs();
          const original = draft.originalCards || [];
          const edited =
            pv.cards.length !== original.length ||
            pv.cards.some((c, idx) => c.q !== (original[idx]?.q ?? '') || c.a !== (original[idx]?.a ?? ''));
          if (edited) {
            const ok = await confirmDialog({
              title: 'Vorschau verlassen?',
              message: 'Deine Anpassungen in der Vorschau gehen verloren, wenn du zum Material zurückkehrst.',
              confirmLabel: 'Verwerfen',
              danger: true
            });
            if (!ok) return;
          }
          draft.step = 'input';
          renderStep();
        });

        $('#pv-add-card').addEventListener('click', () => {
          syncPvInputs();
          pv.cards.push(createCard({ q: '', a: '' }));
          renderStep();
        });

        $$('[data-pv-remove]').forEach((btn) => {
          btn.addEventListener('click', () => {
            syncPvInputs();
            pv.cards.splice(Number(btn.dataset.pvRemove), 1);
            if (!pv.cards.length) {
              toast('Mindestens eine Karte wird benötigt.', { type: 'error' });
              pv.cards.push(createCard({ q: '', a: '' }));
            }
            renderStep();
          });
        });

        $('#pv-save').addEventListener('click', () => {
          syncPvInputs();
          const cards = pv.cards
            .map((c) => createCard({ q: String(c.q || '').trim(), a: String(c.a || '').trim() }))
            .filter((c) => c.q && c.a);
          if (!cards.length) {
            toast('Bitte mindestens eine vollständige Karte behalten.', { type: 'error' });
            return;
          }
          const sub = ensureSubject(draft.subject);
          const newSet = {
            id: uid('set'),
            title: (draft.title || 'Neues Lernset').trim().slice(0, 80),
            subject: sub,
            summary: pv.summary || '',
            sourceText: draft.tab === 'text' ? draft.text.trim().slice(0, 20000) : '',
            keywords: (pv.keywords || []).slice(0, 12),
            cards,
            minutes: 0,
            favorite: false,
            createdAt: new Date().toISOString(),
            lastStudiedAt: null
          };
          state.sets.unshift(newSet);
          addRecent(newSet.id);
          save();
          closeModal();
          renderAll();
          toast(`${cards.length} Karte${cards.length === 1 ? '' : 'n'} in „${newSet.title}“ gespeichert.`, { type: 'success' });
          goPage('detail', { setId: newSet.id });
        });
        return;
      }

      let bodyHtml = '';
      if (draft.tab === 'text') {
        bodyHtml = `
          <div class="sample-bar">
            <span>Beispiel laden:</span>
            <button type="button" class="sample-chip" data-sample="photosynthese">Biologie · Photosynthese</button>
            <button type="button" class="sample-chip" data-sample="lineare-funktionen">Mathematik · Lineare Funktionen</button>
          </div>
          <div class="form-field">
            <label for="material-text">Lernmaterial (Notizen, Markdown, Definitionen oder F:/A:)</label>
            <textarea id="material-text" placeholder="Beispiele:&#10;Chloroplasten: Zellorganellen für die Fotosynthese.&#10;&#10;F: Was ist ATP?&#10;A: Der zentrale Energieträger der Zelle.&#10;&#10;Oder einfach deinen Fließtext einfügen …">${esc(draft.text)}</textarea>
            <span class="field-help" id="material-live-stats">Erkennt Überschriften (#), Definitionen (Begriff: Text), F:/A:-Paare und Fließtext – 100 % lokal.</span>
          </div>
          <div class="upload-drop" id="text-drop-zone">
            ${icon('upload', 20)}
            <div>
              <b>Text- oder Markdown-Datei hierher ziehen</b>
              <small>Unterstützt .txt und .md bis 1 MB</small>
            </div>
            <button type="button" class="button secondary-button btn-xs" id="pick-text-file">Auswählen</button>
            <input type="file" id="material-file" accept=".txt,.md,text/plain,text/markdown" hidden>
          </div>
          <div class="form-field" style="margin-bottom:0">
            <label for="material-density">Kartendichte</label>
            <select id="material-density">
              <option value="6" ${draft.maxCards === 6 ? 'selected' : ''}>Kompakt · bis 6 Karten</option>
              <option value="12" ${draft.maxCards === 12 ? 'selected' : ''}>Ausgewogen · bis 12 Karten</option>
              <option value="20" ${draft.maxCards === 20 ? 'selected' : ''}>Ausführlich · bis 20 Karten</option>
            </select>
          </div>
        `;
      } else if (draft.tab === 'manual') {
        bodyHtml = `
          <div class="pv-list-head">
            <span class="small-overline">Deine Karten (${draft.manualCards.length})</span>
            <button type="button" class="button secondary-button btn-xs" id="manual-add-row">${icon('plus', 13)} Karte hinzufügen</button>
          </div>
          <div class="preview-cards-list">
            ${draft.manualCards.map((c, idx) => `
              <div class="preview-card-item">
                <div class="preview-card-head">
                  <span>Karte ${idx + 1}</span>
                  ${draft.manualCards.length > 1 ? `<button type="button" class="icon-button subtle-icon-btn" style="width:26px;height:26px" data-manual-del="${idx}" aria-label="Karte entfernen">${icon('trash', 14)}</button>` : ''}
                </div>
                <input type="text" data-manual-q="${idx}" value="${esc(c.q)}" placeholder="Frage oder Begriff">
                <textarea data-manual-a="${idx}" placeholder="Antwort oder Erklärung">${esc(c.a)}</textarea>
                <input type="text" data-manual-h="${idx}" value="${esc(c.hint)}" placeholder="Optionaler Hinweis (z. B. Eselsbrücke)">
              </div>
            `).join('')}
          </div>
        `;
      } else {
        const parsedCount = parseDelimitedCards(draft.csvText, draft.csvDelim).length;
        bodyHtml = `
          <div class="sample-bar">
            <span>Beispiel laden:</span>
            <button type="button" class="sample-chip" data-sample="vokabeln-csv">Englisch · Academic Phrases (CSV)</button>
          </div>
          <div class="form-row">
            <div class="form-field">
              <label for="csv-delim">Trennzeichen</label>
              <select id="csv-delim">
                <option value="auto" ${draft.csvDelim === 'auto' ? 'selected' : ''}>Automatisch erkennen</option>
                <option value=";" ${draft.csvDelim === ';' ? 'selected' : ''}>Semikolon (;)</option>
                <option value="," ${draft.csvDelim === ',' ? 'selected' : ''}>Komma (,)</option>
                <option value="\t" ${draft.csvDelim === '\t' ? 'selected' : ''}>Tabulator (Anki / Quizlet)</option>
              </select>
            </div>
            <div class="form-field">
              <label>Datei einlesen</label>
              <button type="button" class="button secondary-button" id="pick-csv-file" style="width:100%">${icon('upload', 15)} .csv / .tsv wählen</button>
              <input type="file" id="csv-file-input" accept=".csv,.tsv,.txt,text/csv,text/plain" hidden>
            </div>
          </div>
          <div class="form-field" style="margin-bottom:0">
            <label for="csv-text">Einträge (Frage;Antwort;optionaler Hinweis)</label>
            <textarea id="csv-text" placeholder="however;jedoch, allerdings;Gegensatz einleiten&#10;evidence;Beweis, Beleg;Nomen">${esc(draft.csvText)}</textarea>
            <span class="field-help" id="csv-live-count">${parsedCount > 0 ? `${parsedCount} Karte${parsedCount === 1 ? '' : 'n'} erkannt.` : 'Eine Karte pro Zeile. Eine Kopfzeile wird automatisch übersprungen.'}</span>
          </div>
        `;
      }

      openModal(
        `
        <div class="modal-kicker">NEUES LERNSET</div>
        <h2 id="modal-title">Lernmaterial einsortieren</h2>
        <p class="modal-intro">Aus Notizen, eigenen Karten oder CSV-Listen entsteht ein Lernset – lokal, ohne Upload.</p>

        <div class="mode-tabs" role="tablist">
          <button type="button" class="mode-tab ${draft.tab === 'text' ? 'active' : ''}" data-create-tab="text">${icon('fileText', 15)} Aus Text</button>
          <button type="button" class="mode-tab ${draft.tab === 'manual' ? 'active' : ''}" data-create-tab="manual">${icon('edit', 15)} Manuell</button>
          <button type="button" class="mode-tab ${draft.tab === 'csv' ? 'active' : ''}" data-create-tab="csv">${icon('upload', 15)} CSV / Liste</button>
        </div>

        <form id="create-set-form">
          <div class="form-row">
            <div class="form-field">
              <label for="cs-title">Titel</label>
              <input id="cs-title" maxlength="80" value="${esc(draft.title)}" placeholder="z. B. Photosynthese" required>
            </div>
            <div class="form-field">
              <label for="cs-subject">Fach</label>
              <select id="cs-subject">${subjectOptions(draft.subject)}</select>
            </div>
          </div>
          <div class="form-field hidden" id="cs-new-subject-wrap">
            <label for="cs-new-subject">Name des neuen Fachs</label>
            <input id="cs-new-subject" maxlength="32" placeholder="z. B. Physik, Wirtschaft, Spanisch">
          </div>

          ${bodyHtml}

          <div class="modal-actions">
            <button type="button" class="button secondary-button" data-close>Abbrechen</button>
            <button type="submit" class="button primary-button">
              ${draft.tab === 'manual' ? 'Lernset speichern' : 'Vorschau erstellen'}
            </button>
          </div>
        </form>
        `,
        { size: 'modal-lg' }
      );

      const syncCommon = () => {
        draft.title = $('#cs-title')?.value || '';
        const sel = $('#cs-subject')?.value;
        if (sel === '__new') {
          const custom = $('#cs-new-subject')?.value.trim();
          if (custom) draft.subject = custom;
        } else if (sel) {
          draft.subject = sel;
        }
        if (draft.tab === 'text') {
          draft.text = $('#material-text')?.value || '';
          draft.maxCards = Number($('#material-density')?.value) || 12;
        } else if (draft.tab === 'manual') {
          draft.manualCards.forEach((c, idx) => {
            c.q = $(`[data-manual-q="${idx}"]`)?.value || '';
            c.a = $(`[data-manual-a="${idx}"]`)?.value || '';
            c.hint = $(`[data-manual-h="${idx}"]`)?.value || '';
          });
        } else {
          draft.csvText = $('#csv-text')?.value || '';
          draft.csvDelim = $('#csv-delim')?.value || 'auto';
        }
      };

      $('#cs-subject').addEventListener('change', (e) => {
        const showNew = e.target.value === '__new';
        $('#cs-new-subject-wrap').classList.toggle('hidden', !showNew);
        if (showNew) $('#cs-new-subject').focus();
      });

      $$('[data-create-tab]').forEach((btn) =>
        btn.addEventListener('click', () => {
          syncCommon();
          draft.tab = btn.dataset.createTab;
          renderStep();
        })
      );

      $$('[data-sample]').forEach((btn) =>
        btn.addEventListener('click', () => {
          const sample = starterData.SAMPLE_MATERIALS.find((s) => s.id === btn.dataset.sample);
          if (!sample) return;
          draft.title = sample.title;
          draft.subject = ensureSubject(sample.subject, sample.subject === 'Mathematik' ? 'sky' : 'mint', sample.subject === 'Mathematik' ? 'calculator' : 'leaf');
          if (sample.csv) {
            draft.csvText = sample.csv;
            draft.tab = 'csv';
          }
          if (sample.text) {
            draft.text = sample.text;
            draft.tab = 'text';
          }
          renderSubjects();
          renderStep();
          toast('Beispielmaterial eingefügt.');
        })
      );

      if (draft.tab === 'text') {
        const updateTextLive = () => {
          const val = $('#material-text').value.trim();
          const words = (val.match(/[\p{L}\p{N}]+/gu) || []).length;
          $('#material-live-stats').textContent = words
            ? `${words} Wörter · ca. ${Math.max(1, Math.round(words / 180))} min Lesezeit · 100 % lokal`
            : 'Erkennt Überschriften (#), Definitionen (Begriff: Text), F:/A:-Paare und Fließtext – 100 % lokal.';
        };
        const loadTextFile = async (file) => {
          if (!file) return;
          if (file.size > 1024 * 1024) {
            toast('Datei zu groß (maximal 1 MB).', { type: 'error' });
            return;
          }
          try {
            const content = await file.text();
            $('#material-text').value = content;
            draft.text = content;
            if (!$('#cs-title').value.trim()) {
              const name = file.name.replace(/\.(txt|md)$/i, '').replace(/[-_]+/g, ' ').trim();
              $('#cs-title').value = name;
              draft.title = name;
            }
            updateTextLive();
            toast(`„${file.name}“ lokal eingelesen.`);
          } catch {
            toast('Datei konnte nicht gelesen werden.', { type: 'error' });
          }
        };
        $('#material-text').addEventListener('input', updateTextLive);
        $('#pick-text-file').addEventListener('click', () => $('#material-file').click());
        $('#material-file').addEventListener('change', (e) => loadTextFile(e.target.files?.[0]));

        const dz = $('#text-drop-zone');
        dz.addEventListener('dragover', (e) => {
          e.preventDefault();
          dz.classList.add('drag-over');
        });
        dz.addEventListener('dragleave', () => dz.classList.remove('drag-over'));
        dz.addEventListener('drop', (e) => {
          e.preventDefault();
          dz.classList.remove('drag-over');
          loadTextFile(e.dataTransfer?.files?.[0]);
        });
      }

      if (draft.tab === 'manual') {
        $('#manual-add-row').addEventListener('click', () => {
          syncCommon();
          draft.manualCards.push({ q: '', a: '', hint: '' });
          renderStep();
        });
        $$('[data-manual-del]').forEach((btn) =>
          btn.addEventListener('click', () => {
            syncCommon();
            draft.manualCards.splice(Number(btn.dataset.manualDel), 1);
            renderStep();
          })
        );
      }

      if (draft.tab === 'csv') {
        const refreshCount = () => {
          const n = parseDelimitedCards($('#csv-text').value, $('#csv-delim').value).length;
          $('#csv-live-count').textContent = n > 0
            ? `${n} Karte${n === 1 ? '' : 'n'} erkannt.`
            : 'Eine Karte pro Zeile (z. B. Begriff;Antwort).';
        };
        $('#csv-text').addEventListener('input', () => {
          if ($('#csv-text').value.length > 500000) {
            toast('Der Inhalt ist sehr lang – bitte in kleinere Teile aufteilen.', { type: 'error' });
            return;
          }
          refreshCount();
        });
        $('#csv-delim').addEventListener('change', refreshCount);
        $('#pick-csv-file').addEventListener('click', () => $('#csv-file-input').click());
        $('#csv-file-input').addEventListener('change', async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          if (f.size > 1024 * 1024) {
            toast('Datei zu groß (maximal 1 MB).', { type: 'error' });
            return;
          }
          $('#csv-text').value = await f.text();
          if (!$('#cs-title').value.trim()) {
            $('#cs-title').value = f.name.replace(/\.(csv|tsv|txt)$/i, '').replace(/[-_]+/g, ' ');
          }
          refreshCount();
          toast(`„${f.name}“ eingelesen.`);
        });
      }

      $('#create-set-form').addEventListener('submit', (e) => {
        e.preventDefault();
        syncCommon();
        if (!draft.title.trim()) {
          toast('Bitte gib einen Titel an.', { type: 'error' });
          return;
        }
        if ($('#cs-subject').value === '__new' && !$('#cs-new-subject').value.trim()) {
          toast('Bitte benenne das neue Fach.', { type: 'error' });
          return;
        }

        if (draft.tab === 'text') {
          if (draft.text.trim().length < 25) {
            toast('Bitte füge mindestens einen vollständigen Satz oder eine Definition ein.', { type: 'error' });
            return;
          }
          const result = analyzeMaterial(draft.text, draft.maxCards);
          if (!result.cards.length) {
            toast('Aus dem Text ließen sich keine Karten ableiten. Nutze „Begriff: Erklärung“ oder ganze Sätze.', { type: 'error' });
            return;
          }
          draft.preview = { summary: result.summary, keywords: result.keywords, cards: result.cards };
          draft.originalCards = result.cards.map((c) => ({ q: c.q, a: c.a }));
          draft.step = 'preview';
          renderStep();
          return;
        }

        if (draft.tab === 'csv') {
          const cards = parseDelimitedCards(draft.csvText, draft.csvDelim);
          if (!cards.length) {
            toast('Keine gültigen Zeilen erkannt. Prüfe das Trennzeichen.', { type: 'error' });
            return;
          }
          draft.preview = {
            summary: `Importierte Lernliste mit ${cards.length} Karteikarten zu ${draft.subject}.`,
            keywords: extractKeywords(cards.map((c) => c.q).join(' '), 6),
            cards
          };
          draft.originalCards = cards.map((c) => ({ q: c.q, a: c.a }));
          draft.step = 'preview';
          renderStep();
          return;
        }

        const cards = draft.manualCards
          .map((c) => createCard({ q: c.q.trim(), a: c.a.trim(), hint: c.hint.trim() }))
          .filter((c) => c.q && c.a);
        if (!cards.length) {
          toast('Fülle mindestens eine Karte mit Frage und Antwort.', { type: 'error' });
          return;
        }
        const newSet = {
          id: uid('set'),
          title: draft.title.trim().slice(0, 80),
          subject: ensureSubject(draft.subject),
          summary: '',
          sourceText: '',
          keywords: extractKeywords(cards.map((c) => `${c.q} ${c.a}`).join(' '), 6),
          cards,
          minutes: 0,
          favorite: false,
          createdAt: new Date().toISOString(),
          lastStudiedAt: null
        };
        state.sets.unshift(newSet);
        addRecent(newSet.id);
        save();
        closeModal();
        renderAll();
        toast(`Lernset „${newSet.title}“ mit ${cards.length} Karte${cards.length === 1 ? '' : 'n'} erstellt.`, { type: 'success' });
        goPage('detail', { setId: newSet.id });
      });
    }

    renderStep();
  }

  // ---- Lernset-Metadaten bearbeiten ----

  function openEditSetMetaModal(setId) {
    const set = getSet(setId);
    if (!set) return;
    openModal(`
      <div class="modal-kicker">LERNSET BEARBEITEN</div>
      <h2 id="modal-title">${esc(set.title)}</h2>
      <p class="modal-intro">Titel, Fach, Zusammenfassung und Schlüsselbegriffe – alles nur auf diesem Gerät.</p>
      <form id="edit-meta-form">
        <div class="form-row">
          <div class="form-field">
            <label for="em-title">Titel</label>
            <input id="em-title" maxlength="80" value="${esc(set.title)}" required>
          </div>
          <div class="form-field">
            <label for="em-subject">Fach</label>
            <select id="em-subject">
              ${state.subjects.map((s) => `<option value="${esc(s.name)}" ${s.name === set.subject ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-field">
          <label for="em-summary">Kurzzusammenfassung</label>
          <textarea id="em-summary" style="min-height:105px">${esc(set.summary || '')}</textarea>
        </div>
        <div class="form-field">
          <label for="em-keywords">Schlüsselbegriffe (Komma getrennt)</label>
          <input id="em-keywords" value="${esc((set.keywords || []).join(', '))}" placeholder="z. B. Zelle, ATP, Mitochondrien">
        </div>
        <div class="modal-actions">
          <button type="button" class="button secondary-button" data-close>Abbrechen</button>
          <button type="submit" class="button primary-button">Speichern</button>
        </div>
      </form>
    `);

    $('#edit-meta-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const title = $('#em-title').value.trim();
      if (!title) return;
      set.title = title.slice(0, 80);
      set.subject = $('#em-subject').value;
      set.summary = $('#em-summary').value.trim();
      set.keywords = $('#em-keywords').value.split(',').map((k) => k.trim()).filter(Boolean).slice(0, 12);
      save();
      closeModal();
      renderAll();
      updateBreadcrumbs();
      toast('Lernset aktualisiert.', { type: 'success' });
    });
  }

  // ---- Einzelne Karte mit Optionen ----

  function openCardEditorModal(setId, cardId = null) {
    const set = getSet(setId);
    if (!set) return;
    const existing = cardId ? set.cards.find((c) => c.id === cardId) : null;
    const opts = existing?.options?.length ? existing.options : ['', '', '', ''];
    const correctIdx = existing?.correctAnswer && opts.includes(existing.correctAnswer) ? opts.indexOf(existing.correctAnswer) : 0;

    openModal(`
      <div class="modal-kicker">${esc(set.title)}</div>
      <h2 id="modal-title">${existing ? 'Karte bearbeiten' : 'Neue Karteikarte'}</h2>
      <p class="modal-intro">Eigene Quiz-Optionen sind optional. Im Textkörper funktionieren <code>{{Lücke}}</code>, <code>**fett**</code> und <code>&#96;Code&#96;</code>.</p>
      <form id="card-editor-form">
        <div class="form-field">
          <label for="ce-q">Frage / Begriff</label>
          <input id="ce-q" value="${esc(existing?.q || '')}" placeholder="z. B. Wo findet die Zellatmung statt?" required>
        </div>
        <div class="form-field">
          <label for="ce-a">Antwort / Erklärung</label>
          <textarea id="ce-a" style="min-height:95px" placeholder="Ausführliche Antwort …" required>${esc(existing?.a || '')}</textarea>
        </div>
        <div class="form-field">
          <label for="ce-hint">Hinweis (optional)</label>
          <input id="ce-hint" value="${esc(existing?.hint || '')}" placeholder="z. B. Kraftwerke der Zelle">
        </div>
        <details ${existing?.options?.length >= 2 ? 'open' : ''} style="margin-top:8px">
          <summary class="details-summary">Eigene Multiple-Choice-Optionen (optional)</summary>
          <div class="form-row">
            ${[0, 1, 2, 3].map((i) => `
              <div class="form-field" style="margin-bottom:8px">
                <label style="display:flex;align-items:center;gap:6px">
                  <input type="radio" name="ce-correct" value="${i}" ${i === correctIdx ? 'checked' : ''}>
                  Option ${i + 1}${i === correctIdx ? ' · richtig' : ''}
                </label>
                <input id="ce-opt-${i}" value="${esc(opts[i] || '')}" placeholder="Antwortmöglichkeit ${i + 1}">
              </div>
            `).join('')}
          </div>
          <span class="field-help">Mindestens zwei ausgefüllte Felder aktivieren die eigenen Optionen; sonst erzeugt das Quiz sie automatisch.</span>
        </details>
        <div class="modal-actions">
          <button type="button" class="button secondary-button" data-close>Abbrechen</button>
          <button type="submit" class="button primary-button">${existing ? 'Änderungen speichern' : 'Karte hinzufügen'}</button>
        </div>
      </form>
    `);

    $('#card-editor-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const q = $('#ce-q').value.trim();
      const a = $('#ce-a').value.trim();
      const hint = $('#ce-hint').value.trim();
      if (!q || !a) return;

      const rawOpts = [0, 1, 2, 3].map((i) => $(`#ce-opt-${i}`).value.trim());
      const checkedIdx = Number($('input[name="ce-correct"]:checked')?.value || 0);
      const filled = rawOpts.filter(Boolean);
      let options = [];
      let correctAnswer = '';
      if (filled.length >= 2) {
        options = filled;
        correctAnswer = rawOpts[checkedIdx] || filled[0];
      }

      const duplicate = set.cards.find((c) => c.id !== existing?.id && normalizeForSearch(c.q) === normalizeForSearch(q));
      if (duplicate) {
        toast('Diese Frage existiert bereits – bearbeite lieber die vorhandene Karte.', { type: 'error', duration: 5200 });
        return;
      }

      if (existing) {
        Object.assign(existing, { q, a, hint, options, correctAnswer });
        toast('Karte aktualisiert.', { type: 'success' });
      } else {
        set.cards.push(createCard({ q, a, hint, options, correctAnswer }));
        toast('Karte hinzugefügt.', { type: 'success' });
      }
      save();
      closeModal();
      renderAll();
    });
  }

  // ---- Fächer ----

  function openAddSubjectModal() {
    let selectedColor = 'sky';
    let selectedIcon = 'bookOpen';

    openModal(
      `
      <div class="modal-kicker">NEUES FACH</div>
      <h2 id="modal-title">Fach hinzufügen</h2>
      <p class="modal-intro">Ein eigenes Symbol und eine ruhige Farbe machen die Bibliothek lesbarer.</p>
      <form id="add-subject-form">
        <div class="form-field">
          <label for="sub-name">Fachname</label>
          <input id="sub-name" maxlength="32" placeholder="z. B. Mathematik, Informatik, Spanisch" required>
        </div>
        <div class="form-field">
          <label>Farbe</label>
          <div class="swatch-row">
            ${SUBJECT_COLORS.map((c) => `
              <button type="button" class="color-swatch dot-${c.id} ${c.id === selectedColor ? 'selected' : ''}" data-pick-color="${c.id}" aria-label="${esc(c.label)}" title="${esc(c.label)}"></button>
            `).join('')}
          </div>
        </div>
        <div class="form-field">
          <label>Symbol</label>
          <div class="swatch-row icon-swatch-row">
            ${SUBJECT_ICON_KEYS.map((k) => `
              <button type="button" class="icon-swatch ${k === selectedIcon ? 'selected' : ''}" data-pick-icon="${k}" aria-label="Symbol ${k}" title="${k}">${icon(k, 17)}</button>
            `).join('')}
          </div>
        </div>
        <div class="modal-actions">
          <button type="button" class="button secondary-button" data-close>Abbrechen</button>
          <button type="submit" class="button primary-button">Fach anlegen</button>
        </div>
      </form>
      `,
      { size: 'modal-sm' }
    );

    $$('[data-pick-color]').forEach((b) =>
      b.addEventListener('click', () => {
        selectedColor = b.dataset.pickColor;
        $$('[data-pick-color]').forEach((x) => x.classList.toggle('selected', x === b));
      })
    );
    $$('[data-pick-icon]').forEach((b) =>
      b.addEventListener('click', () => {
        selectedIcon = b.dataset.pickIcon;
        $$('[data-pick-icon]').forEach((x) => x.classList.toggle('selected', x === b));
      })
    );

    $('#add-subject-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = $('#sub-name').value.trim();
      if (!name) return;
      if (state.subjects.some((s) => s.name.toLocaleLowerCase('de') === name.toLocaleLowerCase('de'))) {
        toast('Dieses Fach gibt es bereits.', { type: 'error' });
        return;
      }
      state.subjects.push({ name: name.slice(0, 32), color: selectedColor, icon: selectedIcon });
      save();
      closeModal();
      renderAll();
      toast(`Fach „${name}“ angelegt.`, { type: 'success' });
    });
  }

  function openManageSubjectsModal() {
    openModal(
      `
      <div class="modal-kicker">FÄCHER</div>
      <h2 id="modal-title">Fächer verwalten</h2>
      <p class="modal-intro">Farben und Symbole sortieren die Bibliothek – Lernsets bleiben beim Umbenennen erhalten.</p>
      <div class="subject-mgr-list">
        ${state.subjects.map((s) => {
          const count = state.sets.filter((set) => set.subject === s.name).length;
          return `
            <div class="subject-mgr-row">
              <span class="subject-icon tone-${esc(s.color)}">${icon(s.icon, 16)}</span>
              <div>
                <b>${esc(s.name)}</b>
                <small>${count} Lernset${count === 1 ? '' : 's'}</small>
              </div>
              <button type="button" class="button secondary-button btn-xs" data-edit-subject="${esc(s.name)}">Bearbeiten</button>
            </div>
          `;
        }).join('')}
      </div>
      <div class="modal-actions">
        <button type="button" class="button secondary-button" data-close>Schließen</button>
        <button type="button" class="button primary-button" id="mgr-add-subject">Fach hinzufügen</button>
      </div>
      `,
      { size: 'modal-sm' }
    );
    $('#mgr-add-subject').addEventListener('click', () => openAddSubjectModal());
  }

  function openEditSubjectModal(subName) {
    const sub = state.subjects.find((s) => s.name === subName);
    if (!sub) return;
    let selectedColor = sub.color;
    let selectedIcon = sub.icon;
    openModal(
      `
      <div class="modal-kicker">FACH BEARBEITEN</div>
      <h2 id="modal-title">${esc(sub.name)}</h2>
      <form id="edit-subject-form">
        <div class="form-field">
          <label for="es-name">Name</label>
          <input id="es-name" maxlength="32" value="${esc(sub.name)}" required>
        </div>
        <div class="form-field">
          <label>Farbe</label>
          <div class="swatch-row">
            ${SUBJECT_COLORS.map((c) => `
              <button type="button" class="color-swatch dot-${c.id} ${c.id === selectedColor ? 'selected' : ''}" data-pick-color="${c.id}" aria-label="${esc(c.label)}"></button>
            `).join('')}
          </div>
        </div>
        <div class="form-field">
          <label>Symbol</label>
          <div class="swatch-row icon-swatch-row">
            ${SUBJECT_ICON_KEYS.map((k) => `
              <button type="button" class="icon-swatch ${k === selectedIcon ? 'selected' : ''}" data-pick-icon="${k}" aria-label="Symbol ${k}">${icon(k, 17)}</button>
            `).join('')}
          </div>
        </div>
        <div class="modal-actions">
          <button type="button" class="button secondary-button" data-close>Abbrechen</button>
          <button type="submit" class="button primary-button">Speichern</button>
        </div>
      </form>
      `,
      { size: 'modal-sm' }
    );
    $$('[data-pick-color]').forEach((b) =>
      b.addEventListener('click', () => {
        selectedColor = b.dataset.pickColor;
        $$('[data-pick-color]').forEach((x) => x.classList.toggle('selected', x === b));
      })
    );
    $$('[data-pick-icon]').forEach((b) =>
      b.addEventListener('click', () => {
        selectedIcon = b.dataset.pickIcon;
        $$('[data-pick-icon]').forEach((x) => x.classList.toggle('selected', x === b));
      })
    );
    $('#edit-subject-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const nextName = $('#es-name').value.trim().slice(0, 32);
      if (!nextName) return;
      state.sets.forEach((set) => {
        if (set.subject === sub.name) set.subject = nextName;
      });
      state.tasks.forEach((t) => {
        if (t.subject === sub.name) t.subject = nextName;
      });
      sub.name = nextName;
      sub.color = selectedColor;
      sub.icon = selectedIcon;
      save();
      closeModal();
      renderAll();
      toast('Fach aktualisiert.', { type: 'success' });
    });
  }

  // ---- Tagesziel, Profil, Speicher ----

  function openGoalModal() {
    const cur = todayGoal();
    openModal(
      `
      <div class="modal-kicker">DEIN RHYTHMUS</div>
      <h2 id="modal-title">Tagesziel anpassen</h2>
      <p class="modal-intro">Lieber zehn Minuten täglich als einmal im Monat zwei Stunden.</p>
      <form id="goal-form">
        <div class="swatch-row" style="margin-bottom:16px">
          ${[5, 10, 15, 20, 30, 45, 60].map((m) => `<button type="button" class="scope-pill ${m === cur ? 'active' : ''}" data-goal-preset="${m}">${m} min</button>`).join('')}
        </div>
        <div class="form-field">
          <label for="goal-input">Eigener Wert (Minuten pro Tag)</label>
          <input id="goal-input" type="number" min="5" max="180" step="5" value="${cur}" required>
        </div>
        <div class="modal-actions">
          <button type="button" class="button secondary-button" data-close>Abbrechen</button>
          <button type="submit" class="button primary-button">Ziel speichern</button>
        </div>
      </form>
      `,
      { size: 'modal-sm' }
    );
    $$('[data-goal-preset]').forEach((b) =>
      b.addEventListener('click', () => {
        $('#goal-input').value = b.dataset.goalPreset;
        $$('[data-goal-preset]').forEach((x) => x.classList.toggle('active', x === b));
      })
    );
    $('#goal-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const val = clamp(Math.round(Number($('#goal-input').value) || 20), 5, 180);
      state.profile.dailyGoalMinutes = val;
      save();
      closeModal();
      renderAll();
      toast(`Tagesziel auf ${val} Minuten gesetzt.`, { type: 'success' });
    });
  }

  function openProfileModal() {
    let avatarColor = state.profile.avatarColor || 'peach';
    const overall = computeOverallMastery(state.sets);
    openModal(`
      <div class="modal-kicker">PROFIL &amp; EINSTELLUNGEN</div>
      <h2 id="modal-title">Dein lokaler Lernraum</h2>
      <p class="modal-intro">Personalisieren oder alle Lernsets und Fortschritte als JSON sichern.</p>
      <form id="profile-form">
        <div class="form-row">
          <div class="form-field">
            <label for="prof-name">Anzeigename</label>
            <input id="prof-name" maxlength="40" value="${esc(state.profile.name)}" required>
          </div>
          <div class="form-field">
            <label for="prof-goal">Tagesziel (Minuten)</label>
            <input id="prof-goal" type="number" min="5" max="180" value="${todayGoal()}" required>
          </div>
        </div>
        <div class="form-row">
          <div class="form-field">
            <label for="prof-theme">Erscheinungsbild</label>
            <select id="prof-theme">
              <option value="light" ${state.profile.theme === 'light' ? 'selected' : ''}>Hell · Archivpapier</option>
              <option value="dark" ${state.profile.theme === 'dark' ? 'selected' : ''}>Dunkel · Obsidian Studio</option>
              <option value="system" ${state.profile.theme === 'system' ? 'selected' : ''}>Systemeinstellung</option>
            </select>
          </div>
          <div class="form-field">
            <label>Avatar-Farbe</label>
            <div class="swatch-row" style="padding-top:4px">
              ${['peach', 'mint', 'lilac', 'sky', 'rose'].map((c) => `
                <button type="button" class="color-swatch dot-${c} ${c === avatarColor ? 'selected' : ''}" data-av-color="${c}" aria-label="Farbe ${c}"></button>
              `).join('')}
            </div>
          </div>
        </div>

        <div class="info-row" style="margin-bottom:14px">
          <b>${state.sets.length}</b> Lernsets · <b>${overall.total}</b> Karten · <b>${state.totals.minutes}</b> Lernminuten gesamt
        </div>

        <label class="toggle-row" for="prof-reminders">
          <span>
            <b>Täglicher Hinweis</b>
            <small>Beim ersten Öffnen am Tag an fällige Karten erinnern</small>
          </span>
          <input id="prof-reminders" type="checkbox" ${state.profile.reminders !== false ? 'checked' : ''}>
        </label>

        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:6px">
          <button type="button" class="button secondary-button btn-sm" id="backup-export-btn">${icon('download', 14)} Backup exportieren</button>
          <button type="button" class="button secondary-button btn-sm" id="backup-import-btn">${icon('upload', 14)} Backup importieren</button>
          <button type="button" class="button danger-button btn-sm" id="reset-all-btn">${icon('trash', 14)} Zurücksetzen</button>
        </div>

        <div class="modal-actions">
          <button type="button" class="button secondary-button" data-close>Abbrechen</button>
          <button type="submit" class="button primary-button">Speichern</button>
        </div>
      </form>
    `);

    $$('[data-av-color]').forEach((b) =>
      b.addEventListener('click', () => {
        avatarColor = b.dataset.avColor;
        $$('[data-av-color]').forEach((x) => x.classList.toggle('selected', x === b));
      })
    );
    $('#backup-export-btn').addEventListener('click', exportFullBackup);
    $('#backup-import-btn').addEventListener('click', () => $('#global-backup-input').click());
    $('#reset-all-btn').addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'Lernraum wirklich zurücksetzen?',
        message: 'Alle eigenen Lernsets, Aufgaben, Prüfungen und Fortschritte werden gelöscht; die Beispielinhalte kommen zurück.',
        confirmLabel: 'Alles zurücksetzen',
        danger: true
      });
      if (!ok) return;
      localStorage.removeItem(STORE_KEY);
      localStorage.removeItem(LEGACY_KEY);
      localStorage.removeItem(FOCUS_KEY);
      state = starterData.createDefaultState(localDateKey());
      save();
      applyTheme();
      renderAll();
      goPage('home');
      toast('Lernraum zurückgesetzt.');
    });

    $('#profile-form').addEventListener('submit', (e) => {
      e.preventDefault();
      state.profile.name = $('#prof-name').value.trim().slice(0, 40) || 'Lernender';
      state.profile.dailyGoalMinutes = clamp(Math.round(Number($('#prof-goal').value) || 20), 5, 180);
      state.profile.theme = $('#prof-theme').value;
      state.profile.avatarColor = avatarColor;
      state.profile.reminders = $('#prof-reminders')?.checked !== false;
      save();
      applyTheme();
      renderAll();
      closeModal();
      toast('Einstellungen gespeichert.', { type: 'success' });
    });
  }

  function openPrivacyModal() {
    const bytes = storageUsageBytes();
    const kb = (bytes / 1024).toFixed(1);
    const pct = Math.min(100, (bytes / (5 * 1024 * 1024)) * 100);
    openModal(
      `
      <div class="modal-kicker">SPEICHER &amp; PRIVATSPHÄRE</div>
      <h2 id="modal-title">Deine Daten bleiben hier</h2>
      <p class="modal-intro">OpenStudy läuft vollständig in diesem Browser – ohne Konto, ohne Tracking, ohne Server.</p>
      <div class="preview-box">
        <div class="set-progress-head"><span>Lokaler Speicherverbrauch</span><b id="storage-usage-label">${kb} KB / ~5 MB</b></div>
        <div class="progress-track"><div class="progress-fill" id="storage-usage-bar" style="width:${Math.max(1, pct).toFixed(1)}%"></div></div>
      </div>
      <div class="info-list">
        <div class="info-row"><b>Keine Uploads:</b> Texte, Markdown und CSV werden lokal per Heuristik ausgewertet – kein externes Modell.</div>
        <div class="info-row"><b>Volle Kontrolle:</b> Über das Profil sicherst du jederzeit ein JSON-Backup oder überträgst es auf ein anderes Gerät.</div>
        <div class="info-row"><b>Hinweis:</b> Browserdaten löschen entfernt auch Lernsets. Vor größeren Umbauten ein Backup ziehen.</div>
      </div>
      <div class="modal-actions">
        <button type="button" class="button secondary-button" id="privacy-export">${icon('download', 14)} Backup sichern</button>
        <button type="button" class="button primary-button" data-close>Verstanden</button>
      </div>
      `,
      { size: 'modal-sm' }
    );
    $('#privacy-export').addEventListener('click', exportFullBackup);

    storageQuotaInfo().then(({ used, quota, pct: usedPct }) => {
      const label = $('#storage-usage-label');
      const bar = $('#storage-usage-bar');
      if (!label || !bar) return;
      const fmt = (n) => (n >= 1024 * 1024 ? `${(n / (1024 * 1024)).toFixed(1)} MB` : `${(n / 1024).toFixed(1)} KB`);
      label.textContent = `${fmt(used)} von ${fmt(quota)}`;
      bar.style.width = `${Math.max(1, usedPct).toFixed(1)}%`;
    });
  }

  // ---- Aufgabe & Prüfung ----

  function openAddTaskModal() {
    openModal(
      `
      <div class="modal-kicker">LERNPLAN</div>
      <h2 id="modal-title">Aufgabe anlegen</h2>
      <form id="add-task-form">
        <div class="form-field">
          <label for="tk-title">Was möchtest du lernen?</label>
          <input id="tk-title" maxlength="90" placeholder="z. B. 10 Vokabeln im Schreibmodus üben" required>
        </div>
        <div class="form-row">
          <div class="form-field">
            <label for="tk-set">Verknüpftes Lernset (optional)</label>
            <select id="tk-set">
              <option value="">— kein Lernset —</option>
              ${state.sets.map((s) => `<option value="${esc(s.id)}">${esc(s.title)} (${esc(s.subject)})</option>`).join('')}
            </select>
          </div>
          <div class="form-field">
            <label for="tk-mode">Modus</label>
            <select id="tk-mode">
              <option value="cards">Karteikarten</option>
              <option value="quiz">Quiz</option>
              <option value="write">Schreiben</option>
              <option value="match">Zuordnen</option>
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-field">
            <label for="tk-subject">Fach</label>
            <select id="tk-subject">
              ${state.subjects.map((s) => `<option value="${esc(s.name)}">${esc(s.name)}</option>`).join('')}
              <option value="Allgemein">Allgemein</option>
            </select>
          </div>
          <div class="form-field">
            <label for="tk-mins">Dauer (min)</label>
            <input id="tk-mins" type="number" min="3" max="120" value="10" required>
          </div>
        </div>
        <div class="modal-actions">
          <button type="button" class="button secondary-button" data-close>Abbrechen</button>
          <button type="submit" class="button primary-button">Hinzufügen</button>
        </div>
      </form>
      `,
      { size: 'modal-sm' }
    );
    $('#tk-set').addEventListener('change', (e) => {
      const s = getSet(e.target.value);
      if (s) {
        $('#tk-subject').value = s.subject;
        if (!$('#tk-title').value.trim()) $('#tk-title').value = `${s.title} wiederholen`;
      }
    });
    $('#add-task-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const title = $('#tk-title').value.trim();
      if (!title) return;
      state.tasks.push({
        id: uid('task'),
        title: title.slice(0, 90),
        setId: $('#tk-set').value || null,
        subject: $('#tk-subject').value || 'Allgemein',
        mode: $('#tk-mode').value || 'cards',
        minutes: clamp(Math.round(Number($('#tk-mins').value) || 10), 3, 120),
        done: false,
        date: localDateKey()
      });
      save();
      closeModal();
      renderSidebarMeta();
      if (currentPage === 'home') renderHome();
      if (currentPage === 'plan') renderPlan();
      toast('Aufgabe hinzugefügt.', { type: 'success' });
    });
  }

  function openAddExamModal() {
    const defaultDate = addDays(localDateKey(), 14);
    openModal(
      `
      <div class="modal-kicker">PRÜFUNGSTERMIN</div>
      <h2 id="modal-title">Prüfung eintragen</h2>
      <p class="modal-intro">Aus Datum und Lernset berechnet OpenStudy Countdown und ein entspanntes Tagespensum.</p>
      <form id="add-exam-form">
        <div class="form-field">
          <label for="ex-title">Bezeichnung</label>
          <input id="ex-title" maxlength="80" placeholder="z. B. Geschichtsklausur Q11" required>
        </div>
        <div class="form-row">
          <div class="form-field">
            <label for="ex-date">Datum</label>
            <input id="ex-date" type="date" value="${defaultDate}" required>
          </div>
          <div class="form-field">
            <label for="ex-subject">Fach</label>
            <select id="ex-subject">
              ${state.subjects.map((s) => `<option value="${esc(s.name)}">${esc(s.name)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-field">
          <label for="ex-set">Passendes Lernset (für die Tempo-Empfehlung)</label>
          <select id="ex-set">
            <option value="">— optional —</option>
            ${state.sets.map((s) => `<option value="${esc(s.id)}">${esc(s.title)} (${s.cards.length} Karten)</option>`).join('')}
          </select>
        </div>
        <div class="modal-actions">
          <button type="button" class="button secondary-button" data-close>Abbrechen</button>
          <button type="submit" class="button primary-button">Termin speichern</button>
        </div>
      </form>
      `,
      { size: 'modal-sm' }
    );
    $('#ex-set').addEventListener('change', (e) => {
      const s = getSet(e.target.value);
      if (s) $('#ex-subject').value = s.subject;
    });
    $('#add-exam-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const title = $('#ex-title').value.trim();
      const date = $('#ex-date').value;
      if (!title || !date) return;
      state.exams.push({
        id: uid('exam'),
        title: title.slice(0, 80),
        date,
        subject: $('#ex-subject').value || 'Allgemein',
        setId: $('#ex-set').value || null
      });
      save();
      closeModal();
      if (currentPage === 'plan') renderPlan();
      if (currentPage === 'home') renderHome();
      renderNotificationsBadge();
      toast('Prüfung eingetragen.', { type: 'success' });
    });
  }

  // ---- Backup-Import ----

  async function handleBackupFile(file) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast('Datei zu groß (max. 5 MB).', { type: 'error' });
      return;
    }
    let text = '';
    try {
      text = await file.text();
    } catch {
      toast('Die Datei konnte nicht gelesen werden.', { type: 'error' });
      return;
    }
    const result = parseBackupPayload(text);
    if (!result.ok) {
      toast(result.error, { type: 'error', duration: 5000 });
      return;
    }

    if (result.kind === 'backup') {
      const ok = await confirmDialog({
        kicker: 'BACKUP IMPORTIEREN',
        title: 'Komplettes Backup laden?',
        message: `${result.setCount} Lernset${result.setCount === 1 ? '' : 's'} mit ${result.cardCount} Karten. Der aktuelle Stand wird ersetzt.`,
        confirmLabel: 'Backup wiederherstellen'
      });
      if (!ok) return;
      state = migrateState(result.data, starterData.createDefaultState, localDateKey());
      save();
      applyTheme();
      renderAll();
      goPage('home');
      toast(`Backup mit ${state.sets.length} Lernsets wiederhergestellt.`, { type: 'success' });
      return;
    }

    const parsed = result.data;
    const imported = {
      id: uid('set'),
      title: String(parsed.title).trim().slice(0, 80),
      subject: ensureSubject(parsed.subject || 'Allgemein'),
      summary: String(parsed.summary || '').trim(),
      sourceText: String(parsed.sourceText || '').trim(),
      keywords: Array.isArray(parsed.keywords) ? parsed.keywords.filter((k) => typeof k === 'string').slice(0, 12) : [],
      cards: parsed.cards.filter((c) => c && c.q && c.a).map((c) => createCard({ ...c, id: uid('card') })),
      minutes: 0,
      favorite: false,
      createdAt: new Date().toISOString(),
      lastStudiedAt: null
    };
    state.sets.unshift(imported);
    addRecent(imported.id);
    save();
    closeModal();
    renderAll();
    goPage('detail', { setId: imported.id });
    toast(`„${imported.title}“ mit ${imported.cards.length} Karten importiert.`, { type: 'success' });
  }

  // ---- Vorlesen & Zwischenablage ----

  function speakText(text, subject = '') {
    if (!('speechSynthesis' in window)) {
      toast('Vorlesen unterstützt dieser Browser nicht.', { type: 'error' });
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(String(text || '').slice(0, 500));
    const isEnglish = /englisch|english/i.test(subject);
    utter.lang = isEnglish ? 'en-US' : 'de-DE';
    utter.rate = 0.96;
    window.speechSynthesis.speak(utter);
  }

  async function copyText(text, successMessage = 'In die Zwischenablage kopiert.') {
    const value = String(text || '');
    if (!value) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const area = document.createElement('textarea');
        area.value = value;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        area.remove();
      }
      toast(successMessage, { type: 'success' });
    } catch {
      toast('Kopieren nicht möglich – bitte manuell markieren.', { type: 'error' });
    }
  }

  // ---- Lernmodus (eigene Vollbild-Bühne) ----

  function startMixedQuickReview(mode = 'cards') {
    const todayKey = localDateKey();
    const pool = [];
    for (const set of state.sets) {
      for (const card of set.cards) {
        pool.push({
          setId: set.id,
          cardId: card.id,
          due: isCardDue(card, todayKey),
          starred: Boolean(card.starred),
          box: card.box || 0,
          lapses: card.lapses || 0
        });
      }
    }
    if (!pool.length) {
      toast('Erstelle zuerst ein Lernset.', { type: 'error' });
      openCreateSetModal();
      return;
    }
    const picked = buildStudyQueue(pool, { limit: 10, mixNew: 0.3 }).map(({ setId, cardId }) => ({ setId, cardId }));
    launchStudyItems({
      items: picked,
      mode,
      title: pool.some((p) => p.due) ? 'Fällige Karten' : 'Freie Runde',
      subject: 'Gemischt',
      primarySetId: null
    });
  }

  function startWeakCardsReview() {
    const todayKey = localDateKey();
    const pool = [];
    for (const set of state.sets) {
      for (const card of set.cards) {
        const weak = card.starred || (Number(card.lapses) || 0) > 0 || (Number(card.box) || 0) === 0;
        if (!weak) continue;
        pool.push({
          setId: set.id,
          cardId: card.id,
          due: isCardDue(card, todayKey),
          starred: Boolean(card.starred),
          box: card.box || 0,
          lapses: card.lapses || 0
        });
      }
    }
    if (!pool.length) {
      toast('Noch keine schwierigen Karten – markiere Karten mit der Flagge oder vergib „Nochmal“.', { type: 'info' });
      return;
    }
    launchStudyItems({
      items: buildStudyQueue(pool, { limit: 12, mixNew: 0 }).map(({ setId, cardId }) => ({ setId, cardId })),
      mode: 'cards',
      title: 'Schwierige Karten',
      subject: 'Gemischt',
      primarySetId: null
    });
  }

  function startStudy(setId, mode = 'cards', scope = 'all') {
    const set = getSet(setId);
    if (!set || !set.cards.length) {
      toast('Dieses Lernset enthält noch keine Karten.', { type: 'error' });
      return;
    }
    let cards = getScopedCards(set, scope);
    if (!cards.length) {
      if (scope !== 'all') toast('Für diesen Umfang gibt es gerade keine Karten – wir üben alle.', { type: 'info' });
      cards = set.cards;
    }
    if (mode === 'match' && cards.length < 2) {
      toast('„Zuordnen“ braucht mindestens zwei Karten.', { type: 'error' });
      return;
    }
    launchStudyItems({
      items: cards.map((c) => ({ setId: set.id, cardId: c.id })),
      mode,
      title: set.title,
      subject: set.subject,
      primarySetId: set.id
    });
  }

  function startLearningPlanSession() {
    const todayKey = localDateKey();
    const dueSets = state.sets
      .map((s) => ({ s, stats: computeSetStats(s, todayKey) }))
      .filter((x) => x.stats.due > 0)
      .sort((a, b) => b.stats.due - a.stats.due);
    const plan = buildLearningPlan(
      dueSets.map(({ s, stats }) => ({ id: s.id, title: s.title, subject: s.subject, due: stats.due })),
      { dailyGoalMinutes: todayGoal() }
    );
    if (!plan.blocks.length) {
      startMixedQuickReview('cards');
      return;
    }
    const items = [];
    for (const block of plan.blocks) {
      const set = getSet(block.setId);
      if (!set) continue;
      const cards = getScopedCards(set, 'due').slice(0, Math.max(3, block.cards));
      for (const c of cards) items.push({ setId: set.id, cardId: c.id });
    }
    if (!items.length) {
      startMixedQuickReview('cards');
      return;
    }
    launchStudyItems({
      items,
      mode: 'cards',
      title: 'Heutige Etappen',
      subject: 'Gemischt',
      primarySetId: plan.blocks.length === 1 ? plan.blocks[0].setId : null
    });
  }

  function launchStudyItems({ items, mode, title, subject, primarySetId, shuffled = false, reversed = false }) {
    const queue = shuffled ? shuffle(items) : items.slice();
    study = {
      title,
      subject,
      primarySetId,
      mode,
      originalItems: items.slice(),
      queue,
      index: 0,
      flipped: false,
      showHint: false,
      shuffled,
      reversed,
      answered: false,
      quizData: null,
      quizChoice: null,
      writeInput: '',
      writeResult: null,
      showScaffold: false,
      editing: false,
      match: null,
      startedAt: Date.now(),
      elapsedSec: 0,
      paused: false,
      reviewed: 0,
      correct: 0,
      results: [],
      missedKeys: new Set(),
      undoStack: [],
      done: false
    };

    if (mode === 'match') initMatchRound();

    studyPreviousFocus = document.activeElement;
    toggleFocusPopover(false);
    closeNotifications();
    $('#study-overlay').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    document.title = `${study.title} · OpenStudy`;

    if (studyClockInterval) clearInterval(studyClockInterval);
    studyClockInterval = setInterval(() => {
      if (!study || study.paused || study.done) return;
      study.elapsedSec += 1;
      const badge = $('#study-timer-val');
      if (badge) badge.textContent = formatMMSS(study.elapsedSec);
    }, 1000);

    renderStudyStage();
  }

  function getStudyCard(item) {
    if (!item) return null;
    const set = getSet(item.setId);
    const card = set?.cards.find((c) => c.id === item.cardId) || null;
    return set && card ? { set, card } : null;
  }

  function initMatchRound() {
    const slice = shuffle(study.originalItems).slice(0, Math.min(6, study.originalItems.length));
    const tiles = [];
    slice.forEach((it, pairId) => {
      const pair = getStudyCard(it);
      if (!pair) return;
      const qSource = stripClozeSyntax(pair.card.q);
      const aSource = stripClozeSyntax(pair.card.correctAnswer || pair.card.a);
      tiles.push({ id: `q-${pairId}`, pairId, side: 'q', text: qSource.length > 90 ? `${qSource.slice(0, 88)} …` : qSource, matched: false, item: it });
      tiles.push({ id: `a-${pairId}`, pairId, side: 'a', text: aSource.length > 95 ? `${aSource.slice(0, 93)} …` : aSource, matched: false, item: it });
    });
    study.match = {
      tiles: shuffle(tiles),
      selectedId: null,
      wrongIds: [],
      attempts: 0,
      matchedPairs: 0,
      totalPairs: slice.length,
      locked: false
    };
  }

  function switchStudyMode(nextMode) {
    if (!study || study.mode === nextMode) return;
    if (nextMode === 'match' && study.originalItems.length < 2) {
      toast('„Zuordnen“ braucht mindestens zwei Karten.', { type: 'error' });
      return;
    }
    study.mode = nextMode;
    study.index = 0;
    study.queue = study.shuffled ? shuffle(study.originalItems) : study.originalItems.slice();
    Object.assign(study, {
      flipped: false,
      showHint: false,
      answered: false,
      quizData: null,
      quizChoice: null,
      writeInput: '',
      writeResult: null,
      showScaffold: false,
      editing: false,
      done: false
    });
    if (nextMode === 'match') initMatchRound();
    renderStudyStage();
  }

  async function exitStudy({ skipSavePrompt = false } = {}) {
    if (!study) return;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    if (!study.done && study.reviewed > 0 && !skipSavePrompt) commitStudySession(true);
    if (studyClockInterval) {
      clearInterval(studyClockInterval);
      studyClockInterval = null;
    }
    study = null;
    $('#study-overlay').classList.add('hidden');
    if ($('#modal-backdrop').classList.contains('hidden')) document.body.style.overflow = '';
    renderAll();
    if (studyPreviousFocus && typeof studyPreviousFocus.focus === 'function' && document.contains(studyPreviousFocus)) {
      studyPreviousFocus.focus();
    }
    studyPreviousFocus = null;
    updateDocumentTitle();
  }

  function commitStudySession(partial = false) {
    if (!study) return;
    const mins = Math.max(1, Math.round(study.elapsedSec / 60));
    logActivity({ minutes: mins, cards: study.reviewed, correct: study.correct });

    const touchedSetIds = new Set(study.originalItems.map((i) => i.setId));
    const nowIso = new Date().toISOString();
    if (study.primarySetId) {
      const s = getSet(study.primarySetId);
      if (s) {
        s.minutes = (s.minutes || 0) + mins;
        s.lastStudiedAt = nowIso;
        addRecent(s.id);
      }
    } else {
      touchedSetIds.forEach((id) => {
        const s = getSet(id);
        if (s) s.lastStudiedAt = nowIso;
      });
    }

    state.sessions.unshift({
      id: uid('sess'),
      setId: study.primarySetId,
      setTitle: study.title,
      subject: study.subject,
      mode: study.mode,
      minutes: mins,
      reviewed: study.reviewed,
      correct: study.correct,
      at: nowIso
    });
    state.sessions = state.sessions.slice(0, 60);
    save();
    if (partial) toast(`Teilfortschritt gespeichert · ${study.reviewed} Karten, ${mins} min.`);
    return mins;
  }

  function finishStudy() {
    if (!study || study.done) return;
    study.done = true;
    study.finalMinutes = commitStudySession(false);
    renderStudyStage();
  }

  /** Wählt eine lesbare Schriftgröße für Frage und Antwort. */
  function cardTextClass(text) {
    const len = stripClozeSyntax(String(text || '')).length;
    if (len > 150) return 'fc-text fc-text-sm';
    if (len > 74) return 'fc-text fc-text-md';
    return 'fc-text fc-text-lg';
  }

  function srsRatingMarkup(card) {
    const intervals = previewIntervals(card);
    return `
      <div class="srs-rating-grid">
        <button type="button" class="srs-btn srs-again" data-rate="again"><b>Nochmal</b><small>${intervals.again}</small><kbd>1</kbd></button>
        <button type="button" class="srs-btn srs-hard" data-rate="hard"><b>Schwer</b><small>${intervals.hard}</small><kbd>2</kbd></button>
        <button type="button" class="srs-btn srs-good" data-rate="good"><b>Gut</b><small>${intervals.good}</small><kbd>3</kbd></button>
        <button type="button" class="srs-btn srs-easy" data-rate="easy"><b>Leicht</b><small>${intervals.easy}</small><kbd>4</kbd></button>
      </div>
    `;
  }

  function segmentsMarkup(currentIndex, total) {
    const count = Math.min(total, 14);
    const perSeg = total / count;
    return `<div class="study-segments" aria-hidden="true">${Array.from({ length: count }, (_, i) => {
      const start = Math.floor(i * perSeg);
      const cls = start < currentIndex ? 'is-ok' : start === currentIndex ? 'is-current' : '';
      return `<span class="study-seg ${cls}"></span>`;
    }).join('')}</div>`;
  }

  function renderStudyStage() {
    const stage = $('#study-stage');
    if (!study || !stage) return;

    if (study.done) {
      const summary = summarizeStudySession({
        reviewed: study.reviewed,
        correct: study.correct,
        elapsedSec: study.elapsedSec,
        mode: study.mode
      });
      const acc = study.reviewed > 0 ? summary.accuracy : 100;
      const missedList = [...study.missedKeys]
        .map((k) => {
          const [setId, cardId] = k.split('::');
          return { setId, cardId };
        })
        .filter((it) => getStudyCard(it));
      const streak = computeStreak(state.activityLog);
      const goal = todayGoal();
      const todayMinutes = state.activityLog[localDateKey()]?.minutes || 0;
      const goalPct = Math.min(100, Math.round((todayMinutes / goal) * 100));

      stage.innerHTML = `
        <div class="study-header">
          <button type="button" class="button ghost-button btn-sm" id="study-exit-btn">${icon('x', 16)} Schließen</button>
          <div class="study-header-title"><small>${esc(study.subject)}</small><b>${esc(study.title)}</b></div>
          <span style="width:92px"></span>
        </div>
        <div class="study-body">
          <div class="session-done">
            <div class="session-done-badge ${summary.tone === 'high' ? 'tone-high' : ''}">${icon(acc >= 85 && study.reviewed ? 'award' : 'check', 28)}</div>
            <div class="modal-kicker">EINHEIT ABGESCHLOSSEN</div>
            <h2>${esc(summary.headline)}</h2>
            <p>${study.mode === 'match'
              ? `Alle Paare in ${study.match?.attempts || 0} Versuchen zugeordnet.`
              : `${study.reviewed} ${study.reviewed === 1 ? 'Karte' : 'Karten'} aktiv abgerufen – Serie: ${streak.current} ${streak.current === 1 ? 'Tag' : 'Tage'}.`}</p>
            <div class="done-metrics">
              <div class="done-metric"><b>${summary.minutes} min</b><small>Lernzeit</small></div>
              <div class="done-metric"><b>${acc}%</b><small>Trefferquote</small></div>
              <div class="done-metric"><b>${streak.current}</b><small>Tage Serie</small></div>
            </div>
            <div class="done-goal">
              <div class="done-goal-head"><span>Tagesziel</span><b>${todayMinutes} / ${goal} min</b></div>
              <div class="progress-track"><div class="progress-fill ${todayMinutes >= goal ? 'complete' : ''}" style="width:${goalPct}%"></div></div>
              <small>${todayMinutes >= goal ? 'Tagesziel erreicht – stark.' : summary.message}</small>
            </div>
            <div class="done-actions">
              ${missedList.length ? `<button type="button" class="button secondary-button" id="study-retry-missed">Unsicher nochmal (${missedList.length})</button>` : ''}
              <button type="button" class="button secondary-button" id="study-restart-btn">${icon('refresh', 15)} Gleiche Runde</button>
              <button type="button" class="button primary-button" id="study-finish-close">Zurück</button>
            </div>
          </div>
        </div>
      `;
      hydrateIcons(stage);

      $('#study-exit-btn').addEventListener('click', () => exitStudy({ skipSavePrompt: true }));
      $('#study-finish-close').addEventListener('click', () => exitStudy({ skipSavePrompt: true }));
      $('#study-restart-btn').addEventListener('click', () =>
        launchStudyItems({
          items: study.originalItems,
          mode: study.mode,
          title: study.title,
          subject: study.subject,
          primarySetId: study.primarySetId,
          shuffled: study.shuffled,
          reversed: study.reversed
        })
      );
      $('#study-retry-missed')?.addEventListener('click', () =>
        launchStudyItems({
          items: missedList,
          mode: study.mode === 'match' ? 'cards' : study.mode,
          title: `${study.title} · Nachlese`,
          subject: study.subject,
          primarySetId: study.primarySetId
        })
      );
      return;
    }

    const totalCount = study.mode === 'match' ? study.match.totalPairs : study.queue.length;
    const currentPos = study.mode === 'match' ? study.match.matchedPairs : study.index;
    const progressPct = totalCount ? Math.min(100, (currentPos / totalCount) * 100) : 0;

    const headerHtml = `
      <div class="study-header">
        <button type="button" class="button ghost-button btn-sm" id="study-exit-btn">${icon('arrowLeft', 16)} Beenden</button>
        <div class="study-header-title">
          <small>${esc(study.subject)}</small>
          <b>${esc(study.title)}</b>
        </div>
        <div class="study-header-meta">
          <button type="button" class="study-timer-badge" id="study-pause-btn" title="${study.paused ? 'Fortsetzen' : 'Uhr pausieren'}">
            ${icon(study.paused ? 'play' : 'clock', 14)}
            <span id="study-timer-val">${formatMMSS(study.elapsedSec)}</span>
          </button>
        </div>
      </div>

      <div class="study-progress-bar">
        ${segmentsMarkup(currentPos, totalCount)}
        <span>${study.mode === 'match' ? `${study.match.matchedPairs} / ${study.match.totalPairs}` : `${Math.min(study.index + 1, totalCount)} / ${totalCount}`}</span>
      </div>

      <div class="study-toolbar">
        <div class="study-mode-switcher" role="tablist" aria-label="Lernmodus">
          <button type="button" class="study-mode-btn ${study.mode === 'cards' ? 'active' : ''}" data-sm="cards">Karteikarten</button>
          <button type="button" class="study-mode-btn ${study.mode === 'quiz' ? 'active' : ''}" data-sm="quiz">Quiz</button>
          <button type="button" class="study-mode-btn ${study.mode === 'write' ? 'active' : ''}" data-sm="write">Schreiben</button>
          <button type="button" class="study-mode-btn ${study.mode === 'match' ? 'active' : ''}" data-sm="match" ${study.originalItems.length < 2 ? 'disabled' : ''}>Zuordnen</button>
        </div>
        <div class="study-tool-buttons">
          ${study.mode === 'cards' ? `
            <button type="button" class="tool-chip" id="study-undo-btn" ${study.undoStack.length === 0 ? 'disabled' : ''} title="Letzte Bewertung zurücknehmen (Z)">
              ${icon('undo', 14)}<span>Zurück</span>
            </button>
            <button type="button" class="tool-chip ${study.reversed ? 'active' : ''}" id="study-swap-btn" title="Richtung tauschen">
              ${icon('swap', 14)}<span>${study.reversed ? 'A → F' : 'F → A'}</span>
            </button>
          ` : ''}
          ${study.mode !== 'match' ? `
            <button type="button" class="tool-chip ${study.shuffled ? 'active' : ''}" id="study-shuffle-btn" title="Karten mischen">
              ${icon('shuffle', 14)}<span>Mischen</span>
            </button>
            <button type="button" class="tool-chip" id="study-edit-btn" title="Karte direkt bearbeiten (E)">
              ${icon('edit', 14)}<span>Karte</span>
            </button>
          ` : `
            <button type="button" class="tool-chip" id="study-new-match">${icon('refresh', 14)}<span>Neu mischen</span></button>
          `}
        </div>
      </div>
    `;

    let bodyHtml = '';
    if (study.mode === 'match') {
      bodyHtml = `
        <div class="study-body">
          <div class="match-grid">
            ${study.match.tiles.map((t) => {
              const cls = [
                'match-tile',
                t.matched ? 'matched' : '',
                study.match.selectedId === t.id ? 'selected' : '',
                study.match.wrongIds.includes(t.id) ? 'wrong' : ''
              ].filter(Boolean).join(' ');
              return `
                <button type="button" class="${cls}" data-match-tile="${esc(t.id)}" ${t.matched ? 'disabled' : ''}>
                  <span class="match-tile-tag">${t.side === 'q' ? 'Frage' : 'Antwort'}</span>
                  <span>${esc(t.text)}</span>
                </button>
              `;
            }).join('')}
          </div>
          <div class="shortcut-strip">
            <span>Frage und passende Antwort antippen · Versuche: <strong>${study.match.attempts}</strong></span>
          </div>
        </div>
      `;
    } else {
      const currentItem = study.queue[study.index];
      const resolved = getStudyCard(currentItem);
      if (!resolved) {
        finishStudy();
        return;
      }
      const { set, card } = resolved;
      const clozeInFront = hasClozeSyntax(study.reversed ? card.a : card.q);

      if (study.mode === 'cards') {
        const frontText = study.reversed ? card.a : card.q;
        const backText = study.reversed ? card.q : card.a;
        const frontHtml = formatCardHtml(frontText, { clozeMode: 'mask' });
        const backHtml = formatCardHtml(backText, { clozeMode: study.flipped ? 'reveal' : 'mask' });

        bodyHtml = `
          <div class="study-body">
            <div class="flashcard-deck-wrap ${study.index < study.queue.length - 1 ? 'has-stack' : ''}">
              <div class="flashcard-scene ${study.flipped ? 'is-flipped' : ''}" id="flashcard-scene" tabindex="0" role="button" aria-label="Karte umdrehen">
                <div class="flashcard-inner">
                  <div class="flashcard-face flashcard-front">
                    <div class="fc-top">
                      <span class="fc-side-tag">${study.reversed ? 'Antwort' : 'Frage'}${study.primarySetId ? '' : ` · ${esc(set.subject)}`}</span>
                      <div class="fc-actions">
                        ${card.hint ? `<button type="button" class="icon-button subtle-icon-btn" data-fc-hint title="Hinweis (H)" aria-label="Hinweis anzeigen">${icon('lightbulb', 16)}</button>` : ''}
                        <button type="button" class="icon-button subtle-icon-btn" data-fc-speak="front" title="Vorlesen" aria-label="Vorlesen">${icon('volume', 16)}</button>
                        <button type="button" class="icon-button subtle-icon-btn" data-fc-star title="Markieren (S)" aria-label="Karte markieren">${icon(card.starred ? 'flagFilled' : 'flag', 16)}</button>
                      </div>
                    </div>
                    <div class="fc-main">
                      <p class="${cardTextClass(frontText)}">${frontHtml}</p>
                      ${clozeInFront ? '<span class="fc-cloze-note">Lücken sind verdeckt – Antwort zeigt sie aufgelöst.</span>' : ''}
                      ${study.showHint && card.hint ? `<div class="fc-hint-banner">Hinweis: ${esc(card.hint)}</div>` : ''}
                    </div>
                    <div class="fc-bottom"><span>${study.index + 1} von ${study.queue.length}</span><span>Leertaste · umdrehen</span></div>
                  </div>

                  <div class="flashcard-face flashcard-back">
                    <div class="fc-top">
                      <span class="fc-side-tag">${study.reversed ? 'Frage' : 'Antwort'}</span>
                      <div class="fc-actions">
                        <button type="button" class="icon-button subtle-icon-btn" data-fc-speak="back" title="Vorlesen" aria-label="Antwort vorlesen">${icon('volume', 16)}</button>
                        <button type="button" class="icon-button subtle-icon-btn" data-fc-star title="Markieren (S)" aria-label="Karte markieren">${icon(card.starred ? 'flagFilled' : 'flag', 16)}</button>
                      </div>
                    </div>
                    <div class="fc-main">
                      <p class="${cardTextClass(backText)}">${backHtml}</p>
                      <div class="fc-srs-meta">${srsDotsMarkup(card.box)}<span>Stufe ${clamp(Number(card.box) || 0, 0, 4)} von 4 · ${card.reps || 0} Wiederholungen</span></div>
                    </div>
                    <div class="fc-bottom"><span>Wie sicher warst du?</span><span>1 – 4</span></div>
                  </div>
                </div>
              </div>
            </div>

            <div id="study-fc-controls">
              ${study.flipped
                ? srsRatingMarkup(card)
                : `<div class="flip-cta-wrap"><button type="button" class="button primary-button" id="study-flip-btn">Antwort anzeigen</button></div>`}
            </div>

            <div class="shortcut-strip">
              <span><kbd>Leertaste</kbd> umdrehen</span>
              <span><kbd>1</kbd>–<kbd>4</kbd> bewerten</span>
              ${card.hint ? '<span><kbd>H</kbd> Hinweis</span>' : ''}
              <span><kbd>S</kbd> markieren</span>
              <span><kbd>E</kbd> bearbeiten</span>
              <span><kbd>Z</kbd> zurück</span>
            </div>
          </div>
        `;
      } else if (study.mode === 'quiz') {
        if (!study.quizData) study.quizData = buildQuizQuestion(card, set, state.sets);
        const qd = study.quizData;
        const isCorrect = study.answered && study.quizChoice === qd.correctIndex;
        bodyHtml = `
          <div class="study-body">
            <div class="flashcard-deck-wrap">
              <div class="study-card-panel">
                <div class="fc-top">
                  <span class="fc-side-tag">Multiple Choice · ${esc(set.subject)}</span>
                  <div class="fc-actions">
                    ${card.hint && !study.answered ? `<button type="button" class="icon-button subtle-icon-btn" data-fc-hint title="Hinweis">${icon('lightbulb', 16)}</button>` : ''}
                    <button type="button" class="icon-button subtle-icon-btn" data-fc-star title="Markieren">${icon(card.starred ? 'flagFilled' : 'flag', 16)}</button>
                  </div>
                </div>
                <p class="quiz-question">${formatCardHtml(card.q, { clozeMode: 'reveal' })}</p>
                ${study.showHint && card.hint && !study.answered ? `<div class="fc-hint-banner" style="margin:-10px 0 16px">Hinweis: ${esc(card.hint)}</div>` : ''}
                <div class="quiz-options">
                  ${qd.options.map((opt, idx) => {
                    let cls = 'quiz-option';
                    if (study.answered) {
                      if (idx === qd.correctIndex) cls += ' correct';
                      else if (idx === study.quizChoice) cls += ' incorrect';
                    }
                    return `
                      <button type="button" class="${cls}" data-quiz-choice="${idx}" ${study.answered ? 'disabled' : ''}>
                        <span class="quiz-opt-key">${idx + 1}</span>
                        <span>${esc(opt)}</span>
                      </button>
                    `;
                  }).join('')}
                </div>

                ${study.answered ? `
                  <div class="feedback-banner ${isCorrect ? 'ok' : 'bad'}">
                    <strong>${isCorrect ? 'Richtig.' : 'Noch nicht ganz.'}</strong>
                    ${formatCardHtml(card.a, { clozeMode: 'reveal' })}
                  </div>
                ` : ''}

                <div class="study-footer-bar">
                  <span class="study-score">Treffer <b>${study.correct}/${study.reviewed}</b></span>
                  ${study.answered ? `<button type="button" class="button primary-button" id="study-next-btn">
                    ${study.index === study.queue.length - 1 ? 'Auswertung ansehen' : 'Weiter'} →
                  </button>` : ''}
                </div>
              </div>
            </div>
            <div class="shortcut-strip">
              <span><kbd>1</kbd>–<kbd>4</kbd> Antwort wählen</span>
              <span><kbd>↵</kbd> weiter</span>
              <span><kbd>E</kbd> Karte bearbeiten</span>
            </div>
          </div>
        `;
      } else if (study.mode === 'write') {
        const res = study.writeResult;
        const scaffold = buildAnswerScaffold(card.a);
        bodyHtml = `
          <div class="study-body">
            <div class="flashcard-deck-wrap">
              <div class="study-card-panel">
                <div class="fc-top">
                  <span class="fc-side-tag">Schreibmodus · ${esc(set.subject)}</span>
                  <div class="fc-actions">
                    ${card.hint && !study.answered ? `<button type="button" class="icon-button subtle-icon-btn" data-fc-hint title="Hinweis">${icon('lightbulb', 16)}</button>` : ''}
                    <button type="button" class="icon-button subtle-icon-btn" data-fc-star title="Markieren">${icon(card.starred ? 'flagFilled' : 'flag', 16)}</button>
                  </div>
                </div>
                <p class="quiz-question">${formatCardHtml(card.q, { clozeMode: 'mask' })}</p>
                ${study.showHint && card.hint && !study.answered ? `<div class="fc-hint-banner" style="margin:-10px 0 16px">Hinweis: ${esc(card.hint)}</div>` : ''}

                <form class="write-form" id="write-answer-form">
                  ${study.showScaffold && scaffold && !study.answered ? `<div class="write-scaffold-banner" aria-label="Starthilfe">${esc(scaffold)}</div>` : ''}
                  <textarea class="write-input" id="write-answer-input" placeholder="Antwort in eigenen Worten – Schlüsselbegriffe genügen." ${study.answered ? 'readonly' : ''}>${esc(study.writeInput)}</textarea>
                  ${!study.answered ? `
                    <div class="write-actions">
                      <div class="write-actions-left">
                        <button type="button" class="button ghost-button btn-sm" id="write-skip-btn">Lösung zeigen</button>
                        ${scaffold ? `<button type="button" class="tool-chip ${study.showScaffold ? 'active' : ''}" id="write-scaffold-btn" title="Starthilfe (T)">${icon('type', 13)}<span>Starthilfe</span><kbd>T</kbd></button>` : ''}
                      </div>
                      <button type="submit" class="button primary-button">Prüfen →</button>
                    </div>
                  ` : ''}
                </form>

                ${study.answered && res ? `
                  <div class="feedback-banner ${res.status === 'exact' ? 'ok' : res.status === 'close' ? 'close' : 'bad'}">
                    <strong>${res.status === 'exact' ? 'Treffer – sitzt.' : res.status === 'close' ? 'Fast richtig – Musterantwort prüfen.' : 'Vergleiche mit der Musterantwort:'}</strong>
                    ${formatCardHtml(card.a, { clozeMode: 'reveal' })}
                  </div>
                  <div class="study-footer-bar">
                    ${res.status !== 'exact'
                      ? `<button type="button" class="button secondary-button btn-sm" id="write-override-ok">War trotzdem richtig</button>`
                      : '<span class="study-score ok">✓ als gewusst gespeichert</span>'}
                    <button type="button" class="button primary-button" id="study-next-btn">
                      ${study.index === study.queue.length - 1 ? 'Auswertung ansehen' : 'Weiter'} →
                    </button>
                  </div>
                ` : ''}
              </div>
            </div>
            <div class="shortcut-strip">
              <span><kbd>↵</kbd> prüfen / weiter</span>
              <span><kbd>⇧↵</kbd> Zeilenumbruch</span>
              <span><kbd>T</kbd> Starthilfe</span>
              <span><kbd>E</kbd> Karte bearbeiten</span>
            </div>
          </div>
        `;
      }
    }

    stage.innerHTML = headerHtml + bodyHtml;

    if (study.editing) renderStudyEditBar();

    hydrateIcons(stage);
    bindStudyStageHandlers();
  }

  /** Inline-Bearbeitung der gerade sichtbaren Karte, ohne den Lernfluss zu verlassen. */
  function renderStudyEditBar() {
    if (!study) return;
    const resolved = getStudyCard(study.queue[study.index]);
    if (!resolved) return;
    const { card } = resolved;
    const stage = $('#study-stage');
    if (!stage) return;
    $('#study-inline-editor')?.remove();
    const bar = document.createElement('form');
    bar.id = 'study-inline-editor';
    bar.className = 'study-inline-editor';
    bar.innerHTML = `
      <div class="sie-head">
        <b>Karte korrigieren</b>
        <button type="button" class="icon-button subtle-icon-btn" data-sie-cancel aria-label="Abbrechen">${icon('x', 14)}</button>
      </div>
      <label>Frage<textarea data-sie-q rows="2" maxlength="400">${esc(card.q)}</textarea></label>
      <label>Antwort<textarea data-sie-a rows="3" maxlength="900">${esc(card.a)}</textarea></label>
      <label>Hinweis<input type="text" data-sie-h maxlength="160" value="${esc(card.hint || '')}"></label>
      <div class="sie-actions">
        <span class="field-help">Strg + ↵ speichert</span>
        <button type="submit" class="button primary-button btn-sm">Speichern</button>
      </div>
    `;
    stage.appendChild(bar);

    const save = () => {
      const q = bar.querySelector('[data-sie-q]').value.trim();
      const a = bar.querySelector('[data-sie-a]').value.trim();
      const hint = bar.querySelector('[data-sie-h]').value.trim();
      if (!q || !a) {
        toast('Frage und Antwort dürfen nicht leer sein.', { type: 'error' });
        return;
      }
      card.q = q;
      card.a = a;
      card.hint = hint;
      study.editing = false;
      // Frage/Antwort haben sich geändert: zwischengespeicherte Ableitungen verwerfen
      study.quizData = null;
      study.quizChoice = null;
      if (study.mode === 'write' && !study.answered) study.writeResult = null;
      save();
      renderStudyStage();
      toast('Karte gespeichert.', { type: 'success' });
    };
    bar.addEventListener('submit', (e) => {
      e.preventDefault();
      save();
    });
    bar.querySelector('[data-sie-cancel]').addEventListener('click', () => {
      study.editing = false;
      renderStudyStage();
    });
    bar.querySelector('[data-sie-q]').focus();
    bar.querySelector('[data-sie-q]').select();
  }

  function bindStudyStageHandlers() {
    $('#study-exit-btn')?.addEventListener('click', () => exitStudy());
    $('#study-pause-btn')?.addEventListener('click', () => {
      if (!study) return;
      study.paused = !study.paused;
      renderStudyStage();
    });
    $$('[data-sm]').forEach((b) => b.addEventListener('click', () => switchStudyMode(b.dataset.sm)));

    $('#study-shuffle-btn')?.addEventListener('click', () => {
      if (!study) return;
      study.shuffled = !study.shuffled;
      const donePart = study.queue.slice(0, study.index);
      const rest = study.queue.slice(study.index);
      study.queue = [...donePart, ...(study.shuffled ? shuffle(rest) : rest)];
      study.flipped = false;
      study.quizData = null;
      renderStudyStage();
      toast(study.shuffled ? 'Restliche Karten gemischt.' : 'Reihenfolge wiederhergestellt.');
    });

    $('#study-swap-btn')?.addEventListener('click', () => {
      if (!study) return;
      study.reversed = !study.reversed;
      study.flipped = false;
      renderStudyStage();
    });

    $('#study-undo-btn')?.addEventListener('click', undoLastFlashcardRating);
    $('#study-new-match')?.addEventListener('click', () => {
      initMatchRound();
      renderStudyStage();
    });
    $('#study-edit-btn')?.addEventListener('click', () => {
      if (!study || study.mode === 'match') return;
      study.editing = true;
      renderStudyEditBar();
    });

    const resolved = getStudyCard(study?.queue?.[study.index]);

    $$('[data-fc-hint]').forEach((b) =>
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!study) return;
        study.showHint = !study.showHint;
        renderStudyStage();
      })
    );
    $$('[data-fc-star]').forEach((b) =>
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!resolved) return;
        resolved.card.starred = !resolved.card.starred;
        save();
        renderStudyStage();
      })
    );
    $$('[data-fc-speak]').forEach((b) =>
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!resolved) return;
        const side = b.dataset.fcSpeak;
        const text = side === 'front'
          ? stripClozeSyntax(study.reversed ? resolved.card.a : resolved.card.q)
          : stripClozeSyntax(study.reversed ? resolved.card.q : resolved.card.a);
        speakText(text, resolved.set.subject);
      })
    );

    if (study.mode === 'cards') {
      const scene = $('#flashcard-scene');
      scene?.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        flipCurrentCard();
      });
      scene?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          flipCurrentCard();
        }
      });
      $('#study-flip-btn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        flipCurrentCard();
      });
      $$('[data-rate]').forEach((b) => b.addEventListener('click', () => rateFlashcard(b.dataset.rate)));
    } else if (study.mode === 'quiz') {
      $('[data-quiz-choice]')?.focus({ preventScroll: true });
      $$('[data-quiz-choice]').forEach((b) => b.addEventListener('click', () => submitQuizChoice(Number(b.dataset.quizChoice))));
      $('#study-next-btn')?.addEventListener('click', advanceStudy);
    } else if (study.mode === 'write') {
      const input = $('#write-answer-input');
      if (input && !study.answered) {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            submitWrittenAnswer(input.value);
          }
        });
        input.addEventListener('input', () => {
          study.writeInput = input.value;
        });
      }
      $('#write-answer-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        submitWrittenAnswer($('#write-answer-input').value);
      });
      $('#write-skip-btn')?.addEventListener('click', () => submitWrittenAnswer('', true));
      $('#write-scaffold-btn')?.addEventListener('click', () => {
        study.showScaffold = !study.showScaffold;
        renderStudyStage();
      });
      $('#write-override-ok')?.addEventListener('click', overrideWriteAsCorrect);
      $('#study-next-btn')?.addEventListener('click', advanceStudy);
    } else if (study.mode === 'match') {
      $$('[data-match-tile]').forEach((b) => b.addEventListener('click', () => clickMatchTile(b.dataset.matchTile)));
    }
  }

  function flipCurrentCard() {
    if (!study || study.mode !== 'cards' || study.done) return;
    study.flipped = !study.flipped;
    const scene = $('#flashcard-scene');
    const controls = $('#study-fc-controls');
    const resolved = getStudyCard(study.queue[study.index]);
    if (scene && controls && resolved) {
      scene.classList.toggle('is-flipped', study.flipped);
      controls.innerHTML = study.flipped
        ? srsRatingMarkup(resolved.card)
        : `<div class="flip-cta-wrap"><button type="button" class="button primary-button" id="study-flip-btn">Antwort anzeigen</button></div>`;
      $('#study-flip-btn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        flipCurrentCard();
      });
      $$('[data-rate]', controls).forEach((b) => b.addEventListener('click', () => rateFlashcard(b.dataset.rate)));
      if (study.flipped) {
        const back = $('.flashcard-back .fc-main p', scene);
        if (back) back.innerHTML = formatCardHtml(study.reversed ? resolved.card.q : resolved.card.a, { clozeMode: 'reveal' });
      }
      return;
    }
    renderStudyStage();
  }

  function rateFlashcard(rating) {
    if (!study || study.mode !== 'cards' || !study.flipped) return;
    const item = study.queue[study.index];
    const resolved = getStudyCard(item);
    if (!resolved) return;

    const prevCard = { ...resolved.card };
    Object.assign(resolved.card, scheduleCard(resolved.card, rating));

    const key = `${item.setId}::${item.cardId}`;
    let requeuedAt = null;
    if (rating === 'again') {
      study.missedKeys.add(key);
      const insertAt = Math.min(study.queue.length, study.index + 3);
      study.queue.splice(insertAt, 0, { ...item });
      requeuedAt = insertAt;
    } else {
      study.correct += 1;
      study.missedKeys.delete(key);
    }
    study.reviewed += 1;
    study.results.push({ setId: item.setId, cardId: item.cardId, rating });
    study.undoStack.push({ index: study.index, item, prevCard, rating, requeuedAt });

    study.index += 1;
    study.flipped = false;
    study.showHint = false;
    save();

    if (study.index >= study.queue.length) finishStudy();
    else renderStudyStage();
  }

  function undoLastFlashcardRating() {
    if (!study || !study.undoStack.length) return;
    const last = study.undoStack.pop();
    const resolved = getStudyCard(last.item);
    if (resolved) Object.assign(resolved.card, last.prevCard);
    if (last.requeuedAt !== null) study.queue.splice(last.requeuedAt, 1);
    else study.correct = Math.max(0, study.correct - 1);
    study.reviewed = Math.max(0, study.reviewed - 1);
    study.results.pop();
    study.index = last.index;
    study.flipped = true;
    save();
    renderStudyStage();
  }

  function submitQuizChoice(idx) {
    if (!study || study.mode !== 'quiz' || study.answered || !study.quizData) return;
    const item = study.queue[study.index];
    const resolved = getStudyCard(item);
    if (!resolved) return;

    study.answered = true;
    study.quizChoice = idx;
    study.reviewed += 1;
    const isCorrect = idx === study.quizData.correctIndex;
    if (isCorrect) {
      study.correct += 1;
      Object.assign(resolved.card, scheduleCard(resolved.card, 'good'));
    } else {
      study.missedKeys.add(`${item.setId}::${item.cardId}`);
      Object.assign(resolved.card, scheduleCard(resolved.card, 'again'));
    }
    study.results.push({ setId: item.setId, cardId: item.cardId, rating: isCorrect ? 'good' : 'again' });
    save();
    renderStudyStage();
  }

  function submitWrittenAnswer(rawText, skipped = false) {
    if (!study || study.mode !== 'write' || study.answered) return;
    const item = study.queue[study.index];
    const resolved = getStudyCard(item);
    if (!resolved) return;

    study.writeInput = rawText;
    const prevSnapshot = { ...resolved.card };
    const result = skipped
      ? { status: 'wrong', score: 0 }
      : gradeTypedAnswer(rawText, resolved.card.a, resolved.card.correctAnswer);

    study.writeResult = { ...result, prevSnapshot, overridden: false };
    study.answered = true;
    study.reviewed += 1;

    if (result.status === 'exact') {
      study.correct += 1;
      Object.assign(resolved.card, scheduleCard(resolved.card, 'good'));
    } else if (result.status === 'close') {
      study.correct += 1;
      Object.assign(resolved.card, scheduleCard(resolved.card, 'hard'));
    } else {
      study.missedKeys.add(`${item.setId}::${item.cardId}`);
      Object.assign(resolved.card, scheduleCard(resolved.card, 'again'));
    }
    study.results.push({ setId: item.setId, cardId: item.cardId, rating: result.status });
    save();
    renderStudyStage();
  }

  function overrideWriteAsCorrect() {
    if (!study || !study.writeResult || study.writeResult.overridden) return;
    const item = study.queue[study.index];
    const resolved = getStudyCard(item);
    if (!resolved) return;
    if (study.writeResult.status === 'wrong') {
      study.correct += 1;
      study.missedKeys.delete(`${item.setId}::${item.cardId}`);
    }
    Object.assign(resolved.card, scheduleCard(study.writeResult.prevSnapshot, 'good'));
    study.writeResult.status = 'exact';
    study.writeResult.overridden = true;
    save();
    renderStudyStage();
  }

  function advanceStudy() {
    if (!study) return;
    study.index += 1;
    Object.assign(study, {
      answered: false,
      flipped: false,
      showHint: false,
      quizData: null,
      quizChoice: null,
      writeInput: '',
      writeResult: null,
      showScaffold: false
    });
    if (study.index >= study.queue.length) finishStudy();
    else renderStudyStage();
  }

  function clickMatchTile(tileId) {
    if (!study || !study.match || study.match.locked) return;
    const m = study.match;
    const tile = m.tiles.find((t) => t.id === tileId);
    if (!tile || tile.matched) return;

    if (!m.selectedId) {
      m.selectedId = tileId;
      renderStudyStage();
      return;
    }
    if (m.selectedId === tileId) {
      m.selectedId = null;
      renderStudyStage();
      return;
    }

    const first = m.tiles.find((t) => t.id === m.selectedId);
    m.attempts += 1;
    study.reviewed += 1;

    if (first && first.pairId === tile.pairId && first.side !== tile.side) {
      first.matched = true;
      tile.matched = true;
      m.selectedId = null;
      m.matchedPairs += 1;
      study.correct += 1;
      const resolved = getStudyCard(tile.item);
      if (resolved) Object.assign(resolved.card, scheduleCard(resolved.card, 'good'));
      save();
      if (m.matchedPairs >= m.totalPairs) setTimeout(() => finishStudy(), 280);
      renderStudyStage();
    } else {
      m.wrongIds = [m.selectedId, tileId];
      m.selectedId = null;
      m.locked = true;
      if (first?.item) study.missedKeys.add(`${first.item.setId}::${first.item.cardId}`);
      renderStudyStage();
      setTimeout(() => {
        if (!study || !study.match) return;
        study.match.wrongIds = [];
        study.match.locked = false;
        renderStudyStage();
      }, 460);
    }
  }

  // ---- Befehlspalette ----

  function openPalette() {
    palettePreviousFocus = document.activeElement;
    toggleFocusPopover(false);
    closeNotifications();
    $('#palette-backdrop').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    const inp = $('#palette-input');
    inp.value = '';
    paletteIndex = 0;
    renderPaletteResults('');
    inp.focus();
  }

  function closePalette() {
    $('#palette-backdrop').classList.add('hidden');
    if ($('#modal-backdrop').classList.contains('hidden') && $('#study-overlay').classList.contains('hidden')) {
      document.body.style.overflow = '';
    }
    if (palettePreviousFocus && typeof palettePreviousFocus.focus === 'function' && document.contains(palettePreviousFocus)) {
      palettePreviousFocus.focus();
    }
    palettePreviousFocus = null;
  }

  function renderPaletteResults(query) {
    const q = query.trim().toLocaleLowerCase('de');
    const items = [];

    const actions = [
      { group: 'Aktionen', icon: 'plus', title: 'Neues Lernset anlegen', sub: 'Aus Text, manuell oder CSV', run: () => openCreateSetModal() },
      { group: 'Aktionen', icon: 'zap', title: 'Fällige Karten üben', sub: 'Gemischt, zehn Karten', run: () => startMixedQuickReview('cards') },
      { group: 'Aktionen', icon: 'flag', title: 'Schwierige Karten üben', sub: 'Markiert und oft vergessen', run: () => startWeakCardsReview() },
      { group: 'Aktionen', icon: 'clock', title: 'Fokus-Timer starten', sub: 'Pomodoro im Topbar', run: () => { toggleFocusPopover(true); } },
      { group: 'Aktionen', icon: resolvedTheme() === 'dark' ? 'sun' : 'moon', title: 'Erscheinungsbild wechseln', sub: `${themeCycleLabel(state.profile.theme || 'light')} aktiv`, run: toggleThemeQuick },
      { group: 'Aktionen', icon: 'calendar', title: 'Aufgabe hinzufügen', sub: 'Lernblock im Planer', run: () => openAddTaskModal() },
      { group: 'Aktionen', icon: 'award', title: 'Prüfung eintragen', sub: 'Countdown & Tagestempo', run: () => openAddExamModal() },
      { group: 'Aktionen', icon: 'upload', title: 'Backup importieren', sub: 'JSON-Backup oder einzelnes Set', run: () => $('#global-backup-input').click() },
      { group: 'Aktionen', icon: 'download', title: 'Backup exportieren', sub: 'Alle Daten als JSON sichern', run: exportFullBackup },
      { group: 'Aktionen', icon: 'shield', title: 'Speicher & Privatsphäre', sub: 'Lokale Daten prüfen', run: openPrivacyModal },
      { group: 'Navigation', icon: 'today', title: 'Heute', sub: 'Arbeitstisch und Tagesziel', run: () => goPage('home') },
      { group: 'Navigation', icon: 'layers', title: 'Bibliothek', sub: `${state.sets.length} Lernsets`, run: () => goPage('library') },
      { group: 'Navigation', icon: 'calendar', title: 'Planer', sub: 'Aufgaben, Vorschau, Prüfungen', run: () => goPage('plan') },
      { group: 'Navigation', icon: 'chart', title: 'Statistik', sub: 'Verlauf und Wissensstand', run: () => goPage('progress') }
    ];

    const shortcuts = [
      { group: 'Tastenkürzel', icon: 'keyboard', title: 'Strg/⌘ + K', sub: 'Schnellsuche und Befehle' },
      { group: 'Tastenkürzel', icon: 'keyboard', title: 'Leertaste', sub: 'Karte umdrehen' },
      { group: 'Tastenkürzel', icon: 'keyboard', title: '1 – 4', sub: 'Bewerten oder Quiz-Antwort wählen' },
      { group: 'Tastenkürzel', icon: 'keyboard', title: 'H · S · Z', sub: 'Hinweis · markieren · zurücknehmen' },
      { group: 'Tastenkürzel', icon: 'keyboard', title: 'E · T', sub: 'Karte bearbeiten · Starthilfe im Schreibmodus' },
      { group: 'Tastenkürzel', icon: 'keyboard', title: 'G', sub: 'Fokus-Timer öffnen' },
      { group: 'Tastenkürzel', icon: 'keyboard', title: 'Strg + S', sub: 'JSON-Backup exportieren' },
      { group: 'Tastenkürzel', icon: 'keyboard', title: '/', sub: 'Bibliothekssuche fokussieren' }
    ];

    if (q.length >= 2) {
      let hits = 0;
      for (const s of state.sets) {
        for (const c of s.cards) {
          if (hits >= 6) break;
          if (matchesSearch(query, [c.q, c.a])) {
            items.push({
              group: 'Karten',
              icon: 'fileText',
              title: stripClozeSyntax(c.q),
              sub: `${s.title} · ${stripClozeSyntax(c.a).slice(0, 75)}`,
              run: () => {
                detailSearchTerm = query.trim();
                goPage('detail', { setId: s.id });
              }
            });
            hits += 1;
          }
        }
        if (hits >= 6) break;
      }
    }

    for (const s of state.sets) {
      if (!q || matchesSearch(query, [s.title, s.subject, s.summary || ''])) {
        const st = computeSetStats(s);
        items.push({
          group: 'Lernsets',
          icon: getSubjectMeta(s.subject).icon,
          title: s.title,
          sub: `${s.subject} · ${st.total} Karten · ${st.due} fällig · ${st.progress}%`,
          run: () => goPage('detail', { setId: s.id })
        });
      }
    }

    for (const a of actions) if (!q || matchesSearch(query, [a.title, a.sub])) items.push(a);
    for (const sc of shortcuts) if (q && matchesSearch(query, [sc.title, sc.sub])) items.push(sc);

    const dedupe = new Map();
    for (const it of items) {
      const key = `${it.group}|${it.title}`;
      if (!dedupe.has(key)) dedupe.set(key, it);
    }
    const merged = [...dedupe.values()];
    const runnable = merged.filter((it) => typeof it.run === 'function');
    const refs = merged.filter((it) => typeof it.run !== 'function');
    paletteItems = [...runnable.slice(0, 16), ...refs.slice(0, 8)];
    paletteIndex = Math.min(paletteIndex, Math.max(0, paletteItems.length - 1));

    const box = $('#palette-results');
    if (!paletteItems.length) {
      box.innerHTML = `<div class="notif-empty">Keine Treffer für „${esc(query)}“.</div>`;
      return;
    }

    let lastGroup = '';
    box.innerHTML = paletteItems.map((it, idx) => {
      const heading = it.group !== lastGroup ? `<div class="palette-group-label">${esc(it.group)}</div>` : '';
      lastGroup = it.group;
      const isRef = typeof it.run !== 'function';
      return `${heading}
        <button type="button" class="palette-item ${idx === paletteIndex ? 'active' : ''} ${isRef ? 'palette-item-ref' : ''}" data-pal-idx="${idx}" role="option" aria-selected="${idx === paletteIndex}">
          ${icon(it.icon, 16)}
          <span class="palette-item-copy">
            <b>${esc(it.title)}</b>
            <small>${esc(it.sub)}</small>
          </span>
          ${isRef ? '<kbd class="palette-ref-kbd">Tipp</kbd>' : ''}
        </button>`;
    }).join('');
    const activeEl = box.querySelector('.palette-item.active');
    activeEl?.scrollIntoView({ block: 'nearest' });
    const inp = $('#palette-input');
    if (inp && activeEl) {
      if (!activeEl.id) activeEl.id = `pal-opt-${paletteIndex}`;
      inp.setAttribute('aria-activedescendant', activeEl.id);
    }
  }

  function runPaletteItem(idx) {
    const it = paletteItems[idx];
    if (!it || typeof it.run !== 'function') return;
    closePalette();
    it.run();
  }

  // ---- Globales Rendern ----

  function renderAll() {
    renderProfileBadges();
    renderSubjects();
    renderSidebarMeta();
    renderNotificationsBadge();
    renderFocusTimerUI();
    if (currentPage === 'home') renderHome();
    if (currentPage === 'library') renderLibrary();
    if (currentPage === 'detail') renderDetail();
    if (currentPage === 'plan') renderPlan();
    if (currentPage === 'progress') renderProgress();
    hydrateIcons();
  }

  // ---- Ereignisse ----

  function bindEvents() {
    const isMac = /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent || '');
    const kbd = $('#search-shortcut-kbd');
    if (kbd) kbd.textContent = isMac ? '⌘K' : 'Strg+K';

    window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
      if (state.profile.theme === 'system') applyTheme();
    });

    document.addEventListener('click', async (e) => {
      const target = e.target;

      if (!target.closest('#notifications-popover') && !target.closest('#notification-button')) closeNotifications();
      if (!target.closest('#focus-popover') && !target.closest('#topbar-timer-pill') && !target.closest('#focus-widget')) {
        toggleFocusPopover(false);
      }

      if (!$('#palette-backdrop').classList.contains('hidden')) {
        if (!target.closest('#palette')) closePalette();
        else if (!target.closest('[data-pal-idx]')) return;
      }

      if (target.closest('[data-close]')) {
        closeModal();
        return;
      }

      const pageBtn = target.closest('[data-page], [data-go]');
      if (pageBtn) {
        e.preventDefault();
        goPage(pageBtn.dataset.page || pageBtn.dataset.go);
        return;
      }

      // Fachfilter in der Seitenleiste
      const subBtn = target.closest('[data-subject]');
      if (subBtn) {
        activeSubject = activeSubject === subBtn.dataset.subject && currentPage === 'library' ? null : subBtn.dataset.subject;
        activeFilter = 'Alle';
        goPage('library', { resetSubject: false });
        return;
      }

      const favBtn = target.closest('[data-favorite]');
      if (favBtn) {
        e.stopPropagation();
        const s = getSet(favBtn.dataset.favorite);
        if (s) {
          s.favorite = !s.favorite;
          save();
          renderAll();
          toast(s.favorite ? 'Auf die Merkliste gesetzt.' : 'Von der Merkliste entfernt.');
        }
        return;
      }

      const studyBtn = target.closest('[data-study]');
      if (studyBtn) {
        e.stopPropagation();
        startStudy(studyBtn.dataset.study, studyBtn.dataset.studyMode || 'cards', studyBtn.dataset.studyScope || 'all');
        return;
      }

      const openSetEl = target.closest('[data-open-set]');
      if (openSetEl) {
        e.preventDefault();
        goPage('detail', { setId: openSetEl.dataset.openSet });
        return;
      }

      if (target.closest('[data-new], #new-set, #library-new, #empty-create')) {
        openCreateSetModal('text');
        return;
      }

      if (target.closest('#quick-review, [data-quick-review]')) {
        startMixedQuickReview('cards');
        return;
      }
      if (target.closest('#home-weak-btn')) {
        startWeakCardsReview();
        return;
      }
      if (target.closest('[data-launch-plan]')) {
        startLearningPlanSession();
        return;
      }
      if (target.closest('#plan-mixed-review')) {
        startMixedQuickReview('cards');
        return;
      }

      // Fokus-Timer
      if (target.closest('#topbar-timer-pill')) {
        toggleFocusPopover();
        return;
      }
      const presetBtn = target.closest('[data-focus-preset]');
      if (presetBtn) {
        setFocusPreset(Number(presetBtn.dataset.focusPreset));
        return;
      }
      const breakBtn = target.closest('[data-focus-break]');
      if (breakBtn) {
        setFocusPreset(Number(breakBtn.dataset.focusBreak), { isBreak: true });
        return;
      }
      if (target.closest('#focus-toggle, [data-focus-toggle]')) {
        toggleFocusTimer();
        return;
      }
      if (target.closest('#focus-reset, [data-focus-reset]')) {
        setFocusPreset(focusTimer.presetMinutes, { isBreak: focusTimer.breakMode });
        return;
      }

      if (target.closest('#next-quote-btn')) {
        state.quoteIndex = (state.quoteIndex + 1) % starterData.QUOTES.length;
        save();
        const note = $('.desk-margin-note span');
        if (note) note.textContent = starterData.QUOTES[state.quoteIndex % starterData.QUOTES.length].text;
        return;
      }

      if (target.closest('#edit-goal-btn')) {
        openGoalModal();
        return;
      }
      if (target.closest('#quick-help')) {
        openPalette();
        return;
      }

      const filterTab = target.closest('[data-filter]');
      if (filterTab) {
        activeFilter = filterTab.dataset.filter;
        renderLibrary();
        return;
      }

      const subPill = target.closest('[data-filter-subject]');
      if (subPill) {
        activeSubject = subPill.dataset.filterSubject || null;
        renderLibrary();
        updateBreadcrumbs();
        renderSubjects();
        return;
      }

      const viewBtn = target.closest('[data-view]');
      if (viewBtn) {
        state.viewMode = viewBtn.dataset.view;
        save();
        renderLibrary();
        return;
      }

      if (target.closest('#clear-subject-chip')) {
        activeSubject = null;
        renderLibrary();
        renderSubjects();
        updateBreadcrumbs();
        return;
      }
      if (target.closest('#clear-term-chip, #clear-library-search')) {
        librarySearchTerm = '';
        const input = $('#library-search');
        if (input) input.value = '';
        renderLibrary();
        return;
      }
      if (target.closest('#clear-status-chip')) {
        activeFilter = 'Alle';
        renderLibrary();
        return;
      }
      if (target.closest('#reset-filters-btn')) {
        activeSubject = null;
        activeFilter = 'Alle';
        librarySearchTerm = '';
        const input = $('#library-search');
        if (input) input.value = '';
        renderLibrary();
        renderSubjects();
        updateBreadcrumbs();
        return;
      }
      if (target.closest('#import-backup-quick')) {
        $('#global-backup-input').click();
        return;
      }

      // Detail
      const dTab = target.closest('[data-detail-tab]');
      if (dTab) {
        activeDetailTab = dTab.dataset.detailTab;
        renderDetail();
        return;
      }
      const dScope = target.closest('[data-detail-scope]');
      if (dScope) {
        activeDetailScope = dScope.dataset.detailScope;
        renderDetail();
        return;
      }
      const dLaunch = target.closest('[data-launch-mode]');
      if (dLaunch && activeSetId) {
        startStudy(activeSetId, dLaunch.dataset.launchMode, activeDetailScope);
        return;
      }

      if (target.closest('#edit-set-meta-btn, #edit-set-meta-inline') && activeSetId) {
        openEditSetMetaModal(activeSetId);
        return;
      }
      if (target.closest('#detail-add-card, #detail-add-card-empty') && activeSetId) {
        openCardEditorModal(activeSetId);
        return;
      }
      if (target.closest('#toggle-hide-answers')) {
        detailHideAnswers = !detailHideAnswers;
        renderDetail();
        return;
      }
      if (target.closest('[data-card-filter-reset]')) {
        detailCardFilter = 'all';
        detailSearchTerm = '';
        renderDetail();
        return;
      }

      const keywordBtn = target.closest('[data-keyword-filter]');
      if (keywordBtn) {
        detailSearchTerm = keywordBtn.dataset.keywordFilter;
        if (activeDetailTab !== 'cards') activeDetailTab = 'cards';
        renderDetail();
        const searchEl = $('#detail-card-search');
        searchEl?.focus();
        return;
      }

      const peek = target.closest('[data-peek-answer]');
      if (peek && detailHideAnswers) {
        peek.classList.toggle('blurred');
        return;
      }

      const speakBtn = target.closest('[data-speak-text]');
      if (speakBtn) {
        speakText(speakBtn.dataset.speakText, '');
        return;
      }

      const starCard = target.closest('[data-star-card]');
      if (starCard && activeSetId) {
        const s = getSet(activeSetId);
        const c = s?.cards.find((x) => x.id === starCard.dataset.starCard);
        if (c) {
          c.starred = !c.starred;
          save();
          renderDetail();
        }
        return;
      }

      const editCard = target.closest('[data-edit-card]');
      if (editCard && activeSetId) {
        openCardEditorModal(activeSetId, editCard.dataset.editCard);
        return;
      }

      const delCard = target.closest('[data-delete-card]');
      if (delCard && activeSetId) {
        const s = getSet(activeSetId);
        if (!s) return;
        const idx = s.cards.findIndex((x) => x.id === delCard.dataset.deleteCard);
        if (idx === -1) return;
        const [removed] = s.cards.splice(idx, 1);
        save();
        renderDetail();
        renderSidebarMeta();
        toast('Karte entfernt.', {
          undo: () => {
            s.cards.splice(idx, 0, removed);
            save();
            renderAll();
          }
        });
        return;
      }

      if (target.closest('#print-sheet-btn, #print-sheet-btn-2')) {
        window.print();
        return;
      }

      const expBtn = target.closest('[data-export-set]');
      if (expBtn && activeSetId) {
        const s = getSet(activeSetId);
        if (!s) return;
        const fmt = expBtn.dataset.exportSet;
        const base = slugify(s.title);
        if (fmt === 'csv') downloadFile(`${base}.csv`, formatSetAsCSV(s), 'text/csv;charset=utf-8');
        if (fmt === 'tsv') downloadFile(`${base}-anki.tsv`, formatSetAsTSV(s), 'text/tab-separated-values;charset=utf-8');
        if (fmt === 'md') downloadFile(`${base}.md`, formatSetAsMarkdown(s), 'text/markdown;charset=utf-8');
        if (fmt === 'json') downloadFile(`${base}.json`, JSON.stringify(s, null, 2), 'application/json;charset=utf-8');
        toast(`Als ${fmt === 'tsv' ? 'Anki-TSV' : fmt.toUpperCase()} exportiert.`, { type: 'success' });
        return;
      }

      if (target.closest('#duplicate-set-btn') && activeSetId) {
        const orig = getSet(activeSetId);
        if (!orig) return;
        const clone = (value) => (typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value)));
        const copy = {
          ...clone(orig),
          id: uid('set'),
          title: `${orig.title} (Kopie)`.slice(0, 80),
          minutes: 0,
          createdAt: new Date().toISOString(),
          lastStudiedAt: null,
          cards: orig.cards.map((c) => createCard({ q: c.q, a: c.a, hint: c.hint, options: c.options, correctAnswer: c.correctAnswer }))
        };
        state.sets.unshift(copy);
        save();
        renderAll();
        goPage('detail', { setId: copy.id });
        toast('Lernset dupliziert.', { type: 'success' });
        return;
      }

      if (target.closest('#reset-set-progress-btn') && activeSetId) {
        const s = getSet(activeSetId);
        if (!s) return;
        const ok = await confirmDialog({
          title: 'Fortschritt zurücksetzen?',
          message: `Alle ${s.cards.length} Karten in „${s.title}“ beginnen wieder bei Stufe 0.`,
          confirmLabel: 'Zurücksetzen',
          danger: true
        });
        if (!ok) return;
        s.cards = s.cards.map((c) =>
          createCard({ id: c.id, q: c.q, a: c.a, hint: c.hint, options: c.options, correctAnswer: c.correctAnswer, starred: c.starred })
        );
        save();
        renderAll();
        toast('Lernstand zurückgesetzt.');
        return;
      }

      if (target.closest('#delete-set-detail-btn') && activeSetId) {
        const s = getSet(activeSetId);
        if (!s) return;
        const ok = await confirmDialog({
          title: `„${s.title}“ löschen?`,
          message: 'Das Lernset und alle Karten werden dauerhaft von diesem Gerät entfernt.',
          confirmLabel: 'Endgültig löschen',
          danger: true
        });
        if (!ok) return;
        const removedSet = s;
        const removedIndex = state.sets.findIndex((x) => x.id === s.id);
        const unlinkedTasks = state.tasks.filter((t) => t.setId === s.id).map((t) => t.id);
        const unlinkedExams = state.exams.filter((ex) => ex.setId === s.id).map((ex) => ex.id);
        state.sets = state.sets.filter((x) => x.id !== s.id);
        state.recent = state.recent.filter((x) => x !== s.id);
        state.tasks.forEach((t) => {
          if (t.setId === s.id) t.setId = null;
        });
        state.exams.forEach((ex) => {
          if (ex.setId === s.id) ex.setId = null;
        });
        activeSetId = null;
        save();
        renderAll();
        goPage('library');
        toast(`„${s.title}“ gelöscht.`, {
          undo: () => {
            state.sets.splice(clamp(removedIndex, 0, state.sets.length), 0, removedSet);
            state.tasks.forEach((t) => {
              if (unlinkedTasks.includes(t.id)) t.setId = removedSet.id;
            });
            state.exams.forEach((ex) => {
              if (unlinkedExams.includes(ex.id)) ex.setId = removedSet.id;
            });
            save();
            renderAll();
            toast('Lernset wiederhergestellt.', { type: 'success' });
          }
        });
        return;
      }

      // Planer
      if (target.closest('#add-task-btn, #add-task-inline')) {
        openAddTaskModal();
        return;
      }
      if (target.closest('#add-exam-btn')) {
        openAddExamModal();
        return;
      }

      if (target.closest('#auto-plan-btn')) {
        const todayKey = localDateKey();
        const dueSets = state.sets
          .map((s) => ({ s, stats: computeSetStats(s, todayKey) }))
          .filter((x) => x.stats.due > 0 && !state.tasks.some((t) => !t.done && t.setId === x.s.id))
          .sort((a, b) => b.stats.due - a.stats.due)
          .slice(0, 3);
        dueSets.forEach(({ s, stats }) => {
          state.tasks.push({
            id: uid('task'),
            title: `${stats.due} fällige Karte${stats.due === 1 ? '' : 'n'} in „${s.title}“`,
            setId: s.id,
            subject: s.subject,
            mode: 'cards',
            minutes: Math.max(5, Math.min(25, stats.due * 2)),
            done: false,
            date: todayKey
          });
        });
        save();
        renderPlan();
        renderSidebarMeta();
        toast(dueSets.length
          ? `${dueSets.length} Aufgabe${dueSets.length === 1 ? '' : 'n'} vorgeschlagen.`
          : 'Alle fälligen Lernsets stehen bereits auf dem Plan.');
        return;
      }

      const toggleTaskBtn = target.closest('[data-toggle-task]');
      if (toggleTaskBtn) {
        const t = state.tasks.find((x) => x.id === toggleTaskBtn.dataset.toggleTask);
        if (t) {
          t.done = !t.done;
          save();
          renderSidebarMeta();
          if (currentPage === 'home') {
            renderHomePlan();
            renderHomeDesk(computeOverallMastery(state.sets), todayGoal(), state.activityLog[localDateKey()]?.minutes || 0, computeStreak(state.activityLog));
          }
          if (currentPage === 'plan') renderPlan();
        }
        return;
      }

      const delTaskBtn = target.closest('[data-delete-task]');
      if (delTaskBtn) {
        const idx = state.tasks.findIndex((x) => x.id === delTaskBtn.dataset.deleteTask);
        if (idx !== -1) {
          const [removed] = state.tasks.splice(idx, 1);
          save();
          renderSidebarMeta();
          if (currentPage === 'home') renderHomePlan();
          if (currentPage === 'plan') renderPlan();
          toast('Aufgabe entfernt.', {
            undo: () => {
              state.tasks.splice(clamp(idx, 0, state.tasks.length), 0, removed);
              save();
              renderAll();
            }
          });
        }
        return;
      }

      const delExamBtn = target.closest('[data-delete-exam]');
      if (delExamBtn) {
        const idx = state.exams.findIndex((x) => x.id === delExamBtn.dataset.deleteExam);
        if (idx !== -1) {
          const [removed] = state.exams.splice(idx, 1);
          save();
          renderPlan();
          renderNotificationsBadge();
          toast('Prüfungstermin entfernt.', {
            undo: () => {
              state.exams.splice(idx, 0, removed);
              save();
              renderAll();
            }
          });
        }
        return;
      }

      // Seitenleiste & Topbar
      if (target.closest('#add-subject')) {
        openAddSubjectModal();
        return;
      }
      if (target.closest('#manage-subjects')) {
        openManageSubjectsModal();
        return;
      }
      if (target.closest('[data-edit-subject]')) {
        openEditSubjectModal(target.closest('[data-edit-subject]').dataset.editSubject);
        return;
      }
      if (target.closest('#privacy-info')) {
        openPrivacyModal();
        return;
      }
      if (target.closest('#profile-button, #top-avatar-button')) {
        openProfileModal();
        return;
      }
      if (target.closest('#theme-toggle')) {
        toggleThemeQuick();
        return;
      }
      if (target.closest('#command-trigger')) {
        openPalette();
        return;
      }
      if (target.closest('#notification-button')) {
        toggleNotifications();
        return;
      }
      if (target.closest('#mobile-menu')) {
        setMobileSidebar(!$('#sidebar').classList.contains('mobile-open'));
        return;
      }
      if (target.closest('#mobile-close-sidebar, #sidebar-backdrop')) {
        setMobileSidebar(false);
        return;
      }

      const dismissOne = target.closest('[data-dismiss-alert]');
      if (dismissOne) {
        state.dismissedAlerts.push(dismissOne.dataset.dismissAlert);
        save();
        renderNotificationsBadge();
        renderNotificationsPopover();
        return;
      }
      if (target.closest('#dismiss-all-alerts')) {
        buildAlerts().forEach((a) => state.dismissedAlerts.push(a.id));
        save();
        renderNotificationsBadge();
        renderNotificationsPopover();
        return;
      }
      const notifAct = target.closest('[data-notif-action]');
      if (notifAct) {
        const act = notifAct.dataset.notifAction;
        closeNotifications();
        if (act === 'quick-review') startMixedQuickReview('cards');
        if (act === 'go-plan') goPage('plan');
        return;
      }

      const palItem = target.closest('[data-pal-idx]');
      if (palItem) runPaletteItem(Number(palItem.dataset.palIdx));
    });

    // Direkte Eingaben
    $('#modal-close').addEventListener('click', closeModal);
    $('#modal-backdrop').addEventListener('click', (e) => {
      if (e.target === $('#modal-backdrop')) closeModal();
    });
    $('#palette-backdrop').addEventListener('click', (e) => {
      if (e.target === $('#palette-backdrop')) closePalette();
    });
    $('#palette-input').addEventListener('input', (e) => {
      paletteIndex = 0;
      renderPaletteResults(e.target.value);
    });
    $('#library-search').addEventListener('input', (e) => {
      librarySearchTerm = e.target.value;
      renderLibrary();
      const input = $('#library-search');
      if (input && document.activeElement !== input) input.focus();
    });
    $('#library-search').addEventListener('focus', () => $('#library-slash-hint')?.classList.add('hidden'));
    $('#library-search').addEventListener('blur', () => {
      if (!librarySearchTerm) $('#library-slash-hint')?.classList.remove('hidden');
    });
    $('#sort-select').addEventListener('change', (e) => {
      librarySort = e.target.value;
      renderLibrary();
    });
    $('#mastery-subject-filter').addEventListener('change', (e) => {
      masterySubject = e.target.value;
      renderProgress();
    });
    $$('#progress-period-group .seg-btn').forEach((btn) =>
      btn.addEventListener('click', () => {
        progressPeriod = btn.dataset.period;
        renderProgress();
      })
    );
    $('#global-backup-input').addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      e.target.value = '';
      handleBackupFile(f);
    });

    // Tastatur
    document.addEventListener('keydown', (e) => {
      const paletteOpen = !$('#palette-backdrop').classList.contains('hidden');
      const modalOpen = !$('#modal-backdrop').classList.contains('hidden');
      const studyOpen = !$('#study-overlay').classList.contains('hidden');
      const inField =
        /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '') ||
        Boolean(document.activeElement?.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (paletteOpen) closePalette();
        else if (!studyOpen) openPalette();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        exportFullBackup();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'c' && studyOpen && study && study.mode === 'cards') {
        const pair = getStudyCard(study.queue[study.index]);
        if (pair) {
          e.preventDefault();
          copyText(`${stripClozeSyntax(pair.card.q)}\n\n${stripClozeSyntax(pair.card.a)}`, 'Karte kopiert.');
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        if (modalOpen && $('#modal form')) {
          e.preventDefault();
          const form = $('#modal form');
          if (form.requestSubmit) form.requestSubmit();
          else form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
          return;
        }
        if (studyOpen && study && !study.done) {
          e.preventDefault();
          advanceStudy();
          return;
        }
      }

      if (paletteOpen) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closePalette();
          return;
        }
        if (e.key === 'ArrowDown' && paletteItems.length) {
          e.preventDefault();
          paletteIndex = (paletteIndex + 1) % paletteItems.length;
          renderPaletteResults($('#palette-input').value);
          return;
        }
        if (e.key === 'ArrowUp' && paletteItems.length) {
          e.preventDefault();
          paletteIndex = (paletteIndex - 1 + paletteItems.length) % paletteItems.length;
          renderPaletteResults($('#palette-input').value);
          return;
        }
        if (e.key === 'Enter' && paletteItems.length) {
          e.preventDefault();
          runPaletteItem(paletteIndex);
        }
        return;
      }

      if (modalOpen) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeModal();
          return;
        }
        if (e.key === 'Tab') {
          const focusable = $$(
            '#modal button:not([disabled]), #modal input:not([disabled]):not([type="hidden"]), #modal select:not([disabled]), #modal textarea:not([disabled]), #modal summary, #modal [tabindex]:not([tabindex="-1"])'
          ).filter((el) => el.offsetParent !== null);
          if (focusable.length) {
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (e.shiftKey && document.activeElement === first) {
              e.preventDefault();
              last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault();
              first.focus();
            }
          }
        }
        return;
      }

      if (studyOpen && study) {
        if (e.key === 'Escape') {
          e.preventDefault();
          if (study.editing) {
            study.editing = false;
            renderStudyStage();
          } else {
            exitStudy();
          }
          return;
        }
        if (e.key === 'Tab') {
          const focusable = $$(
            '#study-overlay button:not([disabled]), #study-overlay input:not([disabled]), #study-overlay textarea:not([disabled]), #study-overlay [tabindex]:not([tabindex="-1"])'
          ).filter((el) => el.offsetParent !== null);
          if (focusable.length) {
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (e.shiftKey && document.activeElement === first) {
              e.preventDefault();
              last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault();
              first.focus();
            }
          }
        }
        if (study.done) return;
        if (inField) return;

        if (e.key.toLowerCase() === 'e' && study.mode !== 'match') {
          e.preventDefault();
          study.editing = true;
          renderStudyEditBar();
          return;
        }

        if (study.mode === 'cards') {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            flipCurrentCard();
            return;
          }
          if (e.key.toLowerCase() === 'h') {
            const pair = getStudyCard(study.queue[study.index]);
            if (pair?.card.hint) {
              e.preventDefault();
              study.showHint = !study.showHint;
              renderStudyStage();
            }
            return;
          }
          if (e.key.toLowerCase() === 's') {
            const pair = getStudyCard(study.queue[study.index]);
            if (pair) {
              e.preventDefault();
              pair.card.starred = !pair.card.starred;
              save();
              renderStudyStage();
            }
            return;
          }
          if (study.flipped && ['1', '2', '3', '4'].includes(e.key)) {
            e.preventDefault();
            rateFlashcard({ 1: 'again', 2: 'hard', 3: 'good', 4: 'easy' }[e.key]);
            return;
          }
          if (e.key.toLowerCase() === 'z' && study.undoStack.length) {
            e.preventDefault();
            undoLastFlashcardRating();
            return;
          }
        } else if (study.mode === 'quiz') {
          if (e.key.toLowerCase() === 'h') {
            study.showHint = !study.showHint;
            renderStudyStage();
            return;
          }
          if (!study.answered && ['1', '2', '3', '4'].includes(e.key)) {
            const idx = Number(e.key) - 1;
            if (study.quizData && idx < study.quizData.options.length) {
              e.preventDefault();
              submitQuizChoice(idx);
            }
            return;
          }
          if (study.answered && e.key === 'Enter') {
            e.preventDefault();
            advanceStudy();
          }
        } else if (study.mode === 'write') {
          if (!study.answered && e.key.toLowerCase() === 't') {
            e.preventDefault();
            study.showScaffold = !study.showScaffold;
            renderStudyStage();
            return;
          }
          if (study.answered && e.key === 'Enter') {
            e.preventDefault();
            advanceStudy();
          }
        }
        return;
      }

      if (e.key === 'Escape') {
        closeNotifications();
        toggleFocusPopover(false);
        setMobileSidebar(false);
        return;
      }

      if (inField) {
        // Bibliothekssuche mit Escape leeren
        if (e.key === 'Escape' && document.activeElement?.id === 'library-search' && librarySearchTerm) {
          librarySearchTerm = '';
          document.activeElement.value = '';
          renderLibrary();
        }
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        openPalette();
        return;
      }

      if (e.key === '/') {
        e.preventDefault();
        if (currentPage !== 'library') goPage('library');
        $('#library-search')?.focus();
        return;
      }

      if (e.key.toLowerCase() === 'g') {
        e.preventDefault();
        toggleFocusPopover(true);
        return;
      }

      if (e.key === 'n' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        openCreateSetModal('text');
        return;
      }

      if (e.key === 'Enter' || e.key === ' ') {
        const card = e.target.closest?.('.set-card[data-open-set]');
        if (card && e.target === card) {
          e.preventDefault();
          goPage('detail', { setId: card.dataset.openSet });
        }
      }
    });
  }

  // ---- Start ----

  let lastRuntimeErrorAt = 0;
  window.addEventListener('error', (event) => {
    const now = Date.now();
    if (now - lastRuntimeErrorAt < 8000) return;
    lastRuntimeErrorAt = now;
    console.error('OpenStudy runtime error:', event.error || event.message);
    toast('Etwas ist schiefgelaufen. Deine Daten sind gespeichert – ein Neuladen hilft meist.', {
      type: 'error',
      duration: 6000
    });
  });

  // Kurz warten, damit <script defer> sicher alle DOM-Knoten vorfindet.
  function boot() {
    hydrateIcons();
    restoreFocusTimer();
    applyTheme();
    goPage('home');
    renderAll();
    bindEvents();
    updateBreadcrumbs();

    if (storageBlocked) {
      toast('Lokaler Speicher ist blockiert – Änderungen gelten nur bis zum Neuladen.', {
        type: 'error',
        duration: 7000
      });
    } else if (state.profile.reminders !== false) {
      showDailyReminder();
    }
  }

  function showDailyReminder() {
    const todayKey = localDateKey();
    if (readStorage(REMINDER_KEY) === todayKey) return;
    const overall = computeOverallMastery(state.sets, todayKey);
    const todayMinutes = state.activityLog[todayKey]?.minutes || 0;
    if (todayMinutes >= todayGoal() && overall.due === 0) return;
    writeStorage(REMINDER_KEY, todayKey);
    setTimeout(() => {
      if (overall.due > 0) {
        toast(`Guten Einstieg – ${overall.due} Karten warten auf eine kurze Runde.`, { type: 'info', duration: 6500 });
      }
    }, 900);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
