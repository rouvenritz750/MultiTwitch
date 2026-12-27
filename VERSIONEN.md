# Versionen

Jeder Bereich hat eine eigene Versionsnummer (1.0, 1.1, 1.2 …). Die Liste steht in `versionen.js`
und wird in der Kommandozentrale angezeigt (Einstellungen → Versionen, Kacheln, Info-Karten).

| Bereich | id | gehört dazu |
|---|---|---|
| Kommandozentrale | `zentrale` | `index.html`, `hub/`, `versionen.js` |
| Piraten-Imperium | `piraten` | `piraten/`, `shared/` |
| 3D-Testraum | `testraum` | `testraum/` (nutzt auch `shared/`) |
| Grenzwacht | `turm` | `turm/` |
| Serien & Filme | `medien` | `medien/` |
| 3D-Druck | `druck` | `druck/`, `vendor/three/addons/` |

## Neue Version
1. Änderung fertig und getestet.
2. In `versionen.js` beim Bereich oben in `verlauf` einen Eintrag ergänzen (`v`, `datum`, `text`).
   Normale Änderung: zweite Stelle +1 (1.4 → 1.5). Großer Umbau: erste Stelle +1 (1.9 → 2.0).
3. Committen mit der Nachricht `[<id> <version>] Was sich geändert hat`, z. B. `[piraten 1.6] Neue Gebäude`.
   Den Commit-Hash beim Eintrag als `commit` nachtragen (spätestens mit der nächsten Version).
   (Git-Tags gehen in dieser Umgebung nicht zum Server, deshalb Hash + Nachricht statt Tags.)
4. Beim Veröffentlichen der Seite trägt die Version im Feld *label* die Nummern, z. B.
   „Zentrale 1.2 · Piraten 1.5 · Druck 1.1“.

## Rücksprung
Ein Rücksprung ist selbst eine neue Version, damit nichts verloren geht. Beispiel: Piraten von 1.6 auf den Stand 1.4:

```
git checkout 40b3942 -- piraten/ shared/      # Hash von 1.4 aus versionen.js
# versionen.js: neuer Eintrag 1.7 „Rücksprung auf 1.4“
git commit -am "[piraten 1.7] Rücksprung auf 1.4"
```

Version finden: Hash steht in `versionen.js`, sonst `git log --grep='\[piraten 1.4\]'`.
Unterschied zweier Versionen: `git diff 40b3942 5aabf9a -- piraten/`.
Einfach Claude sagen: „Setz das Piratenspiel auf Version 1.4 zurück.“

## Test-Kopie und Live-Version
Es gibt zwei veröffentlichte Seiten:

| Seite | Zweck |
|---|---|
| Kommandozentrale | **Live** – stabil, ändert sich erst nach Freigabe |
| Kommandozentrale (Test) | **Test** – jedes Update landet zuerst hier, mit Hinweis „TESTVERSION“ |

Ablauf bei jedem Update: fertig bauen → auf die **Test-Seite** veröffentlichen (dort `TEST = true` in
`versionen.js`) → testen → nach Freigabe dieselben Dateien auf die **Live-Seite** (mit `TEST = false`).
Beide Seiten haben eigene Daten (z. B. die Serien-Liste): Testeinträge landen nicht in der echten Liste.
