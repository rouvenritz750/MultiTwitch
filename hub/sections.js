// Rubriken der Kommandozentrale (Startseite index.html).
// Neue Rubrik: einen Eintrag in SECTIONS ergänzen – sie erscheint automatisch als Desktop-Symbol,
// im Startmenü und in der Taskleiste.
//
// Felder einer Rubrik:
//   id     eindeutiger Kurzname (auch für #hash-Links: index.html#spiele)
//   title  Anzeigename
//   icon   Symbolname aus hub/icons.js (z. B. gamepad, flask, cube, printer, ship, folder, tool, chart, book,
//          music, camera, globe, map, terminal, star, radar, anchor, tv); unbekannte Namen → allgemeines Symbol
//   color  Akzentfarbe der Rubrik
//   info   ein Satz, was man dort findet
//   items  Ordner-Rubrik: Liste von Einträgen (gleiche Felder + href + open)
//   href   App-Rubrik ohne items: Seite, die direkt geöffnet wird
//   open   'page'   = ganze Seite öffnen (Spiele, 3D-Räume)
//          'window' = im Fenster der Kommandozentrale (iframe), mit Knopf für Vollbild
//          Achtung: Seiten mit Online-Speicher oder Internet-Suche (claude.use) brauchen 'page' –
//          im Fenster (iframe) stehen diese Funktionen nicht zur Verfügung.
export const SECTIONS = [
  {
    id: 'spiele', title: 'Spiele', icon: 'gamepad', color: '#ffb23e',
    info: 'Alle Spiele. Hier kommen später weitere dazu.',
    items: [
      { id: 'piraten', title: 'Piraten-Imperium', icon: 'ship', color: '#ffb23e', href: 'piraten/index.html', open: 'page',
        info: 'Survival-Abenteuer auf der Pirateninsel: sammeln, Werkzeuge bauen, Dorf aufbauen, gegen die Kronmarine bestehen.' },
      { id: 'maeh', title: 'Mäh-Imperium', icon: 'star', color: '#9cc95a', href: 'maeh/index.html', open: 'page', // ganze Seite: Spielstand im Online-Speicher
        info: 'Gemütliches Mäh-Spiel: Gras pflücken und mähen, Schafe halten, Kundenaufträge und neue Gebiete.' },
      { id: 'snake', title: 'Snake', icon: 'snake', color: '#5ee08a', href: 'snake/index.html', open: 'page',
        info: 'Klassisches Schlangenspiel fürs Handy: durch Wischen lenken, Kristalle und Sterne fressen, Rekorde je Tempo.' },
      { id: 'schach', title: 'Schach', icon: 'chess', color: '#e8d9b5', href: 'schach/index.html', open: 'page',
        info: 'Schach gegen drei Computergegner mit ca. 800, 1000 und 1200 Elo – mit Statistik und eigener Elo-Zahl.' },
      { id: 'turm', title: 'Grenzwacht', icon: 'tower', color: '#f3a63b', href: 'turm/index.html', open: 'page',
        info: 'Turmverteidigung in 3D (Demo): Bogenschützen halten einen Gebirgspass gegen zehn Wellen Orks – anwerben, ausbauen, Pfeilhagel rufen.' },
    ],
  },
  {
    id: 'test', title: 'Testbereich', icon: 'flask', color: '#3ee0c1',
    info: 'Labor für 3D-Modelle, Physik und Experimente.',
    items: [
      { id: 'testraum', title: '3D-Testraum', icon: 'cube', color: '#3ee0c1', href: 'testraum/index.html', open: 'page',
        info: 'Alle Modelle der Projekte einzeln ansehen, frei drehen und in der Prüfliste bestätigen oder ablehnen.' },
    ],
  },
  {
    id: 'druck', title: '3D-Druck', icon: 'printer', color: '#9d7cff', href: 'druck/index.html', open: 'page', // ganze Seite: nur dort gibt es den Online-Speicher für Aufträge an Claude
    info: 'Druckprojekte mit allen Dateien und einer 3D-Ansicht jedes Teils.',
  },
  {
    id: 'medien', title: 'Serien & Filme', icon: 'tv', color: '#ff5d8f', href: 'medien/index.html', open: 'page', // ganze Seite: nur dort gibt es Online-Speicher und Internet-Suche
    info: 'Meine gesehenen Serien, Filme und Reality-Shows mit Bewertung, Notizen und wann sie wieder in Deutschland laufen.',
  },
  {
    id: 'rezepte', title: 'Rezepte', icon: 'pot', color: '#ffa36b', href: 'rezepte/index.html', open: 'page', // ganze Seite: Online-Speicher
    info: 'Meine Rezepte nach Kategorien, mit Portionen-Rechner, Kochmodus und Einkaufsliste. Rezepte einfach Claude schicken.',
  },
  {
    id: 'spanisch', title: 'Spanisch lernen', icon: 'speech', color: '#ffcc33', href: 'spanisch/index.html', open: 'page', // ganze Seite: Fortschritt im Online-Speicher
    info: 'Spanisch von null an: kurze Lektionen mit Alltagssätzen, Aussprache, Grammatik einfach erklärt und Wiederholung.',
  },
  {
    id: 'agenten', title: 'Agenten', icon: 'spark', color: '#ffd75e', href: 'agenten/index.html', open: 'page', // ganze Seite: Online-Speicher
    info: 'Alle Aufträge an die Rubrik-Agents auf einen Blick: was wartet auf dein Go, was ist auf TEST, was ist live.',
  },
];
