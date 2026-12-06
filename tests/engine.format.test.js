'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const engine = require('../src/engine.js');

test('computeSrsTiers splits cards into four SM-2 tiers', () => {
  const sets = [
    {
      cards: [
        { box: 0 },
        { box: 1 },
        { box: 2 },
        { box: 3 },
        { box: 4 }
      ]
    },
    { cards: [{ box: 4 }, { box: 0 }] }
  ];
  const tiers = engine.computeSrsTiers(sets);
  assert.equal(tiers.total, 7);
  assert.equal(tiers.fresh, 2);
  assert.equal(tiers.learning, 1);
  assert.equal(tiers.consolidated, 2);
  assert.equal(tiers.mastered, 2);
  assert.equal(tiers.masteredPct, 28.6);
  const sum = tiers.freshPct + tiers.learningPct + tiers.consolidatedPct + tiers.masteredPct;
  assert.ok(Math.abs(sum - 100) <= 0.4, `tier percentages add up to ~100 (got ${sum})`);
});

test('computeSrsTiers handles empty and malformed input', () => {
  assert.deepEqual(engine.computeSrsTiers([]), {
    total: 0,
    mastered: 0,
    consolidated: 0,
    learning: 0,
    fresh: 0,
    masteredPct: 0,
    consolidatedPct: 0,
    learningPct: 0,
    freshPct: 0
  });
  const single = engine.computeSrsTiers({ cards: [{ box: 9 }, { box: 'x' }] });
  assert.equal(single.total, 2);
  assert.equal(single.mastered, 1, 'box values are clamped to 0..4');
  assert.equal(single.fresh, 1);
});

test('hasClozeSyntax and stripClozeSyntax work on {{…}} tokens', () => {
  assert.equal(engine.hasClozeSyntax('Die {{Zelle}} ist klein.'), true);
  assert.equal(engine.hasClozeSyntax('Die {{c1::Zelle::Einheit}} ist klein.'), true);
  assert.equal(engine.hasClozeSyntax('ohne Lücke'), false);
  assert.equal(engine.hasClozeSyntax(''), false);

  assert.equal(engine.stripClozeSyntax('Die {{Zelle}} ist die kleinste {{Einheit}}.'), 'Die Zelle ist die kleinste Einheit.');
  assert.equal(engine.stripClozeSyntax('{{c1::ATP::Energieträger}}'), 'ATP');
  assert.equal(engine.stripClozeSyntax('kein Cloze'), 'kein Cloze');
});

test('extractClozeAnswers returns each mask in order', () => {
  const text = '{{Mitochondrium}} produziert {{ATP}} – {{c2::Hinweis}}';
  assert.deepEqual(engine.extractClozeAnswers(text), ['Mitochondrium', 'ATP', 'Hinweis']);
  assert.deepEqual(engine.extractClozeAnswers('nichts'), []);
});

test('formatCardHtml masks, reveals and keeps the term unmarked on cloze tokens', () => {
  const mask = engine.formatCardHtml('Die {{Zelle}} ist klein.', { clozeMode: 'mask' });
  assert.match(mask, /os-cloze-blank/);
  assert.doesNotMatch(mask, /Zelle/);

  const reveal = engine.formatCardHtml('Die {{Zelle}} ist klein.', { clozeMode: 'reveal' });
  assert.match(reveal, /os-cloze-reveal/);
  assert.match(reveal, /Zelle/);

  const plain = engine.formatCardHtml('Die {{Zelle}} ist klein.');
  assert.match(plain, /os-cloze-term/);
  assert.match(plain, /Zelle/);
});

test('formatCardHtml escapes HTML and formats markdown safely', () => {
  const html = engine.formatCardHtml('<script>alert(1)</script> **fett** *kursiv* `x = 1`\nZeile 2');
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /<strong>fett<\/strong>/);
  assert.match(html, /<em>kursiv<\/em>/);
  assert.match(html, /<code class="os-code">x = 1<\/code>/);
  assert.match(html, /<br>/);
  assert.equal(engine.formatCardHtml(''), '');
  assert.equal(engine.formatCardHtml(null), '');
});

test('formatCardHtml keeps a cloze hint visible while masking the answer', () => {
  const html = engine.formatCardHtml('{{c1::ATP::Energieträger}}', { clozeMode: 'mask' });
  assert.match(html, /\[Energieträger\]/);
  assert.doesNotMatch(html, />ATP</);
});

test('buildAnswerScaffold reveals only the first letter of each word', () => {
  assert.equal(engine.buildAnswerScaffold('Die Zelle'), 'D·· Z····');
  assert.equal(engine.buildAnswerScaffold('ATP'), 'A··');
  assert.equal(engine.buildAnswerScaffold('a'), 'a');
  assert.equal(engine.buildAnswerScaffold(''), '');
  // cloze markers never leak into the scaffold
  assert.equal(engine.buildAnswerScaffold('Die {{Zelle}}'), 'D·· Z····');
  // multi-sentence answers are shortened to the first sentence
  assert.equal(engine.buildAnswerScaffold('Zuerst dies. Danach das.'), 'Z····· d···.');
});

test('shortenForOption ignores cloze syntax', () => {
  const shortened = engine.shortenForOption('Die {{Zelle}} ist die kleinste lebende Einheit des Körpers.', 40);
  assert.doesNotMatch(shortened, /[{}]/);
  assert.match(shortened, /Zelle/);
  // A cloze card is graded correctly even if the user types the masked answer
  const graded = engine.gradeTypedAnswer('Die Zelle', 'Die {{Zelle}} ist klein.');
  assert.notEqual(graded.status, 'wrong');
});
