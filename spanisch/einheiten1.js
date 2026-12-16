// Kursinhalte Teil 1: Einheiten 1–6 (Niveau A1). Format siehe kurs.js.
export const EINHEITEN_1 = [
{
  id: 'e1', titel: '¡Hola! – Sich vorstellen', kurz: 'Vorstellen',
  ziel: 'Ich kann jemanden begrüßen, mich vorstellen und sagen, woher ich komme.',
  lektionen: [
  {
    id: 'e1l1', titel: 'Begrüßen und verabschieden',
    intro: 'Die ersten Wörter: So grüßt man sich in Spanien – morgens, nachmittags und abends.',
    dialog: `Ana: ¡Hola! Buenos días. = Hallo! Guten Morgen.
Pablo: ¡Buenos días! ¿Qué tal? = Guten Morgen! Wie geht's?
Ana: Muy bien, gracias. ¿Y tú? = Sehr gut, danke. Und dir?
Pablo: Bien, gracias. ¡Hasta luego! = Gut, danke. Bis später!
Ana: ¡Adiós! = Tschüss!`,
    regel: { titel: 'Aussprache: fast wie geschrieben', text: `Spanisch spricht man fast so, wie man es schreibt. Die Vokale **a, e, i, o, u** sind immer klar und kurz – nie verschluckt.

- Das **h** ist immer stumm: hola klingt wie „ola“, hasta wie „asta“.
- Fragen und Ausrufe haben ein Zeichen **am Anfang** – auf dem Kopf: **¿**Qué tal**?** und **¡**Hola**!**
- Betonung: Wörter auf Vokal, n oder s betont man auf der vorletzten Silbe (bu**e**nos, gr**a**cias). Ein Akzent zeigt eine Ausnahme: adi**ó**s.
- Buenos días gilt bis zum Mittagessen (ca. 14 Uhr), danach buenas tardes, ab Dunkelheit buenas noches.` },
    woerter: `hola = hallo
buenos días = guten Morgen / guten Tag
buenas tardes = guten Tag (nachmittags)
buenas noches = guten Abend / gute Nacht
adiós = tschüss / auf Wiedersehen
hasta luego = bis später
gracias = danke
muy bien = sehr gut`,
    saetze: `¿Qué tal? = Wie geht's?
Muy bien, gracias. ¿Y tú? = Sehr gut, danke. Und dir?
¡Hasta luego! = Bis später!
Buenas tardes, ¿qué tal? = Guten Tag, wie geht's?`,
    uebungen: `B: Muy bien, gracias. = Sehr gut, danke. + hola, tardes
L: Buenas [noches], ¿qué tal? = Guten Abend, wie geht's? | días; tarde | Abends sagt man „buenas noches“ – das gilt für „guten Abend“ und „gute Nacht“.
L: ¡Hola! ¿[Qué] tal? = Hallo! Wie geht's? | Cómo; Dónde | „¿Qué tal?“ ist die feste Wendung für „Wie geht's?“.
D: 2 | ¡Buenas noches! ; ¡Hasta luego! | Auf „¿Qué tal?“ antwortet man mit „bien“ oder „muy bien“.
T: Hola, ¿qué tal? = Hallo, wie geht's?
T: Gracias, hasta luego. = Danke, bis später!
S: Muy bien, gracias. ¿Y tú?`,
  },
  {
    id: 'e1l2', titel: 'Wie heißt du?',
    intro: 'Namen austauschen und „Freut mich“ sagen – dabei lernst du gleich, dass Spanisch männliche und weibliche Endungen hat.',
    dialog: `Lukas: Hola, ¿cómo te llamas? = Hallo, wie heißt du?
Carmen: Me llamo Carmen. ¿Y tú? = Ich heiße Carmen. Und du?
Lukas: Soy Lukas. Encantado. = Ich bin Lukas. Freut mich.
Carmen: Encantada, Lukas. = Freut mich, Lukas.`,
    regel: { titel: 'encantado oder encantada?', text: `Viele spanische Wörter enden bei Männern auf **-o** und bei Frauen auf **-a**. Wer spricht, entscheidet:

- Lukas (Mann) sagt: **Encantado.**
- Carmen (Frau) sagt: **Encantada.**
- **Mucho gusto** passt für alle – in Lateinamerika sehr üblich.

„Me llamo …“ heißt wörtlich „ich nenne mich …“. Genauso gut: **Soy …** (ich bin …).` },
    woerter: `me llamo = ich heiße
soy = ich bin
encantado = freut mich (ein Mann sagt das)
encantada = freut mich (eine Frau sagt das)
mucho gusto = sehr erfreut
yo = ich
tú = du # mit Akzent! Ohne Akzent heißt tu „dein“.
y = und`,
    saetze: `¿Cómo te llamas? = Wie heißt du?
Me llamo Carmen. = Ich heiße Carmen.
Soy Lukas. Encantado. = Ich bin Lukas. Freut mich.
¿Y tú? = Und du?`,
    uebungen: `B: Me llamo Lukas. = Ich heiße Lukas. + soy, te
B: ¿Cómo te llamas? = Wie heißt du? + me, qué
L: Soy Ana. [Encantada]. = Ich bin Ana. Freut mich. | Encantado; Encantados | Ana ist eine Frau, deshalb „encantada“ mit -a.
L: [Me] llamo Pablo. = Ich heiße Pablo. | Te; Se | „me llamo“ = ich heiße (wörtlich: ich nenne mich).
D: 1 | Muy bien, gracias. ; ¡Hasta luego! | Auf „¿Cómo te llamas?“ antwortet man mit „Me llamo …“.
T: Me llamo Tom. = Ich heiße Tom.
T: ¿Y tú? = Und du?
S: Me llamo Carmen. ¿Y tú?`,
  },
  {
    id: 'e1l3', titel: 'Woher kommst du?',
    intro: 'Herkunft und Nationalität – und dein erstes wichtiges Verb: ser (sein).',
    dialog: `Marta: ¿De dónde eres? = Woher kommst du?
Jonas: Soy de Alemania, de Hamburgo. ¿Y tú? = Ich komme aus Deutschland, aus Hamburg. Und du?
Marta: Soy de España, de Sevilla. = Ich komme aus Spanien, aus Sevilla.
Jonas: ¡Qué bien! Sevilla es muy bonita. = Wie schön! Sevilla ist sehr hübsch.`,
    regel: { titel: 'ser – sein', text: `Mit **ser** sagst du, wer du bist und woher du kommst. **ser de** = kommen aus.

| yo | soy | ich bin |
| tú | eres | du bist |
| él / ella / usted | es | er / sie ist, Sie sind |

Die Pronomen (yo, tú …) lässt man meistens weg – die Verbform zeigt schon, wer gemeint ist: **Soy de Berlín.**

Nationalitäten schreibt man klein und sie haben männliche und weibliche Form: alemán / alemana, español / española.` },
    woerter: `¿de dónde? = woher?
Alemania = Deutschland
España = Spanien
Austria = Österreich
Suiza = die Schweiz
alemán = deutsch / Deutscher
alemana = deutsch / Deutsche
español = spanisch / Spanier`,
    saetze: `¿De dónde eres? = Woher kommst du?
Soy de Alemania. = Ich komme aus Deutschland.
Soy alemán. = Ich bin Deutscher.
Soy alemana. = Ich bin Deutsche.`,
    uebungen: `L: Yo [soy] de Berlín. = Ich komme aus Berlin. | eres; es | Zu „yo“ (ich) gehört „soy“.
L: ¿De dónde [eres]? = Woher kommst du? | soy; es | Zu „tú“ (du) gehört „eres“.
L: Carmen [es] de Madrid. = Carmen kommt aus Madrid. | soy; eres | Für er/sie – hier Carmen – nimmt man „es“.
L: Anna es [alemana]. = Anna ist Deutsche. | alemán; Alemania | Anna ist eine Frau → alemana. Nationalitäten schreibt man klein.
B: Soy de Austria. = Ich komme aus Österreich. + eres, en
D: 1 | Me llamo Carmen. ; Encantado. | Auf „¿De dónde eres?“ antwortet man mit „Soy de …“.
T: Soy de Alemania. = Ich komme aus Deutschland.
S: Soy de Alemania.`,
  },
  {
    id: 'e1l4', titel: 'Du oder Sie?',
    intro: 'In Spanien duzt man schnell – aber manchmal braucht man das höfliche „usted“.',
    dialog: `Tim: Buenos días, señora García. ¿Cómo está usted? = Guten Tag, Frau García. Wie geht es Ihnen?
Sra. García: Muy bien, gracias. ¿Y usted? = Sehr gut, danke. Und Ihnen?
Tim: Bien, gracias. Perdón, ¿es usted la profesora? = Gut, danke. Entschuldigung, sind Sie die Lehrerin?
Sra. García: Sí, soy yo. = Ja, das bin ich.`,
    regel: { titel: 'tú oder usted', text: `**tú** = du. In Spanien duzt man sehr schnell, auch Fremde im gleichen Alter.
**usted** = Sie. Für ältere Menschen, Ämter, formelle Situationen.

Wichtig: Mit **usted** steht das Verb in der **3. Person** (wie bei „er/sie“):
- ¿Cómo **estás**? = Wie geht es dir?
- ¿Cómo **está** usted? = Wie geht es Ihnen?

Lateinamerika: dort sagt man häufiger usted. Für „ihr“ sagt man dort **ustedes**, in Spanien **vosotros**.` },
    woerter: `usted = Sie (höflich)
señor = Herr
señora = Frau (Anrede)
perdón = Entschuldigung
por favor = bitte
sí = ja
no = nein / nicht
¿cómo estás? = wie geht es dir?`,
    saetze: `¿Cómo está usted? = Wie geht es Ihnen?
¿Y usted? = Und Ihnen?
Perdón, ¿es usted el señor López? = Entschuldigung, sind Sie Herr López?
Sí, soy yo. = Ja, das bin ich.`,
    uebungen: `L: Buenos días, ¿cómo [está] usted? = Guten Tag, wie geht es Ihnen? | estás; estoy | Mit „usted“ steht das Verb in der 3. Person: „está“.
L: Hola, Pablo, ¿cómo [estás]? = Hallo Pablo, wie geht es dir? | está; estoy | Zu „tú“ (du) gehört „estás“.
B: ¿Cómo está usted? = Wie geht es Ihnen? + estás, tú
D: 1 | ¿De dónde eres? ; Me llamo Ana. | „¿Y usted?“ gibt die Frage höflich zurück.
T: ¡Perdón! = Entschuldigung!
T: ¿Y usted? = Und Ihnen?
S: ¿Cómo está usted?`,
  },
  ],
},
{
  id: 'e2', titel: 'Im Café bestellen', kurz: 'Café',
  ziel: 'Ich kann im Café etwas zu trinken und zu essen bestellen und bezahlen.',
  lektionen: [
  {
    id: 'e2l1', titel: 'Was möchtest du trinken?',
    intro: 'Dein erster Café-Besuch: Getränke bestellen. Dabei lernst du, dass jedes Nomen männlich oder weiblich ist.',
    dialog: `Camarero: Hola, ¿qué te pongo? = Hallo, was darf ich dir bringen?
Lea: Un café con leche, por favor. = Einen Milchkaffee, bitte.
Camarero: ¿Y para ti? = Und für dich?
Tom: Para mí, un zumo de naranja. = Für mich einen Orangensaft.`,
    regel: { titel: 'un oder una? Männlich und weiblich', text: `Jedes Nomen ist **männlich** oder **weiblich**. Der unbestimmte Artikel zeigt es:
- **un** café, **un** té (männlich)
- **una** cerveza, **una** botella (weiblich)

Faustregel: Wörter auf **-o** sind meist männlich, auf **-a** meist weiblich. Bei anderen Endungen: Artikel einfach mitlernen – **la** leche (die Milch) ist weiblich, **el** té männlich.

„¿Qué te pongo?“ (wörtlich: Was stelle ich dir hin?) hört man in Spanien an jeder Theke.` },
    woerter: `un café = ein Kaffee
un café con leche = ein Milchkaffee
un té = ein Tee
una cerveza = ein Bier
un zumo de naranja = ein Orangensaft # Lateinamerika: un jugo de naranja
una botella de agua = eine Flasche Wasser
la leche = die Milch
para mí = für mich`,
    saetze: `Un café con leche, por favor. = Einen Milchkaffee, bitte.
¿Qué te pongo? = Was darf ich dir bringen?
Para mí, una cerveza. = Für mich ein Bier.
¿Y para ti? = Und für dich?`,
    uebungen: `L: [Una] cerveza, por favor. = Ein Bier, bitte. | Un; El | cerveza ist weiblich → una cerveza.
L: [Un] té, por favor. = Einen Tee, bitte. | Una; La | té ist männlich → un té.
L: Para [mí], un café. = Für mich einen Kaffee. | ti; yo | Nach „para“ sagt man „mí“ – mit Akzent.
B: Un café con leche, por favor. = Einen Milchkaffee, bitte. + una, de
D: 3 | Soy de Alemania. ; Muy bien, gracias. | Auf „¿Y para ti?“ antwortet man mit „Para mí, …“.
T: Una cerveza, por favor. = Ein Bier, bitte.
S: Un café con leche, por favor.`,
  },
  {
    id: 'e2l2', titel: 'Etwas zu essen',
    intro: 'Bocadillo, tostada, tortilla – und der bestimmte Artikel el, la, los, las.',
    dialog: `Lea: ¿Tienen algo para comer? = Haben Sie etwas zu essen?
Camarero: Sí, tenemos bocadillos, tostadas y tortilla. = Ja, wir haben belegte Brötchen, Toasts und Tortilla.
Lea: Una tostada con tomate, por favor. = Einen Toast mit Tomate, bitte.
Tom: Y para mí, un bocadillo sin tomate. = Und für mich ein belegtes Brötchen ohne Tomate.`,
    regel: { titel: 'el, la, los, las – und der Plural', text: `Der bestimmte Artikel (der, die, das):

| | Singular | Plural |
| männlich | el café | los cafés |
| weiblich | la tostada | las tostadas |

Plural bilden:
- Endet das Wort auf einem **Vokal**: **+s** → tomate → tomates
- Endet es auf einem **Konsonanten**: **+es** → pan → panes, hotel → hoteles

Achtung: **el tomate** ist männlich, obwohl es im Deutschen „die Tomate“ heißt.` },
    woerter: `el bocadillo = das belegte Brötchen
la tostada = der Toast (geröstetes Brot)
la tortilla = die Tortilla (Kartoffelomelett) # In Mexiko ist eine „tortilla“ ein Maisfladen.
el tomate = die Tomate
el pan = das Brot
con = mit
sin = ohne
algo para comer = etwas zu essen`,
    saetze: `¿Tienen algo para comer? = Haben Sie etwas zu essen?
Una tostada con tomate, por favor. = Einen Toast mit Tomate, bitte.
Un bocadillo sin tomate, por favor. = Ein Brötchen ohne Tomate, bitte.
La tortilla es muy buena. = Die Tortilla ist sehr gut.`,
    uebungen: `L: Dos [tostadas], por favor. = Zwei Toasts, bitte. | tostada; tostades | Wort auf Vokal → Plural mit -s: tostadas.
L: [La] tortilla es muy buena. = Die Tortilla ist sehr gut. | El; Los | tortilla ist weiblich → la tortilla.
L: Una tostada [con] tomate. = Ein Toast mit Tomate. | sin; de | „con“ = mit, „sin“ = ohne.
L: Dos [panes], por favor. = Zwei Brote, bitte. | pans; pan | pan endet auf Konsonant → Plural mit -es: panes.
B: Un bocadillo sin tomate, por favor. = Ein Brötchen ohne Tomate, bitte. + con, una
D: 2 | Soy de España. ; ¿Cómo está usted? | Bestellen ist einfach: das Gewünschte + „por favor“.
T: ¿Tienen algo para comer? / ¿Tiene algo para comer? = Haben Sie etwas zu essen?
S: Una tostada con tomate, por favor.`,
  },
  {
    id: 'e2l3', titel: 'Höflich bestellen und bezahlen',
    intro: 'Quiero, quisiera, me pone – und wie du am Ende die Rechnung bekommst.',
    dialog: `Tom: Perdone, ¿me cobra? = Entschuldigung, kann ich bei Ihnen zahlen?
Camarero: Sí, claro. Son cinco euros. = Ja, klar. Das macht fünf Euro.
Tom: Aquí tiene. Gracias. = Bitte schön. Danke.
Camarero: Gracias a usted. ¡Hasta luego! = Ich danke Ihnen. Bis später!`,
    regel: { titel: 'Höflich bestellen', text: `Drei Wege, etwas zu bestellen:
- **Quiero** un café. = Ich will / möchte einen Kaffee. (direkt, aber in Spanien ganz normal)
- **Quisiera** un café. = Ich hätte gern einen Kaffee. (besonders höflich)
- **¿Me pone** un café? = Bringen Sie mir einen Kaffee? (typisch Spanien)

Zahlen: **La cuenta, por favor.** oder **¿Me cobra?** (Spanien).
**Perdone** (Sie) / **perdona** (du) benutzt man, um jemanden anzusprechen.
Beim Überreichen sagt man **Aquí tiene** (bitte schön), als Antwort auf Danke **De nada**.` },
    woerter: `la cuenta = die Rechnung
¿me cobra? = kann ich bei Ihnen zahlen?
aquí tiene = bitte schön (beim Überreichen)
quiero = ich möchte / ich will
quisiera = ich hätte gern
de nada = gern geschehen
claro = klar
perdone = Entschuldigung (um jemanden anzusprechen, Sie)`,
    saetze: `La cuenta, por favor. = Die Rechnung, bitte.
Quisiera un café. = Ich hätte gern einen Kaffee.
¿Me pone un té, por favor? = Bringen Sie mir bitte einen Tee?
Aquí tiene. = Bitte schön.`,
    uebungen: `L: La [cuenta], por favor. = Die Rechnung, bitte. | cerveza; leche | „la cuenta“ = die Rechnung.
L: [Quisiera] un té. = Ich hätte gern einen Tee. | Quiere; Quieres | „quisiera“ = ich hätte gern – höflicher als „quiero“.
B: ¿Me pone un café, por favor? = Bringen Sie mir bitte einen Kaffee? + una, te
D: 2 | De nada. ; Encantado. | Beim Überreichen des Geldes sagt man „Aquí tiene“ (bitte schön).
T: La cuenta, por favor. = Die Rechnung, bitte.
T: De nada. = Gern geschehen.
S: Quisiera un café con leche. = Ich hätte gern einen Milchkaffee.`,
  },
  {
    id: 'e2l4', titel: 'Aussprache: c, z, ll, ñ',
    intro: 'Cerveza, tortilla, mañana – die typischen spanischen Laute, damit man dich gut versteht.',
    dialog: `Camarera: ¿Una cerveza o un zumo? = Ein Bier oder einen Saft?
Pilar: Una cerveza, por favor. Y un bocadillo de jamón y queso. = Ein Bier, bitte. Und ein Brötchen mit Schinken und Käse.
Camarera: ¿Algo más? = Sonst noch etwas?
Pilar: Nada más, gracias. = Nichts weiter, danke.`,
    regel: { titel: 'Typisch spanische Laute', text: `- **c** vor e/i und **z**: in Spanien wie englisches „th“ (cerveza ≈ „therwetha“). In Lateinamerika und Südspanien wie „s“.
- **c** vor a/o/u und **qu**: wie „k“ – café, queso.
- **ll** und **y**: wie deutsches „j“ – tortilla ≈ „tortija“, me llamo ≈ „me jamo“.
- **ñ**: wie „nj“ – España ≈ „Espanja“, mañana.
- **j** (und g vor e/i): rau wie „ch“ in „ach“ – jamón, gente.
- **r**: kurz gerollt (pero). **rr** und r am Wortanfang: kräftig gerollt (perro, Roma).
- **v** klingt wie b – vale ≈ „bale“.
- **h** ist stumm – hola.` },
    woerter: `el jamón = der Schinken
el queso = der Käse
algo más = sonst noch etwas
nada más = nichts weiter
mañana = morgen
o = oder
vale = okay (Spanien)
el zumo = der Saft # Lateinamerika: el jugo`,
    saetze: `¿Algo más? = Sonst noch etwas?
Nada más, gracias. = Nichts weiter, danke.
Un bocadillo de jamón y queso. = Ein Brötchen mit Schinken und Käse.
Vale, gracias. = Okay, danke.`,
    uebungen: `L: Ein Bier: una [cerveza] = Ein Bier | cerbeza; serveza | Bier schreibt man „cerveza“ – mit c und z (in Spanien beide wie „th“).
L: Morgen: [mañana] = morgen | manana; maniana | Das ñ (klingt wie „nj“) gehört dazu: mañana.
L: Schinken: el [jamón] = der Schinken | hamón; xamón | Das j klingt wie „ch“ in „ach“ und wird mit j geschrieben.
B: Un bocadillo de jamón y queso. = Ein Brötchen mit Schinken und Käse. + con, o
D: 2 | ¿De dónde eres? ; ¿Cómo te llamas? | „¿Algo más?“ = Sonst noch etwas? – darauf passt „Nada más“.
T: Nada más, gracias. = Nichts weiter, danke.
S: Una cerveza, por favor. = Ein Bier, bitte.
S: Me llamo Pilar. = Ich heiße Pilar.`,
  },
  ],
},
{
  id: 'e3', titel: 'Zahlen, Preise, Uhrzeit', kurz: 'Zahlen',
  ziel: 'Ich verstehe Preise, nenne Zahlen und sage, wie spät es ist und an welchem Tag etwas ist.',
  lektionen: [
  {
    id: 'e3l1', titel: 'Zahlen von 0 bis 20',
    intro: 'Telefonnummern, Hausnummern, Mengen: Die ersten Zahlen brauchst du ständig.',
    dialog: `Iván: ¿Cuál es tu número de teléfono? = Wie ist deine Telefonnummer?
Sofía: Es el seis, uno, cinco, cero, tres, ocho, nueve. = Sechs, eins, fünf, null, drei, acht, neun.
Iván: ¿Seis, uno, cinco…? = Sechs, eins, fünf …?
Sofía: Sí, exacto. = Ja, genau.`,
    regel: { titel: 'Zahlen 0–20', text: `| 0 cero | 1 uno | 2 dos | 3 tres |
| 4 cuatro | 5 cinco | 6 seis | 7 siete |
| 8 ocho | 9 nueve | 10 diez | 11 once |
| 12 doce | 13 trece | 14 catorce | 15 quince |
| 16 dieciséis | 17 diecisiete | 18 dieciocho | 19 diecinueve |
| 20 veinte | | | |

Vor einem Nomen wird **uno** zu **un** / **una**: un café, una cerveza.
Ab zwei steht das Nomen im Plural: dos café**s**, tres cerveza**s**.` },
    woerter: `cero = null
uno = eins
dos = zwei
tres = drei
cuatro = vier
cinco = fünf
seis = sechs
siete = sieben
ocho = acht
nueve = neun
diez = zehn
doce = zwölf
quince = fünfzehn
veinte = zwanzig`,
    saetze: `¿Cuál es tu número de teléfono? = Wie ist deine Telefonnummer?
Dos cafés y tres zumos. = Zwei Kaffee und drei Säfte.
Es el número siete. = Es ist die Nummer sieben.
Sí, exacto. = Ja, genau.`,
    uebungen: `L: Uno, dos, [tres], cuatro. = Eins, zwei, drei, vier. | trece; seis | 3 = tres (13 = trece).
L: Cinco y cinco son [diez]. = Fünf und fünf sind zehn. | doce; dos | 10 = diez.
L: Dos [cervezas], por favor. = Zwei Bier, bitte. | cerveza; cervezaes | Ab zwei steht das Nomen im Plural: dos cervezas.
B: Dos cafés y tres zumos. = Zwei Kaffee und drei Säfte. + un, cuatro
D: 1 | Me llamo Carmen. ; Son cinco euros. | Nach der Telefonnummer gefragt, nennt man die Ziffern.
T: doce = zwölf
T: Siete cervezas, por favor. = Sieben Bier, bitte.
S: Uno, dos, tres, cuatro, cinco. = Eins, zwei, drei, vier, fünf.`,
  },
  {
    id: 'e3l2', titel: 'Bis 100 und Preise',
    intro: 'Wie viel kostet das? Größere Zahlen und Preise verstehen.',
    dialog: `Clara: Perdone, ¿cuánto cuesta el libro? = Entschuldigung, wie viel kostet das Buch?
Vendedor: Cuesta veinticinco euros. = Es kostet fünfundzwanzig Euro.
Clara: ¿Y las postales? = Und die Postkarten?
Vendedor: Cuestan un euro cincuenta. = Sie kosten einen Euro fünfzig.
Clara: Vale, es barato. = Okay, das ist billig.`,
    regel: { titel: 'Zahlen bis 100 und cuesta / cuestan', text: `| 20 veinte | 30 treinta | 40 cuarenta |
| 50 cincuenta | 60 sesenta | 70 setenta |
| 80 ochenta | 90 noventa | 100 cien |

- 21–29 schreibt man in **einem** Wort: veintiuno, veintidós, veintitrés, veinticinco …
- Ab 31 mit **y**: treinta **y** uno, cuarenta **y** cinco.
- Preis: Eine Sache **cuesta**, mehrere Sachen **cuestan**.
- 1,50 € = un euro cincuenta (oder: un euro con cincuenta).` },
    woerter: `treinta = dreißig
cuarenta = vierzig
cincuenta = fünfzig
cien = hundert
¿cuánto cuesta? = wie viel kostet …?
caro = teuer
barato = billig
el libro = das Buch`,
    saetze: `¿Cuánto cuesta? = Wie viel kostet das?
Cuesta veinticinco euros. = Es kostet 25 Euro.
¿Cuánto cuestan las postales? = Wie viel kosten die Postkarten?
Es muy caro. = Das ist sehr teuer.`,
    uebungen: `L: ¿Cuánto [cuesta] el libro? = Wie viel kostet das Buch? | cuestan; cuesto | Eine Sache (Singular) → cuesta.
L: ¿Cuánto [cuestan] las postales? = Wie viel kosten die Postkarten? | cuesta; cuestas | Mehrere Sachen (Plural) → cuestan.
L: 35 → treinta [y] cinco = fünfunddreißig | e; con | Ab 31 verbindet man mit „y“: treinta y cinco.
L: 22 → [veintidós] = zweiundzwanzig | veinte dos; veinte y dos | 21–29 schreibt man in einem Wort: veintidós.
B: ¿Cuánto cuesta el libro? = Wie viel kostet das Buch? + cuestan, la
D: 1 | Soy de Alemania. ; Un café, por favor. | Auf „¿Cuánto cuesta?“ antwortet man mit „Cuesta …“.
T: Es muy caro. = Das ist sehr teuer.
T: cincuenta euros / 50 euros = fünfzig Euro
S: Cuesta veinticinco euros.`,
  },
  {
    id: 'e3l3', titel: 'Wie spät ist es?',
    intro: 'Uhrzeit fragen und sagen – Achtung, „halb“ funktioniert anders als im Deutschen.',
    dialog: `Lucía: Perdona, ¿qué hora es? = Entschuldige, wie spät ist es?
Ben: Son las tres y media. = Es ist halb vier.
Lucía: ¿Ya? ¡Uf, es tarde! = Schon? Oh, es ist spät!
Ben: Tranquila, el tren sale a las cuatro. = Keine Sorge, der Zug fährt um vier.`,
    regel: { titel: 'Die Uhrzeit', text: `**¿Qué hora es?** = Wie spät ist es?
- 1 Uhr: **Es la** una.
- Ab 2 Uhr: **Son las** dos, son las tres …
- **y cuarto** = Viertel nach: Son las dos y cuarto (2:15).
- **y media** = und dreißig: Son las tres y media (3:30). Achtung: Deutsch sagt „halb **vier**“!
- **menos cuarto** = Viertel vor: Son las cinco menos cuarto (4:45).
- Um … Uhr: **a las** ocho. Genau: **en punto**.` },
    woerter: `¿qué hora es? = wie spät ist es?
es la una = es ist ein Uhr
son las dos = es ist zwei Uhr
y media = halb (… und dreißig)
y cuarto = Viertel nach
menos cuarto = Viertel vor
a las cinco = um fünf Uhr
tarde = spät`,
    saetze: `¿Qué hora es? = Wie spät ist es?
Son las tres y media. = Es ist halb vier.
Es la una y cuarto. = Es ist Viertel nach eins.
El tren sale a las cuatro. = Der Zug fährt um vier ab.`,
    uebungen: `L: [Es] la una. = Es ist ein Uhr. | Son; Está | Nur bei „una“ (1 Uhr) steht „es“, sonst „son“.
L: [Son] las ocho. = Es ist acht Uhr. | Es; Están | Ab zwei Uhr: „son las …“.
L: 4:30 – Son las cuatro y [media]. = Es ist halb fünf. | cuarto; menos | „y media“ = und dreißig. Deutsch sagt dazu „halb fünf“.
L: 6:45 – Son las siete [menos] cuarto. = Es ist Viertel vor sieben. | y; media | Viertel vor = „menos cuarto“, gerechnet von der nächsten Stunde.
B: Son las tres y media. = Es ist halb vier. + es, cuarto
D: 1 | Cuesta tres euros. ; Soy de Sevilla. | Auf „¿Qué hora es?“ antwortet man mit „Es la …“ oder „Son las …“.
T: ¿Qué hora es? = Wie spät ist es?
S: ¿Qué hora es?`,
  },
  {
    id: 'e3l4', titel: 'Wochentage und Termine',
    intro: 'Heute, morgen, am Montag: Termine verabreden und verstehen.',
    dialog: `Eva: ¿Cuándo es la clase de español? = Wann ist der Spanischkurs?
Diego: Los lunes y los miércoles, a las siete. = Montags und mittwochs, um sieben.
Eva: ¿Y hoy qué día es? = Und welcher Tag ist heute?
Diego: Hoy es martes. La clase es mañana. = Heute ist Dienstag. Der Kurs ist morgen.`,
    regel: { titel: 'Wochentage: el lunes oder los lunes?', text: `lunes, martes, miércoles, jueves, viernes, sábado, domingo – **klein** geschrieben und **männlich**.

- **el** lunes = am (kommenden) Montag – einmalig
- **los** lunes = montags – jeden Montag
- Kein „en“ davor: El sábado voy … (nicht „en el sábado“).

**hoy** = heute, **mañana** = morgen. Vorsicht: **la mañana** heißt „der Morgen / Vormittag“.` },
    woerter: `lunes = Montag
martes = Dienstag
miércoles = Mittwoch
jueves = Donnerstag
viernes = Freitag
sábado = Samstag
domingo = Sonntag
hoy = heute
el día = der Tag`,
    saetze: `¿Qué día es hoy? = Welcher Tag ist heute?
Hoy es martes. = Heute ist Dienstag.
El lunes a las ocho. = Am Montag um acht.
La clase es los miércoles. = Der Kurs ist mittwochs.`,
    uebungen: `L: Hoy es [viernes]. Mañana es sábado. = Heute ist Freitag. Morgen ist Samstag. | jueves; domingo | Vor Samstag kommt Freitag: viernes.
L: La clase es [los] lunes. = Der Kurs ist montags. | el; la | Regelmäßig, jeden Montag = „los lunes“.
L: Nos vemos [el] sábado. = Wir sehen uns am Samstag. | los; la | Ein bestimmter Samstag = „el sábado“.
B: Hoy es martes. = Heute ist Dienstag. + mañana, lunes
D: 3 | Son las tres. ; Cuesta diez euros. | Auf „¿Qué día es?“ antwortet man mit „Hoy es …“.
T: ¿Qué día es hoy? / ¿Hoy qué día es? = Welcher Tag ist heute?
T: el domingo = am Sonntag
S: Hoy es martes.`,
  },
  ],
},
{
  id: 'e4', titel: 'Nach dem Weg fragen', kurz: 'Unterwegs',
  ziel: 'Ich kann fragen, wo etwas ist, Wegbeschreibungen verstehen und nachfragen, wenn ich nichts verstehe.',
  lektionen: [
  {
    id: 'e4l1', titel: 'Wo ist …?',
    intro: 'Bahnhof, Apotheke, Toilette: Fragen, wo etwas ist – mit dem Verb estar.',
    dialog: `Nina: Perdone, ¿dónde está la estación? = Entschuldigung, wo ist der Bahnhof?
Señor: Está cerca, a cinco minutos. = Er ist in der Nähe, fünf Minuten von hier.
Nina: ¿Y el museo? = Und das Museum?
Señor: El museo está un poco lejos. = Das Museum ist ein bisschen weit weg.`,
    regel: { titel: 'estar – wo etwas ist', text: `Für den **Ort** benutzt man **estar** (sich befinden):

| yo | estoy |
| tú | estás |
| él / ella / usted | está |
| nosotros | estamos |
| vosotros | estáis |
| ellos / ustedes | están |

- ¿Dónde **está** el museo? (eine Sache)
- ¿Dónde **están** los servicios? (mehrere)` },
    woerter: `¿dónde? = wo?
la estación = der Bahnhof
el museo = das Museum
los servicios = die Toiletten (öffentlich) # auch: el baño – in Lateinamerika das übliche Wort
la farmacia = die Apotheke
el hotel = das Hotel
la playa = der Strand
cerca = in der Nähe
lejos = weit weg`,
    saetze: `¿Dónde está la estación? = Wo ist der Bahnhof?
¿Dónde están los servicios? = Wo sind die Toiletten?
Está cerca. = Es ist in der Nähe.
Está un poco lejos. = Es ist ein bisschen weit weg.`,
    uebungen: `L: ¿Dónde [está] la farmacia? = Wo ist die Apotheke? | están; es | Ein Ort, Singular → está.
L: ¿Dónde [están] los servicios? = Wo sind die Toiletten? | está; estoy | Plural → están.
L: ¿Dónde está [la] playa? = Wo ist der Strand? | el; los | playa ist weiblich → la playa.
L: ¿Dónde está [el] hotel? = Wo ist das Hotel? | la; las | hotel ist männlich → el hotel.
B: ¿Dónde está el museo? = Wo ist das Museum? + es, la
D: 1 | Son las dos. ; Hoy es lunes. | Auf „¿Dónde está …?“ antwortet man mit „Está …“.
T: ¿Dónde está la estación? = Wo ist der Bahnhof?
S: ¿Dónde están los servicios?`,
  },
  {
    id: 'e4l2', titel: 'Gibt es hier …?',
    intro: 'Hay = es gibt. Ein kleines Wort, das du ständig brauchst.',
    dialog: `Paul: Perdona, ¿hay un supermercado por aquí? = Entschuldige, gibt es hier in der Nähe einen Supermarkt?
Chica: Sí, hay uno en la calle Mayor. = Ja, es gibt einen in der Calle Mayor.
Paul: ¿Y hay una farmacia? = Und gibt es eine Apotheke?
Chica: No, aquí no hay farmacia. Lo siento. = Nein, hier gibt es keine Apotheke. Tut mir leid.`,
    regel: { titel: 'hay oder está?', text: `**hay** = es gibt – immer gleich, für eins oder viele: hay un banco, hay dos bancos.

- **hay** + un / una / Zahl → etwas **Unbestimmtes**: ¿**Hay** un banco por aquí?
- **está** + el / la → etwas **Bestimmtes**: ¿Dónde **está** el banco?
- Verneint ohne Artikel: **No hay** farmacia. (Es gibt keine Apotheke.)` },
    woerter: `hay = es gibt
no hay = es gibt kein(e)
el supermercado = der Supermarkt
el banco = die Bank
la parada de autobús = die Bushaltestelle
la calle = die Straße
por aquí = hier in der Nähe
lo siento = tut mir leid`,
    saetze: `¿Hay un supermercado por aquí? = Gibt es hier in der Nähe einen Supermarkt?
Hay una farmacia cerca. = Es gibt eine Apotheke in der Nähe.
No hay farmacia. = Es gibt keine Apotheke.
Lo siento. = Tut mir leid.`,
    uebungen: `L: ¿[Hay] un banco por aquí? = Gibt es hier eine Bank? | Está; Es | „Gibt es …?“ = „¿Hay …?“ – mit un/una.
L: ¿Dónde [está] el banco? = Wo ist die Bank? | hay; es | Mit „el/la“ (etwas Bestimmtes) nimmt man „está“.
L: Hay [una] parada de autobús. = Es gibt eine Bushaltestelle. | un; la | parada ist weiblich, und nach „hay“ steht un/una.
B: ¿Hay un supermercado por aquí? = Gibt es hier in der Nähe einen Supermarkt? + está, el
D: 3 | Son las cinco. ; Me llamo Ana. | Wenn es etwas nicht gibt: „No hay …“.
T: Lo siento. = Tut mir leid.
T: No hay farmacia. / No hay ninguna farmacia. = Es gibt keine Apotheke.
S: ¿Hay una farmacia por aquí? = Gibt es hier eine Apotheke?`,
  },
  {
    id: 'e4l3', titel: 'Rechts, links, geradeaus',
    intro: 'Wegbeschreibungen verstehen – und die Kurzformen al und del.',
    dialog: `Ella: ¿Cómo llego a la catedral? = Wie komme ich zur Kathedrale?
Señora: Sigue todo recto y toma la segunda calle a la derecha. = Geh geradeaus und nimm die zweite Straße rechts.
Ella: ¿Está lejos? = Ist es weit?
Señora: No, está al lado del ayuntamiento. = Nein, sie ist neben dem Rathaus.`,
    regel: { titel: 'a + el = al, de + el = del', text: `Diese Verschmelzung ist **Pflicht**:
- a + el → **al**: ¿Cómo llego **al** museo?
- de + el → **del**: Está al lado **del** banco.

Mit **la** verschmilzt nichts: a la derecha, al lado **de la** farmacia.

Nützlich: **al lado de** (neben), **enfrente de** (gegenüber von).` },
    woerter: `a la derecha = rechts
a la izquierda = links
todo recto = geradeaus # Lateinamerika oft: derecho
la primera calle = die erste Straße
la segunda = die zweite
al lado de = neben
enfrente de = gegenüber von
¿cómo llego a …? = wie komme ich zu …?`,
    saetze: `¿Cómo llego a la catedral? = Wie komme ich zur Kathedrale?
Sigue todo recto. = Geh geradeaus.
Toma la primera calle a la izquierda. = Nimm die erste Straße links.
Está al lado del banco. = Es ist neben der Bank.`,
    uebungen: `L: Está al lado [del] banco. = Es ist neben der Bank. | de el; de la | de + el wird zu „del“.
L: ¿Cómo llego [al] museo? = Wie komme ich zum Museum? | a el; a la | a + el wird zu „al“.
L: Está enfrente [de la] farmacia. = Es ist gegenüber der Apotheke. | del; de el | Bei „la“ verschmilzt nichts: de la.
L: Gira a la [izquierda]. = Bieg links ab. | derecha; recto | links = izquierda, rechts = derecha.
B: Toma la primera calle a la izquierda. = Nimm die erste Straße links. + derecha, segunda
D: 3 | Cuesta cinco euros. ; Hoy es lunes. | Auf „¿Está lejos?“ antwortet man mit „está …“ und einer Ortsangabe.
T: Sigue todo recto. / Todo recto. = Geh geradeaus.
S: ¿Cómo llego a la catedral?`,
  },
  {
    id: 'e4l4', titel: 'Nachfragen, wenn du nichts verstehst',
    intro: 'Die wichtigsten Rettungssätze – und alle Fragewörter auf einen Blick.',
    dialog: `Ben: Perdone, ¿habla inglés? = Entschuldigung, sprechen Sie Englisch?
Señor: No, lo siento. Solo español. = Nein, tut mir leid. Nur Spanisch.
Ben: Vale. ¿Puede hablar más despacio, por favor? = Okay. Können Sie bitte langsamer sprechen?
Señor: Claro. La estación está a la derecha. = Klar. Der Bahnhof ist rechts.
Ben: ¡Muchas gracias! = Vielen Dank!`,
    regel: { titel: 'Fragewörter', text: `Alle Fragewörter haben einen **Akzent**:

| ¿qué? | was? |
| ¿quién? | wer? |
| ¿dónde? | wo? |
| ¿cuándo? | wann? |
| ¿cómo? | wie? |
| ¿cuánto? | wie viel? |
| ¿por qué? | warum? |

Die Antwort „weil“ ist **porque** – zusammen und ohne Akzent.` },
    woerter: `no entiendo = ich verstehe nicht
más despacio = langsamer
¿habla inglés? = sprechen Sie Englisch?
muchas gracias = vielen Dank
¿qué? = was?
¿quién? = wer?
¿cuándo? = wann?
¿por qué? = warum?`,
    saetze: `No entiendo. = Ich verstehe nicht.
¿Puede repetir, por favor? = Können Sie das bitte wiederholen?
Más despacio, por favor. = Langsamer, bitte.
¿Cómo se dice esto en español? = Wie sagt man das auf Spanisch?`,
    uebungen: `L: ¿[Dónde] está el hotel? = Wo ist das Hotel? | Cuándo; Quién | wo = dónde.
L: ¿[Cuándo] es la clase? = Wann ist der Kurs? | Dónde; Qué | wann = cuándo.
L: ¿[Quién] es? = Wer ist das? | Qué; Cómo | wer = quién.
L: ¿Por qué? – [Porque] no entiendo. = Warum? – Weil ich nicht verstehe. | Por qué; Porqué | Die Antwort „weil“ = porque (zusammen, ohne Akzent).
B: ¿Puede repetir, por favor? = Können Sie das bitte wiederholen? + hablar, más
D: 2 | ¿Qué hora es? ; ¿Dónde está la playa? | Wenn du nichts verstehst: „¿Puede hablar más despacio?“
T: No entiendo. = Ich verstehe nicht.
S: Más despacio, por favor.`,
  },
  ],
},
{
  id: 'e5', titel: 'Über Familie sprechen', kurz: 'Familie',
  ziel: 'Ich kann meine Familie vorstellen, Menschen beschreiben und über das Alter sprechen.',
  lektionen: [
  {
    id: 'e5l1', titel: 'Meine Familie',
    intro: 'Eltern, Geschwister, Kinder – und das Verb tener (haben).',
    dialog: `Laura: ¿Tienes hermanos? = Hast du Geschwister?
Felix: Sí, tengo un hermano y una hermana. ¿Y tú? = Ja, ich habe einen Bruder und eine Schwester. Und du?
Laura: Yo no tengo hermanos, pero tengo dos hijos. = Ich habe keine Geschwister, aber ich habe zwei Kinder.
Felix: ¡Qué bien! ¿Cómo se llaman? = Wie schön! Wie heißen sie?`,
    regel: { titel: 'tener – haben', text: `| yo | tengo |
| tú | tienes |
| él / ella / usted | tiene |
| nosotros | tenemos |
| vosotros | tenéis |
| ellos / ustedes | tienen |

Gemischte Gruppen stehen im **männlichen Plural**:
- los hermanos = Brüder **oder** Geschwister
- los padres = Eltern, los hijos = Söhne **oder** Kinder

Verneint ohne Artikel: **No tengo hermanos.**` },
    woerter: `la familia = die Familie
el padre = der Vater
la madre = die Mutter
los padres = die Eltern
el hermano = der Bruder
la hermana = die Schwester
los hermanos = die Geschwister (oder: die Brüder)
el hijo = der Sohn
la hija = die Tochter
los hijos = die Kinder (Söhne und Töchter)
pero = aber`,
    saetze: `¿Tienes hermanos? = Hast du Geschwister?
Tengo un hermano y una hermana. = Ich habe einen Bruder und eine Schwester.
No tengo hijos. = Ich habe keine Kinder.
¿Cómo se llaman? = Wie heißen sie?`,
    uebungen: `L: Yo [tengo] dos hijos. = Ich habe zwei Kinder. | tienes; tiene | yo → tengo.
L: ¿[Tienes] hermanos? = Hast du Geschwister? | Tengo; Tiene | tú → tienes.
L: Mi madre [tiene] tres hermanas. = Meine Mutter hat drei Schwestern. | tengo; tienen | Eine Person (er/sie) → tiene.
L: No tengo [hermanos]. = Ich habe keine Geschwister. | unos hermanos; los hermanos | Verneint steht kein Artikel: „No tengo hermanos.“
B: Tengo un hermano y una hermana. = Ich habe einen Bruder und eine Schwester. + tienes, uno
D: 1 | Son las ocho. ; Está a la derecha. | „¿Tienes hermanos?“ beantwortet man mit „Sí, tengo …“ oder „No, no tengo …“.
T: ¿Tienes hijos? = Hast du Kinder?
S: ¿Tienes hermanos?`,
  },
  {
    id: 'e5l2', titel: 'Mein, dein, sein',
    intro: 'Fotos zeigen und erklären, wer wer ist.',
    dialog: `Ana: ¿Quién es? = Wer ist das?
Sara: Es mi hermana Lucía, y este es su novio. = Das ist meine Schwester Lucía, und das ist ihr Freund.
Ana: ¿Y los niños? = Und die Kinder?
Sara: Son mis sobrinos, sus hijos. = Das sind meine Neffen, ihre Kinder.`,
    regel: { titel: 'mi, tu, su – Besitz', text: `| mi / mis | mein, meine |
| tu / tus | dein, deine |
| su / sus | sein, ihr, Ihr |
| nuestro / nuestra | unser, unsere |

Der Plural richtet sich nach dem **Besitz**: mi hermano → **mis** hermanos.

**tu** (dein) hat keinen Akzent – **tú** (du) schon.` },
    woerter: `mi = mein / meine
tu = dein / deine
su = sein / ihr / Ihr
mis = meine (Plural)
nuestro = unser
el novio = der (feste) Freund
la novia = die (feste) Freundin
el abuelo = der Großvater
la abuela = die Großmutter
los niños = die Kinder`,
    saetze: `¿Quién es? = Wer ist das?
Es mi hermana. = Das ist meine Schwester.
Son mis padres. = Das sind meine Eltern.
¿Cómo se llama tu madre? = Wie heißt deine Mutter?`,
    uebungen: `L: Son [mis] abuelos. = Das sind meine Großeltern. | mi; mío | Mehrere (Plural) → mis.
L: Es [mi] padre. = Das ist mein Vater. | mis; me | Eine Person → mi.
L: ¿Cómo se llama [tu] hermano? = Wie heißt dein Bruder? | tú; tus | „tu“ ohne Akzent = dein; „tú“ = du.
L: Lucía y [su] novio. = Lucía und ihr Freund. | sus; tu | „su“ = sein / ihr; ein Freund → su.
B: Son mis padres. = Das sind meine Eltern. + mi, es
D: 3 | Es mi padre. ; Son las dos. | „Son mis …“ = Das sind meine …
T: Es mi hermana. = Das ist meine Schwester.
S: ¿Cómo se llama tu madre?`,
  },
  {
    id: 'e5l3', titel: 'Menschen beschreiben',
    intro: 'Groß, klein, nett, lustig: Adjektive passen sich an.',
    dialog: `Pedro: ¿Cómo es tu hermano? = Wie ist dein Bruder?
Mia: Es alto, moreno y muy simpático. = Er ist groß, dunkelhaarig und sehr nett.
Pedro: ¿Y tu hermana? = Und deine Schwester?
Mia: Es baja y rubia. Y es muy divertida. = Sie ist klein und blond. Und sie ist sehr lustig.`,
    regel: { titel: 'Adjektive passen sich an', text: `Adjektive richten sich nach dem Nomen – männlich/weiblich, Singular/Plural:

| alto | alta | altos | altas |

- Auf **-e** gibt es keine eigene weibliche Form: inteligente → inteligente**s**.
- Adjektive stehen meist **nach** dem Nomen: un chico simpático.
- Eigenschaften beschreibt man mit **ser**: Es alto.` },
    woerter: `¿cómo es? = wie ist er / sie?
alto = groß
bajo = klein (Körpergröße)
simpático = nett, sympathisch
divertido = lustig
rubio = blond
moreno = dunkelhaarig
joven = jung
inteligente = intelligent`,
    saetze: `¿Cómo es tu hermano? = Wie ist dein Bruder?
Es alto y simpático. = Er ist groß und nett.
Mi hermana es baja y rubia. = Meine Schwester ist klein und blond.
Mis padres son muy simpáticos. = Meine Eltern sind sehr nett.`,
    uebungen: `L: Mi hermana es [alta]. = Meine Schwester ist groß. | alto; altas | hermana ist weiblich → alta.
L: Mis padres son [simpáticos]. = Meine Eltern sind nett. | simpático; simpáticas | Plural, gemischte Gruppe → simpáticos.
L: Mi abuela es muy [divertida]. = Meine Großmutter ist sehr lustig. | divertido; divertidos | abuela ist weiblich, Singular → divertida.
L: Mi madre es [inteligente]. = Meine Mutter ist intelligent. | inteligenta; inteligentes | Adjektive auf -e haben keine eigene weibliche Form.
B: Mi hermana es baja y rubia. = Meine Schwester ist klein und blond. + bajo, son
D: 1 | Tengo dos hermanos. ; Se llama Pablo. | „¿Cómo es …?“ fragt nach Eigenschaften → „Es …“ + Adjektiv.
T: ¿Cómo es tu madre? = Wie ist deine Mutter?
S: Mis padres son muy simpáticos.`,
  },
  {
    id: 'e5l4', titel: 'Alter und Geburtstag',
    intro: 'Wie alt bist du? Im Spanischen „hat“ man sein Alter.',
    dialog: `Raúl: ¿Cuántos años tienes? = Wie alt bist du?
Hanna: Tengo treinta y dos años. ¿Y tú? = Ich bin zweiunddreißig. Und du?
Raúl: Veintiocho. Mañana es mi cumpleaños. = Achtundzwanzig. Morgen ist mein Geburtstag.
Hanna: ¡Qué bien! ¿Haces una fiesta? = Wie schön! Machst du eine Party?`,
    regel: { titel: 'Alter mit tener', text: `Das Alter sagt man mit **tener** (haben), nicht mit ser:
- **Tengo** treinta años. (wörtlich: Ich habe 30 Jahre.)
- ¿Cuántos años **tienes**? / ¿Cuántos años **tiene** usted?

Typischer Fehler: ~~Soy treinta~~ – richtig ist **Tengo treinta años**.` },
    woerter: `¿cuántos años tienes? = wie alt bist du?
el año = das Jahr
el cumpleaños = der Geburtstag
¡feliz cumpleaños! = alles Gute zum Geburtstag!
la fiesta = die Party / das Fest
¡felicidades! = herzlichen Glückwunsch!`,
    saetze: `¿Cuántos años tienes? = Wie alt bist du?
Tengo treinta y dos años. = Ich bin 32 Jahre alt.
Mi hijo tiene cinco años. = Mein Sohn ist fünf Jahre alt.
¿Cuándo es tu cumpleaños? = Wann ist dein Geburtstag?`,
    uebungen: `L: [Tengo] veinte años. = Ich bin zwanzig. | Soy; Estoy | Alter mit tener: „tengo … años“.
L: Mi hija [tiene] seis años. = Meine Tochter ist sechs. | es; está | Alter mit tener → tiene.
L: ¿Cuántos [años] tienes? = Wie alt bist du? | días; horas | „años“ = Jahre.
B: Mi hijo tiene cinco años. = Mein Sohn ist fünf Jahre alt. + es, tengo
D: 1 | Es alto y rubio. ; Son mis padres. | Auf „¿Cuántos años tienes?“ antwortet man mit „Tengo … años“.
T: Tengo treinta años. / Tengo 30 años. = Ich bin 30 Jahre alt.
T: ¡Feliz cumpleaños! = Alles Gute zum Geburtstag!
S: ¿Cuántos años tienes?`,
  },
  ],
},
{
  id: 'e6', titel: 'Was ich gern mache', kurz: 'Hobbys',
  ziel: 'Ich kann sagen, was ich gern mache, nach Hobbys fragen und zustimmen oder widersprechen.',
  lektionen: [
  {
    id: 'e6l1', titel: 'Mir gefällt …',
    intro: 'gustar – das wichtigste Verb für Vorlieben. Es funktioniert anders als „mögen“.',
    dialog: `Alba: ¿Qué te gusta hacer? = Was machst du gern?
Jan: Me gusta leer y viajar. = Ich lese gern und reise gern.
Alba: ¿Te gusta el fútbol? = Magst du Fußball?
Jan: No, no me gusta. Pero me gustan los conciertos. = Nein, ich mag ihn nicht. Aber ich mag Konzerte.`,
    regel: { titel: 'gustar – gefallen', text: `**Me gusta el café** heißt wörtlich: „**Mir** gefällt der Kaffee.“ Das, was gefällt, bestimmt die Verbform:

- Eine Sache oder ein Verb → **gusta**: Me gusta la música. Me gusta bailar.
- Mehrere Sachen → **gustan**: Me gustan los conciertos.
- Mit Artikel: Me gusta **el** fútbol (nicht: me gusta fútbol).

**me** = mir, **te** = dir, **le** = ihm / ihr / Ihnen.` },
    woerter: `me gusta = ich mag / mir gefällt
me gustan = ich mag (mehrere Dinge)
hacer = machen, tun
leer = lesen
viajar = reisen
cocinar = kochen
el fútbol = der Fußball
la música = die Musik
el concierto = das Konzert`,
    saetze: `¿Qué te gusta hacer? = Was machst du gern?
Me gusta leer. = Ich lese gern.
Me gustan los conciertos. = Ich mag Konzerte.
No me gusta el fútbol. = Ich mag keinen Fußball.`,
    uebungen: `L: Me [gusta] la música. = Ich mag Musik. | gustan; gusto | Eine Sache (Singular) → gusta.
L: Me [gustan] los libros. = Ich mag Bücher. | gusta; gustas | Mehrere Sachen (los libros) → gustan.
L: Me gusta [cocinar]. = Ich koche gern. | cocino; cocinas | Nach „me gusta“ steht die Grundform (Infinitiv).
L: No me gusta [el] fútbol. = Ich mag keinen Fußball. | un; los | Bei gustar steht der bestimmte Artikel: el fútbol.
B: No me gusta el fútbol. = Ich mag keinen Fußball. + gustan, la
D: 1 | Tengo treinta años. ; Está cerca. | Auf „¿Qué te gusta hacer?“ antwortet man mit „Me gusta …“.
T: Me gusta viajar. = Ich reise gern.
S: Me gusta leer y viajar.`,
  },
  {
    id: 'e6l2', titel: 'Und dir? – Mir auch!',
    intro: 'Zustimmen und widersprechen: también, tampoco, sí, no.',
    dialog: `Leo: Me encanta el cine. ¿Y a ti? = Ich liebe Kino. Und dir?
Marta: A mí también. ¿Te gustan las películas de terror? = Mir auch. Magst du Horrorfilme?
Leo: No, a mí no. = Nein, ich nicht.
Marta: A mí tampoco. Mejor una comedia. = Ich auch nicht. Lieber eine Komödie.`,
    regel: { titel: 'también und tampoco', text: `| Aussage | Zustimmung | Widerspruch |
| Me gusta … | A mí también. (mir auch) | A mí no. (mir nicht) |
| No me gusta … | A mí tampoco. (mir auch nicht) | A mí sí. (mir schon) |

**Me encanta** = ich liebe (sehr stark) – funktioniert wie gustar: me encanta**n** los gatos.
**¿Y a ti?** = Und dir?` },
    woerter: `me encanta = ich liebe (etwas sehr)
a mí también = mir auch
a mí tampoco = mir auch nicht
a mí sí = mir schon
a mí no = mir nicht
el cine = das Kino
la película = der Film
mejor = lieber, besser`,
    saetze: `Me encanta el cine. = Ich liebe Kino.
¿Y a ti? = Und dir?
A mí también. = Mir auch.
A mí tampoco. = Mir auch nicht.`,
    uebungen: `L: – Me gusta el café. – A mí [también]. = – Ich mag Kaffee. – Ich auch. | tampoco; no | Zustimmung zu einer positiven Aussage: „también“.
L: – No me gusta el té. – A mí [tampoco]. = – Ich mag keinen Tee. – Ich auch nicht. | también; sí | Zustimmung zu einer verneinten Aussage: „tampoco“.
L: – No me gusta bailar. – ¡A mí [sí]! = – Ich tanze nicht gern. – Ich schon! | también; tampoco | Widerspruch zu einer verneinten Aussage: „a mí sí“.
L: Me [encanta] viajar. = Ich liebe es zu reisen. | encantan; encanto | Wie gustar: Infinitiv oder Singular → encanta.
B: Me encanta el cine. = Ich liebe Kino. + gusta, la
D: 3 | A mí también. ; Me llamo Ana. | Nach „No, a mí no“ stimmt man mit „A mí tampoco“ zu.
T: A mí también. = Mir auch.
S: A mí tampoco.`,
  },
  {
    id: 'e6l3', titel: 'Sprechen, tanzen, arbeiten: Verben auf -ar',
    intro: 'Die meisten spanischen Verben enden auf -ar. Ein Muster – hunderte Verben.',
    dialog: `Inés: ¿Hablas inglés? = Sprichst du Englisch?
Max: Sí, y estudio español. ¿Y tú? = Ja, und ich lerne Spanisch. Und du?
Inés: Yo hablo inglés y un poco de alemán. = Ich spreche Englisch und ein bisschen Deutsch.
Max: ¿Y tus amigos? = Und deine Freunde?
Inés: Ellos bailan salsa todos los sábados. = Sie tanzen jeden Samstag Salsa.`,
    regel: { titel: 'Präsens der Verben auf -ar', text: `**hablar** (sprechen): Stamm habl- + Endung

| yo | hablo |
| tú | hablas |
| él / ella / usted | habla |
| nosotros | hablamos |
| vosotros | habláis |
| ellos / ustedes | hablan |

Genauso: estudiar, trabajar, escuchar, bailar, cocinar, viajar …
Die Pronomen lässt man meist weg: **Hablo** español.` },
    woerter: `hablar = sprechen
estudiar = lernen, studieren
trabajar = arbeiten
escuchar = (zu)hören
bailar = tanzen
nadar = schwimmen
el amigo = der Freund (Kumpel)
un poco de = ein bisschen`,
    saetze: `¿Hablas inglés? = Sprichst du Englisch?
Hablo un poco de español. = Ich spreche ein bisschen Spanisch.
Estudio español. = Ich lerne Spanisch.
Mis amigos bailan salsa. = Meine Freunde tanzen Salsa.`,
    uebungen: `L: Yo [hablo] alemán. = Ich spreche Deutsch. | hablas; habla | yo → Endung -o.
L: ¿Tú [trabajas] mucho? = Arbeitest du viel? | trabajo; trabajan | tú → Endung -as.
L: Nosotros [escuchamos] música. = Wir hören Musik. | escuchan; escucháis | nosotros → Endung -amos.
L: Ellos [bailan] salsa. = Sie tanzen Salsa. | bailas; bailamos | ellos / ellas → Endung -an.
B: Hablo un poco de español. = Ich spreche ein bisschen Spanisch. + hablas, el
D: 2 | A mí tampoco. ; Tengo dos hijos. | Auf „¿Y tú?“ erzählt man von sich selbst: „Yo hablo …“.
T: Estudio español. / Aprendo español. = Ich lerne Spanisch.
T: ¿Hablas inglés? = Sprichst du Englisch?
S: Hablo un poco de español.`,
  },
  {
    id: 'e6l4', titel: 'Immer, manchmal, nie',
    intro: 'Wie oft machst du etwas? Und wie man verneint.',
    dialog: `Paula: ¿Qué haces los fines de semana? = Was machst du am Wochenende?
Nico: A veces nado y siempre cocino con mi novia. = Manchmal schwimme ich, und ich koche immer mit meiner Freundin.
Paula: ¿Y bailas? = Und tanzt du?
Nico: No, no bailo nunca. ¡No me gusta! = Nein, ich tanze nie. Ich mag es nicht!`,
    regel: { titel: 'Verneinung und Häufigkeit', text: `Verneinen ist leicht: **no** direkt vor das Verb.
- **No** hablo francés.

**nunca** (nie) geht auf zwei Arten:
- **Nunca** bailo.
- **No** bailo **nunca**. – Die doppelte Verneinung ist im Spanischen richtig!

Häufigkeit: **siempre** (immer), **a menudo** (oft), **a veces** (manchmal), **nunca** (nie).` },
    woerter: `siempre = immer
a menudo = oft
a veces = manchmal
nunca = nie
el fin de semana = das Wochenende
los fines de semana = am Wochenende (regelmäßig)
¿qué haces? = was machst du?`,
    saetze: `¿Qué haces los fines de semana? = Was machst du am Wochenende?
A veces nado. = Manchmal schwimme ich.
No bailo nunca. = Ich tanze nie.
Siempre cocino con mi novia. = Ich koche immer mit meiner Freundin.`,
    uebungen: `L: [No] hablo francés. = Ich spreche kein Französisch. | Sin; Nada | „no“ steht direkt vor dem Verb.
L: No bailo [nunca]. = Ich tanze nie. | siempre; a veces | Doppelte Verneinung ist im Spanischen richtig: no … nunca.
L: [A veces] nado. = Manchmal schwimme ich. | Siempre; Nunca | manchmal = a veces.
B: Siempre cocino con mi novia. = Ich koche immer mit meiner Freundin. + nunca, mis
D: 3 | A mí también. ; Sí, siempre bailo. | „No, no bailo nunca“ – die doppelte Verneinung ist richtig und passt zu „¡No me gusta!“.
T: No bailo nunca. / Nunca bailo. = Ich tanze nie.
S: ¿Qué haces los fines de semana?`,
  },
  ],
},
];
