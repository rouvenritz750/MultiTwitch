# Stollenschrift – Kerbschrift der Zwerge (Grenzwacht)

Eine eigene, erfundene Schrift für Waffen, Rüstungen und Schmuck der Zwerge. Sie besteht nur aus **geraden Kerben**
(mit dem Meißel geschlagen, an beiden Enden spitz) und **Rauten** („Steinen“). Sie ist bewusst kein Futhark und keine
Schrift aus einem Buch, Film oder Spiel. Der Bau ist ein anderer:
- Es gibt **keine senkrechten Stäbe** mit Zweigen. Alle Striche der Buchstaben sind schräg oder waagerecht.
- Jeder Buchstabe trägt mindestens einen **Stein**.
- Mitlaute sind aus **zwei Hälften** gebaut: Die obere zeigt, wo der Laut im Mund entsteht, die untere, wie er klingt.

Alles steht in `runen.py` (Formen, Schreiben, Ausgabe für Sculta). Bild der Tabelle: `python3 runen.py tabelle.png`.

## Mitlaute (19)
| oben ↓ / unten → | weich: Sohle, 1 Stein | hart: Sohle, 2 Steine | Hauch: Trichter, Stein darin | scharf: Trichter, 2 Steine daneben | Nase: zweites Dach, Stein darunter | Fluss: Schräge, Stein rechts |
|---|---|---|---|---|---|---|
| **Dach** ∧ (Lippen) | b | p | w | f | m | – |
| **Stufe** (Balken mit Schräge, Zähne) | d | t | r | – | n | l |
| **Kehle** ∨ (Gaumen) | s | z | sch | – | – | j |
| **Keil** < (Rachen) | g | k | ch | – | ng | h |

## Selbstlaute (8, halbe Höhe)
| Laut | Form |
|---|---|
| a | großer Stein, Winkel darunter |
| e | großer Stein, Winkel darüber |
| i | großer Stein, links und rechts ein kurzer Strich |
| o | Stein zwischen zwei Winkeln (oben und unten) |
| u | Stein zwischen zwei Winkeln (links und rechts) |
| ä, ö, ü | wie a, o, u mit einem kleinen Stein darüber |

## Wortzeichen (6)
Die Bilder der Bolzen, gleiche Form wie in `../projektile/bau.py`: **berg, funke, tor, amboss, ader, schild**.
Sie stehen für das ganze Wort, breiter als ein Buchstabe, und dürfen allein stehen (Meisterzeichen, Schmuck).
Im Text: spitze Klammern, zum Beispiel `<amboss> <berg>`. Nur sie dürfen senkrechte Striche haben.

## Schreibregeln
1. Geschrieben wird nach dem Laut, immer **von links nach rechts, aus Sicht dessen, der auf die Fläche schaut**. Auf der
   Armbrust beginnt die Zeile deshalb auf der linken Seite vorn an der Spitze und läuft zum Kolben, auf der rechten Seite
   beginnt sie am Kolben und läuft zur Spitze. Die Zeichen stehen auf beiden Seiten aufrecht (oben = Bolzenrille).
2. Doppelte Mitlaute werden einmal gekerbt (fällt → fält). ck → k, v → f, ß → s, qu → kw, x → ks, y → ü, c → k.
3. „ei“, „au“, „ie“ sind zwei Zeichen.
4. Zwischen Wörtern stehen zwei kleine Steine übereinander. Vor und nach Wortzeichen entfallen sie. Satzzeichen gibt es nicht.
5. Kerbenbreite 17 % der halben Höhe, Rauten 80 % so breit wie hoch. Kleinste Höhe, die noch sauber wirkt: 7 mm.
6. Leuchten darf nur die Schrift der Stufe 3, in Teilen namens `<teil>_runen`. Eisblau, damit sie im Spiel nicht weiß ausbrennt:
   `mat(m, "rune", color=(0.06, 0.20, 0.28), roughness=0.4, emissive=(0.13, 0.62, 1.0))`.
7. Mehrzeilige Felder werden auf gleiche Breite gesetzt: erst kleiner, dann gesperrt (`block()` in `waffe_gen.py`).

## Inschriften (eigene Texte)
| Stufe | Ort | Text | Ausführung |
|---|---|---|---|
| 1 Bergmann-Schütze | Säule, beide Seiten vor der Nuss | ‹amboss› ‹berg› (Meisterzeichen, wie auf dem Bolzen) | eingebrannt, dunkel |
| 1 | Bolzentasche | ‹berg› | eingebrannt |
| 2 Klingenwacht | Säule links / rechts | „stein hält“ / „stahl trifft“ | eingelegte Bronze, leuchtet nicht |
| 2 | Kolben und Bolzentasche / Axtblatt | ‹schild› / ‹amboss› | eingelegte Bronze |
| 3 Runenmeister | Säule links, zwei Zeilen | „kein tor fällt / solange wir stehen“ | leuchtend |
| 3 | Säule rechts, zwei Zeilen | „was der berg / schmiedet bricht nicht“ | leuchtend |
| 3 | Bügel, Vorderseite, je Arm | „‹funke› glut und erz ‹ader›“ | leuchtend |
| 3 | Kolben / Bolzentasche | ‹amboss› / ‹funke› | leuchtend |
| 3 | Schlossblech | ‹schild› ‹berg› | dunkel ins Gold graviert |

Für KLEIDUNG frei: „unter dem berg wacht der stein“, „hammer und herd“, „wir halten“, dazu alle Wortzeichen.
