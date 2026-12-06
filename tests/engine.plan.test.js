'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const engine = require('../src/engine.js');
const starterData = require('../src/starter-data.js');

test('buildLearningPlan respects the daily goal and prioritizes full sets', () => {
  const sets = [
    { id: 'a', title: 'A', subject: 'Bio', due: 30 },
    { id: 'b', title: 'B', subject: 'Mathe', due: 10 },
    { id: 'c', title: 'C', subject: 'Englisch', due: 0 }
  ];
  const plan = engine.buildLearningPlan(sets, { dailyGoalMinutes: 20 });
  assert.equal(plan.blocks.length, 2);
  assert.equal(plan.blocks[0].id ?? plan.blocks[0].setId, 'a');
  assert.ok(plan.totalMinutes <= 25, `goal slightly overshootable, got ${plan.totalMinutes}`);
  assert.ok(plan.totalMinutes >= 10);
  assert.equal(plan.totalCards, plan.blocks.reduce((sum, b) => sum + b.cards, 0));
  // no due cards -> empty plan
  assert.deepEqual(engine.buildLearningPlan([sets[2]], { dailyGoalMinutes: 20 }).blocks, []);
  // handles empty/garbage input
  assert.equal(engine.buildLearningPlan(null).blocks.length, 0);
});

test('buildLearningPlan gives at least one block even for very small goals', () => {
  const plan = engine.buildLearningPlan([{ id: 'a', title: 'A', subject: 'X', due: 3 }], { dailyGoalMinutes: 5 });
  assert.equal(plan.blocks.length, 1);
  assert.ok(plan.blocks[0].minutes >= 2 && plan.blocks[0].minutes <= 30);
});

test('parseDelimitedCards auto-detects delimiter by consistency (not first hit)', () => {
  // Semicolon rows are consistent; the header has a comma inside a sentence
  const text = 'Frage;Antwort\nWie heißt der Tag, an dem man beginnt?;Montag\nWo ist der Bahnhof?;Dort';
  const cards = engine.parseDelimitedCards(text, 'auto');
  assert.equal(cards.length, 2);
  assert.equal(cards[0].a, 'Montag');

  const commaText = 'Frage,Antwort\nZelle,Die kleinste Einheit\nATP,Energieträger';
  const commaCards = engine.parseDelimitedCards(commaText, 'auto');
  assert.equal(commaCards.length, 2);
  assert.equal(commaCards[1].q, 'ATP');
});
