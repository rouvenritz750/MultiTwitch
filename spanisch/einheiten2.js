// Kursinhalte Teil 2: Einheiten 7–12 (Niveau A1). Format siehe kurs.js.
export const EINHEITEN_2 = [
{
  id: 'e7', titel: 'Im Restaurant', kurz: 'Restaurant',
  ziel: 'Ich kann einen Tisch bekommen, ein Menü bestellen, Wünsche äußern und bezahlen.',
  lektionen: [
  {
    id: 'e7l1', titel: 'Einen Tisch, bitte',
    intro: 'Ankommen im Restaurant – und wie man mehrere Personen höflich anspricht.',
    dialog: `Camarero: Buenas noches. ¿Cuántos son? = Guten Abend. Wie viele Personen sind Sie?
Clara: Somos dos. ¿Tienen una mesa libre? = Wir sind zu zweit. Haben Sie einen freien Tisch?
Camarero: Sí, aquí, al lado de la ventana. = Ja, hier, neben dem Fenster.
Clara: Perfecto. ¿Nos trae la carta, por favor? = Perfekt. Bringen Sie uns bitte die Speisekarte?`,
    regel: { titel: 'wir und Sie (Plural)', text: `- **wir**: somos (wir sind), tenemos (wir haben) – Endung **-mos**.
- **ustedes** (Sie, mehrere Personen): Verb auf **-n** – ¿Cuántos **son**? ¿**Tienen** mesa?

Ein Restaurant spricht man mit der ustedes-Form an: **¿Tienen** una mesa libre?

In Spanien sagt man unter Freunden **vosotros** (ihr): ¿Tenéis …? In Lateinamerika sagt man auch zu Freunden **ustedes**.` },
    woerter: `la mesa = der Tisch
libre = frei
la carta = die Speisekarte
el menú del día = das Tagesmenü
la ventana = das Fenster
somos dos = wir sind zu zweit
reservar = reservieren
la reserva = die Reservierung`,
    saetze: `Una mesa para dos, por favor. = Einen Tisch für zwei, bitte.
¿Tienen una mesa libre? = Haben Sie einen freien Tisch?
Tengo una reserva para las nueve. = Ich habe eine Reservierung für neun Uhr.
¿Nos trae la carta, por favor? = Bringen Sie uns bitte die Speisekarte?`,
    uebungen: `L: Una [mesa] para dos. = Einen Tisch für zwei. | carta; cuenta | „la mesa“ = der Tisch.
L: ¿[Tienen] una mesa libre? = Haben Sie einen freien Tisch? | Tengo; Tienes | Ein Restaurant fragt man mit der ustedes-Form → tienen.
L: [Somos] cuatro. = Wir sind zu viert. | Son; Soy | wir = somos.
L: Una mesa [libre]. = Ein freier Tisch. | libra; libres | „libre“ endet auf -e und bleibt auch bei „mesa“ (weiblich) gleich.
B: Una mesa para dos, por favor. = Einen Tisch für zwei, bitte. + un, tres
D: 1 | La cuenta, por favor. ; Me gusta leer. | Auf „¿Cuántos son?“ antwortet man mit „Somos …“.
T: ¿Tienen una mesa libre? / ¿Tiene una mesa libre? = Haben Sie einen freien Tisch?
S: Tengo una reserva para las nueve.`,
  },
  {
    id: 'e7l2', titel: 'Bestellen: erster Gang, zweiter Gang',
    intro: 'Das spanische Tagesmenü verstehen – und die Verben auf -er.',
    dialog: `Camarero: ¿Qué van a tomar? = Was nehmen Sie?
Clara: De primero, una ensalada mixta. De segundo, pescado. = Als Vorspeise einen gemischten Salat. Als Hauptgericht Fisch.
Jonas: Yo, sopa y luego carne con patatas. = Ich nehme Suppe und dann Fleisch mit Kartoffeln.
Camarero: ¿Y para beber? = Und zu trinken?
Jonas: Agua y vino tinto, por favor. = Wasser und Rotwein, bitte.`,
    regel: { titel: 'Präsens der Verben auf -er', text: `**comer** (essen):

| yo | como |
| tú | comes |
| él / ella / usted | come |
| nosotros | comemos |
| vosotros | coméis |
| ellos / ustedes | comen |

Genauso: beber (trinken), leer (lesen), aprender (lernen).
Das **menú del día** hat meist: **de primero** (Vorspeise), **de segundo** (Hauptgang), **de postre** (Nachtisch), dazu Brot und ein Getränk.` },
    woerter: `de primero = als Vorspeise (erster Gang)
de segundo = als Hauptgericht
de postre = zum Nachtisch
la ensalada = der Salat
la sopa = die Suppe
el pescado = der Fisch (als Essen)
la carne = das Fleisch
las patatas = die Kartoffeln # Lateinamerika: las papas
el vino tinto = der Rotwein
comer = essen
beber = trinken`,
    saetze: `¿Y para beber? = Und zu trinken?
De primero, una sopa. = Als Vorspeise eine Suppe.
De segundo, pescado con patatas. = Als Hauptgericht Fisch mit Kartoffeln.
No como carne. = Ich esse kein Fleisch.`,
    uebungen: `L: Yo no [como] carne. = Ich esse kein Fleisch. | comes; come | yo → Endung -o.
L: ¿Qué [bebes]? = Was trinkst du? | bebo; beben | tú → Endung -es.
L: Mis hijos [comen] mucha pasta. = Meine Kinder essen viel Nudeln. | come; comemos | ellos → Endung -en.
L: De [postre], un flan. = Zum Nachtisch einen Flan (Karamellpudding). | primero; segundo | Nachtisch = postre.
B: De segundo, pescado con patatas. = Als Hauptgericht Fisch mit Kartoffeln. + primero, carne
D: 4 | Somos dos. ; Me encanta el cine. | Auf „¿Y para beber?“ nennt man die Getränke.
T: No como carne. = Ich esse kein Fleisch.
T: ¿Y para beber? = Und zu trinken?
S: De primero, una sopa.`,
  },
  {
    id: 'e7l3', titel: 'Besondere Wünsche',
    intro: 'Allergien, vegetarisch, „ohne“ – und zum ersten Mal: ser oder estar?',
    dialog: `Clara: Perdone, ¿la paella lleva marisco? = Entschuldigung, sind in der Paella Meeresfrüchte?
Camarero: Sí, lleva gambas y mejillones. = Ja, Garnelen und Miesmuscheln.
Clara: Es que soy alérgica al marisco. ¿Hay algo sin marisco? = Ich bin nämlich allergisch gegen Meeresfrüchte. Gibt es etwas ohne?
Camarero: Sí, la paella de verduras. ¡Está muy rica! = Ja, die Gemüsepaella. Sie ist sehr lecker!`,
    regel: { titel: 'ser oder estar? (Teil 1)', text: `Beide heißen „sein“ – aber:

- **ser** = was etwas **ist** (Eigenschaft, Herkunft, Definition): La paella **es** un plato español.
- **estar** = wie etwas **gerade ist** (Zustand, Geschmack, Ort): La paella **está** muy rica. La sopa **está** fría.

Über Essen sagt man darum: **¡Está muy rico!** (Das schmeckt sehr gut!)` },
    woerter: `¿lleva …? = ist … drin?
el marisco = die Meeresfrüchte
las verduras = das Gemüse
soy vegetariano = ich bin Vegetarier
soy vegetariana = ich bin Vegetarierin
rico = lecker (Essen)
frío = kalt
caliente = heiß, warm
el plato = das Gericht / der Teller`,
    saetze: `¿Lleva carne? = Ist Fleisch drin?
Soy vegetariano. = Ich bin Vegetarier.
¡Está muy rico! = Das ist sehr lecker!
La sopa está fría. = Die Suppe ist kalt.`,
    uebungen: `L: La paella [está] muy rica. = Die Paella ist sehr lecker. | es; son | Geschmack gerade jetzt → estar: está rica.
L: La paella [es] un plato español. = Paella ist ein spanisches Gericht. | está; estoy | Was etwas ist (Definition) → ser: es.
L: La sopa está [fría]. = Die Suppe ist kalt. | frío; fríos | sopa ist weiblich → fría.
L: Clara es [vegetariana]. = Clara ist Vegetarierin. | vegetariano; vegetarianos | Clara ist eine Frau → vegetariana.
B: ¿Hay algo sin carne? = Gibt es etwas ohne Fleisch? + con, está
D: 3 | Somos dos. ; Me gustan los libros. | Der Kellner schlägt etwas vor und lobt es: „¡Está muy rica!“
T: ¿Lleva carne? = Ist Fleisch drin?
S: ¡Está muy rico!`,
  },
  {
    id: 'e7l4', titel: 'Die Rechnung, bitte',
    intro: 'Zusammen oder getrennt, Karte oder bar – und ein bisschen Trinkgeld-Kultur.',
    dialog: `Jonas: ¿Nos trae la cuenta, por favor? = Bringen Sie uns bitte die Rechnung?
Camarero: Ahora mismo. ¿Todo junto o por separado? = Sofort. Alles zusammen oder getrennt?
Jonas: Todo junto. ¿Se puede pagar con tarjeta? = Alles zusammen. Kann man mit Karte zahlen?
Camarero: Sí, claro. = Ja, klar.`,
    regel: { titel: '¿Se puede …? – Kann man …?', text: `**se puede** + Grundform = man kann / man darf:
- ¿**Se puede** pagar con tarjeta? – Kann man mit Karte zahlen?
- Aquí no **se puede** aparcar. – Hier darf man nicht parken.

Trinkgeld (**la propina**) ist in Spanien freiwillig: Man lässt oft etwas Kleingeld liegen oder rundet auf.
Getrennt zahlen ist unüblich – oft zahlt einer, und beim nächsten Mal der andere.` },
    woerter: `pagar = bezahlen
con tarjeta = mit Karte
en efectivo = bar
la propina = das Trinkgeld
todo junto = alles zusammen
por separado = getrennt
ahora mismo = sofort
¿se puede …? = kann man …?`,
    saetze: `¿Se puede pagar con tarjeta? = Kann man mit Karte zahlen?
Todo junto, por favor. = Alles zusammen, bitte.
Pago en efectivo. = Ich zahle bar.
Todo muy rico, gracias. = Alles sehr lecker, danke.`,
    uebungen: `L: ¿Se puede [pagar] con tarjeta? = Kann man mit Karte zahlen? | pago; paga | Nach „se puede“ steht die Grundform (Infinitiv).
L: Pago en [efectivo]. = Ich zahle bar. | tarjeta; separado | bar = en efectivo.
L: ¿Todo junto o por [separado]? = Alles zusammen oder getrennt? | separada; separados | Feste Wendung: por separado.
B: ¿Se puede pagar con tarjeta? = Kann man mit Karte zahlen? + en, puedo
D: 2 | Me gusta el fútbol. ; Tengo veinte años. | Auf „¿Todo junto o por separado?“ wählt man eine der beiden Möglichkeiten.
T: Todo junto, por favor. = Alles zusammen, bitte.
S: ¿Nos trae la cuenta, por favor?`,
  },
  ],
},
{
  id: 'e8', titel: 'Einkaufen', kurz: 'Einkaufen',
  ziel: 'Ich kann auf dem Markt und im Laden einkaufen, nach Größe und Farbe fragen und bezahlen.',
  lektionen: [
  {
    id: 'e8l1', titel: 'Auf dem Markt',
    intro: 'Ein Kilo hiervon, ein halbes davon: Mengen angeben.',
    dialog: `Vendedora: Hola, ¿qué le pongo? = Hallo, was darf es sein?
Max: Un kilo de tomates y seis manzanas. = Ein Kilo Tomaten und sechs Äpfel.
Vendedora: Aquí tiene. ¿Algo más? = Bitte schön. Sonst noch etwas?
Max: Sí, una barra de pan. ¿Cuánto es? = Ja, ein Baguette. Was macht das?
Vendedora: Son cuatro euros con veinte. = Das macht vier Euro zwanzig.`,
    regel: { titel: 'Mengen mit de', text: `Nach einer Mengenangabe steht **de**:
- un kilo **de** tomates
- medio kilo **de** fresas
- una botella **de** agua
- una docena **de** huevos

**medio** ohne „un“: medio kilo (nicht ~~un medio kilo~~).
**¿Cuánto es?** = Was macht das (zusammen)?` },
    woerter: `un kilo de = ein Kilo
medio kilo = ein halbes Kilo
la manzana = der Apfel
las fresas = die Erdbeeren
las naranjas = die Orangen
los huevos = die Eier
una docena = ein Dutzend
una barra de pan = ein Baguette (eine Stange Brot)
¿cuánto es? = was macht das?`,
    saetze: `Un kilo de tomates, por favor. = Ein Kilo Tomaten, bitte.
Medio kilo de fresas. = Ein halbes Kilo Erdbeeren.
¿Cuánto es? = Was macht das?
Eso es todo, gracias. = Das ist alles, danke.`,
    uebungen: `L: Un kilo [de] naranjas. = Ein Kilo Orangen. | con; en | Nach einer Mengenangabe steht de: un kilo de …
L: [Medio] kilo de fresas. = Ein halbes Kilo Erdbeeren. | Un medio; Media | Ein halbes Kilo = medio kilo, ohne „un“.
L: Una [docena] de huevos. = Ein Dutzend Eier. | kilo; botella | Eier kauft man im Dutzend: una docena.
B: Medio kilo de fresas, por favor. = Ein halbes Kilo Erdbeeren, bitte. + un, con
D: 3 | Somos dos. ; Me llamo Max. | Auf „¿Algo más?“ bestellt man noch etwas oder sagt „Nada más“.
T: Eso es todo, gracias. = Das ist alles, danke.
T: ¿Cuánto es? = Was macht das?
S: Un kilo de tomates, por favor.`,
  },
  {
    id: 'e8l2', titel: 'Kleidung und Farben',
    intro: 'Im Kleidungsgeschäft: Größe, Farbe, Anprobieren.',
    dialog: `Dependienta: Hola, ¿puedo ayudarte? = Hallo, kann ich dir helfen?
Sara: Sí, busco una camiseta. ¿La tienes en azul? = Ja, ich suche ein T-Shirt. Hast du es in Blau?
Dependienta: Sí, ¿qué talla usas? = Ja, welche Größe trägst du?
Sara: La M. ¿Dónde están los probadores? = M. Wo sind die Umkleiden?
Dependienta: Allí, al fondo. = Dort hinten.`,
    regel: { titel: 'Farben stehen hinter dem Nomen', text: `Farben sind Adjektive: Sie stehen **nach** dem Nomen und passen sich an.
- la camiseta roj**a**, el jersey roj**o**, los zapatos negr**os**
- Farben auf -e oder Konsonant haben nur eine Form für m/f: verde, azul → Plural: verde**s**, azul**es**.

In vielen spanischen Läden duzen die Verkäufer – du darfst zurückduzen.` },
    woerter: `la camiseta = das T-Shirt
los pantalones = die Hose
los zapatos = die Schuhe
la talla = die Kleidergröße
buscar = suchen
rojo = rot
negro = schwarz
blanco = weiß
azul = blau
verde = grün`,
    saetze: `Busco una camiseta. = Ich suche ein T-Shirt.
¿Qué talla usas? = Welche Größe trägst du?
¿La tiene en negro? = Haben Sie es in Schwarz?
¿Dónde están los probadores? = Wo sind die Umkleiden?`,
    uebungen: `L: Una camiseta [roja]. = Ein rotes T-Shirt. | rojo; rojas | camiseta ist weiblich → roja.
L: Los zapatos [negros]. = Die schwarzen Schuhe. | negro; negras | zapatos: männlich, Plural → negros.
L: Unos pantalones [azules]. = Eine blaue Hose. | azul; azulas | azul hat keine weibliche Form; Plural mit -es → azules.
L: ¿Qué [talla] usas? = Welche Größe trägst du? | tarjeta; mesa | Kleidergröße = la talla.
B: Busco unos zapatos negros. = Ich suche schwarze Schuhe. + negro, una
D: 1 | Son cuatro euros. ; Tengo treinta años. | Im Laden sagt man, was man sucht: „Busco …“.
T: Busco una camiseta. = Ich suche ein T-Shirt.
S: ¿Dónde están los probadores?`,
  },
  {
    id: 'e8l3', titel: 'Dieser hier, der da',
    intro: 'Auf Dinge zeigen: este, esta, ese, esa – und esto.',
    dialog: `Sara: ¿Cuánto cuesta este jersey? = Wie viel kostet dieser Pullover?
Dependienta: Ese cuesta treinta euros. = Der kostet dreißig Euro.
Sara: ¿Y estas botas? = Und diese Stiefel?
Dependienta: Estas cuestan cincuenta. Están rebajadas. = Die kosten fünfzig. Sie sind reduziert.
Sara: Me quedo con las botas. = Ich nehme die Stiefel.`,
    regel: { titel: 'este, esta, estos, estas', text: `| | Singular | Plural |
| männlich | este jersey | estos zapatos |
| weiblich | esta camiseta | estas botas |

- **este / esta** = dieser / diese (nah bei mir)
- **ese / esa** = der / die da (etwas weiter weg)
- **esto** = das (eine unbekannte Sache): ¿Qué es **esto**?` },
    woerter: `este = dieser
esta = diese
estos = diese (männlich, Plural)
estas = diese (weiblich, Plural)
ese = der da
esto = das (hier)
el jersey = der Pullover # Lateinamerika: el suéter
las botas = die Stiefel
rebajado = reduziert
me quedo con … = ich nehme …`,
    saetze: `¿Cuánto cuesta este jersey? = Wie viel kostet dieser Pullover?
¿Qué es esto? = Was ist das?
Me quedo con estas botas. = Ich nehme diese Stiefel.
Esa camiseta es muy bonita. = Das T-Shirt da ist sehr hübsch.`,
    uebungen: `L: ¿Cuánto cuesta [esta] camiseta? = Wie viel kostet dieses T-Shirt? | este; estas | camiseta ist weiblich, Singular → esta.
L: ¿Cuánto cuestan [estos] zapatos? = Wie viel kosten diese Schuhe? | estas; este | zapatos: männlich, Plural → estos.
L: ¿Qué es [esto]? = Was ist das? | este; esta | Für eine unbekannte Sache: esto (neutral).
B: Me quedo con estas botas. = Ich nehme diese Stiefel. + estos, la
D: 4 | Busco una camiseta. ; No entiendo. | „Me quedo con …“ = Ich nehme (kaufe) …
T: ¿Qué es esto? = Was ist das?
S: ¿Cuánto cuesta este jersey?`,
  },
  {
    id: 'e8l4', titel: 'An der Kasse',
    intro: 'Große Zahlen, Tüte, Kassenbon – fertig ist der Einkauf.',
    dialog: `Cajero: Son ciento veinte euros. = Das macht hundertzwanzig Euro.
Max: ¿Puedo pagar con tarjeta? = Kann ich mit Karte zahlen?
Cajero: Sí. ¿Quiere una bolsa? = Ja. Möchten Sie eine Tüte?
Max: No, gracias. ¿Me da el tique, por favor? = Nein, danke. Geben Sie mir bitte den Kassenbon?`,
    regel: { titel: 'Zahlen ab 100', text: `| 100 cien | 101 ciento uno | 120 ciento veinte |
| 200 doscientos | 300 trescientos | 400 cuatrocientos |
| 500 quinientos | 700 setecientos | 900 novecientos |
| 1000 mil | 2000 dos mil | |

- Genau 100 = **cien**, ab 101 = **ciento**.
- Nach den Hundertern kein „y“: ciento veinte (nicht ~~ciento y veinte~~).
- **mil** bleibt gleich: dos mil, tres mil.` },
    woerter: `ciento = hundert (bei 101–199)
doscientos = zweihundert
quinientos = fünfhundert
mil = tausend
la bolsa = die Tüte
el tique = der Kassenbon # auch: el recibo
el cambio = das Wechselgeld
¿me da …? = geben Sie mir …?`,
    saetze: `¿Puedo pagar con tarjeta? = Kann ich mit Karte zahlen?
Son ciento veinte euros. = Das macht 120 Euro.
¿Me da una bolsa, por favor? = Geben Sie mir bitte eine Tüte?
¿Quiere el tique? = Möchten Sie den Kassenbon?`,
    uebungen: `L: 150 → [ciento] cincuenta = hundertfünfzig | cien; ciento y | Ab 101 heißt es „ciento“: ciento cincuenta.
L: 100 → [cien] = hundert | ciento; cientos | Genau hundert = cien.
L: 500 → [quinientos] = fünfhundert | cincocientos; quinientas cien | 500 ist unregelmäßig: quinientos.
L: 2000 → dos [mil] = zweitausend | miles; mils | „mil“ bleibt gleich: dos mil.
B: ¿Me da una bolsa, por favor? = Geben Sie mir bitte eine Tüte? + un, puedo
D: 3 | Busco un jersey. ; Soy de Alemania. | Auf „¿Quiere una bolsa?“ antwortet man mit Ja oder Nein.
T: ¿Puedo pagar con tarjeta? = Kann ich mit Karte zahlen?
S: Son ciento veinte euros.`,
  },
  ],
},
{
  id: 'e9', titel: 'Mein Tagesablauf', kurz: 'Alltag',
  ziel: 'Ich kann meinen Tag beschreiben: aufstehen, arbeiten, wohnen, Abendprogramm.',
  lektionen: [
  {
    id: 'e9l1', titel: 'Am Morgen',
    intro: 'Aufstehen, duschen, frühstücken – mit den reflexiven Verben.',
    dialog: `Rosa: ¿A qué hora te levantas? = Wann stehst du auf?
Tim: Me levanto a las siete. Luego me ducho y desayuno. = Ich stehe um sieben auf. Dann dusche ich und frühstücke.
Rosa: ¿Qué desayunas? = Was frühstückst du?
Tim: Un café y una tostada. ¿Y tú? = Einen Kaffee und einen Toast. Und du?
Rosa: Yo los domingos me levanto tarde. = Ich stehe sonntags spät auf.`,
    regel: { titel: 'Reflexive Verben: me levanto', text: `**levantarse** (aufstehen) – das Pronomen steht **vor** dem Verb:

| yo | me levanto |
| tú | te levantas |
| él / ella / usted | se levanta |
| nosotros | nos levantamos |
| vosotros | os levantáis |
| ellos / ustedes | se levantan |

Nicht jedes ist auch im Deutschen reflexiv: **me ducho** = ich dusche (mich).
**¿A qué hora …?** = Um wie viel Uhr …? → Antwort: **a las** siete.` },
    woerter: `levantarse = aufstehen
ducharse = (sich) duschen
desayunar = frühstücken
el desayuno = das Frühstück
luego = dann, später
temprano = früh
¿a qué hora? = um wie viel Uhr?`,
    saetze: `¿A qué hora te levantas? = Wann stehst du auf?
Me levanto a las siete. = Ich stehe um sieben auf.
Luego me ducho y desayuno. = Dann dusche ich und frühstücke.
Los domingos me levanto tarde. = Sonntags stehe ich spät auf.`,
    uebungen: `L: [Me] levanto a las siete. = Ich stehe um sieben auf. | Te; Se | ich → me.
L: ¿A qué hora [te] levantas? = Wann stehst du auf? | me; se | du → te.
L: Mi hermano [se] ducha por la mañana. = Mein Bruder duscht morgens. | me; te | er / sie → se.
L: Primero me ducho y [luego] desayuno. = Zuerst dusche ich und dann frühstücke ich. | antes; nunca | dann = luego.
B: Me levanto a las siete. = Ich stehe um sieben auf. + te, la
D: 1 | Son las siete. ; Me gusta el café. | Auf „¿A qué hora …?“ antwortet man mit „a las …“ (um …), nicht mit „son las …“ (es ist …).
T: Me levanto temprano. / Me levanto pronto. = Ich stehe früh auf.
T: ¿A qué hora te levantas? / ¿Cuándo te levantas? = Wann stehst du auf?
S: Luego me ducho y desayuno.`,
  },
  {
    id: 'e9l2', titel: 'Arbeit und Beruf',
    intro: 'Was machst du beruflich? Berufe nennen – ganz ohne Artikel.',
    dialog: `Sergio: ¿A qué te dedicas? = Was machst du beruflich?
Lena: Soy enfermera. Trabajo en un hospital. ¿Y tú? = Ich bin Krankenpflegerin. Ich arbeite in einem Krankenhaus. Und du?
Sergio: Soy informático. Trabajo en casa dos días a la semana. = Ich bin Informatiker. Ich arbeite zwei Tage pro Woche zu Hause.
Lena: ¡Qué suerte! = Was für ein Glück!`,
    regel: { titel: 'Berufe ohne Artikel', text: `Nach **ser** steht der Beruf **ohne** Artikel:
- **Soy profesor.** (nicht ~~soy un profesor~~)

Weibliche Formen:
- -o → -a: enfermero → enfermer**a**, médico → médic**a**
- Konsonant + a: profesor → profesor**a**
- Auf **-ista** gleich: el / la periodista

**¿A qué te dedicas?** ist die übliche Frage nach dem Beruf, einfacher: **¿En qué trabajas?**` },
    woerter: `¿a qué te dedicas? = was machst du beruflich?
el profesor = der Lehrer
la profesora = die Lehrerin
la enfermera = die Krankenpflegerin
el médico = der Arzt
el informático = der Informatiker
el hospital = das Krankenhaus
la oficina = das Büro
en casa = zu Hause`,
    saetze: `¿A qué te dedicas? = Was machst du beruflich?
Soy profesora. = Ich bin Lehrerin.
Trabajo en una oficina. = Ich arbeite in einem Büro.
Trabajo en casa. = Ich arbeite zu Hause.`,
    uebungen: `L: Soy [profesora]. = Ich bin Lehrerin. | una profesora; profesor | Beruf ohne Artikel, Frau → profesora.
L: Mi padre es [médico]. = Mein Vater ist Arzt. | un médico; médica | Kein Artikel bei Berufen nach ser.
L: Trabajo [en] un hospital. = Ich arbeite in einem Krankenhaus. | a; de | arbeiten in = trabajar en.
B: Trabajo en una oficina. = Ich arbeite in einem Büro. + un, de
D: 1 | Me levanto a las siete. ; Me gusta leer. | Auf „¿A qué te dedicas?“ nennt man den Beruf: „Soy …“.
T: ¿A qué te dedicas? / ¿En qué trabajas? = Was machst du beruflich?
T: Soy médico. = Ich bin Arzt.
S: Trabajo en una oficina.`,
  },
  {
    id: 'e9l3', titel: 'Wo wohnst du?',
    intro: 'Wohnen und leben – mit den Verben auf -ir.',
    dialog: `Andrés: ¿Dónde vives? = Wo wohnst du?
Julia: Vivo en Múnich con mi pareja. ¿Y tú? = Ich wohne mit meinem Partner in München. Und du?
Andrés: Vivo en Valencia, cerca del mar. = Ich wohne in Valencia, in der Nähe des Meeres.
Julia: ¡Qué bonito! = Wie schön!`,
    regel: { titel: 'Präsens der Verben auf -ir', text: `**vivir** (wohnen, leben):

| yo | vivo |
| tú | vives |
| él / ella / usted | vive |
| nosotros | vivimos |
| vosotros | vivís |
| ellos / ustedes | viven |

Fast wie bei -er – nur **nosotros -imos** und **vosotros -ís**.
Genauso: escribir (schreiben), abrir (öffnen), compartir (teilen).` },
    woerter: `vivir = wohnen, leben
escribir = schreiben
abrir = öffnen
el piso = die Wohnung # Lateinamerika: el departamento / el apartamento
la pareja = der Partner / die Partnerin
el mar = das Meer
la ciudad = die Stadt
el pueblo = das Dorf`,
    saetze: `¿Dónde vives? = Wo wohnst du?
Vivo en Múnich. = Ich wohne in München.
Vivimos en un piso pequeño. = Wir wohnen in einer kleinen Wohnung.
La tienda abre a las diez. = Der Laden öffnet um zehn.`,
    uebungen: `L: Yo [vivo] en Berlín. = Ich wohne in Berlin. | vives; vive | yo → Endung -o.
L: Nosotros [vivimos] en un pueblo. = Wir wohnen in einem Dorf. | vivemos; viven | Bei -ir: nosotros → -imos (nicht -emos).
L: ¿[Escribes] mucho? = Schreibst du viel? | Escribo; Escriben | tú → Endung -es.
L: La farmacia [abre] a las nueve. = Die Apotheke öffnet um neun. | abro; abren | Eine Sache (Singular) → abre.
B: Vivimos en un piso pequeño. = Wir wohnen in einer kleinen Wohnung. + vivo, una
D: 2 | Soy enfermera. ; Me levanto tarde. | Auf „¿Y tú?“ nach dem Wohnort: „Vivo en …“.
T: ¿Dónde vives? = Wo wohnst du?
S: Vivo en Valencia, cerca del mar.`,
  },
  {
    id: 'e9l4', titel: 'Am Abend',
    intro: 'Abendessen um neun? In Spanien ganz normal. Dazu: unregelmäßige ich-Formen.',
    dialog: `Carla: ¿Qué haces por la noche? = Was machst du abends?
Tom: Ceno a las nueve y después veo una serie. = Ich esse um neun zu Abend und danach schaue ich eine Serie.
Carla: ¿A las nueve? ¡Qué tarde! = Um neun? So spät!
Tom: En España es normal. Los viernes salgo con amigos. = In Spanien ist das normal. Freitags gehe ich mit Freunden aus.`,
    regel: { titel: 'Unregelmäßige ich-Formen', text: `Bei manchen Verben ist nur die **ich-Form** anders:

| hacer (machen) | hago |
| salir (ausgehen) | salgo |
| poner (stellen, legen) | pongo |
| ver (sehen) | veo |
| tener (haben) | tengo |
| conocer (kennen) | conozco |

Der Rest ist meist regelmäßig: haces, hace, sales, sale …

Kultur: In Spanien isst man oft erst zwischen **21 und 22 Uhr** zu Abend.` },
    woerter: `cenar = zu Abend essen
la cena = das Abendessen
ver = sehen, schauen
la serie = die Serie
salir = ausgehen, weggehen
hago = ich mache
después = danach
acostarse = ins Bett gehen
por la noche = abends, nachts`,
    saetze: `¿Qué haces por la noche? = Was machst du abends?
Ceno a las nueve. = Ich esse um neun zu Abend.
Los viernes salgo con amigos. = Freitags gehe ich mit Freunden aus.
Me acuesto a las doce. = Ich gehe um zwölf ins Bett.`,
    uebungen: `L: Los sábados [salgo] con amigos. = Samstags gehe ich mit Freunden aus. | salo; sales | salir: ich-Form unregelmäßig → salgo.
L: ¿Qué [haces] hoy? = Was machst du heute? | hago; hace | tú → haces (nur die ich-Form ist unregelmäßig).
L: Yo [hago] la cena. = Ich mache das Abendessen. | haco; hace | hacer → hago.
L: Por la noche [veo] una serie. = Abends schaue ich eine Serie. | vo; ves | ver → veo.
B: Ceno a las nueve. = Ich esse um neun zu Abend. + cenas, son
D: 1 | Me levanto a las siete. ; Vivo en Madrid. | Auf „¿Qué haces por la noche?“ erzählt man, was man abends macht.
T: ¿Qué haces por la noche? = Was machst du abends?
S: Los viernes salgo con amigos.`,
  },
  ],
},
{
  id: 'e10', titel: 'Verabredungen', kurz: 'Treffen',
  ziel: 'Ich kann mich verabreden, Zeit und Ort ausmachen, absagen und über Pläne sprechen.',
  lektionen: [
  {
    id: 'e10l1', titel: 'Hast du Lust?',
    intro: 'Jemanden einladen – mit dem Verb ir (gehen).',
    dialog: `Marcos: ¿Qué haces el sábado? = Was machst du am Samstag?
Elena: Nada especial. ¿Por qué? = Nichts Besonderes. Warum?
Marcos: ¿Vamos al cine? = Gehen wir ins Kino?
Elena: ¡Vale! Buena idea. = Okay! Gute Idee.`,
    regel: { titel: 'ir – gehen, fahren', text: `**ir** ist ganz unregelmäßig:

| yo | voy |
| tú | vas |
| él / ella / usted | va |
| nosotros | vamos |
| vosotros | vais |
| ellos / ustedes | van |

**ir a** + Ort: Voy **a la** playa. Voy **al** cine (a + el = al).
**¿Vamos …?** = Gehen wir …? – perfekt für Einladungen.` },
    woerter: `ir = gehen, fahren
voy = ich gehe
¿vamos …? = gehen wir …?
el teatro = das Theater
el parque = der Park
nada especial = nichts Besonderes
buena idea = gute Idee
de acuerdo = einverstanden`,
    saetze: `¿Qué haces el sábado? = Was machst du am Samstag?
¿Vamos al cine? = Gehen wir ins Kino?
¡Buena idea! = Gute Idee!
Voy a la playa con mis amigos. = Ich gehe mit meinen Freunden an den Strand.`,
    uebungen: `L: Yo [voy] al cine. = Ich gehe ins Kino. | vas; va | ich → voy.
L: ¿[Vamos] a la playa? = Gehen wir an den Strand? | Voy; Van | wir → vamos.
L: Mis amigos [van] al concierto. = Meine Freunde gehen zum Konzert. | vamos; va | sie (Plural) → van.
L: ¿Vamos [al] teatro? = Gehen wir ins Theater? | a el; a la | a + el = al.
B: ¿Vamos al cine el sábado? = Gehen wir am Samstag ins Kino? + a, los
D: 3 | No entiendo. ; Tengo dos hijos. | Zusagen: „¡Vale!“, „¡De acuerdo!“, „¡Buena idea!“.
T: ¡Buena idea! = Gute Idee!
S: ¿Qué haces el sábado?`,
  },
  {
    id: 'e10l2', titel: 'Wann und wo?',
    intro: 'Treffpunkt und Uhrzeit ausmachen – mit „quedar“.',
    dialog: `Elena: ¿A qué hora quedamos? = Um wie viel Uhr treffen wir uns?
Marcos: ¿A las ocho? La película empieza a las ocho y media. = Um acht? Der Film fängt um halb neun an.
Elena: Perfecto. ¿Dónde quedamos? = Perfekt. Wo treffen wir uns?
Marcos: Delante del cine. ¡Hasta el sábado! = Vor dem Kino. Bis Samstag!`,
    regel: { titel: 'quedar – sich treffen', text: `**quedar** = sich verabreden, sich treffen (in Spanien sehr häufig):
- ¿**Quedamos**? – Treffen wir uns?
- ¿A qué hora **quedamos**? ¿Dónde **quedamos**?

Lateinamerika sagt eher: **¿Nos vemos?** – ¿A qué hora nos vemos?

Ortsangaben: **delante de** (vor), **detrás de** (hinter), **en** (in / an / auf): en la plaza.
**empezar** (anfangen) ändert den Stamm: e → ie → la película **empieza**.` },
    woerter: `quedar = sich treffen, sich verabreden
delante de = vor
detrás de = hinter
la plaza = der Platz
empezar = anfangen
¡hasta el sábado! = bis Samstag!
¿nos vemos? = sehen wir uns?
perfecto = perfekt`,
    saetze: `¿A qué hora quedamos? = Um wie viel Uhr treffen wir uns?
¿Dónde quedamos? = Wo treffen wir uns?
Quedamos delante del cine. = Wir treffen uns vor dem Kino.
La película empieza a las ocho. = Der Film fängt um acht an.`,
    uebungen: `L: ¿A qué hora [quedamos]? = Um wie viel Uhr treffen wir uns? | quedo; quedan | wir → quedamos.
L: Quedamos [delante del] cine. = Wir treffen uns vor dem Kino. | delante el; delante de la | delante de + el → delante del.
L: La película [empieza] a las nueve. = Der Film fängt um neun an. | empeza; empiezo | empezar: e → ie → empieza.
B: Quedamos delante del cine. = Wir treffen uns vor dem Kino. + de, la
D: 3 | Son las dos. ; Me encanta. | Auf „¿Dónde quedamos?“ nennt man einen Ort: „Delante de …“, „En …“.
T: ¿Dónde quedamos? / ¿Dónde nos vemos? = Wo treffen wir uns?
S: ¿A qué hora quedamos?`,
  },
  {
    id: 'e10l3', titel: 'Absagen und Neues vorschlagen',
    intro: 'Freundlich absagen – mit poder (können) und tener que (müssen).',
    dialog: `Iker: ¿Quedamos mañana para tomar algo? = Treffen wir uns morgen auf einen Drink?
Nora: Lo siento, mañana no puedo. Tengo que trabajar. = Tut mir leid, morgen kann ich nicht. Ich muss arbeiten.
Iker: ¡Qué pena! ¿Y el domingo? = Wie schade! Und am Sonntag?
Nora: El domingo sí puedo. ¿Te va bien a las seis? = Am Sonntag kann ich. Passt es dir um sechs?`,
    regel: { titel: 'poder und tener que', text: `**poder** (können) – o wird zu **ue**:

| yo | puedo |
| tú | puedes |
| él / ella / usted | puede |
| nosotros | podemos |
| ellos / ustedes | pueden |

**tener que** + Grundform = müssen: **Tengo que** trabajar. (Ich muss arbeiten.)
Absage-Formel: **Lo siento, no puedo.** + Grund.` },
    woerter: `poder = können
puedo = ich kann
tener que = müssen
¡qué pena! = wie schade!
otro día = an einem anderen Tag
tomar algo = etwas trinken gehen
¿te va bien? = passt es dir?`,
    saetze: `Lo siento, no puedo. = Tut mir leid, ich kann nicht.
Tengo que trabajar. = Ich muss arbeiten.
¡Qué pena! = Wie schade!
¿Quedamos otro día? = Treffen wir uns an einem anderen Tag?`,
    uebungen: `L: Mañana no [puedo]. = Morgen kann ich nicht. | podo; puede | poder: o → ue → puedo.
L: [Tengo] que estudiar. = Ich muss lernen. | Tiene; Debo | müssen = tener que → tengo que.
L: ¿[Puedes] el domingo? = Kannst du am Sonntag? | Podes; Puedo | tú → puedes.
B: Lo siento, tengo que trabajar. = Tut mir leid, ich muss arbeiten. + puedo, de
D: 1 | ¡Vale, perfecto! ; Me gusta el cine. | Eine freundliche Absage: „Lo siento, no puedo …“ + Grund.
T: ¡Qué pena! = Wie schade!
S: ¿Quedamos otro día?`,
  },
  {
    id: 'e10l4', titel: 'Pläne machen',
    intro: 'Über die Zukunft sprechen – mit einem ganz einfachen Trick: ir a + Grundform.',
    dialog: `Vera: ¿Qué vas a hacer este fin de semana? = Was machst du dieses Wochenende?
Hugo: Voy a visitar a mis padres. ¿Y tú? = Ich besuche meine Eltern. Und du?
Vera: Voy a ir a la playa y voy a descansar. = Ich fahre an den Strand und ruhe mich aus.
Hugo: ¡Qué bien! Que lo pases bien. = Wie schön! Viel Spaß.`,
    regel: { titel: 'ir a + Grundform = Zukunft', text: `Die einfachste Zukunft: **ir** (voy, vas, va …) + **a** + Grundform.
- **Voy a** comer. – Ich werde essen.
- ¿Qué **vas a** hacer? – Was wirst du machen?
- **Vamos a** viajar. – Wir werden reisen.

Bei Personen als Objekt steht ein **a**: Visito **a** mis padres.` },
    woerter: `visitar = besuchen
descansar = sich ausruhen
aprender = lernen
este fin de semana = dieses Wochenende
el próximo año = nächstes Jahr
esta noche = heute Abend
¡que lo pases bien! = viel Spaß!`,
    saetze: `¿Qué vas a hacer? = Was wirst du machen?
Voy a visitar a mis padres. = Ich werde meine Eltern besuchen.
Esta noche voy a descansar. = Heute Abend ruhe ich mich aus.
El próximo año voy a viajar a México. = Nächstes Jahr reise ich nach Mexiko.`,
    uebungen: `L: Voy [a] comer. = Ich werde essen. | de; en | ir a + Grundform: voy a comer.
L: Mañana [vamos] a viajar. = Morgen werden wir reisen. | vais; voy | wir → vamos a …
L: ¿Qué [vas] a hacer? = Was wirst du machen? | voy; va | du → vas a …
L: Visito [a] mis padres. = Ich besuche meine Eltern. | de; en | Vor Personen als Objekt steht „a“: visitar a …
B: Voy a visitar a mis padres. = Ich werde meine Eltern besuchen. + de, vas
D: 3 | No puedo. ; Tengo que trabajar. | Gute Wünsche: „¡Que lo pases bien!“
T: ¿Qué vas a hacer? = Was wirst du machen?
S: El próximo año voy a viajar a México.`,
  },
  ],
},
{
  id: 'e11', titel: 'Wie geht’s? – Befinden und Wetter', kurz: 'Befinden',
  ziel: 'Ich kann sagen, wie es mir geht, übers Wetter reden und ser und estar unterscheiden.',
  lektionen: [
  {
    id: 'e11l1', titel: 'Wie fühlst du dich?',
    intro: 'Müde, krank, froh – Zustände mit estar. Und: Was tut weh?',
    dialog: `Lola: ¿Qué te pasa? Estás muy pálido. = Was ist los? Du bist sehr blass.
David: Estoy cansado y me duele la cabeza. = Ich bin müde und habe Kopfschmerzen.
Lola: ¿Estás enfermo? = Bist du krank?
David: Creo que sí. Voy a ir a la cama. = Ich glaube schon. Ich gehe ins Bett.`,
    regel: { titel: 'estar für Zustände – doler für Schmerzen', text: `Wie es dir **gerade** geht, sagst du mit **estar**:
- **Estoy** cansado / cansada. – Ich bin müde.
- **Está** enferma. – Sie ist krank.

Schmerzen funktionieren wie gustar:
- **Me duele** la cabeza. – Mir tut der Kopf weh.
- **Me duelen** los pies. – Mir tun die Füße weh.` },
    woerter: `¿qué te pasa? = was ist los (mit dir)?
cansado = müde
enfermo = krank
contento = froh, zufrieden
nervioso = nervös
me duele = es tut mir weh
la cabeza = der Kopf
el estómago = der Magen
la cama = das Bett
creo que sí = ich glaube schon`,
    saetze: `¿Qué te pasa? = Was ist los?
Estoy cansado. = Ich bin müde.
Me duele la cabeza. = Ich habe Kopfschmerzen.
¿Estás bien? = Geht es dir gut?`,
    uebungen: `L: [Estoy] muy cansada. = Ich bin sehr müde. | Soy; Tengo | Zustand oder Gefühl → estar.
L: Me [duele] la cabeza. = Mir tut der Kopf weh. | duelen; dolor | Ein Körperteil → duele.
L: Me [duelen] los pies. = Mir tun die Füße weh. | duele; duelo | Mehrere (Plural) → duelen, wie bei gustan.
L: Ana está [enferma]. = Ana ist krank. | enfermo; enfermas | Ana ist eine Frau → enferma.
B: Me duele la cabeza. = Ich habe Kopfschmerzen. + duelen, el
D: 1 | Me gusta la música. ; Vivo en Madrid. | Auf „¿Qué te pasa?“ sagt man, wie es einem geht: „Estoy …“, „Me duele …“.
T: Estoy cansado. / Estoy cansada. = Ich bin müde.
S: ¿Qué te pasa?`,
  },
  {
    id: 'e11l2', titel: 'Das Wetter',
    intro: 'Smalltalk-Thema Nummer eins: Sonne, Regen, Hitze.',
    dialog: `Isa: ¿Qué tiempo hace hoy en Madrid? = Wie ist heute das Wetter in Madrid?
Javi: Hace sol y mucho calor. ¡Treinta y cinco grados! = Die Sonne scheint und es ist sehr heiß. 35 Grad!
Isa: Aquí en Hamburgo llueve y hace frío. = Hier in Hamburg regnet es und es ist kalt.
Javi: ¡Ven a España! = Komm nach Spanien!`,
    regel: { titel: 'Wetter mit hacer', text: `Die meisten Wetter-Ausdrücke bildet man mit **hace**:
- **hace** sol, **hace** calor, **hace** frío, **hace** viento
- **hace** buen / mal tiempo

Ohne hace:
- **llueve** (es regnet), **nieva** (es schneit), **está nublado** (es ist bewölkt)

Vor einem Nomen steht **mucho**, nicht muy: hace **mucho** calor.
Achtung: **tengo calor** = mir ist heiß (es geht um die Person).` },
    woerter: `¿qué tiempo hace? = wie ist das Wetter?
hace sol = die Sonne scheint
hace calor = es ist heiß
hace frío = es ist kalt
hace viento = es ist windig
llueve = es regnet
nieva = es schneit
está nublado = es ist bewölkt
hace buen tiempo = es ist schönes Wetter`,
    saetze: `¿Qué tiempo hace hoy? = Wie ist das Wetter heute?
Hace mucho calor. = Es ist sehr heiß.
Llueve y hace frío. = Es regnet und es ist kalt.
Hace buen tiempo. = Es ist schönes Wetter.`,
    uebungen: `L: [Hace] mucho frío. = Es ist sehr kalt. | Es; Está | Wetter mit „hace“.
L: Hoy [llueve]. = Heute regnet es. | hace lluvia; está llueve | es regnet = llueve, ohne hace.
L: Está [nublado]. = Es ist bewölkt. | nubla; sol | bewölkt = está nublado.
L: Hace [mucho] calor. = Es ist sehr heiß. | muy; muchos | Vor einem Nomen (calor) steht „mucho“, nicht „muy“.
B: Hoy hace buen tiempo. = Heute ist schönes Wetter. + mal, es
D: 1 | Estoy cansado. ; Me llamo Ana. | Auf „¿Qué tiempo hace?“ antwortet man mit „Hace …“, „Llueve“ …
T: Hace frío. = Es ist kalt.
S: ¿Qué tiempo hace hoy?`,
  },
  {
    id: 'e11l3', titel: 'ser oder estar?',
    intro: 'Die große Frage aller Spanisch-Anfänger – hier ganz einfach zusammengefasst.',
    dialog: `Mario: ¿Cómo es tu nuevo piso? = Wie ist deine neue Wohnung?
Kim: Es pequeño, pero muy bonito. Está en el centro. = Sie ist klein, aber sehr hübsch. Sie liegt im Zentrum.
Mario: ¿Y cómo estás tú? = Und wie geht es dir?
Kim: Estoy muy contenta. = Ich bin sehr froh.`,
    regel: { titel: 'ser oder estar – Überblick', text: `**ser** – wer oder was jemand **ist**:
- Name, Herkunft: Soy Ana. Es alemán.
- Beruf: Es médica.
- Eigenschaften: Es alto. El piso es pequeño.
- Uhrzeit: Son las tres.

**estar** – **wo** etwas ist und **wie** es jemandem **geht**:
- Ort: Está en Madrid.
- Zustand, Gefühl: Estoy cansado. Está contenta.

Merksatz: **Wie du bist → ser. Wie es dir geht und wo du bist → estar.**

Manche Wörter ändern die Bedeutung: es aburrido (langweilig) / está aburrido (gelangweilt).` },
    woerter: `el centro = das Zentrum
nuevo = neu
bonito = hübsch, schön
pequeño = klein
grande = groß (Dinge)
aburrido = langweilig (ser) / gelangweilt (estar)`,
    saetze: `Es pequeño, pero muy bonito. = Es ist klein, aber sehr hübsch.
Está en el centro. = Es liegt im Zentrum.
Estoy muy contenta. = Ich bin sehr froh.
La película es aburrida. = Der Film ist langweilig.`,
    uebungen: `L: Madrid [está] en el centro de España. = Madrid liegt in der Mitte Spaniens. | es; son | Ort → estar.
L: Mi madre [es] médica. = Meine Mutter ist Ärztin. | está; estoy | Beruf → ser.
L: Hoy [estoy] nervioso. = Heute bin ich nervös. | soy; es | Gefühl gerade jetzt → estar.
L: Ya [son] las diez. = Es ist schon zehn Uhr. | están; es | Uhrzeit → ser; ab zwei Uhr „son“.
L: Mi casa [es] grande. = Mein Haus ist groß. | está; están | Eigenschaft → ser.
B: Mi piso está en el centro. = Meine Wohnung liegt im Zentrum. + es, la
D: 3 | Es muy bonito. ; Es en el centro. | „¿Cómo estás?“ fragt nach dem Befinden → Antwort mit estar.
T: Estoy muy contento. / Estoy muy contenta. = Ich bin sehr froh.
S: Es pequeño, pero muy bonito.`,
  },
  ],
},
{
  id: 'e12', titel: 'Auf Reisen', kurz: 'Reisen',
  ziel: 'Ich komme im Hotel und am Bahnhof zurecht und kann in kleinen Notfällen um Hilfe bitten.',
  lektionen: [
  {
    id: 'e12l1', titel: 'Im Hotel',
    intro: 'Einchecken, Zimmer, Frühstück – und Verben mit Stammwechsel e → ie.',
    dialog: `Recepcionista: Buenas tardes, ¿en qué puedo ayudarle? = Guten Tag, wie kann ich Ihnen helfen?
Anna: Hola, tengo una reserva a nombre de Anna Weber. = Hallo, ich habe eine Reservierung auf den Namen Anna Weber.
Recepcionista: Sí, una habitación doble para tres noches. Aquí tiene la llave. = Ja, ein Doppelzimmer für drei Nächte. Hier ist der Schlüssel.
Anna: Gracias. ¿El desayuno está incluido? = Danke. Ist das Frühstück inbegriffen?
Recepcionista: Sí, de siete a diez. = Ja, von sieben bis zehn.`,
    regel: { titel: 'querer: e → ie', text: `Bei manchen Verben wird das **e** im Stamm zu **ie** – aber nur in den betonten Formen:

| yo | quiero |
| tú | quieres |
| él / ella / usted | quiere |
| nosotros | queremos |
| vosotros | queréis |
| ellos / ustedes | quieren |

Genauso: empezar (empiezo), preferir (prefiero), cerrar (cierro).
**necesitar** (brauchen) ist regelmäßig: necesito, necesitas …` },
    woerter: `la habitación = das Zimmer
individual = Einzel- (Zimmer)
doble = Doppel- (Zimmer)
la noche = die Nacht
la llave = der Schlüssel
incluido = inbegriffen
necesitar = brauchen
querer = wollen, möchten
la toalla = das Handtuch
el ascensor = der Aufzug`,
    saetze: `Quiero una habitación doble. = Ich möchte ein Doppelzimmer.
Tengo una reserva a nombre de Weber. = Ich habe eine Reservierung auf den Namen Weber.
¿El desayuno está incluido? = Ist das Frühstück inbegriffen?
Necesito otra toalla. = Ich brauche noch ein Handtuch.`,
    uebungen: `L: [Quiero] una habitación individual. = Ich möchte ein Einzelzimmer. | Quero; Quieremos | querer: e → ie → quiero.
L: Nosotros [queremos] dos habitaciones. = Wir möchten zwei Zimmer. | quieremos; quieren | Bei „nosotros“ kein Stammwechsel: queremos.
L: ¿El desayuno está [incluido]? = Ist das Frühstück inbegriffen? | incluida; incluidos | desayuno ist männlich → incluido.
L: Una habitación [doble] para dos noches. = Ein Doppelzimmer für zwei Nächte. | doblo; dobles | Doppelzimmer = habitación doble.
B: Quiero una habitación doble. = Ich möchte ein Doppelzimmer. + individual, un
D: 1 | Somos dos. ; ¿Cuánto es? | An der Rezeption: „Tengo una reserva a nombre de …“.
T: Necesito una toalla. = Ich brauche ein Handtuch.
S: ¿El desayuno está incluido?`,
  },
  {
    id: 'e12l2', titel: 'Mit Zug und Bus',
    intro: 'Fahrkarten kaufen und Abfahrtszeiten verstehen – Stammwechsel o → ue.',
    dialog: `Lukas: Un billete de ida y vuelta para Toledo, por favor. = Eine Hin- und Rückfahrkarte nach Toledo, bitte.
Taquillera: ¿Para hoy? = Für heute?
Lukas: Sí. ¿A qué hora sale el próximo tren? = Ja. Wann fährt der nächste Zug?
Taquillera: Sale a las once y cuarto, del andén tres. = Er fährt um Viertel nach elf, von Gleis drei.
Lukas: ¿Y cuánto tarda? = Und wie lange dauert die Fahrt?
Taquillera: Unos treinta minutos. = Etwa dreißig Minuten.`,
    regel: { titel: 'Stammwechsel o → ue', text: `Bei manchen Verben wird **o** zu **ue** – wieder nur in den betonten Formen:
- volver (zurückkommen): **vuelvo**, vuelves, vuelve, volvemos, volvéis, vuelven
- poder: puedo · costar: cuesta · dormir: duermo

**nosotros** und **vosotros** behalten das o: **volvemos**, podemos.

Lateinamerika: Fahrkarte = **el boleto** (Spanien: el billete).` },
    woerter: `el billete = die Fahrkarte # Lateinamerika: el boleto
de ida y vuelta = hin und zurück
el tren = der Zug
el autobús = der Bus
el andén = das Gleis, der Bahnsteig
llegar = ankommen
volver = zurückkommen
tardar = (Zeit) brauchen, dauern
próximo = nächster`,
    saetze: `Un billete de ida y vuelta, por favor. = Eine Hin- und Rückfahrkarte, bitte.
¿A qué hora sale el próximo tren? = Wann fährt der nächste Zug?
¿De qué andén sale? = Von welchem Gleis fährt er ab?
Vuelvo el domingo. = Ich komme am Sonntag zurück.`,
    uebungen: `L: [Vuelvo] el lunes. = Ich komme am Montag zurück. | Volvo; Vuelve | volver: o → ue → vuelvo.
L: ¿Cuánto [cuesta] el billete? = Wie viel kostet die Fahrkarte? | costa; cuestan | costar: o → ue → cuesta.
L: Nosotros [volvemos] mañana. = Wir kommen morgen zurück. | vuelvemos; vuelven | Bei „nosotros“ kein Stammwechsel.
L: ¿A qué hora [llega] el tren? = Wann kommt der Zug an? | llegan; llego | der Zug (er) → llega.
B: ¿A qué hora sale el próximo tren? = Wann fährt der nächste Zug? + llega, autobús
D: 3 | Sí, para hoy. ; Un billete, por favor. | Auf „¿A qué hora sale …?“ antwortet man mit „Sale a las …“.
T: Un billete de ida y vuelta, por favor. = Eine Hin- und Rückfahrkarte, bitte.
S: ¿De qué andén sale?`,
  },
  {
    id: 'e12l3', titel: 'Kleine Notfälle',
    intro: 'Hoffentlich nie nötig – aber gut zu wissen: um Hilfe bitten.',
    dialog: `Anna: ¡Perdone! ¡Necesito ayuda! = Entschuldigung! Ich brauche Hilfe!
Policía: ¿Qué ha pasado? = Was ist passiert?
Anna: He perdido mi bolso. Mi pasaporte está dentro. = Ich habe meine Handtasche verloren. Mein Pass ist darin.
Policía: Tranquila. Vamos a la comisaría. = Ganz ruhig. Wir gehen zur Polizeiwache.`,
    regel: { titel: 'Sätze als feste Bausteine', text: `Manche Sätze lernst du am besten als **Ganzes** – die Grammatik dahinter kommt später:
- **He perdido** … = Ich habe … verloren.
- **Me han robado** … = Man hat mir … gestohlen.
- **¡Llame a** un médico! = Rufen Sie einen Arzt!

Notruf in Spanien (und der ganzen EU): **112**.` },
    woerter: `¡ayuda! = Hilfe!
necesito ayuda = ich brauche Hilfe
he perdido = ich habe verloren
el bolso = die Handtasche
el pasaporte = der Reisepass
la cartera = die Brieftasche
el móvil = das Handy # Lateinamerika: el celular
la comisaría = die Polizeiwache
llamar = rufen, anrufen`,
    saetze: `¡Necesito ayuda! = Ich brauche Hilfe!
He perdido mi pasaporte. = Ich habe meinen Pass verloren.
Me han robado el móvil. = Man hat mir das Handy gestohlen.
¡Llame a un médico, por favor! = Rufen Sie bitte einen Arzt!
¿Dónde está el hospital más cercano? = Wo ist das nächste Krankenhaus?`,
    uebungen: `L: He perdido mi [pasaporte]. = Ich habe meinen Pass verloren. | pasaportes; pasaporta | Pass = el pasaporte.
L: ¡Necesito [ayuda]! = Ich brauche Hilfe! | ayudo; ayudar | Hilfe (Nomen) = la ayuda.
L: Me han robado [el] móvil. = Man hat mir das Handy gestohlen. | la; los | móvil ist männlich → el móvil.
B: He perdido mi cartera. = Ich habe meine Brieftasche verloren. + mis, el
D: 2 | Hace calor. ; Somos dos. | Auf „¿Qué ha pasado?“ erklärt man das Problem.
T: ¡Necesito ayuda! = Ich brauche Hilfe!
S: ¿Dónde está el hospital más cercano?`,
  },
  ],
},
];
