// Fortschritt: Skill-Baum, Dorfstufen, Wohnhaus-Stufen und die Ziele für die ersten Schritte.
// Reine Daten, die Regeln dazu stehen in game.js.

// Skillpunkte: 1 je Spielerstufe ab Stufe 2, 1 je Dorfstufe ab Stufe 2.
export const TREES = [
  { key: 's', name: 'Sammeln', color: '#5fa04e', info: 'Abbauen und Beute' },
  { key: 'h', name: 'Handwerk', color: '#c9a04a', info: 'Bauen und Bewohner' },
  { key: 'k', name: 'Kampf', color: '#c4503f', info: 'Leben, Waffen, Türme' },
  { key: 'm', name: 'Seefahrt', color: '#4d7fc4', info: 'Schiff und Inseln' },
];

// need: vorausgesetzter Skill · lvl: Mindest-Spielerstufe · pts: Kosten in Skillpunkten
export const SKILLS = {
  s1: { tree: 's', name: 'Kräftige Hiebe', info: '+1 Schaden beim Abbauen.', lvl: 2, pts: 1 },
  s2: { tree: 's', name: 'Reiche Ernte', info: '25 % Chance auf doppelte Beute.', lvl: 3, pts: 1, need: 's1' },
  s3: { tree: 's', name: 'Ausdauer', info: 'Hunger sinkt 30 % langsamer, Rennen kostet nichts extra.', lvl: 4, pts: 1, need: 's1' },
  s4: { tree: 's', name: 'Grüner Daumen', info: 'Pflanzen, Bäume und Felsen wachsen doppelt so schnell nach.', lvl: 6, pts: 1, need: 's2' },

  h1: { tree: 'h', name: 'Zimmerei', info: 'Zelte können zu festen Hütten ausgebaut werden. Gebäude kosten 15 % weniger.', lvl: 2, pts: 1 },
  h2: { tree: 'h', name: 'Fleißige Hände', info: 'Bewohner arbeiten 30 % schneller.', lvl: 3, pts: 1, need: 'h1' },
  h3: { tree: 'h', name: 'Große Körbe', info: 'Bewohner tragen doppelt so viel.', lvl: 5, pts: 1, need: 'h2' },
  h4: { tree: 'h', name: 'Werkzeugmeister', info: 'Alle Werkzeuge +1 Schaden.', lvl: 6, pts: 2, need: 'h1' },

  k1: { tree: 'k', name: 'Zäh', info: '+25 Lebenspunkte.', lvl: 2, pts: 1 },
  k2: { tree: 'k', name: 'Fechter', info: 'Waffen machen 50 % mehr Schaden.', lvl: 3, pts: 1, need: 'k1' },
  k3: { tree: 'k', name: 'Feldkoch', info: 'Essen heilt doppelt so viel.', lvl: 4, pts: 1, need: 'k1' },
  k4: { tree: 'k', name: 'Scharfschützen', info: 'Türme und Forts schießen doppelt so schnell.', lvl: 6, pts: 1, need: 'k2' },

  m1: { tree: 'm', name: 'Schiffsbauer', info: 'Werft und Schiff kosten 25 % weniger.', lvl: 3, pts: 1 },
  m2: { tree: 'm', name: 'Navigator', info: 'Das Schiff segelt doppelt so schnell.', lvl: 4, pts: 1, need: 'm1' },
  m3: { tree: 'm', name: 'Schatzkarte', info: 'Auf den anderen Inseln tauchen vergrabene Truhen auf.', lvl: 5, pts: 1, need: 'm1' },
  m4: { tree: 'm', name: 'Kaperbrief', info: 'Besiegte Matrosen der Kronmarine lassen doppelt so viel Gold fallen.', lvl: 7, pts: 1, need: 'm2' },
};

// Dorfstufen: pop = nötige Bewohner, need = nötige Gebäude, cost = Kosten des Aufstiegs
export const TIERS = [
  null,
  { name: 'Strandlager', info: 'Gestrandet am Strand. Sammle, baue Werkzeuge, ein Feuer und Zelte.' },
  { name: 'Zeltdorf', pop: 4, need: ['feuer', 'werkbank'], cost: { holz: 20, stein: 12 }, info: 'Holzfäller, Steinbruch, Fischer, Wachturm und Schmiede. +1 Skillpunkt.' },
  { name: 'Hüttendorf', pop: 10, need: ['schmiede'], cost: { holz: 60, stein: 40, eisen: 6 }, info: 'Erzmine, Taverne, Brennerei und Werft. Hütten können zu Bürgerhäusern werden. +1 Skillpunkt.' },
  { name: 'Hafenstadt', pop: 24, need: ['werft', 'taverne'], cost: { holz: 120, stein: 80, eisen: 20, gold: 10 }, info: 'Kanonen-Fort. Bürgerhäuser können zu Kapitänshäusern werden. +1 Skillpunkt.' },
  { name: 'Piratenhauptstadt', pop: 50, need: ['fort'], cost: { holz: 200, stein: 150, eisen: 40, gold: 40, rum: 10 }, info: 'Die Insel gehört dir! +1 Skillpunkt.' },
];

// Wohnhäuser: Zelt → Hütte → Bürgerhaus → Kapitänshaus (b.lvl, 0 = Zelt)
export const HOUSE = [
  { name: 'Zelt', model: 'tent', pop: 2 },
  { name: 'Hütte', model: 'hut', pop: 4, tier: 2, skill: 'h1', cost: { holz: 12, stein: 6 } },
  { name: 'Bürgerhaus', model: 'townhouse', pop: 8, tier: 3, cost: { holz: 24, stein: 16, eisen: 2 } },
  { name: 'Kapitänshaus', model: 'captain', pop: 14, tier: 4, cost: { holz: 36, stein: 24, eisen: 6, gold: 5 } },
];

// Ziele für die ersten Schritte (touch: Hinweis für die Handy-Bedienung). check(g) bekommt die Spiel-Schnittstelle (have, built, tier, …)
export const QUESTS = [
  { text: 'Sammle 4 Äste und 3 Steine', hint: 'Büsche und Kiesel am Strand: hingehen, Leertaste oder Klick.', touch: 'Büsche und Kiesel am Strand: hingehen und ⚒ drücken oder antippen.', check: g => g.have('ast') >= 4 && g.have('stein') >= 3, xp: 10 },
  { text: 'Sammle 4 Fasern', hint: 'Hohes Gras und Bananenstauden geben Fasern.', check: g => g.have('fasern') >= 4, xp: 10 },
  { text: 'Baue eine Steinaxt', hint: 'I oder Tab öffnet Inventar und Handwerk.', touch: 'Der Knopf 🎒 öffnet Inventar und Handwerk.', check: g => g.have('steinaxt') > 0, xp: 15 },
  { text: 'Fälle Palmen: 10 Holz', hint: 'Mit der Axt in der Hand Palmen und Bäume fällen.', check: g => g.have('holz') >= 10, xp: 15 },
  { text: 'Iss etwas', hint: 'Beeren, Bananen und Kokosnüsse: F isst, oder in der Leiste anklicken.', touch: 'Beeren, Bananen und Kokosnüsse: Knopf 🍖 oder in der Leiste antippen.', check: g => g.stat('eaten') > 0, xp: 10 },
  { text: 'Baue ein Lagerfeuer', hint: 'B öffnet das Baumenü. Platz wählen, Klick setzt.', touch: 'Knopf 🔨 öffnet das Baumenü. Boden antippen wählt den Platz, ✓ setzt.', check: g => g.built('feuer'), xp: 20 },
  { text: 'Baue eine Steinhacke und brich 8 Stein', hint: 'Mit der Hacke Felsen abbauen.', check: g => g.have('steinhacke') > 0 && g.have('stein') >= 8, xp: 20 },
  { text: 'Baue ein Zelt', hint: 'Zelte bringen Bewohner ins Dorf.', check: g => g.built('zelt'), xp: 25 },
  { text: 'Baue eine Werkbank und eine Sammlerhütte', hint: 'In der Sammlerhütte arbeitet ein Bewohner für dich.', check: g => g.built('werkbank') && g.built('sammler'), xp: 30 },
  { text: 'Fange einen Fisch und brate ihn', hint: 'Angel an der Werkbank bauen, an Fischschwärmen im Wasser angeln, am Feuer braten.', check: g => g.stat('bratfisch') > 0, xp: 30 },
  { text: 'Erreiche das Zeltdorf', hint: 'Dorf-Knopf oben (V): Bewohner, Gebäude und Rohstoffe für den Aufstieg.', touch: 'Menü ☰ → Dorf: Bewohner, Gebäude und Rohstoffe für den Aufstieg.', check: g => g.tier() >= 2, xp: 40 },
  { text: 'Schmelze einen Eisenbarren', hint: 'Eisenadern am Berg (Hacke), Holzkohle am Feuer, dann die Schmiede.', check: g => g.stat('eisen') > 0, xp: 40 },
  { text: 'Schmiede ein Eisenwerkzeug', hint: 'Eisenaxt, Eisenhacke oder Entersäbel.', check: g => ['eisenaxt', 'eisenhacke', 'saebel'].some(k => g.have(k) > 0), xp: 40 },
  { text: 'Erreiche das Hüttendorf', hint: 'Mehr Bewohner, eine Schmiede und Rohstoffe für den Aufstieg.', check: g => g.tier() >= 3, xp: 60 },
  { text: 'Baue eine Werft und ein Schiff', hint: 'Die Werft muss am Wasser stehen. E an der Werft baut das Schiff.', touch: 'Die Werft muss am Wasser stehen. „Benutzen“ an der Werft baut das Schiff.', check: g => g.ship(), xp: 60 },
  { text: 'Segle zu einer anderen Insel', hint: 'E am Steg im Hafen öffnet die Seekarte.', touch: '„Benutzen“ am Steg im Hafen öffnet die Seekarte.', check: g => g.stat('voyages') > 0, xp: 80 },
  { text: 'Erreiche die Hafenstadt', hint: 'Taverne und Werft, viele Bewohner.', check: g => g.tier() >= 4, xp: 100 },
  { text: 'Erreiche die Piratenhauptstadt', hint: 'Ein Kanonen-Fort schützt die Bucht.', check: g => g.tier() >= 5, xp: 200 },
];
