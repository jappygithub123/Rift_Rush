# Technischer Aufbau

Der Einstieg ist `arcade/rift-rush/index.html`. Vite baut ES-Module, Three.js, Schriftarten und Musik mit relativen URLs. Die Anwendung benötigt zur Laufzeit weder CDN noch Backend. Die getrennte Offline-Datei enthält dieselben Ressourcen als Daten-URLs und eingebettete Skripte.

## Simulation

`src/race.js` verwaltet die Streckensplines und den veränderlichen Rennzustand. Einheiten sind Meter, Sekunden und Radiant. Die Hauptkurse verwenden nach Bogenlänge abgetastete Catmull-Rom-Kurven. Aus Tangente und Querachse entsteht die lokale Normale. Für Loopings stabilisiert eine zusätzliche Bezugsachse den Rahmen in vertikalen Passagen. Positive Querpositionen liegen vom Fahrer aus rechts.

`src/main.js` sammelt die Zeit zwischen Bildern und ruft die Simulation in Schritten von 1/120 s auf. Bei einem blockierten Hauptthread werden höchstens 200 ms nachgeholt. Im Hintergrund pausiert das Spiel. Sprünge prüfen überquerte Abschnittsgrenzen, Abstand zur Oberfläche, Ringradius und seitliche Auslenkung. Der Flug über eine Lücke benutzt die Verbindung der Rampenenden mit einem berechneten Höhenimpuls. Es gibt keine universelle kontinuierliche Kollisionsprüfung gegen beliebige Dreiecksnetze.

## Darstellung und Ton

- `track.js` baut nahe und vereinfachte ferne Geometrie in Abschnitten. Der Shader zeichnet Hexagonränder, Impulse, Kontaktabdunklung, Ringe und Beschleuniger in Streckenkoordinaten.
- `sky.js` zeichnet einen prozeduralen Nachthimmel mit Akkretionsscheibe. Instanzierte Asteroiden geben Tiefenhinweise.
- `view.js` berechnet die Kamerabasis mit Quaternionen. Eine CubeCamera rendert eine dynamische Umgebung bei ausgeblendeter Kugel und reduzierter Streckengeometrie. Auflösung und Aktualisierung richten sich nach Grafikprofil und Bildzeit. Die Übersicht zeichnet dieselben Kurven orthografisch.
- `ui.js` und `style.css` liefern die Menü- und HUD-Ebene. Die Eingaben von Tastatur, Gamepad und mehreren Touchkontakten laufen in `main.js` zusammen.
- `audio.js` erzeugt Web-Audio-Effekte und analysiert die Bassenergie der lokalen Musik für Lichtreaktionen. Der instrumentale Track wurde eigens mit Sound erzeugt und als 84,7 s lange Stereo-MP3 eingebunden. Die Tonwiedergabe startet nach einer Interaktion.

## Daten

`records.js` speichert Zeiten, Höchstpunktzahl und Ghost je Startkurs unter `rift-rush.eclipse.v2.run.<index>`. Einstellungen stehen in `rift-rush.eclipse.preferences.v1`. Ohne Zugriff auf localStorage bleibt der Fortschritt nur im Arbeitsspeicher. Lokale Dateien und Webserver können getrennte Speicherbereiche verwenden.

Ghost v2 hält nominal zwölf Proben pro Sekunde und zusätzliche Zustandsübergänge fest. 30 Bytes kodieren Zeit, Weltposition, Quaternion, Fortschritt, Streckenmeter, Geschwindigkeit, Boost und Zustandsbits. Wiedergabe interpoliert Position und Rotation. Respawns sind harte Schnitte. Ungültige Dateien werden ignoriert. Alte lokale v1-Testdaten werden nicht übernommen.

## Arcade

Die lokale Vorschau erwartet den bestehenden Mega-Chip-Ordner als Argument. Sie erzeugt eine frische Kopie unter `.local/`. Der Quellordner bleibt unverändert.

```sh
pnpm build
pnpm offline
pnpm arcade:preview "/Pfad/zur/Website/mega-chip"
node tests/local-preview.mjs "/Pfad/zur/Website/mega-chip"
```

Die Vorschau übernimmt das Webpaket nach `games/rift-rush/`, ergänzt beide Spiellisten und registriert den Startpfad. Sie bewahrt vorhandene Spiele und Versionshistorien. Bei erneutem Aufruf mit gleicher Version wird die Kachel nicht dupliziert. Der lokale Test prüft die Passwortansicht ohne Anmeldung und startet das Offline-Spiel separat.

### Veröffentlichung aus GitHub

1. Spielversion und Änderungen dokumentieren. Mit `pnpm test`, `pnpm benchmark`, `pnpm build` und `pnpm qa:full` prüfen. Für ein neues Release `pnpm release:build` ausführen und mit `pnpm release:check` sämtliche Pfade und Inhalte vergleichen. Quellcode und Webpaket gemeinsam auf `main` versionieren.
2. Für die Website den geprüften Commit wählen. Den Inhalt von `release/mega-chip/games/rift-rush/` am gleichen relativen Pfad unter `mega-chip/games/rift-rush/` übernehmen. Auf der privaten Seite die Vorschau mit der aktuellen Arcade vergleichen. Versionshinweise, Kategorie, Icon-Pfad, Highscores und Cache-Version der Bibliothek prüfen. Die bestehende Anmeldung bleibt erhalten.
3. Den Produktionsbuild der Website samt Integritätsprüfungen ausführen. Die Spielseite bleibt auf `noindex` und außerhalb der Sitemap. Nur das Webpaket und die nötigen Bibliotheksänderungen zusammen im Website-Repo veröffentlichen. Der dortige Produktionsbranch ist mit Cloudflare Pages verbunden.
4. Deployment-ID, Commit und früheren Rückfallstand im privaten Release-Protokoll festhalten. Die ausgelieferten Dateien, den Einstieg, die Zugriffssperre und den Start in der Arcade prüfen. Ein Commit im Spiel-Repo allein ändert die Live-Website nicht.
