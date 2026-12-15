# Versionen

Jeder Bereich hat eine eigene Versionsnummer (1.0, 1.1, 1.2 …). Die Liste steht in `versionen.js`
und wird in der Kommandozentrale angezeigt (Einstellungen → Versionen, Kacheln, Info-Karten).

| Bereich | id | gehört dazu |
|---|---|---|
| Kommandozentrale | `zentrale` | `index.html`, `hub/`, `versionen.js` |
| Piraten-Imperium | `piraten` | `piraten/`, `shared/` |
| 3D-Testraum | `testraum` | `testraum/` (nutzt auch `shared/`) |
| 3D-Druck | `druck` | `druck/`, `vendor/three/addons/` |

## Neue Version
1. Änderung fertig und getestet.
2. In `versionen.js` beim Bereich oben in `verlauf` einen Eintrag ergänzen (`v`, `datum`, `text`).
   Normale Änderung: zweite Stelle +1 (1.4 → 1.5). Großer Umbau: erste Stelle +1 (1.9 → 2.0).
3. Committen und das Schild setzen: `git tag <id>-v<version>` (z. B. `git tag piraten-v1.6`), dann
   `git push --tags`.
4. Beim Veröffentlichen der Seite trägt die Version im Feld *label* die Nummern, z. B.
   „Zentrale 1.2 · Piraten 1.5 · Druck 1.1“.

## Rücksprung
Ein Rücksprung ist selbst eine neue Version, damit nichts verloren geht. Beispiel: Piraten von 1.6 auf den Stand 1.4:

```
git checkout piraten-v1.4 -- piraten/ shared/
# versionen.js: neuer Eintrag 1.7 „Rücksprung auf 1.4“
git commit -am "Piraten 1.7: Rücksprung auf 1.4" && git tag piraten-v1.7
```

Alle Schilder ansehen: `git tag -l` · Unterschied zweier Versionen: `git diff piraten-v1.4 piraten-v1.5 -- piraten/`.
Einfach Claude sagen: „Setz das Piratenspiel auf Version 1.4 zurück.“
