# Rankenschrift – Zierschrift der Waffen (Grenzwacht)

Eine eigene, fließende Zierschrift für Bögen, Köcher und Pfeilspitzen. Die Stimmung ist von elbischer Kalligrafie
angeregt: geschwungene, spitz auslaufende Federzüge und eine durchlaufende Zeile. Das System ist aber **eigenständig**,
also weder Tengwar noch ein Text aus fremden Werken:
- Jedes Wort ist **ein einziger durchlaufender Federzug** auf einer gedachten Grundlinie. Er beginnt mit einem
  Anstrich und endet in einem kleinen Endschwung.
- **Mitlaute** sind Figuren in diesem Zug: Schlaufen nach oben oder unten, Wellen, Zacken, Ösen, Achten. Einige
  tragen ein **Querhäkchen**.
- **Selbstlaute** stehen **in der Zeile** als kleine Delle, kleiner Buckel, kleiner Zickzack, kleine Unteröse oder
  Doppeldelle. Es gibt keine Zeichen über oder unter den Buchstaben.
- Wo sich der Zug kreuzt (Schlaufen, Häkchen), läuft der spätere Strang wie in einem **Flechtband unter** dem früheren
  durch. Dort hat er eine kleine Lücke und läuft spitz zu.

Erzeugt wird die Schrift von `waffe_schrift.py`. Aufruf in diesem Ordner: `python3 waffe_schrift.py 1|2|3`, danach die
Waffe neu exportieren. Das Skript enthält die Zeichen als Kontrollpunkte und legt jedes Wort als einen Zug aus.
Kreuzungen und enge Stellen werden geflochten und Haarnadeln auf ≥ 0,075 Mittelhöhen Radius geglättet. Danach bildet
das Skript die Zeile auf die Fläche ab, auf Wurfarme per Strahlschnitt auf die exportierte GLB. Den Sculta-Code
schreibt es zwischen die Marken `# >>> INSCHRIFT …` / `# <<< INSCHRIFT …` in `waffeN.sculta`. Jedes Teilstück wird
ein `sweep()` mit flach-elliptischem Querschnitt (8 Segmente). Die Breite folgt einer Breitfeder mit 35° Federwinkel,
die Stützpunkte liegen höchstens 0,45 mm auseinander.

## Schreibregeln
- Geschrieben wird nach dem Laut, von links nach rechts. Auf dem Bogen läuft die Zeile den Wurfarm entlang von
  unten nach oben. Die Oberseite der Zeichen zeigt beim Blick von vorn auf den Bogenrücken nach links.
- Vereinfachungen: c/ck → k, f/p → b, v → w, j/y → i, ä → e, ö → o, ü → u, kh → ch.
- Zwischen den Wörtern bleibt ein Abstand. Jedes Wort hat Anstrich und Endschwung.
- Mittelhöhe = 1; Oberschlaufen reichen bis +1,5, Unterschlaufen bis −1,0.

## Mitlaute (14)
| Zeichen | Name | Form im Zug |
|---|---|---|
| w | Wen | hohe Oberschlaufe, nach rechts geneigt |
| ch | Chor | Unterschlaufe |
| t | Tir | Bogen mit schrägem Querhäkchen hindurch |
| n | Nen | Doppelwelle |
| d | Dor | Unterschlaufe, die in einen Bogen übergeht |
| r | Rin | schiefer Bogen, unten von einem Häkchen gekreuzt |
| g | Gal | Bogen, der in eine tiefe Unterschlaufe fällt |
| z | Zar | Zacke (hoch – tief – hoch) |
| s | Sil | zwei kleine Ösen auf der Grundlinie |
| l | Lis | hohe Schlaufe, quer durchgestrichen |
| m | Mar | Dreifachwelle mit kurzem Strich darunter |
| k | Kal | Acht (Ober- und Unterschlaufe) |
| h | Har | hoher Bogen, quer gekreuzt |
| b | Bel | Oberschlaufe, die in eine Delle läuft |

## Selbstlaute (5, in der Zeile)
| Laut | Form |
|---|---|
| a | kleine Delle nach unten |
| e | kleiner Buckel nach oben |
| i | kleiner Zickzack |
| o | kleine Unteröse |
| u | Doppeldelle |

## Inschriften auf den Waffen
| Stufe | Ort | Text (Bedeutung) | Ausführung |
|---|---|---|---|
| 1 Bauernschütze | Langbogen, Rücken des oberen Wurfarms direkt über der Hanfwicklung | „wacht“ (Wache) | eingebrannt: dunkelbraun, matt, nur ~0,1 mm über dem Holz (Teil `bogen_oben_inschrift`) |
| 2 Grenzwächter | Reflexbogen, Rücken des oberen Wurfarms ab dem Griff | „wacht an der grenze“ (Wacht an der Grenze) | eingelegtes Silber, 0,2–0,4 mm erhaben (Teil `bogen_oben_inschrift`) |
| 3 Hauptmann | Prunk-Langbogen, oberer Wurfarm über den Goldringen | „wacht an der grenze“ | Goldeinlage, leicht leuchtend (Teil `bogen_oben_inschrift`) |
| 3 | unterer Wurfarm, endet unter den Goldringen | „treu bis zum end“ (treu bis zum Ende) | Gold (Teil `bogen_unten_inschrift`) |
| 3 | Köcher, oberes Messingband, Außenseite | „grenzwacht“ | Gold (Teil `rumpf_koecher_inschrift`) |
| 3 | Pfeilspitze (Bodkin), eine Schlifffläche | „wacht“ | Gold, sehr fein (Teil `pfeil_inschrift`) |

Die Teilnamen beginnen mit dem Namen des Trägerteils (`bogen_oben…`, `bogen_unten…`, `rumpf_koecher…`, `pfeil…`).
Ihr Drehpunkt ist derselbe wie beim Trägerteil, deshalb bewegen sie sich mit ihm mit.
