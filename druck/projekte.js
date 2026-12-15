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

// Druckbett für Raster und Ansicht (mm)
export const DRUCKBETT = { x: 256, y: 256, z: 256, name: '256 × 256 mm' };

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
];
