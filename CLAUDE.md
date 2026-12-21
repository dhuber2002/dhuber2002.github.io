# CLAUDE.md – Projektwissen für Claude Code

## Was ist das?
„Aufgaben & Notiz-Zentrale“: persönliche PWA (Notizen im OneNote-Stil + Aufgaben im MS-To-Do-Stil)
von Daniel, PLM-Berater (Siemens Teamcenter). Nur für ihn selbst. Lernprojekt zu KI und App-Bau.
UI-Sprache ist **Deutsch** (du-Form). Antworte Daniel auf Deutsch.

## Architektur
- **Statische Seite** auf GitHub Pages (User-Site-Repo `NAME.github.io`, wird unter `/` ausgeliefert).
- `index.html` – die komplette App (CSS + 3 Skriptblöcke `type="text/app"`: Notizen-Modul,
  Aufgaben-Modul, Export). Ursprünglich als Claude-Artifact gebaut; spricht nur mit
  `window.claude.use(...)`.
- `nz-platform.js` – stellt `window.claude.use` auf Basis von Supabase bereit:
  - `db`: Firestore-ähnlich (`collection(p).onSnapshot`, `doc(p).set/delete/get`) → Tabelle `public.docs`
    (`owner, path, collection, data jsonb`). Aktualisierung per Realtime + beim Wiederöffnen.
  - `assets`: Upload nach Storage-Bucket `assets` unter `<uid>/<id>`; HTML referenziert `/_blob/<id>`.
  - `sample`: Claude über Edge Function `claude` (Streaming-SSE), nur wenn `aiEnabled` in `config.js`.
    `sample.agent(msg, {system, tools, runTool, onText, onTool})` = Agent-Schleife mit echtem Tool Use:
    Claude antwortet mit `tool_use`-Blöcken, die App führt sie aus und schickt `tool_result` zurück,
    bis `stop_reason` nicht mehr `tool_use` ist (max. 8 Runden).
  - `dictation` (Web Speech API, de-DE), `downloads`, `user`.
  - Anmeldemaske (E-Mail + Passwort, keine Registrierung), Import der Export-Datei, Abmelden.
  - Startet die App-Skripte erst nach erfolgreicher Anmeldung.
- `sw.js` – Service Worker: App-Shell network-first; `/_blob/<id>` → Supabase Storage mit Nutzer-Token.
- `supabase/setup.sql` – Tabelle, RLS (owner = auth.uid()), Realtime, Bucket + Storage-Policies.
- `supabase/functions/claude/index.ts` – Proxy zur Claude API; Secret `ANTHROPIC_API_KEY`. Reicht `tools`/`tool_choice`
  durch. Änderungen hier müssen in Supabase neu bereitgestellt werden (Editor › Deploy), GitHub allein reicht nicht.

## Tool Use in „Frag dein Wissen“
- Werkzeuge stehen in `index.html` in `NZ_TOOLS` (Name, Beschreibung, JSON-Schema); Anzeige der Schritte über `STEP`.
- Lesende Werkzeuge: `notizen_suchen`, `seite_lesen`. Ändernde laufen über `runActions` (mit Öffnen/Rückgängig).
- Bewusst kein Werkzeug zum endgültigen Löschen.

## Datenpfade (in `docs.path`)
- Notizen: `data/users/<uid>/<id>` (`kind: page | struct | settings`)
- Aufgaben: `data/users/<uid>/lists/{tasks,know,settings,checks}/<id>`

## Regeln
- **Niemals** Secrets in Dateien schreiben oder committen (service_role/secret key, DB-Passwort,
  Anthropic-Key). Der Publishable Key in `config.js` ist öffentlich und okay.
- Die Schnittstelle `window.claude.use` stabil halten, damit `index.html` unverändert bleiben kann.
- Nutzerinhalte immer über DOMPurify (`PUR`-Konfiguration in index.html) bereinigen.
- Keine Build-Tools nötig. Externe Bibliotheken nur von cdn.jsdelivr.net oder cdnjs mit fester Version.
- Nach Änderungen an App-Dateien in `sw.js` die `VERSION` hochzählen.

## Lokal testen
```bash
python3 -m http.server 8080   # dann http://localhost:8080
```
Service Worker funktioniert auf localhost. Anmeldung läuft gegen das echte Supabase-Projekt.

## Ideen für später
- HubSpot-Kurzfassung mit fester Struktur und Zeichenlimit (Daniel liefert Vorgaben nach).
- Teilen mit Kollegen nur mit eigenem Mandanten-Konzept und Freigabe durch BCT.
- Teamcenter-MCP-Server (separates Lernprojekt).
