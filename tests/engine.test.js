'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const engine = require('../src/engine.js');
const starterData = require('../src/starter-data.js');

test('esc escapes all critical HTML characters', () => {
  assert.equal(engine.esc(`<script>alert("x"&'y')</script>`), '&lt;script&gt;alert(&quot;x&quot;&amp;&#39;y&#39;)&lt;/script&gt;');
  assert.equal(engine.esc(null), '');
  assert.equal(engine.esc(undefined), '');
});

test('date helpers compute accurate local keys and day diffs', () => {
  assert.equal(engine.addDays('2026-12-06', 1), '2026-12-07');
  assert.equal(engine.addDays('2026-12-06', -6), '2026-11-30');
  assert.equal(engine.diffDays('2026-12-01', '2026-12-06'), 5);
  assert.equal(engine.diffDays('2026-12-06', '2026-12-01'), -5);
});

test('every starter card has a valid correctAnswer matched by buildQuizQuestion', () => {
  const state = starterData.createDefaultState('2026-12-06');
  assert.equal(state.sets.length, 3);

  let checked = 0;
  for (const set of state.sets) {
    assert.ok(set.cards.length >= 6, `${set.id} should have at least 6 cards`);
    for (const card of set.cards) {
      assert.ok(card.options.length === 4, `${card.id} should have 4 options`);
      assert.ok(
        card.options.includes(card.correctAnswer),
        `${card.id}: correctAnswer "${card.correctAnswer}" not in options`
      );
      for (let run = 0; run < 5; run++) {
        const q = engine.buildQuizQuestion(card, set, state.sets);
        assert.equal(q.options.length, 4);
        assert.equal(q.options[q.correctIndex], card.correctAnswer);
        assert.equal(new Set(q.options).size, 4, 'quiz options must be unique');
      }
      checked += 1;
    }
  }
  assert.equal(checked, 20);
});

test('buildQuizQuestion builds 4 unique distractors for cards without custom options', () => {
  const customSet = {
    id: 's1',
    subject: 'Biologie',
    cards: [
      engine.createCard({ id: 'c1', q: 'Frage 1', a: 'Antwort Eins' }),
      engine.createCard({ id: 'c2', q: 'Frage 2', a: 'Antwort Zwei' })
    ]
  };
  const q = engine.buildQuizQuestion(customSet.cards[0], customSet, [customSet]);
  assert.equal(q.options.length, 4);
  assert.equal(q.options[q.correctIndex], 'Antwort Eins');
  assert.equal(new Set(q.options).size, 4);
});

test('SM-2 scheduleCard progresses intervals accurately and never mutates input', () => {
  const fresh = engine.createCard({ q: 'ATP?', a: 'Energieträger' });
  const r1 = engine.scheduleCard(fresh, 'good', '2026-12-06');
  assert.equal(fresh.reps, 0, 'original card must not be mutated');
  assert.equal(r1.reps, 1);
  assert.equal(r1.interval, 1);
  assert.equal(r1.dueAt, '2026-12-07');

  const r2 = engine.scheduleCard(r1, 'good', '2026-12-07');
  assert.equal(r2.reps, 2);
  assert.equal(r2.interval, 3);
  assert.equal(r2.dueAt, '2026-12-10');

  const r3 = engine.scheduleCard(r2, 'easy', '2026-12-10');
  assert.ok(r3.interval > r2.interval);
  assert.equal(r3.box, 4);

  const lapsed = engine.scheduleCard(r3, 'again', '2026-12-20');
  assert.equal(lapsed.reps, 0);
  assert.equal(lapsed.lapses, 1);
  assert.equal(lapsed.interval, 0);
  assert.equal(lapsed.dueAt, '2026-12-20');
  assert.ok(lapsed.ease >= 1.3);

  const preview = engine.previewIntervals(fresh, '2026-12-06');
  assert.equal(preview.again, 'Jetzt');
  assert.equal(preview.good, '1 Tag');
  assert.equal(preview.easy, '4 Tage');
});

test('computeSetStats and computeOverallMastery partition cards cleanly', () => {
  const state = starterData.createDefaultState('2026-12-06');
  const overall = engine.computeOverallMastery(state.sets, '2026-12-06');
  assert.equal(overall.mastered + overall.learning + overall.fresh, overall.total);
  assert.ok(overall.progressPct >= 0 && overall.progressPct <= 100);
  assert.ok(overall.due > 0 && overall.due <= overall.total);
});

test('computeStreak handles active yesterday, today, gaps, and best record', () => {
  const log = {
    '2026-11-20': { minutes: 10, cards: 5, correct: 4 },
    '2026-11-21': { minutes: 15, cards: 8, correct: 7 },
    '2026-11-22': { minutes: 20, cards: 10, correct: 9 },
    '2026-11-23': { minutes: 12, cards: 6, correct: 6 },
    '2026-12-04': { minutes: 18, cards: 11, correct: 9 },
    '2026-12-05': { minutes: 22, cards: 14, correct: 12 }
  };
  const beforeToday = engine.computeStreak(log, '2026-12-06');
  assert.equal(beforeToday.current, 2);
  assert.equal(beforeToday.best, 4);
  assert.equal(beforeToday.studiedToday, false);

  const afterToday = engine.computeStreak({ ...log, '2026-12-06': { minutes: 5, cards: 3, correct: 3 } }, '2026-12-06');
  assert.equal(afterToday.current, 3);
  assert.equal(afterToday.studiedToday, true);

  const broken = engine.computeStreak(log, '2026-12-08');
  assert.equal(broken.current, 0);
  assert.equal(broken.best, 4);
});

test('gradeTypedAnswer supports exact, typo-tolerant, keyword paraphrase, and wrong answers', () => {
  assert.equal(engine.gradeTypedAnswer('Platform', 'Platform. Example sentence.', 'Platform').status, 'exact');
  assert.equal(engine.gradeTypedAnswer('Platfom', 'Platform', 'Platform').status, 'exact');
  assert.equal(
    engine.gradeTypedAnswer(
      'In den Mitochondrien wird Energie als ATP erzeugt',
      'In den Mitochondrien. Dort wird aus Nährstoffen Energie in Form von ATP gewonnen.',
      'In den Mitochondrien'
    ).status,
    'exact'
  );
  assert.equal(engine.gradeTypedAnswer('Zellkern', 'In den Mitochondrien', 'In den Mitochondrien').status, 'wrong');
  assert.equal(engine.gradeTypedAnswer('', 'Die Zelle').status, 'wrong');
});

test('analyzeMaterial parses sample notes with headings, definitions, and F:/A: pairs', () => {
  const bioSample = starterData.SAMPLE_MATERIALS.find((s) => s.id === 'photosynthese');
  const res = engine.analyzeMaterial(bioSample.text, 12);
  assert.ok(res.cards.length >= 6, `expected >=6 cards, got ${res.cards.length}`);
  assert.ok(res.summary.length > 40);
  assert.ok(res.keywords.length >= 4);
  assert.ok(res.cards.some((c) => /Wortgleichung/i.test(c.q)));
  assert.ok(res.cards.some((c) => /Chloroplasten/i.test(c.q)));

  const mathSample = starterData.SAMPLE_MATERIALS.find((s) => s.id === 'lineare-funktionen');
  const mRes = engine.analyzeMaterial(mathSample.text, 12);
  assert.equal(mRes.cards.length, 7);
});

test('parseDelimitedCards & formatSetAsCSV round-trip with quotes and headers', () => {
  const csvSample = starterData.SAMPLE_MATERIALS.find((s) => s.id === 'vokabeln-csv').csv;
  const parsed = engine.parseDelimitedCards(csvSample);
  assert.equal(parsed.length, 6);
  assert.equal(parsed[0].q, 'however');
  assert.equal(parsed[0].hint, 'Gegensatz einleiten');

  const quoted = `Frage;Antwort;Hinweis\n"Was ist A;B?";"Antwort mit ""Zitaten""";Tipp 1`;
  const qp = engine.parseDelimitedCards(quoted, ';');
  assert.equal(qp.length, 1);
  assert.equal(qp[0].q, 'Was ist A;B?');
  assert.equal(qp[0].a, 'Antwort mit "Zitaten"');

  const exported = engine.formatSetAsCSV({ cards: qp });
  const reparsed = engine.parseDelimitedCards(exported, ';');
  assert.equal(reparsed[0].q, 'Was ist A;B?');
  assert.equal(reparsed[0].a, 'Antwort mit "Zitaten"');
});

test('migrateState smoothly migrates legacy openstudy.v1 data', () => {
  const legacyV1 = {
    sets: [
      {
        id: 'old-1',
        title: 'Altes Bio-Set',
        subject: 'Biologie',
        color: 'bio',
        icon: '⬡',
        progress: 50,
        minutes: 15,
        last: 'Gestern',
        favorite: true,
        cards: [
          { q: 'Frage 1', a: 'Antwort 1', options: [] },
          { q: 'Frage 2', a: 'Antwort 2', options: [] }
        ]
      }
    ],
    subjects: ['Biologie', 'Physik'],
    minutes: 42,
    cardsReviewed: 19,
    weekLog: { '2026-12-05': 15 },
    recent: ['old-1']
  };

  const migrated = engine.migrateState(legacyV1, starterData.createDefaultState, '2026-12-06');
  assert.equal(migrated.version, 2);
  assert.equal(migrated.sets.length, 1);
  assert.equal(migrated.sets[0].title, 'Altes Bio-Set');
  assert.equal(migrated.sets[0].cards.length, 2);
  assert.equal(typeof migrated.sets[0].cards[0].box, 'number');
  assert.equal(migrated.totals.minutes, 42);
  assert.equal(migrated.totals.cards, 19);
  assert.equal(migrated.activityLog['2026-12-05'].minutes, 15);
  assert.ok(migrated.subjects.some((s) => s.name === 'Physik' && s.icon === 'atom'));
});
