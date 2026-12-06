# OpenStudy

OpenStudy ist ein kostenloser, persönlicher Lernraum: Lernmaterial wird in Zusammenfassungen, Karteikarten und Übungsfragen verwandelt – dazu kommen Lernsets, ein automatischer Tagesplan und eine Fortschrittsübersicht. Alles läuft lokal im Browser, ganz ohne Konto und ohne Server.

## Loslegen

Es gibt keine Build-Schritte und keine Abhängigkeiten. `index.html` direkt im Browser öffnen oder im Repository einen lokalen Webserver starten:

```bash
python3 -m http.server 8000 --bind 0.0.0.0
```

Dann die angezeigte Adresse öffnen. Die App benötigt keine externen Schrift- oder Laufzeitdateien und funktioniert auch offline.

## Was die App kann

- **Übersicht** mit persönlicher Begrüßung, „Weiterlernen“ (zuletzt verwendete Sets), automatisch zusammengestelltem **Lernplan** aus deinen fälligen Karten, Tagesziel-Ring mit einstellbarem Ziel und Lernstreak.
- **Bibliothek** mit Volltextsuche (inkl. ⌘/Strg + K), Filtern nach Fach, Fälligkeit, Favoriten und Abschluss, sowie Sortierung nach Aktualität, Fälligkeit, Name, Fortschritt und Kartenzahl.
- **Lernsets erstellen** auf drei Wegen: aus eingefügtem Text (lokale Heuristik erkennt Schlüsselbegriffe und erstellt Fragen, Lückentexte und eine Kurzzusammenfassung – mit Live-Vorschau), aus `.txt`/`.md`-Dateien per Auswahl oder Drag & Drop, oder Karten manuell schreiben. Fächer lassen sich mit eigener Farbe anlegen.
- **Drei Lernmodi** mit echter Wiederholungsplanung (Spaced Repetition, vereinfachte SM-2-Logik):
  - *Karteikarten* mit Umdreh-Animation und Selbstbewertung („Nochmal / Schwer / Gewusst / Leicht“) inkl. Anzeige der nächsten Fälligkeit,
  - *Quiz* mit gemischten Antwortoptionen und sofortigem Feedback,
  - *Selbst schreiben*: Antwort aus dem Kopf tippen, mit toleranter Prüfung vergleichen und ehrlich selbst bewerten.
  „Nochmal“-Karten werden in der Sitzung wiederholt; am Ende zeigt die Auswertung Lernzeit, Ergebnis und die Karten mit Fehlern – inklusive „Falsche nochmal üben“.
- **Schnellwiederholung** (5 Minuten übrig?) und **Fälligkeits-Übersicht** (Glocken-Symbol mit Badge-Zähler).
- **Lernfortschritt** mit Zeitraum 7/14/30 Tage, Balkendiagramm mit dynamischer Skala, Vorperioden-Vergleich, Wissens-Donut (gemeistert / am Lernen / offen), Auswertung pro Fach und pro Lernset.
- **Bearbeiten, duplizieren, löschen** von Lernsets; Karten lassen sich einzeln hinzufügen, ändern und entfernen – der Fortschritt bleibt erhalten.
- **Profil & Einstellungen**: Name, Tagesziel (5–120 min), Hell/Dunkel/System-Design, **Datenexport/-import als JSON** (Backup) und vollständiges Zurücksetzen.
- **Tastaturbedienung**: `⌘/Strg + K` Suche, `Leertaste` Karte umdrehen, `1–4` bewerten, `Esc` schließen, `?` Kürzel-Übersicht.
- **Responsiv** mit Sidebar auf dem Desktop, Icon-Leiste auf Tablets und unterer Navigationsleiste auf dem Handy.

## Privatsphäre

Das MVP nutzt bewusst keinen Server und kein Konto. Texte und Lernstände werden ausschließlich im `localStorage` dieses Browsers gespeichert (`openstudy.v2`; ältere `openstudy.v1`-Daten werden automatisch migriert, Fortschritt inklusive). Die Materialverarbeitung ist eine lokale Heuristik und kein KI-Modell; Ergebnisse sollten geprüft und bei Bedarf bearbeitet werden. Über die Einstellungen kannst du jederzeit ein Backup exportieren oder alle Daten löschen.

## Projektstruktur

- `index.html` – Seitenstruktur, Navigation und Dialoge
- `styles.css` – Design-System (Hell/Dunkel), Komponenten und Responsive-Layout
- `app.js` – Datenmodell, Spaced-Repetition-Logik, Textanalyse und Interaktionen (in Abschnitte gegliedert; die reinen Funktionen wie `makeCards`, `scheduleRating` und `answerMatches` sind auch per Node testbar)

## Mögliche nächste Schritte

- PDF-Import (lokal im Browser)
- Echte adaptive Wiederholungsintervalle pro Karte mit Kalenderansicht
- Cloud-Sync / Konto und kollaborative Lernsets
- Lernziele pro Fach und Wochenziele
