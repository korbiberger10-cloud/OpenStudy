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
    shuffle,
    createCard,
    scheduleCard,
    previewIntervals,
    getCardStatus,
    isCardDue,
    computeSetStats,
    computeOverallMastery,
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
    safeStorage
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
  let progressPeriod = '7';
  let masterySubject = 'ALL';

  let modalPreviousFocus = null;
  let modalCancelHook = null;
  let studyPreviousFocus = null;
  let palettePreviousFocus = null;
  let paletteItems = [];
  let paletteIndex = 0;

  let study = null;
  let studyClockInterval = null;


  // Focus Timer (Pomodoro-style)
  const focusTimer = {
    presetMinutes: 25,
    remainingSec: 25 * 60,
    elapsedLoggedSec: 0,
    elapsedTotalSec: 0,
    running: false,
    intervalId: null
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
        // Never destroy broken data silently – keep a copy so nothing is lost.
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
      /* not supported */
    }
    // Typical localStorage allowance in modern browsers
    return { used, quota: 5 * 1024 * 1024, pct: Math.min(100, (used / (5 * 1024 * 1024)) * 100) };
  }

  function getSet(id) {
    return state.sets.find((s) => s.id === id) || null;
  }

  function getSubjectMeta(name) {
    const found = state.subjects.find((s) => s.name === name);
    if (found) return found;
    return { name: name || 'Allgemein', color: 'slate', icon: 'sparkles' };
  }

  function ensureSubject(name, color = 'sky', iconKey = 'sparkles') {
    const clean = String(name || '').trim().slice(0, 32);
    if (!clean) return 'Allgemein';
    if (!state.subjects.some((s) => s.name.toLocaleLowerCase('de') === clean.toLocaleLowerCase('de'))) {
      state.subjects.push({ name: clean, color, icon: iconKey });
    }
    return state.subjects.find((s) => s.name.toLocaleLowerCase('de') === clean.toLocaleLowerCase('de')).name;
  }

  function addRecent(id) {
    state.recent = [id, ...state.recent.filter((x) => x !== id)].slice(0, 25);
  }

  function logActivity({ minutes = 0, cards = 0, correct = 0, dateKey = localDateKey() }) {
    if (!state.activityLog[dateKey]) {
      state.activityLog[dateKey] = { minutes: 0, cards: 0, correct: 0 };
    }
    state.activityLog[dateKey].minutes += minutes;
    state.activityLog[dateKey].cards += cards;
    state.activityLog[dateKey].correct += correct;
    state.totals.minutes += minutes;
    state.totals.cards += cards;
    state.totals.correct += correct;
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
    if (meta) meta.setAttribute('content', active === 'dark' ? '#0f111a' : '#f5f6fb');
    const toggleBtn = $('#theme-toggle');
    if (toggleBtn) {
      const pref = state.profile.theme || 'light';
      toggleBtn.innerHTML = icon(active === 'dark' ? 'sun' : 'moon', 18);
      const next = pref === 'light' ? 'dark' : pref === 'dark' ? 'system' : 'light';
      toggleBtn.title = `Design: ${themeCycleLabel(pref)} · wechseln zu ${themeCycleLabel(next)}`;
      toggleBtn.setAttribute('aria-label', toggleBtn.title);
    }
  }

  function themeCycleLabel(pref) {
    return pref === 'system' ? 'Systemdesign' : pref === 'dark' ? 'Dunkles Design' : 'Helles Design';
  }

  function toggleThemeQuick() {
    // Cycle hell → dunkel → System → hell so the "system" option is reachable without the profile dialog.
    const current = state.profile.theme || 'light';
    const next = current === 'light' ? 'dark' : current === 'dark' ? 'system' : 'light';
    state.profile.theme = next;
    save();
    applyTheme();
    toast(`${themeCycleLabel(next)} aktiv.`);
  }

  // ---- Static Icon Hydration ----

  function hydrateIcons(root = document) {
    $$('[data-icon]', root).forEach((el) => {
      const name = el.dataset.icon;
      const size = Number(el.dataset.size) || 18;
      if (name && !el.querySelector('svg')) {
        el.innerHTML = icon(name, size);
      }
    });
  }

  // ---- Toasts (with optional Undo action) ----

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
    // Keep toast stacks readable on small screens
    [...region.children].slice(0, -3).forEach((node) => node.remove());
    timer = setTimeout(remove, clamp(duration, 1500, 9000));
    if (type === 'error') el.setAttribute('role', 'alert');
  }

  // ---- Backup helper ----

  function buildBackupPayload() {
    return JSON.stringify({ app: 'OpenStudy', version: engine.STORE_VERSION, exportedAt: new Date().toISOString(), data: state }, null, 2);
  }

  function exportFullBackup() {
    downloadFile(`openstudy-backup-${localDateKey()}.json`, buildBackupPayload(), 'application/json;charset=utf-8');
    toast('Backup heruntergeladen.', { type: 'success' });
  }

  // ---- File Download Helper ----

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
    if (currentPage === 'detail' && activeSetId) {
      const set = getSet(activeSetId);
      nav.innerHTML = `
        <button type="button" class="crumb-root" data-page="home">Mein Lernraum</button>
        <span class="crumb-slash" aria-hidden="true">/</span>
        <button type="button" class="crumb-link" data-page="library">Meine Lernsets</button>
        <span class="crumb-slash" aria-hidden="true">/</span>
        <b id="breadcrumb-current">${esc(set ? set.title : 'Lernset')}</b>
      `;
      return;
    }
    const labels = {
      home: 'Übersicht',
      library: activeSubject ? `Meine Lernsets · ${activeSubject}` : 'Meine Lernsets',
      plan: 'Lernplan',
      progress: 'Lernfortschritt'
    };
    nav.innerHTML = `
      <button type="button" class="crumb-root" data-page="home">Mein Lernraum</button>
      <span class="crumb-slash" aria-hidden="true">/</span>
      <b id="breadcrumb-current">${esc(labels[currentPage] || 'Übersicht')}</b>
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
      }
      addRecent(target.id);
      save();
    }

    currentPage = name;
    if (name !== 'library' && resetSubject) {
      activeSubject = null;
    }

    $$('.page').forEach((p) => p.classList.toggle('active-page', p.id === `page-${name}`));
    const navKey = name === 'detail' ? 'library' : name;
    $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.page === navKey));
    $$('.mbn-item').forEach((b) => b.classList.toggle('active', b.dataset.page === navKey));

    closeNotifications();
    setMobileSidebar(false);
    renderSubjects();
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
    const names = { home: 'Übersicht', library: 'Bibliothek', plan: 'Lernplan', progress: 'Lernfortschritt' };
    const label = currentPage === 'detail' ? getSet(activeSetId)?.title || 'Lernset' : names[currentPage];
    if (label) document.title = `${label} · OpenStudy`;
  }

  // ---- Profile & Sidebar Rendering ----

  function renderProfileBadges() {
    const name = state.profile.name || 'Lernender';
    const initial = name.charAt(0).toLocaleUpperCase('de') || 'L';
    const tone = `tone-${state.profile.avatarColor || 'peach'}`;
    const sbAvatar = $('#sidebar-avatar');
    const topAvatar = $('#top-avatar-button');
    if (sbAvatar) {
      sbAvatar.textContent = initial;
      sbAvatar.className = `avatar ${tone}`;
    }
    if (topAvatar) {
      topAvatar.textContent = initial;
      topAvatar.className = `top-avatar ${tone}`;
    }
    const sbName = $('#sidebar-name');
    if (sbName) sbName.textContent = name;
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
            data-subject="${esc(s.name)}" title="${esc(s.name)} (${count})" aria-label="Fach ${esc(s.name)} filtern (${count} Lernsets)">
            <i class="subject-dot dot-${esc(s.color || 'lilac')}"></i>
            <span class="subject-item-name">${esc(s.name)}</span>
            <span class="subject-item-count">${count}</span>
          </button>
        `;
      })
      .join('');

    $('#set-count').textContent = state.sets.length;

    const openTasks = state.tasks.filter((t) => !t.done).length;
    const planBadge = $('#plan-badge');
    if (planBadge) {
      planBadge.textContent = openTasks;
      planBadge.classList.toggle('hidden', openTasks === 0);
    }
  }

  // ---- Shared Set Card Markup ----

  function setCardMarkup(set, listView = false) {
    const stats = computeSetStats(set);
    const meta = getSubjectMeta(set.subject);
    const lastLabel = set.lastStudiedAt ? formatRelativeDate(set.lastStudiedAt) : 'Neu erstellt';
    const dueBadge = stats.total === 0
      ? `<span class="badge badge-new">Leer</span>`
      : stats.due > 0
        ? `<span class="badge badge-due">${stats.due} fällig</span>`
        : `<span class="badge badge-done">Aktuell ✓</span>`;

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
            <div class="set-progress-head"><span>Fortschritt</span><b>${stats.progress}%</b></div>
            <div class="progress-track"><div class="progress-fill ${stats.progress === 100 ? 'complete' : ''}" style="width:${stats.progress}%"></div></div>
          </div>
          <div class="set-list-actions">
            <button type="button" class="favorite-button ${set.favorite ? 'favorited' : ''}" data-favorite="${esc(set.id)}" aria-label="${set.favorite ? 'Aus Favoriten entfernen' : 'Als Favorit markieren'}">
              ${icon(set.favorite ? 'starFilled' : 'star', 17)}
            </button>
            <button type="button" class="set-action" data-study="${esc(set.id)}">Lernen →</button>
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
            <button type="button" class="favorite-button ${set.favorite ? 'favorited' : ''}" data-favorite="${esc(set.id)}" aria-label="${set.favorite ? 'Aus Favoriten entfernen' : 'Als Favorit markieren'}">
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
            <span>Beherrscht</span>
            <b>${stats.progress}%</b>
          </div>
          <div class="progress-track">
            <div class="progress-fill ${stats.progress === 100 ? 'complete' : ''}" style="width:${stats.progress}%"></div>
          </div>
        </div>
        <div class="set-footer">
          <span class="card-count">${stats.total} Karte${stats.total === 1 ? '' : 'n'} · ${stats.mastered} sicher</span>
          <button type="button" class="set-action" data-study="${esc(set.id)}">
            ${stats.due > 0 ? 'Lernen' : 'Üben'} →
          </button>
        </div>
      </article>
    `;
  }

  // ---- Home Page ----

  function renderHome() {
    const now = new Date();
    const todayKey = localDateKey(now);
    const hour = now.getHours();
    const greeting = hour < 11 ? 'Guten Morgen' : hour < 18 ? 'Hallo' : 'Guten Abend';
    const userName = state.profile.name && state.profile.name !== 'Lernender' ? `, ${state.profile.name}` : '';
    $('#home-heading').textContent = `${greeting}${userName} — schön dich zu sehen`;

    const dateFmt = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }).format(now);
    $('#date-label').textContent = `DEIN ${dateFmt}`.toLocaleUpperCase('de');

    const overall = computeOverallMastery(state.sets, todayKey);
    const goalTarget = state.profile.dailyGoalMinutes || 20;
    const todayMinutes = state.activityLog[todayKey]?.minutes || 0;

    $('#home-subtitle').textContent = overall.due > 0
      ? `Heute warten ${overall.due} fällige Karte${overall.due === 1 ? '' : 'n'} auf dich.`
      : 'Alle Karten sind aktuell – perfekt für neues Material oder ein kurzes Quiz.';

    // Hero dynamic chips
    $('#hero-chip-sets').textContent = `${state.sets.length} Lernset${state.sets.length === 1 ? '' : 's'}`;
    $('#hero-chip-due').textContent = overall.due > 0 ? `${overall.due} fällig` : 'Alles erledigt';
    $('#hero-quick-label').textContent = overall.due > 0 ? `Fällige starten (${Math.min(8, overall.due)})` : 'Zufällig üben';

    // Continue learning (top 3 sorted by recency)
    const sorted = state.sets.slice().sort((a, b) => {
      const ia = state.recent.indexOf(a.id);
      const ib = state.recent.indexOf(b.id);
      return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
    });
    const topSets = sorted.slice(0, 3);
    $('#continue-sets').innerHTML = topSets.length
      ? topSets.map((s) => setCardMarkup(s)).join('')
      : `<div class="empty-state" style="grid-column:1/-1">
           <div class="empty-icon">${icon('layers', 24)}</div>
           <h3>Dein Lernraum wartet</h3>
           <p>Erstelle dein erstes Lernset aus Notizen, Markdown oder CSV.</p>
           <button type="button" class="button primary-button" data-new="true">Erstes Lernset erstellen</button>
         </div>`;

    // Dynamic Today Plan Card
    const weekday = new Intl.DateTimeFormat('de-DE', { weekday: 'short' }).format(now).replace('.', '').toLocaleUpperCase('de');
    const daynum = new Intl.DateTimeFormat('de-DE', { day: '2-digit' }).format(now);
    const month = new Intl.DateTimeFormat('de-DE', { month: 'short' }).format(now).replace('.', '').toLocaleUpperCase('de');
    const openTasks = state.tasks.filter((t) => !t.done);
    const completedCount = state.tasks.filter((t) => t.done).length;
    $('#home-plan-subtitle').textContent = openTasks.length
      ? `${openTasks.length} offene Aufgabe${openTasks.length === 1 ? '' : 'n'} · Tagesziel ${goalTarget} Minuten`
      : completedCount > 0
        ? `Alle ${completedCount} Aufgaben erledigt – stark!`
        : `Heute reichen schon ${goalTarget} gute Minuten.`;

    let primaryPlanHtml = '';
    if (openTasks.length > 0) {
      const first = openTasks[0];
      const second = openTasks[1] || null;
      const linkedSet = first.setId ? getSet(first.setId) : null;
      const linkedStats = linkedSet ? computeSetStats(linkedSet, todayKey) : null;
      const subMeta = linkedSet
        ? `${linkedStats.due > 0 ? `${linkedStats.due} fällige Karten` : `${linkedStats.total} Karten`} · ${MODE_LABELS[first.mode] || 'Karteikarten'}`
        : `${first.minutes || 10} Minuten eingeplant`;
      const actionBtn = linkedSet
        ? `<button type="button" class="round-arrow" data-study="${esc(linkedSet.id)}" data-study-mode="${esc(first.mode || 'cards')}" title="Einheit starten" aria-label="${esc(first.title)} starten">${icon('arrowUpRight', 18)}</button>`
        : `<button type="button" class="round-arrow" data-toggle-task="${esc(first.id)}" title="Als erledigt markieren" aria-label="${esc(first.title)} abhaken">${icon('check', 18)}</button>`;

      primaryPlanHtml = `
        <article class="plan-card">
          <div class="plan-date"><span>${esc(weekday)}</span><b>${esc(daynum)}</b><small>${esc(month)}</small></div>
          <div class="plan-timeline" aria-hidden="true"><i></i></div>
          <div class="plan-detail">
            <div class="plan-topline">
              <span class="plan-subject">${esc(first.subject || linkedSet?.subject || 'Lernplan')}</span>
              <span class="plan-time">${esc(first.minutes || 10)} MIN</span>
            </div>
            <h3>${esc(first.title)}</h3>
            <p>${esc(subMeta)}</p>
          </div>
          ${actionBtn}
          ${second ? `
            <div class="plan-separator"></div>
            <div class="plan-next">
              ${icon('clock', 18)}
              <div>
                <b>Danach: ${esc(second.subject || 'Aufgabe')}</b>
                <small>${esc(second.title)} · ${esc(second.minutes || 10)} min</small>
              </div>
            </div>
          ` : ''}
        </article>
      `;
    } else {
      const suggested = state.sets
        .map((s) => ({ s, stats: computeSetStats(s, todayKey) }))
        .sort((a, b) => b.stats.due - a.stats.due)[0];
      primaryPlanHtml = suggested
        ? `
          <article class="plan-card">
            <div class="plan-date"><span>${esc(weekday)}</span><b>${esc(daynum)}</b><small>${esc(month)}</small></div>
            <div class="plan-timeline" aria-hidden="true"><i></i></div>
            <div class="plan-detail">
              <div class="plan-topline">
                <span class="plan-subject">VORSCHLAG · ${esc(suggested.s.subject)}</span>
                <span class="plan-time">${Math.max(5, Math.min(20, suggested.stats.due * 2 || 5))} MIN</span>
              </div>
              <h3>${esc(suggested.s.title)} auffrischen</h3>
              <p>${suggested.stats.due > 0 ? `${suggested.stats.due} fällige Karten warten` : 'Alle Aufgaben für heute abgehakt!'}</p>
            </div>
            <button type="button" class="round-arrow" data-study="${esc(suggested.s.id)}" aria-label="${esc(suggested.s.title)} starten">${icon('arrowUpRight', 18)}</button>
          </article>
        `
        : `
          <article class="plan-card">
            <div class="plan-date"><span>${esc(weekday)}</span><b>${esc(daynum)}</b><small>${esc(month)}</small></div>
            <div class="plan-detail">
              <h3>Noch keine Aufgaben geplant</h3>
              <p>Erstelle ein Lernset oder plane deinen ersten Lernblock.</p>
            </div>
            <button type="button" class="button secondary-button btn-sm" data-go="plan">Planen →</button>
          </article>
        `;
    }
    $('#home-plan-container').innerHTML = primaryPlanHtml;

    // Personal next-step hint: exam countdowns take priority, then streak warnings.
    const nextStepEl = $('#home-next-step');
    if (nextStepEl) {
      const nextExam = state.exams
        .filter((ex) => diffDays(todayKey, ex.date) >= 0)
        .sort((a, b) => a.date.localeCompare(b.date))[0];
      let stepHtml = '';
      if (nextExam) {
        const days = diffDays(todayKey, nextExam.date);
        stepHtml = `<b>${days === 0 ? 'Heute' : days === 1 ? 'Morgen' : `In ${days} Tagen`}: ${esc(nextExam.title)}</b>
          <span>${overall.due > 0 ? `${overall.due} fällige Karten jetzt wiederholen, um entspannt zu bleiben.` : 'Alles im Plan – halte heute kurz die Erinnerung wach.'}</span>`;
      } else if (streak.current > 0 && !streak.studiedToday) {
        stepHtml = `<b>Serie von ${streak.current} Tagen sichern</b><span>Eine 3-Minuten-Wiederholung reicht schon, um heute dranzubleiben.</span>`;
      } else if (overall.due > 0) {
        stepHtml = `<b>${overall.due} Karten bereit zur Wiederholung</b><span>Starte mit der Schnellwiederholung oder öffne ein fälliges Lernset.</span>`;
      } else {
        stepHtml = `<b>Alles auf dem neuesten Stand</b><span>Perfekter Moment für ein neues Lernset aus deinen Notizen.</span>`;
      }
      nextStepEl.innerHTML = `<span class="next-step-icon" data-icon="sparkles"></span><div>${stepHtml}</div>`;
      hydrateIcons(nextStepEl);
    }

    // Time-boxed plan suggestion based on real due counts
    const planEl = $('#home-learning-plan');
    if (planEl) {
      const dueList = state.sets
        .map((s2) => {
          const st = computeSetStats(s2, todayKey);
          return { id: s2.id, title: s2.title, subject: s2.subject, due: st.due };
        })
        .filter((s2) => s2.due > 0);
      const planData = buildLearningPlan(dueList, { dailyGoalMinutes: goalTarget });
      if (!planData.blocks.length) {
        planEl.innerHTML = '';
      } else {
        const doneToday = todayMinutes >= goalTarget;
        planEl.innerHTML = `
          <article class="mini-plan ${doneToday ? 'is-done' : ''}">
            <div class="mini-plan-head">
              <div>
                <span class="small-overline">DEIN PLAN FÜR JETZT</span>
                <h3>${doneToday ? 'Tagesziel erreicht – dieser Plan ist Bonus' : `${planData.totalMinutes} Minuten, ${planData.totalCards} Karten`}</h3>
              </div>
              <button type="button" class="button primary-button btn-sm" id="start-learning-plan">
                ${icon('play', 13)}<span>Plan starten</span>
              </button>
            </div>
            <ol class="mini-plan-steps">
              ${planData.blocks.map((b) => `
                <li>
                  <span class="mini-plan-dot"></span>
                  <span class="mini-plan-copy"><b>${esc(b.title)}</b><small>${esc(b.subject)} · ${b.minutes} min · ${b.cards} Karten · ${MODE_LABELS[b.mode] || 'Karteikarten'}</small></span>
                  <button type="button" class="round-arrow" data-study="${esc(b.setId)}" data-study-mode="${esc(b.mode)}" data-study-scope="due" aria-label="${esc(b.title)} starten">${icon('arrowUpRight', 16)}</button>
                </li>
              `).join('')}
            </ol>
          </article>
        `;
        $('#start-learning-plan')?.addEventListener('click', () => {
          const blocks = planData.blocks;
          if (!blocks.length) return;
          const items = [];
          for (const block of blocks) {
            const set = getSet(block.setId);
            if (!set) continue;
            const cards = getScopedCards(set, 'due').slice(0, Math.max(4, block.cards));
            for (const c of cards) items.push({ setId: set.id, cardId: c.id });
          }
          if (!items.length) {
            toast('Für den Plan sind gerade keine Karten verfügbar.', { type: 'info' });
            return;
          }
          launchStudyItems({
            items,
            mode: 'cards',
            title: 'Dein Tagesplan',
            subject: 'Gemischt',
            primarySetId: planData.blocks.length === 1 ? planData.blocks[0].setId : null
          });
        });
      }
    }

    // Daily goal SVG ring
    const ratio = Math.min(1, goalTarget > 0 ? todayMinutes / goalTarget : 0);
    const offset = RING_CIRCUMFERENCE * (1 - ratio);
    const circle = $('#goal-ring-circle');
    circle.style.strokeDashoffset = offset.toFixed(2);
    circle.classList.toggle('goal-met', todayMinutes >= goalTarget);
    $('#goal-minutes').textContent = todayMinutes;
    $('#goal-target-label').textContent = `/ ${goalTarget} min`;

    if (todayMinutes >= goalTarget) {
      $('#goal-status').textContent = 'Tagesziel erreicht!';
      $('#goal-copy-text').textContent = 'Großartig – du hast heute dein Soll geschafft.';
    } else if (todayMinutes > 0) {
      $('#goal-status').textContent = `Noch ${goalTarget - todayMinutes} min`;
      $('#goal-copy-text').textContent = 'Du bist schon mittendrin. Weiter so!';
    } else {
      $('#goal-status').textContent = 'Bereit für heute?';
      $('#goal-copy-text').textContent = 'Schon 5 Minuten festigen dein Wissen spürbar.';
    }

    // Streak & dynamic 7-day dots
    const streak = computeStreak(state.activityLog, todayKey);
    $('#streak-count').textContent = streak.current === 1 ? '1 Tag in Folge' : `${streak.current} Tage in Folge`;
    $('#streak-hint').textContent = streak.studiedToday
      ? `Heute gesichert · Rekord: ${streak.best} T.`
      : streak.current > 0
        ? `Heute lernen, um Serie zu halten`
        : 'Starte deine erste Serie';

    const dotsHtml = Array.from({ length: 7 }, (_, i) => {
      const k = addDays(todayKey, -(6 - i));
      const mins = state.activityLog[k]?.minutes || 0;
      const cards = state.activityLog[k]?.cards || 0;
      const d = engine.parseDateKey(k);
      const label = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short' }).format(d);
      const done = mins > 0 || cards > 0;
      return `<i class="${done ? 'done' : ''} ${i === 6 ? 'today-dot' : ''}" title="${esc(label)}: ${mins} min · ${cards} Karten"></i>`;
    }).join('');
    $('#streak-dots').innerHTML = dotsHtml;

    // Quick review footer
    $('#due-card-count').textContent = overall.due > 0
      ? `${overall.due} Karte${overall.due === 1 ? '' : 'n'} fällig`
      : `${overall.total} Karten zum Üben`;

    // Quote card
    const quote = starterData.QUOTES[state.quoteIndex % starterData.QUOTES.length];
    $('#quote-text').textContent = quote.text;
    $('#quote-author').textContent = quote.author;

    renderNotificationsBadge();
    renderFocusTimerUI();
  }

  // ---- Library Page ----

  function renderLibrary() {
    const todayKey = localDateKey();
    const term = librarySearchTerm.trim();

    const libInput = $('#library-search');
    if (libInput && libInput.value !== librarySearchTerm) {
      libInput.value = librarySearchTerm;
    }
    $('#clear-library-search').classList.toggle('hidden', !librarySearchTerm);

    // Update counts
    const dueSetsCount = state.sets.filter((s) => computeSetStats(s, todayKey).due > 0).length;
    const favCount = state.sets.filter((s) => s.favorite).length;
    $('#all-count').textContent = state.sets.length;
    $('#due-sets-count').textContent = dueSetsCount;
    $('#fav-count').textContent = favCount;

    // Active chips
    const chips = [];
    if (activeSubject) {
      chips.push(`<span class="filter-chip">Fach: ${esc(activeSubject)} <button type="button" id="clear-subject-chip" aria-label="Fachfilter entfernen">×</button></span>`);
    }
    if (term) {
      chips.push(`<span class="filter-chip">Suche: „${esc(librarySearchTerm.trim())}“ <button type="button" id="clear-term-chip" aria-label="Suchfilter entfernen">×</button></span>`);
    }
    $('#active-filter-chips').innerHTML = chips.join('');

    // Filter tabs aria state
    $$('[data-filter]').forEach((btn) => {
      const sel = btn.dataset.filter === activeFilter;
      btn.classList.toggle('selected', sel);
      btn.setAttribute('aria-selected', String(sel));
    });

    // Apply filters
    let list = state.sets.filter((s) => !activeSubject || s.subject === activeSubject);
    if (activeFilter === 'Fällig') {
      list = list.filter((s) => computeSetStats(s, todayKey).due > 0);
    } else if (activeFilter === 'Favoriten') {
      list = list.filter((s) => s.favorite);
    } else if (activeFilter === 'Zuletzt gelernt') {
      list = list.filter((s) => Boolean(s.lastStudiedAt) || state.recent.includes(s.id));
    }

    if (term) {
      // AND search over title, subject, summary, keywords and card contents (umlaut tolerant)
      list = list.filter((s) => matchesSearch(term, engine.setHaystack(s)));
    }

    // Sort (logic lives in the tested engine module)
    const sortVal = $('#sort-select')?.value || 'recent';
    list = sortSets(list, sortVal, { recent: state.recent, todayKey });

    const isList = state.viewMode === 'list';
    const grid = $('#library-grid');
    grid.classList.toggle('list-view', isList);
    $('#view-grid-btn').classList.toggle('active', !isList);
    $('#view-list-btn').classList.toggle('active', isList);

    grid.innerHTML = list.map((s) => setCardMarkup(s, isList)).join('');
    grid.classList.toggle('hidden', list.length === 0);

    const hasFilters = Boolean(activeSubject || term || activeFilter !== 'Alle');
    $('#empty-library').classList.toggle('hidden', list.length > 0);
    $('#reset-filters-btn').classList.toggle('hidden', !hasFilters);
    $('#empty-library-text').textContent = hasFilters
      ? `Für „${librarySearchTerm.trim() || activeSubject || activeFilter}“ wurden keine Lernsets gefunden. Prüfe die Schreibweise oder setze die Filter zurück.`
      : 'Du hast noch keine Lernsets. Erstelle dein erstes Set in wenigen Sekunden.';
  }

  // ---- Set Detail Page ----

  function getScopedCards(set, scope) {
    const todayKey = localDateKey();
    if (scope === 'due') return set.cards.filter((c) => isCardDue(c, todayKey));
    if (scope === 'starred') return set.cards.filter((c) => c.starred);
    return set.cards;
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
    const meta = getSubjectMeta(set.subject);

    if (activeDetailScope === 'due' && stats.due === 0) activeDetailScope = 'all';
    if (activeDetailScope === 'starred' && stats.starred === 0) activeDetailScope = 'all';

    const scopeCount = getScopedCards(set, activeDetailScope).length;
    const canMatch = scopeCount >= 2;

    let tabContent = '';
    if (activeDetailTab === 'cards') {
      const q = detailSearchTerm.trim().toLocaleLowerCase('de');
      const filteredCards = set.cards.filter((c) => {
        if (detailCardFilter === 'due' && !isCardDue(c, todayKey)) return false;
        if (detailCardFilter === 'mastered' && getCardStatus(c) !== 'mastered') return false;
        if (detailCardFilter === 'starred' && !c.starred) return false;
        if (q && !`${c.q} ${c.a} ${c.hint || ''}`.toLocaleLowerCase('de').includes(q)) return false;
        return true;
      });

      const statusBadge = (c) => {
        const st = getCardStatus(c);
        if (st === 'mastered') return `<span class="badge badge-done">Gemeistert</span>`;
        if (st === 'learning') return `<span class="badge badge-learning">Stufe ${c.box}/4</span>`;
        return `<span class="badge badge-new">Neu</span>`;
      };

      tabContent = `
        <div class="cards-toolbar">
          <label class="inline-search-box" style="max-width:340px">
            ${icon('search', 16)}
            <input id="detail-card-search" type="search" value="${esc(detailSearchTerm)}" placeholder="Karten durchsuchen …" aria-label="Karten durchsuchen">
          </label>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <select id="detail-card-filter" class="mini-select" aria-label="Kartenstatus filtern">
              <option value="all" ${detailCardFilter === 'all' ? 'selected' : ''}>Alle (${set.cards.length})</option>
              <option value="due" ${detailCardFilter === 'due' ? 'selected' : ''}>Fällig (${stats.due})</option>
              <option value="mastered" ${detailCardFilter === 'mastered' ? 'selected' : ''}>Gemeistert (${stats.mastered})</option>
              <option value="starred" ${detailCardFilter === 'starred' ? 'selected' : ''}>Markiert (${stats.starred})</option>
            </select>
            <button type="button" class="button secondary-button btn-sm" id="toggle-hide-answers">
              ${icon(detailHideAnswers ? 'eye' : 'eyeOff', 15)}
              <span>${detailHideAnswers ? 'Antworten zeigen' : 'Antworten verbergen'}</span>
            </button>
            <button type="button" class="button primary-button btn-sm" id="detail-add-card">
              ${icon('plus', 15)}<span>Karte hinzufügen</span>
            </button>
          </div>
        </div>
        <div class="list-meta-row">
          <span>${filteredCards.length} von ${set.cards.length} Karten sichtbar${q ? ` · Suche „${esc(detailSearchTerm)}“` : ''}</span>
          <span>${stats.due} fällig · ${stats.mastered} gemeistert</span>
        </div>
        ${filteredCards.length ? `
          <div class="card-list">
            ${filteredCards.map((c) => `
              <article class="card-row-item" data-card-id="${esc(c.id)}">
                <div class="card-row-col">
                  <small>Frage / Begriff</small>
                  <div class="card-row-q">${esc(c.q)}</div>
                  ${c.hint ? `<div class="card-row-hint">Hinweis: ${esc(c.hint)}</div>` : ''}
                </div>
                <div class="card-row-col">
                  <small>Antwort</small>
                  <div class="card-row-a ${detailHideAnswers ? 'blurred' : ''}" data-peek-answer title="${detailHideAnswers ? 'Antippen zum Anzeigen' : ''}">${esc(c.a)}</div>
                </div>
                <div class="card-row-meta">
                  <div class="card-row-badges">
                    ${statusBadge(c)}
                    <span class="badge ${isCardDue(c, todayKey) ? 'badge-due' : 'badge-new'}">${esc(formatDueLabel(c, todayKey))}</span>
                  </div>
                  <div class="card-row-actions">
                    <button type="button" class="icon-button subtle-icon-btn" data-speak-text="${esc(`${c.q}. ${c.a}`)}" data-speak-subject="${esc(set.subject)}" title="Vorlesen" aria-label="Karte vorlesen">${icon('volume', 15)}</button>
                    <button type="button" class="icon-button subtle-icon-btn ${c.starred ? 'favorited' : ''}" data-star-card="${esc(c.id)}" title="${c.starred ? 'Markierung entfernen' : 'Als schwierig markieren'}" aria-label="Karte markieren" style="${c.starred ? 'color:var(--warning)' : ''}">${icon(c.starred ? 'flagFilled' : 'flag', 15)}</button>
                    <button type="button" class="icon-button subtle-icon-btn" data-edit-card="${esc(c.id)}" title="Bearbeiten" aria-label="Karte bearbeiten">${icon('edit', 15)}</button>
                    <button type="button" class="icon-button subtle-icon-btn" data-delete-card="${esc(c.id)}" title="Löschen" aria-label="Karte löschen">${icon('trash', 15)}</button>
                  </div>
                </div>
              </article>
            `).join('')}
          </div>
        ` : `
          <div class="empty-state">
            <div class="empty-icon">${icon('fileText', 24)}</div>
            <h3>Keine Karten in dieser Ansicht</h3>
            <p>Passe die Suche an oder füge eine neue Karteikarte hinzu.</p>
            <button type="button" class="button primary-button btn-sm" id="detail-add-card-empty">Karte hinzufügen</button>
          </div>
        `}
      `;
    } else if (activeDetailTab === 'sheet') {
      const kws = set.keywords?.length ? set.keywords : extractKeywords(`${set.summary || ''} ${set.cards.map((c) => c.a).join(' ')}`, 8);
      tabContent = `
        <div class="sheet-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px">
            <h3 style="margin:0">Kurzzusammenfassung</h3>
            <button type="button" class="button secondary-button btn-xs" id="edit-set-meta-inline">${icon('edit', 14)} Bearbeiten</button>
          </div>
          <p>${esc(set.summary || 'Für dieses Lernset wurde noch keine Zusammenfassung hinterlegt. Klicke auf „Bearbeiten“, um deine eigenen Kernpunkte festzuhalten.')}</p>
          ${kws.length ? `
            <div style="margin-top:18px">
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
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px">
            <h3 style="margin:0">Kompakter Lernzettel (${set.cards.length} Punkte)</h3>
            <button type="button" class="button secondary-button btn-sm" id="print-sheet-btn">${icon('printer', 15)} Drucken / PDF</button>
          </div>
          <div class="info-list" style="margin:0">
            ${set.cards.map((c, idx) => `
              <div class="info-row">
                <b>${idx + 1}. ${esc(c.q)}</b><br>
                <span>${esc(c.a)}</span>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    } else {
      tabContent = `
        <div class="settings-action-grid">
          <div class="settings-action-card">
            <div>
              <h4>Exportieren</h4>
              <p>Lade dieses Lernset als CSV (für Anki/Excel), Markdown-Lernzettel oder JSON herunter.</p>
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
              <h4>Duplizieren &amp; Drucken</h4>
              <p>Erstelle eine Kopie als Vorlage oder drucke den Lernzettel direkt als PDF.</p>
            </div>
            <div class="settings-btn-row">
              <button type="button" class="button secondary-button btn-sm" id="duplicate-set-btn">${icon('copy', 14)} Duplizieren</button>
              <button type="button" class="button secondary-button btn-sm" id="print-sheet-btn-2">${icon('printer', 14)} Drucken</button>
            </div>
          </div>
          <div class="settings-action-card">
            <div>
              <h4>Lernstand zurücksetzen</h4>
              <p>Setzt alle SRS-Stufen und Wiederholungstermine dieses Sets wieder auf „Neu“.</p>
            </div>
            <div class="settings-btn-row">
              <button type="button" class="button secondary-button btn-sm" id="reset-set-progress-btn">${icon('refresh', 14)} Fortschritt zurücksetzen</button>
            </div>
          </div>
          <div class="settings-action-card">
            <div>
              <h4>Lernset löschen</h4>
              <p>Entfernt das Set und alle enthaltenen Karteikarten dauerhaft von diesem Gerät.</p>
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
          ${icon('arrowLeft', 16)}<span>Zurück zu den Lernsets</span>
        </button>
        <div class="detail-top-actions">
          <button type="button" class="button secondary-button btn-sm" data-favorite="${esc(set.id)}">
            ${icon(set.favorite ? 'starFilled' : 'star', 15)}
            <span>${set.favorite ? 'Favorit' : 'Merken'}</span>
          </button>
          <button type="button" class="button secondary-button btn-sm" id="edit-set-meta-btn">
            ${icon('edit', 15)}<span>Bearbeiten</span>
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
                <span>${set.lastStudiedAt ? `Zuletzt gelernt: ${esc(formatRelativeDate(set.lastStudiedAt))}` : 'Noch nicht gelernt'}</span>
                <span>·</span>
                <span>${set.minutes || 0} min gesamt</span>
              </div>
            </div>
          </div>
        </div>

        <div class="detail-stats-strip">
          <div class="detail-stat-cell"><b>${stats.progress}%</b><span>Beherrscht</span></div>
          <div class="detail-stat-cell"><b>${stats.due}</b><span>Fällig heute</span></div>
          <div class="detail-stat-cell"><b>${stats.mastered}</b><span>Gemeistert</span></div>
          <div class="detail-stat-cell"><b>${stats.total}</b><span>Karten gesamt</span></div>
        </div>

        <div class="progress-track" style="height:8px">
          <div class="progress-fill ${stats.progress === 100 ? 'complete' : ''}" style="width:${stats.progress}%"></div>
        </div>

        <div class="scope-row">
          <span class="small-overline">Lernumfang wählen</span>
          <div class="scope-pills" role="group" aria-label="Kartenauswahl">
            <button type="button" class="scope-pill ${activeDetailScope === 'all' ? 'active' : ''}" data-detail-scope="all">Alle (${stats.total})</button>
            <button type="button" class="scope-pill ${activeDetailScope === 'due' ? 'active' : ''}" data-detail-scope="due" ${stats.due === 0 ? 'disabled' : ''}>Fällige (${stats.due})</button>
            <button type="button" class="scope-pill ${activeDetailScope === 'starred' ? 'active' : ''}" data-detail-scope="starred" ${stats.starred === 0 ? 'disabled' : ''}>Markierte (${stats.starred})</button>
          </div>
        </div>

        <div class="mode-launcher-grid">
          <button type="button" class="mode-launch-card primary-launch" data-launch-mode="cards" ${scopeCount === 0 ? 'disabled' : ''}>
            <span class="mode-launch-icon">${icon('layers', 20)}</span>
            <div><b>Karteikarten</b><small>SM-2 &amp; 3D-Flip</small></div>
          </button>
          <button type="button" class="mode-launch-card" data-launch-mode="quiz" ${scopeCount === 0 ? 'disabled' : ''}>
            <span class="mode-launch-icon">${icon('quiz', 20)}</span>
            <div><b>Quiz</b><small>Multiple Choice</small></div>
          </button>
          <button type="button" class="mode-launch-card" data-launch-mode="write" ${scopeCount === 0 ? 'disabled' : ''}>
            <span class="mode-launch-icon">${icon('type', 20)}</span>
            <div><b>Schreibmodus</b><small>Aktiv eintippen</small></div>
          </button>
          <button type="button" class="mode-launch-card" data-launch-mode="match" ${!canMatch ? 'disabled' : ''}>
            <span class="mode-launch-icon">${icon('puzzle', 20)}</span>
            <div><b>Zuordnen</b><small>${canMatch ? 'Paare auf Zeit' : 'Ab 2 Karten'}</small></div>
          </button>
        </div>
      </article>

      <div class="detail-tabs" role="tablist">
        <button type="button" class="filter-tab ${activeDetailTab === 'cards' ? 'selected' : ''}" data-detail-tab="cards" role="tab" aria-selected="${activeDetailTab === 'cards'}">
          Kartenübersicht <span>${set.cards.length}</span>
        </button>
        <button type="button" class="filter-tab ${activeDetailTab === 'sheet' ? 'selected' : ''}" data-detail-tab="sheet" role="tab" aria-selected="${activeDetailTab === 'sheet'}">
          Lernzettel &amp; Begriffe
        </button>
        <button type="button" class="filter-tab ${activeDetailTab === 'settings' ? 'selected' : ''}" data-detail-tab="settings" role="tab" aria-selected="${activeDetailTab === 'settings'}">
          Export &amp; Optionen
        </button>
      </div>

      ${tabContent}
    `;

    // Bind inline inputs in detail tab
    const searchEl = $('#detail-card-search', root);
    if (searchEl) {
      searchEl.addEventListener('input', (e) => {
        const pos = e.target.selectionStart;
        detailSearchTerm = e.target.value;
        renderDetail();
        const refreshed = $('#detail-card-search');
        if (refreshed) {
          refreshed.focus();
          refreshed.setSelectionRange(pos, pos);
        }
      });
    }
    const filterEl = $('#detail-card-filter', root);
    if (filterEl) {
      filterEl.addEventListener('change', (e) => {
        detailCardFilter = e.target.value;
        renderDetail();
      });
    }
  }

  // ---- Plan Page ----

  function renderPlan() {
    const root = $('#plan-root');
    const todayKey = localDateKey();

    const openTasks = state.tasks.filter((t) => !t.done);
    const doneTasks = state.tasks.filter((t) => t.done);
    const orderedTasks = [...openTasks, ...doneTasks];
    const plannedMinutes = openTasks.reduce((sum, t) => sum + (Number(t.minutes) || 0), 0);

    // Due sets queue
    const dueSets = state.sets
      .map((s) => ({ set: s, stats: computeSetStats(s, todayKey) }))
      .filter((x) => x.stats.due > 0)
      .sort((a, b) => b.stats.due - a.stats.due);

    // 7-day forecast (day 0 = today incl. overdue/new, days 1..6 = exact dueAt matches)
    const forecast = Array.from({ length: 7 }, (_, i) => {
      const k = addDays(todayKey, i);
      let count = 0;
      for (const s of state.sets) {
        for (const c of s.cards) {
          if (i === 0) {
            if (isCardDue(c, todayKey)) count += 1;
          } else if (c.dueAt === k) {
            count += 1;
          }
        }
      }
      const d = engine.parseDateKey(k);
      const label = i === 0 ? 'Heute' : new Intl.DateTimeFormat('de-DE', { weekday: 'short' }).format(d).replace('.', '');
      return { k, count, label, isToday: i === 0 };
    });
    const maxForecast = Math.max(4, ...forecast.map((f) => f.count));

    // Upcoming exams sorted by date
    const exams = state.exams.slice().sort((a, b) => a.date.localeCompare(b.date));

    root.innerHTML = `
      <div class="plan-layout">
        <div>
          <article class="plan-panel">
            <div class="plan-panel-head">
              <div>
                <h2>Heutige Aufgaben</h2>
                <small>${openTasks.length} offen · ${doneTasks.length} erledigt · ca. ${plannedMinutes} min verbleibend</small>
              </div>
              <button type="button" class="button secondary-button btn-xs" id="auto-plan-btn">
                ${icon('sparkles', 14)}<span>Aus fälligen vorschlagen</span>
              </button>
            </div>
            ${orderedTasks.length ? `
              <div class="task-list">
                ${orderedTasks.map((t) => {
                  const linked = t.setId ? getSet(t.setId) : null;
                  return `
                    <div class="task-item ${t.done ? 'done' : ''}">
                      <button type="button" class="task-check ${t.done ? 'checked' : ''}" data-toggle-task="${esc(t.id)}" aria-label="${t.done ? 'Als offen markieren' : 'Als erledigt markieren'}">
                        ${t.done ? icon('check', 13) : ''}
                      </button>
                      <div class="task-body">
                        <span class="task-title">${esc(t.title)}</span>
                        <span class="task-meta">
                          ${esc(t.subject || linked?.subject || 'Allgemein')} · ${t.minutes || 10} min
                          ${linked ? ` · ${esc(MODE_LABELS[t.mode] || 'Karteikarten')}` : ''}
                        </span>
                      </div>
                      <div class="task-actions">
                        ${linked && !t.done ? `<button type="button" class="button secondary-button btn-xs" data-study="${esc(linked.id)}" data-study-mode="${esc(t.mode || 'cards')}">Starten</button>` : ''}
                        <button type="button" class="icon-button subtle-icon-btn" data-delete-task="${esc(t.id)}" aria-label="Aufgabe entfernen" title="Entfernen">${icon('trash', 15)}</button>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            ` : `
              <div class="empty-state" style="padding:36px 16px">
                <p style="margin-bottom:12px">Noch keine Aufgaben eingetragen.</p>
                <button type="button" class="button primary-button btn-sm" id="add-task-inline">Aufgabe hinzufügen</button>
              </div>
            `}
          </article>

          <article class="plan-panel">
            <div class="plan-panel-head">
              <div>
                <h2>Fällige Lernsets heute</h2>
                <small>Sortiert nach Anzahl der offenen Karten</small>
              </div>
              ${dueSets.length ? `<button type="button" class="button primary-button btn-xs" id="plan-mixed-review">Gemischt starten</button>` : ''}
            </div>
            ${dueSets.length ? `
              <div class="task-list">
                ${dueSets.map(({ set, stats }) => {
                  const m = getSubjectMeta(set.subject);
                  return `
                    <div class="task-item">
                      <span class="subject-icon tone-${esc(m.color)}" style="width:36px;height:36px;border-radius:9px">${icon(m.icon, 17)}</span>
                      <div class="task-body">
                        <span class="task-title">${esc(set.title)}</span>
                        <span class="task-meta">${esc(set.subject)} · ${stats.due} fällig von ${stats.total} · ${stats.progress}% beherrscht</span>
                      </div>
                      <button type="button" class="set-action" data-study="${esc(set.id)}" data-study-scope="due">Wiederholen →</button>
                    </div>
                  `;
                }).join('')}
              </div>
            ` : `
              <p class="field-help" style="margin:0">Alle Karten sind heute auf dem neuesten Stand. Super gemacht!</p>
            `}
          </article>
        </div>

        <div>
          <article class="plan-panel">
            <div class="plan-panel-head">
              <div>
                <h2>7-Tage-Vorschau</h2>
                <small>Geplante Wiederholungen nach SM-2</small>
              </div>
            </div>
            <div class="forecast-bars">
              ${forecast.map((f) => `
                <div class="forecast-col ${f.isToday ? 'is-today' : ''}">
                  <span class="forecast-num">${f.count}</span>
                  <div class="forecast-track">
                    <div class="forecast-fill" style="height:${f.count ? Math.max(10, Math.round((f.count / maxForecast) * 100)) : 4}%"></div>
                  </div>
                  <span class="forecast-day">${esc(f.label)}</span>
                </div>
              `).join('')}
            </div>
          </article>

          <article class="plan-panel">
            <div class="plan-panel-head">
              <div>
                <h2>Prüfungstermine</h2>
                <small>Countdown &amp; empfohlenes Tagestempo</small>
              </div>
            </div>
            ${exams.length ? `
              <div class="exam-list">
                ${exams.map((ex) => {
                  const days = diffDays(todayKey, ex.date);
                  const linked = ex.setId ? getSet(ex.setId) : null;
                  const unmastered = linked ? computeSetStats(linked, todayKey).total - computeSetStats(linked, todayKey).mastered : 0;
                  const pace = linked && days > 0 ? Math.max(1, Math.ceil(unmastered / days)) : 0;
                  const dObj = engine.parseDateKey(ex.date);
                  const dLabel = dObj ? new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', year: 'numeric' }).format(dObj) : ex.date;
                  return `
                    <div class="exam-card">
                      <div class="exam-countdown ${days <= 5 ? 'urgent' : ''}">
                        <b>${days < 0 ? 'Vorbei' : days === 0 ? 'Heute' : days}</b>
                        ${days > 0 ? `<small>${days === 1 ? 'Tag' : 'Tage'}</small>` : ''}
                      </div>
                      <div class="exam-info">
                        <b>${esc(ex.title)}</b>
                        <small>${esc(ex.subject)} · ${esc(dLabel)}</small>
                        ${pace > 0 ? `<small style="color:var(--accent-ink);font-weight:600">Empfehlung: ca. ${pace} Karte${pace === 1 ? '' : 'n'} / Tag</small>` : ''}
                      </div>
                      ${linked ? `<button type="button" class="icon-button subtle-icon-btn" data-open-set="${esc(linked.id)}" title="Lernset öffnen">${icon('arrowUpRight', 16)}</button>` : ''}
                      <button type="button" class="icon-button subtle-icon-btn" data-delete-exam="${esc(ex.id)}" aria-label="Prüfung entfernen" title="Entfernen">${icon('trash', 15)}</button>
                    </div>
                  `;
                }).join('')}
              </div>
            ` : `
              <p class="field-help" style="margin:0">Noch keine Prüfungen eingetragen. Nutze „Prüfung eintragen“, um dein Lerntempo berechnen zu lassen.</p>
            `}
          </article>
        </div>
      </div>
    `;
  }

  // ---- Progress Page ----

  function renderProgress() {
    const todayKey = localDateKey();
    const goalTarget = state.profile.dailyGoalMinutes || 20;
    const periodSel = $('#progress-period');
    if (periodSel) periodSel.value = progressPeriod;

    const daysCount = progressPeriod === 'all' ? 30 : Number(progressPeriod) || 7;
    const dayKeys = lastNDays(daysCount, todayKey);
    const periodStats = progressPeriod === 'all'
      ? summarizeActivity(state.activityLog, Object.keys(state.activityLog).sort(), {
          dailyGoalMinutes: goalTarget,
          totals: state.totals
        })
      : summarizeActivity(state.activityLog, dayKeys, { dailyGoalMinutes: goalTarget });

    const periodMinutes = periodStats.minutes;
    const periodCards = periodStats.cards;
    const periodCorrect = periodStats.correct;
    const goalDays = periodStats.goalDays;
    const accuracy = periodStats.accuracy;
    const streak = computeStreak(state.activityLog, todayKey);
    const periodLabel = progressPeriod === 'all' ? 'GESAMT' : `LETZTE ${daysCount} TAGE`;
    const bestDayLabel = periodStats.bestDay.key
      ? new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' }).format(engine.parseDateKey(periodStats.bestDay.key))
      : null;

    $('#progress-stats').innerHTML = `
      <article class="stat-card">
        <span class="stat-icon indigo-icon">${icon('clock', 19)}</span>
        <span class="stat-label">LERNZEIT (${periodLabel})</span>
        <b>${periodMinutes} <small>min</small></b>
        <p><span class="positive">${goalDays}×</span> Tagesziel erreicht${bestDayLabel ? ` · Bestwert ${bestDayLabel}` : ''}</p>
      </article>
      <article class="stat-card">
        <span class="stat-icon peach-icon">${icon('layers', 19)}</span>
        <span class="stat-label">WIEDERHOLTE KARTEN</span>
        <b>${periodCards}</b>
        <p>${periodStats.activeDays > 0 ? `Ø ${periodStats.avgMinutes} min an ${periodStats.activeDays} aktiven Tagen` : 'Aktive Abrufe in diesem Zeitraum'}</p>
      </article>
      <article class="stat-card">
        <span class="stat-icon sky-icon">${icon('target', 19)}</span>
        <span class="stat-label">TREFFERQUOTE</span>
        <b>${accuracy !== null ? `${accuracy}<small>%</small>` : '—'}</b>
        <p>${accuracy !== null ? `${Math.min(periodCorrect, periodCards)} von ${periodCards} sicher` : 'Starte eine Runde für Daten'}</p>
      </article>
      <article class="stat-card">
        <span class="stat-icon mint-icon">${icon('flame', 19)}</span>
        <span class="stat-label">LERNSTREAK</span>
        <b>${streak.current} <small>${streak.current === 1 ? 'Tag' : 'Tage'}</small></b>
        <p>Bestwert: <strong>${streak.best} ${streak.best === 1 ? 'Tag' : 'Tage'}</strong></p>
      </article>
    `;

    // Bar chart
    const chartMinutes = dayKeys.map((k) => state.activityLog[k]?.minutes || 0);
    const chartTotal = chartMinutes.reduce((a, b) => a + b, 0);
    const rawMax = Math.max(goalTarget, ...chartMinutes, 15);
    const yMax = Math.ceil(rawMax / 15) * 15;
    const yTicks = [yMax, Math.round(yMax * 0.66), Math.round(yMax * 0.33), 0];
    const goalBottomPct = Math.min(98, (goalTarget / yMax) * 100);

    $('#chart-subtitle').textContent = progressPeriod === 'all'
      ? 'Verlauf der letzten 30 Tage (Gesamtzeit oben)'
      : `Aktivität der letzten ${daysCount} Tage · Tagesziel ${goalTarget} min`;
    $('#chart-total').textContent = `${chartTotal} min gesamt · Ø ${formatMinutes(daysCount ? chartTotal / daysCount : 0)} pro Tag`;

    const barsHtml = dayKeys
      .map((k, idx) => {
        const entry = state.activityLog[k] || { minutes: 0, cards: 0 };
        const mins = entry.minutes || 0;
        const pct = mins > 0 ? Math.max(4, (mins / yMax) * 100) : 1.5;
        const d = engine.parseDateKey(k);
        let shortLabel = '';
        if (daysCount <= 7) {
          shortLabel = new Intl.DateTimeFormat('de-DE', { weekday: 'short' }).format(d).replace('.', '');
        } else if (daysCount <= 14) {
          shortLabel = idx % 2 === 0 || idx === daysCount - 1 ? String(d.getDate()) : '';
        } else {
          shortLabel = idx % 5 === 0 || idx === daysCount - 1 ? `${d.getDate()}.${d.getMonth() + 1}.` : '';
        }
        const tipDate = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short' }).format(d);
        const cls = [
          'chart-day',
          k === todayKey ? 'current' : '',
          mins >= goalTarget ? 'goal-hit' : ''
        ].filter(Boolean).join(' ');
        return `
          <div class="${cls}">
            <div class="bar-tooltip">${esc(tipDate)}: ${mins} min · ${entry.cards || 0} K.</div>
            <div class="bar-track"><div class="bar-fill" style="height:${pct.toFixed(1)}%"></div></div>
            <span class="chart-day-label">${esc(shortLabel)}</span>
          </div>
        `;
      })
      .join('');

    $('#weekly-chart').innerHTML = `
      <div class="chart">
        <div class="chart-y-labels">${yTicks.map((t) => `<span>${t}</span>`).join('')}</div>
        <div class="chart-plot">
          <div class="chart-grid-lines"><i></i><i></i><i></i><i></i></div>
          <div class="chart-goal-line" style="bottom:calc(26px + (100% - 26px) * ${(goalBottomPct / 100).toFixed(3)})">
            <span>Ziel ${goalTarget}m</span>
          </div>
          <div class="chart-bars">${barsHtml}</div>
        </div>
      </div>
    `;

    // Mastery subject filter & SVG donut
    const mFilter = $('#mastery-subject-filter');
    if (mFilter) {
      const subNames = state.subjects.map((s) => s.name);
      if (masterySubject !== 'ALL' && !subNames.includes(masterySubject)) masterySubject = 'ALL';
      mFilter.innerHTML = `<option value="ALL" ${masterySubject === 'ALL' ? 'selected' : ''}>Alle Fächer</option>` +
        subNames.map((n) => `<option value="${esc(n)}" ${masterySubject === n ? 'selected' : ''}>${esc(n)}</option>`).join('');
    }

    const masterySets = masterySubject === 'ALL'
      ? state.sets
      : state.sets.filter((s) => s.subject === masterySubject);
    const m = computeOverallMastery(masterySets, todayKey);
    const r = 58;
    const c = 2 * Math.PI * r;
    const masteredLen = m.total ? (m.mastered / m.total) * c : 0;
    const learningLen = m.total ? (m.learning / m.total) * c : 0;

    $('#mastery-body').innerHTML = `
      <div class="donut-svg-wrap">
        <svg viewBox="0 0 148 148" aria-label="${m.masteredPct}% der Karten gemeistert">
          <circle cx="74" cy="74" r="${r}" fill="none" stroke="var(--line-soft)" stroke-width="15"/>
          ${learningLen > 0 ? `<circle cx="74" cy="74" r="${r}" fill="none" stroke="#a69cf2" stroke-width="15" stroke-dasharray="${learningLen.toFixed(2)} ${c.toFixed(2)}" stroke-dashoffset="${(-masteredLen).toFixed(2)}"/>` : ''}
          ${masteredLen > 0 ? `<circle cx="74" cy="74" r="${r}" fill="none" stroke="var(--accent)" stroke-width="15" stroke-dasharray="${masteredLen.toFixed(2)} ${c.toFixed(2)}" stroke-dashoffset="0"/>` : ''}
        </svg>
        <div class="donut-center">
          <b>${m.masteredPct}%</b>
          <small>gemeistert</small>
        </div>
      </div>
      <div class="mastery-legend">
        <div class="legend-row"><i style="background:var(--accent)"></i><span>Gemeistert</span><b>${m.mastered}</b></div>
        <div class="legend-row"><i style="background:#a69cf2"></i><span>Am Lernen</span><b>${m.learning}</b></div>
        <div class="legend-row"><i style="background:var(--line)"></i><span>Noch offen</span><b>${m.fresh}</b></div>
        <div class="legend-row" style="border-top:1px solid var(--line-soft);padding-top:8px;margin-top:2px">
          <span style="font-weight:600">Gesamt</span><b>${m.total}</b>
        </div>
      </div>
    `;

    // Subject progress breakdown
    const sbRows = state.subjects.map((sub) => {
      const sSets = state.sets.filter((s) => s.subject === sub.name);
      const ov = computeOverallMastery(sSets, todayKey);
      return { sub, ov, setCount: sSets.length };
    });
    $('#subject-breakdown').innerHTML = sbRows.length
      ? sbRows
          .map(
            ({ sub, ov, setCount }) => `
            <div class="sb-row">
              <div class="sb-head">
                <span class="sb-name"><i class="subject-dot dot-${esc(sub.color)}"></i>${esc(sub.name)}</span>
                <span class="sb-meta">${setCount} Set${setCount === 1 ? '' : 's'} · ${ov.due} fällig · <b>${ov.progressPct}%</b></span>
              </div>
              <div class="progress-track">
                <div class="progress-fill ${ov.progressPct === 100 ? 'complete' : ''}" style="width:${ov.progressPct}%"></div>
              </div>
            </div>
          `
          )
          .join('')
      : `<p class="field-help">Keine Fächer vorhanden.</p>`;

    // 8-week activity heatmap (56 days)
    const weeks = [];
    for (let w = 7; w >= 0; w--) {
      const col = [];
      for (let d = 6; d >= 0; d--) {
        const offset = w * 7 + d;
        const k = addDays(todayKey, -offset);
        const mins = state.activityLog[k]?.minutes || 0;
        const level = mins === 0 ? 0 : mins < goalTarget * 0.5 ? 1 : mins < goalTarget ? 2 : 3;
        const label = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' }).format(engine.parseDateKey(k));
        col.push(`<span class="hm-cell hm-${level} ${k === todayKey ? 'is-today' : ''}" title="${esc(label)}: ${mins} min"></span>`);
      }
      weeks.push(`<div class="hm-col">${col.join('')}</div>`);
    }
    $('#activity-heatmap').innerHTML = `<div class="heatmap-grid">${weeks.join('')}</div>`;

    // Session history
    const recentSessions = state.sessions.slice(0, 8);
    $('#session-history').innerHTML = recentSessions.length
      ? recentSessions
          .map((sess) => {
            const acc = sess.reviewed > 0 ? Math.round((sess.correct / sess.reviewed) * 100) : null;
            const exists = sess.setId && getSet(sess.setId);
            return `
              <div class="session-row">
                <div class="session-row-left">
                  <span class="badge badge-learning">${esc(MODE_LABELS[sess.mode] || 'Lernen')}</span>
                  <div style="min-width:0">
                    ${exists ? `<button type="button" class="text-link" style="padding:0;color:var(--ink)" data-open-set="${esc(sess.setId)}">${esc(sess.setTitle)}</button>` : `<b>${esc(sess.setTitle)}</b>`}
                    <small>${esc(sess.subject || 'Gemischt')} · ${esc(formatRelativeDate(sess.at))}</small>
                  </div>
                </div>
                <div class="session-row-right">
                  ${acc !== null ? `<span class="badge ${acc >= 75 ? 'badge-done' : 'badge-due'}">${sess.correct}/${sess.reviewed} (${acc}%)</span>` : ''}
                  <span>${sess.minutes} min</span>
                </div>
              </div>
            `;
          })
          .join('')
      : `<p class="field-help" style="margin:0">Noch keine abgeschlossenen Lerneinheiten. Starte eine kurze Runde!</p>`;
  }

  // ---- Focus Timer (Pomodoro) ----

  function formatMMSS(totalSec) {
    const s = Math.max(0, Math.floor(totalSec));
    const mm = String(Math.floor(s / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  }

  function renderFocusTimerUI() {
    const txt = formatMMSS(focusTimer.remainingSec);
    const clock = $('#focus-clock');
    if (clock) clock.textContent = txt;

    const btn = $('#focus-toggle');
    if (btn) {
      btn.innerHTML = focusTimer.running
        ? `${icon('pause', 14)}<span>Pause</span>`
        : `${icon('play', 14)}<span>${focusTimer.elapsedTotalSec > 0 ? 'Weiter' : 'Start'}</span>`;
      btn.setAttribute('aria-pressed', String(focusTimer.running));
    }

    $$('[data-focus-preset]').forEach((p) => {
      const active = Number(p.dataset.focusPreset) === focusTimer.presetMinutes;
      p.classList.toggle('active', active);
      p.setAttribute('aria-pressed', String(active));
    });

    const pill = $('#topbar-timer-pill');
    const pillText = $('#topbar-timer-text');
    if (pill && pillText) {
      pillText.textContent = txt;
      pill.classList.toggle('hidden', !focusTimer.running && focusTimer.elapsedTotalSec === 0);
    }

    const widget = $('#focus-widget');
    if (widget) widget.classList.toggle('is-running', focusTimer.running);

    if (document.title && !study) {
      const pageLabel = currentPage === 'detail' ? getSet(activeSetId)?.title || 'Lernset' : ({ home: 'Übersicht', library: 'Bibliothek', plan: 'Lernplan', progress: 'Lernfortschritt' }[currentPage] || 'Lernraum');
      const base = `${pageLabel} · OpenStudy`;
      document.title = focusTimer.running ? `${txt} · ${base}` : base;
    }
    updateProgressBar();
  }

  function updateProgressBar() {
    const bar = $('#focus-progress-fill');
    if (bar) {
      const total = Math.max(1, focusTimer.presetMinutes * 60);
      const pct = clamp(((total - focusTimer.remainingSec) / total) * 100, 0, 100);
      bar.style.width = `${pct.toFixed(1)}%`;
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
        lastTick: Date.now()
      }));
    } catch {
      /* storage optional */
    }
  }

  // Keep the timer honest when the tab is hidden (browsers throttle intervals).
  document.addEventListener('visibilitychange', () => {
    if (!focusTimer.running) return;
    renderFocusTimerUI();
    if (!document.hidden) {
      // Re-sync immediately after returning to the tab
      const now = Date.now();
      const delta = clamp(Math.round((now - (focusTimer.lastTickAt || now)) / 1000), 0, 3600);
      focusTimer.lastTickAt = now;
      focusTimer.remainingSec = Math.max(0, focusTimer.remainingSec - delta);
      focusTimer.elapsedTotalSec += delta;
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
      if (saved.running && saved.lastTick) {
        // Catch up on time that passed while the tab was closed.
        const away = clamp(Math.floor((Date.now() - Number(saved.lastTick)) / 1000), 0, preset * 60 * 4);
        if (away > 0) {
          focusTimer.elapsedTotalSec += away;
          focusTimer.remainingSec = Math.max(0, focusTimer.remainingSec - away);
        }
        focusTimer.running = false; // never auto-start audio/timers without user interaction
        if (focusTimer.remainingSec === 0) {
          focusTimer.remainingSec = preset * 60;
        }
        toast(`Fokus-Timer fortgesetzt: noch ${formatMMSS(focusTimer.remainingSec)}.`);
      }
    } catch {
      /* ignore broken timer state */
    }
  }

  function flushFocusMinutes(force = false) {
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
      focusTimer.elapsedTotalSec += delta;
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
    const credit = flushFocusMinutes(true);
    state.sessions.unshift({
      id: uid('sess'),
      setId: null,
      setTitle: `${focusTimer.presetMinutes}-Minuten Fokusblock`,
      subject: 'Fokus',
      mode: 'focus',
      minutes: focusTimer.presetMinutes,
      reviewed: 0,
      correct: 0,
      at: new Date().toISOString()
    });
    state.sessions = state.sessions.slice(0, 60);
    save();
    focusTimer.remainingSec = focusTimer.presetMinutes * 60;
    focusTimer.elapsedTotalSec = 0;
    focusTimer.elapsedLoggedSec = 0;
    persistFocusTimer();
    toast(`Fokusblock geschafft! ${credit > 0 ? `+${credit} min gespeichert.` : 'Zeit für eine kurze Pause.'}`, { type: 'success', duration: 5000 });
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
    // Resuming after the clock hit zero restarts a fresh block.
    if (focusTimer.remainingSec <= 0) focusTimer.remainingSec = focusTimer.presetMinutes * 60;
    focusTimer.running = true;
    startFocusInterval();
    persistFocusTimer();
    renderFocusTimerUI();
  }

  function setFocusPreset(minutes) {
    const preset = clamp(Math.round(Number(minutes) || 25), 1, 180);
    if (focusTimer.running) {
      stopFocusInterval();
      focusTimer.running = false;
      flushFocusMinutes(false);
    }
    focusTimer.presetMinutes = preset;
    focusTimer.remainingSec = preset * 60;
    focusTimer.elapsedTotalSec = 0;
    focusTimer.elapsedLoggedSec = 0;
    persistFocusTimer();
    renderFocusTimerUI();
  }

  // ---- Daily Reminder (once per day, dismissible) ----

  function showDailyReminder() {
    const todayKey = localDateKey();
    if (readStorage(REMINDER_KEY) === todayKey) return;
    const overall = computeOverallMastery(state.sets, todayKey);
    const todayMinutes = state.activityLog[todayKey]?.minutes || 0;
    const goal = state.profile.dailyGoalMinutes || 20;
    if (todayMinutes >= goal && overall.due === 0) return;
    writeStorage(REMINDER_KEY, todayKey);
    setTimeout(() => {
      if (overall.due > 0) {
        toast(`Guten Einstieg! ${overall.due} Karten sind heute fällig – eine kurze Runde reicht.`, {
          type: 'info',
          duration: 6500,
          undo: null
        });
      }
    }, 900);
  }

  // ---- Notifications Popover ----

  function buildAlerts() {
    const todayKey = localDateKey();
    const alerts = [];
    const overall = computeOverallMastery(state.sets, todayKey);
    const todayMins = state.activityLog[todayKey]?.minutes || 0;
    const goal = state.profile.dailyGoalMinutes || 20;
    const streak = computeStreak(state.activityLog, todayKey);

    if (overall.due > 0) {
      alerts.push({
        id: `due-${todayKey}`,
        tone: 'lilac',
        icon: 'zap',
        title: `${overall.due} fällige Karte${overall.due === 1 ? '' : 'n'}`,
        body: 'Perfekt für eine kurze 5-Minuten-Wiederholung.',
        actionLabel: 'Jetzt wiederholen →',
        action: 'quick-review'
      });
    }
    if (!streak.studiedToday && streak.current > 0) {
      alerts.push({
        id: `streak-${todayKey}`,
        tone: 'peach',
        icon: 'flame',
        title: `Serie von ${streak.current} Tagen sichern`,
        body: 'Eine kurze Lerneinheit heute hält deinen Streak aktiv.',
        actionLabel: 'Schnell starten →',
        action: 'quick-review'
      });
    }
    if (todayMins >= goal) {
      alerts.push({
        id: `goal-${todayKey}`,
        tone: 'mint',
        icon: 'checkCircle',
        title: 'Tagesziel erreicht!',
        body: `Du hast heute bereits ${todayMins} von ${goal} Minuten gelernt.`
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
          body: `Fach: ${ex.subject}. Bleib entspannt und wiederhole die Kernkarten.`,
          actionLabel: 'Zum Lernplan →',
          action: 'go-plan'
        });
      }
    }
    return alerts.filter((a) => !state.dismissedAlerts.includes(a.id));
  }

  function renderNotificationsBadge() {
    const alerts = buildAlerts();
    const dot = $('#bell-dot');
    if (dot) dot.classList.toggle('hidden', alerts.length === 0);
  }

  function renderNotificationsPopover() {
    const pop = $('#notifications-popover');
    const alerts = buildAlerts();
    pop.innerHTML = `
      <div class="popover-head">
        <h3>Mitteilungen</h3>
        ${alerts.length ? `<button type="button" class="text-link" style="font-size:12px" id="dismiss-all-alerts">Alle gelesen</button>` : ''}
      </div>
      ${alerts.length ? `
        <div class="notif-list">
          ${alerts.map((a) => `
            <div class="notif-item">
              <span class="notif-icon subject-icon tone-${esc(a.tone)}">${icon(a.icon, 15)}</span>
              <div class="notif-body">
                <b>${esc(a.title)}</b>
                <p>${esc(a.body)}</p>
                ${a.action ? `<button type="button" class="notif-action" data-notif-action="${esc(a.action)}">${esc(a.actionLabel)}</button>` : ''}
              </div>
              <button type="button" class="icon-button subtle-icon-btn" style="width:24px;height:24px" data-dismiss-alert="${esc(a.id)}" aria-label="Ausblenden">×</button>
            </div>
          `).join('')}
        </div>
      ` : `<div class="notif-empty">Alles im Blick – aktuell keine offenen Hinweise.</div>`}
    `;
  }

  function toggleNotifications() {
    const pop = $('#notifications-popover');
    const opening = pop.classList.contains('hidden');
    if (opening) {
      renderNotificationsPopover();
      pop.classList.remove('hidden');
      $('#notification-button').setAttribute('aria-expanded', 'true');
    } else {
      closeNotifications();
    }
  }

  function closeNotifications() {
    $('#notifications-popover')?.classList.add('hidden');
    $('#notification-button')?.setAttribute('aria-expanded', 'false');
  }

  // ---- Modals & In-App Confirmation ----

  function openModal(html, { size = '' } = {}) {
    if (typeof modalCancelHook === 'function') {
      const hook = modalCancelHook;
      modalCancelHook = null;
      hook();
    }
    const backdrop = $('#modal-backdrop');
    if (backdrop.classList.contains('hidden')) {
      modalPreviousFocus = document.activeElement;
    }
    const dialog = $('#modal');
    dialog.className = `modal ${size}`.trim();
    $('#modal-content').innerHTML = html;
    // Guarantee the dialog always has a label, even if a template forgot the heading id
    if (!$('#modal-title')) {
      const heading = $('#modal-content h2');
      if (heading) heading.id = 'modal-title';
      else dialog.removeAttribute('aria-labelledby');
    }
    backdrop.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    // Prefer the first empty text field; fall back to the first control so typing starts immediately.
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

  function confirmDialog({ kicker = 'BESTÄTIGEN', title, message, confirmLabel = 'Bestätigen', danger = false }) {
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
      const finish = (value) => { settle(value); closeModal(); };
      $('#confirm-cancel').addEventListener('click', () => finish(false));
      $('#confirm-ok').addEventListener('click', () => finish(true));
      // Enter confirms, Shift+Enter is reserved for textareas inside other dialogs
      $('#modal').addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && $('#confirm-ok')) {
          e.preventDefault();
          finish(true);
        }
      });
      $('#confirm-ok').focus();
    });
  }

  // ---- Create Set Modal (Text / Manual / CSV + Live Preview) ----

  function openCreateSetModal(initialTab = 'text') {
    const draft = {
      tab: initialTab,
      step: 'input', // 'input' | 'preview'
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
      `<option value="__new">+ Neues Fach anlegen …</option>`;

    function renderStep() {
      if (draft.step === 'preview' && draft.preview) {
        const pv = draft.preview;
        openModal(
          `
          <div class="modal-kicker">VORSCHAU · ${pv.cards.length} KARTEN</div>
          <h2 id="modal-title">${esc(draft.title || 'Neues Lernset')}</h2>
          <p class="modal-intro">Prüfe und verfeinere die lokal erkannten Karten, bevor du dein Lernset speicherst.</p>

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

          <div style="display:flex;justify-content:space-between;align-items:center;margin:10px 0 8px">
            <span class="small-overline">Karteikarten (${pv.cards.length})</span>
            <button type="button" class="button secondary-button btn-xs" id="pv-add-card">${icon('plus', 13)} Karte hinzufügen</button>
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
            <button type="button" class="button primary-button" id="pv-save">Lernset speichern (${pv.cards.length}) →</button>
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
        $$('[data-pv-remove]').forEach((btn) =>
          btn.addEventListener('click', () => {
            syncPvInputs();
            pv.cards.splice(Number(btn.dataset.pvRemove), 1);
            renderStep();
          })
        );
        $('#pv-save').addEventListener('click', () => {
          syncPvInputs();
          const finalCards = pv.cards
            .map((c) => createCard({ q: c.q.trim(), a: c.a.trim(), hint: c.hint || '' }))
            .filter((c) => c.q && c.a);
          if (!finalCards.length) {
            toast('Mindestens eine vollständige Karte (Frage & Antwort) wird benötigt.', { type: 'error' });
            return;
          }
          const sub = ensureSubject(draft.subject);
          const newSet = {
            id: uid('set'),
            title: (draft.title || 'Mein Lernset').trim().slice(0, 80),
            subject: sub,
            summary: pv.summary,
            sourceText: draft.tab === 'text' ? draft.text.trim() : '',
            keywords: pv.keywords.length ? pv.keywords : extractKeywords(finalCards.map((c) => c.a).join(' '), 6),
            cards: finalCards,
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
          toast(`${finalCards.length} Karte${finalCards.length === 1 ? '' : 'n'} in „${newSet.title}“ erstellt.`, { type: 'success' });
          goPage('detail', { setId: newSet.id });
        });
        return;
      }

      let bodyHtml = '';
      if (draft.tab === 'text') {
        bodyHtml = `
          <div class="sample-bar">
            <span>Schnell testen:</span>
            <button type="button" class="sample-chip" data-sample="photosynthese">Biologie: Photosynthese</button>
            <button type="button" class="sample-chip" data-sample="lineare-funktionen">Mathe: Lineare Funktionen</button>
          </div>
          <div class="form-field">
            <label for="material-text">Dein Lernmaterial (Notizen, Markdown, Definitionen oder F:/A:)</label>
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
            <label for="material-density">Maximale Kartenanzahl</label>
            <select id="material-density">
              <option value="6" ${draft.maxCards === 6 ? 'selected' : ''}>Kompakt (bis zu 6 Karten)</option>
              <option value="12" ${draft.maxCards === 12 ? 'selected' : ''}>Ausgewogen (bis zu 12 Karten)</option>
              <option value="20" ${draft.maxCards === 20 ? 'selected' : ''}>Ausführlich (bis zu 20 Karten)</option>
            </select>
          </div>
        `;
      } else if (draft.tab === 'manual') {
        bodyHtml = `
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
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
            <button type="button" class="sample-chip" data-sample="vokabeln-csv">Englisch: Academic Phrases (CSV)</button>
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
            <label for="csv-text">Einträge (Format: Frage;Antwort;optionaler Hinweis)</label>
            <textarea id="csv-text" placeholder="however;jedoch, allerdings;Gegensatz&#10;evidence;Beweis, Beleg">${esc(draft.csvText)}</textarea>
            <span class="field-help" id="csv-live-count">${parsedCount > 0 ? `${parsedCount} Karte${parsedCount === 1 ? '' : 'n'} erkannt.` : 'Eine Karte pro Zeile. Kopfzeile („Begriff;Antwort“) wird automatisch übersprungen.'}</span>
          </div>
        `;
      }

      openModal(
        `
        <div class="modal-kicker">NEUES LERNSET</div>
        <h2 id="modal-title">Lernmaterial hinzufügen</h2>
        <p class="modal-intro">Erstelle ein Lernset aus deinen Notizen, tippe eigene Karten ein oder importiere CSV-/Anki-Listen.</p>

        <div class="mode-tabs" role="tablist">
          <button type="button" class="mode-tab ${draft.tab === 'text' ? 'active' : ''}" data-create-tab="text">${icon('sparkles', 15)} Aus Text</button>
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
              ${draft.tab === 'manual' ? 'Lernset speichern →' : 'Vorschau erstellen →'}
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
          if (sample.csv) draft.csvText = sample.csv;
          if (sample.text) draft.text = sample.text;
          renderSubjects();
          renderStep();
          toast('Beispielmaterial geladen.');
        })
      );

      if (draft.tab === 'text') {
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

        const updateTextLive = () => {
          const val = $('#material-text').value.trim();
          const words = (val.match(/[\p{L}\p{N}]+/gu) || []).length;
          $('#material-live-stats').textContent = words
            ? `${words} Wörter · geschätzt ${Math.max(1, Math.round(words / 180))} min Lesezeit · 100 % lokal`
            : 'Erkennt Überschriften (#), Definitionen (Begriff: Text), F:/A:-Paare und Fließtext – 100 % lokal.';
        };
        $('#material-text').addEventListener('input', updateTextLive);
        $('#pick-text-file').addEventListener('click', () => $('#material-file').click());
        $('#material-file').addEventListener('change', (e) => loadTextFile(e.target.files?.[0]));

        const dz = $('#text-drop-zone');
        dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('drag-over'); });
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
        toast('Der CSV-Inhalt ist sehr lang – bitte teile die Datei in kleinere Teile auf.', { type: 'error' });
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
          toast('Bitte gib einen Namen für das neue Fach ein.', { type: 'error' });
          return;
        }

        if (draft.tab === 'text') {
          if (draft.text.trim().length < 25) {
            toast('Bitte füge mindestens einen vollständigen Satz oder eine Definition ein.', { type: 'error' });
            return;
          }
          const result = analyzeMaterial(draft.text, draft.maxCards);
          if (!result.cards.length) {
            toast('Aus dem Text konnten keine Karten abgeleitet werden. Nutze „Begriff: Erklärung“ oder vollständige Sätze.', { type: 'error' });
            return;
          }
          draft.preview = { summary: result.summary, keywords: result.keywords, cards: result.cards };
          draft.originalCards = result.cards.map((c) => ({ q: c.q, a: c.a }));
          draft.step = 'preview';
          renderStep();
        } else if (draft.tab === 'csv') {
          const cards = parseDelimitedCards(draft.csvText, draft.csvDelim);
          if (!cards.length) {
            toast('Keine gültigen Zeilen erkannt. Prüfe das Trennzeichen (z. B. Semikolon).', { type: 'error' });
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
        } else {
          const cards = draft.manualCards
            .map((c) => createCard({ q: c.q.trim(), a: c.a.trim(), hint: c.hint.trim() }))
            .filter((c) => c.q && c.a);
          if (!cards.length) {
            toast('Fülle bitte mindestens eine Karte mit Frage und Antwort aus.', { type: 'error' });
            return;
          }
          const sub = ensureSubject(draft.subject);
          const newSet = {
            id: uid('set'),
            title: draft.title.trim().slice(0, 80),
            subject: sub,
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
        }
      });
    }

    renderStep();
  }

  // ---- Edit Set Metadata Modal ----

  function openEditSetMetaModal(setId) {
    const set = getSet(setId);
    if (!set) return;
    openModal(`
      <div class="modal-kicker">LERNSET BEARBEITEN</div>
      <h2 id="modal-title">${esc(set.title)}</h2>
      <p class="modal-intro">Passe Titel, Fach, Zusammenfassung und Schlüsselbegriffe an.</p>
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
          <label for="em-keywords">Schlüsselbegriffe (mit Komma getrennt)</label>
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
      set.keywords = $('#em-keywords').value
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean)
        .slice(0, 12);
      save();
      closeModal();
      renderAll();
      updateBreadcrumbs();
      toast('Lernset aktualisiert.', { type: 'success' });
    });
  }

  // ---- Add / Edit Single Card Modal ----

  function openCardEditorModal(setId, cardId = null) {
    const set = getSet(setId);
    if (!set) return;
    const existing = cardId ? set.cards.find((c) => c.id === cardId) : null;
    const opts = existing?.options?.length ? existing.options : ['', '', '', ''];
    const correctIdx = existing?.correctAnswer && opts.includes(existing.correctAnswer)
      ? opts.indexOf(existing.correctAnswer)
      : 0;

    openModal(`
      <div class="modal-kicker">${esc(set.title)}</div>
      <h2 id="modal-title">${existing ? 'Karteikarte bearbeiten' : 'Neue Karteikarte'}</h2>
      <p class="modal-intro">Eigene Quiz-Antwortmöglichkeiten sind optional – sonst erzeugt OpenStudy automatisch passende Optionen.</p>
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
          <summary style="cursor:pointer;font-size:13px;font-weight:700;color:var(--accent-ink);margin-bottom:10px">
            Eigene Multiple-Choice-Optionen (optional)
          </summary>
          <div class="form-row">
            ${[0, 1, 2, 3].map((i) => `
              <div class="form-field" style="margin-bottom:8px">
                <label style="display:flex;align-items:center;gap:6px">
                  <input type="radio" name="ce-correct" value="${i}" ${i === correctIdx ? 'checked' : ''} style="width:auto">
                  Option ${i + 1} ${i === correctIdx ? '(richtig)' : ''}
                </label>
                <input id="ce-opt-${i}" value="${esc(opts[i] || '')}" placeholder="Antwortmöglichkeit ${i + 1}">
              </div>
            `).join('')}
          </div>
          <span class="field-help">Wähle den Kreis neben der richtigen Antwort. Wenn weniger als 2 Felder ausgefüllt sind, generiert das Quiz automatisch Optionen.</span>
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

      const duplicate = set.cards.find(
        (c) => c.id !== existing?.id && normalizeForSearch(c.q) === normalizeForSearch(q)
      );
      if (duplicate) {
        toast('Diese Frage existiert im Lernset bereits – bearbeite besser die vorhandene Karte.', {
          type: 'error',
          duration: 5200
        });
        return;
      }

      if (existing) {
        existing.q = q;
        existing.a = a;
        existing.hint = hint;
        existing.options = options;
        existing.correctAnswer = correctAnswer;
        toast('Karte aktualisiert.', { type: 'success' });
      } else {
        set.cards.push(createCard({ q, a, hint, options, correctAnswer }));
        toast('Neue Karte hinzugefügt.', { type: 'success' });
      }
      save();
      closeModal();
      renderAll();
    });
  }

  // ---- Subject Creator & Manager Modals ----

  function openAddSubjectModal() {
    let selectedColor = 'sky';
    let selectedIcon = 'bookOpen';

    openModal(
      `
      <div class="modal-kicker">NEUES FACH</div>
      <h2 id="modal-title">Fach hinzufügen</h2>
      <p class="modal-intro">Organisiere deine Lernsets mit eigener Farbe und passendem Symbol.</p>
      <form id="add-subject-form">
        <div class="form-field">
          <label for="sub-name">Fachname</label>
          <input id="sub-name" maxlength="32" placeholder="z. B. Mathematik, Informatik, Spanisch" required>
        </div>
        <div class="form-field">
          <label>Farbe</label>
          <div class="swatch-row">
            ${SUBJECT_COLORS.map((c) => `
              <button type="button" class="color-swatch dot-${c.id} ${c.id === selectedColor ? 'selected' : ''}" data-pick-color="${c.id}" aria-label="${c.label}" title="${c.label}"></button>
            `).join('')}
          </div>
        </div>
        <div class="form-field">
          <label>Symbol</label>
          <div class="swatch-row">
            ${SUBJECT_ICON_KEYS.map((k) => `
              <button type="button" class="icon-swatch ${k === selectedIcon ? 'selected' : ''}" data-pick-icon="${k}" aria-label="Symbol ${k}">${icon(k, 17)}</button>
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
      const name = $('#sub-name').value.trim().slice(0, 32);
      if (!name) return;
      if (state.subjects.some((s) => s.name.toLocaleLowerCase('de') === name.toLocaleLowerCase('de'))) {
        toast('Dieses Fach existiert bereits.', { type: 'error' });
        return;
      }
      state.subjects.push({ name, color: selectedColor, icon: selectedIcon });
      save();
      closeModal();
      renderAll();
      toast(`Fach „${name}“ angelegt.`, { type: 'success' });
    });
  }

  function openManageSubjectsModal() {
    openModal(`
      <div class="modal-kicker">ORGANISATION</div>
      <h2 id="modal-title">Fächer verwalten</h2>
      <p class="modal-intro">Farben anpassen, umbenennen oder nicht mehr benötigte Fächer entfernen.</p>
      <div class="info-list">
        ${state.subjects.map((sub, idx) => {
          const count = state.sets.filter((s) => s.subject === sub.name).length;
          return `
            <div class="subject-mgr-row">
              <span class="subject-icon tone-${esc(sub.color)}" style="width:34px;height:34px;border-radius:9px">${icon(sub.icon, 16)}</span>
              <b>${esc(sub.name)}</b>
              <small>${count} Set${count === 1 ? '' : 's'}</small>
              <button type="button" class="button secondary-button btn-xs" data-rename-sub="${idx}">Umbenennen</button>
              ${state.subjects.length > 1 ? `<button type="button" class="icon-button subtle-icon-btn" data-remove-sub="${idx}" aria-label="Fach ${esc(sub.name)} löschen">${icon('trash', 15)}</button>` : ''}
            </div>
          `;
        }).join('')}
      </div>
      <div class="modal-actions">
        <button type="button" class="button secondary-button spacer" id="mgr-add-sub">${icon('plus', 14)} Neues Fach</button>
        <button type="button" class="button primary-button" data-close>Fertig</button>
      </div>
    `);

    $('#mgr-add-sub').addEventListener('click', openAddSubjectModal);
    $$('[data-rename-sub]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const sub = state.subjects[Number(btn.dataset.renameSub)];
        if (!sub) return;
        openEditSubjectModal(sub);
      })
    );
    $$('[data-remove-sub]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        const idx = Number(btn.dataset.removeSub);
        const sub = state.subjects[idx];
        if (!sub || state.subjects.length <= 1) return;
        const fallback = state.subjects.find((_, i) => i !== idx).name;
        const count = state.sets.filter((s) => s.subject === sub.name).length;
        const ok = await confirmDialog({
          title: `Fach „${sub.name}“ löschen?`,
          message: count > 0
            ? `${count} Lernset${count === 1 ? '' : 's'} werden dabei automatisch nach „${fallback}“ verschoben.`
            : 'Das leere Fach wird aus deiner Seitenleiste entfernt.',
          confirmLabel: 'Entfernen',
          danger: true
        });
        if (!ok) return;
        state.sets.forEach((s) => { if (s.subject === sub.name) s.subject = fallback; });
        state.tasks.forEach((t) => { if (t.subject === sub.name) t.subject = fallback; });
        state.exams.forEach((ex) => { if (ex.subject === sub.name) ex.subject = fallback; });
        if (activeSubject === sub.name) activeSubject = null;
        state.subjects.splice(idx, 1);
        save();
        renderAll();
        toast(`Fach „${sub.name}“ entfernt.`);
        openManageSubjectsModal();
      })
    );
  }

  function openEditSubjectModal(sub) {
    let color = sub.color;
    let iconKey = sub.icon;
    const oldName = sub.name;
    openModal(
      `
      <div class="modal-kicker">FACH BEARBEITEN</div>
      <h2 id="modal-title">${esc(oldName)}</h2>
      <form id="edit-sub-form">
        <div class="form-field">
          <label for="es-name">Name</label>
          <input id="es-name" maxlength="32" value="${esc(oldName)}" required>
        </div>
        <div class="form-field">
          <label>Farbe</label>
          <div class="swatch-row">
            ${SUBJECT_COLORS.map((c) => `<button type="button" class="color-swatch dot-${c.id} ${c.id === color ? 'selected' : ''}" data-ec="${c.id}" aria-label="${c.label}"></button>`).join('')}
          </div>
        </div>
        <div class="form-field">
          <label>Symbol</label>
          <div class="swatch-row">
            ${SUBJECT_ICON_KEYS.map((k) => `<button type="button" class="icon-swatch ${k === iconKey ? 'selected' : ''}" data-ei="${k}" aria-label="Symbol ${k}">${icon(k, 17)}</button>`).join('')}
          </div>
        </div>
        <div class="modal-actions">
          <button type="button" class="button secondary-button" id="es-back">Zurück</button>
          <button type="submit" class="button primary-button">Speichern</button>
        </div>
      </form>
      `,
      { size: 'modal-sm' }
    );
    $$('[data-ec]').forEach((b) => b.addEventListener('click', () => { color = b.dataset.ec; $$('[data-ec]').forEach((x) => x.classList.toggle('selected', x === b)); }));
    $$('[data-ei]').forEach((b) => b.addEventListener('click', () => { iconKey = b.dataset.ei; $$('[data-ei]').forEach((x) => x.classList.toggle('selected', x === b)); }));
    $('#es-back').addEventListener('click', openManageSubjectsModal);
    $('#edit-sub-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const next = $('#es-name').value.trim().slice(0, 32);
      if (!next) return;
      if (next.toLocaleLowerCase('de') !== oldName.toLocaleLowerCase('de') && state.subjects.some((s) => s.name.toLocaleLowerCase('de') === next.toLocaleLowerCase('de'))) {
        toast('Ein Fach mit diesem Namen existiert bereits.', { type: 'error' });
        return;
      }
      sub.name = next;
      sub.color = color;
      sub.icon = iconKey;
      if (next !== oldName) {
        state.sets.forEach((s) => { if (s.subject === oldName) s.subject = next; });
        state.tasks.forEach((t) => { if (t.subject === oldName) t.subject = next; });
        state.exams.forEach((ex) => { if (ex.subject === oldName) ex.subject = next; });
        if (activeSubject === oldName) activeSubject = next;
      }
      save();
      renderAll();
      toast('Fach aktualisiert.', { type: 'success' });
      openManageSubjectsModal();
    });
  }

  // ---- Daily Goal, Profile, Privacy, Task & Exam Modals ----

  function openGoalModal() {
    const cur = state.profile.dailyGoalMinutes || 20;
    openModal(
      `
      <div class="modal-kicker">DEIN RHYTHMUS</div>
      <h2 id="modal-title">Tagesziel anpassen</h2>
      <p class="modal-intro">Wähle ein realistisches Tagesziel – lieber 10 Minuten täglich als einmal im Monat zwei Stunden.</p>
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
      const val = Math.max(5, Math.min(180, Math.round(Number($('#goal-input').value) || 20)));
      state.profile.dailyGoalMinutes = val;
      save();
      closeModal();
      renderHome();
      renderProgress();
      toast(`Tagesziel auf ${val} Minuten gesetzt.`, { type: 'success' });
    });
  }

  function openProfileModal() {
    let avatarColor = state.profile.avatarColor || 'peach';
    const overall = computeOverallMastery(state.sets);
    openModal(`
      <div class="modal-kicker">PROFIL &amp; EINSTELLUNGEN</div>
      <h2 id="modal-title">Dein lokaler Lernraum</h2>
      <p class="modal-intro">Personalisiere OpenStudy oder sichere alle Lernsets und Fortschritte als JSON-Backup.</p>
      <form id="profile-form">
        <div class="form-row">
          <div class="form-field">
            <label for="prof-name">Anzeigename</label>
            <input id="prof-name" maxlength="40" value="${esc(state.profile.name)}" required>
          </div>
          <div class="form-field">
            <label for="prof-goal">Tagesziel (Minuten)</label>
            <input id="prof-goal" type="number" min="5" max="180" value="${state.profile.dailyGoalMinutes || 20}" required>
          </div>
        </div>
        <div class="form-row">
          <div class="form-field">
            <label for="prof-theme">Erscheinungsbild</label>
            <select id="prof-theme">
              <option value="light" ${state.profile.theme === 'light' ? 'selected' : ''}>Hell</option>
              <option value="dark" ${state.profile.theme === 'dark' ? 'selected' : ''}>Dunkel</option>
              <option value="system" ${state.profile.theme === 'system' ? 'selected' : ''}>Systemstandard</option>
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
          <b>${state.sets.length}</b> Lernsets · <b>${overall.total}</b> Karten (${overall.mastered} gemeistert) · <b>${state.totals.minutes}</b> Lernminuten gesamt
        </div>

        <label class="toggle-row" for="prof-reminders">
          <span>
            <b>Tägliche Erinnerung</b>
            <small>Beim ersten Öffnen am Tag an fällige Karten erinnern</small>
          </span>
          <input id="prof-reminders" type="checkbox" ${state.profile.reminders !== false ? 'checked' : ''}>
        </label>

        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:6px">
          <button type="button" class="button secondary-button btn-sm" id="backup-export-btn">${icon('download', 14)} Backup exportieren (.json)</button>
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
        message: 'Alle eigenen Lernsets, Aufgaben, Prüfungen und Fortschritte werden gelöscht und die Beispielinhalte wiederhergestellt.',
        confirmLabel: 'Alles zurücksetzen',
        danger: true
      });
      if (!ok) return;
      localStorage.removeItem(STORE_KEY);
      localStorage.removeItem(LEGACY_KEY);
      state = starterData.createDefaultState(localDateKey());
      save();
      applyTheme();
      renderAll();
      goPage('home');
      toast('Lokaler Lernraum wurde zurückgesetzt.');
    });

    $('#profile-form').addEventListener('submit', (e) => {
      e.preventDefault();
      state.profile.name = $('#prof-name').value.trim().slice(0, 40) || 'Lernender';
      state.profile.dailyGoalMinutes = Math.max(5, Math.min(180, Math.round(Number($('#prof-goal').value) || 20)));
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
      <h2 id="modal-title">Dein Lernraum. Deine Daten.</h2>
      <p class="modal-intro">OpenStudy läuft vollständig offline in deinem Browser – ohne Konto, ohne Tracking und ohne Server-Upload.</p>
      <div class="preview-box">
        <div class="set-progress-head"><span>Lokaler Speicherverbrauch</span><b id="storage-usage-label">${kb} KB / ~5 MB</b></div>
        <div class="progress-track"><div class="progress-fill" id="storage-usage-bar" style="width:${Math.max(1, pct).toFixed(1)}%"></div></div>
      </div>
      <div class="info-list">
        <div class="info-row"><b>Keine Uploads:</b> Texte, Markdown- und CSV-Dateien werden lokal per JavaScript-Heuristik verarbeitet (kein externes KI-Modell).</div>
        <div class="info-row"><b>Volle Kontrolle:</b> Über Profil → Backup kannst du jederzeit alle Daten als JSON sichern oder auf ein anderes Gerät übertragen.</div>
        <div class="info-row"><b>Hinweis:</b> Das Löschen der Browserdaten entfernt auch lokal gespeicherte Lernsets. Mache vor größeren Änderungen ein kurzes Backup.</div>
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

  function openAddTaskModal() {
    openModal(
      `
      <div class="modal-kicker">LERNPLAN</div>
      <h2 id="modal-title">Aufgabe hinzufügen</h2>
      <form id="add-task-form">
        <div class="form-field">
          <label for="tk-title">Was möchtest du lernen?</label>
          <input id="tk-title" maxlength="90" placeholder="z. B. 10 Vokabeln im Schreibmodus üben" required>
        </div>
        <div class="form-row">
          <div class="form-field">
            <label for="tk-set">Verknüpftes Lernset (optional)</label>
            <select id="tk-set">
              <option value="">— Kein Lernset —</option>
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
            <label for="tk-mins">Geschätzte Dauer (min)</label>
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
        title,
        setId: $('#tk-set').value || null,
        subject: $('#tk-subject').value || 'Allgemein',
        mode: $('#tk-mode').value || 'cards',
        minutes: Math.max(3, Math.min(120, Math.round(Number($('#tk-mins').value) || 10))),
        done: false,
        date: localDateKey()
      });
      save();
      closeModal();
      renderSubjects();
      renderHome();
      if (currentPage === 'plan') renderPlan();
      toast('Aufgabe zum Lernplan hinzugefügt.', { type: 'success' });
    });
  }

  function openAddExamModal() {
    const defaultDate = addDays(localDateKey(), 14);
    openModal(
      `
      <div class="modal-kicker">PRÜFUNGSTERMIN</div>
      <h2 id="modal-title">Prüfung eintragen</h2>
      <p class="modal-intro">OpenStudy berechnet dir daraus den Countdown und ein entspanntes tägliches Wiederholungstempo.</p>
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
          <label for="ex-set">Passendes Lernset (für Tempo-Empfehlung)</label>
          <select id="ex-set">
            <option value="">— Optional wählen —</option>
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
        title,
        date,
        subject: $('#ex-subject').value || 'Allgemein',
        setId: $('#ex-set').value || null
      });
      save();
      closeModal();
      renderPlan();
      renderNotificationsBadge();
      toast('Prüfungstermin eingetragen.', { type: 'success' });
    });
  }

  // ---- Backup Import (Full JSON or Single Set JSON) ----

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
        message: `${result.setCount} Lernset${result.setCount === 1 ? '' : 's'} mit ${result.cardCount} Karten. Dein aktueller lokaler Stand wird dadurch ersetzt.`,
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

    // Single exported set – always appended, never destructive
    const parsed = result.data;
    const sub = ensureSubject(parsed.subject || 'Allgemein');
    const imported = {
      id: uid('set'),
      title: String(parsed.title).trim().slice(0, 80),
      subject: sub,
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
    toast(`Lernset „${imported.title}“ mit ${imported.cards.length} Karten importiert.`, { type: 'success' });
  }

  // ---- Web Speech Read-Aloud ----

  function speakText(text, subject = '') {
    if (!('speechSynthesis' in window)) {
      toast('Vorlesen wird von diesem Browser nicht unterstützt.', { type: 'error' });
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
      toast('Kopieren wurde vom Browser blockiert.', { type: 'error' });
    }
  }

  // ---- Dedicated Study Stage (Flashcards / Quiz / Write / Match) ----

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
      title: 'Schnellwiederholung',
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
      toast('Noch keine schwierigen Karten gesammelt – markiere Karten mit der Flagge oder vergib „Nochmal“.', { type: 'info' });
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
      if (scope !== 'all') {
        toast('Für diesen Umfang gibt es gerade keine Karten – wir üben stattdessen alle Karten.', { type: 'info' });
      }
      cards = set.cards;
    }
    if (mode === 'match' && cards.length < 2) {
      toast('Für „Zuordnen“ werden mindestens 2 Karten benötigt.', { type: 'error' });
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
      match: null,
      startedAt: Date.now(),
      elapsedSec: 0,
      paused: false,
      reviewed: 0,
      correct: 0,
      missedKeys: new Set(),
      undoStack: [],
      done: false
    };

    if (mode === 'match') initMatchRound();

    studyPreviousFocus = document.activeElement;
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
      const qShort = pair.card.q.length > 90 ? `${pair.card.q.slice(0, 88)} …` : pair.card.q;
      const aSource = pair.card.correctAnswer || pair.card.a;
      const aShort = aSource.length > 95 ? `${aSource.slice(0, 93)} …` : aSource;
      tiles.push({ id: `q-${pairId}`, pairId, side: 'q', text: qShort, matched: false, item: it });
      tiles.push({ id: `a-${pairId}`, pairId, side: 'a', text: aShort, matched: false, item: it });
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
      toast('Für „Zuordnen“ werden mindestens 2 Karten benötigt.', { type: 'error' });
      return;
    }
    study.mode = nextMode;
    study.index = 0;
    study.queue = study.shuffled ? shuffle(study.originalItems) : study.originalItems.slice();
    study.flipped = false;
    study.showHint = false;
    study.answered = false;
    study.quizData = null;
    study.quizChoice = null;
    study.writeInput = '';
    study.writeResult = null;
    study.done = false;
    if (nextMode === 'match') initMatchRound();
    renderStudyStage();
  }

  async function exitStudy({ skipSavePrompt = false } = {}) {
    if (!study) return;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    if (!study.done && study.reviewed > 0 && !skipSavePrompt) {
      // Save partial progress silently and notify nicely
      commitStudySession(true);
    }
    if (studyClockInterval) {
      clearInterval(studyClockInterval);
      studyClockInterval = null;
    }
    study = null;
    $('#study-overlay').classList.add('hidden');
    if ($('#modal-backdrop').classList.contains('hidden')) {
      document.body.style.overflow = '';
    }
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
    if (partial) {
      toast(`Teilfortschritt gespeichert (${study.reviewed} Karten, ${mins} min).`);
    }
    return mins;
  }

  function finishStudy() {
    if (!study || study.done) return;
    study.done = true;
    const mins = commitStudySession(false);
    study.finalMinutes = mins;
    renderStudyStage();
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
      const goal = state.profile.dailyGoalMinutes || 20;
      const todayMinutes = state.activityLog[localDateKey()]?.minutes || 0;
      const goalPct = Math.min(100, Math.round((todayMinutes / goal) * 100));

      stage.innerHTML = `
        <div class="study-header">
          <button type="button" class="button ghost-button btn-sm" id="study-exit-btn">${icon('x', 17)} Schließen</button>
          <div class="study-header-title"><small>${esc(study.subject)}</small><b>${esc(study.title)}</b></div>
          <span style="width:92px"></span>
        </div>
        <div class="study-body">
          <div class="session-done">
            <div class="session-done-badge ${summary.tone === 'high' ? 'tone-high' : ''}">${icon(summary.accuracy >= 85 && study.reviewed ? 'award' : 'check', 30)}</div>
            <div class="modal-kicker">LERNEINHEIT ABGESCHLOSSEN</div>
            <h2>${esc(summary.headline)}</h2>
            <p>${study.mode === 'match'
              ? `Alle Paare in ${study.match?.attempts || 0} Versuchen zugeordnet.`
              : `Du hast ${study.reviewed} ${study.reviewed === 1 ? 'Karte' : 'Karten'} aktiv wiederholt – deine Serie liegt bei ${streak.current} ${streak.current === 1 ? 'Tag' : 'Tagen'}.`
            }</p>
            <div class="done-metrics">
              <div class="done-metric"><b>${summary.minutes} min</b><small>Lernzeit</small></div>
              <div class="done-metric"><b>${acc}%</b><small>Trefferquote</small></div>
              <div class="done-metric"><b>${streak.current} T.</b><small>Streak</small></div>
            </div>
            <div class="done-goal">
              <div class="done-goal-head"><span>Tagesziel</span><b>${todayMinutes} / ${goal} min</b></div>
              <div class="progress-track"><div class="progress-fill ${todayMinutes >= goal ? 'complete' : ''}" style="width:${goalPct}%"></div></div>
              <small>${todayMinutes >= goal ? 'Tagesziel erreicht – fantastisch!' : summary.message}</small>
            </div>
            <div class="done-actions">
              ${missedList.length ? `<button type="button" class="button secondary-button" id="study-retry-missed">Schwierige üben (${missedList.length})</button>` : ''}
              <button type="button" class="button secondary-button" id="study-restart-btn">${icon('refresh', 15)} Nochmal</button>
              <button type="button" class="button primary-button" id="study-finish-close">Zurück zum Lernraum →</button>
            </div>
          </div>
        </div>
      `;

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
          title: `${study.title} · Wiederholung`,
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
          <button type="button" class="study-timer-badge" id="study-pause-btn" title="${study.paused ? 'Fortsetzen' : 'Timer pausieren'}">
            ${icon(study.paused ? 'play' : 'clock', 14)}
            <span id="study-timer-val">${formatMMSS(study.elapsedSec)}</span>
          </button>
        </div>
      </div>

      <div class="study-progress-bar">
        <div class="progress-track"><div class="progress-fill" style="width:${progressPct.toFixed(1)}%"></div></div>
        <span>${study.mode === 'match' ? `${study.match.matchedPairs} / ${study.match.totalPairs} Paare` : `${Math.min(study.index + 1, totalCount)} / ${totalCount}`}</span>
      </div>

      <div class="study-toolbar">
        <div class="study-mode-switcher" role="tablist" aria-label="Lernmodus wechseln">
          <button type="button" class="study-mode-btn ${study.mode === 'cards' ? 'active' : ''}" data-sm="cards">Karteikarten</button>
          <button type="button" class="study-mode-btn ${study.mode === 'quiz' ? 'active' : ''}" data-sm="quiz">Quiz</button>
          <button type="button" class="study-mode-btn ${study.mode === 'write' ? 'active' : ''}" data-sm="write">Schreiben</button>
          <button type="button" class="study-mode-btn ${study.mode === 'match' ? 'active' : ''}" data-sm="match" ${study.originalItems.length < 2 ? 'disabled' : ''}>Zuordnen</button>
        </div>
        <div class="study-tool-buttons">
          ${study.mode === 'cards' ? `
            <button type="button" class="tool-chip" id="study-undo-btn" ${study.undoStack.length === 0 ? 'disabled' : ''} title="Letzte Bewertung rückgängig (Z)">
              ${icon('undo', 14)}<span>Zurück</span>
            </button>
            <button type="button" class="tool-chip ${study.reversed ? 'active' : ''}" id="study-swap-btn" title="Richtung tauschen (Antwort → Frage)">
              ${icon('swap', 14)}<span>${study.reversed ? 'A → F' : 'F → A'}</span>
            </button>
          ` : ''}
          ${study.mode !== 'match' ? `
            <button type="button" class="tool-chip ${study.shuffled ? 'active' : ''}" id="study-shuffle-btn" title="Karten mischen">
              ${icon('shuffle', 14)}<span>Mischen</span>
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
            <span>Tippe eine Frage und die passende Antwort an · Versuche: <strong>${study.match.attempts}</strong></span>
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

      if (study.mode === 'cards') {
        const frontText = study.reversed ? card.a : card.q;
        const backText = study.reversed ? card.q : card.a;
        const intervals = previewIntervals(card);
        bodyHtml = `
          <div class="study-body">
            <div class="flashcard-scene ${study.flipped ? 'is-flipped' : ''}" id="flashcard-scene" tabindex="0" role="button" aria-label="Karte umdrehen">
              <div class="flashcard-inner">
                <div class="flashcard-face flashcard-front">
                  <div class="fc-top">
                    <span class="fc-side-tag">${study.reversed ? 'Antwort' : 'Frage'}${study.primarySetId ? '' : ` · ${esc(set.subject)}`}</span>
                    <div class="fc-actions">
                      ${card.hint ? `<button type="button" class="icon-button subtle-icon-btn" data-fc-hint title="Hinweis anzeigen (H)" aria-label="Hinweis anzeigen">${icon('lightbulb', 16)}</button>` : ''}
                      <button type="button" class="icon-button subtle-icon-btn" data-fc-speak="front" title="Vorlesen" aria-label="Vorlesen">${icon('volume', 16)}</button>
                      <button type="button" class="icon-button subtle-icon-btn" data-fc-star title="Markieren (S)" aria-label="Karte markieren" style="${card.starred ? 'color:var(--warning)' : ''}">${icon(card.starred ? 'flagFilled' : 'flag', 16)}</button>
                    </div>
                  </div>
                  <div class="fc-main">
                    <p>${esc(frontText)}</p>
                    ${study.showHint && card.hint ? `<div class="fc-hint-banner">Hinweis: ${esc(card.hint)}</div>` : ''}
                  </div>
                  <div class="fc-bottom">Antippen oder Leertaste zum Umdrehen</div>
                </div>

                <div class="flashcard-face flashcard-back">
                  <div class="fc-top">
                    <span class="fc-side-tag">${study.reversed ? 'Frage' : 'Antwort'}</span>
                    <div class="fc-actions">
                      <button type="button" class="icon-button subtle-icon-btn" data-fc-speak="back" title="Vorlesen" aria-label="Antwort vorlesen">${icon('volume', 16)}</button>
                      <button type="button" class="icon-button subtle-icon-btn" data-fc-star title="Markieren (S)" aria-label="Karte markieren" style="${card.starred ? 'color:var(--warning)' : ''}">${icon(card.starred ? 'flagFilled' : 'flag', 16)}</button>
                    </div>
                  </div>
                  <div class="fc-main">
                    <p>${esc(backText)}</p>
                  </div>
                  <div class="fc-bottom">Wie sicher war deine Antwort?</div>
                </div>
              </div>
            </div>

            <div id="study-fc-controls">
              ${study.flipped ? `
                <div class="srs-rating-grid">
                  <button type="button" class="srs-btn srs-again" data-rate="again"><b>Nochmal</b><small>${intervals.again}</small><kbd>1</kbd></button>
                  <button type="button" class="srs-btn srs-hard" data-rate="hard"><b>Schwer</b><small>${intervals.hard}</small><kbd>2</kbd></button>
                  <button type="button" class="srs-btn srs-good" data-rate="good"><b>Gut</b><small>${intervals.good}</small><kbd>3</kbd></button>
                  <button type="button" class="srs-btn srs-easy" data-rate="easy"><b>Leicht</b><small>${intervals.easy}</small><kbd>4</kbd></button>
                </div>
              ` : `
                <div class="flip-cta-wrap">
                  <button type="button" class="button primary-button" id="study-flip-btn">Antwort anzeigen</button>
                </div>
              `}
            </div>

            <div class="shortcut-strip">
              <span><kbd>Leertaste</kbd> Umdrehen</span>
              <span><kbd>1</kbd>–<kbd>4</kbd> Bewerten</span>
              ${card.hint ? `<span><kbd>H</kbd> Hinweis</span>` : ''}
              <span><kbd>S</kbd> Markieren</span>
              <span><kbd>Z</kbd> Rückgängig</span>
            </div>
          </div>
        `;
      } else if (study.mode === 'quiz') {
        if (!study.quizData) {
          study.quizData = buildQuizQuestion(card, set, state.sets);
        }
        const qd = study.quizData;
        const isCorrect = study.answered && study.quizChoice === qd.correctIndex;
        bodyHtml = `
          <div class="study-body">
            <div class="study-card-panel">
              <div class="fc-top">
                <span class="fc-side-tag">Multiple Choice · ${esc(set.subject)}</span>
                <div class="fc-actions">
                  ${card.hint && !study.answered ? `<button type="button" class="icon-button subtle-icon-btn" data-fc-hint title="Hinweis">${icon('lightbulb', 16)}</button>` : ''}
                  <button type="button" class="icon-button subtle-icon-btn" data-fc-star title="Markieren" style="${card.starred ? 'color:var(--warning)' : ''}">${icon(card.starred ? 'flagFilled' : 'flag', 16)}</button>
                </div>
              </div>
              <p class="quiz-question">${esc(card.q)}</p>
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
                  <strong>${isCorrect ? 'Richtig beantwortet!' : 'Noch nicht ganz richtig.'}</strong>
                  ${esc(card.a)}
                </div>
              ` : ''}

              <div class="study-footer-bar">
                <span style="font-size:12.5px;color:var(--muted)">Score: <b>${study.correct}/${study.reviewed}</b></span>
                ${study.answered ? `
                  <button type="button" class="button primary-button" id="study-next-btn">
                    ${study.index === study.queue.length - 1 ? 'Ergebnis ansehen' : 'Nächste Frage'} →
                  </button>
                ` : ''}
              </div>
            </div>
            <div class="shortcut-strip">
              <span><kbd>1</kbd>–<kbd>4</kbd> Antwort wählen</span>
              <span><kbd>↵</kbd> Weiter</span>
            </div>
          </div>
        `;
      } else if (study.mode === 'write') {
        const res = study.writeResult;
        bodyHtml = `
          <div class="study-body">
            <div class="study-card-panel">
              <div class="fc-top">
                <span class="fc-side-tag">Schreibmodus · ${esc(set.subject)}</span>
                <div class="fc-actions">
                  ${card.hint && !study.answered ? `<button type="button" class="icon-button subtle-icon-btn" data-fc-hint title="Hinweis">${icon('lightbulb', 16)}</button>` : ''}
                  <button type="button" class="icon-button subtle-icon-btn" data-fc-star title="Markieren" style="${card.starred ? 'color:var(--warning)' : ''}">${icon(card.starred ? 'flagFilled' : 'flag', 16)}</button>
                </div>
              </div>
              <p class="quiz-question">${esc(card.q)}</p>
              ${study.showHint && card.hint && !study.answered ? `<div class="fc-hint-banner" style="margin:-10px 0 16px">Hinweis: ${esc(card.hint)}</div>` : ''}

              <form class="write-form" id="write-answer-form">
                <textarea class="write-input" id="write-answer-input" placeholder="Tippe deine Antwort oder die wichtigsten Schlüsselbegriffe …" ${study.answered ? 'readonly' : ''}>${esc(study.writeInput)}</textarea>
                ${!study.answered ? `
                  <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap">
                    <button type="button" class="button ghost-button btn-sm" id="write-skip-btn">Lösung anzeigen</button>
                    <button type="submit" class="button primary-button">Antwort prüfen →</button>
                  </div>
                ` : ''}
              </form>

              ${study.answered && res ? `
                <div class="feedback-banner ${res.status === 'exact' ? 'ok' : res.status === 'close' ? 'close' : 'bad'}">
                  <strong>${res.status === 'exact' ? 'Treffer! Sehr gut gewusst.' : res.status === 'close' ? 'Fast richtig – prüfe die Musterantwort.' : 'Vergleiche mit der Musterantwort:'}</strong>
                  ${esc(card.a)}
                </div>
                <div class="study-footer-bar">
                  ${res.status !== 'exact' ? `<button type="button" class="button secondary-button btn-sm" id="write-override-ok">Trotzdem als richtig werten ✓</button>` : `<span style="font-size:12.5px;color:var(--success);font-weight:600">✓ Als gewusst gespeichert</span>`}
                  <button type="button" class="button primary-button" id="study-next-btn">
                    ${study.index === study.queue.length - 1 ? 'Ergebnis ansehen' : 'Nächste Karte'} →
                  </button>
                </div>
              ` : ''}
            </div>
            <div class="shortcut-strip">
              <span><kbd>↵</kbd> Prüfen / Weiter (Umschalt+↵ für Zeilenumbruch)</span>
            </div>
          </div>
        `;
      }
    }

    stage.innerHTML = headerHtml + bodyHtml;
    bindStudyStageHandlers();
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
      toast(study.shuffled ? 'Verbleibende Karten gemischt.' : 'Mischen deaktiviert.');
    });

    $('#study-swap-btn')?.addEventListener('click', () => {
      if (!study) return;
      study.reversed = !study.reversed;
      study.flipped = false;
      renderStudyStage();
    });

    $('#study-undo-btn')?.addEventListener('click', undoLastFlashcardRating);
    $('#study-new-match')?.addEventListener('click', () => { initMatchRound(); renderStudyStage(); });

    const currentItem = study?.queue?.[study.index];
    const resolved = getStudyCard(currentItem);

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
          ? (study.reversed ? resolved.card.a : resolved.card.q)
          : (study.reversed ? resolved.card.q : resolved.card.a);
        speakText(text, resolved.set.subject);
      })
    );

    if (study.mode === 'cards') {
      const scene = $('#flashcard-scene');
      scene?.addEventListener('click', (e) => {
        // <button> clicks are handled by their own listeners – this prevents double flips.
        if (e.target.closest('button')) return;
        flipCurrentCard();
      });
      $('#study-flip-btn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        flipCurrentCard();
      });
      $$('[data-rate]').forEach((b) => b.addEventListener('click', () => rateFlashcard(b.dataset.rate)));
    } else if (study.mode === 'quiz') {
      const firstOpt = $('[data-quiz-choice]');
      if (firstOpt) firstOpt.focus({ preventScroll: true });
      $$('[data-quiz-choice]').forEach((b) => b.addEventListener('click', () => submitQuizChoice(Number(b.dataset.quizChoice))));
      $('#study-next-btn')?.addEventListener('click', advanceStudy);
    } else if (study.mode === 'write') {
      const input = $('#write-answer-input');
      if (input && !study.answered) {
        input.focus();
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            submitWrittenAnswer(input.value);
          }
        });
      }
      $('#write-answer-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        submitWrittenAnswer($('#write-answer-input').value);
      });
      $('#write-skip-btn')?.addEventListener('click', () => submitWrittenAnswer('', true));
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
      const intervals = previewIntervals(resolved.card);
      controls.innerHTML = study.flipped
        ? `<div class="srs-rating-grid">
             <button type="button" class="srs-btn srs-again" data-rate="again"><b>Nochmal</b><small>${intervals.again}</small><kbd>1</kbd></button>
             <button type="button" class="srs-btn srs-hard" data-rate="hard"><b>Schwer</b><small>${intervals.hard}</small><kbd>2</kbd></button>
             <button type="button" class="srs-btn srs-good" data-rate="good"><b>Gut</b><small>${intervals.good}</small><kbd>3</kbd></button>
             <button type="button" class="srs-btn srs-easy" data-rate="easy"><b>Leicht</b><small>${intervals.easy}</small><kbd>4</kbd></button>
           </div>`
        : `<div class="flip-cta-wrap">
             <button type="button" class="button primary-button" id="study-flip-btn">Antwort anzeigen</button>
           </div>`;
      $('#study-flip-btn')?.addEventListener('click', flipCurrentCard);
      $$('[data-rate]', controls).forEach((b) => b.addEventListener('click', () => rateFlashcard(b.dataset.rate)));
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
    const updated = scheduleCard(resolved.card, rating);
    Object.assign(resolved.card, updated);

    const key = `${item.setId}::${item.cardId}`;
    let requeuedAt = null;
    if (rating === 'again') {
      study.missedKeys.add(key);
      // Re-insert card 2–3 cards later so user actively re-tests it before finishing
      const insertAt = Math.min(study.queue.length, study.index + 3);
      study.queue.splice(insertAt, 0, { ...item });
      requeuedAt = insertAt;
    } else {
      study.correct += 1;
    }
    study.reviewed += 1;

    study.undoStack.push({
      index: study.index,
      item,
      prevCard,
      rating,
      requeuedAt
    });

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
    if (last.requeuedAt !== null) {
      study.queue.splice(last.requeuedAt, 1);
    } else {
      study.correct = Math.max(0, study.correct - 1);
    }
    study.reviewed = Math.max(0, study.reviewed - 1);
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
    study.answered = false;
    study.flipped = false;
    study.showHint = false;
    study.quizData = null;
    study.quizChoice = null;
    study.writeInput = '';
    study.writeResult = null;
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
      if (m.matchedPairs >= m.totalPairs) {
        setTimeout(() => finishStudy(), 260);
      }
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

  // ---- Command Palette (Cmd/Ctrl + K) ----

  function openPalette() {
    palettePreviousFocus = document.activeElement;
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

    // Actions
    const actions = [
      { group: 'Aktionen', icon: 'plus', title: 'Neues Lernset erstellen', sub: 'Aus Text, manuell oder CSV', run: () => openCreateSetModal() },
      { group: 'Aktionen', icon: 'zap', title: 'Schnellwiederholung starten', sub: 'Gemischte fällige Karten (10 Karten)', run: () => startMixedQuickReview('cards') },
      { group: 'Aktionen', icon: 'flag', title: 'Schwierige Karten üben', sub: 'Markierte und oft vergessene Karten', run: () => startWeakCardsReview() },
      { group: 'Aktionen', icon: resolvedTheme() === 'dark' ? 'sun' : 'moon', title: 'Erscheinungsbild wechseln', sub: `${themeCycleLabel(state.profile.theme || 'light')} aktiv`, run: toggleThemeQuick },
      { group: 'Aktionen', icon: 'calendar', title: 'Aufgabe hinzufügen', sub: 'Neuen Lernblock im Wochenplan anlegen', run: () => openAddTaskModal() },
      { group: 'Aktionen', icon: 'award', title: 'Prüfung eintragen', sub: 'Countdown und Tagestempo berechnen', run: () => openAddExamModal() },
      { group: 'Aktionen', icon: 'upload', title: 'Backup importieren', sub: 'JSON-Backup oder einzelnes Lernset laden', run: () => $('#global-backup-input').click() },
      { group: 'Aktionen', icon: 'download', title: 'Backup exportieren', sub: 'Alle Daten als JSON sichern', run: exportFullBackup },
      { group: 'Aktionen', icon: 'shield', title: 'Speicher & Privatsphäre', sub: 'Speicherplatz und Datenschutz ansehen', run: openPrivacyModal },
      { group: 'Navigation', icon: 'home', title: 'Übersicht', sub: 'Dashboard öffnen', run: () => goPage('home') },
      { group: 'Navigation', icon: 'layers', title: 'Meine Lernsets', sub: `${state.sets.length} Sets in der Bibliothek`, run: () => goPage('library') },
      { group: 'Navigation', icon: 'calendar', title: 'Lernplan', sub: 'Aufgaben, Vorschau & Prüfungen', run: () => goPage('plan') },
      { group: 'Navigation', icon: 'chart', title: 'Lernfortschritt', sub: 'Statistiken & Heatmap', run: () => goPage('progress') }
    ];

    // Shortcuts are shown as a read-only reference section (always available for “?” and empty query)
    const shortcuts = [
      { group: 'Tastenkürzel', icon: 'keyboard', title: 'Strg/⌘ + K', sub: 'Schnellsuche & Befehle öffnen' },
      { group: 'Tastenkürzel', icon: 'keyboard', title: 'Leertaste / Enter', sub: 'Karteikarte umdrehen (Lernmodus)' },
      { group: 'Tastenkürzel', icon: 'keyboard', title: '1 – 4', sub: 'Karte bewerten bzw. Quiz-Antwort wählen' },
      { group: 'Tastenkürzel', icon: 'keyboard', title: 'H / S / Z', sub: 'Hinweis · Markieren · Rückgängig' },
      { group: 'Tastenkürzel', icon: 'keyboard', title: 'Strg + S', sub: 'JSON-Backup exportieren' },
      { group: 'Tastenkürzel', icon: 'keyboard', title: 'Strg + ⇧ + C', sub: 'Aktuelle Karte in die Zwischenablage kopieren' },
      { group: 'Tastenkürzel', icon: 'keyboard', title: '/', sub: 'Suche in der Bibliothek fokussieren' },
      { group: 'Tastenkürzel', icon: 'keyboard', title: 'Esc', sub: 'Dialog, Palette oder Lernmodus schließen' }
    ];

    // Matching individual cards when searching
    if (q.length >= 2) {
      let cardHits = 0;
      for (const s of state.sets) {
        for (const c of s.cards) {
          if (matchesSearch(query, [c.q, c.a])) {
            items.push({
              group: 'Karten',
              icon: 'fileText',
              title: c.q,
              sub: `${s.title} · ${c.a.slice(0, 75)}`,
              run: () => {
                detailSearchTerm = query.trim();
                goPage('detail', { setId: s.id });
              }
            });
            cardHits += 1;
            if (cardHits >= 6) break;
          }
        }
        if (cardHits >= 6) break;
      }
    }

    // Sets first so they can never be pushed out by many action rows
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

    for (const a of actions) {
      if (!q || matchesSearch(query, [a.title, a.sub])) {
        items.push(a);
      }
    }

    // Only add reference rows when they match – keeps result lists fast and focused
    for (const sc of shortcuts) {
      if (matchesSearch(query, [sc.title, sc.sub])) items.push(sc);
    }

    // Shortcut/short-read reference rows go last so they never crowd out real results
    const dedupe = new Map();
    for (const it of items) {
      if (!dedupe.has(it.group + '|' + it.title)) dedupe.set(it.group + '|' + it.title, it);
    }
    const merged = [...dedupe.values()];
    const refs = merged.filter((it) => typeof it.run !== 'function');
    const runnable = merged.filter((it) => typeof it.run === 'function');
    // Capacities keep the list scrollable but never drop all shortcut hints
    paletteItems = [...runnable.slice(0, 16), ...refs.slice(0, 8)];
    paletteIndex = Math.min(paletteIndex, Math.max(0, paletteItems.length - 1));

    const box = $('#palette-results');
    if (!paletteItems.length) {
      box.innerHTML = `<div class="notif-empty">Keine Treffer für „${esc(query)}“.</div>`;
      return;
    }

    let lastGroup = '';
    box.innerHTML = paletteItems
      .map((it, idx) => {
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
      })
      .join('');
    const activeEl = box.querySelector('.palette-item.active');
    activeEl?.scrollIntoView({ block: 'nearest' });
    // Keep the keyboard focus on the input, but expose the active row via aria-activedescendant
    const inp = $('#palette-input');
    if (inp && activeEl) {
      if (!activeEl.id) activeEl.id = `pal-opt-${paletteIndex}`;
      inp.setAttribute('aria-activedescendant', activeEl.id);
    }
  }

  function runPaletteItem(idx) {
    const it = paletteItems[idx];
    if (!it) return;
    if (typeof it.run !== 'function') return; // reference rows are informational only
    closePalette();
    it.run();
  }

  // ---- Render All ----

  function renderAll() {
    renderProfileBadges();
    renderSubjects();
    renderNotificationsBadge();
    renderFocusTimerUI();
    if (currentPage === 'home') renderHome();
    if (currentPage === 'library') renderLibrary();
    if (currentPage === 'detail') renderDetail();
    if (currentPage === 'plan') renderPlan();
    if (currentPage === 'progress') renderProgress();
  }

  // ---- Global Event Delegation (Single Clean Listener!) ----

  function bindEvents() {
    // OS-appropriate shortcut badge
    const isMac = /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent || '');
    const kbd = $('#search-shortcut-kbd');
    if (kbd) kbd.textContent = isMac ? '⌘K' : 'Strg+K';

    // System theme live listener
    window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
      if (state.profile.theme === 'system') applyTheme();
    });

    document.addEventListener('click', async (e) => {
      const target = e.target;

      // Close notifications popover when clicking outside
      if (!target.closest('.popover-anchor') && !$('#notifications-popover').classList.contains('hidden')) {
        closeNotifications();
      }

      // Click outside the command palette closes it (the backdrop check alone misses clicks in the page)
      if (!$('#palette-backdrop').classList.contains('hidden')) {
        if (!target.closest('#palette')) {
          closePalette();
        } else if (!target.closest('[data-pal-idx]')) {
          return; // clicks inside the palette (input area) are handled by their own listeners
        }
      }

      // Close modal buttons
      if (target.closest('[data-close]')) {
        closeModal();
        return;
      }

      // Navigation (page / go)
      const pageBtn = target.closest('[data-page], [data-go]');
      if (pageBtn) {
        e.preventDefault();
        goPage(pageBtn.dataset.page || pageBtn.dataset.go);
        return;
      }

      // Sidebar subject filter
      const subBtn = target.closest('[data-subject]');
      if (subBtn) {
        activeSubject = activeSubject === subBtn.dataset.subject && currentPage === 'library' ? null : subBtn.dataset.subject;
        activeFilter = 'Alle';
        goPage('library', { resetSubject: false });
        return;
      }

      // Favorite toggle
      const favBtn = target.closest('[data-favorite]');
      if (favBtn) {
        e.stopPropagation();
        const s = getSet(favBtn.dataset.favorite);
        if (s) {
          s.favorite = !s.favorite;
          save();
          renderAll();
        }
        return;
      }

      // Quick study launch on set cards / plan
      const studyBtn = target.closest('[data-study]');
      if (studyBtn) {
        e.stopPropagation();
        startStudy(
          studyBtn.dataset.study,
          studyBtn.dataset.studyMode || 'cards',
          studyBtn.dataset.studyScope || 'all'
        );
        return;
      }

      // Open set detail view
      const openSetEl = target.closest('[data-open-set]');
      if (openSetEl) {
        goPage('detail', { setId: openSetEl.dataset.openSet });
        return;
      }

      // Create new set buttons
      if (target.closest('[data-new], #new-set, #library-new, #empty-create, #hero-upload')) {
        openCreateSetModal('text');
        return;
      }

      // Quick review triggers
      if (target.closest('#quick-review, #hero-quick-start, #plan-mixed-review, #progress-quick-study')) {
        startMixedQuickReview('cards');
        return;
      }

      // Home focus timer jump
      if (target.closest('#home-focus-btn, #topbar-timer-pill')) {
        if (currentPage !== 'home') goPage('home');
        setTimeout(() => $('#focus-widget')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
        return;
      }

      // Focus timer controls
      const presetBtn = target.closest('[data-focus-preset]');
      if (presetBtn) {
        setFocusPreset(Number(presetBtn.dataset.focusPreset));
        return;
      }
      if (target.closest('#focus-toggle')) { toggleFocusTimer(); return; }
      if (target.closest('#focus-reset')) { setFocusPreset(focusTimer.presetMinutes); return; }

      // Quote refresh
      if (target.closest('#next-quote-btn')) {
        state.quoteIndex = (state.quoteIndex + 1) % starterData.QUOTES.length;
        save();
        renderHome();
        return;
      }

      // Goal edit
      if (target.closest('#edit-goal-btn')) { openGoalModal(); return; }

      // Shortcut overview opens the command palette
      if (target.closest('#quick-help')) { openPalette(); return; }

      // Library filter tabs
      const filterTab = target.closest('[data-filter]');
      if (filterTab) {
        activeFilter = filterTab.dataset.filter;
        renderLibrary();
        return;
      }

      // Library view toggle
      const viewBtn = target.closest('[data-view]');
      if (viewBtn) {
        state.viewMode = viewBtn.dataset.view;
        save();
        renderLibrary();
        return;
      }

      // Library clear chips & reset
      if (target.closest('#clear-subject-chip')) { activeSubject = null; renderSubjects(); updateBreadcrumbs(); renderLibrary(); return; }
      if (target.closest('#clear-term-chip, #clear-library-search')) { librarySearchTerm = ''; renderLibrary(); return; }
      if (target.closest('#reset-filters-btn')) { activeSubject = null; activeFilter = 'Alle'; librarySearchTerm = ''; renderSubjects(); updateBreadcrumbs(); renderLibrary(); return; }
      if (target.closest('#import-backup-quick')) { $('#global-backup-input').click(); return; }

      // Detail view interactions
      const dTab = target.closest('[data-detail-tab]');
      if (dTab) { activeDetailTab = dTab.dataset.detailTab; renderDetail(); return; }

      const dScope = target.closest('[data-detail-scope]');
      if (dScope) { activeDetailScope = dScope.dataset.detailScope; renderDetail(); return; }

      const dLaunch = target.closest('[data-launch-mode]');
      if (dLaunch && activeSetId) { startStudy(activeSetId, dLaunch.dataset.launchMode, activeDetailScope); return; }

      if (target.closest('#edit-set-meta-btn, #edit-set-meta-inline') && activeSetId) { openEditSetMetaModal(activeSetId); return; }
      if (target.closest('#detail-add-card, #detail-add-card-empty') && activeSetId) { openCardEditorModal(activeSetId); return; }
      if (target.closest('#toggle-hide-answers')) { detailHideAnswers = !detailHideAnswers; renderDetail(); return; }

      const peek = target.closest('[data-peek-answer]');
      if (peek && detailHideAnswers) { peek.classList.toggle('blurred'); return; }

      const speakBtn = target.closest('[data-speak-text]');
      if (speakBtn) { speakText(speakBtn.dataset.speakText, speakBtn.dataset.speakSubject || ''); return; }

      const starCard = target.closest('[data-star-card]');
      if (starCard && activeSetId) {
        const s = getSet(activeSetId);
        const c = s?.cards.find((x) => x.id === starCard.dataset.starCard);
        if (c) { c.starred = !c.starred; save(); renderDetail(); }
        return;
      }

      const editCard = target.closest('[data-edit-card]');
      if (editCard && activeSetId) { openCardEditorModal(activeSetId, editCard.dataset.editCard); return; }

      const delCard = target.closest('[data-delete-card]');
      if (delCard && activeSetId) {
        const s = getSet(activeSetId);
        if (!s) return;
        const idx = s.cards.findIndex((x) => x.id === delCard.dataset.deleteCard);
        if (idx === -1) return;
        const [removed] = s.cards.splice(idx, 1);
        save();
        renderDetail();
        toast('Karte gelöscht.', {
          undo: () => {
            s.cards.splice(idx, 0, removed);
            save();
            renderAll();
          }
        });
        return;
      }

      if (target.closest('#print-sheet-btn, #print-sheet-btn-2')) { window.print(); return; }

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
          message: `Alle ${s.cards.length} Karten in „${s.title}“ werden wieder auf „Neu“ gesetzt.`,
          confirmLabel: 'Zurücksetzen',
          danger: true
        });
        if (!ok) return;
        s.cards = s.cards.map((c) => createCard({ id: c.id, q: c.q, a: c.a, hint: c.hint, options: c.options, correctAnswer: c.correctAnswer, starred: c.starred }));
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
          message: 'Das Lernset und alle enthaltenen Karteikarten werden dauerhaft von diesem Gerät entfernt.',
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
        state.tasks.forEach((t) => { if (t.setId === s.id) t.setId = null; });
        state.exams.forEach((ex) => { if (ex.setId === s.id) ex.setId = null; });
        activeSetId = null;
        save();
        renderAll();
        goPage('library');
        toast(`„${s.title}“ gelöscht.`, {
          undo: () => {
            state.sets.splice(clamp(removedIndex, 0, state.sets.length), 0, removedSet);
            state.tasks.forEach((t) => { if (unlinkedTasks.includes(t.id)) t.setId = removedSet.id; });
            state.exams.forEach((ex) => { if (unlinkedExams.includes(ex.id)) ex.setId = removedSet.id; });
            save();
            renderAll();
            toast('Lernset wiederhergestellt.', { type: 'success' });
          }
        });
        return;
      }

      // Plan page interactions
      if (target.closest('#add-task-btn, #add-task-inline')) { openAddTaskModal(); return; }
      if (target.closest('#add-exam-btn')) { openAddExamModal(); return; }

      if (target.closest('#auto-plan-btn')) {
        const todayKey = localDateKey();
        const dueSets = state.sets
          .map((s) => ({ s, stats: computeSetStats(s, todayKey) }))
          .filter((x) => x.stats.due > 0)
          .sort((a, b) => b.stats.due - a.stats.due);
        let added = 0;
        for (const { s, stats } of dueSets) {
          if (state.tasks.some((t) => !t.done && t.setId === s.id)) continue;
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
          added += 1;
          if (added >= 3) break;
        }
        save();
        renderSubjects();
        renderPlan();
        toast(added > 0 ? `${added} Aufgabe${added === 1 ? '' : 'n'} vorgeschlagen.` : 'Alle fälligen Lernsets stehen bereits auf deinem Plan.');
        return;
      }

      const toggleTaskBtn = target.closest('[data-toggle-task]');
      if (toggleTaskBtn) {
        const t = state.tasks.find((x) => x.id === toggleTaskBtn.dataset.toggleTask);
        if (t) {
          t.done = !t.done;
          save();
          renderSubjects();
          if (currentPage === 'home') renderHome();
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
          renderSubjects();
          renderPlan();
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

      // Sidebar & Topbar buttons
      if (target.closest('#add-subject')) { openAddSubjectModal(); return; }
      if (target.closest('#manage-subjects')) { openManageSubjectsModal(); return; }
      if (target.closest('#privacy-info')) { openPrivacyModal(); return; }
      if (target.closest('#profile-button, #top-avatar-button')) { openProfileModal(); return; }
      if (target.closest('#theme-toggle')) { toggleThemeQuick(); return; }
      if (target.closest('#command-trigger')) { openPalette(); return; }
      if (target.closest('#notification-button')) { toggleNotifications(); return; }
      if (target.closest('#mobile-menu')) { setMobileSidebar(!$('#sidebar').classList.contains('mobile-open')); return; }
      if (target.closest('#mobile-close-sidebar, #sidebar-backdrop')) { setMobileSidebar(false); return; }

      // Notifications popover actions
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

      // Command palette item click
      const palItem = target.closest('[data-pal-idx]');
      if (palItem) {
        runPaletteItem(Number(palItem.dataset.palIdx));
      }
    });

    // Direct inputs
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
    });
    $('#sort-select').addEventListener('change', renderLibrary);
    $('#progress-period').addEventListener('change', (e) => {
      progressPeriod = e.target.value;
      renderProgress();
    });
    $('#mastery-subject-filter').addEventListener('change', (e) => {
      masterySubject = e.target.value;
      renderProgress();
    });
    $('#global-backup-input').addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      e.target.value = '';
      handleBackupFile(f);
    });

    // Keyboard shortcuts & focus trapping
    document.addEventListener('keydown', (e) => {
      const paletteOpen = !$('#palette-backdrop').classList.contains('hidden');
      const modalOpen = !$('#modal-backdrop').classList.contains('hidden');
      const studyOpen = !$('#study-overlay').classList.contains('hidden');

      // Cmd/Ctrl + K
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (paletteOpen) closePalette();
        else if (!studyOpen) openPalette();
        return;
      }

      // Cmd/Ctrl + S exports a backup instead of opening "save website"
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        exportFullBackup();
        return;
      }

      // Cmd/Ctrl + Shift + C copies the current card to the clipboard
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'c' && studyOpen && study && study.mode === 'cards') {
        const pair = getStudyCard(study.queue[study.index]);
        if (pair) {
          e.preventDefault();
          copyText(`${pair.card.q}\n\n${pair.card.a}`, 'Karte kopiert.');
        }
        return;
      }

      // Cmd/Ctrl + Enter submits any open form or study input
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
        if (e.key === 'Escape') { e.preventDefault(); closePalette(); return; }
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
          return;
        }
        return;
      }

      if (modalOpen) {
        // Submitting a form with Ctrl/Cmd+Enter should work in every dialog
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          const form = $('#modal form');
          const submitBtn = form?.querySelector('[formaction], [type="submit"]');
          if (submitBtn) {
            e.preventDefault();
            submitBtn.click();
            return;
          }
        }
        if (e.key === 'Escape') { e.preventDefault(); closeModal(); return; }
        if (e.key === 'Tab') {
          const focusable = $$(
            '#modal button:not([disabled]), #modal input:not([disabled]):not([type="hidden"]), #modal select:not([disabled]), #modal textarea:not([disabled]), #modal summary, #modal [tabindex]:not([tabindex="-1"])'
          ).filter((el) => el.offsetParent !== null);
          if (focusable.length) {
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
          }
        }
        return;
      }

      if (studyOpen && study) {
        if (e.key === 'Escape') { e.preventDefault(); exitStudy(); return; }
        if (e.key === 'Tab') {
          const focusable = $$(
            '#study-overlay button:not([disabled]), #study-overlay input:not([disabled]), #study-overlay textarea:not([disabled]), #study-overlay [tabindex]:not([tabindex="-1"])'
          ).filter((el) => el.offsetParent !== null);
          if (focusable.length) {
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
          }
        }
        const inField =
          /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '') ||
          Boolean(document.activeElement?.isContentEditable);
        if (study.done) return;

        if (study.mode === 'cards' && !inField) {
          if (e.key === ' ' || (e.key === 'Enter' && !document.activeElement?.closest('button'))) {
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
        } else if (study.mode === 'quiz' && !inField) {
          if (e.key.toLowerCase() === 'h') {
            study.showHint = !study.showHint;
            renderStudyStage();
            return;
          }
          if (e.key.toLowerCase() === 's') {
            const pair = getStudyCard(study.queue[study.index]);
            if (pair) { pair.card.starred = !pair.card.starred; save(); renderStudyStage(); }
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
            return;
          }
        } else if (study.mode === 'write' && study.answered && e.key === 'Enter') {
          e.preventDefault();
          advanceStudy();
          return;
        }
        return;
      }

      // Close mobile drawer or notifications on Escape
      if (e.key === 'Escape') {
        closeNotifications();
        setMobileSidebar(false);
        if (!$('#palette-backdrop').classList.contains('hidden')) closePalette();
        return;
      }

      // "?" opens the command palette with all shortcuts & actions
      if (e.key === '?' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) {
        e.preventDefault();
        openPalette();
        return;
      }

      // "/" jumps into the library search on the library page
      if (e.key === '/' && currentPage === 'library' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) {
        e.preventDefault();
        $('#library-search')?.focus();
        return;
      }

      // Open focused set card with Enter / Space
      if (e.key === 'Enter' || e.key === ' ') {
        const card = e.target.closest?.('.set-card[data-open-set]');
        if (card && e.target === card) {
          e.preventDefault();
          goPage('detail', { setId: card.dataset.openSet });
        }
      }
    });
  }

  // ---- Boot ----

  // Surface unexpected runtime errors instead of failing silently; debounced to avoid toast floods
  let lastRuntimeErrorAt = 0;
  window.addEventListener('error', (event) => {
    const now = Date.now();
    if (now - lastRuntimeErrorAt < 8000) return;
    lastRuntimeErrorAt = now;
    console.error('OpenStudy runtime error:', event.error || event.message);
    toast('Etwas ist schiefgelaufen. Deine Daten sind gespeichert – lade die Seite neu, falls die Ansicht hakt.', {
      type: 'error',
      duration: 6000
    });
  });

  hydrateIcons();
  restoreFocusTimer();
  applyTheme();
  renderAll();
  updateBreadcrumbs();
  bindEvents();

  if (storageBlocked) {
    toast('Lokaler Speicher ist blockiert – Änderungen bleiben nur bis zum Neuladen erhalten.', {
      type: 'error',
      duration: 7000
    });
  } else if (state.profile.reminders !== false) {
    showDailyReminder();
  }
})();
