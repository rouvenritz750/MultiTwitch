---
name: figuren-animation
description: Spielfiguren aus Sculta-GLBs in three.js animieren (Skelett, weiche Gewichte, Laufen, Bogenschuss, Angriff, Treffer, Tod, Umhang) und viele Figuren gleichzeitig flüssig darstellen. Nutzen, sobald eine Figur in turm/ oder einem anderen Spiel bewegt, eine Animation gebaut, geprüft oder beschleunigt werden soll.
---

# Figuren animieren

Zahlen ohne Quelle sind Startwerte zum Einstellen, keine Messwerte.

## 1. Achsen (häufigste Fehlerquelle)
GLB und three.js: Y oben, Figur schaut nach **+Z**, linke Körperseite = **+X**. Sculta → GLB: X→X, Y→−Z, Z→Y.
Vorzeichen bei Drehung um die X-Achse:

| Bewegung | Vorzeichen |
|---|---|
| Hüfte beugen (Bein nach vorn) | − |
| Knie beugen (Unterschenkel nach hinten) | + |
| Ellbogen beugen (Unterarm nach vorn, Arm hängt) | − |
| Rumpf nach vorn neigen | + |

Die Ruhepose ist eine A-Pose. Winkel für „Arm hängt“ gelten also erst nach der Korrektur von A-Pose zu hängendem Arm.
Vor jeder Animation eine Testpose je Gelenk rendern und die Richtung ansehen.

## 2. Skelett und Gewichte
- Gelenkpunkte aus `gelenke.json` der Figur. Kette: becken → rumpf → hals → kopf; rumpf → oberarm → unterarm → hand;
  becken → oberschenkel → unterschenkel → fuss. Gleiche Knochennamen für alle Figuren, damit Clips übertragbar sind.
- **Teile nicht starr drehen**, sonst klaffen Ellbogen, Knie und Schultern. Stattdessen SkinnedMesh mit weichem Übergang.
- **Gewichte nur aus der Position berechnen** (gleiche Funktion für Körper, Kleidung, Haare). Nachbarteile haben
  identische Randpunkte und bekommen so identische Gewichte: keine Risse, und Kleidung läuft mit dem Körper mit.
  Startwert: `smoothstep` über die Gelenkebene, Breite etwa 1–1,5 × Gliedradius. Schulter und Hüfte breiter als Knie.
  Der Teilname entscheidet nur, welche Gelenkkette in Frage kommt (der Arm zieht nie am Oberschenkel).
- Starr an genau einem Knochen: Helm, Schulterstücke, Waffe, Köcher, Augen, Nägel.
- Lineares Skinning verliert an stark gebeugten oder verdrehten Gelenken Volumen. Verdrehung des Unterarms auf die
  Länge verteilen; Beugung bei Bedarf über einen Zwischenknochen mit halbem Winkel.

## 3. Clips als reine Funktionen
`pose(clip, phase) → { wurzel:[x,y,z], knochen: { name: quaternion } }`, ohne Zufall und ohne Zustand. Vorteile:
prüfbar an festen Phasen, überblendbar, und später in eine Textur backbar.
- Schleifen: Phase 0 und 1 müssen gleich sein, auch in der Geschwindigkeit (Sinus oder periodische Kurven).
- Überblenden 0,1–0,2 s per Quaternion-slerp. Trefferzucken additiv über die laufende Bewegung legen.
- Jede Instanz bekommt Phasenversatz und ±5–8 % Tempo, sonst marschiert die Gruppe im Gleichschritt.
- Hände und Füße, die etwas berühren (Bogen, Sehne, Boden), mit Zwei-Knochen-IK festhalten, nicht mit Winkeln raten.

## 4. Gehen und Laufen
Vier Schlüsselposen je Schritt: Kontakt, Tief, Passieren, Hoch. Arme gegengleich zu den Beinen.
Richtwerte Gehen: Stand rund 60 % und Schwung rund 40 % des Zyklus; Hüfte etwa 30° Beugung beim Aufsetzen bis
10–15° Streckung vor dem Abstoßen; Knie 10–15° in der frühen Standphase, etwa 60° im Schwung; Fuß bis etwa 10° angezogen.
Laufen: Standphase kürzer als 50 % mit Flugphase, mehr Kniebeugung, Rumpf 5–15° vorgeneigt.
- Becken: zwei Hübe je Zyklus (Gehen ±2 cm), dreht mit dem Schwungbein; Schultern drehen dagegen, Kopf bleibt ruhig.
- **Kein Fußrutschen:** Der Clip liefert `meterProZyklus`. Das Spiel setzt `phase = strecke / meterProZyklus`, nie nach
  der Uhr. In der Standphase muss der Fuß relativ zum Boden stehen (messen: < 1 cm Drift).
- Charakter steckt in Haltung und Rhythmus: Ork geduckt, Kopf vor, breiter Tritt, Arme pendeln tief.

## 5. Kampf
Jede Aktion = Ausholen → Aktion → Ausklang. Ausholen macht den Schlag lesbar, die Aktion ist kurz, der Ausklang trägt das Gewicht.

| Clip | Startwerte |
|---|---|
| Bogenschuss | Pfeil greifen 0,35 s, auflegen 0,25, spannen 0,5, zielen 0,15, lösen 0,05, nachhalten 0,3 |
| Hieb | Ausholen 0,35 s, Schlag 0,12, Ausklang 0,4 |
| Treffer | 0,2–0,3 s, additiv, Rumpf und Kopf vom Treffer weg |
| Tod | 0,9–1,4 s, Knie geben zuerst nach, dann kippt der Rumpf; endet flach am Boden; 2–3 Varianten |

- Clips liefern **Ereignisse** mit Phase (`loslassen`, `treffer`, `schritt_l`, `schritt_r`), daran hängen Pfeil, Schaden, Ton.
- Schnellere Feuerrate staucht den ganzen Clip, das Ereignis `loslassen` wandert mit.
- Bogenschuss: Stand quer zum Ziel, Bogenarm fast gestreckt, Zughand am Mundwinkel (Ankerpunkt), Ellbogen auf
  Pfeilhöhe oder knapp darüber, Rumpf bleibt beim Spannen aufrecht. Pfeil liegt auf der Linie Zughand–Bogengriff.
  Beim Lösen schnellt die Hand nach hinten, die Wurfarme federn zurück, die Sehne ist sofort gerade.
- Zielen: Höhe und Seite über Rumpf und Hüfte als Zusatzdrehung, nicht nur über die Arme.

## 6. Leben im Stand und Nachschwingen
Atmen (Brustkorb, 3–4 s), Gewichtsverlagerung (6–9 s), gelegentlich umsehen. Umhang, Zopf, Gürtelbeutel und Federbusch
hinken über gedämpfte Federketten nach (2–4 Knochen, Winkel begrenzt, damit nichts durch den Körper geht).

## 7. Viele Figuren gleichzeitig
Einzelne SkinnedMeshes sind bei Hunderten durch die CPU-Arbeit je Knochen begrenzt. Für Gegnergruppen: Clips mit etwa
30 Bildern/s in eine Knochentextur backen und als InstancedMesh zeichnen (Clip, Phase, Farbe je Instanz als Attribut).
Schützen (wenige) dürfen normale SkinnedMeshes bleiben. Weit entfernt: Spielfassung mit weniger Dreiecken.

## 8. Prüfen (immer, bevor etwas „fertig“ heißt)
1. **Filmstreifen:** 8–12 Phasen nebeneinander, von der Seite und von vorn, als PNG rendern und selbst ansehen.
2. **Messen:** Fußdrift in der Standphase, tiefster Punkt nie unter dem Boden, Sprung zwischen Phase 1 und 0,
   Abstand Hand–Griff und Hand–Sehne < 5 mm.
3. **Nahaufnahme** der stärksten Beugung: Schulter, Ellbogen, Knie, Hüfte (Risse, Einschnürung, Haut durch Kleidung).
4. **Video** in Echtzeit. Ein Standbild zeigt weder Rutschen noch Ruckeln.
5. Aus der **Spielkamera**: Erkennt man die Aktion bei 60–100 Pixeln Figurenhöhe?

Quellen: Gangzyklus (Missouri Univ., „Normal Gait“; Wikipedia „Lower-limb walking pattern“), Gamedeveloper „The 12
principles of animation in video games“, Callaway u. a. (Phasen des Bogenschusses), GPU Gems 3 Kapitel 2 (Knochentextur).
