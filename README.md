# OpenStudy

OpenStudy ist ein lokaler Lernraum im Browser: Notizen, Markdown und CSV werden ohne Server-Upload zu Spaced-Repetition-Karteikarten, Quizzen, Schreibübungen und Zuordnungsspielen – ergänzt durch einen ruhigen Tages-Arbeitstisch, Etappenplan, Prüfungscountdowns, Fokus-Timer und Fortschrittsanalysen.

**Gestaltungsleitlinie:** Archivpapier und Buchleinen statt Verlaufsfarben und Emoji. Warme Papierflächen (`#f6f4ef`), botanisches Pinienholzgrün und Terrakotta als einzige kräftige Akzente, Haarlinien statt Schattenberge, Serifen-Überschriften (Iowan/Palatino/Charter) mit einer System-Sans für Fließtext, Mono-Ziffern für alle Zahlen. Kein Verlauf, keine Glow-Effekte, keine Platzhalter-Illustrationen – nur echte Daten in präziser Typografie.

## Loslegen

Es gibt **keine Build-Schritte**, **keine externen Laufzeitabhängigkeiten** und keinen Installer. `index.html` kann direkt im Browser geöffnet werden. Für Browser, die `file://` einschränken, gibt es einen winzigen lokalen Server ohne Abhängigkeiten:

```bash
node serve.js            # http://localhost:8000 (bindet an 0.0.0.0)
# oder
python3 -m http.server 8000 --bind 0.0.0.0
```

Anschließend `http://localhost:8000` öffnen. Alle Icons sind Inline-SVGs, die Typografie nutzt lokale Systemschriften – die App funktioniert vollständig offline.

## Funktionen

### Heute – der tägliche Arbeitstisch
- Editorialer Seitenkopf mit Tageszeit-Gruß, langem Datum und einer dezenten Serienmarke.
- **Arbeitstisch-Panel** (`#home-desk`): Kennzahlenzeile (heute fällig, Karten gesamt, sicher beherrscht, Tagesziel), Prüfungsband mit Countdown, danach eine **interleavte Etappenfolge** aus den echten Fälligkeiten (Karteikarten/Quiz im Wechsel, 5–30 Minuten je Etappe). Jede Etappe startet direkt im passenden Lernumfang – oder die ganze Folge läuft als eine Sitzung.
- Ist nichts fällig, erscheint statt der Etappen ein ruhiger „Heute ist Luft“-Zustand mit sinnvollen Alternativen.
- **Aufgabenliste mit Inline-Schnelleingabe**: Zeile tippen, `Enter`, fertig – inklusive Häkchen, Startknopf für verknüpfte Sets und rückgängig-fähigem Entfernen.
- Rechte Spalte: Tagesziel-Ring (SVG, 92 px), beschrifteter 7-Tage-Streifen („Mo Di Mi …“), **Fokus-Timer-Widget** und 7-Tage-Vorschau als Mini-Balken.

### Bibliothek
- Umlaut- und akzenttolerante Volltextsuche über Titel, Fach, Zusammenfassung, Schlüsselbegriffe **und Karteninhalte** (UND-Verknüpfung).
- Statusfilter (Alle / Fällig / Zuletzt gelernt / Merkliste), **Fach-Pillen mit Zählern**, aktive Filter als entfernbare Chips, sechs Sortierungen, Kachel- und Tabellenansicht.
- Jede Set-Karte zeigt eine **vierteilige SRS-Leiste** (gefestigt / im Aufbau / frisch gelernt / unbearbeitet) statt eines einzelnen Fortschrittsbalkens – man sieht, *wovon* der Fortschritt kommt.
- Aussagekräftige Leerzustände mit Filter-Reset.

### Lernset-Detail
- Hero mit Fachkennung, vier Kennzahlen, **SRS-Legende über vier Stufen**, Lernumfang-Pills und Moduswahl (Karteikarten · Quiz · Schreiben · Zuordnen).
- **Inline-Kartenkomponist** über der Liste: Frage, Antwort und optionaler Hinweis in einer Zeile – `Strg+↵` speichert, der Fokus bleibt im Feld, die Liste aktualisiert sich ohne Neuaufbau.
- Kartensuche, Statusfilter und „Antworten verbergen“ **ohne Fokusverlust** (die Liste wird separat neu gerendert), 4-Punkt-SRS-Indikator je Karte, Vorlesen, Markieren, Bearbeiten, Löschen mit Rückgängig.
- Klickbare **Schlüsselbegriffe** filtern die Kartenliste direkt.
- Lernzettel mit nummerierter Zwei-Spalten-Liste (Druck/PDF über `@media print`), Export als CSV, Anki-TSV, Markdown und JSON, Duplizieren, Fortschritt zurücksetzen, Löschen mit Rückgängig.

### Material anlegen (3 Wege + Live-Vorschau)
- *Aus Text / Notizen* (`.txt`/`.md` per Drag & Drop), erkennt Überschriften, `Begriff: Erklärung`, `F:/A:`-Paare und Fließtext; editierbare Vorschau mit Verwerfen-Schutz.
- *Manueller Editor* mit Hinweisen und optionalen eigenen Multiple-Choice-Optionen.
- *CSV / Vokabelliste* (Komma, Semikolon, Tabulator, Anki/Quizlet-kompatibel, Kopfzeilen- und Anführungszeichen-Erkennung).

### Vier Lernmodi im Vollbild
1. **Karteikarten:** 3D-Umdrehen (CSS-Grid, kein Clipping), adaptiver Textgrad (groß/mittel/klein je nach Länge), **Cloze-Masken** (`{{…}}` bleibt auf der Vorderseite verdeckt und wird auf der Rückseite aufgelöst), Hinweis, Vorlesen, Markieren, SM-2-Bewertung mit Intervallvorschau, Re-Queueing bei „Nochmal“, Rückgängig (`Z`), Richtungstausch, **Inline-Kartenkorrektur** (`E`).
2. **Quiz:** Multiple Choice mit exakter Prüfung, gemischten Optionen und automatischen Distraktoren.
3. **Schreibmodus (Active Recall):** tolerante Auswertung deutscher Schreibvarianten (`Fotosynthese` ≈ `Photosynthese`), **Starthilfe** (`T`) mit `buildAnswerScaffold` (nur Anfangsbuchstaben, z. B. `D·· Z····`), „War trotzdem richtig“.
4. **Zuordnen:** Paare auf Zeit, mit Fehlversuchs-Feedback.
- Segmentierte Sitzungsleiste statt Prozentbalken, Trefferzähler, Pausen-Timer und Abschluss-Screen mit Trefferquote, Lernzeit, Serie, Tagesziel und „Unsicher nochmal (n)“.

### Planer
- Aufgabenliste mit Inline-Eingabe, automatischen Vorschlägen aus fälligen Sets und direktem Start.
- Prüfungsband mit Countdown und empfohlenem Tagestempo, 7-Tage-Vorschau (SM-2) und Prüfungsverwaltung.

### Statistik
- Zeitraum-Segmente (7 / 14 / 30 Tage / Gesamt) statt Dropdown.
- Vier Kennzahlenkarten, Lernzeitdiagramm mit Ziellinie und Tooltips, **Wissensstand-Donut über vier SM-2-Stufen** (gefestigt / im Aufbau / frisch gelernt / unbearbeitet), Beherrschung je Fach als SRS-Leiste, **8-Wochen-Heatmap mit Wochentagszeilen** und Sitzungsprotokoll.

### Design, Bedienung & Robustheit
- Zwei sorgfältig abgestimmte Themen: „Archivpapier“ (hell) und „Obsidian Studio“ (dunkel), plus Systemeinstellung; `#meta-theme-color` wird mitgeführt.
- **Globaler Fokus-Timer**: eine Uhr, zwei Orte (Topbar-Pille + Popover und Widget in der Seitenspalte), synchron inklusive Fortschrittsbalken, Pausenmodus, Tab-übergreifender Zeitkorrektur und Wiederaufnahme nach Neuladen.
- Command Palette (`⌘K` / `Strg+K`) mit Aktionen, Lernsets, Karten und Tastenkürzel-Übersicht; `?` öffnet sie, `/` fokussiert die Bibliothekssuche, `n` legt ein Set an, `g` öffnet den Timer.
- Hinweis-Popover, eigene Fächer (Farbe + Symbol), vollständiger JSON-Backup-Export/-Import mit Validierung, Migration von `openstudy.v1`.
- Fokusfallen in Dialogen, Lernmodus und Palette; sichtbare Fokusringe; `aria`-Attribute an allen zentralen Interaktionen; respektiert `prefers-reduced-motion`.
- Robuster Speicher: funktioniert auch bei blockiertem `localStorage` (mit Hinweis); beschädigte Daten werden gesichert statt überschrieben.

### Formatierung in Karten
Karten unterstützen eine kleine, sichere Auszeichnung (alles wird zuvor HTML-escaped):

| Schreibweise | Ergebnis |
| --- | --- |
| `**fett**` | **fett** |
| `*kursiv*` | *kursiv* |
| `` `x = 1` `` | Monospace-Code |
| `{{Lücke}}` | verdeckte Lücke im Lernmodus |
| `{{c1::Lücke::Tipp}}` | verdeckte Lücke mit sichtbarem Tipp `[Tipp]` |
| Zeilenumbruch | neue Zeile |

## Tastenkürzel

| Kürzel | Aktion |
| --- | --- |
| `⌘K` / `Strg+K` | Schnellsuche & Befehle (Command Palette) |
| `?` | Command Palette mit Tastenkürzel-Übersicht |
| `/` | Bibliothekssuche fokussieren |
| `n` | Neues Lernset anlegen |
| `g` | Fokus-Timer öffnen |
| `Leertaste` / `Enter` | Karteikarte umdrehen |
| `1` – `4` | Karte bewerten (SM-2) bzw. Quiz-Antwort wählen |
| `H` | Hinweis anzeigen |
| `S` | Aktuelle Karte markieren |
| `E` | Aktuelle Karte direkt im Lernmodus bearbeiten |
| `T` | Starthilfe im Schreibmodus ein-/ausblenden |
| `Z` | Letzte Kartenbewertung rückgängig machen |
| `Strg+Shift+C` | Aktuelle Karte in die Zwischenablage kopieren |
| `Strg+Enter` | Offenes Formular bzw. Lernschritt absenden/weiter |
| `Strg+S` | JSON-Backup exportieren |
| `Esc` | Dialog, Palette, Popover oder Lernmodus schließen |

## Privatsphäre & Datenspeicherung

Alle Inhalte und Lernstände liegen ausschließlich im `localStorage` des Browsers (`openstudy.v2`, Fokus-Timer unter `openstudy.focus`, Tageserinnerung unter `openstudy.reminder`). Kein Server-Upload, kein Tracking. Die Textverarbeitung ist eine lokale JavaScript-Heuristik (kein KI-Modell); erzeugte Karten lassen sich in der Vorschau und jederzeit danach anpassen.

## Projektstruktur

- `index.html` – semantische Seitenstruktur, fünf Ansichten, Dialoge, Lernbühne & Command Palette
- `styles.css` – Designsystem (zwei Themen, responsive Layouts, 3D-Karteikarte, Diagramme, Druckansicht)
- `app.js` – Zustand, Renderer, Fokus-Timer, Lernmodi, Dialoge & Tastatursteuerung
- `src/icons.js` – Inline-SVG-Iconbibliothek und Fach-Farbpaletten
- `src/engine.js` – reine, testbare Logik (SM-2, Quiz-Builder, Fuzzy-Bewertung, Textparser, Such-/Sortier-/Plan-Helfer, Cloze- und Markdown-Formatierung, Backup-Validierung, Exporte, v1→v2-Migration)
- `src/starter-data.js` – Beispiel-Lernsets, Lernimpulse und Beispielmaterial
- `serve.js` – optionaler, abhängigkeitsfreier lokaler Webserver
- `tools/build-standalone.js` – bündelt alles zu `openstudy.html` (ohne Abhängigkeiten)
- `openstudy.html` – die komplette App als **eine** Datei, erzeugt von `tools/build-standalone.js` (Handy/Offline: herunterladen, antippen, fertig)
- `standalone.html` – Hilfsseite mit Download-Knopf und Anleitung, die dieselbe Einzeldatei im Browser baut
- `tests/` – Unit-Tests (`node:test`, ohne externe Abhängigkeiten) inklusive optionalem DOM-Integrationstest
- `screenshots/` – zwölf echte Browseraufnahmen (1440 × 940, dunkles Design und 414 px Mobilansicht), erzeugt mit einem lokalen Chromium; `screenshots/index.json` listet Dateien und Größen

## Eindruck der Oberfläche

| Ansicht | Datei |
| --- | --- |
| Heute (hell) | `screenshots/01-heute.png` |
| Bibliothek | `screenshots/02-bibliothek.png` |
| Lernset-Detail | `screenshots/03-lernset-detail.png` |
| Lernmodus – Karteikarte | `screenshots/04-lernmodus-karteikarte.png` |
| Lernmodus – Quiz | `screenshots/05-lernmodus-quiz.png` |
| Planer | `screenshots/06-planer.png` |
| Statistik | `screenshots/07-statistik.png` |
| Befehlspalette | `screenshots/08-befehlspalette.png` |
| Fokus-Timer | `screenshots/09-fokus-timer.png` |
| Heute (dunkel) | `screenshots/10-heute-dunkel.png` |
| Mobil – Heute | `screenshots/11-mobil-heute.png` |
| Mobil – Bibliothek | `screenshots/12-mobil-bibliothek.png` |

Die Aufnahmen entstehen aus dem echten Zustand der App (Beispieldaten, keine Mockups); lokal genügt `node serve.js` und ein Aufruf der Seite im Browser.

## Auf dem Handy ausprobieren

Drei Wege, je nachdem wie dauerhaft es sein soll:

1. **Gleiches WLAN:** `node serve.js`, dann am Handy `http://<IP-des-Rechners>:8000` öffnen.
2. **Eine Datei fürs Handy:** `openstudy.html` ist die komplette App in einer Datei (HTML, CSS und JavaScript eingebettet, ca. 460 KB). Datei herunterladen, im Browser öffnen – läuft ohne Server und ohne Netz und speichert im Browser des Geräts. Neu bauen nach Änderungen: `node tools/build-standalone.js`. Wer es bequemer mag: `standalone.html` im Browser öffnen und dort auf „Als HTML-Datei speichern“ tippen.
3. **GitHub Pages:** Im Repository unter *Settings → Pages* als Quelle den Branch `main` und den Ordner `/ (root)` wählen. Danach ist die App unter `https://<benutzer>.github.io/OpenStudy/` erreichbar – alle Pfade sind relativ.

## Tests ausführen

```bash
node --test tests/*.test.js
```

Die Engine- und Formatierungstests laufen ohne Abhängigkeiten. Der DOM-Integrationstest (`tests/dom.test.js`) nutzt `jsdom`, sofern vorhanden, und überspringt sich sonst automatisch:

```bash
npm i --no-save jsdom && node --test tests/*.test.js
```
