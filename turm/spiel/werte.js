// Grenzwacht – Spielwerte der Demo. EINZIGE Stelle für Zahlen der Spielregeln: hier ändern, sonst nirgends.
// Nach jeder Änderung prüfen:  node turm/spiel/simuliere.mjs   (spielt je Spielweise 300 Partien durch)
//
// Einheiten: 1 Einheit = 2 m · Zeiten in Sekunden bei Tempo 1 · tempo in Einheiten/s · reichweite waagerecht in Einheiten.
// Keine Importe, kein Browser.

export const SPEICHER_SCHLUESSEL = 'grenzwacht-demo';   // Schlüssel im Speicher des Browsers (KERN baut damit das speicher-Objekt)
export const SPEICHER_VERSION = 1;                      // erhöhen, wenn alte Spielstände nicht mehr passen: sie führen dann zum Neubeginn

export const WERTE = {
  stand: '1',                         // steht in der Statistik, damit man Spieltests verschiedener Fassungen auseinanderhält

  start: { gold: 40, schuetze: 0 },   // schuetze: Platz (0 = P1), der zu Beginn mit Grad 1 besetzt ist

  // ---------- Schützen: neun Grade, je drei bilden eine sichtbare Stufe ----------
  // schaden je Pfeil · takt = Sekunden je Schuss (der Schuss-Clip dauert 2,8 s, geprüft bis 1,35-faches Tempo: nicht unter 2,08)
  // krit = Wahrscheinlichkeit · kosten = Preis für den Schritt AUF diesen Grad (je Grad etwa × 1,35)
  grade: [
    { grad: 1, stufe: 1, schaden: 30, takt: 3.0, reichweite: 7.0, krit: 0.05, kosten: 0 },
    { grad: 2, stufe: 1, schaden: 37, takt: 2.9, reichweite: 7.2, krit: 0.05, kosten: 25 },
    { grad: 3, stufe: 1, schaden: 45, takt: 2.8, reichweite: 7.4, krit: 0.05, kosten: 34 },
    { grad: 4, stufe: 2, schaden: 58, takt: 2.6, reichweite: 8.0, krit: 0.10, kosten: 46 },
    { grad: 5, stufe: 2, schaden: 70, takt: 2.5, reichweite: 8.2, krit: 0.10, kosten: 62 },
    { grad: 6, stufe: 2, schaden: 84, takt: 2.4, reichweite: 8.4, krit: 0.10, kosten: 84 },
    { grad: 7, stufe: 3, schaden: 106, takt: 2.25, reichweite: 9.0, krit: 0.15, kosten: 113 },
    { grad: 8, stufe: 3, schaden: 128, takt: 2.2, reichweite: 9.2, krit: 0.15, kosten: 152 },
    { grad: 9, stufe: 3, schaden: 155, takt: 2.1, reichweite: 9.5, krit: 0.20, kosten: 206 },
  ],
  kritFaktor: 2,
  stufenNamen: ['Wache', 'Grenzwächter', 'Hauptmann'],

  // Preis für einen neuen Schützen, nach Anzahl der schon vorhandenen (Index 1 = zweiter Schütze …)
  platzPreis: [30, 40, 60, 90],

  // Eigenheit je Platz. Gleicht aus, dass die Plätze verschieden viel Weg sehen (Tabelle: node simuliere.mjs plaetze).
  plaetze: [
    { name: 'Torwacht', reichweite: 0, schaden: 1, hinweis: 'Deckt das Tor von Anfang an.' },
    { name: 'Kehre', reichweite: 0.5, schaden: 1, hinweis: 'Sieht den Weg gleich zweimal.' },
    { name: 'Hang', reichweite: 0.5, schaden: 1.1, hinweis: 'Trifft die Gegner als Erster, mit etwas mehr Schaden.' },
    { name: 'Ostfels', reichweite: 1.2, schaden: 1, hinweis: 'Weite Sicht: mehr Reichweite als die anderen.' },
  ],

  zielwahl: { erster: 'Erster', staerkster: 'Stärkster', schwaechster: 'Schwächster', naechster: 'Nächster' },
  zielwahlStart: 'erster',

  // ---------- Gegner ----------
  // leben = Vielfaches von basisLeben · tor = Schaden je Schlag am Tor (ein Schlag dauert etwa 1,3 s) · gold = Vielfaches von basisGold
  basisLeben: 40,                     // Leben eines Spähers in Welle 1 (ein Schütze Grad 1 braucht zwei Treffer)
  lebenWachstum: 1.205,                 // je Welle. Empfindlichster Regler: 0,01 mehr oder weniger verschiebt die Siege um rund 30 Prozentpunkte
  basisGold: 4,
  goldWachstum: 1.1,                  // je Welle. So erreicht bis Welle 10 mindestens ein Schütze Grad 7 (Stufe III)
  hoechstensGleichzeitig: 20,
  gegner: {
    spaeher: { name: 'Späher', mehrzahl: 'Späher', leben: 1, tempo: 1.7, groesse: 1, tor: 5, gold: 1, abstand: 0.8, hinweis: 'Ausgeglichen und meist im Trupp.' },
    laeufer: { name: 'Läufer', mehrzahl: 'Läufer', leben: 0.7, tempo: 2.4, groesse: 0.88, tor: 3, gold: 0.7, abstand: 0.6, hinweis: 'Schnell, hält aber wenig aus.' },
    brocken: { name: 'Brocken', mehrzahl: 'Brocken', leben: 3, tempo: 1.35, groesse: 1.18, tor: 12, gold: 2.5, abstand: 1.4, hinweis: 'Langsam und zäh, schlägt hart zu.' },
    elite: { name: 'Vorkämpfer', mehrzahl: 'Vorkämpfer', leben: 5, tempo: 1.45, groesse: 1.25, tor: 16, gold: 8, abstand: 1.6, bruellt: true, hinweis: 'Führt den Trupp an. Ziel „Stärkster“ hilft.' },
    anfuehrer: { name: 'Anführer', mehrzahl: 'Anführer', leben: 10, tempo: 1.35, groesse: 1.4, tor: 30, gold: 20, abstand: 2, bruellt: true, boss: true, hinweis: 'Der Kopf des Angriffs. Heb dir den Pfeilhagel auf.' },
  },
  streuung: { tempo: 0.07, groesse: 0.04, quer: 0.6 },     // ± Anteil bei Tempo und Größe, größter Versatz neben der Wegmitte

  // ---------- Wellen ----------
  // Jede Welle zeigt etwas Neues, danach folgt eine zum Festigen. trupps: { nach: Sekunden seit dem letzten Gegner davor, gegner in Reihenfolge }
  wellen: [
    { titel: 'Die ersten Späher', trupps: [{ nach: 0, gegner: { spaeher: 1 } }, { nach: 6, gegner: { spaeher: 1 } }, { nach: 7, gegner: { spaeher: 2 } }, { nach: 8, gegner: { spaeher: 2 } }] },
    { titel: 'Sie kommen wieder', trupps: [{ nach: 0, gegner: { spaeher: 2 } }, { nach: 7, gegner: { spaeher: 2 } }, { nach: 7, gegner: { spaeher: 3 } }] },
    { titel: 'Schnelle Füße', trupps: [{ nach: 0, gegner: { laeufer: 2 } }, { nach: 6, gegner: { spaeher: 3 } }, { nach: 7, gegner: { laeufer: 3 } }] },
    { titel: 'Dicht gedrängt', trupps: [{ nach: 0, gegner: { spaeher: 5 } }, { nach: 9, gegner: { spaeher: 5 } }] },
    { titel: 'Der Vorkämpfer', trupps: [{ nach: 0, gegner: { spaeher: 4 } }, { nach: 6, gegner: { elite: 1, spaeher: 4 } }, { nach: 6, gegner: { laeufer: 3 } }] },
    { titel: 'Schwere Schritte', trupps: [{ nach: 0, gegner: { brocken: 2 } }, { nach: 6, gegner: { spaeher: 5 } }, { nach: 6, gegner: { brocken: 1, spaeher: 4 } }] },
    { titel: 'Sturmlauf', trupps: [{ nach: 0, gegner: { laeufer: 6 } }, { nach: 5, gegner: { spaeher: 4 } }, { nach: 4, gegner: { laeufer: 7 } }] },
    { titel: 'Keil', trupps: [{ nach: 0, gegner: { brocken: 2, spaeher: 5 } }, { nach: 6, gegner: { brocken: 2, laeufer: 6 } }] },
    { titel: 'Vor dem Sturm', trupps: [{ nach: 0, gegner: { laeufer: 5 } }, { nach: 4, gegner: { brocken: 3, spaeher: 4 } }, { nach: 5, gegner: { brocken: 1, spaeher: 5 } }] },
    { titel: 'Der Anführer', trupps: [{ nach: 0, gegner: { spaeher: 5 } }, { nach: 6, gegner: { brocken: 2, laeufer: 4 } }, { nach: 7, gegner: { anfuehrer: 1, spaeher: 4 } }, { nach: 6, gegner: { laeufer: 3 } }] },
  ],
  siegWelle: 10,
  // Endlos: die Wellen 6–10 wiederholen sich, mit mehr Gegnern je Runde und stärkerem Wachstum
  endlos: { abWelle: 6, mehrJeRunde: 0.25, hoechstens: 40, lebenWachstum: 1.15 },

  // ---------- Gold ----------
  wellenBonus: { basis: 12, jeWelle: 4 },
  zins: { satz: 0.08, hoechstens: 12 },                     // auf ungenutztes Gold am Ende der Welle
  frueh: { goldJeSekunde: 0.5 },                            // „Früher rufen“: Bonus je gesparter Sekunde

  // ---------- Ablauf ----------
  pause: { dauer: 20, automatikNach: 3 },                   // automatikNach: Vorlauf, wenn die Automatik während des Wartens eingeschaltet wird
  rueckfall: { wellen: 3 },                                 // nach einer Niederlage so viele Wellen zurück, Gold und Ausbau bleiben
  festgefahren: 60,                                         // so lange ohne Treffer und Torschlag, obwohl alle da sind: Welle wird beendet

  // ---------- Tor ----------
  tor: { leben: 1000, reparaturJeWelle: 0.03 },              // Anteil, der nach jeder überstandenen Welle ausgebessert wird

  // ---------- Pfeilhagel ----------
  // dauer = Abklingzeit · schaden je Pfeil (jeder Gegner im Kreis bekommt etwa vier) · wachstum je Welle
  // nachWelleBereit: zu Beginn jeder Welle voll geladen, sonst würde Herumwarten in der Pause belohnt
  hagel: { dauer: 30, startRest: 0, nachWelleBereit: true, radius: 1.5, anzahl: 44, regen: 1.5, schaden: 10, wachstum: 1.15 },
};

export default WERTE;
