# Projekt-Lobby

Statische Seite ohne Build-Schritt. Lokal starten: `python3 -m http.server` und `http://localhost:8000` öffnen
(ES-Module brauchen einen Webserver, `file://` reicht nicht).

| Pfad | Inhalt |
|---|---|
| `index.html` | Lobby mit allen Projekten (Liste `PROJECTS`) |
| `piraten/` | Piraten-Imperium: Aufbauspiel auf einer 3D-Insel |
| `testraum/` | Begehbarer Testraum mit allen 3D-Modellen (WASD + Maus, Touch-Joystick) |
| `multitwitch.html` | Multi-Twitch-Viewer |
| `shared/models.js` | Gemeinsame Low-Poly-Modelle (Insel, Schiff, Gebäude …) |
| `shared/models-detail.js` | Detaillierte, animierte Modelle (Galeone, Taverne, Fischerhütte, Palme, Totenkopf-Insel) – im Testraum im äußeren Ring |
| `vendor/three/` | three.js 0.187 (MIT) |

Neues Modell: Funktion in `shared/models.js` schreiben und in `CATALOG` eintragen – es erscheint automatisch im Testraum.
