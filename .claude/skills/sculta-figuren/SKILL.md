---
name: sculta-figuren
description: Realistische Figuren (Körper, Kleidung, Haare, Waffen) mit Sculta bauen und in Runden prüfen. Nutzen, wenn eine neue Spielfigur modelliert oder eine bestehende in turm/modelle/ verbessert werden soll.
---

# Figuren mit Sculta – Lehren aus den Menschen-Bogenschützen

## Ablauf
1. Vertrag schreiben: Maße, Gelenkpunkte (`gelenke.json`), Teilnamen, Dateien je Agent, Dreiecksgrenzen, Freigabe-Satz.
2. Körper zuerst, Waffe parallel, Kleidung und Haare ab der zweiten Körper-Runde.
3. Jede Runde: bauen, Bilder in WebGL ansehen, Prüfer schreibt Mängelliste P1–P3, alle Punkte zusammen beheben.
4. P1/P2 müssen weg. P3, das nur stark vergrößert auffällt, notieren und weitergehen.

## Körper
- Kopf, Hals, Rumpf und Glieder als **ein gemeinsames Netz** bauen und reduzieren, erst danach an den Gelenkebenen
  zerteilen. Nachbarteile haben dann identische Randpunkte. Getrennt reduzierte Teile ergeben sichtbare Nähte, die sich
  mit Glätten nicht zuverlässig entfernen lassen. Werkzeug: `turm/modelle/mensch/werkzeug/`.
- Gesicht feiner reduzieren als den Rest. Kritisch sind Nasenlöcher, Lippenfuge, Lider und die Mittellinie (Spiegelnaht).
- Nach jeder Änderung prüfen: 0 offene Kanten. `load()` bricht bei etwa 200 000 Dreiecken ab.
- Umriss mit Toleranz messen (IoU, 3 mm). Rohe IoU über 0,97 ist auch bei sehr guter Übereinstimmung kaum erreichbar.
  Rohwerte und Toleranzwerte nie miteinander vergleichen.
- Prüfwerkzeuge müssen die Normalen aus der GLB lesen (`'NORMAL' in pr['attributes']`, nicht `in pr`). Sonst zeigen sie Lichtkanten
  an Teilgrenzen, die es im Modell nicht gibt. Einen Fund im Prüfbild immer im Browser (WebGL) gegenprüfen, bevor umgebaut wird.
- Während eines Neubaus nie das fertige GLB überschreiben: in einen Zwischenordner bauen, am Schluss mit `mv` ersetzen.
- Zum Abschluss die ganze Figur nah ansehen (Kopf, Rumpf, Hände, Füße, Rücken): Stofflagen, die sich durchdringen, und Haut im Bart.
- Hände, die etwas halten, als eigenes Teil (`hand_l_griff`).

## Haare, Kleidung, Waffen
- Haare und Bart aus feinen, gerichteten Strähnen mit ausgedünntem Rand und 2–3 Farbtönen, nie als glatte Schale.
  Nach jeder Änderung Mund, Ohr und Kinn auf schwebende Splitter und Hautlücken prüfen.
- Kleidung gegen den endgültigen Körper neu bauen, sobald er sich geändert hat (`kleidung_gen/bau.sh <stufe>`).
- Inschriften nur in der eigenen Rankenschrift (`turm/modelle/mensch/schrift.md`).

## Regeln
- Eigene Entwürfe. Vergleichsmodelle nur zum Messen, keine Punkte daraus übernehmen.
- Generatoren mit Pfaden relativ zum Repo, Programm über `SCULTA` einstellbar.
- Von Anfang an eine leichte Spielfassung `<name>_spiel.glb` mit gleichen Teilnamen mitbauen.
