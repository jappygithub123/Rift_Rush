# Rift Rush — Zero Gravity

**Alpha 0.2.0 · Neon Abyss** bringt die neue Strecke **Prisma** in die Mega-Chip-Arcade. Die Kugel beschleunigt auf 10,62 km durch drei Dimensionsportale. Du landest an der Wand, an der Decke und schließlich wieder auf dem Boden. Prisma hat 12,5 % mehr Grundtempo als Eclipse.

Unter **Strecke** bleiben Orbit, Helix und Dive inklusive Nadelöhr und Flip spielbar. Die bisherigen Zeiten und Ghosts behalten ihre Speicherplätze. Der [Archivbranch für Eclipse 0.1.0](https://github.com/jappygithub123/Rift_Rush/tree/archive/eclipse-0.1.0) enthält zusätzlich die ursprüngliche Version.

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
| Nächster Musiktitel | M | Soundtrack im Pausenmenü |
| Neustart | R | Pausemenü |
| Kamera, Vollbild | C, F | Einstellungen, Vollbildsymbol |

## Soundtrack

Über das Musiksymbol oben rechts kannst du alle Titel vorhören und eine Schleife wählen. **Mix** spielt alle fünf Titel nacheinander. Auf Prisma beginnt der Mix mit Photon Drift, auf den Eclipse-Strecken mit dem Original. Die Musik startet nach deiner ersten Interaktion.

| Titel | Tempo | Länge |
| --- | ---: | ---: |
| [Photon Drift](arcade/rift-rush/src/sound/photon.mp3) | 144 BPM | 1 min 47 s |
| [Solar Flare](arcade/rift-rush/src/sound/solar.mp3) | 148 BPM | 1 min 44 s |
| [Amethyst](arcade/rift-rush/src/sound/amethyst.mp3) | 142 BPM | 1 min 48 s |
| [Event Horizon](arcade/rift-rush/src/sound/horizon.mp3) | 146 BPM | 1 min 45 s |
| [Eclipse](arcade/rift-rush/src/sound/eclipse.mp3) | 136 BPM | 1 min 25 s |

## Bauen und prüfen

| Befehl | Ergebnis |
| --- | --- |
| `pnpm test` | Tests für Strecken, Steuerung, Punktestand, Landungen, Abzweigungen und Ghosts |
| `pnpm benchmark` | Sieben Varianten mit je fünf reproduzierbaren Bot-Fahrten |
| `pnpm build` | Relatives Webpaket in `dist/arcade/rift-rush/` mit lokalen Assets und Lizenzhinweisen |
| `pnpm offline` | Einzeldatei in `artifacts/Rift-Rush.html` für lokale Tests |
| `pnpm qa` | Test des gebauten Webpakets in lokal installiertem Chrome, einschließlich Touch-Emulation |
| `pnpm qa:full` | Komplette Fahrt auf Prisma, Musikwechsel, Ergebnis, Replay, Neuladen und Ghost Race |

## GitHub und Deployment

`main` enthält den Quellcode, die Tests, die [Roadmap](ROADMAP.md) und den zugehörigen Stand in `release/`. Mit `pnpm release:check` lässt sich dieser Stand gegen einen frischen Build prüfen. Nur bei einem neuen Release aktualisiert `pnpm release:build` die versionierten Spieldateien.

Die Website übernimmt das geprüfte Webpaket und die Kachel in einem eigenen GitHub-Commit. Erst der Produktionsbranch der Website löst das Cloudflare-Pages-Deployment aus. Der [Ablauf](TECHNICAL.md#arcade) trennt Spielentwicklung und Website-Freigabe. Lokale Testausgaben und private Website-Dateien bleiben außerhalb dieses Repositories.

## Dokumentation

[Roadmap](ROADMAP.md) · [Spielregeln](GAME_DESIGN.md) · [Technik](TECHNICAL.md) · [Prüfprotokoll](TESTING.md) · [Änderungen](CHANGELOG.md)
