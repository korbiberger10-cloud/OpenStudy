/**
 * Baut `openstudy.html` – die komplette App als eine Datei (HTML + CSS + JS).
 * Ohne Abhängigkeiten: `node tools/build-standalone.js [ziel.html]`
 * Die Datei ist eingecheckt, damit sie sich direkt vom Handy laden lässt;
 * nach Änderungen an index.html/styles.css/src/app.js bitte neu bauen.
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'openstudy.html'));
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

let html = read('index.html');
html = html.replace('<link rel="stylesheet" href="styles.css">', '<style>\n' + read('styles.css') + '\n</style>');

const bundle = /<script defer src="src\/icons\.js"><\/script>\s*<script defer src="src\/engine\.js"><\/script>\s*<script defer src="src\/starter-data\.js"><\/script>\s*<script defer src="app\.js"><\/script>/;
const open = '<' + 'script>';
const close = '<' + '/script>';
const scripts = ['src/icons.js', 'src/engine.js', 'src/starter-data.js', 'app.js']
  .map((f) => open + '\n' + read(f) + '\n' + close)
  .join('\n');

if (!bundle.test(html)) throw new Error('Skript-Verweise in index.html nicht gefunden');
html = html.replace(bundle, () => scripts);
if (/<script[^>]+src=/.test(html) || html.includes('href="styles.css"')) throw new Error('Es blieb ein externer Verweis stehen');

fs.writeFileSync(OUT, html);
console.log(`${path.relative(ROOT, OUT)} · ${(html.length / 1024).toFixed(0)} KB`);
