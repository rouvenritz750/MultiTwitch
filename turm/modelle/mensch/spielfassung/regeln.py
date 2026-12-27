# Einstellungen der Spielfassung. Alles nach Teil- oder Materialnamen (reguläre Ausdrücke), nichts nach festen Punktnummern:
# Körper und Kleidung dürfen neu gebaut werden, solange die Teilnamen bleiben.
import os, re

ZIEL = {'spiel': 14900, 'fern': 2990}          # Dreiecke der gezeichneten Figur (ohne die jeweils andere linke Hand)

# Teile, die entfallen (aus Spielentfernung unter einem Bildpunkt breit); was darunter liegt, bleibt dafür erhalten
ENTFAELLT = r'_haar_(hell|grau)$|_naehte$|_naegel$|_loecher$|_oesen$|_schuh_knebel$|_tasche_knebel$'
ENTFAELLT_FERN = ENTFAELLT + r'|^bogen_(oben|unten)$|^kopf_augen$|_nieten$|_knoepfe$|_schnur$|_riemen$|_schlaufen$|_guertel_(ende|zunge)$|_koechergurt_zunge$|_tor$|_kamm$|_haar_(hell|grau)$|_bart_(spitzen|grau)$|_brauen$|_tuelle$|_schuh_riemen$|_sohle$|_leiste$|_panzerhandschuh_rand$|_koecher_inschrift$|_wappenrock_(turm|stern)$'
# doppelwandige Tücher werden einwandig; ihr Material bekommt „umhang“ in den Namen, das animation/skelett.js beidseitig zeichnet
EINWANDIG = r'umhang(_saum)?$|wappenrock_(vorn|hinten)$|^rumpf_gugel$|^hals_(gugel_saum|gambeson|aketon)$|^becken_(wams|gambeson)$'
# Pfeil am Bogen = fliegender Pfeil (gleiche Lage), damit beim Lösen nichts springt
PFEIL = '../projektile/pfeil_mensch{}.glb'
PFEIL_FERN = 90
# Teile, an deren bloßem Namen animation/skelett.js etwas entscheidet (Griffhand oder offene Hand): sind sie ganz verdeckt,
# bleibt ein einzelnes, unsichtbar kleines Dreieck im Inneren stehen
MERKER = ['hand_l_griff', 'hand_r_griff']
# Fernfassung: Augen, Brauen und Wappenturm als wenige flache Streifen (Teil, Material, Abschnitte, Versatz nach vorn in Metern)
BAENDER_FERN = [('kopf_augen', 'auge_weiss', 1, 0.003), ('kopf_augen', 'iris', 1, 0.0045), ('kopf_brauen', 'braue', 3, 0.002), ('rumpf_wappenrock_turm', 'weiss', 1, 0.009)]
# Kleinteile, die je Stück durch eine flache Pyramide ersetzt werden: Muster → Seitenzahl
STIFT = [(r'_nieten$|_knoepfe$', 4)]
# Inschriften: je Zeichen ein kleines Leuchtfeld
INSCHRIFT = r'_inschrift$'

# Wichtigkeit (Faktor auf den Formfehler): erstes passendes Muster zählt. Gesicht wird zusätzlich über die Lage verstärkt.
WICHTIG = [
    (r'^kopf_augen', 9.0), (r'^kopf_brauen', 2.0), (r'^kopf$', 1.3), (r'^kopf_helm_busch', 0.6), (r'^kopf_helm', 1.3), (r'^kopf_haar$', 2.6), (r'^kopf_bart_mitte', 0.9), (r'^kopf_bart', 1.6), (r'^kopf_haar', 0.8),
    (r'^hand_._(griff_)?handschuh_stulpe|panzerhandschuh', 1.0), (r'^hand_', 3.4), (r'^hals$', 1.0),
    (r'^bogen_', 1.6), (r'^bogen', 0.9), (r'^pfeil', 0.7), (r'^rumpf_koecher$', 0.5), (r'^fuss_', 1.3),
    (r'wappenrock_(turm|stern|tor)', 5.0), (r'wappenrock_borte', 1.3), (r'_sohle$', 0.6), (r'_schnur$|_riemen$', 0.5), (r'_(saum|rand|kamm)$', 0.8), (r'gamasche$|gugel', 0.75),
]
GESICHT = {False: 9.0, True: 6.0}                # Spiel, fern
DUNKEL = {False: 0.14, True: 0.3}                # Untergrenze für fast immer verdeckte Flächen
GELENK = 0.32                                   # Gewicht der Formabweichung in den Extremposen
# weiches Vorglätten feiner Reliefs (Meter); seine Wirkung aufs Licht übernimmt RELIEF
GLATT = [(r'_kette', 0.011), (r'umhang', 0.008), (r'wappenrock_(vorn|hinten)$', 0.006), (r'wams|gambeson|aketon|aermel|hose|gugel', 0.005), (r'gamasche$|_haar$|_bart$', 0.004), (r'stiefel$|schuh$|koecher$', 0.003), (r'^(kopf|hals|hand_.(_griff)?)$', 0.0008)]
# Gewicht der Normalenabweichung in Metern (Abweichung 1 = so viele Meter Formfehler)
NORMAL = [(r'helm|brustplatte|schulter$|panzer', 0.016), (r'^kopf', 0.010), (r'umhang|haar|bart|busch|koecher|gugel', 0.007)]
NORMAL_STD = 0.009
# ab diesem Winkel (Grad) bleibt eine Kante hart; weiche Teile werden immer glatt schattiert
KANTE = [(r'^(kopf|hals|hand_.(_griff)?|kopf_(haar|bart).*|kopf_augen)$', 179), (r'guertel|gurt|schnalle|sohle|spange|helm|brustplatte|schulter$|panzer|koecher|bogen|pfeil|tasche|turm|stern', 48)]


def wert(tabelle, name, std):
    for m, w in tabelle:
        if re.search(m, name): return w
    return std


# Tücher, an denen animation/nachschwingen.js misst und zieht: längste Kante in Metern (Spiel, fern) → gleichmäßiges Netz
GLEICHMAESSIG = [(r'umhang(_saum)?$', 0.08, 0.24)]
# feines Relief, das beim Vorglätten verschwindet (Kettenringe): Rauheit aus der Streuung der hohen Normalen
RELIEF = r'_kette'
RELIEF_FARBE = 0.95

# zweite Stufe des Reduzierens: ab dieser gemessenen Abweichung (Spiel, fern) wird eine Stelle wichtiger genommen
TOLERANZ = {False: 0.004, True: 0.010}
TOL_FEIN = [(r'^kopf_augen$', 0.12), (r'_(turm|stern|tor)$', 0.3), (r'^kopf_brauen$|^kopf_bart$', 0.5), (r'^hand_', 0.7), (r'^kopf_helm_busch|_koecher$|^kopf_bart_mitte', 1.6)]   # Faktor je Teil
TOL_GESICHT = {False: 0.25, True: 0.6}
RUNDEN = 4
# knapp aufliegende Bänder anheben (Meter: Spiel, fern), sonst versinken sie stellenweise in der vergröberten Fläche darunter
AUFLIEGEND = [(r'gurt$|guertel$', 0, 0.014), (r'helm_band$', 0.0015, 0.004), (r'umhang(_saum)?$', 0.006, 0.006), (r'wappenrock_hinten$', -0.005, -0.006), (r'(brust|gugel)_saum$|_borte_|_riemen_.$|helm_rand$', 0, 0.004)]
# nur Fernfassung: ganze Teile versetzen (Meter)
VERSCHIEBEN = [(r'^rumpf_koecher$', (0, 0, -0.012))]
# Teile mit eigenem Dreiecksvorrat, unabhängig vom Rest der Figur (Spielfassung): Augen, Spange und Helmband fielen sonst dem Budget zum Opfer
EIGEN = [(r'^kopf_augen$', 340), (r'_spange$', 40), (r'^kopf_helm_band$', 200)]
# Fernfassung: Wurfarme als vierkantiger Stab mit so vielen Abschnitten (Umriss stimmt, wenige Dreiecke)
STAB_FERN = [('bogen_oben', 9), ('bogen_unten', 9)]
# (Teil, darüberliegendes Tuch, ab Höhe): Stoff, der dort immer vom Umhang bedeckt ist, entfällt. Beim Bogenspannen stieß er sonst
# mit kleinen Flecken durch den vergröberten Umhang; darunter liegt noch die Rüstung.
UNTERTUCH = [(r'wappenrock_(borte_)?hinten$', r'^rumpf_umhang$', 1.2)]
# Gesichtsmitte (Höhe) und Tiefe, ab der die Fläche als Gesicht gilt; andere Figuren: aus der Lage von kopf_augen abgeleitet
GESICHT_ORT = {'mensch': (1.635, 0.075)}
# Abweichungen für andere Figuren (Umgebungsvariable NAME)
if os.environ.get('NAME') == 'ork':              # Krallen, Hauer und der eigene Unterkiefer prägen den Umriss, sie bleiben Geometrie
    ENTFAELLT = ENTFAELLT.replace('|_naegel$', ''); ENTFAELLT_FERN = ENTFAELLT_FERN.replace('|_naegel$', '')
    WICHTIG = [(r'_naegel$', 1.6), (r'^kiefer', 1.8)] + WICHTIG; KANTE = [(r'^kiefer$', 179), (r'^schwert|schild', 40)] + KANTE
