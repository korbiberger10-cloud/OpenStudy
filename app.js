/* ============================================================
   OpenStudy — App-Logik (Vanilla JS, kein Build-Schritt)
   ------------------------------------------------------------
   Aufbau:
   1) Konstanten & Beispieldaten
   2) Reine Hilfsfunktionen (testbar, ohne DOM)
   3) State laden / migrieren / speichern (localStorage v2, v1-Migration)
   4) Abgeleitete Daten (Fortschritt, Fälligkeit, Streak)
   5) Rendering (Übersicht, Bibliothek, Fortschritt)
   6) Modal-System + alle Dialoge
   7) Lern-Engine (Karteikarten / Quiz / Schreiben, Spaced Repetition)
   8) Events & Initialisierung
   ============================================================ */
(() => {
  'use strict';

  /* ---------- 1) Konstanten & Beispieldaten ---------- */
  const STORE_KEY = 'openstudy.v2';
  const LEGACY_KEY = 'openstudy.v1';
  const DAY_MS = 86400000;
  const PALETTE = ['bio', 'hist', 'eng', 'custom', 'rose', 'amber'];
  const COLOR_ICONS = { bio: '⬡', hist: '◈', eng: '✎', custom: '✳', rose: '✿', amber: '☀' };
  const DEFAULT_SUBJECT_COLORS = { Biologie: 'bio', Geschichte: 'hist', Englisch: 'eng' };
  const QUOTES = [
    'Der beste Zeitpunkt, anzufangen, ist genau jetzt.',
    'Wiederholung ist der Klebstoff des Gedächtnisses.',
    'Kleine Schritte jeden Tag schlagen seltene Großtaten.',
    'Du musst nicht perfekt sein – nur regelmäßig.',
    'Was du heute wiederholst, gehört dir morgen.'
  ];

  const starterSets = [
    {
      id: 'biology', title: 'Zellbiologie', subject: 'Biologie', favorite: true,
      summary: 'Die Zelle ist die kleinste lebende Einheit. Ihre Bestandteile – Membran, Zellkern, Mitochondrien, Ribosomen und Chloroplasten – erfüllen jeweils eigene Aufgaben, etwa Energiegewinnung, Proteinherstellung und Fotosynthese.',
      cards: [
        { q: 'Was ist die kleinste lebende Einheit eines Organismus?', a: 'Die Zelle ist die kleinste lebende Einheit und bildet die grundlegende Baueinheit aller Lebewesen.', options: ['Die Zelle', 'Das Organ', 'Das Gewebe', 'Der Zellkern'] },
        { q: 'Welche Aufgabe hat die Zellmembran?', a: 'Sie grenzt die Zelle nach außen ab und kontrolliert, welche Stoffe hinein- und hinausgelangen.', options: ['Sie produziert Energie', 'Sie kontrolliert den Stoffaustausch', 'Sie speichert die Erbinformation', 'Sie baut Proteine ab'] },
        { q: 'Wo findet die Zellatmung hauptsächlich statt?', a: 'In den Mitochondrien. Dort wird aus Nährstoffen Energie in Form von ATP gewonnen.', options: ['Im Zellkern', 'In den Mitochondrien', 'Im Golgi-Apparat', 'An den Ribosomen'] },
        { q: 'Welche Funktion haben Ribosomen?', a: 'Ribosomen sind die Orte der Proteinbiosynthese: Sie setzen Aminosäuren zu Proteinen zusammen.', options: ['Sie speichern Wasser', 'Sie stellen Proteine her', 'Sie verdauen Abfallstoffe', 'Sie steuern die Zellteilung'] },
        { q: 'Was enthält der Zellkern?', a: 'Der Zellkern enthält den größten Teil der Erbinformation (DNA) und steuert wichtige Zellvorgänge.', options: ['Zellsaft', 'Chlorophyll', 'DNA und Erbinformation', 'Verdauungsenzyme'] },
        { q: 'Was ist die Aufgabe der Chloroplasten?', a: 'Chloroplasten ermöglichen Pflanzenzellen die Fotosynthese. Sie enthalten dafür den grünen Farbstoff Chlorophyll.', options: ['Fotosynthese', 'Zellatmung', 'Proteinherstellung', 'Stofftransport'] },
        { q: 'Was unterscheidet Pflanzenzellen zusätzlich von Tierzellen?', a: 'Pflanzenzellen besitzen eine Zellwand, Chloroplasten und eine große Zentralvakuole.', options: ['Einen Zellkern', 'Eine Zellmembran', 'Zellwand, Chloroplasten und Zentralvakuole', 'Mitochondrien'] },
        { q: 'Was bedeutet semipermeabel?', a: 'Semipermeabel bedeutet halbdurchlässig: Eine Membran lässt bestimmte Stoffe passieren, andere aber nicht.', options: ['Vollständig undurchlässig', 'Halbdurchlässig', 'Nur für Wasser durchlässig', 'Gleichmäßig durchlässig'] }
      ]
    },
    {
      id: 'history', title: 'Die Weimarer Republik', subject: 'Geschichte', favorite: false,
      summary: 'Die Weimarer Republik entstand 1918/19 nach dem Ersten Weltkrieg. Der Versailler Vertrag, die Hyperinflation von 1923 und politische Radikalisierung führten 1933 zu ihrem Ende.',
      cards: [
        { q: 'Wann wurde die Weimarer Republik gegründet?', a: 'Die Weimarer Republik entstand 1918/19 nach dem Ende des Ersten Weltkriegs. Die Verfassung trat am 11. August 1919 in Kraft.', options: ['1914', '1918/19', '1933', '1945'] },
        { q: 'Was regelte der Versailler Vertrag?', a: 'Der Vertrag von Versailles von 1919 beendete formal den Ersten Weltkrieg mit Deutschland. Er beinhaltete Gebietsabtretungen, Abrüstung und Reparationszahlungen.', options: ['Die deutsche Wiedervereinigung', 'Gebietsabtretungen, Abrüstung und Reparationszahlungen', 'Die Gründung der NATO', 'Die Einführung des Euro'] },
        { q: 'Was war die Inflation von 1923?', a: 'Eine Hyperinflation, bei der die Preise extrem stiegen und die Mark rapide an Wert verlor.', options: ['Ein starker Wirtschaftsboom', 'Eine Hyperinflation mit rasendem Wertverlust der Mark', 'Eine Steuerreform', 'Die Einführung einer neuen Verfassung'] },
        { q: 'Wie hieß die Währung ab 1924?', a: 'Die Rentenmark stabilisierte die Währung ab November 1923; 1924 wurde die Reichsmark eingeführt.', options: ['Euro', 'Rentenmark und später Reichsmark', 'D-Mark', 'Goldmark'] },
        { q: 'Wann endete die Weimarer Republik?', a: '1933, als Adolf Hitler zum Reichskanzler ernannt wurde und die Demokratie in eine Diktatur umgewandelt wurde.', options: ['1919', '1929', '1933', '1949'] },
        { q: 'Was war der Reichstag?', a: 'Das vom Volk gewählte Parlament der Weimarer Republik, das Gesetze beschloss.', options: ['Das Verfassungsgericht', 'Das gewählte Parlament', 'Der Amtssitz des Kaisers', 'Die Reichsregierung'] }
      ]
    },
    {
      id: 'english', title: 'English · Travel vocabulary', subject: 'Englisch', favorite: false,
      summary: 'Travel vocabulary: platform, luggage, departure and polite phrases like “Could you tell me how to get to …?” – the essentials for travelling by train and booking a room.',
      cards: [
        { q: 'Wie sagt man „Bahnsteig“ auf Englisch?', a: 'Platform. Beispiel: The train leaves from platform four.', options: ['Station', 'Platform', 'Railway', 'Ticket office'] },
        { q: 'Was bedeutet „to book a room“?', a: 'Ein Zimmer buchen oder reservieren.', options: ['Ein Zimmer reinigen', 'Ein Zimmer buchen', 'Ein Zimmer verlassen', 'Ein Zimmer teilen'] },
        { q: 'Wie fragt man höflich nach dem Weg?', a: '“Could you tell me how to get to …?” bedeutet: Können Sie mir sagen, wie ich zu … komme?', options: ['Where you are?', 'Could you tell me how to get to …?', 'How much does it cost?', 'I would like a room.'] },
        { q: 'Was ist „luggage“?', a: 'Luggage bedeutet Gepäck. Das Wort ist im Englischen normalerweise unzählbar.', options: ['Fahrkarte', 'Gepäck', 'Reisepass', 'Reiseplan'] },
        { q: 'Was bedeutet „departure“?', a: 'Departure heißt Abfahrt oder Abflug. Das Gegenteil ist arrival (Ankunft).', options: ['Ankunft', 'Abfahrt oder Abflug', 'Verspätung', 'Zwischenstopp'] }
      ]
    }
  ];

  const stopWords = new Set('aber alle allem allen aller alles als also am an andere auch auf aus bei beiden beim bereits bin bis bisher bist da dadurch daher darum das dass davon dazu dein deine dem den denn der des deshalb die dies diese diesen dieser dieses doch dort du durch ein eine einem einen einer eines einige er es etwas für gegen gewesen hat hatte haben hier hin hinter ich im in ins ist jede jedem jeden jeder jedes jetzt kann kein keine mit muss nach nicht nichts noch nun oder ohne sehr sein seine selbst sich sie sind so solche soll sowie um und uns unter vom von vor war waren was weg weil weiter welche wenn werden wie wieder wir wird wo zu zum zur dabei außerdem dennoch jedoch während wurde wurden bezeichnet besteht entsteht ermöglicht wird werden ist sind war waren haben hatte sein ihre ihren seinem seiner seinem diese dieser diesem diesen einem einer eines keine kein auch nur noch schon sehr mehr als wie so da wenn aber oder denn doch ja nein nicht auch auf aus bei nach von zu mit für durch gegen ohne um unter über vor hinter zwischen während wegen trotz statt seit bis an am im vom zum zur ans ins aufs ums durchs'.split(/\s+/));

  /* ---------- 2) Reine Hilfsfunktionen ---------- */
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clone = v => (typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)));
  let uidCounter = 0;
  const uid = (prefix = 'id') => `${prefix}-${Date.now().toString(36)}-${(++uidCounter).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const shuffle = arr => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

  function localDateKey(date = new Date()) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }
  function dateFromKey(key) { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); }
  function addDaysKey(key, days) { const d = dateFromKey(key); d.setDate(d.getDate() + days); return localDateKey(d); }
  function lastNDaysKeys(n, endKey = localDateKey()) { return Array.from({ length: n }, (_, i) => addDaysKey(endKey, -(n - 1 - i))); }

  function relativeTime(ts) {
    if (!ts) return 'Noch nicht gelernt';
    const diff = Date.now() - ts;
    if (diff < 60000) return 'Gerade eben';
    if (diff < 3600000) return `Vor ${Math.max(1, Math.round(diff / 60000))} Min`;
    if (diff < DAY_MS) return `Vor ${Math.round(diff / 3600000)} Std`;
    const days = Math.round(diff / DAY_MS);
    if (days === 1) return 'Gestern';
    if (days < 30) return `Vor ${days} Tagen`;
    const months = Math.round(days / 30);
    return months === 1 ? 'Vor 1 Monat' : `Vor ${months} Monaten`;
  }
  function formatDuration(minutes) {
    const m = Math.round(minutes || 0);
    if (m < 60) return `${m} min`;
    const h = Math.floor(m / 60), rest = m % 60;
    return rest ? `${h} Std ${rest} min` : `${h} Std`;
  }
  function formatClock(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  /* --- Textanalyse für die lokale Kartenerstellung --- */
  function cleanSentence(s) { return s.replace(/\s+/g, ' ').replace(/^[\s\-•*#>]+/, '').replace(/^\d+[.)]\s*/, '').trim(); }
  function splitSentences(text) {
    const seen = new Set(); const out = [];
    text.replace(/\r/g, ' ').split(/(?<=[.!?])\s+|\n+/)
      .map(cleanSentence)
      .forEach(s => { if (s.length >= 40 && s.length <= 420 && !seen.has(s)) { seen.add(s); out.push(s); } });
    return out;
  }
  function contentWords(text) {
    return (text.toLocaleLowerCase('de').match(/[\p{L}]{4,}/gu) || []).filter(w => !stopWords.has(w));
  }
  function wordFrequencies(text) {
    const freq = {};
    contentWords(text).forEach(w => { freq[w] = (freq[w] || 0) + 1; });
    return freq;
  }
  function scoreSentence(sentence, index, total, freq) {
    const words = contentWords(sentence);
    if (!words.length) return -1;
    const sum = words.reduce((acc, w) => acc + (freq[w] || 0), 0);
    let score = sum / (1 + Math.sqrt(words.length));
    if (/\b(ist|sind|bedeutet|bezeichnet|nennt man|wird als|heißt)\b/i.test(sentence)) score += 2.2; // Definitionen sind Gold wert
    if (index < 3) score += 0.6; // Einstiegssätze oft zentral
    if (/\b(zum Beispiel|beispielsweise|etwa|also)\b/i.test(sentence)) score -= 0.4;
    return score;
  }
  function rankedSentences(text) {
    const sentences = splitSentences(text);
    const freq = wordFrequencies(text);
    return sentences
      .map((s, i) => ({ s, i, score: scoreSentence(s, i, sentences.length, freq) }))
      .sort((a, b) => b.score - a.score);
  }
  function summarizeText(text, maxSentences = 3) {
    const top = rankedSentences(text).slice(0, maxSentences).sort((a, b) => a.i - b.i);
    return top.map(x => x.s).join(' ');
  }
  function stripArticle(phrase) {
    return phrase.replace(/^(der|die|das|ein|eine|einer|einem|einen|eines)\s+/i, '').trim();
  }
  function extractTerm(sentence, freq) {
    const def = sentence.match(/^([^,:;]{3,48}?)\s+(ist|sind|bedeutet|bezeichnet|heißt)\b/i);
    if (def) {
      const cleaned = stripArticle(def[1].replace(/^[\s\-•*]+/, ''));
      const words = cleaned.split(/\s+/).filter(Boolean);
      if (words.length >= 1 && words.length <= 4) return { term: words.join(' '), definitional: true, verb: def[2].toLocaleLowerCase('de') };
    }
    // Häufigstes Inhaltswort des Satzes (Originalschreibweise behalten)
    const tokens = [...sentence.matchAll(/[\p{L}]{4,}/gu)].map(m => m[0]);
    let best = null;
    for (const tok of tokens) {
      const lw = tok.toLocaleLowerCase('de');
      if (stopWords.has(lw)) continue;
      const score = (freq[lw] || 0) * 10 + tok.length;
      if (!best || score > best.score) best = { term: tok, score };
    }
    return best ? { term: best.term, definitional: false } : null;
  }
  function makeCards(text) {
    const freq = wordFrequencies(text);
    const sentences = splitSentences(text);
    if (sentences.length < 3) {
      return text.split(/\n+/).map(cleanSentence)
        .filter(s => s.length > 35)
        .slice(0, 8)
        .map(s => ({ id: uid('c'), q: `Was ist wichtig zu wissen: ${s.slice(0, 60)}${s.length > 60 ? '…' : ''}?`, a: s }));
    }
    const picked = rankedSentences(text).slice(0, 12).sort((a, b) => a.i - b.i);
    const cards = [];
    picked.forEach((entry, n) => {
      const info = extractTerm(entry.s, freq);
      if (!info) return;
      const term = info.term;
      const termLower = term.toLocaleLowerCase('de');
      if (cards.some(c => c.term && c.term.toLocaleLowerCase('de') === termLower)) return;
      let q;
      if (info.definitional && (info.verb === 'bedeutet' || info.verb === 'bezeichnet' || info.verb === 'heißt')) {
        q = `Was bedeutet „${term}"?`;
      } else if (info.definitional) {
        q = `Was ist ${term}?`;
      } else if (n % 3 === 2) {
        // Lückentext-Variante für Abwechslung
        const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const cloze = entry.s.replace(new RegExp(escaped, 'i'), '_____');
        q = cloze !== entry.s ? `Vervollständige: „${cloze}"` : `Erkläre: ${term}`;
      } else {
        q = `Erkläre: ${term.charAt(0).toLocaleUpperCase('de') + term.slice(1)}`;
      }
      cards.push({ id: uid('c'), q, a: entry.s, term: termLower });
    });
    return cards.slice(0, 12);
  }
  function shortExtract(text, maxLen = 90) {
    const first = String(text).split(/[.;:]\s+/)[0].trim();
    if (first.length <= maxLen) return first;
    const cut = first.slice(0, maxLen);
    return `${cut.slice(0, cut.lastIndexOf(' ') > 40 ? cut.lastIndexOf(' ') : maxLen).trim()}…`;
  }

  /* --- Antwortvergleich für den Schreib-Modus --- */
  function normalizeAnswer(s) {
    return String(s ?? '').toLocaleLowerCase('de')
      .replace(/[\p{P}\p{S}]/gu, ' ')
      .replace(/\s+/g, ' ').trim();
  }
  function levenshtein(a, b) {
    const m = a.length, n = b.length;
    if (!m) return n; if (!n) return m;
    let prev = Array.from({ length: n + 1 }, (_, i) => i);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  }
  function answerMatches(input, answer) {
    const inp = normalizeAnswer(input), ans = normalizeAnswer(answer);
    if (!inp) return false;
    if (inp === ans) return true;
    if (inp.length >= 3 && ans.includes(inp)) return true;
    const ansTokens = new Set(ans.split(' ').filter(w => w.length > 2 && !stopWords.has(w)));
    const inpTokens = inp.split(' ').filter(w => w.length > 2 && !stopWords.has(w));
    if (inpTokens.length && ansTokens.size) {
      const hits = inpTokens.filter(w => ansTokens.has(w)).length;
      const coverage = hits / inpTokens.length;
      const completeness = hits / ansTokens.size;
      if (coverage >= 0.6 && completeness >= 0.35) return true;
      if (coverage === 1 && hits >= 2) return true;
    }
    // Ein-Wort-Antworten: Tippfehler tolerieren
    if (inpTokens.length <= 2 && ansTokens.size <= 3) {
      const similarity = 1 - levenshtein(inp, ans) / Math.max(inp.length, ans.length, 1);
      if (similarity >= 0.75) return true;
    }
    return false;
  }

  /* --- Spaced Repetition (vereinfachte SM-2-Logik) --- */
  function scheduleRating(prev, rating, now = Date.now()) {
    const cs = prev
      ? { ...prev }
      : { reps: 0, lapses: 0, ease: 2.5, interval: 0, due: 0, reviews: 0 };
    cs.reviews += 1;
    cs.lastRating = rating;
    cs.lastReviewedAt = now;
    if (rating === 'again') {
      cs.ease = Math.max(1.3, cs.ease - 0.2);
      cs.lapses += 1;
      cs.reps = 0;
      cs.interval = 0;
      cs.due = now; // sofort wiederholbar
    } else if (rating === 'hard') {
      cs.ease = Math.max(1.3, cs.ease - 0.15);
      cs.interval = cs.reps === 0 ? 1 : Math.max(1, Math.round(cs.interval * 1.2));
      cs.reps += 1;
      cs.due = now + cs.interval * DAY_MS;
    } else if (rating === 'easy') {
      cs.ease = Math.min(2.8, cs.ease + 0.15);
      cs.interval = cs.reps === 0 ? 4 : Math.max(4, Math.round(cs.interval * cs.ease * 1.3));
      cs.reps += 1;
      cs.due = now + cs.interval * DAY_MS;
    } else { // good
      cs.interval = cs.reps === 0 ? 1 : cs.reps === 1 ? 3 : Math.max(1, Math.round(cs.interval * cs.ease));
      cs.reps += 1;
      cs.due = now + cs.interval * DAY_MS;
    }
    return cs;
  }
  function cardStatus(cs) {
    if (!cs || !cs.reviews) return 'new';
    if (cs.interval >= 7) return 'mastered';
    return 'learning';
  }
  function computeStreak(weekLog, todayKey = localDateKey()) {
    let key = weekLog[todayKey] > 0 ? todayKey : addDaysKey(todayKey, -1);
    let streak = 0;
    while (weekLog[key] > 0 && streak < 3650) { streak++; key = addDaysKey(key, -1); }
    return streak;
  }
  function computeLongestStreak(weekLog) {
    let best = 0, run = 0, prev = null;
    for (const key of Object.keys(weekLog).sort()) {
      if (!(weekLog[key] > 0)) { run = 0; prev = null; continue; }
      run = prev && addDaysKey(prev, 1) === key ? run + 1 : 1;
      best = Math.max(best, run);
      prev = key;
    }
    return best;
  }

  /* ---------- 3) State laden / migrieren / speichern ---------- */
  function ensureCardIds(set) {
    (set.cards || []).forEach((c, i) => { if (!c.id) c.id = `c${i + 1}`; });
    return set;
  }
  function seedCardState(set, masteredCount, learningCount) {
    const now = Date.now(); const map = {};
    set.cards.forEach((card, i) => {
      if (i < masteredCount) {
        map[card.id] = { reps: 3, lapses: 0, ease: 2.5, interval: i % 2 ? 14 : 7, reviews: 4, lastRating: 'good', lastReviewedAt: now - (i + 1) * DAY_MS, due: i === 0 ? now - 3600000 : now + (i + 2) * DAY_MS };
      } else if (i < masteredCount + learningCount) {
        map[card.id] = { reps: 1, lapses: 0, ease: 2.5, interval: 1, reviews: 1, lastRating: 'good', lastReviewedAt: now - DAY_MS, due: now - 3600000 };
      }
    });
    return map;
  }
  function freshDefaults() {
    const now = Date.now();
    const sets = clone(starterSets).map((s, si) => {
      ensureCardIds(s);
      const legacyProgress = [38, 62, 20][si] || 0;
      return {
        ...s,
        color: DEFAULT_SUBJECT_COLORS[s.subject] || 'custom',
        icon: COLOR_ICONS[DEFAULT_SUBJECT_COLORS[s.subject] || 'custom'],
        createdAt: now - (3 - si) * DAY_MS,
        lastStudiedAt: si === 0 ? now - 2 * 3600000 : si === 1 ? now - DAY_MS : now - 3 * DAY_MS,
        minutes: [18, 24, 7][si] || 0
      };
    });
    const cardState = {};
    cardState.biology = seedCardState(sets[0], 3, 1);
    cardState.history = seedCardState(sets[1], 3, 1);
    cardState.english = seedCardState(sets[2], 0, 2);
    return {
      version: 2,
      sets,
      subjects: ['Biologie', 'Geschichte', 'Englisch'],
      subjectColors: { ...DEFAULT_SUBJECT_COLORS },
      cardState,
      settings: { name: '', dailyGoal: 20, theme: 'system' },
      minutesTotal: 49,
      cardsReviewedTotal: 0,
      weekLog: {},
      cardLog: {},
      recent: ['biology', 'history', 'english']
    };
  }
  function migrateV1(saved) {
    const now = Date.now();
    const state = freshDefaults();
    state.sets = (saved.sets || []).map((s, si) => {
      ensureCardIds(s);
      return {
        id: s.id, title: s.title || 'Mein Lernset', subject: s.subject || 'Allgemein',
        icon: s.icon || COLOR_ICONS[s.color || 'custom'] || '✳',
        color: s.color || DEFAULT_SUBJECT_COLORS[s.subject] || 'custom',
        summary: s.summary || '',
        cards: s.cards || [],
        favorite: !!s.favorite,
        minutes: Number(s.minutes) || 0,
        createdAt: now - (si + 1) * DAY_MS,
        lastStudiedAt: (saved.recent || []).includes(s.id) ? now - (saved.recent.indexOf(s.id) + 1) * 3600000 : null
      };
    });
    state.subjects = Array.isArray(saved.subjects) && saved.subjects.length ? [...saved.subjects] : [...new Set(state.sets.map(s => s.subject))];
    state.subjectColors = { ...DEFAULT_SUBJECT_COLORS };
    state.subjects.forEach((name, i) => { if (!state.subjectColors[name]) state.subjectColors[name] = PALETTE[i % PALETTE.length]; });
    state.sets.forEach(s => { if (!state.subjectColors[s.subject]) state.subjectColors[s.subject] = s.color || 'custom'; if (!state.subjects.includes(s.subject)) state.subjects.push(s.subject); });
    // Fortschritt aus v1 in Kartenstatus übersetzen
    state.cardState = {};
    (saved.sets || []).forEach((old, si) => {
      const set = state.sets[si]; if (!set) return;
      const total = set.cards.length;
      const mastered = Math.round((Number(old.progress) || 0) / 100 * total);
      const learning = total > mastered ? 1 : 0;
      state.cardState[set.id] = seedCardState(set, clamp(mastered, 0, total), learning);
    });
    state.minutesTotal = (saved.minutes || 0) + state.sets.reduce((a, s) => a + s.minutes, 0);
    state.cardsReviewedTotal = saved.cardsReviewed || 0;
    state.weekLog = {};
    if (Array.isArray(saved.weekLog) || typeof saved.weekLog === 'object') { /* unten */ }
    if (saved.weekLog && typeof saved.weekLog === 'object') state.weekLog = { ...saved.weekLog };
    else if (Array.isArray(saved.week) && saved.week.length === 7) {
      const keys = lastNDaysKeys(7);
      saved.week.forEach((mins, i) => { if (mins > 0) state.weekLog[keys[i]] = Number(mins) || 0; });
    }
    state.cardLog = {};
    state.recent = Array.isArray(saved.recent) ? saved.recent : [];
    return state;
  }
  function loadState() {
    if (typeof localStorage === 'undefined') return freshDefaults();
    try {
      const v2 = JSON.parse(localStorage.getItem(STORE_KEY));
      if (v2 && Array.isArray(v2.sets) && v2.version === 2) {
        const base = freshDefaults();
        const merged = { ...base, ...v2, settings: { ...base.settings, ...(v2.settings || {}) } };
        merged.sets.forEach(ensureCardIds);
        return merged;
      }
      const v1 = JSON.parse(localStorage.getItem(LEGACY_KEY));
      if (v1 && Array.isArray(v1.sets)) return migrateV1(v1);
    } catch { /* defekte Daten → Defaults */ }
    return freshDefaults();
  }

  let state = loadState();
  let activeFilter = 'Alle';
  let activeSubject = null;
  let searchTerm = '';
  let progressRange = 7;
  let study = null;
  let studyTimer = null;
  let previousFocus = null;
  let detailMode = 'cards';

  function save() {
    if (typeof localStorage === 'undefined') return;
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
    catch { toast('Speicherplatz nicht verfügbar. Exportiere zur Sicherheit deine Daten.', 'error'); }
  }

  /* ---------- 4) Abgeleitete Daten ---------- */
  const getSet = id => state.sets.find(s => s.id === id);
  const colorOf = set => set.color || state.subjectColors[set.subject] || 'custom';
  const iconOf = set => set.icon || COLOR_ICONS[colorOf(set)] || '✳';
  const iconHtml = set => `<span class="subject-icon icon-${esc(colorOf(set))}" aria-hidden="true">${esc(iconOf(set))}</span>`;
  function getCardState(setId, cardId) { return state.cardState?.[setId]?.[cardId] || null; }
  function setCardState(setId, cardId, cs) {
    if (!state.cardState) state.cardState = {};
    if (!state.cardState[setId]) state.cardState[setId] = {};
    state.cardState[setId][cardId] = cs;
  }
  function isDue(setId, card) {
    const cs = getCardState(setId, card.id);
    return !cs || !cs.reviews || !cs.due || cs.due <= Date.now();
  }
  function dueCardsOf(set) { return set.cards.filter(c => isDue(set.id, c)); }
  function setStats(set) {
    let mastered = 0, learning = 0, fresh = 0, due = 0;
    set.cards.forEach(card => {
      const cs = getCardState(set.id, card.id);
      const status = cardStatus(cs);
      if (status === 'mastered') mastered++;
      else if (status === 'learning') learning++;
      else fresh++;
      if (isDue(set.id, card)) due++;
    });
    const total = set.cards.length;
    const progress = total ? Math.round(((mastered + 0.5 * learning) / total) * 100) : 0;
    return { total, mastered, learning, fresh, due, progress };
  }
  const progressOf = set => setStats(set).progress;
  function totalDueCards() { return state.sets.reduce((n, s) => n + dueCardsOf(s).length, 0); }
  function todayMinutes() { return Number(state.weekLog?.[localDateKey()]) || 0; }
  function currentStreak() { return computeStreak(state.weekLog || {}); }
  function addRecent(id) {
    state.recent = [id, ...(state.recent || []).filter(x => x !== id)].slice(0, 20);
  }
  function trimLogs() {
    const cutoff = addDaysKey(localDateKey(), -370);
    Object.keys(state.weekLog || {}).forEach(k => { if (k < cutoff) delete state.weekLog[k]; });
    Object.keys(state.cardLog || {}).forEach(k => { if (k < cutoff) delete state.cardLog[k]; });
  }
  function toast(message, type = '') {
    if (typeof document === 'undefined') return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = `<span class="toast-icon" aria-hidden="true">${type === 'error' ? '⚠' : '✓'}</span><span>${esc(message)}</span>`;
    $('#toast-region').append(el);
    setTimeout(() => el.remove(), 3400);
  }

  /* ---------- 5) Rendering ---------- */
  function goPage(name) {
    $$('.page').forEach(p => p.classList.toggle('active-page', p.id === `page-${name}`));
    $$('.nav-item, .bottom-nav-item[data-page]').forEach(b => {
      const active = b.dataset.page === name;
      b.classList.toggle('active', active);
      if (b.classList.contains('nav-item')) {
        if (active) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      }
    });
    const labels = { home: 'Übersicht', library: 'Meine Lernsets', progress: 'Lernfortschritt' };
    $('#breadcrumb-current').textContent = labels[name] || name;
    if (name !== 'library') { activeSubject = null; renderSubjects(); }
    if (name === 'library') renderLibrary();
    if (name === 'progress') renderProgress();
    if (name === 'home') renderHome();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    closeSidebarMobile();
  }

  function cardMarkup(set) {
    const stats = setStats(set);
    const pct = stats.progress;
    const lastLabel = set.lastStudiedAt ? relativeTime(set.lastStudiedAt) : 'Neu erstellt';
    const actionLabel = pct >= 100 ? 'Wiederholen' : 'Weiterlernen';
    return `<article class="set-card" data-open-set="${esc(set.id)}" tabindex="0" role="button" aria-label="${esc(set.title)} öffnen">
      <div class="set-card-top">${iconHtml(set)}
        <button class="favorite-button ${set.favorite ? 'favorited' : ''}" data-favorite="${esc(set.id)}" aria-label="${set.favorite ? 'Favorit entfernen' : 'Als Favorit markieren'}" aria-pressed="${!!set.favorite}">${set.favorite ? '★' : '☆'}</button>
      </div>
      <h3 class="set-title">${esc(set.title)}</h3>
      <div class="set-meta">${esc(set.subject)} · ${esc(lastLabel)}${stats.due ? `<span class="due-pill">${stats.due} fällig</span>` : ''}</div>
      <div class="set-progress-head"><span>Lernfortschritt</span><b>${pct}%</b></div>
      <div class="progress-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Lernfortschritt"><div class="progress-fill" style="width:${pct}%"></div></div>
      <div class="set-footer"><span class="card-count">${stats.total} Karte${stats.total === 1 ? '' : 'n'}${stats.mastered ? ` · ${stats.mastered} gemeistert` : ''}</span><button class="set-action" data-study="${esc(set.id)}" aria-label="${esc(set.title)} lernen">${actionLabel} →</button></div>
    </article>`;
  }

  function renderSubjects() {
    const el = $('#subject-list');
    if (!el) return;
    el.innerHTML = state.subjects.map(name => {
      const color = state.subjectColors[name] || 'custom';
      const count = state.sets.filter(s => s.subject === name).length;
      return `<button class="subject-item ${activeSubject === name ? 'subject-active' : ''}" data-subject="${esc(name)}" aria-label="Fach ${esc(name)} filtern">
        <i class="subject-dot dot-${esc(color)}" aria-hidden="true"></i>${esc(name)}<span>${count}</span></button>`;
    }).join('') || '<p style="font-size:12.5px;color:var(--faint);padding:0 10px">Noch keine Fächer.</p>';
  }

  function renderHome() {
    const today = new Date();
    const dateLabel = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }).format(today);
    $('#date-label').textContent = `DEIN ${dateLabel}`.toLocaleUpperCase('de-DE');
    const firstName = (state.settings.name || '').trim().split(/\s+/)[0];
    $('#home-heading').innerHTML = `Hallo${firstName ? `, ${esc(firstName)}` : ', schön dich zu sehen'} <span aria-hidden="true" style="color:var(--peach)">✦</span>`;
    const hour = today.getHours();
    $('#home-subtitle').textContent = hour < 11
      ? 'Ein guter Start in den Tag: ein paar Karten genügen.'
      : hour < 18 ? 'Ein kleiner Schritt heute bringt dich deinem Ziel näher.'
      : 'Zum Abschluss des Tages noch einmal kurz wiederholen?';

    const sorted = [...state.sets].sort((a, b) =>
      ((b.lastStudiedAt || 0) - (a.lastStudiedAt || 0)) || ((b.createdAt || 0) - (a.createdAt || 0)));
    $('#continue-sets').innerHTML = sorted.slice(0, 3).map(cardMarkup).join('')
      || `<div class="empty-state" style="grid-column:1/-1"><div aria-hidden="true">▤</div><h3>Dein Lernraum wartet</h3><p>Erstelle dein erstes Lernset aus deinen Notizen.</p><button class="button primary-button" data-new="true" type="button">Lernset erstellen</button></div>`;
    $('#set-count').textContent = state.sets.length;
    $('#all-count').textContent = state.sets.length;
    $('#due-count-tab').textContent = state.sets.filter(s => dueCardsOf(s).length).length;

    // Tagesziel-Ring
    const goal = Math.max(1, Number(state.settings.dailyGoal) || 20);
    const mins = todayMinutes();
    const shownMins = Math.round(mins);
    const pct = clamp(mins / goal, 0, 1);
    $('#goal-minutes').textContent = shownMins;
    $('#goal-of').textContent = `/ ${goal} min`;
    $('#progress-ring').style.background = `conic-gradient(var(--purple) ${pct * 360}deg, var(--line) ${pct * 360}deg 360deg)`;
    $('#progress-ring').setAttribute('aria-label', `${shownMins} von ${goal} Minuten gelernt`);
    if (mins >= goal) { $('#goal-status').textContent = 'Tagesziel erreicht!'; $('#goal-hint').textContent = 'Stark – gönn dir eine Pause oder lerne weiter.'; }
    else if (mins > 0) { $('#goal-status').textContent = 'Stark, weiter so!'; $('#goal-hint').textContent = `Noch ${Math.ceil(goal - mins)} Minuten bis zu deinem Ziel.`; }
    else { $('#goal-status').textContent = 'Du schaffst das!'; $('#goal-hint').textContent = 'Ein bisschen lernen zählt. Fang einfach an.'; }

    // Streak
    const streak = currentStreak();
    $('#streak-count').textContent = `${streak} Tag${streak === 1 ? '' : 'e'} in Folge`;
    $('#streak-hint').textContent = streak === 0 ? 'Lerne heute, um zu starten.' : streak >= 7 ? 'Unglaublich – bleib dran!' : 'Der Anfang ist gemacht!';
    const keys = lastNDaysKeys(7);
    $('#streak-dots').innerHTML = keys.map((k, i) =>
      `<i class="${(state.weekLog?.[k] || 0) > 0 ? 'done' : ''} ${i === 6 ? 'today-ring' : ''}"></i>`).join('');

    // Fällige Karten / Badge / Quick-Review
    const dueTotal = totalDueCards();
    $('#due-card-count').textContent = dueTotal === 1 ? '1 Karte bereit' : `${dueTotal} Karten bereit`;
    const badge = $('#due-badge');
    badge.textContent = dueTotal > 99 ? '99+' : dueTotal;
    badge.classList.toggle('hidden', dueTotal === 0);
    $('#due-button').setAttribute('aria-label', dueTotal ? `${dueTotal} fällige Karten anzeigen` : 'Heute fällige Karten anzeigen');

    // Profilname / Avatar
    const displayName = (state.settings.name || '').trim() || 'Lernender';
    $('#profile-name').textContent = displayName;
    const letter = displayName.charAt(0).toLocaleUpperCase('de-DE') || 'L';
    $('#sidebar-avatar').textContent = letter;
    $('#top-avatar-letter').textContent = letter;

    // Tageszitat (wechselt täglich)
    const dayIndex = Math.floor(Date.now() / DAY_MS) % QUOTES.length;
    $('#daily-quote').textContent = QUOTES[dayIndex];

    renderPlan();
  }

  function renderPlan() {
    const el = $('#plan-card');
    if (!el) return;
    const today = new Date();
    const weekday = new Intl.DateTimeFormat('de-DE', { weekday: 'short' }).format(today).replace('.', '').toLocaleUpperCase('de-DE');
    const dayNum = new Intl.DateTimeFormat('de-DE', { day: '2-digit' }).format(today);
    const month = new Intl.DateTimeFormat('de-DE', { month: 'short' }).format(today).replace('.', '').toLocaleUpperCase('de-DE');
    const dateHtml = `<div class="plan-date" aria-hidden="true"><span>${weekday}</span><b>${dayNum}</b><small>${month}</small></div><div class="plan-timeline" aria-hidden="true"><i></i></div>`;

    if (!state.sets.length) {
      el.innerHTML = `${dateHtml}<div class="plan-empty"><b>Noch kein Lernplan</b><p>Erstelle ein Lernset, dann stelle ich dir hier automatisch einen Plan zusammen.</p></div><button class="button primary-button" data-new="true" type="button">Lernset erstellen</button>`;
      return;
    }
    const candidates = [...state.sets]
      .map(s => ({ set: s, stats: setStats(s) }))
      .sort((a, b) => (b.stats.due - a.stats.due) || (a.stats.progress - b.stats.progress) || ((b.set.lastStudiedAt || 0) - (a.set.lastStudiedAt || 0)));
    const primary = candidates.find(c => c.stats.due > 0) || candidates.find(c => c.stats.progress < 100) || candidates[0];
    const next = candidates.find(c => c.set.id !== primary.set.id && (c.stats.due > 0 || c.stats.progress < 100));
    const estMins = Math.max(2, Math.round(((primary.stats.due || primary.stats.total) * 1.5) || 2));
    const detailText = primary.stats.due > 0
      ? `${primary.stats.due} Karten fällig · ${primary.stats.progress}% gemeistert`
      : `${primary.stats.total} Karten · ${primary.set.lastStudiedAt ? 'zuletzt ' + relativeTime(primary.set.lastStudiedAt).toLocaleLowerCase('de-DE') : 'noch nicht gelernt'}`;
    el.innerHTML = `${dateHtml}
      <div class="plan-detail">
        <div class="plan-topline"><span class="plan-subject">${esc(primary.set.subject).toLocaleUpperCase('de-DE')}</span><span class="plan-time">≈ ${estMins} MIN</span></div>
        <h3>${esc(primary.set.title)}</h3><p>${esc(detailText)}</p>
      </div>
      <button class="round-arrow" data-plan-start="${esc(primary.set.id)}" aria-label="${esc(primary.set.title)} jetzt lernen" title="Jetzt lernen">↗</button>
      ${next ? `<div class="plan-separator" aria-hidden="true"></div>
      <div class="plan-next"><span class="next-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span>
      <div><b>Danach: ${esc(next.set.subject)}</b><small>${esc(next.set.title)} · ${next.stats.due ? `${next.stats.due} fällig` : 'auffrischen'}</small></div></div>` : ''}`;
  }

  function filteredSets() {
    const term = searchTerm.toLocaleLowerCase('de-DE');
    let sets = state.sets.filter(s => !activeSubject || s.subject === activeSubject);
    if (activeFilter === 'Favoriten') sets = sets.filter(s => s.favorite);
    if (activeFilter === 'Zuletzt gelernt') sets = sets.filter(s => s.lastStudiedAt);
    if (activeFilter === 'Fällig') sets = sets.filter(s => dueCardsOf(s).length > 0);
    if (activeFilter === 'Abgeschlossen') sets = sets.filter(s => setStats(s).progress >= 100);
    if (term) sets = sets.filter(s => `${s.title} ${s.subject} ${s.cards.map(c => c.q).join(' ')}`.toLocaleLowerCase('de-DE').includes(term));
    const sort = $('#sort-select')?.value || 'recent';
    const byRecent = (a, b) => ((b.lastStudiedAt || 0) - (a.lastStudiedAt || 0)) || ((b.createdAt || 0) - (a.createdAt || 0));
    if (sort === 'name') sets.sort((a, b) => a.title.localeCompare(b.title, 'de'));
    else if (sort === 'progress') sets.sort((a, b) => progressOf(b) - progressOf(a));
    else if (sort === 'due') sets.sort((a, b) => dueCardsOf(b).length - dueCardsOf(a).length);
    else if (sort === 'cards') sets.sort((a, b) => b.cards.length - a.cards.length);
    else if (sort === 'newest') sets.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    else sets.sort(byRecent);
    return sets;
  }
  function renderLibrary() {
    const sets = filteredSets();
    $('#library-grid').innerHTML = sets.map(cardMarkup).join('');
    $('#library-grid').classList.toggle('hidden', sets.length === 0);
    $('#empty-library').classList.toggle('hidden', sets.length > 0);
    $('#set-count').textContent = state.sets.length;
    $('#all-count').textContent = state.sets.length;
    $('#due-count-tab').textContent = state.sets.filter(s => dueCardsOf(s).length).length;
    $$('.filter-tab').forEach(t => {
      const selected = t.dataset.filter === activeFilter;
      t.classList.toggle('selected', selected);
      t.setAttribute('aria-selected', String(selected));
    });
    const parts = [];
    if (activeSubject) parts.push(`Fach: ${activeSubject}`);
    if (searchTerm) parts.push(`Suche: „${searchTerm}"`);
    if (activeFilter !== 'Alle') parts.push(`Filter: ${activeFilter}`);
    $('#active-filter-bar').classList.toggle('hidden', parts.length === 0);
    $('#active-filter-text').textContent = parts.join(' · ');
  }
  function clearFilters() {
    activeSubject = null; activeFilter = 'Alle'; searchTerm = '';
    const g = $('#global-search'), l = $('#library-search');
    if (g) g.value = ''; if (l) l.value = '';
    renderSubjects(); renderLibrary();
  }

  function renderProgress() {
    const n = progressRange;
    const keys = lastNDaysKeys(n);
    const minutesArr = keys.map(k => Number(state.weekLog?.[k]) || 0);
    const cardsArr = keys.map(k => Number(state.cardLog?.[k]) || 0);
    const totalMins = minutesArr.reduce((a, b) => a + b, 0);
    const totalCards = cardsArr.reduce((a, b) => a + b, 0);
    const prevKeys = lastNDaysKeys(n, addDaysKey(localDateKey(), -n));
    const prevMins = prevKeys.reduce((a, k) => a + (Number(state.weekLog?.[k]) || 0), 0);

    $('#weekly-time-label').textContent = `LERNZEIT · ${n} TAGE`;
    $('#weekly-cards-label').textContent = `WIEDERHOLTE KARTEN · ${n} TAGE`;
    $('#weekly-time').innerHTML = `${Math.round(totalMins)} <small>min</small>`;
    const diff = Math.round(totalMins - prevMins);
    $('#weekly-time-hint').innerHTML = prevMins > 0
      ? (diff > 0 ? `<span class="positive">↑ ${diff} min mehr</span> als in der Vorperiode` : diff < 0 ? `↓ ${Math.abs(diff)} min weniger als zuvor` : 'Gleich wie in der Vorperiode')
      : 'Jeder Moment zählt';
    $('#weekly-cards').textContent = totalCards;
    $('#cards-total-hint').textContent = `${state.cardsReviewedTotal || 0} Karten insgesamt wiederholt`;

    const streak = currentStreak();
    const longest = computeLongestStreak(state.weekLog || {});
    $('#progress-streak').innerHTML = `${streak} <small>Tag${streak === 1 ? '' : 'e'}</small>`;
    $('#streak-progress-hint').textContent = longest > streak ? `Längste Serie: ${longest} Tage` : 'Du bist auf einem guten Weg';

    $('#chart-subtitle').textContent = `Aktivität der letzten ${n} Tage`;
    $('#chart-total').textContent = `${formatDuration(totalMins)} gesamt`;
    const maxVal = Math.max(10, ...minutesArr);
    const niceMax = Math.ceil(maxVal / 10) * 10;
    $('#chart-y-labels').innerHTML = [niceMax, Math.round(niceMax * 2 / 3), Math.round(niceMax / 3), 0].map(v => `<span>${v}</span>`).join('');
    $('#chart-bars').innerHTML = keys.map((k, i) => {
      const d = dateFromKey(k);
      const label = n <= 14
        ? new Intl.DateTimeFormat('de-DE', { weekday: 'short' }).format(d).replace('.', '')
        : String(d.getDate());
      const full = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }).format(d);
      const h = minutesArr[i] > 0 ? Math.max(4, Math.min(100, minutesArr[i] / niceMax * 100)) : 1.5;
      return `<div class="chart-day ${i === n - 1 ? 'current is-today' : ''}" title="${esc(full)}: ${Math.round(minutesArr[i])} min · ${cardsArr[i]} Karten">
        <div class="bar-track"><div class="bar-fill" style="height:${h}%"></div></div><span>${label}</span></div>`;
    }).join('');

    // Wissen-Donut aus Kartenstatus
    let mastered = 0, learning = 0, fresh = 0;
    state.sets.forEach(s => { const st = setStats(s); mastered += st.mastered; learning += st.learning; fresh += st.fresh; });
    const all = mastered + learning + fresh;
    const pct = all ? Math.round(mastered / all * 100) : 0;
    const learnPct = all ? learning / all * 100 : 0;
    $('#mastered-pct').textContent = `${pct}%`;
    $('#mastered-count').textContent = mastered;
    $('#learning-count').textContent = learning;
    $('#new-count').textContent = fresh;
    $('#mastery-donut').style.background = `conic-gradient(var(--purple) 0 ${pct}%, #b8b0ed ${pct}% ${Math.min(100, pct + learnPct)}%, var(--line) 0 100%)`;
    $('#mastery-donut').setAttribute('aria-label', `${pct}% gemeistert, ${learning} am Lernen, ${fresh} noch offen`);

    // Nach Fach
    const bySubject = state.subjects.map(name => {
      const sets = state.sets.filter(s => s.subject === name);
      const cards = sets.reduce((a, s) => a + s.cards.length, 0);
      const learnedWeighted = sets.reduce((a, s) => { const st = setStats(s); return a + st.mastered + 0.5 * st.learning; }, 0);
      return { name, sets: sets.length, cards, pct: cards ? Math.round(learnedWeighted / cards * 100) : 0 };
    }).filter(x => x.sets > 0);
    $('#subject-breakdown').innerHTML = bySubject.length ? bySubject.map(x => `
      <div class="breakdown-row">
        <span class="bd-name"><i class="subject-dot dot-${esc(state.subjectColors[x.name] || 'custom')}" aria-hidden="true"></i>${esc(x.name)}</span>
        <span class="bd-meta">${x.pct}% · ${x.sets} Set${x.sets === 1 ? '' : 's'} · ${x.cards} Karten</span>
        <div class="progress-track"><div class="progress-fill" style="width:${x.pct}%"></div></div>
      </div>`).join('') : '<p style="color:var(--muted);font-size:13px;margin:0">Noch keine Lernsets vorhanden.</p>';

    // Alle Sets (schwächste zuerst)
    const rows = [...state.sets]
      .map(s => ({ set: s, stats: setStats(s) }))
      .sort((a, b) => (a.stats.progress - b.stats.progress) || (b.stats.due - a.stats.due));
    $('#set-breakdown').innerHTML = rows.length ? rows.map(({ set, stats }) => `
      <button type="button" class="breakdown-row" data-open-set="${esc(set.id)}" aria-label="${esc(set.title)} öffnen">
        <span class="bd-name">${iconHtml(set)} ${esc(set.title)}</span>
        <span class="bd-meta">${stats.progress}%${stats.due ? ` · ${stats.due} fällig` : ''}</span>
        <span class="progress-track"><span class="progress-fill" style="width:${stats.progress}%;display:block"></span></span>
      </button>`).join('') : '<p style="color:var(--muted);font-size:13px;margin:0">Noch keine Lernsets vorhanden.</p>';
  }

  function renderAll() { renderSubjects(); renderHome(); renderLibrary(); renderProgress(); }

  /* ---------- 6) Modal-System & Dialoge ---------- */
  function openModal(html, { wide = false } = {}) {
    previousFocus = document.activeElement;
    const modal = $('#modal');
    modal.classList.toggle('wide', wide);
    $('#modal-content').innerHTML = html;
    $('#modal-backdrop').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    const target = modal.querySelector('[data-autofocus]') || modal.querySelector('input, textarea, select') || $('#modal-close');
    setTimeout(() => target?.focus(), 30);
  }
  function closeModal() {
    if (studyTimer) { clearInterval(studyTimer); studyTimer = null; }
    study = null;
    $('#modal-backdrop').classList.add('hidden');
    document.body.style.overflow = '';
    if (previousFocus?.focus) previousFocus.focus();
  }
  function openConfirm({ title, text, confirmLabel = 'Ja, weiter', danger = false, onConfirm }) {
    openModal(`<div class="confirm-icon" aria-hidden="true">!</div>
      <h2 id="modal-title">${esc(title)}</h2>
      <p class="modal-intro">${esc(text)}</p>
      <div class="modal-actions">
        <button type="button" class="button secondary-button" data-close>Abbrechen</button>
        <button type="button" class="button ${danger ? 'danger-button' : 'primary-button'}" id="confirm-yes" data-autofocus>${esc(confirmLabel)}</button>
      </div>`);
    $('#confirm-yes').addEventListener('click', () => { closeModal(); onConfirm?.(); });
  }

  function subjectOptionsHtml(selected) {
    return state.subjects.map(s => `<option value="${esc(s)}" ${s === selected ? 'selected' : ''}>${esc(s)}</option>`).join('')
      + `<option value="__new">+ Neues Fach …</option>`;
  }
  function nextSubjectColor() {
    const counts = {};
    state.subjects.forEach(s => { const c = state.subjectColors[s] || 'custom'; counts[c] = (counts[c] || 0) + 1; });
    return PALETTE.slice().sort((a, b) => (counts[a] || 0) - (counts[b] || 0))[0] || 'custom';
  }

  function manualCardRowHtml(index, q = '', a = '') {
    return `<div class="manual-card-row">
      <div class="manual-card-row-head"><b>Karte ${index}</b><button type="button" class="remove-card-btn" aria-label="Karte ${index} entfernen">Entfernen</button></div>
      <div class="form-field"><label>Frage</label><input data-manual-q maxlength="220" placeholder="Was möchtest du dich fragen?" value="${esc(q)}"></div>
      <div class="form-field"><label>Antwort</label><textarea data-manual-a rows="3" placeholder="Die Antwort in eigenen Worten …" style="min-height:64px">${esc(a)}</textarea></div>
    </div>`;
  }
  function renumberManualRows() {
    $$('.manual-card-row').forEach((row, i) => {
      row.querySelector('.manual-card-row-head b').textContent = `Karte ${i + 1}`;
      row.querySelector('.remove-card-btn').setAttribute('aria-label', `Karte ${i + 1} entfernen`);
    });
  }

  function newSetModal() {
    openModal(`<div class="modal-kicker">NEUES LERNSET</div>
      <h2 id="modal-title">Mach aus deinem Stoff einen Lernplan.</h2>
      <p class="modal-intro">Füge Notizen ein, lade eine Textdatei hoch oder schreibe Karten selbst. OpenStudy erstellt daraus lokal eine Zusammenfassung und Karteikarten – ohne Upload.</p>
      <form id="create-set-form" novalidate>
        <div class="form-row">
          <div class="form-field"><label for="material-title">Titel</label><input id="material-title" name="title" maxlength="70" placeholder="z. B. Photosynthese" required data-autofocus></div>
          <div class="form-field"><label for="material-subject">Fach</label>
            <select id="material-subject" name="subject">${subjectOptionsHtml(state.subjects[0])}</select>
            <div id="new-subject-row" class="hidden">
              <input id="new-subject-name" maxlength="30" placeholder="Name des neuen Fachs" aria-label="Name des neuen Fachs">
            </div>
          </div>
        </div>
        <div class="mode-switch" role="tablist" aria-label="Erstellungsart">
          <button type="button" class="active" data-create-tab="text" role="tab" aria-selected="true">Aus Text erstellen</button>
          <button type="button" data-create-tab="manual" role="tab" aria-selected="false">Karten selbst schreiben</button>
        </div>
        <div id="create-panel-text">
          <div class="form-field">
            <label for="material-text">Dein Lernmaterial</label>
            <textarea id="material-text" name="text" placeholder="Füge hier deine Notizen, einen Text oder eine Mitschrift ein …"></textarea>
            <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap">
              <span class="field-help">Ab ca. 100 Zeichen kann OpenStudy aussagekräftige Karten ableiten.</span>
              <span class="field-count" id="material-count">0 Zeichen</span>
            </div>
            <div class="field-count hidden" id="material-estimate" style="text-align:left"></div>
          </div>
          <div class="upload-drop" id="upload-drop">
            <span class="upload-icon" aria-hidden="true">↑</span>
            <div><b>Textdatei hinzufügen</b><small>.txt oder .md · bis 1 MB · oder Datei hierher ziehen</small></div>
            <button type="button" id="pick-file">Datei auswählen</button>
            <input type="file" id="material-file" accept=".txt,.md,text/plain,text/markdown" hidden>
          </div>
        </div>
        <div id="create-panel-manual" class="hidden">
          <div id="manual-cards">${manualCardRowHtml(1)}</div>
          <button type="button" class="button secondary-button add-card-btn" id="add-manual-card">+ Weitere Karte</button>
          <p class="field-help">Perfekt für Vokabeln, Formeln oder kurze Fragen. Du kannst später jederzeit Karten bearbeiten.</p>
        </div>
        <div class="modal-actions">
          <button type="button" class="button secondary-button" data-close>Abbrechen</button>
          <button type="submit" class="button primary-button" id="create-submit">Lernset erstellen <span aria-hidden="true">→</span></button>
        </div>
      </form>`, { wide: true });

    let activeTab = 'text';
    $$('[data-create-tab]').forEach(btn => btn.addEventListener('click', () => {
      activeTab = btn.dataset.createTab;
      $$('[data-create-tab]').forEach(b => { b.classList.toggle('active', b === btn); b.setAttribute('aria-selected', String(b === btn)); });
      $('#create-panel-text').classList.toggle('hidden', activeTab !== 'text');
      $('#create-panel-manual').classList.toggle('hidden', activeTab !== 'manual');
      $('#create-submit').innerHTML = activeTab === 'manual' ? 'Lernset speichern <span aria-hidden="true">→</span>' : 'Lernset erstellen <span aria-hidden="true">→</span>';
    }));

    const subjectSelect = $('#material-subject');
    subjectSelect.addEventListener('change', () => {
      const isNew = subjectSelect.value === '__new';
      $('#new-subject-row').classList.toggle('hidden', !isNew);
      if (isNew) $('#new-subject-name').focus();
    });

    const textArea = $('#material-text');
    let estimateTimer = null;
    textArea.addEventListener('input', () => {
      const len = textArea.value.trim().length;
      const counter = $('#material-count');
      counter.textContent = `${len.toLocaleString('de-DE')} Zeichen`;
      counter.classList.toggle('ok', len >= 100);
      clearTimeout(estimateTimer);
      estimateTimer = setTimeout(() => {
        const est = $('#material-estimate');
        if (len < 40) { est.classList.add('hidden'); return; }
        const n = makeCards(textArea.value).length;
        est.textContent = n ? `Vorschau: Es werden etwa ${n} Karteikarten erstellt.` : 'Aus diesem Text lassen sich noch keine Karten ableiten – füge ein paar vollständige Sätze hinzu.';
        est.classList.remove('hidden');
      }, 350);
    });

    const readFile = async file => {
      if (!file) return;
      if (file.size > 1024 * 1024) { toast('Datei zu groß. Bitte maximal 1 MB verwenden.', 'error'); return; }
      try {
        textArea.value = await file.text();
        textArea.dispatchEvent(new Event('input', { bubbles: true }));
        if (!$('#material-title').value) $('#material-title').value = file.name.replace(/\.(txt|md)$/i, '').replace(/[-_]/g, ' ');
        toast('Datei wurde lokal eingelesen.');
      } catch { toast('Datei konnte nicht gelesen werden.', 'error'); }
    };
    $('#pick-file').addEventListener('click', () => $('#material-file').click());
    $('#material-file').addEventListener('change', e => readFile(e.target.files?.[0]));
    const drop = $('#upload-drop');
    ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('drag-over'); }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('drag-over'); }));
    drop.addEventListener('drop', e => readFile(e.dataTransfer?.files?.[0]));

    $('#create-set-form').addEventListener('submit', e => {
      e.preventDefault();
      const title = $('#material-title').value.trim();
      if (!title) { toast('Bitte gib deinem Lernset einen Titel.', 'error'); $('#material-title').focus(); return; }
      let subject = subjectSelect.value;
      if (subject === '__new' || !subject) {
        const name = $('#new-subject-name').value.trim().slice(0, 30);
        if (!name) { toast('Bitte gib dem neuen Fach einen Namen.', 'error'); $('#new-subject-name').focus(); return; }
        subject = name;
      }
      let cards, summary = '';
      if (activeTab === 'manual') {
        cards = $$('#manual-cards .manual-card-row').map(row => ({
          id: uid('c'),
          q: row.querySelector('[data-manual-q]').value.trim(),
          a: row.querySelector('[data-manual-a]').value.trim()
        })).filter(c => c.q && c.a);
        if (!cards.length) { toast('Füge mindestens eine Karte mit Frage und Antwort hinzu.', 'error'); return; }
        summary = `Dieses Set enthält ${cards.length} selbst geschriebene Karteikarten zu ${subject}.`;
      } else {
        const text = textArea.value.trim();
        if (text.length < 40) { toast('Füge bitte mindestens 40 Zeichen Lernmaterial ein.', 'error'); textArea.focus(); return; }
        cards = makeCards(text);
        if (!cards.length) { toast('Aus dem Text konnten keine Karten erstellt werden. Füge ein paar vollständige Sätze ein.', 'error'); return; }
        summary = summarizeText(text, 3);
      }
      const color = state.subjectColors[subject] || nextSubjectColor();
      if (!state.subjects.includes(subject)) state.subjects.push(subject);
      state.subjectColors[subject] = color;
      const set = {
        id: uid('set'), title, subject, color,
        icon: COLOR_ICONS[color], summary, cards,
        favorite: false, minutes: 0, createdAt: Date.now(), lastStudiedAt: null
      };
      state.sets.unshift(set);
      save();
      closeModal();
      renderAll();
      toast(`${cards.length} Lernkarte${cards.length === 1 ? '' : 'n'} wurden erstellt.`);
      openSetDetail(set.id);
    });
  }

  function openSetDetail(id) {
    const set = getSet(id); if (!set) return;
    addRecent(id); save();
    const stats = setStats(set);
    detailMode = 'cards';
    const summary = set.summary || summarizeText(set.cards.map(c => c.a).join(' '), 3)
      || `Dieses Lernset enthält ${set.cards.length} Karteikarten zu ${set.subject}. Wiederhole die Karten mehrmals und erkläre dir die Antworten möglichst in eigenen Worten.`;
    openModal(`<div class="modal-kicker">${esc(set.subject).toLocaleUpperCase('de-DE')} · ${stats.total} LERNKARTEN</div>
      <h2 id="modal-title">${esc(set.title)}</h2>
      <p class="modal-intro">Dein Material, aufbereitet für konzentriertes Lernen. Zuletzt: ${set.lastStudiedAt ? esc(relativeTime(set.lastStudiedAt)) : 'noch nicht gelernt'}.</p>
      <div class="preview-summary"><h3>Kurzzusammenfassung</h3><p>${esc(summary)}</p></div>
      <div class="set-progress-head"><span>Dein Lernfortschritt</span><b>${stats.progress}%</b></div>
      <div class="progress-track" role="progressbar" aria-valuenow="${stats.progress}" aria-valuemin="0" aria-valuemax="100"><div class="progress-fill" style="width:${stats.progress}%"></div></div>
      <div class="detail-stats">
        <div class="detail-stat"><b>${stats.total}</b><span>Karten</span></div>
        <div class="detail-stat"><b>${stats.due}</b><span>fällig</span></div>
        <div class="detail-stat"><b>${stats.mastered}</b><span>gemeistert</span></div>
        <div class="detail-stat"><b>${formatDuration(set.minutes || 0)}</b><span>Lernzeit</span></div>
      </div>
      <div class="mode-switch" role="tablist" aria-label="Lernmodus" style="margin-top:16px">
        <button type="button" class="active" data-detail-mode="cards" role="tab" aria-selected="true">Karteikarten</button>
        <button type="button" data-detail-mode="quiz" role="tab" aria-selected="false">Quiz</button>
        <button type="button" data-detail-mode="write" role="tab" aria-selected="false">Selbst schreiben</button>
      </div>
      <label class="check-row"><input type="checkbox" id="detail-shuffle"> Reihenfolge mischen</label>
      ${stats.due < stats.total ? `<label class="check-row"><input type="checkbox" id="detail-due-only"> Nur fällige Karten (${stats.due})</label>` : ''}
      <div class="modal-actions">
        <button type="button" class="button secondary-button" data-favorite="${esc(id)}" aria-pressed="${!!set.favorite}">${set.favorite ? '★ Favorit' : '☆ Favorit'}</button>
        <span class="spacer"></span>
        <button type="button" class="button secondary-button" data-close>Schließen</button>
        <button type="button" class="button secondary-button" data-edit-set="${esc(id)}">Bearbeiten</button>
        <button type="button" class="button primary-button" id="detail-start" data-set-id="${esc(id)}">Jetzt lernen →</button>
      </div>`, { wide: true });

    $$('[data-detail-mode]').forEach(btn => btn.addEventListener('click', () => {
      detailMode = btn.dataset.detailMode;
      $$('[data-detail-mode]').forEach(b => { b.classList.toggle('active', b === btn); b.setAttribute('aria-selected', String(b === btn)); });
      const names = { cards: 'Jetzt lernen →', quiz: 'Quiz starten →', write: 'Schreibübung starten →' };
      $('#detail-start').textContent = names[detailMode];
    }));
    $('#detail-start').addEventListener('click', () => {
      startStudy(id, detailMode, {
        shuffle: $('#detail-shuffle')?.checked || false,
        dueOnly: $('#detail-due-only')?.checked || false
      });
    });
  }

  function editCardRowHtml(card, index) {
    return `<fieldset class="edit-card-row" data-card-id="${esc(card.id)}">
      <legend>Karte ${index + 1}</legend>
      <div class="manual-card-row-head"><span></span><button type="button" class="remove-card-btn" aria-label="Karte ${index + 1} entfernen">Karte entfernen</button></div>
      <div class="form-field"><label>Frage</label><input data-edit-q maxlength="220" value="${esc(card.q)}" required></div>
      <div class="form-field"><label>Antwort</label><textarea data-edit-a rows="3" required>${esc(card.a)}</textarea></div>
    </fieldset>`;
  }
  function editSetModal(id) {
    const set = getSet(id); if (!set) return;
    openModal(`<div class="modal-kicker">LERNSET VERWALTEN</div>
      <h2 id="modal-title">${esc(set.title)} bearbeiten</h2>
      <p class="modal-intro">Korrigiere Fragen oder Antworten, füge Karten hinzu oder lösche das Set. Deine Fortschrittsdaten bleiben erhalten.</p>
      <form id="edit-set-form">
        <div class="form-row">
          <div class="form-field"><label for="edit-title">Titel</label><input id="edit-title" maxlength="70" value="${esc(set.title)}" required></div>
          <div class="form-field"><label for="edit-subject">Fach</label><select id="edit-subject">${state.subjects.map(s => `<option value="${esc(s)}" ${s === set.subject ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div>
        </div>
        <div class="form-field"><label for="edit-summary">Zusammenfassung</label><textarea id="edit-summary" rows="3" style="min-height:76px">${esc(set.summary || '')}</textarea></div>
        <div class="edit-card-list" id="edit-card-list">
          ${set.cards.map((c, i) => editCardRowHtml(c, i)).join('')}
        </div>
        <button type="button" class="button secondary-button add-card-btn" id="add-edit-card">+ Karte hinzufügen</button>
        <div class="modal-actions">
          <button type="button" class="button secondary-button danger-button" data-delete-set="${esc(id)}">Löschen</button>
          <button type="button" class="button secondary-button" data-duplicate-set="${esc(id)}">Duplizieren</button>
          <span class="spacer"></span>
          <button type="button" class="button secondary-button" data-close>Abbrechen</button>
          <button type="submit" class="button primary-button">Änderungen speichern</button>
        </div>
      </form>`, { wide: true });

    $('#add-edit-card').addEventListener('click', () => {
      const list = $('#edit-card-list');
      const idx = list.querySelectorAll('.edit-card-row').length;
      list.insertAdjacentHTML('beforeend', editCardRowHtml({ id: '', q: '', a: '' }, idx));
      list.lastElementChild.querySelector('[data-edit-q]').focus();
    });

    $('#edit-set-form').addEventListener('submit', e => {
      e.preventDefault();
      const title = $('#edit-title').value.trim();
      if (!title) { toast('Bitte gib dem Lernset einen Titel.', 'error'); return; }
      const cards = $$('#edit-card-list .edit-card-row').map(row => {
        const q = row.querySelector('[data-edit-q]').value.trim();
        const a = row.querySelector('[data-edit-a]').value.trim();
        const existing = set.cards.find(c => c.id === row.dataset.cardId);
        return existing ? { ...existing, q, a } : { id: uid('c'), q, a };
      }).filter(c => c.q && c.a);
      if (!cards.length) { toast('Ein Lernset braucht mindestens eine Karte mit Frage und Antwort.', 'error'); return; }
      set.title = title;
      set.subject = $('#edit-subject').value;
      set.summary = $('#edit-summary').value.trim();
      set.cards = cards;
      set.color = state.subjectColors[set.subject] || set.color || 'custom';
      set.icon = COLOR_ICONS[set.color] || set.icon;
      // Kartenstatus für entfernte Karten aufräumen
      if (state.cardState?.[id]) {
        const valid = new Set(cards.map(c => c.id));
        Object.keys(state.cardState[id]).forEach(cid => { if (!valid.has(cid)) delete state.cardState[id][cid]; });
      }
      save(); closeModal(); renderAll();
      toast('Lernset aktualisiert.');
      openSetDetail(id);
    });
  }

  function deleteSet(id) {
    const set = getSet(id); if (!set) return;
    openConfirm({
      title: 'Lernset löschen?',
      text: `„${set.title}" wird endgültig gelöscht – inklusive Fortschritt und Wiederholungsdaten. Diese Aktion kann nicht rückgängig gemacht werden.`,
      confirmLabel: 'Endgültig löschen', danger: true,
      onConfirm: () => {
        state.sets = state.sets.filter(s => s.id !== id);
        state.recent = (state.recent || []).filter(x => x !== id);
        if (state.cardState) delete state.cardState[id];
        save(); renderAll();
        toast('Lernset gelöscht.');
      }
    });
  }
  function duplicateSet(id) {
    const set = getSet(id); if (!set) return;
    const copy = clone(set);
    copy.id = uid('set');
    copy.title = `${set.title} (Kopie)`.slice(0, 70);
    copy.favorite = false; copy.minutes = 0;
    copy.createdAt = Date.now(); copy.lastStudiedAt = null;
    copy.cards = set.cards.map(c => ({ ...clone(c), id: uid('c') }));
    state.sets.unshift(copy);
    save(); renderAll();
    toast('Lernset wurde dupliziert.');
    openSetDetail(copy.id);
  }

  function addSubjectModal() {
    let chosenColor = nextSubjectColor();
    openModal(`<div class="modal-kicker">NEUES FACH</div>
      <h2 id="modal-title">Fach hinzufügen</h2>
      <p class="modal-intro">Fächer helfen dir, deine Lernsets zu sortieren. Wähle eine Farbe, die zu deinem Fach passt.</p>
      <form id="add-subject-form">
        <div class="form-field"><label for="new-subject-modal-name">Name</label><input id="new-subject-modal-name" maxlength="30" placeholder="z. B. Mathe, Physik, Spanisch …" required data-autofocus></div>
        <div class="form-field"><label>Farbe</label>
          <div class="color-swatches" role="radiogroup" aria-label="Farbe wählen">
            ${PALETTE.map(c => `<button type="button" class="color-swatch swatch-${c} ${c === chosenColor ? 'selected' : ''}" data-swatch="${c}" role="radio" aria-checked="${c === chosenColor}" aria-label="Farbe ${c}">${COLOR_ICONS[c]}</button>`).join('')}
          </div>
        </div>
        <div class="modal-actions">
          <button type="button" class="button secondary-button" data-close>Abbrechen</button>
          <button type="submit" class="button primary-button">Fach hinzufügen</button>
        </div>
      </form>`);
    $$('[data-swatch]').forEach(btn => btn.addEventListener('click', () => {
      chosenColor = btn.dataset.swatch;
      $$('[data-swatch]').forEach(b => { b.classList.toggle('selected', b === btn); b.setAttribute('aria-checked', String(b === btn)); });
    }));
    $('#add-subject-form').addEventListener('submit', e => {
      e.preventDefault();
      const name = $('#new-subject-modal-name').value.trim().slice(0, 30);
      if (!name) return;
      if (state.subjects.some(s => s.toLocaleLowerCase('de-DE') === name.toLocaleLowerCase('de-DE'))) { toast('Dieses Fach gibt es bereits.', 'error'); return; }
      state.subjects.push(name);
      state.subjectColors[name] = chosenColor;
      save(); closeModal(); renderSubjects();
      toast(`Fach „${name}" hinzugefügt.`);
    });
  }

  function privacyModal() {
    openModal(`<div class="modal-kicker">DEINE PRIVATSPHÄRE</div>
      <h2 id="modal-title">Dein Lernraum. Deine Daten.</h2>
      <p class="modal-intro">OpenStudy ist für dein persönliches Lernen gemacht und arbeitet komplett auf diesem Gerät.</p>
      <div class="privacy-list">
        <div><b>Keine Uploads:</b> Texte und Dateien werden lokal im Browser verarbeitet und nie an einen Server gesendet.</div>
        <div><b>Lokale Speicherung:</b> Lernsets und Fortschritt liegen im localStorage dieses Browsers.</div>
        <div><b>Du hast die Kontrolle:</b> Über „Profil &amp; Einstellungen" kannst du deine Daten als JSON exportieren, importieren oder vollständig löschen.</div>
        <div><b>Hinweis:</b> Für sensible Inhalte solltest du ein privates Gerät nutzen. Ein Konto oder Cloud-Sync ist bewusst nicht enthalten.</div>
      </div>
      <div class="modal-actions"><button class="button primary-button" data-close data-autofocus>Verstanden</button></div>`);
  }

  function shortcutsModal() {
    openModal(`<div class="modal-kicker">TASTATUR</div>
      <h2 id="modal-title">Kürzel für schnelleres Lernen</h2>
      <p class="modal-intro">Mit der Tastatur musst du die Maus beim Lernen kaum anfassen.</p>
      <div class="kbd-table">
        <div><span>Suche öffnen</span><span><kbd>⌘</kbd> + <kbd>K</kbd> <small>(Windows: Strg + K)</small></span></div>
        <div><span>Karteikarte umdrehen</span><kbd>Leertaste</kbd></div>
        <div><span>Bewerten: Nochmal / Schwer / Gewusst / Leicht</span><span><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> <kbd>4</kbd></span></div>
        <div><span>Dialog schließen</span><kbd>Esc</kbd></div>
        <div><span>Diese Übersicht</span><kbd>?</kbd></div>
      </div>
      <div class="modal-actions"><button class="button primary-button" data-close data-autofocus>Alles klar</button></div>`);
  }

  function dueModal() {
    const rows = state.sets
      .map(s => ({ set: s, due: dueCardsOf(s).length, stats: setStats(s) }))
      .filter(x => x.due > 0)
      .sort((a, b) => b.due - a.due);
    const total = rows.reduce((a, x) => a + x.due, 0);
    openModal(`<div class="modal-kicker">HEUTE FÄLLIG</div>
      <h2 id="modal-title">${total ? `${total} Karte${total === 1 ? '' : 'n'} warten auf dich` : 'Alles erledigt!'}</h2>
      <p class="modal-intro">${total ? 'Diese Karten sind nach deinem Wiederholungsplan jetzt fällig. Kurz wiederholen – dann bleiben sie lange im Gedächtnis.' : 'Aktuell ist keine Karte fällig. Stark! Komm später wieder oder lerne ein Set zur Vertiefung erneut.'}</p>
      ${rows.length ? `<div class="due-list">${rows.map(({ set, due }) => `
        <div class="due-row">${iconHtml(set)}
          <div class="due-info"><b>${esc(set.title)}</b><small>${esc(set.subject)} · ${due} fällig · ≈ ${Math.max(2, Math.round(due * 1.5))} min</small></div>
          <button class="button primary-button" data-due-start="${esc(set.id)}">Lernen →</button>
        </div>`).join('')}</div>` : ''}
      <div class="modal-actions">
        <button type="button" class="button secondary-button" data-close>Schließen</button>
        ${total ? '' : `<button type="button" class="button primary-button" data-go-home-close>Zur Übersicht</button>`}
      </div>`);
  }

  function settingsModal() {
    const goal = Number(state.settings.dailyGoal) || 20;
    const theme = state.settings.theme || 'system';
    openModal(`<div class="modal-kicker">PROFIL &amp; EINSTELLUNGEN</div>
      <h2 id="modal-title">Schön, dass du da bist.</h2>
      <p class="modal-intro">Du nutzt OpenStudy ohne Konto. Passe deinen Lernraum an – alles bleibt auf diesem Gerät.</p>
      <form id="settings-form">
        <div class="settings-section-title">Dein Profil</div>
        <div class="form-field"><label for="settings-name">Name (für Begrüßung &amp; Avatar)</label><input id="settings-name" maxlength="30" placeholder="z. B. Lena" value="${esc(state.settings.name || '')}" data-autofocus></div>
        <div class="settings-section-title">Tagesziel</div>
        <div class="form-field"><label for="settings-goal">Wie viele Minuten möchtest du täglich lernen?</label>
          <div class="range-row"><input type="range" id="settings-goal" min="5" max="120" step="5" value="${goal}"><span class="range-value" id="settings-goal-value">${goal} min</span></div>
        </div>
        <div class="settings-section-title">Farbschema</div>
        <div class="theme-options" role="radiogroup" aria-label="Farbschema">
          ${[['light', '☀ Hell'], ['system', '◐ System'], ['dark', '☾ Dunkel']].map(([v, label]) =>
            `<button type="button" class="theme-option ${theme === v ? 'selected' : ''}" data-theme-choice="${v}" role="radio" aria-checked="${theme === v}">${label}</button>`).join('')}
        </div>
        <div class="settings-section-title">Deine Daten</div>
        <div class="privacy-list" style="margin-top:0">
          <div><b>${state.sets.length}</b> Lernsets · <b>${state.cardsReviewedTotal || 0}</b> wiederholte Karten · <b>${formatDuration(state.minutesTotal || 0)}</b> Lernzeit insgesamt</div>
        </div>
        <div style="display:flex;gap:9px;flex-wrap:wrap">
          <button type="button" class="button secondary-button" id="export-data">⬇ Daten exportieren (JSON)</button>
          <label class="button secondary-button" for="import-data-file" style="cursor:pointer">⬆ Daten importieren</label>
          <input type="file" id="import-data-file" accept=".json,application/json" hidden>
        </div>
        <p class="field-help" style="margin-top:9px">Tipp: Exportiere regelmäßig ein Backup, bevor du Browserdaten löschst.</p>
        <div class="modal-actions">
          <button type="button" class="button danger-button" id="reset-data">Alle Daten löschen</button>
          <span class="spacer"></span>
          <button type="button" class="button secondary-button" data-close>Abbrechen</button>
          <button type="submit" class="button primary-button">Speichern</button>
        </div>
      </form>`, { wide: true });

    let chosenTheme = theme;
    const range = $('#settings-goal');
    range.addEventListener('input', () => { $('#settings-goal-value').textContent = `${range.value} min`; });
    $$('[data-theme-choice]').forEach(btn => btn.addEventListener('click', () => {
      chosenTheme = btn.dataset.themeChoice;
      $$('[data-theme-choice]').forEach(b => { b.classList.toggle('selected', b === btn); b.setAttribute('aria-checked', String(b === btn)); });
    }));

    $('#export-data').addEventListener('click', exportData);
    $('#import-data-file').addEventListener('change', async e => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        if (!data || !Array.isArray(data.sets)) { toast('Ungültige Datei: Kein OpenStudy-Export gefunden.', 'error'); return; }
        openConfirm({
          title: 'Daten importieren?',
          text: 'Der Import ersetzt deine aktuellen Lernsets und Fortschrittsdaten auf diesem Gerät durch die Datei. Vorheriges Backup empfohlen.',
          confirmLabel: 'Importieren', danger: true,
          onConfirm: () => {
            state = normalizeImported(data);
            save(); renderAll(); closeModal();
            toast('Daten wurden importiert.');
          }
        });
      } catch { toast('Datei konnte nicht gelesen werden.', 'error'); }
    });

    $('#reset-data').addEventListener('click', () => {
      openConfirm({
        title: 'Alle Daten löschen?',
        text: 'Alle Lernsets, Fortschritte und Einstellungen werden auf diesem Gerät gelöscht und durch die Beispieldaten ersetzt.',
        confirmLabel: 'Alles löschen', danger: true,
        onConfirm: () => {
          try { localStorage.removeItem(STORE_KEY); localStorage.removeItem(LEGACY_KEY); } catch { /* ignore */ }
          state = freshDefaults();
          save(); renderAll(); closeModal();
          toast('Dein lokaler Lernraum wurde zurückgesetzt.');
        }
      });
    });

    $('#settings-form').addEventListener('submit', e => {
      e.preventDefault();
      state.settings.name = $('#settings-name').value.trim().slice(0, 30);
      state.settings.dailyGoal = clamp(Number(range.value) || 20, 5, 120);
      state.settings.theme = chosenTheme;
      save(); applyTheme(); closeModal(); renderHome();
      toast('Einstellungen gespeichert.');
    });
  }

  function exportData() {
    const blob = new Blob([JSON.stringify({ ...state, exportedAt: new Date().toISOString() }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `openstudy-export-${localDateKey()}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Export wurde heruntergeladen.');
  }
  function normalizeImported(data) {
    const base = freshDefaults();
    const merged = { ...base, ...data, version: 2 };
    merged.settings = { ...base.settings, ...(data.settings || {}) };
    if (!Array.isArray(merged.subjects) || !merged.subjects.length) merged.subjects = [...new Set(merged.sets.map(s => s.subject || 'Allgemein'))];
    if (!merged.subjectColors || typeof merged.subjectColors !== 'object') merged.subjectColors = { ...DEFAULT_SUBJECT_COLORS };
    if (!merged.cardState || typeof merged.cardState !== 'object') merged.cardState = {};
    if (!merged.weekLog || typeof merged.weekLog !== 'object') merged.weekLog = {};
    if (!merged.cardLog || typeof merged.cardLog !== 'object') merged.cardLog = {};
    merged.sets = merged.sets.map(s => {
      ensureCardIds(s);
      return {
        id: s.id || uid('set'), title: s.title || 'Mein Lernset', subject: s.subject || 'Allgemein',
        color: s.color || merged.subjectColors[s.subject] || 'custom', icon: s.icon || COLOR_ICONS[s.color || 'custom'] || '✳',
        summary: s.summary || '', cards: Array.isArray(s.cards) ? s.cards : [],
        favorite: !!s.favorite, minutes: Number(s.minutes) || 0,
        createdAt: Number(s.createdAt) || Date.now(), lastStudiedAt: s.lastStudiedAt || null
      };
    }).filter(s => s.cards.length > 0);
    return merged;
  }

  /* ---------- 7) Lern-Engine ---------- */
  function buildOptions(set, card) {
    if (Array.isArray(card.options) && card.options.length >= 2) {
      const correctIdx = Number.isInteger(card.correctIndex) ? card.correctIndex : 0;
      return shuffle(card.options.map((text, i) => ({ text, correct: i === correctIdx })));
    }
    const correctText = shortExtract(card.a);
    const distractors = [];
    for (const other of shuffle(set.cards.filter(c => c.id !== card.id))) {
      const text = shortExtract(other.a);
      if (text.toLocaleLowerCase('de-DE') !== correctText.toLocaleLowerCase('de-DE') && !distractors.includes(text)) distractors.push(text);
      if (distractors.length >= 3) break;
    }
    while (distractors.length < 3) distractors.push('Diese Aussage gehört nicht zu diesem Thema.');
    return shuffle([{ text: correctText, correct: true }, ...distractors.slice(0, 3).map(text => ({ text, correct: false }))]);
  }

  function startStudy(id, mode = 'cards', opts = {}) {
    const set = getSet(id);
    if (!set || !set.cards.length) { toast('Dieses Lernset enthält noch keine Karten.', 'error'); return; }
    let pool = opts.dueOnly ? dueCardsOf(set) : [...set.cards];
    if (!pool.length && opts.dueOnly) { toast('Aktuell sind keine Karten fällig – stark!'); return; }
    if (opts.shuffle || mode !== 'cards') pool = shuffle(pool);
    if (opts.limit) pool = pool.slice(0, opts.limit);
    study = {
      setId: id, mode,
      queue: pool.map(c => c.id),
      index: 0, flipped: false, answered: false, revealed: false,
      correctCount: 0, reviewed: 0, requeues: {},
      mistakes: [], startedAt: Date.now()
    };
    renderStudy();
    if (studyTimer) clearInterval(studyTimer);
    studyTimer = setInterval(() => {
      const el = $('#study-timer');
      if (el && study) el.textContent = formatClock(Date.now() - study.startedAt);
    }, 1000);
  }

  function currentCard() {
    if (!study) return null;
    const set = getSet(study.setId);
    const cardId = study.queue[study.index];
    return { set, card: set?.cards.find(c => c.id === cardId) || null };
  }

  function renderStudy() {
    if (!study) return;
    const { set, card } = currentCard();
    if (!card) { finishStudy(); return; }
    const count = study.queue.length;
    const pct = Math.round(study.index / count * 100);
    let html = `<div class="modal-kicker">${esc(set.subject).toLocaleUpperCase('de-DE')} · ${esc(set.title)}</div>
      <h2 id="modal-title">${study.mode === 'quiz' ? 'Wissen testen' : study.mode === 'write' ? 'Selbst schreiben' : 'Karteikarten wiederholen'}</h2>
      <div class="study-progress"><div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div><span>${study.index + 1} / ${count}</span></div>
      <div class="study-meta-row"><span>⏱ <span id="study-timer">${formatClock(Date.now() - study.startedAt)}</span></span><span>${study.reviewed ? `${study.correctCount}/${study.reviewed} gewusst` : ''}</span></div>`;

    if (study.mode === 'cards') {
      html += `<div class="flashcard-wrap"><div class="flashcard ${study.flipped ? 'flipped' : ''}" id="flashcard" tabindex="0" role="button" aria-label="${study.flipped ? 'Antwort wird angezeigt. Erneut antippen zum Umdrehen.' : 'Frage wird angezeigt. Antippen zum Umdrehen.'}">
        <small>${study.flipped ? 'ANTWORT' : 'FRAGE'}</small><p>${esc(study.flipped ? card.a : card.q)}</p>
        <span class="flip-hint">${study.flipped ? 'Wie sicher bist du dir?' : 'Tippen oder Leertaste zum Umdrehen'}</span></div></div>
        <div class="study-controls"><button class="control-link" data-close>Beenden</button>
        ${study.flipped ? ratingButtonsHtml() : `<button class="button primary-button" id="flip-card" data-autofocus>Antwort ansehen <span aria-hidden="true">↗</span></button>`}
        </div>`;
    } else if (study.mode === 'quiz') {
      if (!study.options) study.options = buildOptions(set, card);
      const letters = ['A', 'B', 'C', 'D'];
      html += `<p class="quiz-question">${esc(card.q)}</p>
        <div class="quiz-options">${study.options.map((o, i) =>
          `<button class="quiz-option" data-answer="${i}" ${study.answered ? 'disabled' : ''}><span class="opt-letter" aria-hidden="true">${letters[i]}</span><span>${esc(o.text)}</span></button>`).join('')}</div>
        <div class="quiz-feedback ${study.answered ? (study.lastCorrect ? 'ok' : 'wrong') : ''}" id="quiz-feedback">${study.answered ? esc(study.feedback || '') : ''}</div>
        <div class="study-controls"><button class="control-link" data-close>Beenden</button>
        <button class="button primary-button ${study.answered ? '' : 'hidden'}" id="next-question" data-autofocus>${study.index === count - 1 ? 'Ergebnis ansehen' : 'Nächste Frage'} →</button></div>`;
    } else { // write
      html += `<p class="quiz-question">${esc(card.q)}</p>
        ${study.revealed
          ? `<div class="preview-summary" style="margin-top:0"><h3>Antwort</h3><p>${esc(card.a)}</p></div>
             <div class="quiz-feedback ${study.lastCorrect ? 'ok' : 'wrong'}" style="margin-top:0">${esc(study.feedback || '')}</div>
             <div class="study-controls"><button class="control-link" data-close>Beenden</button>${ratingButtonsHtml(true)}</div>`
          : `<form id="write-form"><div class="write-input-row">
               <input id="write-input" data-autofocus placeholder="Schreibe die Antwort aus dem Kopf …" autocomplete="off" aria-label="Deine Antwort">
               <button type="submit" class="button primary-button">Prüfen</button>
             </div>
             <p class="field-help" style="margin-top:9px">Nicht ganz sicher? Vergleiche danach ehrlich mit der Antwort und bewerte dich selbst.</p></form>
             <div class="study-controls"><button class="control-link" data-close>Beenden</button>
             <button class="button secondary-button" id="write-show">Antwort zeigen</button></div>`}`;
    }
    openModal(html);
    // Nach dem Rendern fokussieren (ohne Eingabefokus zu verlieren)
    if (study.mode === 'write' && !study.revealed) $('#write-input')?.focus();
    else if (study.mode === 'cards' && !study.flipped) $('#flip-card')?.focus();
    else if (study.mode === 'quiz' && !study.answered) $('.quiz-option:not(:disabled)')?.focus();
    const writeForm = $('#write-form');
    if (writeForm) writeForm.addEventListener('submit', e => { e.preventDefault(); checkWrite(); });
    const showBtn = $('#write-show');
    if (showBtn) showBtn.addEventListener('click', () => revealWrite(null));
  }

  function ratingButtonsHtml(compact = false) {
    return `<div class="remember-buttons" role="group" aria-label="Selbstbewertung">
      <button class="rate-again" data-rate="again">Nochmal<small>neu lernen</small></button>
      <button class="rate-hard" data-rate="hard">Schwer<small>≥ 1 Tag</small></button>
      <button class="rate-good" data-rate="good" data-autofocus>Gewusst ✓<small>≥ 1 Tag</small></button>
      ${compact ? '' : `<button class="rate-easy" data-rate="easy">Leicht<small>≥ 4 Tage</small></button>`}
    </div>`;
  }

  function flipCard() {
    if (!study || study.mode !== 'cards') return;
    study.flipped = !study.flipped;
    renderStudy();
  }
  function recordRating(rating) {
    const { set, card } = currentCard();
    if (!set || !card) return;
    const prev = getCardState(set.id, card.id);
    setCardState(set.id, card.id, scheduleRating(prev, rating));
    set.lastStudiedAt = Date.now();
    addRecent(set.id);
    study.reviewed++;
    if (rating === 'good' || rating === 'easy') study.correctCount++;
    if (rating === 'again') {
      if (!study.mistakes.includes(card.id)) study.mistakes.push(card.id);
      const times = study.requeues[card.id] || 0;
      if (times < 2) { study.requeues[card.id] = times + 1; study.queue.push(card.id); }
    }
    save();
  }
  function rateCard(rating) {
    if (!study) return;
    recordRating(rating);
    study.index++; study.flipped = false; study.revealed = false; study.options = null; study.answered = false;
    if (study.index >= study.queue.length) finishStudy(); else renderStudy();
  }
  function answerQuiz(choice) {
    if (!study || study.answered || !study.options) return;
    const { set, card } = currentCard();
    const chosen = study.options[choice];
    study.answered = true;
    study.lastCorrect = !!chosen?.correct;
    study.feedback = study.lastCorrect ? 'Richtig! Gut behalten.' : `Noch nicht ganz. ${card.a}`;
    recordRating(study.lastCorrect ? 'good' : 'again');
    // recordRating hat bei „again“ die Karte ans Sitzungsende angehängt – im Quiz-Modus kein Requeue,
    // stattdessen nur als Fehler vormerken (bereits in mistakes enthalten). Queue-Korrektur:
    if (!study.lastCorrect && study.queue[study.queue.length - 1] === card.id && study.requeues[card.id]) {
      study.queue.pop(); study.requeues[card.id]--;
    }
    // Optik ohne komplettes Neu-Rendern (Fokus bleibt erhalten)
    $$('[data-answer]').forEach((b, i) => {
      b.disabled = true;
      if (study.options[i].correct) b.classList.add('correct');
      else if (i === choice) b.classList.add('incorrect');
    });
    const fb = $('#quiz-feedback');
    if (fb) { fb.textContent = study.feedback; fb.className = `quiz-feedback ${study.lastCorrect ? 'ok' : 'wrong'}`; }
    const next = $('#next-question');
    if (next) { next.classList.remove('hidden'); next.focus(); }
  }
  function nextQuestion() {
    if (!study) return;
    study.index++; study.answered = false; study.options = null; study.lastCorrect = null; study.feedback = '';
    if (study.index >= study.queue.length) finishStudy(); else renderStudy();
  }
  function checkWrite() {
    if (!study || study.revealed) return;
    const { card } = currentCard();
    const value = $('#write-input')?.value || '';
    const ok = answerMatches(value, card.a);
    study.lastCorrect = ok;
    study.feedback = ok ? 'Richtig – sehr gut erinnert!' : 'Noch nicht ganz. Vergleiche mit der Antwort unten und bewerte dich ehrlich.';
    study.revealed = true;
    renderStudy();
  }
  function revealWrite(correct) {
    if (!study || study.revealed) return;
    study.revealed = true;
    study.lastCorrect = correct;
    study.feedback = correct === null ? 'Antwort gezeigt – bewerte dich selbst:' : correct ? 'Richtig!' : 'Nicht gewusst – kein Problem, gleich nochmal.';
    renderStudy();
  }

  function finishStudy() {
    if (!study) return;
    const done = study;
    const set = getSet(done.setId);
    const elapsedSec = Math.max(0, (Date.now() - done.startedAt) / 1000);
    const mins = elapsedSec / 60;
    const minsDisplay = Math.max(1, Math.round(mins));
    const todayKey = localDateKey();
    state.weekLog = state.weekLog || {};
    state.cardLog = state.cardLog || {};
    state.weekLog[todayKey] = (state.weekLog[todayKey] || 0) + mins;
    state.cardLog[todayKey] = (state.cardLog[todayKey] || 0) + done.reviewed;
    state.minutesTotal = (state.minutesTotal || 0) + mins;
    state.cardsReviewedTotal = (state.cardsReviewedTotal || 0) + done.reviewed;
    if (set) {
      set.minutes = (set.minutes || 0) + mins;
      set.lastStudiedAt = Date.now();
      addRecent(set.id);
    }
    trimLogs();
    study = null;
    if (studyTimer) { clearInterval(studyTimer); studyTimer = null; }
    save();
    renderHome(); renderLibrary(); renderProgress(); renderSubjects();

    const stats = set ? setStats(set) : null;
    const pctCorrect = done.reviewed ? Math.round(done.correctCount / done.reviewed * 100) : 0;
    const mistakeCards = (set && done.mistakes.length)
      ? [...new Set(done.mistakes)].map(cid => set.cards.find(c => c.id === cid)).filter(Boolean)
      : [];
    const headline = done.mode === 'quiz'
      ? `${done.correctCount} von ${done.reviewed} Fragen richtig`
      : `${done.reviewed} Karte${done.reviewed === 1 ? '' : 'n'} wiederholt`;
    openModal(`<div class="session-done">
      <span aria-hidden="true">✓</span>
      <div class="modal-kicker">LERNEINHEIT ABGESCHLOSSEN</div>
      <h2 id="modal-title">Richtig gut gemacht!</h2>
      <p>${esc(headline)}${done.mode === 'quiz' ? ` (${pctCorrect}%)` : ` · ${done.correctCount} davon gewusst`}. Jeder Wiederholungsschritt bringt dich weiter.</p>
      <div class="session-stats">
        <div class="detail-stat"><b>${minsDisplay} min</b><span>Lernzeit</span></div>
        <div class="detail-stat"><b>${done.reviewed}</b><span>Karten</span></div>
        <div class="detail-stat"><b>${stats ? stats.progress : 0}%</b><span>${esc(set?.title || '')}</span></div>
      </div>
      ${mistakeCards.length ? `<h3 style="font-size:13.5px;text-align:left;margin:14px 0 8px">Diese Karten brauchen noch etwas:</h3>
      <div class="mistake-list">${mistakeCards.slice(0, 6).map(c => `<div class="mistake-item"><b>${esc(c.q)}</b><span>${esc(c.a)}</span></div>`).join('')}</div>` : ''}
      <div class="modal-actions" style="justify-content:center">
        ${mistakeCards.length ? `<button class="button secondary-button" id="again-mistakes">Falsche nochmal üben</button>` : ''}
        <button class="button primary-button" data-close data-autofocus>Weiter so →</button>
      </div>
    </div>`);
    if (mistakeCards.length) {
      $('#again-mistakes').addEventListener('click', () => {
        const ids = mistakeCards.map(c => c.id);
        study = null;
        startStudy(set.id, done.mode === 'write' ? 'write' : done.mode, {});
        // Queue durch die Fehlerkarten ersetzen
        if (study) { study.queue = ids; study.index = 0; study.options = null; study.answered = false; study.flipped = false; study.revealed = false; study.mistakes = []; study.reviewed = 0; study.correctCount = 0; study.startedAt = Date.now(); renderStudy(); }
      });
    }
  }

  /* ---------- 8) Theme, Sidebar, Events, Init ---------- */
  function applyTheme() {
    const pref = state.settings.theme || 'system';
    const resolved = pref === 'system'
      ? (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : pref;
    document.documentElement.dataset.theme = resolved;
    const meta = $('#meta-theme-color');
    if (meta) meta.content = resolved === 'dark' ? '#141624' : '#6558d3';
  }
  function closeSidebarMobile() {
    $('#sidebar')?.classList.remove('mobile-open');
    $('#sidebar-scrim')?.classList.add('hidden');
    $('#mobile-menu')?.setAttribute('aria-expanded', 'false');
  }

  function bindEvents() {
    // Backdrop & Close-Button
    $('#modal-close').addEventListener('click', closeModal);
    $('#modal-backdrop').addEventListener('click', e => { if (e.target === $('#modal-backdrop')) closeModal(); });

    // Zentrale Klick-Delegation
    document.addEventListener('click', e => {
      const t = e.target;
      const closest = sel => t.closest(sel);

      // Study-spezifisch zuerst
      if (closest('#flashcard')) { flipCard(); return; }
      if (closest('#flip-card')) { flipCard(); return; }
      const rate = closest('[data-rate]');
      if (rate) { rateCard(rate.dataset.rate); return; }
      const answer = closest('[data-answer]');
      if (answer && !answer.disabled) { answerQuiz(Number(answer.dataset.answer)); return; }
      if (closest('#next-question')) { nextQuestion(); return; }
      if (closest('#write-show')) return; // Listener wird in renderStudy gesetzt

      const dueStart = closest('[data-due-start]');
      if (dueStart) { startStudy(dueStart.dataset.dueStart, 'cards', { dueOnly: true }); return; }
      if (closest('[data-go-home-close]')) { closeModal(); goPage('home'); return; }

      const removeBtn = closest('.remove-card-btn');
      if (removeBtn) {
        const row = removeBtn.closest('.manual-card-row, .edit-card-row');
        if (row) {
          if (row.classList.contains('manual-card-row') && $$('#manual-cards .manual-card-row').length <= 1) {
            row.querySelector('[data-manual-q]').value = '';
            row.querySelector('[data-manual-a]').value = '';
          } else row.remove();
          renumberManualRows();
          $$('#edit-card-list .edit-card-row').forEach((r, i) => { const leg = r.querySelector('legend'); if (leg) leg.textContent = `Karte ${i + 1}`; });
        }
        return;
      }
      if (closest('#add-manual-card')) {
        const wrap = $('#manual-cards');
        wrap.insertAdjacentHTML('beforeend', manualCardRowHtml(wrap.children.length + 1));
        renumberManualRows();
        wrap.lastElementChild.querySelector('[data-manual-q]').focus();
        return;
      }

      const pageBtn = closest('[data-page]');
      if (pageBtn) { e.preventDefault(); goPage(pageBtn.dataset.page); return; }
      const go = closest('[data-go]');
      if (go) { goPage(go.dataset.go); return; }

      if (closest('#new-set, #library-new, #empty-create, #hero-upload, #bottom-new-set') || closest('[data-new]')) { newSetModal(); return; }
      if (closest('[data-close]')) { closeModal(); return; }

      const edit = closest('[data-edit-set]');
      if (edit) { editSetModal(edit.dataset.editSet); return; }
      const dup = closest('[data-duplicate-set]');
      if (dup) { duplicateSet(dup.dataset.duplicateSet); return; }
      const del = closest('[data-delete-set]');
      if (del) { deleteSet(del.dataset.deleteSet); return; }

      const planStart = closest('[data-plan-start]');
      if (planStart) { startStudy(planStart.dataset.planStart, 'cards', { dueOnly: true }); return; }

      const studyBtn = closest('[data-study]');
      if (studyBtn) {
        e.stopPropagation();
        const set = getSet(studyBtn.dataset.study);
        startStudy(set.id, 'cards', { dueOnly: dueCardsOf(set).length > 0 });
        return;
      }
      const favorite = closest('[data-favorite]');
      if (favorite) {
        e.stopPropagation();
        const set = getSet(favorite.dataset.favorite);
        if (set) {
          set.favorite = !set.favorite;
          save(); renderHome(); renderLibrary();
          if (!$('#modal-backdrop').classList.contains('hidden')) openSetDetail(set.id);
          toast(set.favorite ? 'Als Favorit markiert.' : 'Favorit entfernt.');
        }
        return;
      }
      const open = closest('[data-open-set]');
      if (open) { openSetDetail(open.dataset.openSet); return; }

      const subject = closest('[data-subject]');
      if (subject) {
        activeSubject = subject.dataset.subject;
        activeFilter = 'Alle';
        renderSubjects();
        goPage('library');
        return;
      }
      if (closest('#quick-review')) {
        const candidates = state.sets.map(s => ({ s, due: dueCardsOf(s).length })).filter(x => x.due > 0).sort((a, b) => b.due - a.due);
        if (candidates.length) startStudy(candidates[0].s.id, 'cards', { dueOnly: true, shuffle: true, limit: 5 });
        else if (state.sets.length) toast('Aktuell keine fälligen Karten – stark gemacht!');
        else newSetModal();
        return;
      }
      if (closest('#add-subject')) { addSubjectModal(); return; }
      if (closest('#privacy-info')) { privacyModal(); return; }
      if (closest('#due-button')) { dueModal(); return; }
      if (closest('#shortcuts-button')) { shortcutsModal(); return; }
      if (closest('#theme-toggle')) {
        const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
        state.settings.theme = current === 'dark' ? 'light' : 'dark';
        save(); applyTheme();
        toast(state.settings.theme === 'dark' ? 'Dunkles Design aktiviert.' : 'Helles Design aktiviert.');
        return;
      }
      if (closest('#profile-button, #top-profile-button, #bottom-profile, #goal-settings')) { settingsModal(); return; }
      if (closest('#mobile-menu')) {
        const sb = $('#sidebar');
        const opening = !sb.classList.contains('mobile-open');
        sb.classList.toggle('mobile-open', opening);
        $('#sidebar-scrim').classList.toggle('hidden', !opening);
        $('#mobile-menu').setAttribute('aria-expanded', String(opening));
        return;
      }
      if (closest('#sidebar-scrim')) { closeSidebarMobile(); return; }

      const tab = closest('[data-filter]');
      if (tab) { activeFilter = tab.dataset.filter; renderLibrary(); return; }
      const period = closest('[data-range]');
      if (period) {
        progressRange = Number(period.dataset.range) || 7;
        $$('.period-btn').forEach(b => b.classList.toggle('active', b === period));
        renderProgress();
        return;
      }
      if (closest('#clear-filters, #empty-clear')) { clearFilters(); return; }
    });

    // Suche (Topbar + Bibliothek synchron halten)
    const syncSearch = value => {
      searchTerm = value;
      const g = $('#global-search'), l = $('#library-search');
      if (g && g.value !== value) g.value = value;
      if (l && l.value !== value) l.value = value;
      if (value && !$('#page-library').classList.contains('active-page')) goPage('library');
      renderLibrary();
    };
    $('#global-search')?.addEventListener('input', e => syncSearch(e.target.value));
    $('#library-search')?.addEventListener('input', e => syncSearch(e.target.value));
    $('#sort-select')?.addEventListener('change', renderLibrary);

    // Tastatur
    document.addEventListener('keydown', e => {
      const modalOpen = !$('#modal-backdrop').classList.contains('hidden');
      const target = e.target;
      const isTyping = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (window.innerWidth <= 760) { goPage('library'); setTimeout(() => $('#library-search')?.focus(), 60); }
        else $('#global-search')?.focus();
        return;
      }
      if (e.key === 'Escape' && modalOpen) { closeModal(); return; }
      if (modalOpen && e.key === 'Tab') {
        const focusable = $$('#modal button:not([disabled]), #modal input:not([disabled]), #modal select:not([disabled]), #modal textarea:not([disabled]), #modal [tabindex]:not([tabindex="-1"])')
          .filter(x => x.offsetParent !== null);
        if (focusable.length) {
          const first = focusable[0], last = focusable[focusable.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
        return;
      }
      if (!modalOpen && e.key === '?' && !isTyping) { shortcutsModal(); return; }
      if (!modalOpen && (e.key === 'Enter' || e.key === ' ') && target?.classList?.contains('set-card')) {
        e.preventDefault(); openSetDetail(target.dataset.openSet); return;
      }
      // Lernen per Tastatur
      if (modalOpen && study && !isTyping) {
        if (study.mode === 'cards') {
          if (e.key === ' ' || e.key === 'Enter') {
            // Nur umdrehen, wenn die Karte selbst (oder der Umdreh-Button) fokussiert ist –
            // sonst würde Leertaste auf Bewertungs-Buttons die Karte zurückdrehen.
            if (target?.closest?.('#flashcard') || target?.closest?.('#flip-card') || target === document.body) { e.preventDefault(); flipCard(); return; }
          }
          if (study.flipped && ['1', '2', '3', '4'].includes(e.key)) {
            rateCard({ '1': 'again', '2': 'hard', '3': 'good', '4': 'easy' }[e.key]); return;
          }
        } else if (study.mode === 'write' && study.revealed && ['1', '2', '3'].includes(e.key)) {
          rateCard({ '1': 'again', '2': 'hard', '3': 'good' }[e.key]); return;
        }
      }
    });

    // System-Farbschemawechsel live übernehmen
    window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
      if ((state.settings.theme || 'system') === 'system') applyTheme();
    });
  }

  function init() {
    applyTheme();
    renderAll();
    bindEvents();
  }
  if (typeof document !== 'undefined') init();

  // Für Node-Tests (rein funktional, ohne DOM)
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      makeCards, summarizeText, splitSentences, scheduleRating, cardStatus,
      computeStreak, computeLongestStreak, answerMatches, normalizeAnswer,
      localDateKey, addDaysKey, lastNDaysKeys, freshDefaults, migrateV1, shortExtract
    };
  }
})();
