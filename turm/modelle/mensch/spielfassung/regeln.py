# Einstellungen der Spielfassung. Alles nach Teil- oder Materialnamen (reguläre Ausdrücke), nichts nach festen Punktnummern:
# Körper und Kleidung dürfen neu gebaut werden, solange die Teilnamen bleiben.
import re

ZIEL = {'spiel': 14400, 'fern': 2850}          # Dreiecke der gezeichneten Figur (ohne die jeweils andere linke Hand)

# Teile, die nur in Farbe/Normalen (Textur) weiterleben, ihre Geometrie entfällt
NUR_BACKEN = r'_haar_(hell|grau)$|_naehte$|_naegel$|_loecher$|_oesen$|_schuh_knebel$|_tasche_knebel$'
NUR_BACKEN_FERN = NUR_BACKEN + r'|_nieten$|_knoepfe$|_schnur$|_riemen$|_schlaufen$|_guertel_(ende|zunge)$|_koechergurt_zunge$|_tor$|_kamm$|_haar_(hell|grau)$|_bart_(spitzen|grau)$|_brauen$|_tuelle$|_schuh_riemen$|_sohle$|_leiste$|_panzerhandschuh_rand$|_koecher_inschrift$'
# doppelwandige Tücher werden einwandig; ihr Material bekommt „umhang“ in den Namen, das animation/skelett.js beidseitig zeichnet
EINWANDIG = r'umhang(_saum)?$|wappenrock_(vorn|hinten)$|^rumpf_gugel$|^hals_(gugel_saum|gambeson|aketon)$|^becken_(wams|gambeson)$'
# Pfeil am Bogen = fliegender Pfeil (gleiche Lage), damit beim Lösen nichts springt
PFEIL = '../projektile/pfeil_mensch{}.glb'
PFEIL_FERN = 90
# Teile, an deren bloßem Namen animation/skelett.js etwas entscheidet (Griffhand oder offene Hand): sind sie ganz verdeckt,
# bleibt ein einzelnes, unsichtbar kleines Dreieck im Inneren stehen
MERKER = ['hand_l_griff']
# Kleinteile, die je Stück durch eine flache Pyramide ersetzt werden: Muster → Seitenzahl
STIFT = [(r'_nieten$|_knoepfe$', 4)]
# Inschriften: je Zeichen ein kleines Leuchtfeld
INSCHRIFT = r'_inschrift$'

# Wichtigkeit (Faktor auf den Formfehler): erstes passendes Muster zählt. Gesicht wird zusätzlich über die Lage verstärkt.
WICHTIG = [
    (r'^kopf_augen', 9.0), (r'^kopf_brauen', 2.0), (r'^kopf$', 1.3), (r'^kopf_helm_busch', 0.6), (r'^kopf_helm', 1.3), (r'^kopf_haar$', 1.6), (r'^kopf_bart', 1.6), (r'^kopf_haar', 0.8),
    (r'^hand_._(griff_)?handschuh_stulpe|panzerhandschuh', 1.0), (r'^hand_', 3.4), (r'^hals$', 1.0),
    (r'^bogen_', 1.6), (r'^bogen', 0.9), (r'^pfeil', 0.7), (r'^rumpf_koecher$', 0.42),
    (r'wappenrock_(turm|stern|tor)', 5.0), (r'wappenrock_borte', 1.3), (r'_sohle$', 0.6), (r'_schnur$|_riemen$', 0.5), (r'_(saum|rand|kamm)$', 0.8), (r'gamasche$|gugel', 0.75),
]
GESICHT = {False: 9.0, True: 4.0}                # Spiel, fern
DUNKEL = 0.14                                   # Untergrenze für fast immer verdeckte Flächen
GELENK = 0.32                                   # Gewicht der Formabweichung in den Extremposen
# weiches Vorglätten feiner Reliefs (Meter); Relief bleibt in der Normaltextur erhalten
GLATT = [(r'_kette', 0.011), (r'umhang', 0.008), (r'wappenrock_(vorn|hinten)$', 0.006), (r'wams|gambeson|aketon|aermel|hose|gugel', 0.005), (r'gamasche$|_haar$|_bart$', 0.004), (r'stiefel$|schuh$|koecher$', 0.003), (r'^(kopf|hals|hand_.(_griff)?)$', 0.0008)]
# Gewicht der Normalenabweichung in Metern (Abweichung 1 = so viele Meter Formfehler)
NORMAL = [(r'helm|brustplatte|schulter$|panzer', 0.016), (r'^kopf', 0.010), (r'umhang|haar|bart|busch|koecher|gugel', 0.007)]
NORMAL_STD = 0.009
# ab diesem Winkel (Grad) bleibt eine Kante hart; weiche Teile werden immer glatt schattiert
KANTE = [(r'^(kopf|hals|hand_.(_griff)?|kopf_(haar|bart).*|kopf_augen)$', 179), (r'guertel|gurt|schnalle|sohle|spange|helm|brustplatte|schulter$|panzer|koecher|bogen|pfeil|tasche|turm|stern', 48)]
# gröbere Kopfteile, Bogen und Hände: Textur feiner auflösen (Faktor auf die Kantenlänge)
TEXTUR = [(r'^kopf(_augen|_brauen)?$', 2.4), (r'_inschrift$', 3.0), (r'^kopf_(haar|bart)', 1.2), (r'^hand_', 1.35), (r'wappenrock_(turm|stern|tor)', 1.3), (r'umhang', 0.7), (r'_sohle', 0.5)]


def wert(tabelle, name, std):
    for m, w in tabelle:
        if re.search(m, name): return w
    return std
