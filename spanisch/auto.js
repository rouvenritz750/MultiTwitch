// Auto-Modus: freihändig Spanisch lernen beim Autofahren – nur Hören und Sprechen.
//
// Ablauf (Pimsleur-artig): fällige Wiederholungskarten zuerst, dann neue Wörter/Sätze der aktuellen Lektion
// (erst vorsprechen und nachsprechen lassen, dann abfragen), Mini-Dialoge und gelegentlich Hörverstehen.
// Sprechen-Modus: Web Speech API (es-ES; für Hörverstehen de-DE) bewertet die Antwort tolerant.
// Hör-Modus (ohne Erkennung oder bewusst gewählt): Frage → Pause zum laut Antworten → Lösung → nochmal.
// Ausgabe: speechSynthesis (es-ES- und de-DE-Stimme getrennt wählbar) oder – falls verfügbar – claude.use('tts').
// Ergebnisse fließen in die Karteikarten (Leitner), Lernzeit, Tagesziel und Serie der App ein.

import { KARTEN, LEKTIONEN, norm, kartenVon } from './kurs.js';

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const TTS = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const ABBRUCH = Symbol('abbruch');
const NEU_MAX = 15; // höchstens so viele neue Wörter/Sätze pro Fahrt

const STANDARD = { dauer: 40, antwort: 7, tempo: 1, richtung: 'gemischt', inhalt: 'gemischt', modus: 'sprechen', stimme: 'auto', stimmeDe: '' };

const CAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 11l1.6-4.3A2 2 0 0 1 8.5 5.4h7a2 2 0 0 1 1.9 1.3L19 11h.5A1.5 1.5 0 0 1 21 12.5V17a1 1 0 0 1-1 1h-1v1.2a1.3 1.3 0 0 1-2.6 0V18H7.6v1.2a1.3 1.3 0 0 1-2.6 0V18H4a1 1 0 0 1-1-1v-4.5A1.5 1.5 0 0 1 4.5 11zm2.1 0h9.8l-1.2-3.4a.8.8 0 0 0-.7-.5H9a.8.8 0 0 0-.7.5zM6.5 15.6a1.3 1.3 0 1 0 0-2.6 1.3 1.3 0 0 0 0 2.6zm11 0a1.3 1.3 0 1 0 0-2.6 1.3 1.3 0 0 0 0 2.6z" fill="currentColor"/></svg>';
const MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>';
const OHR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4h4l5 4V6L8 10z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>';

// ---------- Text-Helfer ----------
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const zufall = (a) => a[Math.floor(Math.random() * a.length)];
function lev(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
const aehnlich = (a, b) => { const m = Math.max(a.length, b.length); return m ? 1 - lev(a, b) / m : 1; };

const EINS = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
const ZEHN = { 3: 'treinta', 4: 'cuarenta', 5: 'cincuenta', 6: 'sesenta', 7: 'setenta', 8: 'ochenta', 9: 'noventa' };
const HUNDERT = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];
function zahlWort(n) {
  if (!Number.isFinite(n) || n < 0) return String(n);
  if (n < 30) return EINS[n];
  if (n < 100) return ZEHN[Math.floor(n / 10)] + (n % 10 ? ' y ' + EINS[n % 10] : '');
  if (n === 100) return 'cien';
  if (n < 1000) return HUNDERT[Math.floor(n / 100)] + (n % 100 ? ' ' + zahlWort(n % 100) : '');
  if (n < 1e6) { const t = Math.floor(n / 1000), r = n % 1000; return (t === 1 ? 'mil' : zahlWort(t) + ' mil') + (r ? ' ' + zahlWort(r) : ''); }
  return String(n);
}
// Erkanntes für den Vergleich vorbereiten: Ziffern als Wörter, dann wie im Kurs normalisieren
const vorbereiten = (s) => norm(String(s || '').replace(/(\d+)[.,:](\d+)/g, '$1 $2').replace(/\d+/g, (z) => ' ' + zahlWort(+z) + ' ').replace(/€/g, ' euros ').replace(/['’]/g, ''));
const PRONOMEN = ['yo', 'tu', 'el', 'ella', 'usted', 'nosotros', 'nosotras', 'vosotros', 'vosotras', 'ellos', 'ellas', 'ustedes'];
const ohnePronomen = (s) => { const w = s.split(' '); return w.length > 1 && PRONOMEN.includes(w[0]) ? w.slice(1).join(' ') : s; };
const ARTIKEL = /^(el|la|los|las|un|una|unos|unas) /;

// deutsche Bedeutung zum Vorlesen / Anzeigen
const deSprech = (de) => String(de).replace(/\s*\/\s*/g, ' oder ').replace(/\s*\(([^)]*)\)/g, ', $1,').replace(/…/g, ', ').replace(/[„“‚‘«»]/g, '').replace(/,\s*$/, '');
const deAlternativen = (de) => String(de).replace(/\([^)]*\)/g, ' ').split(/\s*\/\s*|\s+oder\s+/).map(s => s.trim()).filter(Boolean);
const satzEnde = (t) => (/[.!?…]$/.test(t) ? t : t + '.');
const minuten = (n) => `${n} ${n === 1 ? 'Minute' : 'Minuten'}`;
const esSprech = (es) => String(es).replace(/…/g, ', ').replace(/\s*\/\s*/g, ', ');

// zusätzliche Lösungen aus den Übersetzungs-Übungen (T: spanisch / Alternative)
const ALTERNATIVEN = new Map();
for (const l of LEKTIONEN) for (const u of l.uebungen) if (u.typ === 'uebersetzen' && u.es.length > 1) {
  const key = norm(u.es[0]);
  ALTERNATIVEN.set(key, [...new Set([...(ALTERNATIVEN.get(key) || []), ...u.es])]);
}
const loesungenVon = (es) => { const teile = String(es).split(' / ').map(s => s.trim()).filter(Boolean); return [...new Set([...teile, ...teile.flatMap(t => ALTERNATIVEN.get(norm(t)) || [])])]; };

// ---------- Bewertung ----------
function wortTreffer(a, l) {
  const aw = a.split(' ').filter(Boolean), lw = l.split(' ').filter(Boolean);
  const rest = [...aw], fehlt = [];
  for (const w of lw) {
    const i = rest.findIndex(x => x === w || (w.length > 3 && lev(x, w) <= 1));
    if (i >= 0) rest.splice(i, 1); else fehlt.push(w);
  }
  return { anteil: lw.length ? (lw.length - fehlt.length) / lw.length : 0, fehlt, extra: rest };
}
const RANG = { richtig: 3, fast: 2, falsch: 1 };
export function bewerte(alts, loesungen) {
  let best = { stufe: 'falsch', score: -1, gehoert: alts[0] || '' };
  const nimm = (r) => { if (RANG[r.stufe] > RANG[best.stufe] || (r.stufe === best.stufe && r.score > best.score)) best = r; };
  for (const roh of alts) {
    const a = vorbereiten(roh);
    if (!a) continue;
    for (const loes of loesungen) {
      const l = norm(loes), basis = { gehoert: roh, loesung: loes };
      if (a === l) { nimm({ ...basis, stufe: 'richtig', score: 1 }); continue; }
      if (ARTIKEL.test(l) && a === l.replace(ARTIKEL, '')) { nimm({ ...basis, stufe: 'richtig', score: 0.95, hinweis: `Mit Artikel: „${loes}“.` }); continue; }
      if (ohnePronomen(a) === ohnePronomen(l)) { nimm({ ...basis, stufe: 'richtig', score: 0.98 }); continue; }
      const sim = Math.max(aehnlich(a, l), aehnlich(a.replace(/ /g, ''), l.replace(/ /g, '')), aehnlich(ohnePronomen(a), ohnePronomen(l)));
      const wt = wortTreffer(a, l);
      if (l.length <= 4) { // ganz kurze Wörter: kaum Spielraum
        if (lev(a, l) === 1 && l.length >= 3) nimm({ ...basis, stufe: 'fast', score: sim, hinweis: `Genau heißt es „${loes}“.` });
        else nimm({ ...basis, stufe: 'falsch', score: sim });
        continue;
      }
      if (sim >= 0.85 || (wt.anteil === 1 && !wt.extra.length)) { nimm({ ...basis, stufe: 'richtig', score: sim }); continue; }
      if (sim >= 0.65 || wt.anteil >= 0.6) {
        const hinweis = wt.fehlt.length && wt.fehlt.length < l.split(' ').length
          ? `Es fehlte: „${wt.fehlt.join(' ')}“.` : wt.extra.length ? `Nicht ganz: „${wt.extra.join(' ')}“ passt nicht.` : 'Achte auf die Aussprache.';
        nimm({ ...basis, stufe: 'fast', score: sim, hinweis });
        continue;
      }
      nimm({ ...basis, stufe: 'falsch', score: sim });
    }
  }
  return best;
}
// deutsche Antwort beim Hörverstehen
function bewerteDe(alts, de) {
  const ziele = deAlternativen(de).map(s => norm(s));
  const unwichtig = new Set(['der', 'die', 'das', 'ein', 'eine', 'ich', 'du', 'es', 'ist', 'bitte', 'und', 'zu', 'den', 'dem']);
  let best = 0;
  for (const roh of alts) {
    const a = norm(roh);
    for (const z of ziele) {
      const zw = z.split(' ').filter(w => !unwichtig.has(w));
      const aw = a.split(' ');
      const treffer = zw.filter(w => aw.some(x => x === w || (w.length > 4 && lev(x, w) <= 2))).length;
      best = Math.max(best, aehnlich(a, z), zw.length ? treffer / zw.length : 0);
    }
  }
  return best >= 0.6 ? 'richtig' : best >= 0.4 ? 'fast' : 'falsch';
}

// ---------- Sprachbefehle ----------
const BEFEHLE = {
  nochmal: ['nochmal', 'noch mal', 'nochmals', 'nojmal', 'nos mal', 'noj mal', 'otra vez', 'repite', 'repetir', 'de nuevo', 'wiederholen', 'wie bitte'],
  weissnicht: ['weiß nicht', 'weiss nicht', 'weis nicht', 'vais nicht', 'vais nij', 'bais nicht', 'vaisnicht', 'ich weiß nicht', 'keine ahnung', 'no se', 'no lo se', 'ni idea', 'paso', 'la solucion', 'losung'],
  langsamer: ['langsamer', 'langsam', 'lansamer', 'langsamer bitte', 'mas despacio', 'despacio', 'mas lento', 'lento', 'mas despacio por favor'],
  pause: ['pause', 'pausa', 'pausen', 'pause bitte', 'pausa por favor', 'espera', 'warte'],
  weiter: ['weiter', 'weiter bitte', 'vaiter', 'baiter', 'vaite', 'sigue', 'seguir', 'siguiente', 'continua', 'continuar', 'weitermachen', 'next'],
  stopp: ['stopp', 'stop', 'estop', 'para', 'parar', 'basta', 'terminar', 'fin', 'ende', 'schluss', 'aufhoren', 'beenden'],
};
const BEFEHL_LISTE = Object.entries(BEFEHLE).flatMap(([b, vs]) => vs.map(v => [b, norm(v).replace(/ /g, '')]));
export function befehl(alts) {
  for (const roh of alts) {
    const n = norm(roh);
    if (!n || n.split(' ').length > 5) continue;
    const c = n.replace(/ /g, '');
    for (const [b, v] of BEFEHL_LISTE) if (c === v) return b;
    for (const [b, v] of BEFEHL_LISTE) if (v.length >= 6 && lev(c, v) <= (v.length >= 9 ? 2 : 1)) return b;
  }
  return null;
}

// ---------- Modul ----------
export function autoModul(api) {
  const { h, add, $, toast } = api;
  const P = () => api.P;
  const E = () => { const e = { ...STANDARD, ...(P().einst.auto || {}) }; return e; };
  const setzeE = (k, v) => { P().einst.auto = { ...E(), [k]: v }; api.speichern(); };

  // Erkennungs-Status: 'ungetestet' | 'ok' | 'gesperrt' | 'fehlt'
  const erk = { status: SR ? 'ungetestet' : 'fehlt', grund: '', test: '' };
  if (SR && navigator.permissions?.query) {
    navigator.permissions.query({ name: 'microphone' }).then(p => {
      if (p.state === 'denied') { erk.status = 'gesperrt'; erk.grund = 'Der Mikrofon-Zugriff ist für diese Seite blockiert.'; }
      else if (p.state === 'granted' && erk.status === 'ungetestet') erk.status = 'bereit';
    }).catch(() => {});
  }
  const sprechenMoeglich = () => SR && erk.status !== 'gesperrt' && erk.status !== 'fehlt';

  // ---------- Stimmen ----------
  const alleStimmen = () => (TTS ? speechSynthesis.getVoices() : []);
  const esStimmen = () => alleStimmen().filter(v => /^es([-_]|$)/i.test(v.lang));
  const deStimmen = () => alleStimmen().filter(v => /^de([-_]|$)/i.test(v.lang));
  const stimmeFuer = (lang) => {
    if (lang === 'es') { const l = esStimmen(); return l.find(v => v.name === P().einst.stimme) || l.find(v => /es[-_]ES/i.test(v.lang) && /m[oó]nica/i.test(v.name)) || l.find(v => /es[-_]ES/i.test(v.lang)) || l[0] || null; }
    const l = deStimmen(); return l.find(v => v.name === E().stimmeDe) || l.find(v => /de[-_]DE/i.test(v.lang) && /anna/i.test(v.name)) || l.find(v => /de[-_]DE/i.test(v.lang)) || l[0] || null;
  };
  let ttsP = null;
  const ladeTts = () => {
    ttsP = ttsP || Promise.race([api.use('tts'), new Promise(r => setTimeout(() => r(null), 6000))]).then(t => (t && typeof t.speak === 'function' ? t : null)).catch(() => null);
    return ttsP;
  };

  // ---------- Zustand einer Fahrt ----------
  let A = null;
  const laeuft = () => !!A && !A.fertig;
  const zaehlt = () => laeuft() && !A.pausiert && !document.hidden;

  function neueGen() {
    A.gen++;
    const alt = A.abbruchRes;
    A.abbruch = new Promise(r => { A.abbruchRes = r; });
    alt?.();
    return A.gen;
  }
  function allesStoppen() {
    if (!A) return;
    try { if (TTS) speechSynthesis.cancel(); } catch { /* egal */ }
    try { A.tts?.stop?.(); A.tts?.cancel?.(); } catch { /* egal */ }
    A.recAbbruch?.();
  }

  // Audio-Signale (eigener AudioContext, beim Start-Klick entsperrt)
  let ctxAudio = null;
  function signal(art) {
    if (!P().einst.ton || !ctxAudio) return;
    try {
      const t = ctxAudio.currentTime;
      const noten = art === 'hoer' ? [[880, 0]] : art === 'gut' ? [[660, 0], [880, 0.09]] : art === 'fertig' ? [[523, 0], [659, 0.1], [784, 0.2], [1047, 0.32]] : [[300, 0], [240, 0.12]];
      for (const [f, dt] of noten) {
        const o = ctxAudio.createOscillator(), g = ctxAudio.createGain();
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t + dt);
        g.gain.exponentialRampToValueAtTime(art === 'hoer' ? 0.08 : 0.14, t + dt + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dt + (art === 'hoer' ? 0.14 : 0.24));
        o.connect(g).connect(ctxAudio.destination);
        o.start(t + dt); o.stop(t + dt + 0.26);
      }
    } catch { /* kein Ton */ }
  }

  // ---------- Sprechen (Ausgabe) ----------
  function sprichSystem(text, lang, rate) {
    return new Promise((res) => {
      if (!TTS) { setTimeout(res, Math.min(5000, 500 + text.length * 55)); return; }
      const u = new SpeechSynthesisUtterance(text);
      const v = stimmeFuer(lang);
      if (v) { u.voice = v; u.lang = v.lang; } else u.lang = lang === 'es' ? 'es-ES' : 'de-DE';
      u.rate = Math.max(0.5, Math.min(1.6, rate));
      let fertig = false;
      const ende = () => { if (fertig) return; fertig = true; clearTimeout(wd); res(); };
      // Wächter: falls onend ausbleibt (iOS/Chrome hängen gelegentlich), nach geschätzter Dauer weiter
      const wd = setTimeout(() => { try { if (speechSynthesis.speaking && !speechSynthesis.paused) { setTimeout(ende, 2500); return; } } catch { /* egal */ } ende(); }, 2500 + text.length * 95 / u.rate);
      u.onend = ende; u.onerror = ende;
      try { if (speechSynthesis.paused) speechSynthesis.resume(); speechSynthesis.speak(u); } catch { ende(); }
    });
  }
  async function sprichEinmal(text, lang, langsam = false, tempo = A?.tempo ?? E().tempo, engine = A?.engine || 'system') {
    text = String(text || '').trim();
    if (!text) return;
    const rate = tempo * (langsam ? 0.72 : 1) * (lang === 'es' ? 0.95 : 1.02);
    if (engine === 'claude') {
      const t = A?.tts || await ladeTts();
      if (t) {
        try { await Promise.race([t.speak(text, { language: lang, rate }), new Promise((_, rej) => setTimeout(() => rej(new Error('zeit')), 8000 + text.length * 200))]); return; }
        catch (e) { console.warn('auto: claude tts', e?.code || e?.message); if (A) { A.engine = 'system'; } toast('Claude-Stimme hat nicht geklappt – ich spreche mit der Gerätestimme weiter.'); }
      }
    }
    await sprichSystem(text, lang, rate);
  }

  // ---------- Zuhören (Erkennung) ----------
  function hoereRoh(lang, ms, onZwischen) {
    return new Promise((res) => {
      let rec;
      try { rec = new SR(); } catch { res({ art: 'fehler', code: 'start' }); return; }
      rec.lang = lang; rec.interimResults = true; rec.maxAlternatives = 5; rec.continuous = false;
      let finale = null, zwischen = '', gesprochen = false, fertig = false, timer = 0;
      const ende = (r) => {
        if (fertig) return; fertig = true; clearTimeout(timer);
        rec.onresult = rec.onerror = rec.onend = null;
        try { rec.abort(); } catch { /* egal */ }
        if (A && A.recAbbruch === abbr) A.recAbbruch = null;
        res(r);
      };
      const abbr = () => ende({ art: 'abbruch' });
      if (A) A.recAbbruch = abbr;
      timer = setTimeout(() => {
        if (!gesprochen) { ende({ art: 'still' }); return; }
        try { rec.stop(); } catch { /* egal */ }
        timer = setTimeout(() => ende(zwischen ? { art: 'text', alts: [zwischen] } : { art: 'still' }), 3500);
      }, ms);
      rec.onspeechstart = () => { gesprochen = true; };
      rec.onresult = (e) => {
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) finale = [...r].map(a => a.transcript).filter(Boolean);
          else { zwischen = r[0]?.transcript || ''; gesprochen = true; onZwischen?.(zwischen); }
        }
        if (finale?.length) ende({ art: 'text', alts: finale });
      };
      rec.onerror = (e) => {
        if (e.error === 'no-speech') ende({ art: 'still' });
        else if (e.error === 'aborted') ende(zwischen ? { art: 'text', alts: [zwischen] } : { art: 'still' });
        else ende({ art: 'fehler', code: e.error });
      };
      rec.onend = () => ende(finale?.length ? { art: 'text', alts: finale } : zwischen ? { art: 'text', alts: [zwischen] } : { art: 'still' });
      try { rec.start(); } catch { ende({ art: 'fehler', code: 'start' }); }
    });
  }

  // Kontext für einen Durchlauf: jede Aktion bricht ab, sobald pausiert/gestoppt wurde
  function kontext(gen) {
    const ab = A.abbruch;
    const pruef = () => { if (!A || gen !== A.gen) throw ABBRUCH; };
    const warteAuf = async (p) => { pruef(); await Promise.race([p, ab]); pruef(); };
    const k = {
      pruef,
      warte: (ms) => warteAuf(new Promise(r => setTimeout(r, ms))),
      sag: async (text, lang = 'de', langsam = false) => {
        if (!A.fertig) zustand('spricht');
        await warteAuf(sprichEinmal(text, lang, langsam));
      },
      hoere: async (lang = 'es-ES', ms = E().antwort * 1000) => {
        pruef();
        // nicht zuhören, solange noch gesprochen wird (sonst hört sie sich selbst)
        for (let i = 0; i < 30 && TTS && speechSynthesis.speaking; i++) await k.warte(100);
        await k.warte(250);
        signal('hoer');
        zustand('hoert');
        A.zeige.info('');
        let r;
        try { r = await Promise.race([hoereRoh(lang, ms, (t) => A?.zeige.info(`… ${t}`)), ab]); }
        finally { pruef(); }
        if (r.art === 'text') { A.netzFehler = 0; A.zeige.info(`Gehört: „${r.alts[0]}“`); }
        if (r.art === 'fehler') {
          console.info('auto: Erkennung', r.code);
          if (['not-allowed', 'service-not-allowed', 'audio-capture'].includes(r.code) || (r.code !== 'network' && ++A.andereFehler >= 3) || (r.code === 'network' && ++A.netzFehler >= 2)) {
            erk.status = 'gesperrt';
            erk.grund = r.code === 'network' ? 'Die Spracherkennung braucht Internet – gerade keine Verbindung.' : r.code === 'audio-capture' ? 'Kein Mikrofon gefunden.' : 'Der Mikrofon-Zugriff wurde nicht erlaubt.';
            A.hoermodus = true;
            await k.sag('Ich kann dich gerade nicht hören. Ich wechsle in den Hör-Modus: Antworte einfach laut in der Pause.', 'de');
            throw Object.assign(new Error('hoermodus'), { wechsel: true });
          }
          return { art: 'still' };
        }
        return r;
      },
    };
    return k;
  }

  // ---------- Anzeige ----------
  let ov = null;
  function overlay() {
    if (ov) return ov;
    const el = {};
    el.zeit = h('span', { class: 'ao-zeit' }, '0:00');
    el.punkte = h('span', { class: 'ao-punkte' }, '');
    el.wach = h('span', { class: 'ao-wach' }, '');
    el.status = h('span', { class: 'ao-status-text' }, '');
    el.kicker = h('p', { class: 'ao-kicker' }, '');
    el.haupt = h('p', { class: 'ao-haupt' }, '');
    el.loesung = h('p', { class: 'ao-loesung', lang: 'es' }, '');
    el.info = h('p', { class: 'ao-info' }, '');
    el.pause = h('button', { class: 'ao-btn', type: 'button', onclick: () => { if (!A || A.fertig) return; if (A.pausiert) fortsetzen(); else pausiere('tippen'); } }, 'Pause');
    el.stopp = h('button', { class: 'ao-btn stopp', type: 'button', onclick: () => { if (A && !A.fertig) beenden(); else schliessen(); } }, 'Stopp');
    el.mitte = h('div', { class: 'ao-mitte', 'aria-live': 'polite' }, h('div', { class: 'ao-status' }, h('span', { class: 'ao-dot' }), el.status), el.kicker, el.haupt, el.loesung, el.info);
    el.fuss = h('div', { class: 'ao-fuss' }, el.pause, el.stopp);
    ov = h('div', { id: 'auto', class: 'auto-ov', role: 'dialog', 'aria-label': 'Auto-Modus' },
      h('div', { class: 'ao-kopf' }, el.zeit, el.punkte, el.wach), el.mitte, el.fuss);
    ov._el = el;
    document.body.append(ov);
    return ov;
  }
  const STATUS = { spricht: 'Ich spreche …', hoert: 'Ich höre zu …', gut: 'Richtig!', fast: 'Fast!', falsch: 'Lösung', pause: 'Pause', warte: 'Antworte laut …', fertig: 'Fertig' };
  function zustand(z, text) {
    if (!ov) return;
    ov.dataset.zustand = z;
    ov._el.status.textContent = text || STATUS[z] || '';
  }
  function anzeigeFuer() {
    const el = overlay()._el;
    return {
      frage: (kicker, haupt, loesung = '') => { el.kicker.textContent = kicker; el.haupt.textContent = haupt; el.loesung.textContent = loesung; el.info.textContent = ''; },
      loesung: (t) => { el.loesung.textContent = t; },
      info: (t) => { el.info.textContent = t; },
    };
  }
  function kopfAktualisieren() {
    if (!A || !ov) return;
    const el = ov._el;
    const ms = aktivMs();
    const rest = A.dauerMs ? Math.max(0, A.dauerMs - ms) : 0;
    const t = A.dauerMs ? rest : ms;
    el.zeit.textContent = `${A.dauerMs ? 'noch ' : ''}${Math.floor(t / 60000)}:${String(Math.floor(t / 1000) % 60).padStart(2, '0')}`;
    el.punkte.textContent = A.hoermodus ? `${A.gehoert} geübt` : `${A.richtig} / ${A.gesamt} richtig`;
    el.pause.textContent = A.pausiert ? 'Weiter' : 'Pause';
    el.wach.textContent = A.lock ? 'Bildschirm bleibt an' : A.lockFehlt ? (IOS ? 'Auto-Sperre auf „Nie“' : 'Bildschirm-Sperre aus!') : '';
    el.wach.classList.toggle('warn', !A.lock && A.lockFehlt);
  }
  const aktivMs = () => A ? A.aktivMs + (A.pausiert || !A.laufStart ? 0 : Date.now() - A.laufStart) : 0;

  // ---------- Bildschirm wachhalten ----------
  async function wachHalten() {
    if (!A || A.fertig || document.hidden) return;
    try {
      if (!('wakeLock' in navigator)) throw new Error('fehlt');
      A.lock = await navigator.wakeLock.request('screen');
      A.lockFehlt = false;
      A.lock.addEventListener?.('release', () => { if (A) A.lock = null; kopfAktualisieren(); });
    } catch { if (A) { A.lock = null; A.lockFehlt = true; } }
    kopfAktualisieren();
  }

  // ---------- Inhalte planen ----------
  const passt = (k) => { const i = E().inhalt; return i === 'gemischt' || (i === 'woerter' ? k.art === 'wort' : k.art === 'satz'); };
  const bekannteLektion = (l) => P().lektionen[l.id] || kartenVon(l.id).every(k => P().karten[k.id]);
  function naechsteNeue(n) {
    const out = [];
    for (const l of LEKTIONEN) {
      const offen = kartenVon(l.id).filter(k => passt(k) && !P().karten[k.id] && !A.reserviert.has(k.id));
      if (!offen.length) continue;
      // Wörter vor Sätzen derselben Lektion
      for (const k of [...offen.filter(k => k.art === 'wort'), ...offen.filter(k => k.art === 'satz')]) { out.push(k); if (out.length >= n) break; }
      if (out.length) break;
    }
    return out;
  }
  function frageItem(id, opt = {}) {
    const st = P().karten[id]?.[0] || 0;
    if (!opt.keinHoeren && E().richtung === 'gemischt' && st >= 2 && Math.random() < 0.25) return { typ: 'hoeren', id, ...opt };
    return { typ: 'frage', id, ...opt };
  }
  function dialogItem() {
    if (E().inhalt === 'woerter') return null;
    const kand = LEKTIONEN.filter(l => l.dialog.length >= 3 && bekannteLektion(l) && !A.dialoge.has(l.id));
    if (!kand.length) return null;
    const lek = zufall(kand.slice(-6)); // eher aus den zuletzt gelernten Lektionen
    A.dialoge.add(lek.id);
    const du = lek.dialog[1].wer;
    return { typ: 'dialog', lek, du, pos: 0 };
  }
  function neuerBlock() {
    if (A.neu + A.reserviert.size >= NEU_MAX + 3 || A.neu >= NEU_MAX) return false;
    const neue = naechsteNeue(3);
    if (!neue.length) return false;
    neue.forEach(k => A.reserviert.add(k.id));
    A.bloecke++;
    const fr = (k) => ({ typ: 'frage', id: k.id, keinHoeren: true });
    const nz = (k) => ({ typ: 'neu', id: k.id });
    const [a, b, c] = neue;
    const alt = shuffle([...A.gelernt()].filter(id => !A.reserviert.has(id) && !A.zuletzt.includes(id)))[0];
    A.plan.push(nz(a));
    if (b) A.plan.push(nz(b));
    A.plan.push(fr(a));
    if (alt) A.plan.push(frageItem(alt));
    if (c) A.plan.push(nz(c));
    if (b) A.plan.push(fr(b));
    if (c) A.plan.push(fr(c));
    return true;
  }
  function auffuellen() {
    A.runden++;
    // ab und zu ein Mini-Dialog (etwa alle 15 Aufgaben)
    if (A.seitDialog >= 15) { const d = dialogItem(); if (d) { A.plan.push(d); A.seitDialog = 0; } }
    // jede dritte Runde Neues, damit auch bei vielen fälligen Karten etwas dazukommt
    if (A.runden % 3 === 0 && neuerBlock()) return;
    // 1. fällige Wiederholung
    let n = 0;
    while (A.faellig.length && n < 4) {
      const id = A.faellig.shift();
      if (A.gefragt.has(id)) continue;
      A.plan.push(frageItem(id, { faellig: true })); n++;
    }
    if (n) return;
    // 2. neue Inhalte der aktuellen Lektion: vorsprechen, dann abfragen
    if (neuerBlock()) return;
    // 3. freies Üben: Gelerntes, schwächste Karten zuerst
    const ids = shuffle([...A.gelernt()].filter(id => !A.zuletzt.includes(id))).sort((x, y) => (P().karten[x][0] - P().karten[y][0]));
    ids.slice(0, 4).forEach(id => A.plan.push(frageItem(id)));
    if (!A.plan.length) { // gar nichts gelernt und alles neu verbraucht? dann erste Lektion
      const neue = naechsteNeue(2);
      neue.forEach(k => { A.reserviert.add(k.id); A.plan.push({ typ: 'neu', id: k.id }, { typ: 'frage', id: k.id, keinHoeren: true }); });
    }
  }
  function naechstesItem() {
    if (A.plan.length < 2) auffuellen();
    return A.plan.shift() || null;
  }

  // ---------- Karten buchen ----------
  function buche(id, erg, wieder = false) {
    const k = P().karten[id];
    if (!k) return;
    const heute = api.heuteNr();
    const faellig = k[1] <= heute;
    k[2] = (k[2] || 0) + 1;
    if (erg === 'richtig') { if (faellig && !wieder) { k[0] = Math.min(api.MAX_STUFE, k[0] + 1); k[1] = heute + api.INTERVALL[k[0]]; } }
    else if (erg === 'fast') { if (faellig) k[1] = heute + 1; }
    else if (erg === 'falsch') { k[0] = 1; k[1] = heute + 1; k[3] = (k[3] || 0) + 1; }
    api.speichern();
  }
  function zaehle(erg) {
    A.gesamt++;
    if (erg === 'richtig') { A.richtig++; P().stats.richtig++; }
    else if (erg === 'fast') { A.fast++; P().stats.richtig++; }
    else { A.falsch++; P().stats.falsch++; }
    P().stats.sprechen = (P().stats.sprechen || 0) + 1;
    kopfAktualisieren();
  }
  const LOB = [['¡Muy bien!', 'es'], ['Genau!', 'de'], ['¡Perfecto!', 'es'], ['¡Eso es!', 'es'], ['Richtig!', 'de'], ['¡Exacto!', 'es'], ['Super!', 'de'], ['¡Genial!', 'es']];
  const lob = () => { let l; do l = zufall(LOB); while (LOB.length > 1 && l[0] === A.letztesLob); A.letztesLob = l[0]; return l; };
  const nachsprechZeit = (es) => Math.min(6500, 1800 + es.length * 75) / Math.min(1.2, A.tempo);

  // Sprachbefehl ausführen. Rückgabe: 'nochmal' | 'loesung' | 'weiter' | null (nichts zu tun)
  async function fuehreBefehl(b, k) {
    if (b === 'langsamer') { A.tempo = Math.max(0.6, A.tempo - 0.12); await k.sag('Okay, langsamer.', 'de'); return 'nochmal'; }
    if (b === 'pause') { pausiere('stimme'); k.pruef(); }
    if (b === 'stopp') { beenden(); k.pruef(); }
    if (b === 'weiter') { await k.sag('Okay, weiter.', 'de'); return 'weiter'; }
    if (b === 'weissnicht') return 'loesung';
    if (b === 'nochmal') return 'nochmal';
    return null;
  }

  // nachsprechen lassen (zählt nicht als Fehler, wird nur gelobt)
  async function nachsprechen(k, es) {
    const loes = loesungenVon(es);
    for (let versuch = 0; versuch < 2; versuch++) {
      await k.sag(versuch ? 'Nochmal: ' : zufall(['Sag es nochmal.', 'Sprich nach.', 'Jetzt du.']), 'de');
      if (versuch) await k.sag(esSprech(es), 'es', true);
      const r = await k.hoere('es-ES', (E().antwort + 2) * 1000);
      if (r.art === 'text') {
        const b = bewerte(r.alts, loes);
        if (b.stufe !== 'falsch') { signal('gut'); zustand('gut'); const [t, l] = lob(); await k.sag(t, l); return; }
        const cmd = befehl(r.alts);
        if (cmd) { const w = await fuehreBefehl(cmd, k); if (w === 'weiter') return; continue; }
      }
      if (r.art === 'still') { await k.sag(esSprech(es), 'es'); return; }
    }
    await k.sag('Gut – das kommt gleich nochmal.', 'de');
  }

  async function hoerFrage(k, frageText, es) {
    zustand('warte', 'Antworte laut …');
    await k.warte(E().antwort * 1000);
    await k.sag('Lösung:', 'de');
    A.zeige.loesung(es);
    zustand('gut', 'Lösung');
    await k.sag(esSprech(es), 'es');
    await k.warte(700);
    zustand('warte', 'Sprich nach …');
    await k.sag(esSprech(es), 'es', true);
    await k.warte(nachsprechZeit(es));
  }

  // ---------- Item-Arten ----------
  async function itemFrage(it, k) {
    const karte = KARTEN.get(it.id);
    if (!karte) return;
    const wort = karte.art === 'wort';
    A.zeige.frage(it.wieder ? 'Nochmal – auf Spanisch:' : 'Wie sagt man auf Spanisch?', karte.de);
    const frage = wort ? zufall([`Wie sagt man: ${deSprech(karte.de)}?`, `Auf Spanisch: ${deSprech(karte.de)}.`, `Was heißt ${deSprech(karte.de)} auf Spanisch?`])
      : zufall([`Wie sagt man: ${deSprech(karte.de)}`, `Sag auf Spanisch: ${deSprech(karte.de)}`]);
    await k.sag(it.wieder ? 'Noch einmal. ' + frage : frage, 'de');
    if (A.hoermodus) {
      await hoerFrage(k, frage, karte.es);
      A.gehoert++; buche(it.id, 'gehoert'); kopfAktualisieren();
      A.gefragt.add(it.id); merke(it.id);
      return;
    }
    let ergebnis = null, b = null, nochmals = 0;
    while (!ergebnis) {
      const r = await k.hoere();
      if (r.art === 'text') {
        b = bewerte(r.alts, loesungenVon(karte.es));
        if (b.stufe !== 'falsch') { ergebnis = b.stufe; break; }
        const cmd = befehl(r.alts);
        if (cmd) {
          const w = await fuehreBefehl(cmd, k);
          if (w === 'weiter') return;
          if (w === 'nochmal' && nochmals++ < 3) { await k.sag(frage, 'de'); continue; }
          if (w === 'loesung') { ergebnis = 'falsch'; b = { weissNicht: true }; break; }
        }
        ergebnis = 'falsch';
      } else { ergebnis = 'falsch'; b = { still: true }; }
    }
    A.gefragt.add(it.id); merke(it.id);
    if (!it.wieder || ergebnis === 'richtig') zaehle(ergebnis);
    buche(it.id, ergebnis, it.wieder);
    A.zeige.loesung(karte.es);
    if (ergebnis === 'richtig') {
      signal('gut'); zustand('gut');
      if (b.hinweis) A.zeige.info(b.hinweis);
      const [t, l] = lob();
      await k.sag(t, l);
      await k.sag(esSprech(b.loesung && norm(b.loesung) !== norm(karte.es) && !b.hinweis ? b.loesung : karte.es), 'es');
      return;
    }
    if (ergebnis === 'fast') {
      signal('falsch'); zustand('fast');
      A.zeige.info([b.gehoert ? `Gehört: „${b.gehoert}“` : '', b.hinweis].filter(Boolean).join(' · '));
      await k.sag('Fast! Richtig ist:', 'de');
      await k.sag(esSprech(karte.es), 'es', true);
    } else {
      signal('falsch'); zustand('falsch');
      await k.sag(b?.still ? 'Die Lösung ist:' : b?.weissNicht ? 'Kein Problem. Die Lösung ist:' : 'Nicht ganz. Die Lösung ist:', 'de');
      await k.sag(esSprech(karte.es), 'es', true);
      if (!it.wieder) A.plan.splice(Math.min(3, A.plan.length), 0, { typ: 'frage', id: it.id, wieder: true, keinHoeren: true });
    }
    await nachsprechen(k, karte.es);
  }

  async function itemNeu(it, k) {
    const karte = KARTEN.get(it.id);
    if (!karte) return;
    const wort = karte.art === 'wort';
    A.zeige.frage(wort ? 'Neues Wort' : 'Neuer Satz', karte.de, karte.es);
    zustand('spricht');
    await k.sag(`${wort ? 'Neues Wort' : 'Neuer Satz'}: ${satzEnde(deSprech(karte.de))} Auf Spanisch:`, 'de');
    await k.sag(esSprech(karte.es), 'es', true);
    await k.warte(400);
    await k.sag(esSprech(karte.es), 'es');
    if (A.hoermodus) {
      zustand('warte', 'Sprich nach …');
      await k.sag('Sprich nach.', 'de');
      await k.warte(nachsprechZeit(karte.es));
      await k.sag(esSprech(karte.es), 'es', true);
      await k.warte(nachsprechZeit(karte.es));
    } else {
      await k.sag('Sprich nach.', 'de');
      let ok = false;
      for (let v = 0; v < 2 && !ok; v++) {
        if (v) { await k.sag('Hör nochmal genau hin:', 'de'); await k.sag(esSprech(karte.es), 'es', true); }
        const r = await k.hoere('es-ES', (E().antwort + 2) * 1000);
        if (r.art === 'text') {
          const b = bewerte(r.alts, loesungenVon(karte.es));
          if (b.stufe !== 'falsch' || aehnlich(vorbereiten(r.alts[0]), norm(karte.es)) >= 0.5) { ok = true; break; }
          const cmd = befehl(r.alts);
          if (cmd) { const w = await fuehreBefehl(cmd, k); if (w === 'weiter') break; }
        } else if (r.art === 'still') break;
      }
      if (ok) { signal('gut'); zustand('gut'); await k.sag(zufall(['¡Muy bien!', '¡Bien!', 'Gut so!']), 'es'); }
      else { await k.sag(esSprech(karte.es), 'es'); }
    }
    if (!P().karten[it.id]) { P().karten[it.id] = [1, api.heuteNr() + 1, 0, 0]; A.neu++; api.speichern(); }
    merke(it.id);
  }

  async function itemHoeren(it, k) {
    const karte = KARTEN.get(it.id);
    if (!karte) return;
    A.zeige.frage('Hörverstehen – was heißt das auf Deutsch?', '…');
    await k.sag('Hör zu: Was heißt das auf Deutsch?', 'de');
    A.zeige.frage('Hörverstehen – was heißt das auf Deutsch?', karte.es);
    await k.sag(esSprech(karte.es), 'es');
    if (A.hoermodus) {
      zustand('warte', 'Antworte laut …');
      await k.warte(E().antwort * 1000);
      A.zeige.frage('Hörverstehen', karte.de, karte.es);
      await k.sag(`Das heißt: ${deSprech(karte.de)}.`, 'de');
      A.gehoert++; buche(it.id, 'gehoert'); merke(it.id); kopfAktualisieren();
      return;
    }
    let erg = null;
    for (let n = 0; n < 3 && !erg; n++) {
      const r = await k.hoere('de-DE');
      if (r.art !== 'text') { erg = 'falsch'; break; }
      erg = bewerteDe(r.alts, karte.de);
      if (erg !== 'falsch') break;
      const cmd = befehl(r.alts);
      if (cmd) {
        const w = await fuehreBefehl(cmd, k);
        if (w === 'weiter') return;
        if (w === 'nochmal') { erg = null; await k.sag(esSprech(karte.es), 'es', true); continue; }
      }
      erg = 'falsch';
    }
    A.gefragt.add(it.id); merke(it.id);
    zaehle(erg);
    buche(it.id, 'gehoert'); // Hörverstehen ändert die Stufe nicht
    A.zeige.frage('Hörverstehen', karte.de, karte.es);
    if (erg === 'richtig') { signal('gut'); zustand('gut'); const [t, l] = lob(); await k.sag(t, l); }
    else if (erg === 'fast') { zustand('fast'); await k.sag(`Fast. Genau: ${deSprech(karte.de)}.`, 'de'); }
    else { signal('falsch'); zustand('falsch'); await k.sag(`Das heißt: ${deSprech(karte.de)}.`, 'de'); await k.sag(esSprech(karte.es), 'es', true); }
  }

  const ROLLEN = { Camarero: 'der Kellner', Camarera: 'die Kellnerin', Vendedor: 'der Verkäufer', Vendedora: 'die Verkäuferin', Dependienta: 'die Verkäuferin', Cajero: 'der Kassierer', Recepcionista: 'die Rezeption', Taquillera: 'die Ticketverkäuferin', 'Policía': 'die Polizei', 'Señor': 'ein Herr', 'Señora': 'eine Dame', Chica: 'ein Mädchen', Ella: 'sie', 'Sra. García': 'Frau García' };
  const rolle = (wer) => ROLLEN[wer] || wer;
  async function itemDialog(it, k) {
    const { lek, du } = it;
    const andere = [...new Set(lek.dialog.map(d => d.wer).filter(w => w !== du))];
    if (it.pos === 0) {
      A.zeige.frage('Mini-Dialog', lek.titel, '');
      await k.sag(`Mini-Dialog: ${satzEnde(lek.titel).replace(/\?$/, '.')} Ich bin ${andere.map(rolle).join(' und ')}, du bist ${rolle(du)}. Ich sage dir auf Deutsch, was du sagen sollst.`, 'de');
    }
    for (; it.pos < lek.dialog.length; it.pos++) {
      const d = lek.dialog[it.pos];
      if (d.wer !== du) {
        A.zeige.frage(rolle(d.wer).replace(/^(der|die|ein|eine) /, ''), d.es, '');
        A.zeige.info(d.de);
        zustand('spricht');
        await k.sag(esSprech(d.es), 'es');
        await k.warte(300);
        continue;
      }
      A.zeige.frage(`Du (${rolle(du)}) sagst:`, d.de);
      await k.sag(`Du sagst: ${deSprech(d.de)}`, 'de');
      if (A.hoermodus) { await hoerFrage(k, '', d.es); A.gehoert++; kopfAktualisieren(); continue; }
      let b = null;
      for (let n = 0; n < 3; n++) {
        const r = await k.hoere();
        if (r.art !== 'text') { b = { stufe: 'falsch', still: true }; break; }
        b = bewerte(r.alts, loesungenVon(d.es));
        if (b.stufe !== 'falsch') break;
        const cmd = befehl(r.alts);
        if (!cmd) break;
        const w = await fuehreBefehl(cmd, k);
        if (w === 'weiter') { b = null; break; }
        if (w === 'loesung') break;
        if (w === 'nochmal') { await k.sag(`Du sagst: ${deSprech(d.de)}`, 'de'); continue; }
      }
      if (!b) continue;
      zaehle(b.stufe);
      A.zeige.loesung(d.es);
      if (b.stufe === 'richtig') { signal('gut'); zustand('gut'); const [t, l] = lob(); await k.sag(t, l); }
      else {
        signal('falsch'); zustand(b.stufe === 'fast' ? 'fast' : 'falsch');
        if (b.hinweis) A.zeige.info(b.hinweis);
        await k.sag(b.stufe === 'fast' ? 'Fast! Richtig ist:' : 'Richtig ist:', 'de');
        await k.sag(esSprech(d.es), 'es', true);
        zustand('warte', 'Sprich nach …');
        await k.warte(nachsprechZeit(d.es));
      }
    }
    await k.sag('Dialog geschafft!', 'de');
  }

  function merke(id) { A.zuletzt.push(id); if (A.zuletzt.length > 8) A.zuletzt.shift(); }

  // ---------- Hauptschleife ----------
  async function lauf(gen, ersterStart) {
    const k = kontext(gen);
    try {
      if (ersterStart) {
        const fae = A.faellig.length;
        await k.sag(A.hoermodus
          ? `¡Hola! Auto-Modus, Hör-Modus. Ich frage dich auf Deutsch, du antwortest laut in der Pause, dann sage ich die Lösung.${fae ? ` Heute sind ${fae} Wiederholungen dran.` : ''}`
          : `¡Hola! Auto-Modus. Ich frage auf Deutsch, du antwortest laut auf Spanisch. Wenn du willst, sag: nochmal, weiß nicht, langsamer, Pause oder Stopp.${fae ? ` Heute sind ${fae} Wiederholungen dran.` : ''}`, 'de');
        await k.sag('¡Vamos!', 'es');
      } else {
        await k.sag('Weiter geht’s.', 'de');
      }
      for (;;) {
        k.pruef();
        if (A.dauerMs && aktivMs() >= A.dauerMs) { await abschliessen(k, 'zeit'); return; }
        if (aktivMs() - A.letzteZusammenfassung >= 10 * 60000) {
          A.letzteZusammenfassung = aktivMs();
          const min = Math.round(aktivMs() / 60000);
          await k.sag(A.hoermodus ? `Zwischenstand: ${minuten(min)}, ${A.gehoert} Wörter und Sätze geübt. Weiter so!`
            : `Zwischenstand nach ${minuten(min)}: Du hast ${A.richtig} von ${A.gesamt} richtig.${A.fast ? (A.fast === 1 ? ' Eine Antwort war fast richtig.' : ` ${A.fast} waren fast richtig.`) : ''}`, 'de');
        }
        const it = A.aktuell || (A.aktuell = naechstesItem());
        if (!it) { await k.sag('Für heute ist alles geübt.', 'de'); await abschliessen(k, 'leer'); return; }
        try {
          if (it.typ === 'frage') await itemFrage(it, k);
          else if (it.typ === 'neu') await itemNeu(it, k);
          else if (it.typ === 'hoeren') await itemHoeren(it, k);
          else if (it.typ === 'dialog') await itemDialog(it, k);
        } catch (e) {
          if (e?.wechsel) { kopfAktualisieren(); continue; } // gleiches Item im Hör-Modus wiederholen
          throw e;
        }
        A.aktuell = null;
        A.seitDialog = it.typ === 'dialog' ? 0 : A.seitDialog + 1;
        A.zeige.info('');
        await k.warte(450);
      }
    } catch (e) {
      if (e === ABBRUCH) return;
      console.error('auto:', e);
      toast('Im Auto-Modus ist etwas schiefgelaufen – ich mache weiter.');
      if (A && gen === A.gen && !A.fertig) { A.aktuell = null; setTimeout(() => { if (A && gen === A.gen && !A.pausiert) lauf(neueGen(), false); }, 1200); }
    }
  }

  async function abschliessen(k, grund) {
    const min = Math.max(1, Math.round(aktivMs() / 60000));
    const text = A.hoermodus
      ? `Geschafft! ${minuten(min)} Spanisch, ${A.gehoert} Wörter und Sätze geübt${A.neu ? `, ${A.neu} davon neu` : ''}. ¡Hasta luego!`
      : `${grund === 'zeit' ? 'Die Zeit ist um. ' : ''}Geschafft! ${minuten(min)} Spanisch. Du hast ${A.richtig} von ${A.gesamt} richtig${A.neu ? ` und ${A.neu} neue Wörter und Sätze gelernt` : ''}. ¡Hasta luego!`;
    zeigeBilanz();
    signal('fertig');
    await k.sag(text, 'de');
    freigeben();
  }

  function zeigeBilanz() {
    if (!A) return;
    A.aktivMs = aktivMs(); A.laufStart = 0;
    A.fertig = true;
    allesStoppen();
    const el = overlay()._el;
    zustand('fertig', 'Fertig');
    const min = Math.max(1, Math.round(A.aktivMs / 60000));
    el.kicker.textContent = '¡Hasta luego!';
    el.haupt.textContent = A.hoermodus ? `${A.gehoert} geübt` : `${A.richtig} von ${A.gesamt} richtig`;
    el.loesung.textContent = '';
    el.pause.hidden = true;
    el.stopp.textContent = 'Schließen';
    if (A.gesamt + A.gehoert + A.neu > 0) { P().stats.autoFahrten = (P().stats.autoFahrten || 0) + 1; api.tagGeschafft(); api.pruefeErfolge(); }
    api.speichern(); api.flush?.();
    kopfAktualisieren();
    const serie = api.serieAktuell();
    el.info.textContent = `${minuten(min)} gelernt${A.fast ? ` · ${A.fast} fast richtig` : ''}${A.neu ? ` · ${A.neu} neu` : ''} · Serie: ${serie} ${serie === 1 ? 'Tag' : 'Tage'}`;
  }

  function freigeben() {
    try { A?.lock?.release?.(); } catch { /* egal */ }
    if (A) A.lock = null;
    clearInterval(A?.uhr);
  }

  // ---------- Steuerung ----------
  async function starten() {
    // im Klick: Sprachausgabe und Ton entsperren (iOS braucht dafür eine Berührung)
    if (TTS) { try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch { /* egal */ } }
    try { ctxAudio = ctxAudio || new (window.AudioContext || window.webkitAudioContext)(); ctxAudio.resume?.(); } catch { ctxAudio = null; }
    const e = E();
    const hoer = e.modus === 'hoeren' || !sprechenMoeglich();
    A = {
      gen: 0, abbruch: null, abbruchRes: null, fertig: false, pausiert: false, versteckt: false,
      hoermodus: hoer, tempo: e.tempo, engine: 'system', tts: null,
      dauerMs: e.dauer ? e.dauer * 60000 : 0, aktivMs: 0, laufStart: Date.now(), letzteZusammenfassung: 0,
      richtig: 0, fast: 0, falsch: 0, gesamt: 0, gehoert: 0, neu: 0, bloecke: 0, runden: 0, seitDialog: 8, netzFehler: 0, andereFehler: 0,
      plan: [], aktuell: null, gefragt: new Set(), reserviert: new Set(), dialoge: new Set(), zuletzt: [],
      faellig: api.faellige().filter(id => passt(KARTEN.get(id))),
      gelernt: () => api.gelernteKarten().filter(id => passt(KARTEN.get(id))),
      lock: null, lockFehlt: false, recAbbruch: null, letztesLob: '',
    };
    if (e.modus !== 'hoeren' && hoer) toast('Spracherkennung nicht verfügbar – es läuft der Hör-Modus.');
    const o = overlay();
    o.hidden = false;
    o._el.pause.hidden = false;
    o._el.stopp.textContent = 'Stopp';
    document.body.classList.add('in-auto');
    A.zeige = anzeigeFuer();
    A.zeige.frage('Auto-Modus', '¡Hola!', '');
    zustand('spricht', 'Los geht’s …');
    A.uhr = setInterval(kopfAktualisieren, 1000);
    kopfAktualisieren();
    wachHalten();
    // Stimme bestimmen: Gerätestimme, außer Claude-Stimme gewählt oder keine spanische Gerätestimme da
    if (e.stimme === 'claude' || (e.stimme === 'auto' && !esStimmen().length)) {
      const t = await ladeTts();
      if (t) { A.tts = t; A.engine = 'claude'; }
      else if (e.stimme === 'claude') toast('Claude-Stimme ist hier nicht verfügbar – ich nutze die Gerätestimme.');
    }
    if (!A || A.fertig) return;
    lauf(neueGen(), true);
  }

  function pausiere(grund) {
    if (!A || A.fertig || A.pausiert) return;
    A.aktivMs = aktivMs(); A.laufStart = 0;
    A.pausiert = true;
    A.pausenGrund = grund;
    const gen = neueGen();
    allesStoppen();
    zustand('pause', grund === 'versteckt' ? 'Pausiert' : A.hoermodus || grund === 'tippen' ? 'Pause – tippe „Weiter“' : 'Pause – sag „weiter“');
    kopfAktualisieren();
    api.speichern();
    if (grund === 'stimme' && !A.hoermodus) horchePause(gen);
    else if (grund === 'stimme') sprichEinmal('Pause.', 'de');
  }
  async function horchePause(gen) {
    const k = kontext(gen);
    try {
      await k.sag('Pause. Sag „weiter“, wenn es weitergehen soll.', 'de');
      zustand('pause', 'Pause – sag „weiter“');
      for (;;) {
        const r = await k.hoere('es-ES', 15000);
        zustand('pause', 'Pause – sag „weiter“');
        if (r.art !== 'text') continue;
        const b = befehl(r.alts);
        if (b === 'weiter' || b === 'nochmal') { fortsetzen(); return; }
        if (b === 'stopp') { beenden(); return; }
      }
    } catch (e) { if (e !== ABBRUCH && !e?.wechsel) console.warn('auto: Pause', e); }
  }
  function fortsetzen() {
    if (!A || A.fertig || !A.pausiert) return;
    A.pausiert = false;
    A.laufStart = Date.now();
    wachHalten();
    kopfAktualisieren();
    lauf(neueGen(), false);
  }
  function beenden() {
    if (!A || A.fertig) { schliessen(); return; }
    const gen = neueGen();
    allesStoppen();
    zeigeBilanz();
    const min = Math.max(1, Math.round(A.aktivMs / 60000));
    const k = kontext(gen);
    signal('fertig');
    k.sag(A.hoermodus ? `Okay, Schluss für heute. ${minuten(min)}, ${A.gehoert} Wörter und Sätze geübt. ¡Hasta luego!`
      : `Okay, Schluss. ${minuten(min)} Spanisch, ${A.richtig} von ${A.gesamt} richtig. ¡Hasta luego!`, 'de').catch(() => {}).finally(freigeben);
  }
  function schliessen() {
    if (A && !A.fertig) { beenden(); }
    if (A) { neueGen(); allesStoppen(); freigeben(); }
    A = null;
    if (ov) ov.hidden = true;
    document.body.classList.remove('in-auto');
    api.speichern();
    api.zeichne();
  }

  document.addEventListener('visibilitychange', () => {
    if (!A || A.fertig) return;
    if (document.hidden) { if (!A.pausiert) { pausiere('versteckt'); A.versteckt = true; } }
    else if (A.versteckt) { A.versteckt = false; setTimeout(() => { if (A && A.pausiert && !document.hidden) fortsetzen(); }, 500); }
    else wachHalten();
  });
  addEventListener('keydown', (e) => {
    if (!A || ov?.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (A.fertig) schliessen(); else beenden(); }
    else if (e.key === ' ' && !A.fertig) { e.preventDefault(); if (A.pausiert) fortsetzen(); else pausiere('tippen'); }
  }, true);

  // ---------- Startseite des Auto-Modus ----------
  function claudePrompt() {
    const fae = api.faellige().map(id => KARTEN.get(id)).filter(Boolean);
    const lek = LEKTIONEN.find(l => !api.erledigt(l.id)) || LEKTIONEN[LEKTIONEN.length - 1];
    const aktuell = kartenVon(lek.id);
    const schwach = api.gelernteKarten().map(id => KARTEN.get(id)).filter(Boolean).sort((a, b) => (P().karten[a.id][0] - P().karten[b.id][0]));
    const liste = [...new Map([...fae.slice(0, 25), ...aktuell, ...schwach].map(k => [k.id, k])).values()].slice(0, 40);
    return [
      'Du bist mein Spanischlehrer im Auto. Ich fahre gerade und kann nur hören und sprechen – also keine Listen, keine Formatierung, keine langen Erklärungen.',
      'So läuft es: Du sagst mir ein deutsches Wort oder einen deutschen Satz, ich übersetze laut ins Spanische. Du reagierst kurz auf meine Antwort: kurzes Lob, wenn es stimmt. Wenn nicht, sag freundlich die richtige Lösung langsam und lass sie mich einmal nachsprechen. Dann kommt die nächste Frage.',
      'Regeln: kurze Sätze, immer nur eine Frage auf einmal, warte auf meine Antwort, Fehler freundlich korrigieren, Aussprache-Tipps nur ganz kurz. Ich bin Anfänger (Niveau A1) – sprich Spanisch langsam und deutlich (Spanien-Spanisch). Was ich falsch hatte, fragst du ein paar Fragen später nochmal. Ab und zu machen wir einen Mini-Dialog (du bist z. B. Kellner, ich bestelle), und manchmal fragst du umgekehrt (du sagst Spanisch, ich übersetze ins Deutsche).',
      'Wenn ich „Pause“ sage, wartest du. Bei „Stopp“ gibst du mir eine ganz kurze Bilanz.',
      '',
      `Aktuelle Lektion: „${lek.titel}“ (Regel: ${lek.regel.titel}).`,
      'Diese Wörter und Sätze sind gerade dran (Spanisch – Deutsch):',
      ...liste.map(k => `- ${k.es} – ${k.de}`),
      '',
      'Fang jetzt direkt mit der ersten Frage an.',
    ].join('\n');
  }
  async function kopiere(text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch {
      try {
        const ta = h('textarea', { style: 'position:fixed;top:0;left:0;opacity:0' }); ta.value = text; document.body.append(ta); ta.select();
        const ok = document.execCommand('copy'); ta.remove(); if (ok) return true;
      } catch { /* weiter unten */ }
    }
    const ta = h('textarea', { class: 'prompt-text', readonly: true, rows: '10' }); ta.value = text;
    const m = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' },
      h('div', { class: 'modal-karte' }, h('p', {}, 'Kopieren ging hier nicht automatisch. Markiere den Text und kopiere ihn:'), ta,
        h('div', { class: 'modal-knoepfe' }, h('button', { class: 'btn haupt', type: 'button', onclick: () => m.remove() }, 'Schließen'))));
    document.body.append(m);
    ta.focus(); ta.select();
    return false;
  }

  function segment(titel, key, optionen, nachher) {
    const e = E();
    return h('div', { class: 'auto-einst' }, h('span', { class: 'auto-einst-titel' }, titel),
      h('div', { class: 'segment' }, optionen.map(([wert, text]) => h('button', { type: 'button', 'aria-pressed': String(e[key] === wert), onclick: () => { setzeE(key, wert); nachher?.(wert); api.zeichne(); } }, text))));
  }
  function erkennungsBox() {
    const iosTipp = IOS ? ' Auf dem iPhone: Öffne die Seite direkt in Safari (in eingebetteten Ansichten wie der Claude-App fehlt die Spracherkennung oft) – oder nutze den Hör-Modus bzw. unten „Mit Claude im Sprachmodus üben“.' : ' Am besten in Chrome oder Safari öffnen – oder den Hör-Modus nutzen.';
    let art, text;
    if (!SR) { art = 'hoer'; text = 'Nur Hör-Modus: Dieser Browser kann keine Sprache erkennen.' + iosTipp; }
    else if (erk.status === 'gesperrt') { art = 'hoer'; text = `Nur Hör-Modus: ${erk.grund || 'Mikrofon nicht verfügbar.'}${IOS ? ' Erlaube in Safari das Mikrofon (aA-Menü → Website-Einstellungen) oder nutze den Hör-Modus.' : ' Erlaube das Mikrofon in den Browser-Einstellungen oder nutze den Hör-Modus.'}`; }
    else if (erk.status === 'ok') { art = 'sprech'; text = 'Sprechen-Modus möglich: Mikrofon und Spracherkennung funktionieren.'; }
    else { art = 'sprech offen'; text = 'Sprechen-Modus wahrscheinlich möglich – teste kurz das Mikrofon (sag „hola“).'; }
    return h('div', { class: 'auto-erk ' + art },
      h('span', { class: 'auto-erk-ic', html: art.startsWith('sprech') ? MIC : OHR }),
      h('div', {}, h('b', {}, art.startsWith('sprech') ? 'Sprechen-Modus' : 'Hör-Modus'), h('p', {}, text), erk.test ? h('p', { class: 'auto-test' }, erk.test) : null));
  }
  async function mikroTest(knopf) {
    if (!SR) return;
    knopf.disabled = true; knopf.textContent = 'Sag jetzt „hola“ …';
    try { ctxAudio = ctxAudio || new (window.AudioContext || window.webkitAudioContext)(); } catch { /* egal */ }
    const r = await hoereRoh('es-ES', 7000);
    if (r.art === 'text') {
      erk.status = 'ok';
      erk.test = /ola|hola/.test(norm(r.alts.join(' '))) ? `Erkannt: „${r.alts[0]}“ – perfekt!` : `Erkannt: „${r.alts[0]}“ – das Mikrofon funktioniert.`;
    } else if (r.art === 'still') { erk.test = 'Ich habe nichts gehört. Sprich etwas lauter und teste nochmal.'; }
    else if (['not-allowed', 'service-not-allowed'].includes(r.code)) { erk.status = 'gesperrt'; erk.grund = 'Der Mikrofon-Zugriff wurde nicht erlaubt.'; erk.test = ''; }
    else if (r.code === 'audio-capture') { erk.status = 'gesperrt'; erk.grund = 'Kein Mikrofon gefunden.'; erk.test = ''; }
    else if (r.code === 'network') { erk.test = 'Die Spracherkennung braucht eine Internetverbindung – gerade nicht erreichbar.'; }
    else erk.test = `Das hat nicht geklappt (${r.code}). Nochmal versuchen?`;
    if (erk.status === 'gesperrt' && E().modus === 'sprechen') setzeE('modus', 'hoeren');
    api.zeichne();
  }
  async function tonTest() {
    try { if (TTS) speechSynthesis.cancel(); } catch { /* egal */ }
    const e = E();
    let engine = 'system';
    if (e.stimme === 'claude' || (e.stimme === 'auto' && !esStimmen().length)) engine = (await ladeTts()) ? 'claude' : 'system';
    await sprichEinmal('Hallo! So klinge ich auf Deutsch.', 'de', false, e.tempo, engine);
    await sprichEinmal('¡Hola! Y así hablo en español.', 'es', false, e.tempo, engine);
  }

  function zeigeSeite(main) {
    const e = E();
    const fae = api.faellige().filter(id => passt(KARTEN.get(id))).length;
    const neuLek = LEKTIONEN.find(l => kartenVon(l.id).some(k => !P().karten[k.id]));
    const hoer = e.modus === 'hoeren' || !sprechenMoeglich();
    const tests = h('div', { class: 'auto-tests' },
      SR ? h('button', { class: 'btn leise', type: 'button', onclick: (ev) => mikroTest(ev.currentTarget) }, h('span', { class: 'ic', html: MIC }), ' Mikrofon testen') : null,
      h('button', { class: 'btn leise', type: 'button', onclick: tonTest }, h('span', { class: 'ic', html: OHR }), ' Ton testen'));
    const claudeKnopf = h('button', { class: 'btn ' + (IOS ? 'haupt' : 'leise') + ' breit', type: 'button', onclick: async () => { if (await kopiere(claudePrompt())) toast('Prompt kopiert – jetzt in der Claude-App einfügen.'); } }, 'Mit Claude im Sprachmodus üben');
    const esL = esStimmen(), deL = deStimmen();
    add(main,
      h('div', { class: 'auto-titel' }, h('span', { class: 'auto-titel-ic', html: CAR }), h('div', {}, h('h1', { class: 'seiten-titel' }, 'Auto-Modus'), h('p', { class: 'seiten-text' }, 'Freihändig lernen: Ich sage dir etwas auf Deutsch, du antwortest laut auf Spanisch – und ich reagiere auf deine Antwort.'))),
      h('div', { class: 'auto-hinweis' }, h('b', {}, 'Vor der Fahrt starten'), h('p', {}, 'Handy in die Halterung, Bildschirm bleibt an, App im Vordergrund lassen – vor der Fahrt starten. Während der Fahrt nichts antippen: alles läuft per Stimme.'),
        IOS && !('wakeLock' in navigator) ? h('p', {}, 'Tipp fürs iPhone: Stell für die Fahrt Einstellungen → Anzeige & Helligkeit → Automatische Sperre auf „Nie“.') : null),
      h('section', { class: 'karte-block' },
        erkennungsBox(),
        h('button', { class: 'auto-los', type: 'button', onclick: starten },
          h('span', { class: 'auto-los-ic', html: CAR }),
          h('span', {}, h('b', {}, 'Start'), h('small', {}, `${hoer ? 'Hör-Modus' : 'Sprechen-Modus'} · ${e.dauer ? e.dauer + ' Min.' : 'unbegrenzt'} · ${fae ? `${fae} fällig` : 'nichts fällig'}${neuLek ? ` · neu: ${neuLek.titel}` : ''}`))),
        tests),
      h('section', { class: 'karte-block' + (IOS ? ' auto-claude-ios' : '') },
        h('h2', {}, 'Mit Claude im Sprachmodus üben'),
        h('p', { class: 'tipp' }, IOS ? 'Auf dem iPhone der zuverlässigste freihändige Weg: Claude führt ein echtes Gespräch mit dir und kennt deine aktuellen Wörter.' : 'Alternative: Claude fragt dich im Sprachmodus der Claude-App ab – mit deinen fälligen Wörtern und der aktuellen Lektion.'),
        h('ol', { class: 'auto-schritte' }, h('li', {}, 'Knopf antippen – der Prompt wird kopiert.'), h('li', {}, 'Claude-App öffnen → neuer Chat.'), h('li', {}, 'Einfügen und senden.'), h('li', {}, 'Sprachmodus-Knopf antippen und losfahren.')),
        claudeKnopf),
      h('section', { class: 'karte-block' },
        h('h2', {}, 'Einstellungen'),
        segment('Modus', 'modus', [['sprechen', 'Sprechen'], ['hoeren', 'Nur hören']]),
        segment('Dauer', 'dauer', [[20, '20 Min.'], [40, '40 Min.'], [0, 'unbegrenzt']]),
        segment('Antwortzeit', 'antwort', [[5, '5 s'], [7, '7 s'], [10, '10 s'], [15, '15 s']]),
        segment('Sprechtempo', 'tempo', [[0.8, 'langsam'], [1, 'normal'], [1.15, 'schnell']]),
        segment('Richtung', 'richtung', [['de-es', 'Deutsch → Spanisch'], ['gemischt', 'gemischt']]),
        segment('Inhalt', 'inhalt', [['woerter', 'Wörter'], ['saetze', 'Sätze'], ['gemischt', 'gemischt']]),
        segment('Stimme', 'stimme', [['auto', 'automatisch'], ['system', 'Gerät'], ['claude', 'Claude-Stimme']], (w) => { if (w === 'claude') ladeTts().then(t => { if (!t) { toast('Claude-Stimme ist hier nicht verfügbar – es bleibt bei der Gerätestimme.'); setzeE('stimme', 'auto'); api.zeichne(); } }); }),
        esL.length > 1 ? h('label', { class: 'feld' }, 'Spanische Stimme', h('select', { onchange: (ev) => { P().einst.stimme = ev.target.value; api.speichern(); sprichEinmal('¡Hola! ¿Qué tal?', 'es', false, E().tempo, 'system'); } },
          h('option', { value: '' }, 'automatisch (Spanien bevorzugt)'), esL.map(v => h('option', { value: v.name, selected: P().einst.stimme === v.name }, `${v.name} (${v.lang})`)))) : null,
        deL.length > 1 ? h('label', { class: 'feld' }, 'Deutsche Stimme', h('select', { onchange: (ev) => { setzeE('stimmeDe', ev.target.value); sprichEinmal('Hallo, wie geht’s?', 'de', false, E().tempo, 'system'); } },
          h('option', { value: '' }, 'automatisch'), deL.map(v => h('option', { value: v.name, selected: e.stimmeDe === v.name }, `${v.name} (${v.lang})`)))) : null,
        h('p', { class: 'tipp' }, TTS ? `Gerätestimmen: ${esL.length ? 'Spanisch ✓' : 'keine spanische'} · ${deL.length ? 'Deutsch ✓' : 'keine deutsche'}. „Automatisch“ nimmt die Gerätestimme und nur ohne spanische Stimme die Claude-Stimme.` : 'Dieser Browser kann nicht vorlesen – versuch die Claude-Stimme.')),
      h('section', { class: 'karte-block' },
        h('h2', {}, 'Mit der Stimme steuern'),
        h('ul', { class: 'auto-befehle' },
          h('li', {}, h('b', {}, '„nochmal“ / „otra vez“'), ' Frage wiederholen'),
          h('li', {}, h('b', {}, '„weiß nicht“ / „no sé“'), ' Lösung hören'),
          h('li', {}, h('b', {}, '„langsamer“ / „más despacio“'), ' langsamer sprechen'),
          h('li', {}, h('b', {}, '„Pause“ / „pausa“'), ' anhalten – „weiter“ / „sigue“ macht weiter'),
          h('li', {}, h('b', {}, '„Stopp“ / „para“'), ' beenden mit Bilanz')),
        h('p', { class: 'tipp' }, 'Ablauf: Wiederholungen zuerst, dann neue Wörter der aktuellen Lektion (erst vorsprechen, dann abfragen), Mini-Dialoge und ab und zu Hörverstehen. Alle 10 Minuten gibt es einen Zwischenstand. Die Fahrzeit zählt als Lernzeit.')),
    );
  }

  function aktionKarte(onclick) {
    return h('button', { class: 'aktion auto-aktion', type: 'button', onclick },
      h('span', { class: 'a-icon blau', html: CAR }),
      h('span', { class: 'a-text' }, h('b', {}, 'Auto-Modus'), h('small', {}, 'Freihändig beim Fahren – hören und laut antworten')));
  }

  if (window.__AUTO_TEST__) window.__auto = { zustand: () => A, erk, bewerte, befehl, erwartet: () => {
    const it = A?.aktuell; if (!it) return '';
    if (it.typ === 'dialog') return it.lek.dialog[it.pos]?.es || '';
    const k = KARTEN.get(it.id); return it.typ === 'hoeren' ? deAlternativen(k.de)[0] : k.es.split(' / ')[0];
  } };

  return { zeigeSeite, aktionKarte, laeuft, zaehlt, CAR };
}
