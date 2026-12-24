// Grenzwacht – gemeinsame Karte für Spiel (spiel.js) und Umgebung (umgebung.js).
// Koordinaten in Spieleinheiten (1 Einheit ≈ 2 m), y = 0 ist der Boden. Die Kamera schaut von +Z (vorn, unten
// auf dem Handy) auf das Tal; die Gegner kommen hinten (−Z) aus den Bergen und laufen zum Burgtor vorn (+Z).

// Mittellinie des Weges, vom Eingang (Gegner erscheinen) bis zum Tor (Gegner richten Schaden an).
export const WEG = [
  [-6.5, -24], [-6, -19], [-2, -16], [4, -15], [6.5, -11.5], [5, -7.5],
  [0, -6], [-5, -4.5], [-6.5, -0.5], [-4, 3], [1, 4], [5, 6], [5.5, 9.5], [3, 12],
];
export const WEG_BREITE = 1.7;

// Plätze für Schützentürme neben dem Weg (Reihenfolge = Reihenfolge des Freischaltens).
export const PLAETZE = [
  [1.5, 8.2], [-1.2, 0.6], [2.6, -9.6], [-3.8, -10.6], [8.2, 3.6],
  [-2.8, 6.8], [8.8, -5.2], [-9, -7.2], [0.8, -19.6],
];

// Burgtor am Ende des Weges und Spawnpunkt am Anfang.
export const TOR = { x: 3, z: 13.4, richtung: 0 };      // Blick nach −Z, auf den Weg
export const EINGANG = { x: -6.5, z: -25.5 };

// Spielfeldgrenzen (für Boden, Berge, Kamera)
export const FELD = { minX: -12, maxX: 12, minZ: -30, maxZ: 16 };
