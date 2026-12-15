# Kommandozentrale

Statische Seite ohne Build-Schritt. Lokal starten: `python3 -m http.server` und `http://localhost:8000` öffnen
(ES-Module brauchen einen Webserver, `file://` reicht nicht).

| Pfad | Inhalt |
|---|---|
| `index.html` | Kommandozentrale: Startseite als Desktop mit Symbolen, Startmenü, Fenstern und Taskleiste |
| `hub/sections.js` | Rubriken der Kommandozentrale (Liste `SECTIONS`) – hier neue Rubriken eintragen |
| `hub/hub.js`, `hub/hub.css` | Desktop-Logik (Fenster, Startmenü, Hash-Links wie `index.html#spiele`) und Gestaltung |
| `hub/settings.js` | Einstellungen (Farbschemata inkl. hell, Animation, Symbol-/Schriftgröße, Uhr) – Fenster `index.html#einstellungen`, gespeichert in localStorage |
| `hub/backdrop.js` | Animierter Hintergrund (Radar, Raster, Punkte-Globus) |
| `hub/icons.js` | Eigene SVG-Symbole für Rubriken (`icon(name, farbe)`) |
| `druck/` | 3D-Druck: Projekte (`druck/projekte.js`) mit STL/OBJ/3MF-Viewer; „Auftrag an Claude“ (`druck/auftraege.js`): Aufträge zu Projekten/Teilen mit Status (offen, in Arbeit, erledigt, Rückfrage) und Antwort, gespeichert online (`claude.use("db")`, Sammlung `druckauftraege`) – nur als ganze Seite, nicht im Hub-Fenster |
| `medien/` | Serien & Filme: eigene Liste mit Status, Bewertung, Notizen, eigenen Listen; Infos zu TV-Terminen, Streaming und neuen Staffeln in Deutschland per Websuche (`claude.use("sample")`); gespeichert online (`claude.use("db")`, Sammlung `medien`) oder sonst im Browser, Export/Import als JSON |
| `piraten/` | Piraten-Imperium: Survival-Aufbauspiel auf einer 3D-Insel – eigene Figur steuern, Bäume/Steine/Erze abbauen, Werkzeuge craften (Hände → Stein → Eisen), Dorf bauen, Tag/Nacht mit Nachtgegnern, Hunger, Überfälle der Kronmarine, Schiff zu anderen Inseln. Steuerung: WASD/Pfeile laufen, Shift rennen, Maus ziehen dreht, Mausrad zoomt, Leertaste/Klick abbauen/angreifen, E benutzen, I/Tab Inventar & Handwerk, B Baumenü (R drehen, Esc abbrechen), F essen, 1–9 Hotbar, V Dorf, K Skills, H Hilfe. Am Handy/Tablet (automatisch erkannt): Joystick links (weit ausschlagen = rennen), Wischen dreht die Kamera, zwei Finger zoomen, Knöpfe rechts unten für Abbauen/Angreifen (halten), Benutzen, Essen, Inventar, Bauen (Boden antippen, ⟳ drehen, ✓ setzen), ☰ für Dorf/Skills/Hilfe; Rohstoffe und Gegner in der Nähe lassen sich auch antippen. Spielstand in localStorage `piraten-survival-v2` |
| `piraten/game.js` | Hauptschleife, Spielstand, Spielfigur, Kamera, Eingabe |
| `piraten/touch.js` | Touch-Steuerung für Handy und Tablet: Erkennung, Joystick, Kamera-Wischen/Pinch, Aktionsknöpfe |
| `piraten/data.js` | Gegenstände, abbaubare Ressourcen, Rezepte, Gebäude, Schwierigkeitsgrade |
| `piraten/world.js` | Inselwelt, Ressourcen-Knoten (Abbau, Respawn), Tag/Nacht |
| `piraten/village.js` | Bauen mit Vorschau, Gebäude, Dorfbewohner (sammeln automatisch), Siedlungsstufen |
| `piraten/enemies.js` | Nachtgegner (Krabben, Skelettpiraten), Überfälle der Kronmarine, Wachtürme |
| `piraten/sea.js` | Schiff, Seekarte, Fahrten zu anderen Inseln |
| `piraten/ui.js`, `piraten/models.js` | Oberfläche (Hotbar, Inventar, Crafting, Baumenü, Quests) und eigene Modelle (Spieler, Gegner, Ressourcen, Dorfbauten) |
| `testraum/` | Begehbarer Testraum mit allen 3D-Modellen (WASD + Maus, Touch-Joystick) |
| `shared/kit.js` | Baukasten: Materialien, Fenster, Türen, Dächer, Wände, Requisiten, Piratenfigur, `bake()` |
| `shared/nature.js` | Palmen, Mangobaum, Büsche, Farne, Gras, Bananen, Felsen (gleicher Maßstab wie die Gebäude) |
| `shared/buildings.js` | Alle Gebäude (Kontor, Hütte, Holzfäller, Brennerei, Taverne, Fischer, Wachturm, Fort, Leuchtturm, Steg) |
| `shared/paths.js` | Wegtypen (Trampelpfad, Bohlenweg, Pflasterstraße) mit Bonus auf die Transportzeit |
| `shared/models-detail.js` | Schiffe (Galeone, Schaluppe, Ruderboot) und Totenkopf-Insel |
| `shared/navy.js` | Kronmarine (Gegenspieler): Kutter, Fregatte, Linienschiff, Festung, Außenposten, Matrosen |
| `shared/ships.js` | Schiffe der Piraten: Fleute, Kauffahrer (Handel), Kaperbrigantine, Schwarze Galeone (Krieg), Truppenschiff, Pferdetransporter |
| `shared/people.js` | Figuren: Dorfbewohner, Truppen (Entermann, Musketier, Kanonier, Offizier, Fahnenträger), Pferd, Reiter, Katapult, Mörser, Brandraketen |
| `piraten/progress.js` | Skill-Baum, Siedlungsstufen, Hausstufen, Quests |
| `shared/islands.js` | weitere Inseln (Palmenatoll, Rumfelsen, Goldsand, Kronfeste) auf dem gemeinsamen Bauraster |
| `shared/models.js` | Insel, Wasser, Himmel, Licht |
| `shared/catalog.js` | Verzeichnis aller Modelle nach Themen mit Codes (G1, N3 …) |
| `shared/fx.js` | Pixel-Effekte aus pixelfx als three.js-Sprites (`createPixelFx`, `createFxLayer`) |
| `testraum/physics.js` | Physik-Spielplatz mit Rapier: werfen, stapeln, schwimmen |
| `testraum/katalog-piraten.js`, `testraum/aenderungen.js`, `testraum/pruefung.js` | Thema „Piraten 2.x“, Änderungs-Manifest und Prüfliste (✓/✗, db-Sammlung `pruefung`) |
| `vendor/three/` | three.js 0.187 (MIT) |
| `vendor/rapier/` | Rapier 3D 0.21 Physik, WebAssembly eingebettet (Apache-2.0) |
| `vendor/pixelfx/` | Auswahl aus pixelfx 0.3.1, 20 Effekte (MIT, siehe NOTICE.md) |

Maßstab: 1 Einheit ≈ 2 m (Tür ≈ 0,95, Pirat 0,9, Palme 5–7).

Neue Rubrik: in `hub/sections.js` einen Eintrag in `SECTIONS` ergänzen (Ordner mit `items` oder App mit `href`, `open: 'page'` oder `'window'`) –
sie erscheint automatisch als Desktop-Symbol, im Startmenü, in der Taskleiste und als Fenster. Symbolnamen stehen in `hub/icons.js`.

Neues Modell: in `shared/catalog.js` unter einem Thema eintragen – es erscheint automatisch im Testraum in der passenden Reihe.
Im Testraum kann man Objekte anklicken, eine Anweisung notieren und alle Notizen als Text für Claude kopieren.

**Prüfliste (Testraum):** Neue oder geänderte Modelle in `testraum/aenderungen.js` eintragen (`{ id, art: 'neu'|'geändert', stand, text }`, neuer Eintrag oben, neuer `stand` = erneute Prüfung). Sie erscheinen in der Prüfliste ganz oben mit Badge NEU/GEÄNDERT; Antippen springt zum Exponat, ✓ bestätigt, ✗ lehnt mit Kommentar ab. Urteile liegen online in der db-Sammlung `pruefung` (ein Dokument je Teil und Stand: `{ teil, stand, urteil, kommentar, datum }`), sonst im localStorage. „Kommentare kopieren“ liefert alle Ablehnungen als Text.
Die Modelle des Piratenspiels 2.x (`piraten/models.js`) stehen über `testraum/katalog-piraten.js` als Thema „Piraten 2.x“ (Codes Z…) im Testraum.

## Versionen
Jeder Bereich hat eine eigene Versionsnummer (`versionen.js`). Neue Version und Rücksprung: siehe `VERSIONEN.md`.
