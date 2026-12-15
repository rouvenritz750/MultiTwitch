// Spieldaten des Survival-Aufbauspiels: Gegenstände, abbaubare Rohstoffe, Rezepte, Gebäude, Schwierigkeit.
// Reine Daten, die Regeln stehen in game.js und den Modulen daneben.

// Gegenstände. icon = Datei in piraten/icons/ (ohne .svg)
// food: sättigt (Hungerpunkte), hp: heilt, tool: Werkzeugart, tier: Werkzeugstufe, dmg: Schaden je Schlag
export const ITEMS = {
  ast:        { name: 'Ast', icon: 'ast' },
  fasern:     { name: 'Fasern', icon: 'fasern' },
  stein:      { name: 'Stein', icon: 'stein' },
  holz:       { name: 'Holz', icon: 'holz' },
  seil:       { name: 'Seil', icon: 'seil' },
  kohle:      { name: 'Holzkohle', icon: 'kohle' },
  eisenerz:   { name: 'Eisenerz', icon: 'eisenerz' },
  eisen:      { name: 'Eisenbarren', icon: 'eisen' },
  golderz:    { name: 'Golderz', icon: 'golderz' },
  gold:       { name: 'Gold', icon: 'gold' },
  zuckerrohr: { name: 'Zuckerrohr', icon: 'zuckerrohr' },
  beeren:     { name: 'Beeren', icon: 'beeren', food: 10 },
  banane:     { name: 'Banane', icon: 'banane', food: 14 },
  kokos:      { name: 'Kokosnuss', icon: 'kokos', food: 16, hp: 4 },
  fisch:      { name: 'Roher Fisch', icon: 'fisch', food: 6 },
  bratfisch:  { name: 'Bratfisch', icon: 'bratfisch', food: 34, hp: 10 },
  krabbe:     { name: 'Krabbenfleisch', icon: 'krabbe', food: 5 },
  krabbenspiess: { name: 'Krabbenspieß', icon: 'krabbenspiess', food: 30, hp: 15 },
  rum:        { name: 'Rum', icon: 'rum', food: 4, hp: 40 },
  fackel:     { name: 'Fackel', icon: 'fackel', tool: 'licht', tier: 1 },
  steinaxt:   { name: 'Steinaxt', icon: 'steinaxt', tool: 'axt', tier: 1, dmg: 2 },
  steinhacke: { name: 'Steinhacke', icon: 'steinhacke', tool: 'hacke', tier: 1, dmg: 2 },
  speer:      { name: 'Holzspeer', icon: 'speer', tool: 'waffe', tier: 1, dmg: 3 },
  angel:      { name: 'Angel', icon: 'angel', tool: 'angel', tier: 1, dmg: 1 },
  eisenaxt:   { name: 'Eisenaxt', icon: 'eisenaxt', tool: 'axt', tier: 2, dmg: 4 },
  eisenhacke: { name: 'Eisenhacke', icon: 'eisenhacke', tool: 'hacke', tier: 2, dmg: 4 },
  saebel:     { name: 'Entersäbel', icon: 'saebel', tool: 'waffe', tier: 2, dmg: 7 },
};
export const isTool = k => !!ITEMS[k]?.tool;
export const isFood = k => !!ITEMS[k]?.food;

// Abbaubare Dinge in der Welt. tool/tier: nötiges Werkzeug (ohne Angabe gehen auch die Hände),
// hp: Trefferpunkte, drops: [min, max], respawn: Sekunden bis zum Nachwachsen, r: Kollisionsradius (0 = begehbar)
export const NODES = {
  gras:    { name: 'Hohes Gras', hp: 1, drops: { fasern: [1, 2] }, respawn: 70, r: 0, chips: 0x6fbf4a },
  busch:   { name: 'Busch', hp: 2, drops: { ast: [1, 2], fasern: [0, 1] }, respawn: 90, r: 0, chips: 0x4f9a34 },
  beeren:  { name: 'Beerenbusch', hp: 2, drops: { beeren: [2, 3], ast: [0, 1] }, respawn: 120, r: 0, chips: 0xc23a4a },
  kiesel:  { name: 'Kiesel', hp: 2, drops: { stein: [1, 2] }, respawn: 120, r: 0, chips: 0x9a948a },
  wrack:   { name: 'Treibgut', hp: 2, drops: { holz: [1, 2], seil: [0, 1] }, respawn: 300, r: 0.5, chips: 0x8a6440 },
  banane:  { name: 'Bananenstaude', hp: 3, drops: { banane: [1, 3], fasern: [1, 2] }, respawn: 180, r: 0.3, chips: 0x6cc04a },
  zucker:  { name: 'Zuckerrohr', hp: 2, drops: { zuckerrohr: [2, 3] }, respawn: 150, r: 0, chips: 0x9ccc4a },
  palme:   { name: 'Palme', tool: 'axt', tier: 1, hp: 6, drops: { holz: [3, 4], kokos: [0, 2] }, respawn: 240, r: 0.45, fall: true, chips: 0x8d6a45 },
  baum:    { name: 'Laubbaum', tool: 'axt', tier: 1, hp: 8, drops: { holz: [4, 6], ast: [1, 2] }, respawn: 300, r: 0.55, fall: true, chips: 0x7a5a38 },
  fels:    { name: 'Felsen', tool: 'hacke', tier: 1, hp: 8, drops: { stein: [3, 5] }, respawn: 300, r: 0.9, chips: 0x8f8a80 },
  eisen:   { name: 'Eisenader', tool: 'hacke', tier: 1, hp: 12, drops: { eisenerz: [1, 2], stein: [1, 2] }, respawn: 420, r: 0.9, chips: 0xa0522d },
  gold:    { name: 'Goldader', tool: 'hacke', tier: 2, hp: 16, drops: { golderz: [1, 2], stein: [0, 1] }, respawn: 600, r: 0.9, chips: 0xe8b83a },
  fisch:   { name: 'Fischschwarm', tool: 'angel', tier: 1, hp: 3, drops: { fisch: [1, 2] }, respawn: 90, r: 0, chips: 0xbfe8f0, water: true },
  truhe:   { name: 'Vergrabene Truhe', tool: 'hacke', tier: 1, hp: 4, drops: { gold: [3, 6], rum: [0, 1] }, respawn: 900, r: 0.4, chips: 0xe8b83a, skill: 'm3' },
};
export const TOOL_NAME = { axt: 'eine Axt', hacke: 'eine Hacke', angel: 'eine Angel', waffe: 'eine Waffe' };

// Rezepte. at: Werkstatt in der Nähe (null = von Hand), out: Ergebnis (Standard: 1 × id)
export const STATIONS = { feuer: 'Lagerfeuer', werkbank: 'Werkbank', schmiede: 'Schmiede', brennerei: 'Rum-Brennerei' };
export const RECIPES = [
  { id: 'steinaxt', cost: { ast: 3, stein: 2, fasern: 2 } },
  { id: 'steinhacke', cost: { ast: 3, stein: 3, fasern: 2 } },
  { id: 'seil', cost: { fasern: 3 } },
  { id: 'fackel', cost: { ast: 1, fasern: 2 } },
  { id: 'speer', cost: { ast: 4, stein: 1, seil: 1 } },
  { id: 'angel', at: 'werkbank', cost: { ast: 2, seil: 2 } },
  { id: 'bratfisch', at: 'feuer', cost: { fisch: 1 } },
  { id: 'krabbenspiess', at: 'feuer', cost: { krabbe: 1, ast: 1 } },
  { id: 'kohle', at: 'feuer', cost: { holz: 2 } },
  { id: 'eisen', at: 'schmiede', cost: { eisenerz: 2, kohle: 1 } },
  { id: 'gold', at: 'schmiede', cost: { golderz: 2, kohle: 1 }, out: { gold: 3 } },
  { id: 'eisenaxt', at: 'schmiede', cost: { eisen: 3, holz: 2 } },
  { id: 'eisenhacke', at: 'schmiede', cost: { eisen: 3, holz: 2 } },
  { id: 'saebel', at: 'schmiede', cost: { eisen: 4, holz: 1, seil: 1 } },
  { id: 'rum', at: 'brennerei', cost: { zuckerrohr: 3 } },
];

// Gebäude. model: Schlüssel in shared/catalog.js BUILDINGS oder in piraten/models.js (VILLAGE_MODELS)
// tier: nötige Dorfstufe, size: belegte Felder (n × n), station: Werkstatt für Rezepte,
// job: Bewohner sammeln diese Rohstoffe (Knoten-Arten), workers: Arbeitsplätze, house: Wohnhaus,
// guard: Verteidigung (Reichweite, Schaden, Takt in s), coast: muss am Wasser stehen
export const BUILDS = {
  lager:     { name: 'Dorflager', model: 'lager', cost: {}, tier: 99, info: 'Vorräte des Dorfes, hier wachst du nach einem Sturz wieder auf.', light: true },
  feuer:     { name: 'Lagerfeuer', model: 'feuer', cost: { ast: 4, stein: 5 }, tier: 1, station: 'feuer', light: true, xp: 8, info: 'Kochen, Holzkohle brennen. Licht in der Nacht.' },
  werkbank:  { name: 'Werkbank', model: 'werkbank', cost: { holz: 6, stein: 2 }, tier: 1, station: 'werkbank', xp: 10, info: 'Angeln und bessere Ausrüstung bauen.' },
  zelt:      { name: 'Zelt', model: 'tent', cost: { holz: 5, fasern: 8 }, tier: 1, house: true, xp: 10, info: 'Wohnhaus: bringt Bewohner, die mitarbeiten.' },
  sammler:   { name: 'Sammlerhütte', model: 'sammler', cost: { holz: 8, fasern: 6 }, tier: 1, job: ['beeren', 'banane', 'busch', 'gras'], workers: 1, xp: 12, info: 'Ein Bewohner sammelt Beeren, Bananen, Äste und Fasern.' },
  holzfaeller: { name: 'Holzfällerlager', model: 'lumber', cost: { holz: 12, stein: 6 }, tier: 2, job: ['palme', 'baum'], workers: 1, xp: 15, info: 'Ein Bewohner fällt Bäume.' },
  steinbruch:{ name: 'Steinbruch', model: 'steinbruch', cost: { holz: 12, stein: 4, seil: 2 }, tier: 2, job: ['fels', 'kiesel'], workers: 1, xp: 15, info: 'Ein Bewohner bricht Steine.' },
  fischer:   { name: 'Fischerhütte', model: 'fisher', cost: { holz: 14, seil: 3 }, tier: 2, job: ['fisch'], workers: 1, xp: 15, info: 'Ein Bewohner angelt Fische.' },
  wachturm:  { name: 'Wachturm', model: 'tower', cost: { holz: 16, stein: 10 }, tier: 2, guard: [15, 3, 1.6], xp: 20, info: 'Schießt auf Gegner in der Nähe.' },
  schmiede:  { name: 'Schmiede', model: 'schmiede', cost: { stein: 20, holz: 10, eisenerz: 3 }, tier: 2, station: 'schmiede', light: true, xp: 25, info: 'Eisen schmelzen, Eisenwerkzeuge und Säbel.' },
  mine:      { name: 'Erzmine', model: 'mine', cost: { holz: 20, stein: 16, eisen: 4 }, tier: 3, job: ['eisen'], workers: 2, xp: 30, info: 'Zwei Bewohner schürfen Eisenerz.' },
  taverne:   { name: 'Taverne', model: 'tavern', cost: { holz: 30, stein: 20, eisen: 4 }, tier: 3, cook: true, light: true, xp: 40, info: 'Kocht rohen Fisch im Lager zu Bratfisch. Bewohner arbeiten 20 % schneller.' },
  brennerei: { name: 'Rum-Brennerei', model: 'distillery', cost: { holz: 25, stein: 15, eisen: 3 }, tier: 3, station: 'brennerei', distill: true, xp: 35, info: 'Brennt Rum aus Zuckerrohr (auch selbstständig aus dem Lager).' },
  werft:     { name: 'Werft', model: 'shipyard', cost: { holz: 40, seil: 10, eisen: 6 }, tier: 3, size: 2, coast: true, xp: 50, info: 'Baut ein Schiff für Fahrten zu anderen Inseln. Muss am Wasser stehen.' },
  fort:      { name: 'Kanonen-Fort', model: 'fort', cost: { stein: 60, eisen: 15, gold: 10 }, tier: 4, size: 3, guard: [24, 8, 2.2], xp: 90, info: 'Schwere Kanonen gegen die Kronmarine.' },
};
export const BUILD_ORDER = Object.keys(BUILDS).filter(k => k !== 'lager');
export const SHIP_COST = { holz: 30, seil: 8, eisen: 4 };

// Schwierigkeit: Kronmarine (Überfälle), Nachtgegner und Hunger. Zeiten in Spielsekunden.
export const DIFFS = {
  friedlich: { name: 'Friedlich', info: 'Keine Überfälle, keine Nachtgegner. Hunger langsam.', raids: false, mobs: 0, hunger: 0.6, dmg: 0.5 },
  leicht: { name: 'Leicht', info: 'Wenige Nachtgegner. Erste Kutter der Kronmarine nach ~20 Min.', raids: true, first: 1200, every: 900, mobs: 3, hunger: 0.8, dmg: 0.7 },
  mittel: { name: 'Mittel', info: 'Nachts einige Gegner. Überfälle ab ~12 Min., alle ~10 Min.', raids: true, first: 720, every: 600, mobs: 5, hunger: 1, dmg: 1 },
  schwer: { name: 'Schwer', info: 'Viele Gegner, Hunger schneller. Überfälle ab ~7 Min.', raids: true, first: 420, every: 420, mobs: 8, hunger: 1.25, dmg: 1.4 },
};
