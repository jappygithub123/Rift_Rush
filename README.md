# Rift Rush — Zero Gravity

Spielbare Alpha 0.1.0 des 3D-Antigravitationsrennspiels für die Mega-Chip-Arcade. Auf Eclipse führen die Routen Orbit, Helix und Dive um einen dunklen Stern. Wer die beiden Sprungringe trifft, kann über Nadelöhr und Flip auf die Unterseite von Orbit wechseln.

## Spielen

Im Verzeichnis [release/mega-chip/games/rift-rush](release/mega-chip/games/rift-rush/) liegt das fertige Webpaket. Den gesamten Ordner über einen statischen HTTP-Server bereitstellen. Für den direkten Start per Doppelklick erzeugt `pnpm build` gefolgt von `pnpm offline` die Datei `artifacts/Rift-Rush.html` mit allen Ressourcen. Beide Varianten benötigen WebGL 2. Für ein neues Checkout mit Node.js 22.12+ oder 24 und pnpm 11 gelten folgende Schritte.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Der lokale Server nennt die Adresse im Terminal. Auf **Rennen starten** drücken. Die Kugel beschleunigt von selbst. Die Richtungstasten reichen für eine erste Runde.

| Aktion | Tastatur | Touch / Gamepad |
| --- | --- | --- |
| Lenken | A und D oder ← und → | Linke Tasten / linker Stick |
| Springen, im Tunnel die Wand wechseln | Leertaste | ↑ / A |
| Boost | Shift halten | Blitz / RT |
| Pause | Esc | Pause / Start |
| Neustart | R | Pausemenü |
| Kamera, Vollbild | C, F | Einstellungen, Vollbildsymbol |

## Bauen und prüfen

| Befehl | Ergebnis |
| --- | --- |
| `pnpm test` | Tests für Strecken, Steuerung, Punktestand, Landungen, Abzweigungen und Ghosts |
| `pnpm benchmark` | Sechs Varianten mit je fünf reproduzierbaren Bot-Fahrten |
| `pnpm build` | Relatives Webpaket in `dist/arcade/rift-rush/` mit lokalen Assets und Lizenzhinweisen |
| `pnpm offline` | Einzeldatei in `artifacts/Rift-Rush.html` für lokale Tests |
| `pnpm qa` | Test des gebauten Webpakets in lokal installiertem Chrome, einschließlich Touch-Emulation |
| `pnpm qa:full` | Komplette Fahrt auf Orbit, Ergebnis, Replay, Neuladen und Ghost Race |

## GitHub und Deployment

`main` enthält den Quellcode, die Tests, die [Roadmap](ROADMAP.md) und den zugehörigen Stand in `release/`. Mit `pnpm release:check` lässt sich dieser Stand gegen einen frischen Build prüfen. Nur bei einem neuen Release aktualisiert `pnpm release:build` die versionierten Spieldateien.

Die Website übernimmt das geprüfte Webpaket und die Kachel in einem eigenen GitHub-Commit. Erst der Produktionsbranch der Website löst das Cloudflare-Pages-Deployment aus. Der [Ablauf](TECHNICAL.md#arcade) trennt Spielentwicklung und Website-Freigabe. Lokale Testausgaben und private Website-Dateien bleiben außerhalb dieses Repositories.

## Dokumentation

[Roadmap](ROADMAP.md) · [Spielregeln](GAME_DESIGN.md) · [Technik](TECHNICAL.md) · [Prüfprotokoll](TESTING.md) · [Änderungen](CHANGELOG.md)
