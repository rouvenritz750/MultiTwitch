# Hinweise für Claude

## 3D-Modelle: immer mit Sculta
Alle 3D-Formen (Figuren, Gebäude, Türme, Requisiten, Deko, Spielfiguren …) werden, wo es möglich ist, mit
**Sculta** modelliert (pure-Rust Modellier-Engine mit Kommandozeile; Quelle im Repo `rouvenritz750/test`,
Datei `sculta-main.zip`). three.js bleibt für Darstellung, Animation, Gelände aus Höhenrauschen, Wasser, Himmel,
Licht und Partikel.

- Sculta pro Sitzung bauen: Zip nach `/home/user/sculta` entpacken, dann in `sculta-main`
  `cargo build --release -p sculta-cli` (ca. 2–3 Minuten). Programm: `target/release/sculta`, Sprache: `sculta spec`.
- Ablauf: Skript `<ordner>/modelle/<name>.sculta` → `sculta eval --strict --scene --out <name>.glb --render vorschau.png`.
  Jede benannte Variable wird ein eigenes Teil in der GLB (bewegliche Glieder als eigene Teile in Ruhepose).
- Koordinaten: Sculta Z-oben; die GLB ist Y-oben (Sculta X → X, Y → −Z, Z → Y). Figuren, die in three.js nach +Z
  schauen sollen, schauen im Skript nach −Y.
- Laden im Browser ohne fremden GLTFLoader: kleiner eigener GLB-Leser (Beispiel `turm/glb.js`, `schach/brett3d.js`).
- `.sculta`-Skripte und `.glb`-Dateien kommen mit ins Repo.

## Codewort „yalla“
Sagt der Nutzer „yalla“, die laufende Arbeit ohne Rückfrage sinnvoll auf etwa **doppelt so viele Agents** aufteilen.
Die genaue Zahl und den Zuschnitt entscheidet Claude:
- Nur aufteilen, was sich wirklich trennen lässt. Bringt eine Verdopplung nichts, weniger Agents nehmen und es kurz sagen.
- Ist eine Aufgabe besonders wichtig, dürfen mehrere Agents gleichzeitig daran arbeiten (zum Beispiel getrennte
  Entwürfe, von denen der beste weiterläuft, oder Bauen und Prüfen parallel).
- Ist die Aufgabe extrem groß, bei Bedarf einen eigenen Agenten nur für die Koordinierung einsetzen.
- Jede Datei hat genau einen Besitzer, gemeinsame Formate stehen vorher fest, Wünsche an andere Agents kommen in eine
  gemeinsame Liste.
- Es bleibt bei höchstens 10 Agents gleichzeitig, bis der Nutzer eine andere Grenze nennt.
- Danach kurz berichten, wer was macht.

## Nachrichten des Nutzers für Agents übersetzen
Wird aus einer Nachricht des Nutzers Arbeit für Agents (neue Agents oder neue Anweisungen an laufende), übersetzt
**immer zuerst ein eigener Agent** die Nachricht in klare Aufträge: Agent-Typ `auftrag-uebersetzer`
(`.claude/agents/auftrag-uebersetzer.md`; ist der Typ in der Sitzung nicht verfügbar, ein allgemeiner Agent mit dieser
Datei als Anleitung).
- Mitgeben: Wortlaut der Nachricht, laufende Agents mit Zuständigkeiten, Pfade der Planungsdateien.
- Claude prüft die Aufträge gegen den Wortlaut, bevor sie rausgehen, und bleibt verantwortlich.
- Reine Fragen, Zwischenstände und Kleinigkeiten, die Claude selbst sofort erledigt, brauchen keine Übersetzung.
- Der Übersetzer zählt zur Grenze von 10 Agents. Gilt auch bei „yalla“.
