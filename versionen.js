// Versionen aller Bereiche. Jede Änderung an einem Bereich bekommt eine neue Nummer:
//   kleine/normale Änderung → 1.4 → 1.5 · großer Umbau → 1.9 → 2.0
// `commit`: Git-Stand dieser Version. Neue Versionen werden mit der Commit-Nachricht
// "[<id> <version>] …" eingecheckt (z. B. "[piraten 1.6] Neue Gebäude"); der Hash wird beim
// nächsten Eintrag nachgetragen. Rücksprung: siehe VERSIONEN.md. Neueste Version steht in `verlauf` immer oben.
// `pfade`: Dateien/Ordner, die zu dem Bereich gehören (für einen Rücksprung nur dieses Bereichs).
export const MODULE = {
  zentrale: {
    name: 'Kommandozentrale', pfade: ['index.html', 'hub/', 'versionen.js', 'shared/agent.js', 'agenten/'],
    verlauf: [
      { v: '1.14', datum: '2026-12-27', text: 'Neues Spiel „Grenzwacht“ (Demo) unter Spiele' },
      { v: '1.13', commit: 'cc83ac8', datum: '2026-12-21', text: 'Agents legen sofort los: neuer Auftrag weckt Claude automatisch, Fortschritt in der App, fertig = direkt auf TEST, „Go – live stellen“ per Knopf; Rückfragen mit Antwort-Knöpfen statt Tippen' },
      { v: '1.12', commit: 'd35876a', datum: '2026-12-21', text: 'Freundlicher Hintergrund: heller Pastell-Himmel mit Wolken und Hügeln statt Radar, neues Farbschema „Pastell“, dazu „Abendhimmel“ zur Auswahl' },
      { v: '1.11', commit: 'c3e8ae9', datum: '2026-12-18', text: 'Agents zeigen, woran Claude gerade arbeitet und wie weit er ist (Fortschrittsbalken, drehender Ring am ✦)' },
      { v: '1.10', commit: '222ffd7', datum: '2026-12-18', text: 'Knopf „▶ Aufträge abarbeiten“ in jedem Agent und in der Übersicht: ein Tipp weckt Claude direkt' },
      { v: '1.9', commit: '4e15e08', datum: '2026-12-18', text: 'Rubrik-Agents: in jeder Rubrik ein ✦-Agent zum Reden (Wünsche, Fehler, Ideen → Aufträge), neue Rubrik „Agenten“ mit allen Aufträgen, Go / Testen / Live' },
      { v: '1.8', datum: '2026-12-15', text: 'Neues Spiel „Schach“ unter Spiele, neue Rubriken „Rezepte“ und „Spanisch lernen“' },
      { v: '1.7', commit: 'ae4b055', datum: '2026-12-15', text: 'Neues Spiel „Snake“ unter Spiele' },
      { v: '1.6', commit: '909f925', datum: '2026-12-15', text: '3D-Druck öffnet als ganze Seite (für Aufträge an Claude)' },
      { v: '1.5', commit: '3a7c562', datum: '2026-12-15', text: 'Neues Spiel „Mäh-Imperium“ unter Spiele' },
      { v: '1.4', commit: 'bb05fd3', datum: '2026-12-15', text: 'Serien & Filme öffnet als ganze Seite (Online-Speicher und Suche)' },
      { v: '1.3', commit: '20d21fc', datum: '2026-12-15', text: 'Neue Rubrik „Serien & Filme“ mit eigenem Symbol' },
      { v: '1.2', commit: '043a90c', datum: '2026-12-15', text: 'Versionsnummern für alle Bereiche, Versionsübersicht in den Einstellungen' },
      { v: '1.1', commit: 'aaa2755', datum: '2026-12-15', text: 'Einstellungen (Farben, Hintergrund, Größen), Fenster an allen Kanten verstellbar, Handy und Tablet' },
      { v: '1.0', commit: '7536ae5', datum: '2026-12-15', text: 'Kommandozentrale als Startseite: Desktop, Startmenü, Fenster, Taskleiste' },
    ],
  },
  turm: {
    name: 'Grenzwacht', pfade: ['turm/'],
    verlauf: [
      { v: '0.1', commit: '9372f0b', datum: '2026-12-27', text: 'Erste spielbare Demo: Gebirgspass mit vier Schützenständen, menschliche Bogenschützen in drei Stufen, Ork-Späher, zehn Wellen, Pfeilhagel, Ausbau, danach endlos' },
    ],
  },
  schach: {
    name: 'Schach', pfade: ['schach/'],
    verlauf: [
      { v: '1.1', commit: '7e49fda', datum: '2026-12-24', text: 'Test: 3D-Brett zum Umschalten (Knopf „3D“) – Nussbaum/Ahorn-Brett, Staunton-Figuren aus Sculta, animierte Züge, Springer springen, Kamera per Wischen drehen' },
      { v: '1.0', commit: '018a9b3', datum: '2026-12-15', text: 'Schach gegen drei Computergegner (ca. 800, 1000, 1200 Elo), Tipp, Rückgängig, Statistik, eigene Elo' },
    ],
  },
  snake: {
    name: 'Snake', pfade: ['snake/'],
    verlauf: [
      { v: '1.2', commit: 'b84d31b', datum: '2026-12-15', text: 'Neuer Look nach deinem Bild: Pixel-Kopf als Schlangenkopf, Körper in Steingrau mit marineblauen Flecken, Kristalle als Futter, Pixel-Stil für Spielfeld und Knöpfe' },
      { v: '1.1', commit: '4afe32c', datum: '2026-12-15', text: 'Flüssige Bewegung: Schlange gleitet weich von Feld zu Feld statt zu springen, Hintergrund vorgezeichnet, Pause hält exakt an' },
      { v: '1.0', commit: 'ae4b055', datum: '2026-12-15', text: 'Snake fürs Handy: Lenken durch Wischen (auch Pfeiltasten/WASD), 3 Tempostufen, Wände wahlweise tödlich, Bonus-Sterne, Rekorde' },
    ],
  },
  maeh: {
    name: 'Mäh-Imperium', pfade: ['maeh/'],
    verlauf: [
      { v: '1.0', commit: '3a7c562', datum: '2026-12-15', text: 'Spiel übernommen und in die Kommandozentrale eingebaut (Knopf zur Zentrale, Spielstand im Online-Speicher)' },
    ],
  },
  piraten: {
    name: 'Piraten-Imperium', pfade: ['piraten/', 'shared/'],
    verlauf: [
      { v: '2.3', commit: '0f6474d', datum: '2026-12-15', text: 'Überarbeitung nach Prüfliste: Krabbe, Skelettpirat, Werkzeuge, Laterne, Fische, Lagerfeuer, Steinbruch, Busch, Gras, Felsen, Fackel, Ruderboot' },
      { v: '2.2', commit: '5599d41', datum: '2026-12-15', text: 'Schönere Natur: neue Bäume, Palmen, Felsen, Erze und Wiese nach echten Vorbildern' },
      { v: '2.1', commit: '083907e', datum: '2026-12-15', text: 'Handy- und Tablet-Steuerung: Joystick, Touch-Knöpfe, Wischen/Pinch für Kamera, Fenster fürs Handy' },
      { v: '2.0', commit: '7e090fa', datum: '2026-12-15', text: 'Survival-Umbau: Figur steuern, sammeln, Werkzeuge craften, bauen, Tag/Nacht, Hunger' },
      { v: '1.5', commit: '5aabf9a', datum: '2026-12-13', text: 'Alle Häuser und Militärbauten im einheitlichen Stil je Siedlungsstufe' },
      { v: '1.4', commit: '40b3942', datum: '2026-12-13', text: 'Eigene Icons, Kamerawinkel, größere Heimatinsel, Start im Zeltlager, Animationen' },
      { v: '1.3', commit: '5cab51e', datum: '2026-12-13', text: 'Skill-Baum, Siedlungsstufen, Heer, Truppen- und Pferdetransporter, Landungen' },
      { v: '1.2', commit: 'b8e8345', datum: '2026-12-13', text: 'Flotte und Handel, langsameres Freischalten, größere bebaubare Inseln' },
      { v: '1.1', commit: '7e062c6', datum: '2026-12-13', text: 'Weitere Inseln und die Kronmarine mit vier Schwierigkeitsgraden' },
      { v: '1.0', commit: '7f52947', datum: '2026-12-13', text: 'Aufbauspiel auf der 3D-Insel mit Gebäuden, Wegen und Effekten' },
    ],
  },
  testraum: {
    name: '3D-Testraum', pfade: ['testraum/'],
    verlauf: [
      { v: '1.4', commit: '70737e2', datum: '2026-12-15', text: 'Kein Fliegen mehr: Teil über die Liste wählen, allein im Studio ansehen, mit „Drehen“ frei um 360° drehen, Zoom, Auto-Drehung, ◀ ▶' },
      { v: '1.3', commit: 'e5e13c6', datum: '2026-12-15', text: 'Piraten-2.x-Modelle im Testraum, Prüfliste mit NEU/GEÄNDERT, Teleport, ✓/✗ mit Kommentar' },
      { v: '1.2', commit: 'f267d97', datum: '2026-12-13', text: 'Physik-Spielplatz und Pixel-Effekte' },
      { v: '1.1', commit: 'c26ae31', datum: '2026-12-13', text: 'Themenreihen, Objekte anklicken und Notizen für Claude' },
      { v: '1.0', commit: '1a4d130', datum: '2026-12-13', text: 'Begehbarer Testraum mit allen Modellen' },
    ],
  },
  medien: {
    name: 'Serien & Filme', pfade: ['medien/'],
    verlauf: [
      { v: '1.4', commit: '383338e', datum: '2026-12-15', text: 'Katalog: viele weitere Reality-Formate, auch Nische (RTL+, Joyn, Prime …)' },
      { v: '1.3', commit: '7571d64', datum: '2026-12-15', text: 'Meine Streaming-Anbieter (✓ bei Titeln im eigenen Abo, Filter), „Für dich“: passende Empfehlungen und Neuerscheinungen mit Merkliste und „Kein Interesse“, Vorschläge im Kalender' },
      { v: '1.2', commit: '93982ca', datum: '2026-12-15', text: 'Kompakte Liste (Tippen klappt Infos auf), Kalender für neue Folgen und Staffeln, nur noch Streaming statt TV, Anbieter-Filter, tägliche Sicherung mit Wiederherstellen' },
      { v: '1.1', commit: '0412452', datum: '2026-12-15', text: 'Vorschläge beim Tippen aus eingebautem Katalog (Serien, Filme, Reality), Stand der Serie (abgeschlossen/läuft/abgesetzt, Staffeln, Jahre) auf jeder Karte, Internet-Abruf löscht keine bekannten Infos mehr' },
      { v: '1.0', commit: '20d21fc', datum: '2026-12-15', text: 'Liste für Serien, Filme und Reality mit Notizen, Bewertung, Status, eigenen Listen, Sortierung und Infos aus dem Internet (Ausstrahlung in DE, Staffeln, Streaming, neue Staffel)' },
    ],
  },
  rezepte: {
    name: 'Rezepte', pfade: ['rezepte/'],
    verlauf: [
      { v: '1.0', commit: '13234f2', datum: '2026-12-15', text: 'Rezepte nach Kategorien mit Suche, Portionen-Rechner, Kochmodus und Einkaufsliste; Rezepte über Claude speichern' },
    ],
  },
  spanisch: {
    name: 'Spanisch lernen', pfade: ['spanisch/'],
    verlauf: [
      { v: '1.2', commit: 'eceda43', datum: '2026-12-17', text: 'iPhone: Nach „Prüfen“ schließt die Tastatur, Ergebnis und „Weiter“ bleiben sichtbar; zweites Enter geht weiter; Fehler behoben: Online-Daten waren schreibgeschützt, dadurch hing „Prüfen“ in der Wiederholung und Lernzeit/Fortschritt wurden nicht gespeichert; Sicherheitsnetz und stilles Fehlerprotokoll' },
      { v: '1.1', commit: 'd7c2f68', datum: '2026-12-16', text: 'Auto-Modus: freihändig lernen beim Autofahren – Fragen hören, laut antworten, Rückmeldung; Hör-Modus; Claude-Sprachmodus-Anleitung' },
      { v: '1.0', commit: '57d5b93', datum: '2026-12-15', text: 'Spanisch für Anfänger: Einheiten mit Alltagszielen, Dialoge, Grammatik einfach erklärt, viele Übungstypen, Aussprache, Wiederholung, Tagesziel und Serie' },
    ],
  },
  druck: {
    name: '3D-Druck', pfade: ['druck/', 'vendor/three/addons/'],
    verlauf: [
      { v: '1.5', commit: '909f925', datum: '2026-12-15', text: 'Aufträge an Claude direkt im 3D-Druck-Tool (Postfach mit Status und Antwort), Herunterladen funktioniert wieder' },
      { v: '1.4', commit: '99e1fc9', datum: '2026-12-15', text: 'Rohradapter v5: Stutzen bleibt Ø 11 mm, Bohrung Ø 3 mm, Hohlkehle am Übergang' },
      { v: '1.3', commit: 'd4b8223', datum: '2026-12-15', text: 'Rohradapter v4: dickerer Stutzen (Ø 14 / Ø 4 mm) mit Verstärkungs-Kragen' },
      { v: '1.2', commit: 'c1404d8', datum: '2026-12-15', text: 'Projekt Rohradapter v3 A: Original und stützenfreie Variante mit 45°-Fase' },
      { v: '1.1', commit: 'd230e5c', datum: '2026-12-15', text: 'Creality K1C (220 × 220 × 250 mm), Bauraum-Prüfung, Stützen-Tipps' },
      { v: '1.0', commit: 'e413c5c', datum: '2026-12-15', text: 'Projekte, Dateiliste, 3D-Ansicht (Zusammenbau, Druckplatte, Einzelteil)' },
    ],
  },
};
for (const m of Object.values(MODULE)) { m.version = m.verlauf[0].v; m.datum = m.verlauf[0].datum; }
export const versionOf = id => MODULE[id]?.version || null;
// true nur in der Test-Kopie (wird beim Veröffentlichen der Test-Seite gesetzt, im Repo immer false)
export const TEST = false;
