# Rubrik-Agents – Ablauf für Claude (Entwicklung)

In jeder Rubrik gibt es einen ✦-Agent (`shared/agent.js`): ein Chat mit Claude in der Seite, der Wünsche
in Aufträge verwandelt. Übersicht: `agenten/index.html`. Gespeichert im Online-Speicher, Sammlung `agent`
(LIVE- und TEST-Artefakt haben getrennte Speicher – beide lesen).

Dokumente:
- `chat_<rubrik>` – Gesprächsverlauf
- `a_<rubrik>_<zeit>` – Auftrag `{ rubrik, titel, beschreibung, status, vorschlag?, notizen:[{z,t,von}], erstellt, geaendert, server }`

Status: `neu` / `zurueck` → (Claude) `arbeit` → `bereit` (+ `vorschlag`) → Nutzer: `go` → (Claude) `test` → Nutzer: `ok` → (Claude, nach Freigabe) `live`.

Auf Zuruf: Knopf „▶ Aufträge abarbeiten“ (Widget-Tab Aufträge, Übersicht) schickt per comments.sendToClaude
einen Kommentar „Aufträge abarbeiten (LIVE|TEST · Stand: …)“, der diese Sitzung weckt (Faden-ID in agent/_claude).
Antwort kurz per reply_comment im Faden; ebenso „Aufträge abarbeiten“ im Chat:
1. `agent` auf LIVE und TEST lesen.
2. `neu`/`zurueck`: je Rubrik ausarbeiten (parallele Agents, je eigener Zweig/Worktree, noch nicht veröffentlichen),
   Status `bereit` + `vorschlag` (kurz, verständlich, was sich ändert) + Notiz `von:'claude'` zurückschreiben.
   Bei Unklarheit: Notiz mit Rückfrage, Status `bereit` lassen oder nachfragen.
3. `go`: alle fertigen Zweige zusammenführen, Versionen erhöhen, gesammelt auf TEST, Status `test`.
4. `ok`: gesammelt live stellen (Nutzer hat mit „Passt“ freigegeben), Status `live`.
Beim Zurückschreiben immer das ganze Dokument schreiben (vorher lesen), `geaendert` setzen.

Fortschritt: Während der Arbeit an einem Auftrag `taetigkeit` (kurzer Satz, was gerade passiert),
`fortschritt` (0–100, grobe Schätzung) und `taetigkeitZeit` (ISO) setzen; die Seiten zeigen das als
Fortschrittsbalken (Status `arbeit`, und `go` während des Hochladens). Bei jedem Schritt aktualisieren.
