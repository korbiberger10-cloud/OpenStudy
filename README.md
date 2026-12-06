# OpenStudy

OpenStudy ist ein kostenloser, persönlicher Lernraum: Lernmaterial wird in Zusammenfassungen, Karteikarten und Übungsfragen verwandelt – dazu kommen Lernsets, ein einfacher Tagesplan und eine Fortschrittsübersicht. Dieses Repository enthält jetzt ein lokal nutzbares MVP der Produktidee.

## Loslegen

Es gibt keine Build-Schritte und keine Abhängigkeiten. `index.html` direkt im Browser öffnen oder im Repository einen lokalen Webserver starten:

```bash
python3 -m http.server 8000 --bind 0.0.0.0
```

Dann `http://localhost:8000` öffnen. Die App benötigt keine externen Schrift- oder Laufzeitdateien und funktioniert auch offline.

## Was funktioniert

- Responsive Lern-Dashboard mit Lernsets, Tagesziel, Schnellwiederholung und Plan.
- Bibliothek mit Suche, Fachfiltern, Favoriten und Sortierung.
- Lernsets aus eingefügtem Text oder `.txt`-/`.md`-Dateien erstellen.
- Lokale, heuristische Zusammenfassungen und automatisch abgeleitete Karteikarten; Karteikarten- und Quiz-Modus.
- Fortschrittsanzeige, gelernte Karten, Lernzeit und Browser-Speicherung.
- Beispielmaterial für Biologie, Geschichte und Englisch.

## Privatsphäre und aktueller Umfang

Das MVP nutzt bewusst keinen Server und kein Konto. Texte und Lernstände werden ausschließlich im `localStorage` dieses Browsers gespeichert. Die Materialverarbeitung ist eine einfache lokale Heuristik und kein KI-Modell; Ergebnisse sollten geprüft und bei Bedarf bearbeitet werden. Die Beispieldaten und Lernstände sind Demoinhalte. Ein gemeinsames Konto, Cloud-Synchronisierung, PDF/OCR-Import, kollaborative Lernsets und echte adaptive Wiederholungsplanung sind mögliche nächste Ausbauschritte.

## Projektstruktur

- `index.html` – Seitenstruktur und Dialoge
- `styles.css` – responsive Gestaltung und Komponenten
- `app.js` – Datenmodell, Materialverarbeitung und Interaktionen
