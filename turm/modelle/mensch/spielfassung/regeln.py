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
# Fell aus vielen Büscheln (mit Punktfarben): Muster, Zotteln in der Spielfassung (je 6 Dreiecke), in der Fernfassung (je 1)
ZOTTELN = []
# Riemen auf der Haut (Muster mit $ am Ende), aus Querschnitten neu aufgebaut und über die vergröberte Haut gelegt, damit sie nirgends
# versinken: (Querschnitte, Punkte quer, Abstand zur Haut in Metern[, Faktor auf die Breite]) für Spiel, fern. Teile mit gleichem Namensanfang (Schnalle) gehen mit
RIEMEN = []
HAUT_DARUNTER = r'^(rumpf|hals|oberarm_[lr])$'
# Zopf: (Teil, Fläche darunter, Abstand, ab dem ein Dreieck zum Zopf zählt, (Abschnitte, Seiten) für Spiel, fern)
ZOPF = []
# dunkle Scheibe zwischen Vorder- und Rückseite eines Schildes, damit man durch vergröberte Fugen nicht hindurchsieht: (Teil, Material, Seiten Spiel, fern)
PLATTE = []
# Inschriften: je Zeichen ein kleines Leuchtfeld
INSCHRIFT = r'_inschrift$'

# Wichtigkeit (Faktor auf den Formfehler): erstes passendes Muster zählt. Gesicht wird zusätzlich über die Lage verstärkt.
WICHTIG = [
    (r'^kopf_augen', 9.0), (r'^kopf_brauen', 2.0), (r'^kopf$', 1.3), (r'^kopf_helm_busch', 0.6), (r'^kopf_helm', 1.3), (r'^kopf_haar$', 2.6), (r'^kopf_bart_mitte', 0.9), (r'^kopf_bart', 1.6), (r'^kopf_haar', 0.8),
    (r'^hand_._(griff_)?handschuh_stulpe|panzerhandschuh', 1.0), (r'^hand_', 3.4), (r'^hals$', 1.0),
    (r'^bogen_', 1.6), (r'^bogen', 0.9), (r'^pfeil', 0.7), (r'^rumpf_koecher$', 0.5), (r'^fuss_', 1.3),
    (r'wappenrock_(turm|stern|tor)', 5.0), (r'wappenrock_borte', 1.3), (r'_sohle$', 0.6), (r'_schnur$|_riemen$', 0.5), (r'_(saum|rand|kamm)$', 0.8), (r'gamasche$|gugel', 0.75),
]
WICHTIG_FERN = []                               # gilt nur für die Fernfassung und geht vor
GESICHT = {False: 9.0, True: 6.0}                # Spiel, fern
DUNKEL = {False: 0.14, True: 0.3}                # Untergrenze für fast immer verdeckte Flächen
GELENK = 0.32                                   # Gewicht der Formabweichung in den Extremposen
# weiches Vorglätten feiner Reliefs (Meter); seine Wirkung aufs Licht übernimmt RELIEF
GLATT = [(r'_kette', 0.011), (r'umhang', 0.008), (r'wappenrock_(vorn|hinten)$', 0.006), (r'wams|gambeson|aketon|aermel|hose|gugel', 0.005), (r'gamasche$|_haar$|_bart$', 0.004), (r'stiefel$|schuh$|koecher$', 0.003), (r'^(kopf|hals|hand_.(_griff)?)$', 0.0008)]
# Gewicht der Normalenabweichung in Metern (Abweichung 1 = so viele Meter Formfehler)
NORMAL = [(r'helm|brustplatte|schulter$|panzer', 0.016), (r'^kopf', 0.010), (r'umhang|haar|bart|busch|koecher|gugel', 0.007)]
NORMAL_STD = 0.009
# Punktfarben (nur Modelle mit COLOR_0): so viele Meter Formfehler zählt ein Unterschied von Schwarz nach Weiß
FARBE = 0.008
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
# so weit darf ein Punkt beim Anpassen an die hohe Fläche höchstens wandern (Meter: Spiel, fern)
GRENZE = {False: 0.008, True: 0.008}
# knapp aufliegende Bänder anheben (Meter: Spiel, fern), sonst versinken sie stellenweise in der vergröberten Fläche darunter
AUFLIEGEND = [(r'gurt$|guertel$', 0, 0.014), (r'helm_band$', 0.0015, 0.004), (r'umhang(_saum)?$', 0.006, 0.006), (r'wappenrock_hinten$', -0.005, -0.006), (r'(brust|gugel)_saum$|_borte_|_riemen_.$|helm_rand$', 0, 0.004)]
# nur Fernfassung: ganze Teile versetzen (Meter)
VERSCHIEBEN = [(r'^rumpf_koecher$', (0, 0, -0.012))]
# Teile mit eigenem Dreiecksvorrat, unabhängig vom Rest der Figur (Spielfassung): Augen, Spange und Helmband fielen sonst dem Budget zum Opfer
# (dritter Wert: in dieser Pose reduzieren, auch kleine Stücke bleiben)
EIGEN = [(r'^kopf_augen$', 340), (r'_spange$', 40), (r'^kopf_helm_band$', 200)]
EIGEN_FERN = []
# Hautteile, die beim Reduzieren als eine Fläche gelten, wo sie dasselbe Material haben (sonst hält jeder Schnittring Dreiecke fest).
# Nur für Teile, deren Gewichte in skelett.js am Rand allein aus der Lage kommen; nicht Kiefer und Hände (Hand wird ausgetauscht)
VERBUND = None
# Teile, bei denen quer stehende Dreiecke durch Drehen einer Kante aufgelöst werden
DREHEN = None
# so weit bleibt verdeckte Fläche rund um die sichtbare stehen (Meter: Haut von Kopf und Händen, alles andere)
RAND = {False: (0.022, 0.016), True: (0.022, 0.016)}
# Teile, die nie an der Sichtbarkeit beschnitten werden (dünne Wände, die nur in einzelnen Posen zu sehen sind)
GANZ = None
# Teile, deren Punkte beim Anpassen an die hohe Fläche stehen bleiben
FEST = None
# Materialflecken unter dieser Größe (cm²: Spiel, fern) bekommen das Material ringsum: (Teil, Spiel, fern[, nur diese Materialien])
FLECK = []
# Fernfassung: Wurfarme als vierkantiger Stab mit so vielen Abschnitten (Umriss stimmt, wenige Dreiecke)
STAB_FERN = [('bogen_oben', 9), ('bogen_unten', 9)]
# (Teil, darüberliegendes Tuch, ab Höhe): Stoff, der dort immer vom Umhang bedeckt ist, entfällt. Beim Bogenspannen stieß er sonst
# mit kleinen Flecken durch den vergröberten Umhang; darunter liegt noch die Rüstung.
UNTERTUCH = [(r'wappenrock_(borte_)?hinten$', r'^rumpf_umhang$', 1.2)]
# Gesichtsmitte (Höhe) und Tiefe, ab der die Fläche als Gesicht gilt; andere Figuren: aus der Lage von kopf_augen abgeleitet
GESICHT_ORT = {'mensch': (1.635, 0.075)}
# Abweichungen für andere Figuren (Umgebungsvariable NAME)
if os.environ.get('NAME') == 'ork':
    ZIEL = {'spiel': 7500, 'fern': 1800}         # viele Gegner gleichzeitig
    # Krallen, Hauer und der eigene Unterkiefer prägen den Umriss, sie bleiben Geometrie. Es entfallen helle Strähnen, Stoppeln, Stiche und dünne Schnüre
    klein = ENTFAELLT.replace('|_naegel$', '') + r'|_haar_(hell|schnur|stoppeln)$|^kiefer_borsten$|_fell_hell$|_stiche$|_vorn_flicken$|_beutel_schnur$|_flicken_nieten$|_(wickel|lappen)_schnur$|_wickel_ende$'
    ENTFAELLT = klein
    ENTFAELLT_FERN = klein + r'|^kopf_augen$|_zaehne$|_zunge$|^kopf_brauen$|_nieten$|_schnur$|(guertel|brustriemen)_(schnalle|zunge|ende)$|_flicken$|_beutel_lasche$|_anhaenger_\d$'
    ZOTTELN = [(r'^rumpf_fell(_\d+)?$', 80, 44)]
    RIEMEN = [(r'^rumpf_brustriemen$', (30, 3, 0.0035), (18, 2, 0.006, 0.75))]
    ZOPF = [(r'^kopf_haar$', r'^kopf$', 0.008, (3, 4), (1, 3))]
    PLATTE = [(r'^rumpf_schild$', 'holz_maser', 16, 10)]
    EINWANDIG = r'lendenschurz_(vorn|hinten|streifen_.)$|^oberschenkel_._schurz$'
    WICHTIG = [(r'_mund(wand)?$', 1.0), (r'_zunge$', 0.3), (r'_zaehne$', 0.6), (r'_hauer$', 3.0), (r'^kopf_brauen', 3.0), (r'^kiefer$', 3.0), (r'_naegel$', 1.6), (r'^rumpf_fell', 0.8), (r'^hand_', 2.4), (r'^rumpf$', 2.8), (r'^(becken|(ober|unter)(arm|schenkel)_.)$', 1.8),
               (r'_beutel|_anhaenger', 0.8), (r'_wickel|_lappen', 0.5), (r'^rumpf_schild$', 0.7), (r'^kopf_haar$', 0.7), (r'^schwert$', 1.2)] + WICHTIG
    TOL_FEIN = [(r'_(mund|mundwand|zunge|zaehne)$', 2.0), (r'_hauer$', 0.4), (r'^kiefer$', 0.6), (r'^kopf_haar$', 2.0), (r'^rumpf_fell', 1.6)] + TOL_FEIN
    NORMAL = [(r'_eisen$', 0.016), (r'^kiefer$', 0.010), (r'_fell', 0.007)] + NORMAL; GLATT = [(r'_mund(wand)?$', 0), (r'_fell$|_wickel$|_lappen', 0.004)] + GLATT
    KANTE = [(r'^kiefer$|_(mund|mundwand|zunge|hauer|zaehne|naegel)$|_fell', 179), (r'^schwert|schild|_eisen$', 40)] + KANTE
    EIGEN = [(r'^rumpf_fell_dunkel$', 110), (r'^kopf_augen$', 110), (r'^kiefer_hauer$', 56), (r'^kopf_brauen$', 72), (r'^(kopf|kiefer)_mund$', 100, 'maul'), (r'_mundwand$', 48, 'maul'), (r'^kopf_haar$', 300), (r'_lendenschurz_unten$', 110), (r'_lendenschurz_vorn$', 120), (r'^oberschenkel_._schurz$', 170), (r'_brustriemen_schnalle$', 48), (r'_brustriemen_ende$', 16), (r'^oberarm_r_eisen(_leder)?$', 330), (r'^rumpf_schild$', 380), (r'^kopf_zaehne$', 48), (r'^kiefer_zaehne$', 40), (r'_zunge$', 16), (r'^hand_(l|r_griff)_naegel$', 80), (r'^fuss_._naegel$', 60), (r'_anhaenger_', 64), (r'^rumpf_fell$', 330)]
    EIGEN_FERN = [(r'^kiefer_hauer$', 16), (r'^(kopf|kiefer)_mund$', 36, 'maul'), (r'_mundwand$', 20, 'maul'), (r'_lendenschurz_unten$', 24), (r'^oberarm_r_eisen(_leder)?$', 90), (r'^kopf_haar$', 50), (r'_streifen_.$', 20), (r'_beutel$', 14), (r'_lendenschurz_vorn$', 24), (r'_schurzguertel$', 44), (r'^oberschenkel_._schurz$', 36), (r'^rumpf_schild$', 130), (r'^rumpf_fell_dunkel$', 40)] + [(f'^fuss_{s}_lappen{t}$', n) for s in 'lr' for t, n in (('', 22), ('_knoechel', 26))]
    BAENDER_FERN = [(n, 'borsten' if m == 'braue' else m, *w) for n, m, *w in BAENDER_FERN]
    WICHTIG_FERN = [(r'^kiefer$', 7.0), (r'^kopf$', 2.1), (r'^rumpf_brustriemen$', 1.6), (r'^hand_', 1.5), (r'^(rumpf|becken|(ober|unter)(arm|schenkel)_.)$', 1.3), (r'_wickel$', 0.8)]; GRENZE = {False: 0.008, True: 0.02}; RAND = {False: (0.022, 0.018), True: (0.022, 0.035)}; GANZ = r'_mund(wand)?$|^rumpf_schild$|_lendenschurz_unten$|^oberarm_r_eisen(_leder)?$'; FEST = r'_mund(wand)?$'
    VERBUND = r'^(kopf|hals|rumpf|becken|(oberarm|unterarm|oberschenkel|unterschenkel|fuss)_[lr])$'; FLECK = [(r'^rumpf_schild$', 10, 40), (r'^rumpf_schild$', 0, 9999, '^holz'), (r'^schwert$', 3, 12)]
    AUFLIEGEND = [(r'brustriemen$', 0, 0), (r'^kopf_haar$', 0.002, 0.005)] + AUFLIEGEND
    GESICHT = {False: 6.5, True: 6.0}; DREHEN = VERBUND + r'|_schurz$|_lendenschurz_vorn$'
