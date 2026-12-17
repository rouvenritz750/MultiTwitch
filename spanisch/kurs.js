// Spanisch-Kurs: Daten und Aufbereitung.
//
// Inhalte stehen in einheiten1.js / einheiten2.js in einem kompakten Textformat (leicht zu erweitern):
//   dialog:   "Name: spanischer Satz = deutsche Übersetzung"   (eine Zeile je Redebeitrag)
//   woerter:  "spanisch = deutsch # optionaler Hinweis"         (Artikel mitschreiben: el / la …)
//   saetze:   "spanisch = deutsch"                              (Sätze/Phrasen für die Wiederholung)
//   regel:    { titel, text }  Text mit **fett**, ~~durchgestrichen~~, "- " Liste, "| a | b |" Tabelle
//   uebungen: eine Übung je Zeile, Kennbuchstabe vorn:
//     B: spanischer Satz = deutsch + extra, wörter | Erklärung       Satz aus Bausteinen bauen
//     L: Satz mit [Lücke] = deutsch | falsch1; falsch2 | Erklärung     Lückentext
//     T: spanisch / Alternative = deutsch | Erklärung                 Übersetzen Deutsch → Spanisch (Eingabe)
//     D: Zeilennummer (ab 0) | falsch1 ; falsch2 | Erklärung          Dialog vervollständigen
//     H: spanisch (= deutsch)                                         Hören & Auswählen
//     S: spanisch (= deutsch)                                         Nachsprechen
//     Z: es = de ; es = de ; …                                        Zuordnen (sonst automatisch aus den Wörtern)
//   Automatisch ergänzt je Lektion: Zuordnen (Wörter), Hören (Satz), Sprechen falls keine S-Zeile.

import { EINHEITEN_1 } from './einheiten1.js';
import { EINHEITEN_2 } from './einheiten2.js';

export const VERSION = '1.2';

// Vergleichsform: klein, ohne Akzente/Satzzeichen, Leerzeichen vereinheitlicht
export function norm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[¿?¡!.,;:«»„“"()…–—-]/g, ' ').replace(/\s+/g, ' ').trim();
}
// kurze, stabile ID aus dem spanischen Text (für Karteikarten)
export function kid(prefix, es) {
  let h = 5381;
  const t = norm(es);
  for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) >>> 0;
  return prefix + h.toString(36);
}

const lines = (txt) => String(txt || '').split('\n').map(l => l.trim()).filter(Boolean);
function cut(s, sep) { const i = s.indexOf(sep); return i < 0 ? [s.trim(), ''] : [s.slice(0, i).trim(), s.slice(i + sep.length).trim()]; }
const paar = (l) => { const [left, hint] = cut(l, ' # '); const [es, de] = cut(left, ' = '); return { es, de, hint }; };

function parseDialog(txt) {
  return lines(txt).map(l => { const [wer, rest] = cut(l, ': '); const [es, de] = cut(rest, ' = '); return { wer, es, de }; });
}

function parseUebungen(txt, lek) {
  const out = [];
  const deVon = (es) => {
    const n = norm(es);
    const f = [...lek.saetze, ...lek.dialog, ...lek.woerter].find(x => norm(x.es) === n);
    return f ? f.de : '';
  };
  for (const raw of lines(txt)) {
    const typ = raw[0], body = raw.slice(2).trim();
    const teile = body.split(' | ').map(s => s.trim());
    try {
      if (typ === 'B') {
        const [main, extra] = cut(teile[0], ' + ');
        const [es, de] = cut(main, ' = ');
        out.push({ typ: 'bauen', es, de, extra: extra ? extra.split(',').map(s => s.trim()).filter(Boolean) : [], warum: teile[1] || '' });
      } else if (typ === 'L') {
        const [satz, de] = cut(teile[0], ' = ');
        const m = satz.match(/\[([^\]]+)\]/);
        const loesung = m[1];
        out.push({ typ: 'luecke', satz, loesung, de, optionen: [loesung, ...(teile[1] || '').split(';').map(s => s.trim()).filter(Boolean)],
          es: satz.replace(/\[|\]/g, ''), warum: teile[2] || '' });
      } else if (typ === 'T') {
        const [es, de] = cut(teile[0], ' = ');
        out.push({ typ: 'uebersetzen', es: es.split(' / ').map(s => s.trim()), de, warum: teile[1] || '' });
      } else if (typ === 'D') {
        const idx = parseInt(teile[0], 10);
        out.push({ typ: 'dialog', zeile: idx, optionen: [lek.dialog[idx].es, ...(teile[1] || '').split(';').map(s => s.trim()).filter(Boolean)], warum: teile[2] || '' });
      } else if (typ === 'H' || typ === 'S') {
        const [es, de] = cut(teile[0], ' = ');
        out.push({ typ: typ === 'H' ? 'hoeren' : 'sprechen', es, de: de || deVon(es) });
      } else if (typ === 'Z') {
        out.push({ typ: 'zuordnen', paare: teile[0].split(' ; ').map(paar) });
      }
    } catch (e) { console.warn('Übung nicht lesbar:', lek.id, raw); }
  }
  return out;
}

function aufbereiten(roh) {
  return roh.map((e, ei) => ({
    ...e, nr: ei + 1,
    lektionen: e.lektionen.map((l, li) => {
      const lek = { ...l, nr: li + 1, einheit: e.id, dialog: parseDialog(l.dialog), woerter: lines(l.woerter).map(paar), saetze: lines(l.saetze).map(paar) };
      lek.uebungen = parseUebungen(l.uebungen, lek);
      return lek;
    }),
  }));
}

export const EINHEITEN = aufbereiten([...EINHEITEN_1, ...EINHEITEN_2]);
export const LEKTIONEN = EINHEITEN.flatMap(e => e.lektionen);
export const lektion = (id) => LEKTIONEN.find(l => l.id === id);
export const einheitVon = (lek) => EINHEITEN.find(e => e.id === lek.einheit);

// Karteikarten: alle Wörter und Sätze, doppelte (gleicher spanischer Text) nur einmal
export const KARTEN = new Map();
for (const l of LEKTIONEN) {
  for (const w of l.woerter) { const id = kid('w', w.es); if (!KARTEN.has(id)) KARTEN.set(id, { id, art: 'wort', es: w.es, de: w.de, hint: w.hint, lek: l.id }); }
  for (const s of l.saetze) { const id = kid('s', s.es); if (!KARTEN.has(id)) KARTEN.set(id, { id, art: 'satz', es: s.es, de: s.de, hint: s.hint, lek: l.id }); }
}
export const kartenVon = (lekId) => [...KARTEN.values()].filter(k => k.lek === lekId);

// Genus aus den Wörtern mit Artikel (für Erklärungen wie „mesa ist weiblich“)
export const GENUS = new Map();
for (const l of LEKTIONEN) for (const w of l.woerter) {
  const m = norm(w.es).match(/^(el|la|los|las|un|una) ([a-zñ]+)$/);
  if (m) GENUS.set(m[2], ['el', 'los', 'un'].includes(m[1]) ? 'm' : 'f');
}
// typische Ausnahmen, die nicht als Vokabel vorkommen
for (const [w, g] of [['agua', 'f'], ['cafes', 'm'], ['tostadas', 'f'], ['manzanas', 'f'], ['postales', 'f'], ['mesas', 'f'], ['postre', 'm']]) if (!GENUS.has(w)) GENUS.set(w, g);

// Zusätzliche nützliche Sätze fürs Nachschlagen
export const PHRASEN_EXTRA = [
  { titel: 'Kleine Helfer', saetze: [
    { es: '¿Cómo se dice esto en español?', de: 'Wie sagt man das auf Spanisch?' },
    { es: '¿Qué significa «vale»?', de: 'Was bedeutet „vale“?' },
    { es: 'Estoy aprendiendo español.', de: 'Ich lerne gerade Spanisch.' },
    { es: '¿Me lo puede escribir, por favor?', de: 'Können Sie es mir bitte aufschreiben?' },
    { es: 'Un momento, por favor.', de: 'Einen Moment, bitte.' },
    { es: 'No pasa nada.', de: 'Macht nichts. / Kein Problem.' },
  ] },
  { titel: 'Gute Wünsche', saetze: [
    { es: '¡Que aproveche!', de: 'Guten Appetit!' },
    { es: '¡Salud!', de: 'Prost! / Gesundheit! (beim Niesen)' },
    { es: '¡Buen viaje!', de: 'Gute Reise!' },
    { es: '¡Mucha suerte!', de: 'Viel Glück!' },
    { es: '¡Buen fin de semana!', de: 'Schönes Wochenende!' },
    { es: '¡Que te mejores!', de: 'Gute Besserung!' },
  ] },
];

// Aussprache-Regeln (Nachschlagen)
export const AUSSPRACHE = [
  { laut: 'h', regel: 'Immer stumm.', bsp: ['hola', 'hasta luego', 'el hotel'] },
  { laut: 'ñ', regel: 'Wie „nj“.', bsp: ['España', 'mañana', 'pequeño'] },
  { laut: 'll / y', regel: 'Wie deutsches „j“ (regional auch wie „dsch“ oder „sch“).', bsp: ['me llamo', 'la tortilla', 'yo'] },
  { laut: 'j / ge, gi', regel: 'Rau, hinten im Hals – wie „ch“ in „ach“.', bsp: ['el jamón', 'el hijo', 'la gente'] },
  { laut: 'c (vor e, i) / z', regel: 'In Spanien wie englisches „th“, in Lateinamerika und Südspanien wie „s“.', bsp: ['la cerveza', 'gracias', 'cinco'] },
  { laut: 'c (vor a, o, u) / qu', regel: 'Wie „k“. Das u in „qu“ spricht man nicht.', bsp: ['el café', 'el queso', '¿qué?'] },
  { laut: 'r / rr', regel: 'r zwischen Vokalen: einmal kurz gerollt. rr und r am Wortanfang: kräftig gerollt.', bsp: ['pero', 'perro', 'el restaurante'] },
  { laut: 'v / b', regel: 'Klingen gleich – wie ein weiches b.', bsp: ['vale', 'el vino', 'bien'] },
  { laut: 'Vokale', regel: 'a, e, i, o, u immer klar und kurz, nie verschluckt. „ue“ und „ie“ spricht man beide Vokale.', bsp: ['bueno', 'la siesta', 'el euro'] },
  { laut: 'Betonung', regel: 'Endet ein Wort auf Vokal, n oder s: vorletzte Silbe betont. Sonst die letzte. Ein Akzent zeigt die Ausnahme.', bsp: ['la casa', 'hablar', 'el café', 'el teléfono'] },
];
