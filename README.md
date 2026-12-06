# OpenStudy

OpenStudy ist ein kostenloser, lokaler und privatsphärefreundlicher Lernraum im Browser: Lernmaterialien werden ohne Server-Upload in Zusammenfassungen, Schlüsselbegriffe, Spaced-Repetition-Karteikarten, Quizze, Schreibübungen und Zuordnungsspiele verwandelt – ergänzt durch Tagesplan, Prüfungscountdowns, Fokus-Timer und Fortschrittsanalysen.

## Loslegen

Es gibt **keine Build-Schritte** und **keine externen Laufzeitabhängigkeiten**. `index.html` kann direkt im Browser geöffnet oder über einen lokalen Webserver bereitgestellt werden:

```bash
python3 -m http.server 8000 --bind 0.0.0.0
```

Anschließend `http://localhost:8000` öffnen. Alle Icons sind als Inline-SVGs eingebettet, die Typografie nutzt lokale Systemschriften – die App funktioniert vollständig offline.

## Funktionen

- **Dashboard (Übersicht):** Tageszeit-Begrüßung, dynamischer Lernplan für heute, anpassbares Tagesziel mit SVG-Fortschrittsring, echte 7-Tage-Streak-Anzeige, gemischte Schnellwiederholung, integrierter Pomodoro-/Fokus-Timer (15 / 25 / 45 min) und rotierende Lernimpulse.
- **Bibliothek (Meine Lernsets):** Volltextsuche über Titel, Fach, Zusammenfassung, Begriffe und Karteninhalte; Filter (`Alle`, `Fällig`, `Zuletzt gelernt`, `Favoriten`), Fachfilter-Chips, flexible Sortierung sowie Kachel- und Listenansicht.
- **Lernset-Detailseite:** Kartenübersicht mit Status- & Fälligkeits-Badges, „Antworten verbergen“-Modus, Vorlesen (Web Speech API), Markieren schwieriger Karten, Bearbeiten/Hinzufügen/Löschen einzelner Karten (mit Rückgängig-Toast), Lernzettel-Ansicht mit Druck-/PDF-Stylesheet sowie Export als CSV, Markdown und JSON.
- **Material-Erstellung (3 Wege + Live-Vorschau):**
  - *Aus Text / Notizen* (`.txt`/`.md` per Drag & Drop oder Einfügen; erkennt Überschriften, `Begriff: Erklärung`, `F:/A:`-Paare, Fragen und Fließtext inkl. Beispieltexten und editierbarer Vorschau)
  - *Manueller Karten-Editor* (inkl. Hinweisen und optionalen eigenen Multiple-Choice-Optionen)
  - *CSV / Vokabel-Import* (`;`, `,`, Tabulator – kompatibel mit Anki/Quizlet-Exporten)
- **4 Lernmodi im ablenkungsfreien Vollbild-Lernmodus:**
  1. **Karteikarten:** 3D-Flip-Animation, echtes **SM-2-Spaced-Repetition** pro Karte (`Nochmal`, `Schwer`, `Gut`, `Leicht`) mit Intervallvorschau, Re-Queueing bei „Nochmal“, Rückgängig (`Z`), Richtung tauschen (`F → A` / `A → F`), Hinweise & Vorlesen.
  2. **Quiz (Multiple Choice):** Exakte Antwortprüfung, gemischte Optionen und automatische Distraktoren.
  3. **Schreibmodus (Active Recall):** Freitext-Eingabe mit toleranter Auswertung (Tippfehler & Schlüsselwort-Abgleich) plus Selbstbewertung („Trotzdem richtig“).
  4. **Zuordnen (Match):** Interaktives Paare-Zuordnen auf Zeit.
- **Lernplan:** Interaktive Tagesaufgaben, automatische Vorschläge aus fälligen Sets, 7-Tage-SM-2-Wiederholungsvorschau und Prüfungstermine mit Countdown & empfohlenem Tagestempo.
- **Lernfortschritt:** Zeitraumfilter (7 / 14 / 30 Tage / Gesamt), Lernzeit-Balkendiagramm mit Ziel-Linie & Tooltips, eindeutiger Wissensstand-Donut (nach Fach filterbar), Fach-Fortschrittsbalken, 8-Wochen-Aktivitäts-Heatmap und Sitzungsverlauf.
- **Design & Bedienung:** Helles, dunkles und System-Theme, Schnellsuche / Command Palette (`⌘K` / `Strg+K`), Mitteilungs-Popover, benutzerdefinierte Fächer (Farben & Symbole), vollständiger JSON-Backup-Export/-Import, automatische Migration älterer `openstudy.v1`-Daten und mobile Navigation.

## Tastenkürzel

| Kürzel | Aktion |
| --- | --- |
| `⌘K` / `Strg+K` | Schnellsuche & Befehle (Command Palette) |
| `Leertaste` / `Enter` | Karteikarte umdrehen |
| `1` – `4` | Karte bewerten (SM-2) bzw. Quiz-Antwort wählen |
| `H` | Hinweis anzeigen |
| `S` | Karte als schwierig markieren |
| `Z` | Letzte Kartenbewertung rückgängig machen |
| `Esc` | Dialog, Palette oder Lernmodus schließen |

## Privatsphäre & Datenspeicherung

Alle Inhalte und Lernstände werden ausschließlich lokal im `localStorage` des Browsers (`openstudy.v2`) gespeichert. Es findet kein Server-Upload und kein Tracking statt. Die Textverarbeitung ist eine lokale JavaScript-Heuristik (kein KI-Modell); automatisch erstellte Karten lassen sich in der Vorschau und jederzeit nachträglich anpassen.

## Projektstruktur

- `index.html` – Semantische Seitenstruktur, Views, Dialoge, Lernmodus-Overlay & Command Palette
- `styles.css` – Designsystem (Hell-/Dunkelmodus, responsive Layouts, 3D-Flip, Diagramme, Druckansicht)
- `app.js` – Store, Renderer, Fokus-Timer, Lernmodi, Modals & Event-/Tastatursteuerung
- `src/icons.js` – Inline-SVG-Iconbibliothek und Fach-Farbpaletten
- `src/engine.js` – Reine, testbare Logik (SM-2-SRS, Quiz-Builder, Fuzzy-Bewertung, NLP-Parser, CSV/Markdown-Export, v1→v2-Migration)
- `src/starter-data.js` – Beispiel-Lernsets, Lernimpulse und Beispieltexte für den Import
- `tests/engine.test.js` – Unit-Tests mit Node.js (`node:test`, ohne externe Abhängigkeiten)

## Tests ausführen

```bash
node --test tests/engine.test.js
```
