# Grenzwacht – Spieldesign (Arbeitsgrundlage)

Turmverteidigung mit Idle-Anteil: Man verteidigt einen Grenzpass gegen Wellen von Orks und Trollen. Die
Verteidiger sind Bogenschützen, die sich von Menschen über Zwerge zu Elben weiterentwickeln. Alle Figuren und
Bauten sind eigene Entwürfe.

## 1. Kernschleife (Minute für Minute)
1. **Welle ankündigen:** Vorschau, welche Gegner kommen (Art und Anzahl). Dazu ein Countdown und ein Knopf
   „Früher rufen“, der Bonus-Gold bringt.
2. **Verteidigen:** Die Gegner laufen den Pfad entlang. Die Schützen zielen und schießen automatisch, der Spieler
   greift mit Fähigkeiten ein.
3. **Belohnung:** Gold pro Kill und pro Welle, dazu ein kleiner Zinsbonus auf das ungenutzte Gold.
4. **Ausbauen:** Neue Schützen, Upgrades, Plätze am Wall. Faustregel: Das Gold einer Welle reicht ungefähr für eine
   sinnvolle Verbesserung gegen die nächste Welle.

## 2. Meta-Schleife (Stunden und Tage, der Idle-Teil)
- **Kosten wachsen exponentiell**, die Wirkung linear: Kosten = Basis · 1,15^Anzahl. So bleibt jede Stufe spürbar,
  wird aber teurer.
- **Offline-Ertrag:** reduzierte Rate (z. B. 50 %), begrenzt auf 8 Stunden. Beim Zurückkommen zeigt ein Fenster
  „Während du weg warst …“, was passiert ist.
- **Aufstieg (Prestige) „Neue Grenzwacht“:** Man setzt den Fortschritt zurück und bekommt dafür Ruhm. Ruhm ist
  ungefähr die Kubikwurzel der Lebenszeit-Einnahmen und gibt einen dauerhaften Bonus. Später schaltet Ruhm Zwerge
  und Elben frei.
- **Meilensteine und Erfolge** als kurzfristige Ziele, damit es immer ein nächstes Ziel gibt.

## 3. Schwierigkeit und Wellen
- **Kurve:** sanfter Start. Die ersten drei Wellen sind zum Lernen da und kaum zu verlieren. Danach steigt die
  Lebenskraft der Gegner ungefähr exponentiell: HP = Basis · 1,12^Welle.
- **Rhythmus:** Spannung und Pause wechseln sich ab. Jede 5. Welle ist eine Elite-Welle, jede 10. Welle bringt einen
  Boss (Ork-Hauptmann, später Troll-Häuptling).
- **Abwechslung erzwingt Taktik:** Neue Gegnerarten kontern die bisherige Strategie.
  - schnelle Späher
  - Schildträger, die frontal gepanzert sind
  - Trolle mit viel HP, die sich regenerieren
  - später Fernkämpfer, die auf den Wall schießen
- **Niederlage ist nicht hart:** Wer verliert, fällt ein paar Wellen zurück und behält den Fortschritt. Das ist
  idle-freundlich.

## 4. Verteidiger (Startumfang Demo: nur Menschen)
- Werte:
  - Schaden
  - Feuerrate
  - Reichweite
  - Durchschlag
  - Kritischer Treffer
- **Zielwahl einstellbar:** Erster, Stärkster, Schwächster, Nächster. Das ist eine typische Komfortfunktion, die
  oft vergessen wird.
- **Upgrade-Stufen 1–3** entsprechen den modellierten Stufen Wache, Grenzwächter und Hauptmann. Man sieht die Stufe
  an Kleidung, Haaren und Waffe.
- **Fähigkeiten mit Abklingzeit:** Pfeilhagel (Flächenschaden) und Feuerpfeil (Schaden über Zeit).

## 5. Spielgefühl („Game Feel“, wird oft vergessen)
- **Treffer-Rückmeldung:**
  - kurzes Aufblitzen des Gegners
  - Schadenszahlen
  - steckenbleibende Pfeile
  - Ragdoll-artiges Umfallen
- **Ton:**
  - Sehnen-Schnappen
  - Einschlag
  - Ork-Brüllen
  - Wellen-Horn
  - Gold-Klimpern
- **Kamera:** leichte Erschütterung bei Bosstreffern, sanfter Zoom, Blick über den Pass.
- **Lesbarkeit:**
  - Lebensbalken über den Gegnern
  - Reichweitenkreis beim Auswählen
  - klare Silhouetten auch aus der Spielkamera

## 6. Komfort und Technik (oft vergessen)
- **Spielgeschwindigkeit:** 1×, 2× und 4×; dazu eine Pause.
- **Speichern:** automatisch, mit Speicherstand-Version, damit alte Spielstände nach Updates weiter laden.
- **Einstellungen:** Lautstärke getrennt für Musik und Effekte.
- **Grafikstufe niedrig/mittel/hoch:** LOD der Figuren, Schatten, Partikel. Die hochaufgelösten Sculta-Modelle
  bekommen dafür eine reduzierte Spielfassung.
- **Leistung:** Ziel 60 FPS auf Handy-Niveau mit 50 Gegnern gleichzeitig. Dafür Instancing, ein Pool für Pfeile
  und Partikel und LOD.
- **Tutorial in den ersten 3 Wellen:** kurze Hinweise statt Textwand.
- **Statistik für Spieltests (wird bei Spieltests oft vergessen):**
  - Welle erreicht
  - Zeit pro Welle
  - Gold-Verlauf
  - Todesursache
  - Export als Text, damit wir gezielt nachbalancieren können
- **Balancing-Tabelle zentral an einer Stelle (eine Datei):** Werte lassen sich ändern, ohne Code zu suchen.

## 7. Demo-Version (Vertical Slice), Ziel für den ersten Spieltest
- **Ein Ort:** ein Gebirgspass mit einem Pfad, einer Wehrmauer und 4 Schützenplätzen.
- **Gegner:** Ork-Späher in 10 Wellen, mit Varianten über Größe, Tempo und HP. Welle 10 ist ein größerer Anführer.
- **Schützen:** Menschen-Bogenschützen mit den Stufen 1–3.
- **Animationen:**
  - Schütze: Bereitstehen, Ziehen und Schießen, Nachladen
  - Ork: Laufen, Angreifen am Tor, Treffer, Tod
- **Inhalt:**
  - Gold
  - Upgrades
  - eine Fähigkeit (Pfeilhagel)
  - Tor-Lebenspunkte
  - Sieg- und Niederlage-Bildschirm
  - Speichern
  - Geschwindigkeit 1/2/4×
- **Danach:** Spieltest durch den Nutzer, Statistik auswerten, nachbalancieren, dann weitere Gruppen ergänzen.

## Quellen für die Grundsätze
- Defender's Quest – Fokus und Denken in TD: https://gamedeveloper.com/design/optimizing-tower-defense-for-focus-and-thinking---defender-s-quest
- Balance in TD-Spielen: https://gamedeveloper.com/design/balance-in-td-games
- Siege of Centauri Dev Journal: https://www.stardock.com/games/article/495177/
- Wie man ein TD-Spiel entwirft: https://bugnet.io/blog/how-to-design-a-tower-defense-game
- The Math of Idle Games (I und III): https://gamedeveloper.com/design/the-math-of-idle-games-part-i ,
  https://gamedeveloper.com/design/the-math-of-idle-games-part-iii
- Quest for Progress (Kongregate): https://blog.kongregate.com/quest-for-progress-the-math-of-idle-games
