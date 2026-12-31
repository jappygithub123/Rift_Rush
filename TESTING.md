# Prüfergebnisse der Alpha 0.2.0

Getestet am 31.12.2026 auf macOS mit ARM64, Node 24, pnpm 11, installiertem Google Chrome und Playwright Core. Die lokalen QA-Skripte verwenden frische Profile und eine Loopback-Adresse. Chrome lief ohne sichtbares Fenster. Die Testdaten gehören keinem Nutzerkonto.

## Automatisierte Tests

- `pnpm test` bestand mit 30 Tests. Die 20 Simulationstests prüfen unter anderem kontinuierliche lokale Achsen, beide Loopings, 29 Rampen bei sechs Geschwindigkeiten mit und ohne Boost, genaues Treffen und Verfehlen der Ringe, beide Abkürzungen zusammen, aktivierte Boost-Felder, Wandwechsel, Randstürze, Zen und gegen wiederholtes Punkteverdienen gesicherte Checkpoints.
- Zwei Kameratests fahren Helix und Prisma mit Wandwechseln ab und prüfen beide Komforteinstellungen auf stabile lokale Achsen. Ein weiterer Test prüft die drei Dimensionswechsel in einem gespeicherten Prisma-Replay.
- Sieben weitere Tests prüfen Ghost v2, interpolierte Orientierung, Übergänge, Respawns, Datenfehler, Speicherung und Größenbudget. Die dreiminütige Standardaufzeichnung blieb einschließlich Base64 unter 96 KB.
- `pnpm benchmark` fuhr nach dem Aufwärmen jede der folgenden Varianten fünfmal. Kein Respawn, identische Zeiten, Punkte und Zwischenzeiten je Variante. Die Messung umfasst Simulation und Bot, ohne Rendering oder Ton.

| Variante | Zeit in Sekunden | Punkte |
| --- | ---: | ---: |
| Orbit | 105,250 | 16.375 |
| Orbit → Nadelöhr | 100,383 | 25.950 |
| Orbit → Nadelöhr → Flip | 90,992 | 26.625 |
| Helix | 115,517 | 19.125 |
| Dive | 105,742 | 26.400 |
| Dive → Flip | 95,850 | 27.075 |
| Prisma | 124,100 | 21.975 |

## Browser und Ton

`pnpm build` erzeugte ein statisches Paket von rund 11,2 MB. Vite weist auf den gemeinsamen JavaScript-Bundle über 500 kB hin. Er enthält Three.js, ist rund 163 kB gzip-komprimiert und lädt lokal. Die Einzeldatei aus `pnpm offline` ist rund 14,7 MB groß.

`pnpm qa` prüfte WebGL 2, Menü und Dialoge bei 1366 × 768, alle neun Materialien, Wechsel zwischen Strecken, Helix-Training, Sprung, Pause und eingefrorene Uhr, Kamerawahl, Boost, Neustart, Zen, Arcade-Rivalen, Entwicklerwerkzeuge und emulierte Touch-Eingaben bei 844 × 390 und 390 × 844. Dazu kamen alle drei Prisma-Portale über die Trainingsstarts 0, 3 und 7, Musikauswahl und Titelwechsel mit M. Chrome bestätigte Wiedergabeereignisse für alle fünf MP3-Dateien. Die Prüfung erfasst Browserfehler und unerwartete HTTP-Anfragen. Screenshots und Bericht liegen lokal in `artifacts/smoke/`.

`pnpm qa:full` erreichte bei 800 × 450 ohne Lenken oder Boost nach 142,400 s das Ziel auf Prisma. Bronze, Bestzeit, Wiedergabe, Neuladen und Start gegen die gespeicherte Fahrt funktionierten. Die im Fünf-Sekunden-Abstand erhobenen HUD-Stichproben des ersten Durchlaufs zeigten rund 60 Bilder/s bei einem Auflösungsfaktor von 1. Das sind geglättete Framezeiten der lokalen Browserumgebung. Die Anzeige zählt den Hauptpass ohne die zusätzlichen Durchläufe der Reflexionskamera. Die Rohwerte stehen in `artifacts/full/report.json`.

Die vier neuen Stücke wurden als WAV und MP3 angehört. Sie haben je 64 Takte, 142 bis 148 BPM und gemessene Lautheiten zwischen −15,1 und −14,8 LUFS. Der MP3-Durchlauf einschließlich des Übergangs am Schleifenende sowie die Lautstärke der Web-Audio-Effekte wurden separat in Chrome geprüft. Das Offline-Spiel lädt und fährt im lokalen Dateimodus ohne Server.

## Integration und Grenzen

Die lokale Arcade-Kopie enthielt die 17 anderen Spiele und Rift Rush mit beiden Versionshinweisen. Der Browser erreichte die reguläre Passwortabfrage. Die neue Kachel war davor nicht sichtbar. Es wurde kein Passwort eingegeben.

Ein isolierter Komponententest in Chrome prüfte die 18 Kacheln, die Zuordnung der 15 klassischen Auswahlknöpfe, den Spielstart per Kachel und Startknopf, WebGL 2, Beschleunigung und die erste Durchfahrt nach Solar Rift im eingebetteten Fenster mit den Produktionsheadern, Neuladen, Schließen und die Anzeige eines simulierten Punktestands nach einem Seitenwechsel. Ein vollständiger Durchlauf aller anderen Spiele und ein Start in einer angemeldeten Sitzung bleiben offen.

Ausstehend sind echte iPhones und Android-Geräte, physische Gamepads, Safari, Firefox, längere thermische Last, WebGL-Kontextverlust auf Hardware sowie weitere Kamera- und Schwierigkeitsprüfungen. Keine Messung ist als allgemeine Garantie für 60 FPS zu verstehen.

## Diagnose

F3 schaltet die Anzeige ein. Im Rennen startet B die Testfahrt, T schaltet Zeitlupe, V die Kollisionskugel und G eine per Ziehen steuerbare Orbitkamera. 0 bis 7 und auf Prisma zusätzlich 8 springen zum Start oder Checkpoint. Diese Eingriffe deaktivieren das Speichern von Bestzeiten bis zum Neustart.
