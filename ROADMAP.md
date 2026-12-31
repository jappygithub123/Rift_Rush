# Rift Rush — Zero Gravity

Entwicklungsplan aus Abschnitt 17 des bereitgestellten Master-Prompts. Der initiale GitHub-Stand f067f21 enthielt nur die README. Die Roadmap folgt dem Stand auf `main`. Prüfbare Ergebnisse stehen in [TESTING.md](TESTING.md), Änderungen in [CHANGELOG.md](CHANGELOG.md).

## Ziel und Spielablauf

Eine frei lenkbare Kugel beschleunigt automatisch. Die Linie, der Zeitpunkt für den Sprung und der verfügbare Boost bestimmen Abzweigungen und Zielzeit. Nach einem Sturz geht es zum letzten Checkpoint. Ein neuer Versuch beginnt ohne Neuladen. Ziel sind 90 bis 180 Sekunden pro Hauptstrecke, eine klar lesbare Flugbahn und stabile 60 Bilder/s auf geeigneter Hardware.

## Meilensteine und Abnahme

| Version | Umfang | Prüfkriterium |
| --- | --- | --- |
| 0.1.0 | Architektur, Rendering und Grundphysik | Relativer statischer Build, WebGL2-Szene, 120-Hz-Simulation, Steuerung und Neustart im Browser |
| 0.2.0 | Lokale Gravitation und 360°-Tunnel | Stetige lokale Koordinaten, Wände und Decke durchfahren, Kamerabasis testen |
| 0.3.0 | Hexagon-Shader und Kugelmaterialien | Drei Routenfarben, reaktive Oberflächen, neun wählbare Materialien in der Szene |
| 0.4.0 | Dynamische Reflexionen und Kamera | Reflexionsprobe, Chase, Cinematic, FPV, Near Ball und Replay, Komfortmodus, Perspektivwechsel prüfen |
| 0.5.0 | Vollständige Eclipse-Strecken | Orbit, Helix und Dive mit gemeinsamen Kreuzungen, Loopings, Freifall und Bot-Zeiten |
| 0.6.0 | Jumps, Shortcuts und Boost-System | Sprungweiten, Zielringe, Nadelöhr und Flip einzeln und kombiniert, Landungen, Kollisionen und Respawns prüfen |
| 0.7.0 | Hauptmenü und Spielmodi | 3D-Auswahl, Zeitfahren, Training, Geist, Zen, Arcade, HUD, Pause, Ziel und Einstellungen durchspielen |
| 0.8.0 | Audio, Ghosts und Fortschritt | Eigener Soundtrack, reaktive Effekte, kompakte Replays, Bestzeiten und Medaillen nach Seitenwechsel prüfen |
| 0.9.0 | Performance, Mobile und QA | Adaptive Auflösung, Touch, Gamepad, Entwicklerwerkzeuge, automatisierte Browser- und Physiktests, echte Geräte gesondert bewerten |
| 1.0.0 | Vollständiger Arcade-Release | Isolierte Preview, Kachel hinter bestehendem Zugang, kein Sitemap-Eintrag, Cache und Indexierung prüfen, Rückfallstand, Website-Regression und anschließende Live-Prüfung |

## Reihenfolge

1. Spiel, Tests und Dokumentation im eigenen Feature-Branch aufbauen. Physik, Geometrie, Shader, Audio und Speicherung über gemeinsame Datenformate verbinden.
2. Jeden Abschnitt zuerst mit reproduzierbaren Eingaben testen. Anschließend Ansicht und Bedienung im Browser kontrollieren, auch im mobilen Querformat.
3. Die drei Linien einzeln abstimmen, dann die verbindenden Sprünge, Ghosts, Fortschritt und Modi integrieren. Fehler, Leistungsgrenzen und noch offene Freigaben festhalten.
4. Nur die gebauten Dateien in einen eigenen Spieleordner der bestehenden Arcade integrieren. Zugriffsschutz, bestehende Kacheln und historische Versionen bewahren. Preview und Produktion getrennt behandeln.

## Ausblick nach Eclipse

Austauschbare Ghosts, lokale Namensranglisten, Tagesaufgaben, Endlosmodus und später Multiplayer. Weitere Welten sind Neon Abyss, Fractal Garden, Ocean of Glass und Godmode. Jede Welt braucht eigene Streckendaten, visuelle Regeln, Gravitationswechsel und reproduzierbare Testfahrten.

## Aktueller Stand

**Alpha 0.1.0 · Eclipse · 31.12.2026** mit [fertigem Webpaket](release/mega-chip/games/rift-rush/). Der erste Meilenstein ist spielbar und geprüft. Die höheren Meilensteine bezeichnen geplante Abnahmen. Bereits integrierte Teile späterer Meilensteine sind noch keine abgeschlossenen Releases.

| Bereich | Bereits im Spiel | Nächste Prüfung oder Erweiterung |
| --- | --- | --- |
| 0.1–0.2 | WebGL 2, feste Zeitschritte, freie Querbewegung, Tunnel und Wandwechsel | Flug- und Landekontakte von der aktiven Spline lösen, schnelle Übergänge mit Kollisionsflächen prüfen |
| 0.3–0.4 | Hexagon-Shader, neun Materialien, Reflexionskamera, Perspektiven, Komfort | Kamera bei Abkürzungen und Tunnelausfahrten automatisiert auf Rotationssprünge prüfen, Partikel und optionale Nachbearbeitung ergänzen |
| 0.5–0.6 | Drei komplette Runden, zwei kombinierbare Abkürzungen, Rampen, Boost, sieben Haupt-Checkpoints je Kurs | Alternative Landungen, Auffangstrecken und zusätzliche Herausforderungen für Fortgeschrittene entwerfen |
| 0.7–0.8 | Fünf Modi, 3D-Karte, Materialvorschau, MP3, dynamische Effekte, Ghost v2 | Eingaben an echten Controllern testen und weitere freischaltbare Ziele ausbalancieren |
| 0.9 | 22 Tests, Bot-Benchmark, Browserlauf, Touch-Emulation, adaptives Rendering | Reale Mobilgeräte, Safari und längere Lasttests, GPU-Speicher messen |
| 1.0 | Alpha-Kachel als 18. Spiel, lokaler Test von Auswahl, Start und Rückkehr, versioniertes Webpaket | Regulären Start nach Anmeldung und echte Mobilgeräte vor der Freigabe als 1.0 testen |

### Wiedereinstieg

1. `pnpm test`, `pnpm benchmark`, `pnpm build` und `pnpm qa` ausführen. Die aktuelle Spielversion lässt sich mit `pnpm offline` als einzelne HTML-Datei bauen.
2. In `arcade/rift-rush/src/race.js` bei `pose`, `launch` und `land` beginnen. Den Flug zwischen zwei unabhängigen Flächen zuerst als isolierten Test mit schrägem Aufsatz und verfehlter Kante modellieren. Die bestehenden sechs Routenvarianten als Regression beibehalten.
3. Aktuelle Grenzen in [TESTING.md](TESTING.md) und die Vorschau in [TECHNICAL.md](TECHNICAL.md) beachten. Für jeden Release die Prüfergebnisse aktualisieren und das Paket mit `pnpm release:check` abgleichen.
