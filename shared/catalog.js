// Zentrales Verzeichnis aller Modelle, nach Themen geordnet. Jedes Objekt hat einen Code (z. B. G3),
// mit dem es im Testraum ausgewählt und in Anweisungen benannt werden kann.
import * as THREE from 'three';
import * as B from './buildings.js';
import * as N from './nature.js';
import * as K from './kit.js';
import { createPathSample } from './paths.js';
import { createPixelFx, PIXEL_FX } from './fx.js';
import { createGalleon, createSloop, createRowboat, createSkullIsland } from './models-detail.js';
import { createFluyt, createMerchantman, createBrigantine, createWarGalleon, createTroopship, createHorseTransport } from './ships.js';
import * as P from './people.js';
import { createNavyFrigate, createShipOfLine, createNavyCutter, createNavyFort, createNavyOutpost, createMarine } from './navy.js';
import { createOuterIsland, ISLES } from './islands.js';
// Insel als Exponat: um den Ursprung statt an ihrer Spielposition
const isleAtOrigin = id => () => {
  const g = createOuterIsland(ISLES[id]); g.position.set(0, 0, 0);
  const S = ISLES[id].r * 2.7, sea = K.mesh(new THREE.BoxGeometry(S, 14.2, S), new THREE.MeshStandardMaterial({ color: 0x1aa7c4, transparent: true, opacity: 0.55, roughness: 0.2 }));
  sea.position.y = -7; sea.castShadow = false; sea.userData.noBounds = false; g.add(sea);
  return g;
};

// Pixel-Effekt als Exponat: läuft in Schleife, hat einen unsichtbaren Kasten zum Anklicken
function fx(id) {
  return { id: 'fx-' + id, fx: id, name: PIXEL_FX[id].name, make: () => createPixelFx(id, { repeat: true, pickBox: true }) };
}

export const THEMES = [
  { key: 'G', name: 'Gebäude', items: [
    { id: 'kontor', name: 'Hafenkontor', make: B.createKontor },
    { id: 'tent', name: 'Zelt (Stufe 0)', make: B.createTent },
    { id: 'hut', name: 'Piratenhütte', make: B.createHut },
    { id: 'lumber', name: 'Holzfällerlager', make: B.createLumberCamp },
    { id: 'distillery', name: 'Rum-Brennerei', make: B.createDistillery },
    { id: 'tavern', name: 'Taverne', make: B.createTavern },
    { id: 'fisher', name: 'Fischerhütte', make: B.createFisherHut },
    { id: 'tower', name: 'Wachturm', make: B.createWatchtower },
    { id: 'fort', name: 'Kanonen-Fort', make: B.createFort },
    { id: 'shipyard', name: 'Werft', make: B.createShipyard },
    { id: 'townhouse', name: 'Bürgerhaus (Stufe 2)', make: B.createTownHouse },
    { id: 'captain', name: 'Kapitänshaus (Stufe 3)', make: B.createCaptainHouse },
    { id: 'barracks', name: 'Kaserne', make: B.createBarracks },
    { id: 'stable', name: 'Stall', make: B.createStable },
    { id: 'siege', name: 'Belagerungswerkstatt', make: B.createSiegeWorkshop },
    { id: 'lighthouse', name: 'Leuchtturm', make: B.createLighthouse },
    { id: 'dock', name: 'Hafensteg', make: B.createDock },
  ] },
  { key: 'N', name: 'Natur', items: [
    { id: 'palm', name: 'Kokospalme', make: () => N.createPalm(3, 5.5) },
    { id: 'palm2', name: 'Hohe Palme', make: () => N.createPalm(8, 6.8) },
    { id: 'tree', name: 'Mangobaum', make: () => N.createBroadleafTree(5, 4.5) },
    { id: 'banana', name: 'Bananenstaude', make: () => N.createBanana(4, 1.6) },
    { id: 'bush', name: 'Busch', make: () => N.createBush(2, 0.8) },
    { id: 'flowers', name: 'Blütenbusch', make: () => N.createBush(4, 0.8, true) },
    { id: 'fern', name: 'Farn', make: () => N.createFern(2, 0.6) },
    { id: 'grass', name: 'Grasbüschel', make: () => N.createGrass(3, 0.35) },
    { id: 'rock', name: 'Felsen', make: () => N.createRock(6, 0.7) },
  ] },
  { key: 'W', name: 'Wege', items: [
    { id: 'path-dirt', name: 'Trampelpfad', make: () => createPathSample('dirt') },
    { id: 'path-plank', name: 'Holzbohlenweg', make: () => createPathSample('plank') },
    { id: 'path-stone', name: 'Pflasterstraße', make: () => createPathSample('stone') },
  ] },
  { key: 'S', name: 'Schiffe der Piraten (Handel & Krieg)', items: [
    { id: 'rowboat', name: 'Ruderboot', make: createRowboat },
    { id: 'sloop', name: 'Handelsschaluppe', make: createSloop },
    { id: 'fluyt', name: 'Fleute (Handel)', make: createFluyt },
    { id: 'merchant', name: 'Kauffahrer (Handel)', make: createMerchantman },
    { id: 'brig', name: 'Kaperbrigantine (Krieg)', make: createBrigantine },
    { id: 'galleon', name: 'Kriegsgaleone', make: createGalleon },
    { id: 'black', name: 'Schwarze Galeone (Flaggschiff)', make: createWarGalleon },
    { id: 'troopship', name: 'Truppenschiff', make: createTroopship },
    { id: 'horseship', name: 'Pferdetransporter', make: createHorseTransport },
  ] },
  { key: 'M', name: 'Kronmarine (Gegenspieler)', items: [
    { id: 'navy-cutter', name: 'Marine-Kutter', make: createNavyCutter },
    { id: 'navy-frigate', name: 'Marine-Fregatte', make: createNavyFrigate },
    { id: 'navy-line', name: 'Linienschiff', make: createShipOfLine },
    { id: 'navy-outpost', name: 'Marine-Außenposten', make: createNavyOutpost },
    { id: 'navy-fort', name: 'Marine-Festung', make: createNavyFort },
    { id: 'marine', name: 'Matrose', make: () => createMarine(1) },
    { id: 'marine2', name: 'Matrose mit Muskete', make: () => createMarine(2) },
    { id: 'marine3', name: 'Seesoldat', make: () => createMarine(3) },
  ] },
  { key: 'D', name: 'Dorfbevölkerung', items: [
    ...P.VILLAGER_KINDS.map((k, i) => ({ id: 'vil-' + k, name: P.VILLAGER_NAMES[k], make: () => P.createVillager(k, i + 1) })),
    { id: 'vil-group', name: 'Dorfbewohner (Gruppe)', make: P.createVillagerGroup },
  ] },
  { key: 'H', name: 'Heer der Piraten', items: [
    ...P.SOLDIER_KINDS.map((k, i) => ({ id: 'sol-' + k, name: P.SOLDIER_NAMES[k], make: () => P.createSoldier(k, i + 1) })),
    { id: 'horse', name: 'Pferd', make: () => P.createHorse() },
    { id: 'rider', name: 'Reiter (Kavallerie)', make: () => P.createRider(1) },
    { id: 'army', name: 'Piratenheer (Gruppe)', make: P.createArmyGroup },
  ] },
  { key: 'K', name: 'Kriegsmaschinen', items: [
    { id: 'catapult', name: 'Katapult', make: P.createCatapult },
    { id: 'mortar', name: 'Belagerungsmörser', make: P.createMortar },
    { id: 'rockets', name: 'Brandraketen-Karren', make: P.createRocketCart },
  ] },
  { key: 'R', name: 'Requisiten & Figuren', items: [
    { id: 'pirate', name: 'Pirat (Maßstabsfigur)', make: () => K.createPirate(2) },
    { id: 'pirate2', name: 'Träger mit Kiste', make: () => K.createPirate(5, { carry: true }) },
    { id: 'barrel', name: 'Fass', make: () => K.createBarrel() },
    { id: 'crate', name: 'Kiste', make: () => K.createCrate(0.4) },
    { id: 'sack', name: 'Sack', make: () => K.createSack() },
    { id: 'cannon', name: 'Kanone', make: () => K.createCannon({ live: true }) },
    { id: 'chest', name: 'Schatztruhe', make: () => { const c = K.createChest(); c.scale.setScalar(0.7); return c; } },
    { id: 'torch', name: 'Fackel', make: () => K.createTorch() },
    { id: 'lantern', name: 'Laterne', make: () => { const l = K.lantern(0, 0.2, 0, 1); l.userData.name = 'Laterne'; return l; } },
  ] },
  { key: 'E', name: 'Effekte: Feuer, Wasser, Tiere (pixelfx)', items: [
    ...['campfire', 'brazier', 'torch', 'cannonball', 'barrel-explosion', 'dirt-explosion', 'splash', 'ripples', 'firework', 'bird', 'fish-school', 'fireflies'].filter(id => PIXEL_FX[id]).map(fx),
  ] },
  { key: 'B', name: 'Effekte: Belohnungen (pixelfx)', items: [
    ...['poof', 'coin-drop', 'coin-collect', 'collect-burst', 'coin-spin', 'chest-open', 'loot-beam', 'confetti'].filter(id => PIXEL_FX[id]).map(fx),
  ] },
  { key: 'I', name: 'Inseln', items: [
    { id: 'island', name: 'Pirateninsel', make: null, fit: 20 },
    { id: 'skull', name: 'Totenkopf-Insel', make: createSkullIsland, fit: 16 },
    { id: 'atoll', name: 'Palmenatoll', make: isleAtOrigin(1), fit: 16 },
    { id: 'rumfelsen', name: 'Rumfelsen', make: isleAtOrigin(2), fit: 16 },
    { id: 'goldsand', name: 'Goldsand', make: isleAtOrigin(3), fit: 16 },
  ] },
];
for (let i = THEMES.length - 1; i >= 0; i--) if (!THEMES[i].items.length) THEMES.splice(i, 1);
THEMES.forEach(t => t.items.forEach((it, i) => { it.code = t.key + (i + 1); it.theme = t.name; }));

// Gebäude für das Spiel
export const BUILDINGS = {
  kontor: B.createKontor, tent: B.createTent, hut: B.createHut, lumber: B.createLumberCamp, distillery: B.createDistillery,
  tavern: B.createTavern, fisher: B.createFisherHut, tower: B.createWatchtower, fort: B.createFort, shipyard: B.createShipyard,
  townhouse: B.createTownHouse, captain: B.createCaptainHouse, barracks: B.createBarracks, stable: B.createStable, siege: B.createSiegeWorkshop,
  palm: () => N.createPalm(11, 5.2), flowers: () => N.createBush(7, 0.9, true),
  chest: () => { const c = K.createChest(); c.scale.setScalar(1.3); return c; },
};
