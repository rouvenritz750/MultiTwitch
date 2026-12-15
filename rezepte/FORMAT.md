# Rezepte – Datenformat (für Claude)

Die Rezepte-App (`rezepte/`) liest ihre Daten aus der db-Sammlung **`rezepte`** (`claude.use("db")`).
Schickt der Nutzer ein Rezept (Text, Foto-Abschrift oder Link), schreibt Claude es als **ein Dokument je Rezept** in diese Sammlung.
Die App zeigt neue Dokumente sofort an. Ohne Online-Speicher liegen dieselben Daten im localStorage unter `rezepte.daten.v1` (`{ "rezepte": { "<id>": {…} } }`).

## Dokument-ID

`r-<slug>` – Kleinbuchstaben, ä→ae, ö→oe, ü→ue, ß→ss, alles andere wird zu `-`, höchstens etwa 60 Zeichen.
Beispiele: `r-spaghetti-carbonara`, `r-omas-apfelkuchen`. Gibt es die ID schon und ist es ein anderes Rezept, dann `-2`, `-3` … anhängen.
IDs, die mit `_` beginnen, sind intern (z. B. `_sicherung_1` … `_sicherung_3` = tägliche Sicherungen) – **nicht anfassen**.

## Felder

Pflicht sind nur `titel`, `kategorie`, `zutaten`, `schritte`. Alle anderen Felder sind optional – fehlende oder falsche Felder führen nie zu Fehlern.

| Feld | Typ | Bedeutung |
|---|---|---|
| `titel` | String | Name des Rezepts |
| `kategorie` | String | eine der Kategorien unten (genauer Name); Unbekanntes landet bei „Sonstiges“ |
| `unterkategorie` | String | bei Hauptgerichten: `Fleisch`, `Geflügel`, `Fisch`, `Vegetarisch`, `Vegan`, `Nudeln`, `Reis`; bei Backen z. B. `Brot`, `Brötchen`; sonst frei |
| `portionen` | Zahl | z. B. `4`. Auch Text erlaubt (`"1 Blech"`, `"12 Stück"`) – dann rechnet der Portionenrechner mit der führenden Zahl |
| `zeit` | Objekt | `{ "vorbereitung": 15, "kochen": 30, "gesamt": 45 }` in **Minuten** (Zahlen). `gesamt` darf fehlen (= Summe) |
| `schwierigkeit` | String | `"leicht"`, `"mittel"` oder `"schwer"` |
| `zutaten` | Liste | Objekte `{ "menge": 200, "einheit": "g", "name": "Mehl", "gruppe": "Für den Teig" }` **oder** einfache Strings `"200 g Mehl"` (beides gemischt erlaubt). Strings mit `:` am Ende (`"Für die Sauce:"`) gelten als Zwischenüberschrift |
| `schritte` | Liste von Strings | ein Arbeitsschritt pro Eintrag, **ohne** Nummerierung |
| `tipps` | String | Tipps/Varianten (Zeilenumbrüche erlaubt) |
| `tags` | Liste von Strings | z. B. `["schnell", "italienisch"]` – werden durchsucht |
| `quelle` | String | Name oder URL (https://…) |
| `bild` | String | **ein Emoji** als Bild-Ersatz, z. B. `"🍝"` (ohne: Emoji der Kategorie) |
| `notiz` | String | eigene Notiz des Nutzers – von Claude nur auf Wunsch setzen |
| `bewertung` | Zahl 0–5 | Sterne (setzt der Nutzer) |
| `favorit` | Boolean | ★ (setzt der Nutzer) |
| `gekocht` | Liste von Datum-Strings | `["2026-12-15"]` – „Heute gekocht“ |
| `erstellt`, `geaendert` | ISO-Zeit | `"2026-12-15T18:30:00.000Z"` – beim Anlegen beide setzen |

**Mengen:** `menge` ist am besten eine Zahl (`0.5`, `250`). Text geht auch: `"½"`, `"1 ½"`, `"1/2"`, `"1,5"`, `"1-2"` werden umgerechnet;
`"etwas"`, `"nach Geschmack"` bleiben unverändert. Für „Salz und Pfeffer“ einfach `menge` weglassen.
**Einheiten** kurz: `g`, `kg`, `ml`, `l`, `EL`, `TL`, `Prise`, `Msp.`, `Stück`, `Dose`, `Pck.`, `Bund`, `Zehe`, `Becher`, `Scheibe`, `Zweig`, `Handvoll`.

## Kategorien (feste Reihenfolge)

| Name (genau so schreiben) | Emoji |
|---|---|
| Frühstück | 🥐 |
| Vorspeisen & Salate | 🥗 |
| Suppen | 🍲 |
| Hauptgerichte | 🍝 (Unterkategorien: Fleisch, Geflügel, Fisch, Vegetarisch, Vegan, Nudeln, Reis) |
| Beilagen | 🥔 |
| Backen | 🍞 (Brot, Brötchen, Herzhaftes) |
| Kuchen & Torten | 🎂 |
| Desserts | 🍮 |
| Snacks & Fingerfood | 🥨 |
| Getränke | 🍹 |
| Saucen & Dips | 🫙 |
| Grillen | 🔥 |
| Sonstiges | 📦 |

Gängige Varianten werden auch erkannt (`Suppe`, `Salat`, `Dessert`, `Kuchen`, `Brot`, `Dip` …), besser ist aber der genaue Name.

## Vollständiges Beispiel

Dokument-ID `r-spaghetti-carbonara` in der Sammlung `rezepte`:

```json
{
  "titel": "Spaghetti Carbonara",
  "kategorie": "Hauptgerichte",
  "unterkategorie": "Nudeln",
  "portionen": 4,
  "zeit": { "vorbereitung": 10, "kochen": 15, "gesamt": 25 },
  "schwierigkeit": "leicht",
  "zutaten": [
    { "menge": 400, "einheit": "g", "name": "Spaghetti" },
    { "menge": 150, "einheit": "g", "name": "Guanciale (oder Pancetta)" },
    { "menge": 4, "name": "Eigelb" },
    { "menge": 1, "name": "Ei" },
    { "menge": 60, "einheit": "g", "name": "Pecorino Romano, fein gerieben", "gruppe": "Für die Sauce" },
    { "menge": 0.5, "einheit": "TL", "name": "schwarzer Pfeffer, frisch gemahlen", "gruppe": "Für die Sauce" },
    { "name": "Salz", "gruppe": "Für die Sauce" }
  ],
  "schritte": [
    "Spaghetti in reichlich Salzwasser bissfest kochen.",
    "Guanciale in Streifen schneiden und in einer Pfanne ohne Öl knusprig auslassen.",
    "Eigelb, Ei, Pecorino und Pfeffer in einer Schüssel verquirlen.",
    "Nudeln abgießen, dabei eine Tasse Kochwasser auffangen.",
    "Pfanne vom Herd nehmen, Nudeln mit dem Guanciale mischen, Eimasse und etwas Kochwasser unterrühren, bis die Sauce cremig ist."
  ],
  "tipps": "Keine Sahne verwenden – die Cremigkeit kommt nur vom Ei und dem Nudelwasser.\nDie Pfanne darf nicht mehr auf der heißen Platte stehen, sonst stockt das Ei.",
  "tags": ["italienisch", "schnell", "klassiker"],
  "quelle": "https://www.example.com/rezepte/carbonara",
  "bild": "🍝",
  "erstellt": "2026-12-15T18:30:00.000Z",
  "geaendert": "2026-12-15T18:30:00.000Z"
}
```

Minimal reicht auch:

```json
{ "titel": "Rote Linsensuppe", "kategorie": "Suppen", "portionen": 4,
  "zutaten": ["250 g rote Linsen", "1 Zwiebel", "1 l Gemüsebrühe", "Salz, Pfeffer"],
  "schritte": ["Zwiebel würfeln und andünsten.", "Linsen und Brühe dazu, 20 Minuten köcheln.", "Pürieren und abschmecken."] }
```

## Regeln für Claude

- Ein vorhandenes Rezept ändern: nur die geänderten Felder schreiben (update) und `geaendert` setzen; `bewertung`, `favorit`, `gekocht` und `notiz` des Nutzers nicht überschreiben.
- Nichts erfinden: Was im Rezept fehlt (z. B. Zeiten), einfach weglassen. Kategorie, Tags und Emoji darf Claude passend wählen.
- Alles auf Deutsch, Mengen in metrischen Einheiten, wenn das Original das hergibt.
