// Änderungs-Manifest für die Prüfliste im Testraum.
//
// Jede Modelländerung bekommt hier einen Eintrag. Teile mit Eintrag stehen in der Prüfliste ganz oben
// mit Badge „NEU“ bzw. „GEÄNDERT“ und müssen bestätigt (✓) oder abgelehnt (✗ + Kommentar) werden.
//
// So wird eine künftige Änderung eingetragen:
//   - NEUEN Eintrag GANZ OBEN in die Liste schreiben (ältere Einträge stehen lassen, sie sind der Verlauf):
//       { id: 'p2-knoten-palme', art: 'geändert', stand: 'piraten 2.1', text: 'Palme schlanker, mehr Wedel' },
//   - id    = Exponat-ID im Testraum (shared/catalog.js: id-Feld; Piraten 2.x: siehe testraum/katalog-piraten.js,
//             z. B. p2-figur-spieler, p2-werkzeug-steinaxt, p2-knoten-palme, p2-bau-schmiede)
//   - art   = 'neu' | 'geändert'
//   - stand = Projekt + Version der Änderung, z. B. 'piraten 2.1'. Pro Teil zählt der oberste Eintrag.
//             Ein neuer stand ergibt eine neue Prüfung: das Teil erscheint wieder als ungeprüft,
//             das Urteil zum alten stand bleibt gespeichert.
//   - text  = kurz, was sich geändert hat (wird in der Prüfliste angezeigt)
//
// Die Urteile liegen in der db-Sammlung „pruefung“ (bzw. localStorage), ein Dokument je Teil und stand.
export const AENDERUNGEN = [
  // ---------- piraten 2.3: Überarbeitung nach Prüfliste ----------
  { id: 'p2-figur-krabbe', art: 'geändert', stand: 'piraten 2.3', text: 'Gelenkketten mit Kugelgelenken: Beine und Scheren ohne Lücken am Panzer, auch beim Laufen und Kneifen' },
  { id: 'p2-figur-skelett', art: 'geändert', stand: 'piraten 2.3', text: 'Klar als Pirat: Dreispitz mit Totenkopf, Augenklappe, Weste über zerrissenem Hemd, Gürtel, Holzbein, Haken, rostiger Säbel' },
  { id: 'p2-werkzeug-fackel', art: 'geändert', stand: 'piraten 2.3', text: 'Jetzt eine richtige Handlaterne: Tragebügel, Messingdach, Eisenrahmen, leuchtende Glasscheiben, Kerze mit Flamme' },
  { id: 'p2-werkzeug-steinaxt', art: 'geändert', stand: 'piraten 2.3', text: 'Steinklinge als Keil, vorne spitz zur Schneide zulaufend, mit Schnur- und Kreuzbindung' },
  { id: 'p2-werkzeug-steinhacke', art: 'geändert', stand: 'piraten 2.3', text: 'Mehr Details: lange gebogene Spitze, Lederkreuzbindung, Holzkeil, Maserung, Griffwicklung' },
  { id: 'p2-werkzeug-angel', art: 'geändert', stand: 'piraten 2.3', text: 'Deutlich kleiner; Korkgriff, Rolle mit Kurbel, Ringe, Schnur, rot-weiße Pose, Haken' },
  { id: 'p2-werkzeug-eisenaxt', art: 'geändert', stand: 'piraten 2.3', text: 'Geschwungenes, spitz zulaufendes Axtblatt mit scharfer Schneide, Horn und Bart, Metallglanz' },
  { id: 'p2-werkzeug-eisenhacke', art: 'geändert', stand: 'piraten 2.3', text: 'Mehr Details: vierkantige gebogene Spitze, Breitseite, Tülle mit Ringen, Griffwicklung' },
  { id: 'p2-werkzeug-saebel', art: 'geändert', stand: 'piraten 2.3', text: 'Echter Säbel: gebogene einschneidige Klinge mit Hohlkehle und scharfer Spitze, Korbgefäß, umwickelter Griff' },
  { id: 'p2-knoten-fisch', art: 'geändert', stand: 'piraten 2.3', text: 'Echte kleine Fische statt Dreiecke: Körper, Flossen, Gabelschwanz, Augen, Schwanzschlag' },
  { id: 'p2-bau-feuer', art: 'geändert', stand: 'piraten 2.3', text: 'Richtiges Feuer: Steinring, gekreuzte Scheite, bewegte Flammenzungen, Glut, Funken, Bratspieß' },
  { id: 'p2-bau-steinbruch', art: 'geändert', stand: 'piraten 2.3', text: 'Richtige Steine: kantige Felswand mit Bruchflächen, gesägte Quader, Geröll, Holzkran' },
  { id: 'bush', art: 'geändert', stand: 'piraten 2.3', text: 'Mehr Details: viele Laubbüschel, Zweige und Einzelblätter' },
  { id: 'flowers', art: 'geändert', stand: 'piraten 2.3', text: 'Mehr Details: Laubbusch mit rund 50 kleinen Blüten in Dolden und Knospen' },
  { id: 'grass', art: 'geändert', stand: 'piraten 2.3', text: 'Richtiges Gras: schmale gebogene Halme in mehreren Grüntönen, mit Rispen' },
  { id: 'rock', art: 'geändert', stand: 'piraten 2.3', text: 'Richtige Felsen: Bruchflächen, helle Kanten, Schichtung, Moos, Nachbarbrocken' },
  { id: 'torch', art: 'geändert', stand: 'piraten 2.3', text: 'Richtiges Feuer: bewegte Flammenzungen, Glut, Funken, gewickeltes Tuch' },
  { id: 'rowboat', art: 'geändert', stand: 'piraten 2.3', text: 'Kein Wasser mehr im Boot: Holzboden über der Wasserlinie, Planken, Spanten, Ruderbänke' },
  // ---------- piraten 2.2: schönere Natur ----------
  { id: 'p2-knoten-palme', art: 'geändert', stand: 'piraten 2.2', text: 'Kokospalme neu: gebogener Stamm mit Ringnarben, 12–14 hängende gefiederte Wedel, trockene Wedel, Kokosnüsse, Wind' },
  { id: 'p2-knoten-baum', art: 'geändert', stand: 'piraten 2.2', text: 'Laubbaum neu: Wurzelanläufe, verzweigte Äste, Schirmkrone aus Blattballen (hell oben, dunkel innen); Varianten Flammenbaum, Mango' },
  { id: 'p2-knoten-busch', art: 'geändert', stand: 'piraten 2.2', text: 'Busch neu modelliert, mit Licht und Schatten' },
  { id: 'p2-knoten-beeren', art: 'geändert', stand: 'piraten 2.2', text: 'Beerenbusch neu modelliert' },
  { id: 'p2-knoten-gras', art: 'geändert', stand: 'piraten 2.2', text: 'Hohes Gras mit Farn neu, wiegt im Wind' },
  { id: 'p2-knoten-kiesel', art: 'geändert', stand: 'piraten 2.2', text: 'Kiesel neu (facettiert)' },
  { id: 'p2-knoten-fels', art: 'geändert', stand: 'piraten 2.2', text: 'Felsen neu: Bruchflächen wie Granit/Basalt, 4 Farbtöne, Moos und Flechten oben' },
  { id: 'p2-knoten-eisen', art: 'geändert', stand: 'piraten 2.2', text: 'Eisenader neu: rostige Adern, Knollen, glänzende Kristalle' },
  { id: 'p2-knoten-gold', art: 'geändert', stand: 'piraten 2.2', text: 'Goldader neu: Quarzadern mit sechseckigen Goldkristallen' },
  // ---------- piraten 2.0: Survival-Umbau, alle Modelle neu ----------
  { id: 'p2-figur-spieler', art: 'neu', stand: 'piraten 2.0', text: 'Spielfigur Kapitän: grüner Rock, Dreispitz mit Feder, Bart, Hand für Werkzeuge' },
  { id: 'p2-figur-krabbe', art: 'neu', stand: 'piraten 2.0', text: 'Nachtgegner Riesenkrabbe mit Scheren, Beinen und Stielaugen' },
  { id: 'p2-figur-skelett', art: 'neu', stand: 'piraten 2.0', text: 'Nachtgegner Skelettpirat mit Kopftuch, rostigem Säbel, glühenden Augen' },
  { id: 'p2-werkzeug-fackel', art: 'neu', stand: 'piraten 2.0', text: 'Fackel in der Hand' },
  { id: 'p2-werkzeug-steinaxt', art: 'neu', stand: 'piraten 2.0', text: 'Steinaxt mit Seilbindung' },
  { id: 'p2-werkzeug-steinhacke', art: 'neu', stand: 'piraten 2.0', text: 'Steinhacke mit zwei Spitzen' },
  { id: 'p2-werkzeug-speer', art: 'neu', stand: 'piraten 2.0', text: 'Holzspeer mit Steinspitze' },
  { id: 'p2-werkzeug-angel', art: 'neu', stand: 'piraten 2.0', text: 'Angelrute' },
  { id: 'p2-werkzeug-eisenaxt', art: 'neu', stand: 'piraten 2.0', text: 'Eisenaxt' },
  { id: 'p2-werkzeug-eisenhacke', art: 'neu', stand: 'piraten 2.0', text: 'Eisenhacke' },
  { id: 'p2-werkzeug-saebel', art: 'neu', stand: 'piraten 2.0', text: 'Entersäbel mit Goldparierstange' },
  { id: 'p2-knoten-gras', art: 'neu', stand: 'piraten 2.0', text: 'Hohes Gras mit Farn (Fasern)' },
  { id: 'p2-knoten-busch', art: 'neu', stand: 'piraten 2.0', text: 'Busch (Äste, Fasern)' },
  { id: 'p2-knoten-beeren', art: 'neu', stand: 'piraten 2.0', text: 'Beerenbusch mit roten und lila Beeren' },
  { id: 'p2-knoten-kiesel', art: 'neu', stand: 'piraten 2.0', text: 'Drei Kiesel (Stein)' },
  { id: 'p2-knoten-wrack', art: 'neu', stand: 'piraten 2.0', text: 'Treibgut: Planken, Kiste, Seil' },
  { id: 'p2-knoten-banane', art: 'neu', stand: 'piraten 2.0', text: 'Bananenstaude' },
  { id: 'p2-knoten-zucker', art: 'neu', stand: 'piraten 2.0', text: 'Zuckerrohr-Büschel mit Knoten und Blättern' },
  { id: 'p2-knoten-palme', art: 'neu', stand: 'piraten 2.0', text: 'Palme zum Fällen' },
  { id: 'p2-knoten-baum', art: 'neu', stand: 'piraten 2.0', text: 'Laubbaum zum Fällen' },
  { id: 'p2-knoten-fels', art: 'neu', stand: 'piraten 2.0', text: 'Felsen zum Abbauen' },
  { id: 'p2-knoten-eisen', art: 'neu', stand: 'piraten 2.0', text: 'Eisenader: Fels mit rostroten Kristallen' },
  { id: 'p2-knoten-gold', art: 'neu', stand: 'piraten 2.0', text: 'Goldader: Fels mit leuchtenden Goldkristallen' },
  { id: 'p2-knoten-fisch', art: 'neu', stand: 'piraten 2.0', text: 'Fischschwarm mit Wellenring (animiert)' },
  { id: 'p2-knoten-truhe', art: 'neu', stand: 'piraten 2.0', text: 'Vergrabene Truhe im Sandhügel mit rotem X' },
  { id: 'p2-bau-lager', art: 'neu', stand: 'piraten 2.0', text: 'Dorflager: Plane, Kisten, Fässer, Säcke, Flagge' },
  { id: 'p2-bau-feuer', art: 'neu', stand: 'piraten 2.0', text: 'Lagerfeuer mit Steinring, Spieß und Fisch' },
  { id: 'p2-bau-werkbank', art: 'neu', stand: 'piraten 2.0', text: 'Werkbank mit Säge, Schraubstock, Hackklotz' },
  { id: 'p2-bau-sammler', art: 'neu', stand: 'piraten 2.0', text: 'Sammlerhütte: Reetdach, Körbe mit Früchten, Zaun' },
  { id: 'p2-bau-steinbruch', art: 'neu', stand: 'piraten 2.0', text: 'Steinbruch: Blöcke, Gerüst mit Flaschenzug' },
  { id: 'p2-bau-schmiede', art: 'neu', stand: 'piraten 2.0', text: 'Schmiede: Esse mit Schornstein, Amboss, Wassertrog' },
  { id: 'p2-bau-mine', art: 'neu', stand: 'piraten 2.0', text: 'Erzmine: Stolleneingang, Schienen, Lore' },
];
