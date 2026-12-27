# Spielfassung der Bogenschützen

`./bau.sh` macht aus den hohen Modellen (230 000 bis 520 000 Dreiecke je Stufe) zwei leichte Fassungen:

| Datei | Dreiecke | Größe | Zweck |
|---|---|---|---|
| `../mensch<N>_spiel.glb` | höchstens 15 000 | unter 500 KB | normale Darstellung, auch nah |
| `../mensch<N>_fern.glb` | höchstens 3 000 | unter 160 KB | Spielkamera, Figur bis etwa 150 Pixel hoch |

Eingaben: `../koerper.glb`, `../haare<N>.glb`, `../kleidung<N>.glb`, `../waffe<N>.glb`, `../gelenke.json` und
`../../projektile/pfeil_mensch<N>.glb`. Nach jedem Neubau von Körper, Haaren, Kleidung oder Waffe `./bau.sh` erneut aufrufen
(etwa 5 Minuten für alles). Es ist keine Handarbeit nötig, solange die Teilnamen bleiben.

    ./bau.sh            alles            ./bau.sh 2          nur Stufe 2
    NUR=spiel ./bau.sh  nur Spielfassung NUR=fern ./bau.sh   nur Fernfassung

Benötigt Node (ab 22) und Python 3. Die Pakete numpy, scipy, meshoptimizer und embreex richtet `bau.sh` beim ersten Mal in
`~/.cache/spielfassung_py` ein (anderer Ort: `PAKETE=<Ordner>`), nichts davon kommt ins Repo.

## Verwenden

Die ganze Figur steckt in einer Datei, sie wird als Körper **und** als Waffe angegeben (nur mit Waffe zeichnet
`animation/skelett.js` die Griffhand). `gelenke.json` bleibt nötig:

    const g = 'mensch2_spiel.glb';
    const satz = await ladeBausatz({ basis: '../modelle/mensch/', koerper: g, waffe: g, gelenke: 'gelenke.json' });

- Teilnamen und Lage sind die der hohen Fassung, Skelett, Clips und Nachschwingen laufen unverändert.
- Ohne Waffe laden heißt hier: vorher `bogen*` und `pfeil` aus den Teilen entfernen, sie sind Teil der Datei.
- Teil `pfeil` ist genau das Geschoss aus `modelle/projektile/`, beim Abschuss wechselt also nichts.
- Material einwandiger Tücher endet auf `_umhang`, damit `skelett.js` es beidseitig zeichnet.
- Dateien enthalten Dreiecke ohne Fläche (`i,i,i`), die nie gezeichnet werden: Messpunkte für Sehnenrille, Biegestellen, Umhang,
  Federbusch und Zipfel (siehe `messpunkte.py`). Nicht durch ein Aufräumwerkzeug schicken.

## Ablauf

1. `sicht.py`, `posen.mjs`: Was ist von außen je zu sehen? Strahlen in Ruhe und vier Extremposen (`posen.js`).
2. `schale.py`: Verdecktes entfällt bis auf einen Sicherheitsrand (Haut 22 mm, Stoff 16 mm); Schnittränder benachbarter Teile
   werden punktgleich gemacht, doppelwandige Tücher einwandig.
3. `reduktion.py`: Reduzieren der ganzen Figur auf einmal (meshoptimizer) mit Wichtigkeit, Normalen und Extremposen als Fehlermaß.
   Danach wird die wirkliche Abweichung gemessen, zu grobe Stellen werden wichtiger, vier Durchgänge, der beste zählt.
4. Punkte und Normalen werden an die hohe Fläche angepasst; Nieten und Knöpfe werden kleine Pyramiden, Inschriften farbige Felder.
5. `messen.mjs`: vergleicht alles, was `skelett.js` aus der Geometrie misst, mit der hohen Fassung und bricht bei NaN oder
   zu großer Abweichung mit Fehler ab.

Alle Stellschrauben stehen in `regeln.py` (nach Teilnamen). `python3 pruefen.py <N> [spiel|fern] [ausführlich]` misst Umriss und
Löcher. Sichtprüfung: `turm/vorschau/spielfassung.html` (Entfernung, Posen, Drahtgitter).

## Keine Textur

Farb- und Normalentexturen wurden nicht gebacken. `glb.js` liest keine Texturkoordinaten und keine Bilder, `skelett.js` fasst alle
Teile nach Materialklasse zusammen und müsste sie mitführen. Gewonnen wären nur Kettenringe, Nähte und Gamaschenwickel aus der
Nähe; aus Spielentfernung ist kein Unterschied zu sehen. Das Kettengeflecht bekommt stattdessen eine angepasste Rauheit und Farbe.

## Andere Figuren (Ork)

    NAME=ork QUELLE=../../ork ZIELORDNER=../../ork DATEIEN='koerper.glb waffe{}.glb' ./bau.sh 1

- `NAME`: Anfang der Ausgabedateien (`ork1_spiel.glb`, `ork1_fern.glb`). `DATEIEN`: Eingaben aus `QUELLE`, `{}` ist die Stufe,
  Körper zuerst, Waffe zuletzt; Kleidung, sobald vorhanden, dazwischen: `'koerper.glb kleidung{}.glb waffe{}.glb'`.
- In `QUELLE` muss auch `gelenke.json` liegen. Teilnamen müssen `ketteFuer` in `animation/skelett.js` bekannt sein.
- Waffenhand: gibt es `hand_r_griff`, gilt rechts, sonst links. Das Gesicht wird über `kopf_augen` gefunden.
- Neue Kleidungsteile bei Bedarf in `regeln.py` eintragen: `ENTFAELLT` (Nähte und Kleinkram), `EINWANDIG` (doppelwandige Tücher),
  `WICHTIG`, `AUFLIEGEND`. Eigene Regeln je Figur stehen am Ende der Datei.
- Haut, die `skelett.js` unter Kleidung weglässt, erkennt das Werkzeug an denselben Mustern (`DECKT` in `sicht.py`); wird das dort
  geändert, hier nachziehen.
- Viele Gegner gleichzeitig: kleinere Ziele in `ZIEL` (`regeln.py`) setzen, für Orks eher 6 000 und 1 500.
