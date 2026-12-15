// Druckprojekte der 3D-Druck-Rubrik (druck/index.html).
//
// ── Neues Projekt hinzufügen ─────────────────────────────────────────────────────────
// 1. Ordner anlegen:  druck/projekte/<id>/   (id: Kleinbuchstaben, Ziffern, Bindestrich, z. B. "kabelhalter")
// 2. Dateien hineinlegen: .stl (binär oder ASCII), .obj, .3mf – außerdem beliebige Begleitdateien
//    wie .txt, .pdf, .png, .md (die werden als Link zum Ansehen/Herunterladen angezeigt).
// 3. Unten in PROJEKTE einen Eintrag ergänzen:
//      {
//        id: 'kabelhalter',
//        title: 'Kabelhalter-Set',
//        description: 'Ein, zwei Sätze, wofür das Projekt ist.',
//        files: [ …Teile, siehe unten… ],
//      },
//
// ── Neues Teil / neue Datei zu einem Projekt hinzufügen ──────────────────────────────
// Datei nach druck/projekte/<id>/ legen und in `files` des Projekts eintragen:
//      {
//        file: 'projekte/<id>/<name>.stl',  // Pfad relativ zu druck/ (Pflicht)
//        name: 'Halter groß',               // Anzeigename (Pflicht)
//        material: 'PLA',                   // optional: PLA, PETG, TPU 95A, ASA …
//        color: '#9d7cff',                  // optional: Anzeigefarbe im Viewer (Filamentfarbe)
//        count: 2,                          // optional: wie oft drucken (Standard 1)
//        note: 'Ohne Stützen, 0,2 mm',      // optional: Hinweis zum Druck
//        assembly: { pos: [0, 0, 40], rot: [0, 0, 90] },  // optional, siehe unten
//      }
// Begleitdateien (kein 3D-Modell) brauchen nur file + name (+ note):
//      { file: 'projekte/<id>/anleitung.pdf', name: 'Bauanleitung' }
//
// assembly = Lage des Teils im Zusammenbau (Ansicht „Zusammenbau“):
//   pos  Verschiebung in mm [x, y, z], Z zeigt nach oben (wie im Slicer)
//   rot  Drehung in Grad [x, y, z] (Reihenfolge XYZ), gedreht wird um den Ursprung der Datei
//   Wird ein Teil mehrfach verbaut, darf assembly auch eine Liste sein: [{pos, rot}, {pos, rot}, …]
//   Teile ohne assembly werden im Zusammenbau neben den anderen auf das Druckbett gelegt.
//
// Alle Koordinaten der Modelldateien gelten als Millimeter (Standard bei STL/3MF/OBJ aus dem Slicer/CAD).
// Beispiel-Teile, die per Skript entstehen, haben ihren Generator in druck/tools/.

// ── Drucker ─────────────────────────────────────────────────────────────────────────
// Der Drucker, für den alle Projekte ausgelegt werden. Bauraum, Raster und Prüfungen im Viewer
// richten sich danach. Weiterer Drucker: Eintrag in DRUCKER ergänzen und AKTIV umstellen.
export const DRUCKER = {
  k1c: {
    name: 'Creality K1C',
    bauraum: { x: 220, y: 220, z: 250 },       // mm
    duese: '0,4 mm (gehärteter Stahl)',
    slicer: 'Creality Print',
    info: 'Geschlossener CoreXY, bis 600 mm/s, Düse bis 300 °C, Kamera und automatisches Leveln.',
    materialien: 'PLA, PETG, ABS, ASA, TPU 95A, PLA-CF / PA-CF',
    // Erfahrung aus dem Testdruck: Stützen im Innenraum waren zu kräftig und ließen sich nicht entfernen.
    stuetzen: [
      'Am besten gar keine Stützen: Modelle so konstruieren, dass Überhänge ≤ 45° bleiben (Fasen statt waagerechter Decken, Teile teilen).',
      'Wenn doch: „Stützen nur auf Druckbett“ (Support on build plate only) – dann entstehen keine Stützen im Innenraum.',
      'Baumstützen (Tree) statt normaler Stützen, Überhang-Schwelle 50–55°.',
      'Abstand oben (Z-Distanz) 0,2 mm, Abstand seitlich (XY) 0,8 mm, Dichte 10–15 %.',
      'Keine oder nur 2 Schnittstellen-Lagen (Interface), damit die Stütze nicht festschweißt.',
      'Im Slicer Stützen-Blocker auf Hohlräume legen, in die man nicht hineinkommt.',
    ],
  },
};
export const AKTIV = 'k1c';
const D = DRUCKER[AKTIV];
// Druckbett für Raster und Ansicht (mm)
export const DRUCKBETT = { ...D.bauraum, name: `${D.bauraum.x} × ${D.bauraum.y} × ${D.bauraum.z} mm (${D.name})` };

export const PROJEKTE = [
  {
    id: 'stiftebox',
    title: 'Stiftebox mit Deckel',
    description: 'Quadratischer Stifteköcher mit abgerundeten Ecken, aufsteckbarem Deckel und vier rutschfesten Füßen aus TPU. Erzeugt von tools/stiftebox.mjs.',
    files: [
      {
        file: 'projekte/stiftebox/korpus.stl', name: 'Korpus', material: 'PLA', color: '#9d7cff', count: 1,
        note: 'Öffnung nach oben, ohne Stützen. 2 mm Wand, 2 mm Boden.',
        assembly: { pos: [0, 0, 0], rot: [0, 0, 0] },
      },
      {
        file: 'projekte/stiftebox/deckel.stl', name: 'Deckel', material: 'PLA', color: '#3ee0c1', count: 1,
        note: 'Platte unten, Rand oben drucken. 0,25 mm Spiel zum Korpus.',
        assembly: { pos: [0, 0, 97.4], rot: [180, 0, 0] },
      },
      {
        file: 'projekte/stiftebox/fuss.stl', name: 'Fuß', material: 'TPU 95A', color: '#ffb23e', count: 4,
        note: '100 % Infill, langsam drucken. Unter die Ecken kleben.',
        assembly: [
          { pos: [27, 27, -2] }, { pos: [-27, 27, -2] }, { pos: [-27, -27, -2] }, { pos: [27, -27, -2] },
        ],
      },
      {
        file: 'projekte/stiftebox/hinweise.txt', name: 'Druckhinweise',
        note: 'Einstellungen, Druckzeiten und Tipps zum Zusammenbau.',
      },
    ],
  },
  {
    id: 'rohradapter',
    title: 'Rohradapter',
    description: 'Reduzierstück von Ø 40 mm Muffe (innen) auf einen Ø-11-mm-Stutzen für Tropfwasser. v5: Stutzen bleibt außen Ø 11 mm, Bohrung nur Ø 3 mm, Hohlkehle statt scharfer Kante (dort ist v3 abgebrochen). Erzeugt von tools/rohradapter_v5.py; ältere Versionen zum Vergleich.',
    files: [
      {
        file: 'projekte/rohradapter/rohradapter_v5_d11.stl', name: 'v5 – Ø 11 verstärkt (empfohlen)', material: 'PETG', color: '#ff5d8f', count: 1,
        note: 'Stutzen außen Ø 11 mm, Bohrung Ø 3 mm (4 mm Wand), Hohlkehle R 5 am Übergang. Aufrecht, Muffe unten, ohne Stützen. 5 Wandlinien, PETG.',
        assembly: { pos: [0, 0, 0], rot: [0, 0, 0] },
      },
      {
        file: 'projekte/rohradapter/rohradapter_v4_verstaerkt.stl', name: 'v4 – Ø 14 (zu dick)', material: 'PETG', color: '#9d7cff', count: 1,
        note: 'Stutzen außen Ø 14 mm – überschreitet das Außenmaß von Ø 11 mm, nicht verwenden. Ersetzt durch v5.',
        assembly: { pos: [60, 0, 0], rot: [0, 0, 0] },
      },
      {
        file: 'projekte/rohradapter/rohradapter_v3_A_fase.stl', name: 'v3 – 45°-Fase', material: 'PETG', color: '#3ee0c1', count: 1,
        note: 'Stützenfrei, aber noch die große Bohrung (Ø 11 / Ø 6 mm). Ersetzt durch v5.',
        assembly: { pos: [120, 0, 0], rot: [0, 0, 0] },
      },
      {
        file: 'projekte/rohradapter/rohradapter_v3_A_kantig.stl', name: 'v3 – kantig (Original)', material: 'PETG', color: '#ffb23e', count: 1,
        note: 'Originaldatei. Waagerechte Decke über der Muffe (Stützen innen nötig), dünner Stutzen – ist an der Kante abgebrochen.',
        assembly: { pos: [180, 0, 0], rot: [0, 0, 0] },
      },
      {
        file: 'projekte/rohradapter/hinweise.txt', name: 'Druckhinweise',
        note: 'Unterschied der Varianten, Druckrichtung, Slicer-Einstellungen für den K1C.',
      },
    ],
  },
];
