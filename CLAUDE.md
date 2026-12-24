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
