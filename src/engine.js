((root) => {
  'use strict';

  const OpenStudy = (root.OpenStudy = root.OpenStudy || {});

  const STORE_VERSION = 2;

  const STOP_WORDS = new Set(
    (
      'aber alle allem allen aller alles als also am an andere anderem anderen anderer anderes ' +
      'auch auf aus außer bei beide beiden beim bereits bin bis bisher bist da dabei dadurch ' +
      'dafür dagegen daher damit danach dann daran darauf daraus darin darüber darum darunter ' +
      'das dass davon davor dazu dein deine deinem deinen deiner deines dem den denen denn ' +
      'dennoch der deren dessen deshalb dich die dies diese diesem diesen dieser dieses doch ' +
      'dort du durch eben ebenfalls eigentlich ein eine einem einen einer eines einige einigen ' +
      'einiger er erst es etwas euch euer für gegen genau gewesen gibt haben hat hatte hatten ' +
      'hier hin hinter ich ihm ihn ihnen ihr ihre ihrem ihren ihrer im in indem ins ist ja ' +
      'jede jedem jeden jeder jedes jedoch jetzt kann kein keine keinem keinen keiner können ' +
      'konnte man mehr mein meine meinem meinen meiner mich mir mit muss müssen nach nachdem ' +
      'neben nicht nichts noch nun nur ob oder ohne sehr sei sein seine seinem seinen seiner ' +
      'seit selbst sich sie sind so sogar solche solchen solcher soll sollen sollte sondern ' +
      'sowie über um und uns unser unsere unter vom von vor während war waren wäre was weder ' +
      'weg weil weiter weitere weiteren welche welchem welchen welcher welches wenn werden ' +
      'wie wieder will wir wird worden wurde wurden zu zum zur zwar zwischen zwei drei vier fünf ' +
      'bezeichnet besteht entsteht ermöglicht gehört bildet führt gilt zeigt nennt trägt gibt schneidet ' +
      'about above after again against all also among because been before being below between ' +
      'both could does doing down during each from further have having here hers herself himself ' +
      'into itself just more most other ought ours ourselves over same should some such than ' +
      'that their theirs them themselves then there these they this those through under until ' +
      'very were what when where which while with would your yours yourself'
    ).split(/\s+/)
  );

  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[ch]));
  }

  function uid(prefix = 'id') {
    const rand = Math.random().toString(36).slice(2, 8);
    return `${prefix}-${Date.now().toString(36)}-${rand}`;
  }

  function localDateKey(date = new Date()) {
    const d = date instanceof Date ? date : new Date(date);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function parseDateKey(key) {
    const parts = String(key || '').split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
    return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
  }

  function addDays(dateOrKey, days) {
    const base = typeof dateOrKey === 'string' ? parseDateKey(dateOrKey) || new Date() : new Date(dateOrKey);
    base.setHours(12, 0, 0, 0);
    base.setDate(base.getDate() + days);
    return localDateKey(base);
  }

  function diffDays(fromKey, toKey) {
    const a = parseDateKey(fromKey);
    const b = parseDateKey(toKey);
    if (!a || !b) return 0;
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }

  function formatRelativeDate(isoOrTimestamp, today = new Date()) {
    if (!isoOrTimestamp) return 'Neu erstellt';
    if (typeof isoOrTimestamp === 'string' && !/^\d{4}-\d{2}-\d{2}/.test(isoOrTimestamp)) {
      return isoOrTimestamp;
    }
    const d = new Date(isoOrTimestamp);
    if (Number.isNaN(d.getTime())) return 'Neu erstellt';
    const diffMs = today.getTime() - d.getTime();
    if (diffMs >= 0 && diffMs < 120000) return 'Gerade eben';
    const days = diffDays(localDateKey(d), localDateKey(today));
    if (days <= 0) return 'Heute';
    if (days === 1) return 'Gestern';
    if (days < 7) return `Vor ${days} Tagen`;
    if (days < 14) return 'Vor 1 Woche';
    if (days < 30) return `Vor ${Math.floor(days / 7)} Wochen`;
    return new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' }).format(d);
  }

  function formatDueLabel(card, todayKey = localDateKey()) {
    if (!card || !card.reps && card.box === 0 && !card.dueAt) return 'Neu';
    if (!card.dueAt) return 'Fällig';
    const delta = diffDays(todayKey, card.dueAt);
    if (delta < 0) return `Überfällig (${Math.abs(delta)} T.)`;
    if (delta === 0) return 'Heute fällig';
    if (delta === 1) return 'Morgen';
    if (delta < 30) return `In ${delta} Tagen`;
    const months = Math.round(delta / 30);
    return months === 1 ? 'In 1 Monat' : `In ${months} Monaten`;
  }

  function formatInterval(days) {
    if (days <= 0) return 'Jetzt';
    if (days === 1) return '1 Tag';
    if (days < 30) return `${days} Tage`;
    const months = Math.round(days / 30);
    return months === 1 ? '1 Monat' : `${months} Monate`;
  }

  function shuffle(array, rng = Math.random) {
    const out = array.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  // ---- Card & SM-2 Spaced Repetition ----

  function createCard(input = {}) {
    const options = Array.isArray(input.options)
      ? input.options.map((o) => String(o || '').trim()).filter(Boolean)
      : [];
    let correctAnswer = input.correctAnswer ? String(input.correctAnswer).trim() : '';
    if (!correctAnswer && options.length && typeof input.correctIndex === 'number' && options[input.correctIndex]) {
      correctAnswer = options[input.correctIndex];
    }
    return {
      id: input.id || uid('card'),
      q: String(input.q || '').trim(),
      a: String(input.a || '').trim(),
      hint: String(input.hint || '').trim(),
      options,
      correctAnswer,
      starred: Boolean(input.starred),
      box: clampInt(input.box, 0, 4, 0),
      ease: typeof input.ease === 'number' && Number.isFinite(input.ease)
        ? Math.max(1.3, Math.min(3.2, Number(input.ease.toFixed(2))))
        : 2.5,
      interval: clampInt(input.interval, 0, 365, 0),
      reps: clampInt(input.reps, 0, 9999, 0),
      lapses: clampInt(input.lapses, 0, 9999, 0),
      dueAt: input.dueAt || null,
      lastReviewedAt: input.lastReviewedAt || null
    };
  }

  function clampInt(val, min, max, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
  }

  /**
   * SM-2-inspired scheduler supporting ratings: 'again' | 'hard' | 'good' | 'easy'
   * Returns a brand-new updated card object without mutating the input.
   */
  function scheduleCard(card, rating, todayKey = localDateKey()) {
    const base = createCard(card);
    const nowIso = new Date().toISOString();
    let { ease, interval, reps, lapses, box } = base;

    if (rating === 'again') {
      reps = 0;
      lapses += 1;
      interval = 0;
      box = Math.min(1, box === 0 ? 1 : 1);
      ease = Math.max(1.3, Number((ease - 0.2).toFixed(2)));
      return { ...base, ease, interval, reps, lapses, box, dueAt: todayKey, lastReviewedAt: nowIso };
    }

    if (rating === 'hard') {
      ease = Math.max(1.3, Number((ease - 0.14).toFixed(2)));
      if (reps === 0) {
        interval = 1;
        reps = 1;
      } else {
        interval = Math.max(1, Math.round(Math.max(1, interval) * 1.2));
        reps += 1;
      }
      box = Math.max(1, Math.min(3, reps >= 2 ? 2 : 1));
    } else if (rating === 'easy') {
      ease = Math.min(3.2, Number((ease + 0.15).toFixed(2)));
      if (reps === 0) {
        interval = 4;
      } else if (reps === 1) {
        interval = 7;
      } else {
        interval = Math.min(180, Math.round(interval * ease * 1.3));
      }
      reps += 1;
      box = interval >= 10 || reps >= 2 ? 4 : 3;
    } else {
      // 'good'
      if (reps === 0) {
        interval = 1;
      } else if (reps === 1) {
        interval = 3;
      } else {
        interval = Math.min(180, Math.round(interval * ease));
      }
      reps += 1;
      if (interval >= 14 || reps >= 4) box = 4;
      else if (interval >= 5 || reps >= 3) box = 3;
      else if (reps >= 2) box = 2;
      else box = 1;
    }

    return {
      ...base,
      ease,
      interval,
      reps,
      lapses,
      box,
      dueAt: addDays(todayKey, interval),
      lastReviewedAt: nowIso
    };
  }

  function previewIntervals(card, todayKey = localDateKey()) {
    return {
      again: formatInterval(scheduleCard(card, 'again', todayKey).interval),
      hard: formatInterval(scheduleCard(card, 'hard', todayKey).interval),
      good: formatInterval(scheduleCard(card, 'good', todayKey).interval),
      easy: formatInterval(scheduleCard(card, 'easy', todayKey).interval)
    };
  }

  function getCardStatus(card) {
    const box = Number(card?.box) || 0;
    if (box >= 4) return 'mastered';
    if (box >= 1) return 'learning';
    return 'new';
  }

  function isCardDue(card, todayKey = localDateKey()) {
    if (!card) return false;
    if (!card.dueAt) return true; // New cards are ready to learn
    return diffDays(todayKey, card.dueAt) <= 0;
  }

  function computeSetStats(set, todayKey = localDateKey()) {
    const cards = Array.isArray(set?.cards) ? set.cards : [];
    const total = cards.length;
    if (!total) {
      return { total: 0, mastered: 0, learning: 0, fresh: 0, due: 0, overdue: 0, starred: 0, progress: 0 };
    }
    let mastered = 0;
    let learning = 0;
    let fresh = 0;
    let due = 0;
    let overdue = 0;
    let starred = 0;
    let scoreSum = 0;

    for (const card of cards) {
      const box = clampInt(card.box, 0, 4, 0);
      scoreSum += box / 4;
      if (box >= 4) mastered += 1;
      else if (box >= 1) learning += 1;
      else fresh += 1;

      if (card.starred) starred += 1;
      if (isCardDue(card, todayKey)) {
        due += 1;
        if (card.dueAt && diffDays(todayKey, card.dueAt) < 0) overdue += 1;
      }
    }

    return {
      total,
      mastered,
      learning,
      fresh,
      due,
      overdue,
      starred,
      progress: Math.round((scoreSum / total) * 100)
    };
  }

  function computeOverallMastery(sets, todayKey = localDateKey()) {
    let total = 0;
    let mastered = 0;
    let learning = 0;
    let fresh = 0;
    let due = 0;
    let starred = 0;
    for (const set of sets || []) {
      const s = computeSetStats(set, todayKey);
      total += s.total;
      mastered += s.mastered;
      learning += s.learning;
      fresh += s.fresh;
      due += s.due;
      starred += s.starred;
    }
    const masteredPct = total ? Math.round((mastered / total) * 100) : 0;
    const progressPct = total
      ? Math.round(
          sets.reduce(
            (sum, set) =>
              sum + (set.cards || []).reduce((cs, c) => cs + clampInt(c.box, 0, 4, 0) / 4, 0),
            0
          ) /
            total *
            100
        )
      : 0;
    return { total, mastered, learning, fresh, due, starred, masteredPct, progressPct };
  }

  function computeStreak(activityLog = {}, todayKey = localDateKey()) {
    const activeDay = (k) => (Number(activityLog[k]?.minutes) || 0) > 0 || (Number(activityLog[k]?.cards) || 0) > 0;
    let current = 0;
    let cursor = activeDay(todayKey) ? todayKey : addDays(todayKey, -1);
    while (activeDay(cursor)) {
      current += 1;
      cursor = addDays(cursor, -1);
      if (current > 1000) break;
    }
    // Longest streak across all logged days
    const keys = Object.keys(activityLog).filter(activeDay).sort();
    let best = current;
    let run = 0;
    let prev = null;
    for (const k of keys) {
      if (prev && diffDays(prev, k) === 1) run += 1;
      else run = 1;
      if (run > best) best = run;
      prev = k;
    }
    return { current, best, studiedToday: activeDay(todayKey) };
  }

  // ---- Quiz Question Builder ----

  function shortenForOption(text, maxLen = 135) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (clean.length <= maxLen) return clean;
    const cut = clean.slice(0, maxLen);
    const lastSpace = cut.lastIndexOf(' ');
    return `${(lastSpace > maxLen * 0.6 ? cut.slice(0, lastSpace) : cut).trim()} …`;
  }

  /**
   * Builds a guaranteed-accurate, shuffled multiple-choice question.
   * Uses explicit card.options + card.correctAnswer when present, otherwise picks plausible distractors.
   */
  function buildQuizQuestion(card, set, allSets = [], rng = Math.random) {
    const rawOpts = Array.isArray(card.options)
      ? card.options.map((o) => String(o || '').trim()).filter(Boolean)
      : [];

    if (rawOpts.length >= 2) {
      const unique = [];
      for (const o of rawOpts) {
        if (!unique.some((u) => u.toLocaleLowerCase('de') === o.toLocaleLowerCase('de'))) {
          unique.push(o);
        }
      }
      let target = card.correctAnswer ? String(card.correctAnswer).trim() : '';
      if (!target || !unique.includes(target)) {
        // Fallback: try matching against card.a
        const normA = card.a.toLocaleLowerCase('de');
        const found = unique.find((o) => normA.includes(o.toLocaleLowerCase('de')));
        target = found || unique[0];
      }
      const shuffled = shuffle(unique.slice(0, 4), rng);
      if (!shuffled.includes(target)) {
        shuffled[0] = target;
      }
      const finalOpts = shuffle(shuffled, rng);
      return {
        options: finalOpts,
        correctIndex: finalOpts.indexOf(target),
        correctText: target
      };
    }

    // Generate distractors from other cards in same set first, then other sets
    const correctText = shortenForOption(card.a);
    const seen = new Set([correctText.toLocaleLowerCase('de')]);
    const pool = [];

    const addFromCards = (cards) => {
      for (const other of shuffle(cards || [], rng)) {
        if (other.id === card.id) continue;
        const candidate = shortenForOption(other.a);
        const norm = candidate.toLocaleLowerCase('de');
        if (candidate && !seen.has(norm)) {
          seen.add(norm);
          pool.push(candidate);
        }
      }
    };

    addFromCards(set?.cards);
    if (pool.length < 3) {
      const sameSubject = (allSets || []).filter((s) => s.id !== set?.id && s.subject === set?.subject);
      sameSubject.forEach((s) => addFromCards(s.cards));
    }
    if (pool.length < 3) {
      const otherSets = (allSets || []).filter((s) => s.id !== set?.id && s.subject !== set?.subject);
      otherSets.forEach((s) => addFromCards(s.cards));
    }

    const fallbacks = [
      'Keine der übrigen Aussagen trifft zu.',
      'Dieser Begriff beschreibt einen anderen Prozess.',
      'Dazu enthält das Lernset eine gegenteilige Aussage.'
    ];
    for (const fb of fallbacks) {
      if (pool.length >= 3) break;
      if (!seen.has(fb.toLocaleLowerCase('de'))) {
        seen.add(fb.toLocaleLowerCase('de'));
        pool.push(fb);
      }
    }

    const options = shuffle([correctText, ...pool.slice(0, 3)], rng);
    return {
      options,
      correctIndex: options.indexOf(correctText),
      correctText
    };
  }

  // ---- Fuzzy Typed Answer Grading (Schreibmodus) ----

  function normalizeText(str) {
    return String(str || '')
      .toLocaleLowerCase('de')
      .replace(/[„“”"‚‘’'`´]/g, '')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    const curr = new Array(b.length + 1);
    for (let i = 1; i <= a.length; i++) {
      curr[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
      }
      for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
    }
    return prev[b.length];
  }

  function contentTokens(text) {
    return normalizeText(text)
      .split(' ')
      .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  }

  /**
   * Compares user input against card answer (and optional short correctAnswer).
   * Returns { status: 'exact' | 'close' | 'wrong', score: 0..1 }
   */
  function gradeTypedAnswer(userInput, expectedAnswer, shortAnswer = '') {
    const inputNorm = normalizeText(userInput);
    if (!inputNorm) return { status: 'wrong', score: 0 };

    const targets = [expectedAnswer, shortAnswer]
      .map((t) => normalizeText(t))
      .filter(Boolean);

    // Check direct/first-sentence match
    const firstSentence = normalizeText(String(expectedAnswer || '').split(/[.!?]/)[0]);
    if (firstSentence && firstSentence.length >= 2 && !targets.includes(firstSentence)) {
      targets.push(firstSentence);
    }

    for (const target of targets) {
      if (inputNorm === target) return { status: 'exact', score: 1 };
      if (target.length <= 40) {
        const dist = levenshtein(inputNorm, target);
        const sim = 1 - dist / Math.max(inputNorm.length, target.length);
        if (dist <= 1 && target.length >= 4) return { status: 'exact', score: Number(sim.toFixed(2)) };
        if (sim >= 0.8) return { status: 'close', score: Number(sim.toFixed(2)) };
      }
    }

    // Keyword overlap for explanatory sentences
    const inputWords = contentTokens(inputNorm);
    if (!inputWords.length) return { status: 'wrong', score: 0 };

    let bestScore = 0;
    for (const target of targets) {
      const targetWords = [...new Set(contentTokens(target))];
      if (!targetWords.length) continue;
      let matched = 0;
      for (const tw of targetWords) {
        const hit = inputWords.some((iw) => {
          if (iw === tw) return true;
          if (iw.length >= 5 && tw.length >= 5 && (iw.startsWith(tw.slice(0, 5)) || tw.startsWith(iw.slice(0, 5)))) {
            return true;
          }
          return tw.length >= 5 && levenshtein(iw, tw) <= 1;
        });
        if (hit) matched += 1;
      }
      const ratio = matched / targetWords.length;
      if (ratio > bestScore) bestScore = ratio;
    }

    // Short answer contained inside user answer (e.g. "Die Mitochondrien" for "In den Mitochondrien")
    if (shortAnswer) {
      const sn = normalizeText(shortAnswer);
      if (sn.length >= 4 && (inputNorm.includes(sn) || (inputNorm.length >= 4 && sn.includes(inputNorm)))) {
        bestScore = Math.max(bestScore, 0.9);
      }
    }

    const score = Number(bestScore.toFixed(2));
    if (score >= 0.72) return { status: 'exact', score };
    if (score >= 0.45) return { status: 'close', score };
    return { status: 'wrong', score };
  }

  // ---- Smart Local Material Processor (NLP-lite) ----

  function splitSentences(text) {
    return String(text || '')
      .replace(/\r\n?/g, '\n')
      .replace(/```[\s\S]*?```/g, ' ')
      .split(/\n+/)
      .flatMap((line) => {
        const stripped = line.replace(/^#{1,6}\s+/, '').replace(/^[-•*▪▸]\s+/, '').replace(/^\d+[.)]\s+/, '').trim();
        if (!stripped) return [];
        return stripped.split(/(?<=[.!?])\s+(?=[\p{Lu}\p{N}„"‚'(])/u);
      })
      .map((s) => s.replace(/\s+/g, ' ').trim())
      .filter((s) => s.length >= 18);
  }

  function extractKeywords(text, limit = 8) {
    const clean = String(text || '').replace(/[#*_`>]/g, ' ');
    const tokens = clean.match(/[\p{L}][\p{L}-]{3,}/gu) || [];
    const counts = new Map();
    const display = new Map();

    for (const raw of tokens) {
      const cleaned = raw.replace(/^-+|-+$/g, '');
      if (cleaned.length < 4) continue;
      const lower = cleaned.toLocaleLowerCase('de');
      if (STOP_WORDS.has(lower)) continue;
      const isCapitalized = /^\p{Lu}/u.test(cleaned);
      counts.set(lower, (counts.get(lower) || 0) + (isCapitalized ? 1.35 : 1));
      if (!display.has(lower) || isCapitalized) {
        display.set(lower, cleaned);
      }
    }

    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([k]) => {
        const word = display.get(k) || k;
        return word.charAt(0).toLocaleUpperCase('de') + word.slice(1);
      });
  }

  function extractSummary(text, maxSentences = 3) {
    const sentences = splitSentences(text)
      .filter((s) => !/^(?:F|Q|Frage|Question)\s*:/i.test(s))
      .map((s) => s.replace(/^(?:A|Antwort|Answer)\s*:\s*/i, ''))
      .filter((s) => s.length >= 25 && s.length <= 360);
    if (!sentences.length) return String(text || '').trim().slice(0, 260);
    if (sentences.length <= maxSentences) return sentences.join(' ');

    const keywords = new Set(extractKeywords(text, 15).map((k) => k.toLocaleLowerCase('de')));
    const defPattern = /\b(ist|sind|bedeutet|bezeichnet|nennt man|besteht aus|dient|ermöglicht|regelt|is|are|means)\b/i;

    const scored = sentences.map((s, idx) => {
      const words = (s.toLocaleLowerCase('de').match(/[\p{L}]{4,}/gu) || []);
      let kwHits = 0;
      for (const w of words) {
        if (keywords.has(w)) kwHits += 1;
      }
      const density = words.length ? kwHits / Math.sqrt(words.length) : 0;
      const positionBonus = idx === 0 ? 1.2 : idx < 3 ? 0.5 : 0;
      const defBonus = defPattern.test(s) ? 0.65 : 0;
      const lengthPenalty = s.length > 260 ? -0.35 : 0;
      return { s, idx, score: density + positionBonus + defBonus + lengthPenalty };
    });

    return scored
      .sort((a, b) => b.score - a.score)
      .slice(0, maxSentences)
      .sort((a, b) => a.idx - b.idx)
      .map((x) => x.s)
      .join(' ');
  }

  function generateCardsFromText(text, maxCards = 12) {
    const raw = String(text || '').replace(/\r\n?/g, '\n').trim();
    if (!raw) return [];

    const cards = [];
    const seenQ = new Set();
    const seenA = new Set();
    const coveredSource = [];

    const isAlreadyCovered = (snippet) => {
      const n = normalizeText(snippet);
      if (!n) return true;
      if (seenA.has(n)) return true;
      return coveredSource.some((existing) => existing === n || (existing.length > 20 && n.includes(existing)) || (n.length > 20 && existing.includes(n)));
    };

    const pushCard = (q, a, hint = '', rawLine = '') => {
      const cq = String(q || '').replace(/\s+/g, ' ').trim();
      const ca = String(a || '').replace(/\s+/g, ' ').trim();
      if (cq.length < 4 || ca.length < 4) return false;
      const nq = normalizeText(cq);
      const na = normalizeText(ca);
      if (!nq || !na || seenQ.has(nq) || isAlreadyCovered(na)) return false;
      seenQ.add(nq);
      seenA.add(na);
      coveredSource.push(na);
      if (rawLine) {
        const nr = normalizeText(rawLine);
        if (nr) coveredSource.push(nr);
      }
      cards.push(createCard({ q: cq, a: ca, hint }));
      return true;
    };

    const lines = raw.split('\n').map((l) => l.trim());

    // 1. Explicit Q/A pairs (F:/A:, Q:/A:, Frage:/Antwort:)
    for (let i = 0; i < lines.length - 1 && cards.length < maxCards; i++) {
      const qm = lines[i].match(/^(?:F|Q|Frage|Question)\s*:\s*(.+)$/i);
      const am = lines[i + 1].match(/^(?:A|Antwort|Answer)\s*:\s*(.+)$/i);
      if (qm && am) {
        pushCard(qm[1], am[1], '', `${lines[i]} ${lines[i + 1]}`);
        i += 1;
      }
    }

    // 2. Markdown headings followed by short explanation or bullet block
    for (let i = 0; i < lines.length - 1 && cards.length < maxCards; i++) {
      const hm = lines[i].match(/^#{1,4}\s+(.+)$/);
      if (!hm) continue;
      const heading = hm[1].replace(/[*_`]/g, '').trim();
      if (heading.length < 3 || heading.length > 75) continue;
      const bodyParts = [];
      let j = i + 1;
      while (j < lines.length && !/^#{1,4}\s+/.test(lines[j]) && bodyParts.join(' ').length < 280) {
        const line = lines[j];
        if (!line) {
          if (bodyParts.length) break;
          j += 1;
          continue;
        }
        bodyParts.push(line.replace(/^[-•*]\s+/, '').replace(/\*\*(.+?)\*\*/g, '$1'));
        j += 1;
      }
      if (bodyParts.length && bodyParts.join(' ').length >= 22 && bodyParts.length <= 4) {
        const ans = bodyParts.join(' ');
        const hasDefLine = bodyParts.some((p) => /^[^:]{2,45}:\s+.{8,}$/.test(p));
        if (!hasDefLine) {
          const q = heading.endsWith('?') ? heading : `Was beschreibt „${heading}“?`;
          pushCard(q, ans, '', ans);
        }
      }
    }

    // 3. Definition lines (Begriff: Erklärung | Begriff – Erklärung | Begriff = Erklärung | **Begriff** – ...)
    for (const line of lines) {
      if (cards.length >= maxCards) break;
      if (!line || /^#{1,6}\s+/.test(line)) continue;
      const cleaned = line.replace(/^[-•*▪▸]\s+/, '').replace(/^\d+[.)]\s+/, '').replace(/\*\*(.+?)\*\*/g, '$1').trim();
      const dm = cleaned.match(/^([^:=–—]{2,52}?)\s*(?::|\s[–—=-]\s|->|→)\s*(.{10,360})$/);
      if (dm) {
        const term = dm[1].trim();
        const def = dm[2].trim();
        if (/^(?:F|Q|A|Frage|Antwort|Hinweis|Beispiel|Tipp|Quelle|Kapitel)$/i.test(term)) continue;
        if (term.split(/\s+/).length <= 7 && !/[.!?]$/.test(term)) {
          const q = term.endsWith('?') ? term : `Was bedeutet „${term}“?`;
          pushCard(q, def, `Schlüsselbegriff: ${term.slice(0, 2)}…`, cleaned);
        }
      }
    }

    // 4. Question sentences followed by answer sentences
    const sentences = splitSentences(raw);
    for (let i = 0; i < sentences.length - 1 && cards.length < maxCards; i++) {
      if (sentences[i].endsWith('?') && !sentences[i + 1].endsWith('?') && sentences[i + 1].length >= 16) {
        pushCard(sentences[i], sentences[i + 1], '', sentences[i + 1]);
      }
    }

    // 5. Declarative definition sentences ("X ist/sind/bedeutet/ermöglicht Y")
    const defRegex = /^((?:Der|Die|Das|Ein|Eine|Als)?\s*[\p{Lu}][\p{L}\p{N}-]*(?:\s+[\p{L}\p{N}-]{2,}){0,3})\s+(ist|sind|bedeutet|bezeichnet|ermöglicht|ermöglichen|steuert|steuern|enthält|enthalten|bildet|bilden|regelt|regeln|wandelt|dient|dienen|besteht|bestehen)\s+(.{16,300})$/u;
    for (const sentence of sentences) {
      if (cards.length >= maxCards) break;
      if (sentence.endsWith('?') || sentence.length > 360 || isAlreadyCovered(sentence)) continue;
      const m = sentence.match(defRegex);
      if (!m) continue;
      const subject = m[1].replace(/^(?:Der|Die|Das|Ein|Eine|Als)\s+/i, '').trim();
      const verb = m[2].toLocaleLowerCase('de');
      if (subject.length < 4 || STOP_WORDS.has(subject.toLocaleLowerCase('de'))) continue;
      let question;
      if (verb === 'bedeutet' || verb === 'bezeichnet') {
        question = `Was bedeutet ${subject}?`;
      } else if (verb === 'ist' || verb === 'sind') {
        question = `Was ${verb} ${m[1].trim()}?`;
      } else if (verb === 'enthält' || verb === 'enthalten' || verb === 'besteht' || verb === 'bestehen') {
        question = `Woraus besteht bzw. was enthält ${m[1].trim()}?`;
      } else {
        question = `Welche Aufgabe oder Wirkung hat ${m[1].trim()}?`;
      }
      pushCard(question, sentence, '', sentence);
    }

    // 6. Keyword-anchored sentences fallback for free-form prose
    if (cards.length < maxCards) {
      const keywords = extractKeywords(raw, 20);
      for (const kw of keywords) {
        if (cards.length >= maxCards) break;
        const kwRe = new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
        const hit = sentences.find((s) => s.length >= 34 && s.length <= 360 && !isAlreadyCovered(s) && kwRe.test(s));
        if (hit) {
          pushCard(`Erkläre den Begriff „${kw}“ im Zusammenhang.`, hit, '', hit);
        }
      }
    }

    // 7. Gentle cloze fallback if still very few cards
    if (cards.length < Math.min(3, sentences.length)) {
      for (const s of sentences) {
        if (cards.length >= maxCards) break;
        if (isAlreadyCovered(s) || s.length < 28) continue;
        const longWords = (s.match(/[\p{L}-]{6,}/gu) || []).filter((w) => !STOP_WORDS.has(w.toLocaleLowerCase('de')));
        const target = longWords.sort((a, b) => b.length - a.length)[0];
        if (target) {
          const cloze = s.replace(target, '_____');
          pushCard(`Ergänze die Lücke: ${cloze}`, `${target} — ${s}`, `Anfangsbuchstabe: ${target[0]}`, s);
        }
      }
    }

    return cards.slice(0, maxCards);
  }

  function analyzeMaterial(text, maxCards = 12) {
    const clean = String(text || '').trim();
    const wordCount = (clean.match(/[\p{L}\p{N}]+/gu) || []).length;
    const keywords = extractKeywords(clean, 8);
    const summary = extractSummary(clean, 3);
    const cards = generateCardsFromText(clean, maxCards);
    const readingMinutes = Math.max(1, Math.round(wordCount / 180));
    return { wordCount, readingMinutes, keywords, summary, cards };
  }

  /**
   * Parses CSV / semicolon / tab-separated flashcard lists (Quizlet / Anki friendly).
   * Supports optional 3rd column as hint and quoted cells.
   */
  function parseDelimitedCards(text, forcedDelimiter = 'auto') {
    const raw = String(text || '').replace(/\r\n?/g, '\n').trim();
    if (!raw) return [];
    const lines = raw.split('\n').filter((l) => l.trim().length > 0);
    if (!lines.length) return [];

    let delimiter = forcedDelimiter;
    if (delimiter === 'auto') {
      const sample = lines.slice(0, 10);
      const candidates = ['\t', ';', '|', ','];
      let best = ';';
      let bestScore = -1;
      for (const cand of candidates) {
        const score = sample.filter((l) => l.includes(cand)).length;
        if (score > bestScore) {
          bestScore = score;
          best = cand;
        }
      }
      delimiter = bestScore > 0 ? best : ';';
    }

    const parseRow = (line) => {
      const cells = [];
      let cur = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') {
            cur += '"';
            i += 1;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (ch === delimiter && !inQuotes) {
          cells.push(cur.trim());
          cur = '';
        } else {
          cur += ch;
        }
      }
      cells.push(cur.trim());
      return cells;
    };

    const cards = [];
    for (let i = 0; i < lines.length; i++) {
      const cols = parseRow(lines[i]);
      if (cols.length < 2) continue;
      const [q, a, hint = ''] = cols;
      // Skip obvious header line
      if (
        i === 0 &&
        /^(frage|begriff|term|question|vorderseite|front|vokabel)$/i.test(q) &&
        /^(antwort|definition|answer|rückseite|back|bedeutung|übersetzung)$/i.test(a)
      ) {
        continue;
      }
      if (q && a) {
        cards.push(createCard({ q, a, hint }));
      }
    }
    return cards;
  }

  // ---- Export Formatters ----

  function csvCell(val) {
    const s = String(val ?? '');
    if (/[;"\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  }

  function formatSetAsCSV(set) {
    const header = 'Frage;Antwort;Hinweis';
    const rows = (set.cards || []).map((c) => `${csvCell(c.q)};${csvCell(c.a)};${csvCell(c.hint || '')}`);
    return [header, ...rows].join('\n');
  }

  function formatSetAsMarkdown(set) {
    const lines = [`# ${set.title}`, '', `**Fach:** ${set.subject} · **Karten:** ${(set.cards || []).length}`, ''];
    if (set.summary) {
      lines.push('## Zusammenfassung', '', set.summary, '');
    }
    if (Array.isArray(set.keywords) && set.keywords.length) {
      lines.push(`**Schlüsselbegriffe:** ${set.keywords.join(', ')}`, '');
    }
    lines.push('## Karteikarten', '');
    (set.cards || []).forEach((c, idx) => {
      lines.push(`### ${idx + 1}. ${c.q}`, '', c.a);
      if (c.hint) lines.push('', `*Hinweis:* ${c.hint}`);
      lines.push('');
    });
    return lines.join('\n');
  }

  // ---- State Migration (v1 -> v2) ----

  function mapLegacyColor(color) {
    if (color === 'bio') return 'mint';
    if (color === 'hist') return 'peach';
    if (color === 'eng') return 'lilac';
    if (color === 'custom') return 'sky';
    return color || 'lilac';
  }

  function mapLegacyIcon(iconKey, subject) {
    const valid = new Set([
      'leaf', 'landmark', 'globe', 'calculator', 'atom', 'flask', 'code', 'bookOpen', 'palette', 'music', 'briefcase', 'sparkles'
    ]);
    if (valid.has(iconKey)) return iconKey;
    const bySub = {
      Biologie: 'leaf',
      Geschichte: 'landmark',
      Englisch: 'globe',
      Mathematik: 'calculator',
      Physik: 'atom',
      Chemie: 'flask',
      Informatik: 'code',
      Deutsch: 'bookOpen'
    };
    return bySub[subject] || 'sparkles';
  }

  function migrateState(raw, createDefaultState, todayKey = localDateKey()) {
    const defaults = createDefaultState(todayKey);
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.sets)) {
      return defaults;
    }

    const legacySubjects = Array.isArray(raw.subjects) ? raw.subjects : [];
    const subjects = [];
    const seenSub = new Set();

    for (const s of legacySubjects) {
      if (typeof s === 'string' && s.trim()) {
        const name = s.trim();
        if (seenSub.has(name)) continue;
        seenSub.add(name);
        const def = defaults.subjects.find((d) => d.name === name);
        subjects.push(def ? { ...def } : { name, color: 'sky', icon: mapLegacyIcon('', name) });
      } else if (s && typeof s === 'object' && s.name) {
        const name = String(s.name).trim();
        if (!name || seenSub.has(name)) continue;
        seenSub.add(name);
        subjects.push({
          name,
          color: mapLegacyColor(s.color),
          icon: mapLegacyIcon(s.icon, name)
        });
      }
    }

    const sets = raw.sets
      .filter((s) => s && typeof s === 'object' && s.title)
      .map((s) => {
        const subject = String(s.subject || 'Allgemein').trim();
        if (!seenSub.has(subject)) {
          seenSub.add(subject);
          subjects.push({ name: subject, color: mapLegacyColor(s.color), icon: mapLegacyIcon(s.icon, subject) });
        }
        const rawCards = Array.isArray(s.cards) ? s.cards : [];
        const legacyPct = Number(s.progress) || 0;
        const cards = rawCards
          .filter((c) => c && c.q && c.a)
          .map((c, idx) => {
            // Preserve existing v2 SRS fields; approximate gently for v1 cards
            if (typeof c.box === 'number') {
              return createCard(c);
            }
            const ratio = rawCards.length ? (idx + 1) / rawCards.length : 1;
            const inferredBox = legacyPct >= 75 && ratio <= 0.7 ? 4 : legacyPct / 100 >= ratio ? 2 : 0;
            return createCard({
              ...c,
              box: inferredBox,
              reps: inferredBox > 0 ? inferredBox : 0,
              interval: inferredBox === 4 ? 14 : inferredBox === 2 ? 3 : 0,
              dueAt: inferredBox === 4 ? addDays(todayKey, 5) : todayKey
            });
          });

        return {
          id: String(s.id || uid('set')),
          title: String(s.title).trim().slice(0, 80),
          subject,
          summary: String(s.summary || '').trim(),
          sourceText: String(s.sourceText || '').trim(),
          keywords: Array.isArray(s.keywords) ? s.keywords.slice(0, 12) : extractKeywords(`${s.summary || ''} ${cards.map((c) => c.a).join(' ')}`, 6),
          cards,
          minutes: Math.max(0, Number(s.minutes) || 0),
          favorite: Boolean(s.favorite),
          createdAt: s.createdAt || new Date().toISOString(),
          lastStudiedAt: s.lastStudiedAt || (s.last === 'Heute' ? new Date().toISOString() : s.last === 'Gestern' ? `${addDays(todayKey, -1)}T12:00:00` : null)
        };
      });

    // Migrate activity log from v1 weekLog or v2 activityLog
    const activityLog = {};
    if (raw.activityLog && typeof raw.activityLog === 'object') {
      for (const [k, v] of Object.entries(raw.activityLog)) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(k) && v && typeof v === 'object') {
          activityLog[k] = {
            minutes: Math.max(0, Number(v.minutes) || 0),
            cards: Math.max(0, Number(v.cards) || 0),
            correct: Math.max(0, Number(v.correct) || 0)
          };
        }
      }
    } else if (raw.weekLog && typeof raw.weekLog === 'object') {
      for (const [k, mins] of Object.entries(raw.weekLog)) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(k) && Number(mins) > 0) {
          activityLog[k] = { minutes: Math.round(Number(mins)), cards: 0, correct: 0 };
        }
      }
    }

    const sessions = Array.isArray(raw.sessions)
      ? raw.sessions.slice(0, 60)
      : defaults.sessions;

    const tasks = Array.isArray(raw.tasks)
      ? raw.tasks.filter((t) => t && t.title)
      : defaults.tasks;

    const exams = Array.isArray(raw.exams)
      ? raw.exams.filter((e) => e && e.title && e.date)
      : defaults.exams;

    const profile = {
      ...defaults.profile,
      ...(raw.profile && typeof raw.profile === 'object' ? raw.profile : {})
    };
    profile.dailyGoalMinutes = clampInt(profile.dailyGoalMinutes, 5, 180, 20);
    profile.name = String(profile.name || 'Lernender').trim().slice(0, 40) || 'Lernender';
    if (!['light', 'dark', 'system'].includes(profile.theme)) profile.theme = 'light';

    return {
      version: STORE_VERSION,
      profile,
      subjects: subjects.length ? subjects : defaults.subjects,
      sets,
      recent: Array.isArray(raw.recent) ? raw.recent.filter((id) => sets.some((s) => s.id === id)) : sets.slice(0, 3).map((s) => s.id),
      activityLog,
      sessions,
      tasks,
      exams,
      totals: {
        minutes: Math.max(0, Number(raw.totals?.minutes ?? raw.minutes) || 0),
        cards: Math.max(0, Number(raw.totals?.cards ?? raw.cardsReviewed) || 0),
        correct: Math.max(0, Number(raw.totals?.correct) || 0)
      },
      dismissedAlerts: Array.isArray(raw.dismissedAlerts) ? raw.dismissedAlerts : [],
      quoteIndex: clampInt(raw.quoteIndex, 0, 50, 0),
      viewMode: raw.viewMode === 'list' ? 'list' : 'grid'
    };
  }

  const exported = {
    STORE_VERSION,
    esc,
    uid,
    localDateKey,
    parseDateKey,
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
    computeStreak,
    buildQuizQuestion,
    gradeTypedAnswer,
    extractKeywords,
    extractSummary,
    generateCardsFromText,
    analyzeMaterial,
    parseDelimitedCards,
    formatSetAsCSV,
    formatSetAsMarkdown,
    migrateState
  };

  OpenStudy.engine = exported;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
