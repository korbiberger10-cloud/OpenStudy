'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const engine = require('../src/engine.js');
const starterData = require('../src/starter-data.js');

test('clamp & sanitizeString keep values inside safe bounds', () => {
  assert.equal(engine.clamp(12, 0, 10), 10);
  assert.equal(engine.clamp(-3, 0, 10), 0);
  assert.equal(engine.clamp(4, 0, 10), 4);
  assert.equal(engine.sanitizeString('  Hallo Welt  '), 'Hallo Welt');
  assert.equal(engine.sanitizeString(null), '');
  assert.equal(engine.sanitizeString('abcdef', 3), 'abc');
});

test('normalizeForSearch & matchesSearch ignore case, umlauts and term order', () => {
  assert.equal(engine.normalizeForSearch('  Zellkern & Mitochondrien '), 'zellkern & mitochondrien');
  assert.equal(engine.normalizeForSearch('Größe ÄÖÜ'), 'grosse aou');
  assert.equal(engine.matchesSearch('zellkern', ['Die Zelle', 'Der Zellkern enthält DNA']), true);
  assert.equal(engine.matchesSearch('zellkern dna', ['Der Zellkern enthält DNA']), true);
  assert.equal(engine.matchesSearch('mitochondrien dna', ['Der Zellkern enthält DNA']), false);
  assert.equal(engine.matchesSearch('grosse', ['Die Größe der Zelle']), true);
  assert.equal(engine.matchesSearch('', ['irgendwas']), true);
  assert.equal(engine.matchesSearch('zelle', []), false);
});

test('buildStudyQueue orders due > starred > low box and respects the limit', () => {
  const items = [
    { setId: 's', cardId: 'a', due: false, starred: false, box: 3 },
    { setId: 's', cardId: 'b', due: true, starred: false, box: 2 },
    { setId: 's', cardId: 'c', due: true, starred: true, box: 4 },
    { setId: 's', cardId: 'd', due: false, starred: true, box: 1 }
  ];
  const queue = engine.buildStudyQueue(items, { limit: 3, mixNew: 0 });
  assert.deepEqual(queue.map((i) => i.cardId), ['c', 'b', 'd']);
  assert.equal(engine.buildStudyQueue(items).length, 4);
  assert.equal(engine.buildStudyQueue([]).length, 0);
  // Original array must not be mutated
  assert.equal(items[0].cardId, 'a');
});

test('buildStudyQueue mixes fresh cards between repetitions without losing any', () => {
  const items = [];
  for (let i = 0; i < 10; i++) {
    items.push({ setId: 's', cardId: `old-${i}`, due: false, starred: false, box: 2 });
  }
  for (let i = 0; i < 10; i++) {
    items.push({ setId: 's', cardId: `new-${i}`, due: false, starred: false, box: 0 });
  }
  const queue = engine.buildStudyQueue(items, { limit: 10, mixNew: 0.35 });
  assert.equal(queue.length, 10);
  assert.equal(new Set(queue.map((q) => q.cardId)).size, 10);
  const newCount = queue.filter((q) => q.cardId.startsWith('new-')).length;
  assert.ok(newCount >= 1, 'at least one fresh card should be included');
});

test('sortSets supports all documented sort keys', () => {
  const state = starterData.createDefaultState('2026-12-06');
  const recent = ['history', 'biology'];
  const byRecent = engine.sortSets(state.sets, 'recent', { recent });
  assert.equal(byRecent[0].id, 'history');
  const byName = engine.sortSets(state.sets, 'name');
  assert.deepEqual(byName.map((s) => s.title), [...byName.map((s) => s.title)].sort((a, b) => a.localeCompare(b, 'de')));
  const byCards = engine.sortSets(state.sets, 'cards');
  assert.ok(byCards[0].cards.length >= byCards[byCards.length - 1].cards.length);
  const byDue = engine.sortSets(state.sets, 'due', { todayKey: '2026-12-06' });
  assert.ok(engine.computeSetStats(byDue[0], '2026-12-06').due >= engine.computeSetStats(byDue[2], '2026-12-06').due);
  assert.equal(engine.sortSets(state.sets, 'unknown').length, 3);
});

test('summarizeStudySession produces consistent metrics and feedback tiers', () => {
  const high = engine.summarizeStudySession({ reviewed: 10, correct: 9, elapsedSec: 300 });
  assert.equal(high.accuracy, 90);
  assert.equal(high.minutes, 5);
  assert.equal(high.tone, 'high');
  assert.equal(high.cardsPerMinute, 2);

  const medium = engine.summarizeStudySession({ reviewed: 10, correct: 6, elapsedSec: 120 });
  assert.equal(medium.tone, 'medium');

  const low = engine.summarizeStudySession({ reviewed: 10, correct: 2, elapsedSec: 20 });
  assert.equal(low.tone, 'low');
  assert.equal(low.cardsPerMinute, 0, 'rate is only meaningful after 30 seconds');

  const empty = engine.summarizeStudySession({ reviewed: 0, correct: 0, elapsedSec: 0 });
  assert.equal(empty.tone, 'empty');
  assert.equal(empty.accuracy, 0);
  assert.ok(empty.minutes >= 1);

  const guarded = engine.summarizeStudySession({ reviewed: 3, correct: 99, elapsedSec: -50 });
  assert.equal(guarded.correct, 3, 'correct answers can never exceed reviewed cards');
  assert.ok(guarded.minutes >= 1);
});

test('summarizeActivity aggregates periods, goal days and accuracy', () => {
  const log = {
    '2026-12-01': { minutes: 25, cards: 10, correct: 8 },
    '2026-12-02': { minutes: 5, cards: 4, correct: 4 },
    '2026-12-03': { minutes: 30, cards: 12, correct: 6 }
  };
  const res = engine.summarizeActivity(log, engine.lastNDays(3, '2026-12-03'), { dailyGoalMinutes: 20 });
  assert.equal(res.minutes, 60);
  assert.equal(res.cards, 26);
  assert.equal(res.correct, 18);
  assert.equal(res.goalDays, 2);
  assert.equal(res.activeDays, 3);
  assert.equal(res.accuracy, 69);
  assert.equal(res.bestDay.key, '2026-12-03');
  assert.equal(res.avgMinutes, 20);

  const totalsOnly = engine.summarizeActivity({}, [], { totals: { minutes: 99, cards: 0, correct: 0 } });
  assert.equal(totalsOnly.minutes, 99);
  assert.equal(totalsOnly.accuracy, null);
});

test('parseBackupPayload validates full backups, single sets and broken files', () => {
  const state = starterData.createDefaultState('2026-12-06');
  const full = engine.parseBackupPayload(JSON.stringify({ app: 'OpenStudy', exportedAt: 'x', data: state }));
  assert.equal(full.ok, true);
  assert.equal(full.kind, 'backup');
  assert.equal(full.setCount, 3);
  assert.equal(full.cardCount, 20);

  const bare = engine.parseBackupPayload(JSON.stringify(state));
  assert.equal(bare.ok, true);
  assert.equal(bare.kind, 'backup');

  const single = engine.parseBackupPayload(JSON.stringify({ title: 'Test', cards: [{ q: 'A', a: 'B' }] }));
  assert.equal(single.ok, true);
  assert.equal(single.kind, 'set');
  assert.equal(single.cardCount, 1);

  assert.equal(engine.parseBackupPayload('{kaputt').ok, false);
  assert.equal(engine.parseBackupPayload('null').ok, false);
  assert.equal(engine.parseBackupPayload(JSON.stringify({ sets: [] })).ok, false);
  assert.equal(engine.parseBackupPayload(JSON.stringify({ title: 'Leer', cards: [] })).ok, false);
});

test('lastNDays returns ascending keys including today', () => {
  assert.deepEqual(engine.lastNDays(3, '2026-12-06'), ['2026-12-04', '2026-12-05', '2026-12-06']);
  assert.equal(engine.lastNDays(1, '2026-12-06').length, 1);
  assert.equal(engine.lastNDays(0, '2026-12-06').length, 1, 'invalid counts clamp to at least one day');
  assert.equal(engine.lastNDays(2000, '2026-12-06').length, 400);
});

test('formatMinutes formats short and long durations', () => {
  assert.equal(engine.formatMinutes(0), '0 min');
  assert.equal(engine.formatMinutes(59), '59 min');
  assert.equal(engine.formatMinutes(60), '1 h');
  assert.equal(engine.formatMinutes(145), '2 h 25 min');
  assert.equal(engine.formatMinutes(-5), '0 min');
});

test('gradeTypedAnswer tolerates German spelling variants', () => {
  assert.equal(engine.gradeTypedAnswer('Fotosynthese', 'Photosynthese').status, 'exact');
  assert.equal(engine.gradeTypedAnswer('grosse', 'große').status, 'exact');
  assert.equal(engine.gradeTypedAnswer('Zellkern', 'Der Zellkern').status, 'exact');
  assert.equal(engine.gradeTypedAnswer('Kern', 'Der Zellkern').status, 'wrong');
});

test('parseDelimitedCards keeps extra Quizlet/Anki columns and skips headers', () => {
  const tsv = 'Frage\tAntwort\tHinweis\tTags\nATP\tEnergieträger\tZelle\tbio energie\nDNA\tErbinformation\t\tbio';
  const cards = engine.parseDelimitedCards(tsv, 'auto');
  assert.equal(cards.length, 2);
  assert.equal(cards[0].q, 'ATP');
  assert.equal(cards[0].hint, 'Zelle');
  assert.equal(cards[1].q, 'DNA');
  assert.equal(cards[1].hint, 'bio');
});

test('formatSetAsTSV exports Anki-compatible tab separated rows with tags', () => {
  const set = {
    title: 'Bio',
    subject: 'Biologie',
    keywords: ['Zelle', 'ATP'],
    cards: [
      { q: 'Frage mit\tTab', a: 'Antwort\nZeile', hint: 'Tipp' },
      { q: 'Zweite Frage', a: 'Zweite Antwort' }
    ]
  };
  const tsv = engine.formatSetAsTSV(set);
  const rows = tsv.split('\n');
  assert.equal(rows.length, 2);
  assert.ok(rows[0].includes('Frage mit Tab'), 'tabs inside cells are removed');
  assert.ok(rows[0].includes('<br>'), 'line breaks are converted for Anki');
  assert.ok(rows[0].endsWith('Biologie Zelle ATP'));
  assert.equal(rows[1].split('\t').length, 4);
});

test('migrateState drops invalid/duplicate data and normalizes every field', () => {
  const raw = {
    sets: [
      {
        id: 'dup',
        title: 'Set A',
        subject: 'Biologie',
        cards: [
          { id: 'same', q: 'Q1', a: 'A1', box: 2 },
          { id: 'same', q: 'Q2', a: 'A2', box: 1 },
          'kaputt',
          { q: '', a: 'leer' }
        ]
      },
      { id: 'dup', title: 'Set B', subject: 'Biologie', cards: [{ q: 'Q3', a: 'A3' }] },
      { title: '', cards: [] }
    ],
    profile: { name: '  ', dailyGoalMinutes: 5000, theme: 'neon', avatarColor: 'grell' },
    tasks: [{ title: 'Lernen', minutes: 999 }, null, { title: '' }],
    exams: [{ title: 'Klausur', date: 'morgen' }, { title: 'Gültig', date: '2026-12-20' }],
    sessions: [{ setTitle: 'X', mode: 'unbekannt', reviewed: -4 }, 'kaputt'],
    dismissedAlerts: ['a', 5, 'b']
  };
  const migrated = engine.migrateState(raw, starterData.createDefaultState, '2026-12-06');
  assert.equal(migrated.version, 2);
  assert.equal(migrated.sets.length, 2);
  assert.notEqual(migrated.sets[0].id, migrated.sets[1].id, 'duplicate set ids are regenerated');
  assert.equal(migrated.sets[0].cards.length, 2, 'broken and empty cards are dropped');
  assert.notEqual(migrated.sets[0].cards[0].id, migrated.sets[0].cards[1].id, 'duplicate card ids are regenerated');
  assert.equal(migrated.profile.name, 'Lernender');
  assert.equal(migrated.profile.dailyGoalMinutes, 180);
  assert.equal(migrated.profile.theme, 'light');
  assert.equal(migrated.profile.avatarColor, 'peach');
  assert.equal(migrated.tasks.length, 1);
  assert.equal(migrated.tasks[0].minutes, 120);
  assert.equal(migrated.exams.length, 1);
  assert.equal(migrated.exams[0].title, 'Gültig');
  assert.equal(migrated.sessions.length, 1);
  assert.equal(migrated.sessions[0].mode, 'cards');
  assert.equal(migrated.sessions[0].reviewed, 0);
  assert.deepEqual(migrated.dismissedAlerts, ['a', 'b']);
});

test('createCard trims fields, validates options and caps SRS values', () => {
  const card = engine.createCard({
    id: 'x',
    q: '  Frage  ',
    a: '  Antwort ',
    hint: ' Tipp ',
    options: [' A ', '', null, 'B'],
    correctAnswer: 'A',
    box: 99,
    ease: 99,
    interval: -5,
    reps: -2,
    starred: 'ja'
  });
  assert.equal(card.q, 'Frage');
  assert.equal(card.a, 'Antwort');
  assert.equal(card.hint, 'Tipp');
  assert.deepEqual(card.options, ['A', 'B']);
  assert.equal(card.box, 4);
  assert.equal(card.ease, 3.2);
  assert.equal(card.interval, 0);
  assert.equal(card.reps, 0);
  assert.equal(card.starred, true);
  assert.equal(card.dueAt, null);

  const indexCard = engine.createCard({ q: 'Q', a: 'A', options: ['X', 'Y'], correctIndex: 1 });
  assert.equal(indexCard.correctAnswer, 'Y');
});
