// Fortschritt: Skill-Baum, Siedlungsstufen, Hausstufen und Truppen des Heeres.
// Reine Daten, die Regeln dazu stehen in game.js.

// Skillpunkte: 1 je Spielerstufe ab Stufe 2, 1 je Siedlungsstufe ab Stufe 2, 2 je eroberter Insel.
export const TREES = [
  { key: 'v', name: 'Versorgung', color: '#c9a04a', info: 'Wege, Lager, Handel' },
  { key: 'w', name: 'Wirtschaft', color: '#5fa04e', info: 'Erträge und Baukosten' },
  { key: 'a', name: 'Seekrieg', color: '#4d7fc4', info: 'Kriegsschiffe und Festungen' },
  { key: 'h', name: 'Heer', color: '#c4503f', info: 'Truppen, Pferde, Kriegsmaschinen' },
];

// need: vorausgesetzter Skill · lvl: Mindest-Spielerstufe · pts: Kosten in Skillpunkten
export const SKILLS = {
  v1: { tree: 'v', name: 'Holzbohlenwege', info: 'Schaltet den Holzbohlenweg frei (−30 % Transportzeit).', lvl: 2, pts: 1 },
  v2: { tree: 'v', name: 'Pflasterstraßen', info: 'Schaltet die Pflasterstraße frei (−45 % Transportzeit).', lvl: 4, pts: 1, need: 'v1' },
  v3: { tree: 'v', name: 'Große Lagerhäuser', info: 'Inselkontore fassen 1000 statt 500 je Ware.', lvl: 6, pts: 1, need: 'v1' },
  v4: { tree: 'v', name: 'Kupferbeschlag', info: 'Handelsschiffe segeln 25 % schneller.', lvl: 7, pts: 1, need: 'v3' },
  v5: { tree: 'v', name: 'Packmeister', info: 'Handelsschiffe laden 50 % mehr.', lvl: 9, pts: 2, need: 'v4' },

  w0: { tree: 'w', name: 'Zimmerei', info: 'Zelte können zu festen Piratenhütten ausgebaut werden (4 statt 2 Bewohner, mehr Gold).', lvl: 2, pts: 1 },
  w1: { tree: 'w', name: 'Fleißige Hände', info: 'Alle Gebäude arbeiten 10 % schneller.', lvl: 2, pts: 1 },
  w2: { tree: 'w', name: 'Eichenfässer', info: '+25 % Rum.', lvl: 4, pts: 1, need: 'w1' },
  w3: { tree: 'w', name: 'Schatzmeister', info: '+20 % Gold aus allen Gebäuden.', lvl: 5, pts: 1, need: 'w1' },
  w4: { tree: 'w', name: 'Zimmermannsgilde', info: 'Gebäude kosten 15 % weniger.', lvl: 6, pts: 1, need: 'w3' },
  w5: { tree: 'w', name: 'Schiffbaumeister', info: 'Schiffe kosten 20 % weniger.', lvl: 8, pts: 2, need: 'w4' },

  a1: { tree: 'a', name: 'Kanonendrill', info: 'Kriegsschiffe +25 % Stärke. Schaltet die Kriegsgaleone frei.', lvl: 4, pts: 1 },
  a2: { tree: 'a', name: 'Bastionen', info: 'Wachtürme und Forts verteidigen 50 % stärker.', lvl: 5, pts: 1, need: 'a1' },
  a3: { tree: 'a', name: 'Flaggschiff-Bau', info: 'Schaltet die Schwarze Galeone frei.', lvl: 9, pts: 2, need: 'a1' },
  a4: { tree: 'a', name: 'Kettenkugeln', info: 'Kriegsschiffe weitere +25 % Stärke.', lvl: 10, pts: 1, need: 'a3' },

  h1: { tree: 'h', name: 'Kaserne', info: 'Kaserne, Entermänner und das Truppenschiff.', lvl: 3, pts: 1 },
  h2: { tree: 'h', name: 'Musketen', info: 'Musketiere: doppelt so stark wie Entermänner.', lvl: 5, pts: 1, need: 'h1' },
  h3: { tree: 'h', name: 'Belagerungsbau', info: 'Belagerungswerkstatt und Katapult: bricht Mauern.', lvl: 6, pts: 1, need: 'h1' },
  h4: { tree: 'h', name: 'Mörser', info: 'Belagerungsmörser: zerlegt auch dicke Festungsmauern.', lvl: 8, pts: 1, need: 'h3' },
  h5: { tree: 'h', name: 'Kavallerie', info: 'Stall, Reiter und der große Pferdetransporter.', lvl: 7, pts: 2, need: 'h2' },
  h6: { tree: 'h', name: 'Brandraketen', info: 'Raketen-Gestell: stark gegen Truppen und Mauern.', lvl: 10, pts: 2, need: 'h4' },
  h7: { tree: 'h', name: 'Drill', info: 'Alle Truppen +25 % Angriff.', lvl: 8, pts: 1, need: 'h2' },
};

// Siedlungsstufen: wie in Anno, aber nur vier
export const TIERS = [
  null,
  { name: 'Piratenlager', info: 'Zelte am Strand. Mit dem Skill „Zimmerei“ werden daraus feste Hütten.' },
  { name: 'Fischerdorf', pop: 40, need: ['tavern'], cost: { gold: 400, holz: 200 }, info: 'Hütten können zu Bürgerhäusern ausgebaut werden. Rumfelsen kann besiedelt werden. +1 Skillpunkt.' },
  { name: 'Hafenstadt', pop: 120, need: ['shipyard'], cost: { gold: 1500, holz: 600, rum: 100 }, info: 'Bürgerhäuser können zu Kapitänshäusern werden. Goldsand kann besiedelt werden. +1 Skillpunkt.' },
  { name: 'Piratenhauptstadt', pop: 300, need: ['fort'], cost: { gold: 4000, holz: 1500, rum: 400 }, info: '+20 % Gold aus allen Gebäuden. +1 Skillpunkt.' },
];
export const NEED_NAME = { tavern: 'eine Taverne', shipyard: 'eine Werft', fort: 'ein Kanonen-Fort' };

// Wohnhäuser: Zelt → Hütte → Bürgerhaus → Kapitänshaus (Stufe = b.tier, ohne Angabe 1 für alte Spielstände)
export const HOUSE = [
  { name: 'Zelt', model: 'tent', pop: 2, gold: 6, time: 20 },
  { name: 'Piratenhütte', model: 'hut', pop: 4, gold: 15, time: 20, skill: 'w0', cost: { gold: 40, holz: 30 }, xp: 12 },
  { name: 'Bürgerhaus', model: 'townhouse', pop: 10, gold: 35, time: 25, tier: 2, road: 'dirt', cost: { gold: 120, holz: 60 }, xp: 25 },
  { name: 'Kapitänshaus', model: 'captain', pop: 20, gold: 80, time: 30, tier: 3, road: 'plank', tavern: true, cost: { gold: 400, holz: 150, rum: 20 }, xp: 60 },
];

// Inseln, die zusätzlich eine Siedlungsstufe brauchen
export const ISLE_TIER = { 2: 2, 3: 3 };

// Truppen: att = Angriff, siege = Mauerbrecher, slots = Platz auf Transportschiffen, horse = braucht Pferdetransporter
export const UNITS = {
  entermann: { name: 'Entermann', att: 1, siege: 0, slots: 1, skill: 'h1', at: 'barracks', cost: { gold: 40, rum: 2 }, info: 'Säbel und Enterhaken' },
  musketier: { name: 'Musketier', att: 2, siege: 0, slots: 1, skill: 'h2', at: 'barracks', cost: { gold: 75, holz: 5, rum: 4 }, info: 'schießt aus der Distanz' },
  reiter:    { name: 'Reiter', att: 4, siege: 0, slots: 2, horse: true, skill: 'h5', at: 'stable', cost: { gold: 160, rum: 8 }, info: 'schnell, braucht Pferdetransporter' },
  katapult:  { name: 'Katapult', att: 1, siege: 4, slots: 3, skill: 'h3', at: 'siege', cost: { gold: 200, holz: 120 }, info: 'bricht Mauern' },
  moerser:   { name: 'Mörser', att: 2, siege: 8, slots: 3, skill: 'h4', at: 'siege', cost: { gold: 400, holz: 100, rum: 30 }, info: 'zerlegt Festungen' },
  raketen:   { name: 'Brandraketen', att: 5, siege: 5, slots: 2, skill: 'h6', at: 'siege', cost: { gold: 350, holz: 40, rum: 60 }, info: 'Feuer auf Mauern und Truppen' },
};
export const UNIT_ORDER = Object.keys(UNITS);
export const BARRACKS_CAP = 20; // Plätze je Kaserne bzw. Stall (für Reiter)
