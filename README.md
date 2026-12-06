# OpenStudy

OpenStudy ist ein kostenloser, lokaler und privatsphärefreundlicher Lernraum im Browser: Lernmaterialien werden ohne Server-Upload in Zusammenfassungen, Schlüsselbegriffe, Spaced-Repetition-Karteikarten, Quizze, Schreibübungen und Zuordnungsspiele verwandelt – ergänzt durch Tagesplan, Prüfungscountdowns, Fokus-Timer und Fortschrittsanalysen.

## Loslegen

Es gibt **keine Build-Schritte**, **keine externen Laufzeitabhängigkeiten** und keinen Installer. `index.html` kann direkt im Browser geöffnet werden. Für Browser, die `file://` einschränken, gibt es einen winzigen lokalen Server ohne Abhängigkeiten:

```bash
node serve.js            # http://localhost:8000 (binden an 0.0.0.0)
# oder
python3 -m http.server 8000 --bind 0.0.0.0
```

Anschließend `http://localhost:8000` öffnen. Alle Icons sind als Inline-SVGs eingebettet, die Typografie nutzt lokale Systemschriften – die App funktioniert vollständig offline.

## Funktionen

### Übersicht (Dashboard)
- Tageszeit-Begrüßung, dynamischer Lernplan für heute, anpassbares Tagesziel mit SVG-Fortschrittsring, echte 7-Tage-Streak-Anzeige.
- **Persönlicher Nächster-Schritt-Hinweis**: Prüfungscountdown, Streak-Warnung oder fällige Karten – je nach Situation.
- **Zeitbox-Lernplan**: aus den echten Fälligkeiten wird ein interleavter Plan (z. B. 3 × 5 Minuten, Karteikarten/Quiz im Wechsel) erzeugt und per Klick als eine Sitzung gestartet.
- Gemischte Schnellwiederholung, integrierter Pomodoro-/Fokus-Timer (15 / 25 / 45 min) mit Fortschrittsbalken, Tab-übergreifender Uhrzeit-Korrektur und **Wiederaufnahme nach Neuladen**, rotierende Lernimpulse.
- Optionale **Tageserinnerung** (einmal pro Tag, abschaltbar im Profil).

### Bibliothek (Meine Lernsets)
- Volltextsuche mit **UND-Verknüpfung** über Titel, Fach, Zusammenfassung, Begriffe und Karteninhalte – **umlaut- und akzenttolerant** (`grosse` findet „große“, `zellkern dna` findet Karten mit beidem).
- Filter (`Alle`, `Fällig`, `Zuletzt gelernt`, `Favoriten`), Fachfilter-Chips, sechs Sortierungen, Kachel- und Listenansicht.
- Aussagekräftige Leerzustände mit direktem Filter-Reset.

### Lernset-Detailseite
- Kartenübersicht mit Status- & Fälligkeits-Badges, Trefferzeile („x von y sichtbar“), „Antworten verbergen“-Modus, Vorlesen (Web Speech API), Markieren schwieriger Karten, Bearbeiten/Hinzufügen/Löschen (mit Rückgängig) und **Duplikat-Warnung** beim Anlegen.
- Lernzettel-Ansicht mit Druck-/PDF-Stylesheet.
- Export als CSV, **Anki-kompatibles TSV**, Markdown und JSON.
- Duplizieren, Fortschritt zurücksetzen, Löschen **mit Rückgängig**.

### Material-Erstellung (3 Wege + Live-Vorschau)
- *Aus Text / Notizen* (`.txt`/`.md` per Drag & Drop oder Einfügen; erkennt Überschriften, `Begriff: Erklärung`, `F:/A:`-Paare, Fragen und Fließtext inkl. Beispieltexten und editierbarer Vorschau mit Verwerfen-Schutz).
- *Manueller Karten-Editor* (inkl. Hinweisen und optionalen eigenen Multiple-Choice-Optionen).
- *CSV / Vokabel-Import* (`,`, `;`, Tabulator – kompatibel mit Anki/Quizlet-Exporten, inkl. Kopfzeilen-Erkennung, Anführungszeichen und automatischer Trennzeichen-Erkennung über Zellkonsistenz).

### 4 Lernmodi im ablenkungsfreien Vollbild-Lernmodus
1. **Karteikarten:** 3D-Flip-Animation, echtes **SM-2-Spaced-Repetition** pro Karte (`Nochmal`, `Schwer`, `Gut`, `Leicht`) mit Intervallvorschau, Re-Queueing bei „Nochmal“, Rückgängig (`Z`), Richtung tauschen (`F → A` / `A → F`), Hinweise, Vorlesen und Kopieren (`Strg+Shift+C`).
2. **Quiz (Multiple Choice):** exakte Antwortprüfung, gemischte Optionen und automatische Distraktoren.
3. **Schreibmodus (Active Recall):** tolerante Auswertung inkl. **deutscher Schreibvarianten** (`Fotosynthese` ≈ `Photosynthese`, `grosse` ≈ `große`) und Selbstbewertung („Trotzdem richtig“).
4. **Zuordnen (Match):** interaktives Paare-Zuordnen auf Zeit.
- **Abschluss-Screen** mit Trefferquote, Lernzeit, Streak, Karten pro Minute und Tagesziel-Fortschritt; „Schwierige üben“ wiederholt nur die verpassten Karten.

### Lernplan
- Interaktive Tagesaufgaben, automatische Vorschläge aus fälligen Sets, 7-Tage-Wiederholungsvorschau (SM-2) und Prüfungstermine mit Countdown & empfohlenem Tagestempo.

### Lernfortschritt
- Zeitraumfilter (7 / 14 / 30 Tage / Gesamt) mit echten Perioden-Durchschnitten und Bestwert-Tag.
- Lernzeit-Balkendiagramm mit Ziel-Linie & Tooltips, Wissensstand-Donut (nach Fach filterbar), Fach-Fortschrittsbalken, 8-Wochen-Heatmap und Sitzungsverlauf.

### Design, Bedienung & Robustheit
- Helles, dunkles und System-Theme (Theme-Button wechselt Hell → Dunkel → System).
- Schnellsuche / Command Palette (`⌘K` / `Strg+K`) mit Aktionen, Lernsets, Karten und einer **Tastenkürzel-Übersicht**; Klick außerhalb schließt sie.
- Mitteilungs-Popover, benutzerdefinierte Fächer (Farben & Symbole), vollständiger JSON-Backup-Export/-Import **mit Validierung und verständlichen Fehlermeldungen**, automatische Migration älterer `openstudy.v1`-Daten.
- **Defekte oder manipulierte Backups** werden bereinigt (Duplikat-IDs, ungültige Karten/Aufgaben/Prüfungen) statt die App zu beschädigen.
- Fokus-Falle in Dialogen, Lernmodus und Palette, sichtbare Fokus-Ringe, `?`-Hilfe, `Esc`-Verhalten und `aria`-Attribute für zentrale Interaktionen.
- Robuster Speicher: funktioniert auch in Inkognito-/blockierten Browsern (mit Hinweis), beschädigte Daten werden nicht überschrieben, sondern gesichert.

## Tastenkürzel

| Kürzel | Aktion |
| --- | --- |
| `⌘K` / `Strg+K` | Schnellsuche & Befehle (Command Palette) |
| `?` | Command Palette mit Tastenkürzel-Übersicht |
| `Leertaste` / `Enter` | Karteikarte umdrehen |
| `1` – `4` | Karte bewerten (SM-2) bzw. Quiz-Antwort wählen |
| `H` | Hinweis anzeigen (Karteikarten und Quiz) |
| `S` | Aktuelle Karte markieren (Karteikarten und Quiz) |
| `Z` | Letzte Kartenbewertung rückgängig machen |
| `Strg+Shift+C` | Aktuelle Karte in die Zwischenablage kopieren |
| `Strg+Enter` | Offenes Formular bzw. Lernschritt absenden/weiter |
| `Strg+S` | JSON-Backup exportieren |
| `/` | Suche in der Bibliothek fokussieren |
| `Esc` | Dialog, Palette oder Lernmodus schließen |

## Privatsphäre & Datenspeicherung

Alle Inhalte und Lernstände werden ausschließlich lokal im `localStorage` des Browsers (`openstudy.v2`, Fokus-Timer unter `openstudy.focus`) gespeichert. Es findet kein Server-Upload und kein Tracking statt. Die Textverarbeitung ist eine lokale JavaScript-Heuristik (kein KI-Modell); automatisch erstellte Karten lassen sich in der Vorschau und jederzeit nachträglich anpassen.

## Projektstruktur

- `index.html` – Semantische Seitenstruktur, Views, Dialoge, Lernmodus-Overlay & Command Palette
- `styles.css` – Designsystem (Hell-/Dunkelmodus, responsive Layouts, 3D-Flip, Diagramme, Druckansicht)
- `app.js` – Store, Renderer, Fokus-Timer, Lernmodi, Modals & Event-/Tastatursteuerung
- `src/icons.js` – Inline-SVG-Iconbibliothek und Fach-Farbpaletten
- `src/engine.js` – Reine, testbare Logik (SM-2-SRS, Quiz-Builder, Fuzzy-Bewertung, NLP-Parser, Such-/Sortier-/Plan-Helfer, Backup-Validierung, CSV/Markdown/TSV-Export, v1→v2-Migration)
- `src/starter-data.js` – Beispiel-Lernsets, Lernimpulse und Beispieltexte für den Import
- `serve.js` – optionaler, abhängigkeitsfreier lokaler Webserver
- `tests/engine.test.js`, `tests/engine.helpers.test.js`, `tests/engine.plan.test.js` – Unit-Tests mit Node.js (`node:test`, ohne externe Abhängigkeiten)

## Tests ausführen

```bash
node --test tests/*.test.js
```
