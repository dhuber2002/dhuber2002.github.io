# Aufgaben & Notiz-Zentrale – deine eigene App

Diese Anleitung bringt deine App aus Claude auf deine eigene Internetadresse, sodass du sie
auf dem Smartphone wie eine normale App installieren kannst. Alles läuft mit kostenlosen Diensten.

| Teil | Dienst | Kosten |
|---|---|---|
| App-Dateien (die Webseite) | GitHub Pages | kostenlos |
| Anmeldung, Datenbank, Bilder | Supabase (Free) | kostenlos |
| KI-Funktionen (optional, Schritt 7) | Claude API über Supabase | nur bei Nutzung, Prepaid |

**Wichtig – diese drei Dinge gibst du niemandem und legst sie nirgends in Dateien ab:**
das Datenbank-Passwort von Supabase, den `service_role`/`secret` Key von Supabase und (später) den
Claude-API-Schlüssel. In `config.js` steht nur der Publishable Key – der darf öffentlich sein.

---

## Schritt 1 – Daten aus der Claude-App exportieren

1. Öffne in Claude deine App **Aufgaben & Notiz-Zentrale**.
2. Oben rechts **⋯ › Einstellungen** (bzw. **Einstellungen**).
3. Ganz unten bei **Sicherung & Umzug** auf **Alles exportieren (Datei mit Bildern)** klicken.
4. Es wird eine Datei `notiz-zentrale-export-JJJJ-MM-TT.json` heruntergeladen.
   Diese Datei enthält **alle** deine Notizen und Aufgaben. Lade sie **nicht** zu GitHub hoch.

## Schritt 2 – Datenbank in Supabase einrichten

1. Öffne dein Projekt **notiz-zentrale** auf supabase.com.
2. Links **SQL Editor** › **New query**.
3. Öffne die Datei `supabase/setup.sql` aus dem ZIP, kopiere den **gesamten** Inhalt und füge ihn ein.
4. **Run** klicken. Unten erscheint eine kleine Tabelle mit „Tabelle docs“ und „Bucket assets“. Fertig.

## Schritt 3 – Dein Benutzerkonto anlegen

1. Links **Authentication › Users** › **Add user › Create new user**.
2. E-Mail eintragen und ein **neues, starkes Passwort** (aus deinem Passwort-Manager).
   Haken bei **Auto Confirm User** setzen › **Create user**.
3. Niemand sonst soll sich registrieren können: **Authentication › Sign In / Providers**
   (je nach Version auch unter *Settings*) › **Allow new users to sign up** ausschalten › **Save**.

## Schritt 4 – App bei GitHub hochladen

> Der Name des Repositorys ist wichtig: Er muss **genau** `DEINNAME.github.io` lauten
> (DEINNAME = dein GitHub-Benutzername). Nur dann funktionieren die Bilder.

1. Auf github.com oben rechts **+ › New repository**.
2. **Repository name:** `DEINNAME.github.io` · **Public** · sonst nichts ankreuzen › **Create repository**.
   (Öffentlich heißt: Der *Programmcode* ist sichtbar. Deine Daten liegen geschützt bei Supabase.)
3. Auf der neuen Seite **uploading an existing file** klicken.
4. Entpacke das ZIP und ziehe **den Inhalt** des Ordners `notiz-zentrale-app` in das Fenster –
   also `index.html`, `config.js`, `nz-platform.js`, `sw.js`, `manifest.webmanifest` und die Ordner
   `icons` und `supabase`. (Nicht den Ordner selbst, sonst landet alles eine Ebene zu tief.)
5. Unten **Commit changes**.
6. **Settings › Pages** › bei *Build and deployment* **Source: Deploy from a branch**,
   **Branch: main** und **/ (root)** › **Save**.
7. Nach 1–2 Minuten ist die App erreichbar unter **https://DEINNAME.github.io**.

## Schritt 5 – Anmelden und Daten übernehmen

1. Öffne **https://DEINNAME.github.io** am MacBook im Browser.
2. Mit der E-Mail und dem Passwort aus Schritt 3 anmelden.
3. **⋯ › Einstellungen** › ganz unten **Export-Datei importieren** › die Datei aus Schritt 1 wählen.
4. Die App zeigt „Fertig ✓ … Einträge und … Bilder übernommen“ und lädt neu. Alles ist da.

Die Export-Datei kannst du danach löschen oder als Sicherung an einem privaten Ort aufheben.

## Schritt 6 – Auf dem Smartphone installieren

- **iPhone:** Adresse in **Safari** öffnen › Teilen-Symbol › **Zum Home-Bildschirm**.
- **Android:** Adresse in **Chrome** öffnen › **⋮** › **App installieren** bzw. **Zum Startbildschirm hinzufügen**.

Einmal anmelden – danach startet die App direkt.

---

## Schritt 7 (optional) – KI-Funktionen einschalten

Ohne diesen Schritt funktioniert alles außer: Konsolidieren, Frag dein Wissen, Claude-Einordnung,
HubSpot-Kurzfassung, Text aus Bild und Claude-Aufteilung beim OneNote-Import.

1. **Claude API-Guthaben:** Auf console.anthropic.com anmelden › **Billing** › Guthaben kaufen
   (Prepaid, z. B. 5 $). Unter **Limits** ein monatliches Ausgabenlimit setzen.
2. **API-Schlüssel:** **API Keys › Create Key** › Namen „notiz-zentrale“ › Schlüssel kopieren.
   Den Schlüssel **nicht** im Chat oder in eine Datei einfügen.
3. **Edge Function in Supabase:** Links **Edge Functions › Deploy a new function › Via Editor**.
   Name: `claude`. Den Inhalt aus `supabase/functions/claude/index.ts` einfügen › **Deploy**.
4. **Schlüssel hinterlegen:** **Edge Functions › Secrets** › **Add new secret**:
   - Name `ANTHROPIC_API_KEY`, Wert = dein Schlüssel aus Punkt 2 › **Save**.
   - Optional zusätzlich: Name `ALLOWED_EMAILS`, Wert = deine E-Mail-Adresse.
5. **In der App einschalten:** Bei GitHub die Datei `config.js` öffnen › Stift-Symbol ›
   `aiEnabled: false` in `aiEnabled: true` ändern › **Commit changes**.
   Nach 1–2 Minuten und einem Neustart der App sind die KI-Knöpfe aktiv.

Falls die KI mit „Nicht angemeldet“ antwortet: In Supabase bei der Function `claude` unter
**Details** die Option **Verify JWT** ausschalten. Die Function prüft die Anmeldung ohnehin selbst.

---

## Gut zu wissen

- **Supabase pausiert** kostenlose Projekte nach etwa einer Woche ohne Aktivität. Dann im Supabase-Dashboard
  beim Projekt auf **Restore** klicken. Deine Daten bleiben erhalten.
- **Updates:** Änderst du Dateien bei GitHub, lädt die App beim nächsten Start die neue Version.
- **Sicherung:** In der neuen App gibt es ebenfalls **Alles exportieren**. Mach das ab und zu.
- **Vertrauliche Kundendaten** gehören nicht in diese private App.
- **Mit Claude Code weiterbauen:** siehe `CLAUDE.md` und `README.md`.
