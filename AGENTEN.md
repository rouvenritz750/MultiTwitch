# Rubrik-Agents – Ablauf für Claude (Entwicklung)

In jeder Rubrik gibt es einen ✦-Agent (`shared/agent.js`): ein Chat mit Claude in der Seite, der Wünsche
in Aufträge verwandelt. Übersicht: `agenten/index.html`. Gespeichert im Online-Speicher, Sammlung `agent`
(LIVE- und TEST-Artefakt haben getrennte Speicher – beide lesen).

Dokumente:
- `chat_<rubrik>` – Gesprächsverlauf
- `a_<rubrik>_<zeit>` – Auftrag `{ rubrik, titel, beschreibung, status, vorschlag?, frage?, optionen?, taetigkeit?, fortschritt?, taetigkeitZeit?, notizen:[{z,t,von}], erstellt, geaendert, server }`
- `_claude` – Kommentar-Faden, über den die Seite Claude weckt

## Ablauf (seit Zentrale 1.13)
1. Auftrag angelegt / ergänzt / beantwortet / Go getippt → die Seite weckt Claude sofort per
   `comments.sendToClaude` (Kommentar in den Faden aus `_claude`). Auch „Aufträge abarbeiten“ oder „Go“ im Chat.
2. `neu`/`zurueck`: SOFORT bearbeiten → Status `arbeit`, unterwegs `taetigkeit` + `fortschritt` (0–100) +
   `taetigkeitZeit` aktualisieren. Unklar? → Status `frage` + Feld `frage` + IMMER `optionen` (4–5 kurze Antwort-Knöpfe; Nutzer tippt eine an → `zurueck` mit Notiz „Antwort: …“).
3. Fertig → Versionen erhöhen, committen, DIREKT auf TEST hochladen → Status `test` + `vorschlag`
   (was sich geändert hat, kurz) + Notiz `von:'claude'`, PushNotification, kurze Antwort im Kommentar-Faden.
4. `ok` (Nutzer tippt „Go – live stellen“ oder sagt im Chat „Go“/„mach“) → live stellen → Status `live`.
Mehrere Aufträge parallel: je Rubrik ein Agent (Worktree), Integration hub/versionen.js selbst.
Beim Zurückschreiben vorher lesen (ifVersion), `geaendert` setzen. Status `bereit`/`go` sind alt (nicht mehr nutzen).
