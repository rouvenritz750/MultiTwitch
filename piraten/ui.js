// Oberfläche: Anzeigen (Leben, Hunger, Uhr, Ziele), Schnellleiste, Fenster für Inventar & Handwerk,
// Baumenü, Dorf, Skills, Seekarte, Gebäude, Sturz und Schwierigkeit. Alles reines DOM über dem 3D-Bild.
import * as THREE from 'three';
import { G } from './ctx.js';
import { ITEMS, RECIPES, STATIONS, BUILDS, BUILD_ORDER, DIFFS, SHIP_COST, isTool, isFood } from './data.js';
import { TREES, SKILLS, TIERS, HOUSE, QUESTS } from './progress.js';
import { clockText, dayNumber, isNight } from './world.js';
import * as V from './village.js';

const $ = id => document.getElementById(id);
const setHtml = (el, html) => { if (el._html !== html) { el._html = html; el.innerHTML = html; } };
export const icon = (k, cls = 'ico') => ITEMS[k] ? `<img class="${cls}" src="icons/${ITEMS[k].icon}.svg" alt="${ITEMS[k].name}" title="${ITEMS[k].name}">` : '';
const n = k => Math.floor(G.state.inv[k] || 0);
const ns = k => Math.floor(G.state.store[k] || 0);
// Kosten mit Icons; fehlende Mengen rot (have = Rucksack + Lager)
export function costHtml(cost, mark = true) {
  return `<span class="cost">${Object.entries(cost).map(([k, v]) => {
    const have = G.have(k), miss = mark && have < v;
    return `<span class="${miss ? 'miss' : ''}" title="${ITEMS[k].name}: ${have}/${v}">${icon(k)}${v}${miss ? `<small> (−${v - have})</small>` : ''}</span>`;
  }).join('')}</span>`;
}

/* ---------- Fenster ---------- */

const WINS = ['w-inv', 'w-build', 'w-village', 'w-skills', 'w-sea', 'w-bld'];
export let openWin = null;
export function showWin(id, toggle = true) {
  if (toggle && openWin === id) return closeWins();
  WINS.forEach(w => { $(w).hidden = w !== id; });
  openWin = id;
  refresh();
}
export function closeWins() { WINS.forEach(w => { $(w).hidden = true; }); openWin = null; G.ui.lagerMode = false; G.ui.bld = null; }
export const anyWin = () => !!openWin;
export function refresh() {
  if (openWin === 'w-inv') renderInv();
  else if (openWin === 'w-build') renderBuild();
  else if (openWin === 'w-village') renderVillage();
  else if (openWin === 'w-skills') renderSkills();
  else if (openWin === 'w-sea') renderSea();
  else if (openWin === 'w-bld') renderBld();
}

/* ---------- Anzeigen ---------- */

let msgTimer;
export function message(text, ms = 2600) {
  const m = $('msg'); m.textContent = text; m.hidden = false;
  clearTimeout(msgTimer); msgTimer = setTimeout(() => { m.hidden = true; }, ms);
}
export function floatText(text, pos, html) {
  const v = pos.clone().project(G.camera);
  if (v.z > 1) return;
  const el = document.createElement('div'); el.className = 'float';
  if (html) { el.innerHTML = html; el.setAttribute('aria-label', text); } else el.textContent = text;
  el.style.left = ((v.x + 1) / 2 * innerWidth - 30) + 'px'; el.style.top = ((1 - v.y) / 2 * innerHeight) + 'px';
  document.body.appendChild(el);
  requestAnimationFrame(() => { el.style.transform = 'translateY(-60px)'; el.style.opacity = '0'; });
  setTimeout(() => el.remove(), 1300);
}
export function renderHud() {
  const S = G.state, P = G.player;
  $('day').textContent = `Tag ${dayNumber()}`;
  $('clock').textContent = clockText();
  $('sunmoon').textContent = isNight() ? '☾' : '☀';
  const L = G.level(), a = G.xpAt(L), b = G.xpAt(L + 1);
  $('lvl').textContent = `Stufe ${L}`;
  $('xp').style.width = Math.min(100, (S.xp - a) / (b - a) * 100) + '%';
  $('tier').textContent = TIERS[S.tier].name;
  $('pop').textContent = `${V.population()} Bewohner · ${Math.max(0, V.freeWorkers())} frei`;
  const pts = G.freePoints();
  setHtml($('t-skills'), `Skills${pts > 0 ? ` <em class="pts">${pts}</em>` : ''}`);
  $('t-skills').classList.toggle('glow', pts > 0);
  const tp = V.tierProblems();
  $('t-village').classList.toggle('glow', !!tp && !tp.length && G.canPay(G.costOf(TIERS[S.tier + 1].cost, true)));
  // Leben und Hunger
  const maxHp = G.maxHp();
  $('hpbar').style.width = (S.hp / maxHp * 100) + '%';
  $('hpnum').textContent = `${Math.ceil(S.hp)}/${maxHp}`;
  $('hgbar').style.width = S.hunger + '%';
  $('hgnum').textContent = Math.ceil(S.hunger);
  $('vitals').classList.toggle('starving', S.hunger < 15);
  renderQuest();
}
function renderQuest() {
  const q = QUESTS[G.state.quest];
  if (!q || G.state.hideQuest) { setHtml($('quest'), q ? `<button class="qtoggle" data-act="quest">Ziele zeigen</button>` : ''); return; }
  setHtml($('quest'), `<button class="x" data-act="quest" title="Ziele ausblenden" aria-label="Ziele ausblenden">×</button><small>Ziel ${G.state.quest + 1} von ${QUESTS.length}</small><b>${q.text}</b><p>${G.touch && q.touch || q.hint}</p>`);
}

/* ---------- Schnellleiste ---------- */

const TOOL_ORDER = ['waffe', 'axt', 'hacke', 'angel', 'licht'];
// Werkzeuge (jeweils das beste je Art) und Essen
export function hotbarItems() {
  const inv = G.state.inv, out = [];
  for (const kind of TOOL_ORDER) {
    const best = Object.keys(inv).filter(k => inv[k] > 0 && ITEMS[k]?.tool === kind).sort((a, b) => ITEMS[b].tier - ITEMS[a].tier)[0];
    if (best) out.push(best);
  }
  Object.keys(inv).filter(k => inv[k] > 0 && isFood(k)).sort((a, b) => ITEMS[b].food - ITEMS[a].food).forEach(k => out.push(k));
  return out.slice(0, 9);
}
export function renderHotbar() {
  const items = hotbarItems(), eq = G.state.equip;
  let html = items.map((k, i) => `<button class="slot${k === eq ? ' sel' : ''}${isFood(k) ? ' food' : ''}" data-slot="${k}" title="${ITEMS[k].name}${isFood(k) ? ` · Klick: essen (+${ITEMS[k].food} Hunger${ITEMS[k].hp ? `, +${ITEMS[k].hp} Leben` : ''})` : ' · Klick: in die Hand nehmen'}">
    <kbd>${i + 1}</kbd>${icon(k)}${isTool(k) ? '' : `<em>${n(k)}</em>`}</button>`).join('');
  for (let i = items.length; i < 9; i++) html += `<span class="slot empty"><kbd>${i + 1}</kbd></span>`;
  html += `<button class="slot bag" data-act="inv" title="Inventar und Handwerk (I oder Tab)"><kbd>I</kbd><span>🎒</span></button>`;
  setHtml($('hotbar'), html);
}
export function useSlot(k) {
  if (!k) return;
  if (isFood(k)) G.eat(k); else if (isTool(k)) G.equip(k);
}

/* ---------- Inventar & Handwerk ---------- */

function itemGrid(src, act) {
  const keys = Object.keys(ITEMS).filter(k => (src[k] || 0) >= 1);
  if (!keys.length) return '<p class="dim">leer</p>';
  return `<div class="grid">${keys.map(k => `<button class="cell" data-${act}="${k}" title="${ITEMS[k].name}${ITEMS[k].food ? ` · sättigt ${ITEMS[k].food}` : ''}">${icon(k)}<em>${Math.floor(src[k])}</em><small>${ITEMS[k].name}</small></button>`).join('')}</div>`;
}
function recipeState(r) {
  if (r.at && !V.stationNear(r.at, G.player.pos)) return `nur an: ${STATIONS[r.at]}`;
  if (!G.canPay(r.cost)) return 'Rohstoffe fehlen';
  return '';
}
function renderInv() {
  const lagerHere = G.ui.lagerMode;
  const groups = [[null, 'Von Hand'], ...Object.entries(STATIONS)];
  const rec = groups.map(([st, name]) => {
    const list = RECIPES.filter(r => (r.at || null) === st);
    const near = !st || V.stationNear(st, G.player.pos);
    return `<h4>${name}${st ? (near ? ' <small class="ok">in der Nähe</small>' : ' <small class="bad">nicht in der Nähe</small>') : ''}</h4>` + list.map(r => {
      const out = r.out || { [r.id]: 1 }, k = Object.keys(out)[0], why = recipeState(r), own = isTool(k) && G.have(k) > 0;
      return `<div class="recipe${why ? ' off' : ''}">${icon(k, 'big')}<div><b>${ITEMS[k].name}${out[k] > 1 ? ` × ${out[k]}` : ''}</b>${own ? ' <small class="ok">✓ vorhanden</small>' : ''}<br>${costHtml(r.cost)}</div>
        <button class="plank tool" data-craft="${r.id}" ${why ? `title="${why}"` : ''}>${why && why !== 'Rohstoffe fehlen' ? why : 'Herstellen'}</button></div>`;
    }).join('');
  }).join('');
  setHtml($('w-inv'), `<button class="x" data-act="close" aria-label="Schließen">×</button>
    <div class="cols"><div><h3>Rucksack</h3><small class="dim">Werkzeug ${G.k('anklicken', 'antippen')}: in die Hand · Essen ${G.k('anklicken', 'antippen')}: essen${lagerHere ? ' · am Lager: Rohstoffe einlagern' : ''}</small>
      ${itemGrid(G.state.inv, lagerHere ? 'put' : 'use')}
      <h3>Dorflager ${lagerHere ? '' : '<small class="dim">(nur am Lager entnehmen)</small>'}</h3>
      ${lagerHere ? '<div class="two"><button class="plank tool" data-act="putall">Rohstoffe einlagern</button><button class="plank tool" data-act="takefood">Essen nehmen</button></div>' : ''}
      ${itemGrid(G.state.store, lagerHere ? 'take' : 'none')}
      <p class="dim"><small>Bauen und Handwerk nehmen Rohstoffe aus Rucksack und Dorflager. Im Lager ist alles sicher – bei einem Sturz geht ein Teil des Rucksacks verloren.</small></p></div>
    <div><h3>Handwerk</h3>${rec}</div></div>`);
}
export function craft(id) {
  const r = RECIPES.find(x => x.id === id); if (!r) return;
  const why = recipeState(r);
  if (why) { message(why === 'Rohstoffe fehlen' ? 'Dir fehlen: ' + G.missingText(r.cost) : `Das geht nur an: ${STATIONS[r.at]}`); return; }
  G.pay(r.cost);
  const out = r.out || { [r.id]: 1 };
  for (const [k, v] of Object.entries(out)) G.state.inv[k] = (G.state.inv[k] || 0) + v;
  for (const k of Object.keys(out)) G.state.stats[k] = (G.state.stats[k] || 0) + 1;
  const k = Object.keys(out)[0];
  floatText(`+${out[k]} ${ITEMS[k].name}`, G.player.pos.clone().setY(G.player.pos.y + 1.4), `+${out[k]} ${icon(k)}`);
  G.gainXp(isTool(k) ? 8 : 2, null);
  if (isTool(k) && ITEMS[k].tool !== 'licht' && (!G.state.equip || ITEMS[G.state.equip]?.tool === ITEMS[k].tool)) G.equip(k);
  message(`${ITEMS[k].name} hergestellt.`);
  G.changed();
}

/* ---------- Baumenü ---------- */

let thumbs = {};
export function setThumbs(t) { thumbs = t; if (openWin === 'w-build') renderBuild(); }
function renderBuild() {
  const cards = BUILD_ORDER.map(k => {
    const d = BUILDS[k], lock = G.state.tier < d.tier ? `ab ${TIERS[d.tier].name}` : '', cost = G.costOf(d.cost), ok = !lock && G.canPay(cost);
    return `<button class="card${ok ? '' : ' off'}" data-build="${k}" title="${d.info}">
      ${thumbs[k] ? `<img src="${thumbs[k]}" alt="">` : '<span class="noimg"></span>'}<b>${d.name}</b>
      ${lock ? `<small class="bad">${lock}</small>` : costHtml(cost)}<small class="info">${d.info}</small></button>`;
  }).join('');
  setHtml($('w-build'), `<button class="x" data-act="close" aria-label="Schließen">×</button><h3>Bauen</h3>
    <small class="dim">${G.k('Gebäude wählen, dann mit der Maus einen Platz zeigen: grün = passt. Klick setzt, R dreht, Esc bricht ab. Shift gedrückt: mehrere bauen.', 'Gebäude wählen: die Vorschau steht vor deiner Figur. Boden antippen verschiebt sie, grün = passt. ✓ setzt, ⟳ dreht, ✕ bricht ab.')}</small>
    <div class="cards">${cards}</div>`);
}

/* ---------- Dorf ---------- */

function renderVillage() {
  const S = G.state, next = TIERS[S.tier + 1], probs = V.tierProblems();
  const tiers = TIERS.slice(1).map((t, i) => `<li class="${i + 1 < S.tier ? 'done' : i + 1 === S.tier ? 'cur' : ''}"><b>${i + 1}. ${t.name}</b><small>${t.info}</small></li>`).join('');
  const jobs = S.buildings.filter(b => BUILDS[b.type].workers);
  let free = V.population();
  const jobRows = jobs.map(b => { const want = BUILDS[b.type].workers, got = Math.max(0, Math.min(want, free)); free -= got; return `<li>${BUILDS[b.type].name}: <span class="${got < want ? 'bad' : 'ok'}">${got}/${want} Arbeiter</span></li>`; }).join('');
  setHtml($('w-village'), `<button class="x" data-act="close" aria-label="Schließen">×</button><h3>${TIERS[S.tier].name}</h3>
    <p>${V.population()} Bewohner, ${V.jobsTotal()} Arbeitsplätze. Bewohner sammeln selbstständig Rohstoffe und bringen sie ins Dorflager – langsamer als du, aber ohne Pause (nachts ruhen sie).</p>
    ${jobRows ? `<ul class="jobs">${jobRows}</ul>` : '<p class="dim">Noch keine Arbeitsplätze: Sammlerhütte, Holzfäller, Steinbruch …</p>'}
    <ul class="tiers">${tiers}</ul>
    ${next ? `<h4>Aufstieg zu: ${next.name}</h4><p>Nötig: ${next.pop} Bewohner, ${next.need.map(k => `${BUILDS[k].name} ${V.count(k) ? '<span class="ok">✓</span>' : '<span class="bad">✗</span>'}`).join(', ')}</p>
      <p>Kosten: ${costHtml(G.costOf(next.cost, true))}</p>
      <button class="plank tool${probs.length ? ' off' : ''}" data-act="tierup">${probs.length ? 'Noch nötig: ' + probs.join(', ') : `Aufsteigen zu ${next.name}`}</button>` : '<p class="ok">Höchste Stufe erreicht!</p>'}
    <h4>Spiel</h4><div class="two"><button class="plank tool" data-act="new">Neues Spiel</button><button class="plank tool" data-act="help">Steuerung</button></div>`);
}

/* ---------- Skills ---------- */

function skillState(k) {
  const s = SKILLS[k];
  if (G.has(k)) return 'own';
  if (s.need && !G.has(s.need)) return 'need';
  if (G.level() < s.lvl) return 'lvl';
  return G.freePoints() >= s.pts ? 'can' : 'pts';
}
function renderSkills() {
  const pts = G.freePoints();
  const trees = TREES.map(t => `<div class="tree" style="--c:${t.color}"><h4>${t.name}</h4><small>${t.info}</small>${Object.entries(SKILLS).filter(([, s]) => s.tree === t.key).map(([k, s]) => {
    const st = skillState(k);
    const btn = st === 'own' ? '<small class="ok">✓ gelernt</small>' : st === 'need' ? `<small>braucht ${SKILLS[s.need].name}</small>` : st === 'lvl' ? `<small>ab Stufe ${s.lvl}</small>` : `<button class="plank tool${st === 'can' ? '' : ' off'}" data-skill="${k}">Lernen (${s.pts} P.)</button>`;
    return `<div class="skill ${st}"><b>${s.name}</b><small>${s.info}</small>${btn}</div>`;
  }).join('')}</div>`).join('');
  setHtml($('w-skills'), `<button class="x" data-act="close" aria-label="Schließen">×</button><h3>Skills</h3>
    <p>Freie Skillpunkte: <b>${pts}</b> <small class="dim">(1 je Spielerstufe und je Dorfstufe)</small></p><div class="trees">${trees}</div>`);
}
export function learn(k) {
  if (skillState(k) !== 'can') return;
  G.state.skills.push(k); message(`Gelernt: ${SKILLS[k].name}`);
  G.changed(); if (k === 'm3') G.refreshNodes();
}

/* ---------- Seekarte ---------- */

function renderSea() {
  const S = G.state, here = G.player.isl;
  let body;
  if (!S.ship) body = `<p>Du hast noch kein Schiff. Baue eine <b>Werft</b> am Wasser (ab ${TIERS[BUILDS.werft.tier].name}) und dort ein Schiff.</p>`;
  else if ((S.shipAt ?? 0) !== here) body = '<p>Dein Schiff liegt nicht hier.</p>';
  else body = G.isles.map(i => {
    const d = i.def;
    if (d.id === here) return `<div class="route"><b>${d.name}</b> <small class="dim">– hier bist du</small></div>`;
    if (d.navy) return `<div class="route"><b>${d.name}</b> <small class="bad">Hauptquartier der Kronmarine – zu stark bewacht</small></div>`;
    const info = { 0: 'Heimatinsel mit deinem Dorf', 1: 'Palmen, Bananen, Krabben, Treibgut', 2: 'Zuckerrohr für Rum, viele Eisenadern', 3: 'Goldadern (Eisenhacke nötig)' }[d.id] || '';
    return `<div class="route"><b>${d.name}</b><small>${info}</small><span class="ctl"><button class="plank tool" data-sail="${d.id}">Segeln</button></span></div>`;
  }).join('');
  setHtml($('w-sea'), `<button class="x" data-act="close" aria-label="Schließen">×</button><h3>Seekarte</h3>${body}`);
}

/* ---------- Gebäude ---------- */

function renderBld() {
  const b = G.ui.bld; if (!b) return closeWins();
  const d = BUILDS[b.type];
  let extra = '';
  if (d.house) {
    const next = HOUSE[(b.lvl || 0) + 1], why = V.houseUpgrade(b);
    extra = `<p>${HOUSE[b.lvl || 0].pop} Bewohner wohnen hier.</p>` + (next ? `<p>Ausbau zu <b>${next.name}</b> (${next.pop} Bewohner): ${costHtml(G.costOf(next.cost))}</p>
      <button class="plank tool${why ? ' off' : ''}" data-act="upgrade">${why || 'Ausbauen'}</button>` : '<p class="ok">Höchste Stufe.</p>');
  }
  if (d.workers) extra += `<p>Arbeitsplätze: ${d.workers}. ${V.freeWorkers() < 0 ? '<span class="bad">Es fehlen Bewohner – baue Zelte!</span>' : ''}</p>`;
  if (d.station) extra += `<p>Werkstatt: Rezepte „${STATIONS[d.station]}“ im Handwerk-Fenster.</p><button class="plank tool" data-act="inv">Handwerk öffnen</button>`;
  if (b.type === 'werft') {
    const cost = G.costOf(SHIP_COST, false, true);
    extra += G.state.ship ? `<p class="ok">Dein Schiff ist fertig. ${G.k('E', 'Benutzen')} am Steg im Hafen öffnet die Seekarte.</p>`
      : `<p>Schaluppe bauen: ${costHtml(cost)}</p><button class="plank tool" data-act="ship">Schiff bauen</button>`;
  }
  if (b.type === 'lager') extra += `<button class="plank tool" data-act="lagerinv">Vorräte öffnen</button>`;
  setHtml($('w-bld'), `<button class="x" data-act="close" aria-label="Schließen">×</button><h3>${V.nameOf(b)}</h3><p>${d.info}</p>${extra}
    ${b.type !== 'lager' ? '<button class="plank tool danger" data-act="demolish">Abreißen (Hälfte zurück ins Lager)</button>' : ''}`);
}

/* ---------- Sturz, Schwierigkeit, Hilfe ---------- */

export function showDeath(lostText, cb) {
  const d = $('death');
  d.querySelector('p').innerHTML = `Ein Teil deines Rucksacks liegt am Unglücksort${lostText ? `: ${lostText}` : ''}. Hol ihn dir zurück (${G.k('E', 'Benutzen')} am Beutel)!`;
  d.hidden = false;
  d.querySelector('button').onclick = () => { d.hidden = true; cb(); };
}
export function askDifficulty(isNew, cb) {
  const box = $('diff');
  box.querySelector('.opts').innerHTML = Object.entries(DIFFS).map(([k, d]) => `<button class="plank opt" data-d="${k}"><b>${d.name}</b><small>${d.info}</small></button>`).join('');
  box.querySelector('p').textContent = isNew ? 'Neues Spiel – wie gefährlich soll die Insel sein? (Kronmarine, Nachtgegner, Hunger)' : 'Gestrandet auf einer Insel! Wie gefährlich soll es werden? (Kronmarine, Nachtgegner, Hunger)';
  box.hidden = false;
  box.onclick = e => {
    const b = e.target.closest('[data-d]');
    if (!b) { if (e.target === box && !isNew && G.state.diff) box.hidden = true; if (e.target === box && isNew) box.hidden = true; return; }
    box.hidden = true; cb(b.dataset.d);
  };
}

/* ---------- Klicks in der Oberfläche ---------- */

export function bindUi(actions) {
  document.body.addEventListener('click', e => {
    const t = e.target.closest('button, [data-slot]');
    if (!t || t.closest('#diff')) return;
    const ds = t.dataset;
    if (ds.slot) return useSlot(ds.slot);
    if (ds.use) return useSlot(ds.use);
    if (ds.put) return actions.put(ds.put);
    if (ds.take) return actions.take(ds.take);
    if (ds.craft) return craft(ds.craft);
    if (ds.build) { if (G.state.tier < BUILDS[ds.build].tier) return message(`${BUILDS[ds.build].name}: ab Dorfstufe ${TIERS[BUILDS[ds.build].tier].name}`); closeWins(); return actions.build(ds.build); }
    if (ds.skill) return learn(ds.skill);
    if (ds.sail) { closeWins(); return actions.sail(+ds.sail); }
    if (ds.act) return actions[ds.act]?.();
  });
}

/* ---------- Vorschaubilder fürs Baumenü ---------- */

export function makeThumbs() {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(184, 140); r.toneMapping = THREE.ACESFilmicToneMapping;
  const s = new THREE.Scene();
  s.add(new THREE.HemisphereLight(0xffffff, 0x8a6f4a, 1.8));
  const l = new THREE.DirectionalLight(0xffffff, 2.2); l.position.set(3, 5, 4); s.add(l);
  const c = new THREE.PerspectiveCamera(30, 184 / 140, 0.1, 100);
  const out = {};
  for (const id of BUILD_ORDER) {
    const m = V.makeModel(BUILDS[id].house ? 'tent' : BUILDS[id].model); s.add(m);
    m.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(m), size = bb.getSize(new THREE.Vector3()), ctr = bb.getCenter(new THREE.Vector3());
    const d = Math.max(size.x, size.y, size.z) * 1.7;
    c.position.set(ctr.x + d * 0.7, ctr.y + d * 0.55, ctr.z + d * 0.7); c.lookAt(ctr);
    r.render(s, c); out[id] = r.domElement.toDataURL();
    s.remove(m);
  }
  r.dispose(); r.forceContextLoss?.();
  return out;
}
