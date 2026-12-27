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

## Punktfarben

Hat ein Modell weich verlaufende Punktfarben (`COLOR_0`, linear, malgenommen mit der Materialfarbe), bleiben sie erhalten:

- Beim Reduzieren lenken sie leicht mit (`FARBE` in `regeln.py`), sie gelten nie als Naht.
- Danach bekommt jeder Punkt die Farbe, deren Verlauf der hohen Fassung am nächsten kommt. Es gibt genau eine Farbe je Ort und
  Material, auch über Teilgrenzen hinweg: am Schnitt zweier Hautteile entsteht kein Farbsprung.
- Geschrieben wird `COLOR_0` als Uint8-VEC4 (4 Byte je Punkt), nur bei Materialien, die schon vorher Punktfarben hatten.
  Modelle ohne Punktfarben ergeben Byte für Byte dieselben Dateien wie zuvor.
- `pruefen.py` meldet die Farbabweichung und den größten Sprung an gemeinsamen Punkten (muss 0 sein).

## Andere Figuren (Ork)

    NAME=ork QUELLE=../../ork ZIELORDNER=../../ork DATEIEN='koerper.glb haare{}.glb kleidung{}.glb waffe{}.glb' ./bau.sh 1

(`QUELLE` und `ZIELORDNER` am besten als ganze Pfade.) Ergebnis: `ork1_spiel.glb` mit höchstens 7 500 und `ork1_fern.glb` mit
höchstens 1 800 Dreiecken, etwa 280 und 110 KB, gut eine Minute.

- `NAME`: Anfang der Ausgabedateien und Schalter für eigene Regeln. `DATEIEN`: Eingaben aus `QUELLE`, `{}` ist die Stufe,
  Körper zuerst, Waffe zuletzt.
- In `QUELLE` muss auch `gelenke.json` liegen. Teilnamen müssen `ketteFuer` in `animation/skelett.js` bekannt sein.
- Waffenhand: gibt es `hand_r_griff`, gilt rechts, sonst links. Das Gesicht wird über `kopf_augen` gefunden.
- Alle Ork-Werte (Ziele, Teile, Vorräte) stehen im letzten Block von `regeln.py`; die Werte der Menschen bleiben davon unberührt.
  Neue Teile dort eintragen: `klein` (entfällt), `EINWANDIG`, `WICHTIG`, `EIGEN` (fester Dreiecksvorrat, damit ein Teil nicht dem Budget
  zum Opfer fällt: Hauer, Zähne, Mund, Krallen, Schild, Schulterstück, Schurze).
- `VERBUND`: Hautteile mit gleichem Material werden als eine Fläche reduziert und danach wieder den Teilen zugeordnet. Das setzt
  voraus, dass Rumpf, Arme und Beine wirklich **ein** Hautmaterial haben (Farbe über `COLOR_0`); viele einzelne Hautmaterialien
  verbrauchen das ganze Budget an ihren Grenzen.
- `FLECK`: kleine Rost-, Kerben- und Maserungsflecken an Schild und Schwert nehmen das Material ringsum an.
- `GANZ`: Teile, die nicht an der Sichtbarkeit beschnitten werden. Geschlossene Körper (Schild, Schulterstück) bekommen beim Reduzieren
  sonst Zacken und Löcher an den Schnittkanten.
- `DREHEN`: Bei großen Flächen (Haut, Schurze) wird nach dem Anpassen eine Kante umgelegt, wo ein Dreieck quer zur hohen Fläche steht.
- Neu aufgebaut statt reduziert (`ersatz.py`, `zotteln` in `reduktion.py`), Maße kommen immer aus der hohen Fassung:
  - `ZOTTELN`: Das Fell aus rund 1 500 Büscheln wird zu breiten Zotteln zusammengefasst (80 zu je 6 Dreiecken, fern 44 zu je 1).
  - `RIEMEN`: Der Brustriemen wird aus Querschnitten gebaut und erst über die fertige grobe Haut gelegt, mit festem Mindestabstand.
    Schnalle und Riemenende gehen mit. Reduziert man Riemen und Haut einzeln, verschwindet der Riemen stückweise in der Haut.
  - `ZOPF`: Was weiter als 8 mm vom Kopf absteht, wird ein Schlauch mit aufgefächerten Spitzen.
  - `PLATTE`: dunkle Scheibe im Inneren des Schildes, damit man durch vergröberte Fugen nicht hindurchsieht.
- Mit Kieferknochen kommt die Pose `maul` dazu (`posen.js`). Mundhöhle und Mundwände (`*_mund`, `*_mundwand`) werden in dieser Pose reduziert und beim
  Anpassen nicht verschoben: bei geschlossenem Mund liegen ihre Wände aufeinander, da entscheiden Millimeter.
- Haut, die `skelett.js` unter Kleidung weglässt, erkennt das Werkzeug an denselben Mustern (`DECKT` in `sicht.py`); wird das dort
  geändert, hier nachziehen.
- Sichtprüfung: `turm/vorschau/spielfassung.html?figur=ork`.
