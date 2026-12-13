// Einheitlicher Baustil der Piratensiedlung: eine Farbpalette je Stufe.
// Alle Gebäude einer Stufe nehmen Dach, Wände, Balken und Akzente von hier, damit die Siedlung wie aus einem Guss wirkt.
// Stufe 0 = Zeltlager, 1 = Piratenlager, 2 = Fischerdorf, 3 = Hafenstadt (vgl. piraten/progress.js).

// Gemeinsam für alle Stufen: Holz, Seil, Eisen und die Piratenfarben (rot/schwarz/gold)
export const COMMON = {
  beam: 0x4a2f1a,      // dunkle Balken, Rahmen, Pfosten
  wood: 0x8a6440,      // verwittertes Bauholz
  woodLight: 0xa87b4c, // helle Bretter, Türen
  rope: 0xc9b38a,
  iron: 0x2f2f33,
  stoneBase: 0x8f8a80, // Sockel und Fundamente
  pirateRed: 0xa3302a, // Wimpel, Markisen, Fensterläden der Piraten
  pirateBlack: 0x1d1a18,
  gold: 0xe8b83a,
  canvas: 0xe6dbc2,    // Segeltuch: Zelte, Markisen, Planen
};

export const STYLE = [
  // 0 · Zeltlager: Segeltuch mit Flicken, Seile, Treibholz
  {
    name: 'Zeltlager',
    canvas: 0xe6dbc2, canvasShade: 0xcfc2a4,
    patches: [0xa84a2e, 0xc9a04a, 0x5f7a8a, 0x7a8a4a], // Rost, Ocker, Graublau, Oliv – in jedem Zelt dieselben vier
    pole: 0x6b4a2e, accent: 0xa3302a,
  },
  // 1 · Piratenlager: Reetdach, rohe Bretterwände, rote Fensterläden
  {
    name: 'Piratenlager',
    roofKind: 'thatch', roof: 0xd6b25c, roof2: 0xb38d3e,
    wall: 0x9a7048, wallAlt: 0xb07a48, beam: 0x4a2f1a,
    shutter: 0xa3302a, door: 0x5a3416, stone: 0x8f8a80,
  },
  // 2 · Fischerdorf: Terrakotta-Ziegel, Fachwerk mit hellem Putz auf Steinsockel, blaue Fensterläden
  {
    name: 'Fischerdorf',
    roofKind: 'tile', roof: 0xb5562e, gable: 0xf0e2c0,
    wall: 0xf0e2c0, stone: 0x9a948a, beam: 0x3e2716,
    shutter: 0x2f5f7a, door: 0x5a3416, trim: 0x3e2716,
  },
  // 3 · Hafenstadt: Kupfergrüne Ziegel, heller Kalkstein, Goldbeschläge
  {
    name: 'Hafenstadt',
    roofKind: 'tile', roof: 0x3c6f6a, gable: 0xe6dcc6,
    wall: 0xe6dcc6, stone: 0xd8cdb4, quoin: 0xc7b896, beam: 0x3a2a1e,
    shutter: 0x3c6f6a, door: 0x7d2a22, trim: 0xe8b83a,
  },
];

// Welche Stufe (und damit welcher Stil) gehört zu welchem Gebäude
export const BUILDING_STYLE = {
  tent: 0,
  hut: 1, lumber: 1, fisher: 1, distillery: 1, tower: 1,
  townhouse: 2, tavern: 2, kontor: 2, shipyard: 2, barracks: 2, stable: 2,
  captain: 3, fort: 3, siege: 3, lighthouse: 3,
};
export const styleOf = id => STYLE[BUILDING_STYLE[id] ?? 1];
