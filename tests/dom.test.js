'use strict';

/**
 * DOM-Integrationstest für app.js.
 *
 * Das Projekt bleibt ohne Laufzeit-Abhängigkeiten. Dieser Test nutzt optional
 * `jsdom`, falls es lokal installiert ist (`npm i --no-save jsdom`), und wird
 * sonst sauber übersprungen – `node --test tests/*.test.js` bleibt grün.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

let JSDOM = null;
let VirtualConsole = null;
try {
  ({ JSDOM, VirtualConsole } = require('jsdom'));
} catch {
  JSDOM = null;
}

const skip = JSDOM ? false : 'jsdom nicht installiert – DOM-Test übersprungen (npm i --no-save jsdom)';

function bootApp() {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (err) => errors.push(`jsdomError: ${err.message}`));
  vc.on('error', (...args) => errors.push(`console.error: ${args.join(' ')}`));

  const dom = new JSDOM(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), {
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    url: 'http://localhost:8000/',
    virtualConsole: vc
  });
  const { window } = dom;
  window.matchMedia = (query) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {}
  });
  window.scrollTo = () => {};
  window.HTMLElement.prototype.scrollIntoView = function scrollIntoView() {};

  for (const file of ['src/icons.js', 'src/engine.js', 'src/starter-data.js', 'app.js']) {
    window.eval(`${fs.readFileSync(path.join(ROOT, file), 'utf8')}\n//# sourceURL=${file}`);
  }

  const q = (sel) => window.document.querySelector(sel);
  const qa = (sel) => [...window.document.querySelectorAll(sel)];
  const click = (el) => el && el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  const submit = (el) => el && el.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  const key = (k, opts = {}) =>
    window.document.dispatchEvent(new window.KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true }, opts)));
  const readState = () => JSON.parse(window.localStorage.getItem('openstudy.v2'));

  return { dom, window, q, qa, click, submit, key, readState, errors };
}

test('Startseite rendert Arbeitstisch, Etappen und Zusatzleisten', { skip }, () => {
  const { q, qa, errors } = bootApp();
  assert.equal(errors.length, 0, errors.join('\n'));
  assert.equal(qa('.desk-panel').length, 1);
  assert.ok(q('.desk-metrics'));
  assert.ok(qa('.stage-row').length > 0);
  assert.ok(q('#continue-sets .set-card'));
  assert.ok(q('#streak-dots .day-pill span'), 'sieben beschriftete Tagesmarken');
  assert.equal(qa('#streak-dots .day-pill').length, 7);
  assert.ok(q('#home-forecast-mini .mf-col'));
  assert.ok(q('#home-plan-container .quick-task-form'));
  assert.match(q('#sidebar-goal-meta').textContent, /Min\. heute/);
});

test('Alle Ansichten rendern ohne Fehler und ohne doppelte IDs', { skip }, () => {
  const { q, qa, click, errors } = bootApp();
  for (const page of ['home', 'library', 'plan', 'progress']) {
    click(q(`.nav-item[data-page="${page}"]`));
    assert.ok(q(`#page-${page}`).classList.contains('active-page'), `${page} aktiv`);
    const ids = qa('[id]').map((node) => node.id);
    const dupes = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
    assert.deepEqual(dupes, [], `doppelte IDs in ${page}`);
  }
  assert.equal(errors.length, 0, errors.join('\n'));
});

test('Detailansicht: Suche behält Fokus, Inline-Komposer speichert', { skip }, () => {
  const { window, q, qa, click, submit } = bootApp();
  click(q('.nav-item[data-page="library"]'));
  click(q('#library-grid .set-card'));

  const search = q('#detail-card-search');
  search.focus();
  search.value = 'zell';
  search.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.equal(window.document.activeElement.id, 'detail-card-search', 'Fokus bleibt im Suchfeld');
  assert.ok(qa('#detail-card-list .card-row-item').length > 0);

  const before = Number(q('#quick-card-count').textContent.split(' ')[0]);
  q('#qcc-q').value = 'Was ist ein Ribosom?';
  q('#qcc-a').value = 'Ort der Proteinbiosynthese.';
  submit(q('#quick-card-form'));
  assert.equal(Number(q('#quick-card-count').textContent.split(' ')[0]), before + 1);
  assert.equal(q('#qcc-q').value, '', 'Komponist wird geleert');
});

test('Lernmodus: Umdrehen, Cloze-Auflösung, Bewerten und Beenden', { skip }, () => {
  const { q, qa, click } = bootApp();
  click(q('.nav-item[data-page="library"]'));
  click(q('#library-grid .set-card'));
  click(q('[data-launch-mode="cards"]'));

  assert.ok(!q('#study-overlay').classList.contains('hidden'));
  assert.ok(q('.flashcard-scene'));
  assert.ok(qa('.study-seg').length > 0, 'segmentierte Fortschrittsleiste');

  click(q('#flashcard-scene'));
  assert.ok(q('.flashcard-scene').classList.contains('is-flipped'));
  assert.equal(qa('[data-rate]').length, 4);
  click(q('[data-rate="good"]'));
  click(q('#study-exit-btn'));
  assert.ok(q('#study-overlay').classList.contains('hidden'));
});

test('Fokus-Timer: Preset, Start und Pausenmodus synchronisieren Topbar und Widget', { skip }, () => {
  const { q, click } = bootApp();
  click(q('#topbar-timer-pill'));
  assert.ok(!q('#focus-popover').classList.contains('hidden'));
  click(q('#focus-popover [data-focus-preset="15"]'));
  assert.equal(q('#topbar-timer-text').textContent, '15:00');
  assert.equal(q('#focus-clock').textContent, '15:00');
  click(q('#focus-popover [data-focus-toggle]'));
  assert.ok(q('#topbar-timer-pill').classList.contains('is-active'));
  click(q('#focus-popover [data-focus-break="5"]'));
  assert.ok(q('#topbar-timer-pill').classList.contains('is-break'));
  assert.equal(q('#focus-phase-label').textContent, 'Kurze Pause');
});

test('Aufgaben aus Home und Planer landen im Speicher', { skip }, () => {
  const { q, click, submit, readState } = bootApp();
  q('#home-plan-container input[name="title"]').value = 'Vokabeln wiederholen';
  submit(q('#home-plan-container [data-quick-task-form]'));
  assert.ok(readState().tasks.some((task) => task.title === 'Vokabeln wiederholen'));

  click(q('.nav-item[data-page="plan"]'));
  q('#plan-root input[name="title"]').value = 'Mathe-Blatt';
  submit(q('#plan-root [data-quick-task-form]'));
  assert.ok(readState().tasks.some((task) => task.title === 'Mathe-Blatt'));
  assert.ok(q('#plan-root .forecast-col'), 'Vorschau gerendert');
});
