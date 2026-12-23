# Athletics Fantasy

Fantasy-Leichtathletik mit Athletinnen und Athleten aus Deutschland und den Niederlanden (Lauf, Sprint, Hürden, Sprung, Wurf, Mehrkampf, Gehen): Draft (Snake, Live-Auktion, Blind-Auktion oder offline),
Waiver und freie Transferphase, Tausch, frei setzbare Spieltage, Aufstellung mit festen Positionen je Disziplin und Liga-Tabelle.
Gewertet werden die Ergebnisse von **World Athletics**: Leistungspunkte (WA-Punkte über einer Schwelle) plus
Platzierungspunkte genau nach den World-Ranking-Regeln 2026.

Grundlage ist [UCI Fantasy](https://github.com/Schubidu93/UCI-Fantasy) – Aufbau, Spiellogik und Abläufe sind übernommen,
Datenquelle, Wertung und Aufstellung sind auf Leichtathletik umgebaut.

**App:** https://schubidu93.github.io/FantasyAthletics/ (installierbar als Web-App auf dem Handy)

## Wo läuft was?

| Teil | Ort |
|---|---|
| App (statische Web-App, Preact) | **GitHub Pages** – veröffentlicht von *App veröffentlichen* |
| Datenbank, Login, Spiellogik, Zeitplaner | **Supabase** (Postgres, Auth, Realtime, pg_cron) |
| Datenabruf und Push-Nachrichten | **GitHub Actions** – gestartet vom Zeitplaner in der Datenbank |

## Aufbau

| Ordner | Inhalt |
|---|---|
| `web/` | Die App, in beiden Apps gleich aufgebaut: `app.js` (Rahmen, Navigation), `lib.js` und `style.css` (gemeinsame Helfer und Gestaltung), `views/` (Bereiche, in beiden Apps wortgleich), `sport/` (alles Leichtathletik-Spezifische: Begriffe, Athletenliste, Wettkämpfe, Kalender, Toplisten, Positionen, Einstellungen, Regeln, Farben), `sw.js` (Push) |
| `supabase/schema/NN_*.sql` | Datenbank nach Themen (Tabellen, Hilfsfunktionen, Liga, Draft, Spieltage, Punkte, Waiver, Tausch, Stichtage, Admin, Zeitplaner, Rechte), in Dateireihenfolge eingespielt, komplett und idempotent: Tabellen, Rechte und die gesamte Spiellogik (Draft, Waiver, freie Phase, Tausch, Aufstellung, Wertung, Zeitplaner) |
| `supabase/reference_data.sql` | Disziplinen (Faktor, Gruppe) und WA-Platzierungstabellen 2026 – erzeugt von `research/build_placing_sql.py` |
| `importer/` | Datenabruf von World Athletics (TypeScript): Athletenpool aus den DE-Toplisten, Ergebnisse inkl. Q/q und kombinierter Finals |
| `datasync/` | Python-Skripte für Push-Versand und Feedback-Mails |
| `tests/` | Spiellogik (`sql/`, gegen echtes PostgreSQL), Datenabruf mit echten WM-Daten (`fixtures/`), Python-Skripte (`datasync/`), Oberflächentest (`ui/`) |
| `research/` | Gesicherte WA-Regeltexte und das Skript, das daraus die Platzierungstabellen erzeugt |

Die Spielregeln werden in der Datenbank geprüft (Positionen, Uhr, Kadergröße, Fristen, Waiver-Reihenfolge …), nicht in der App.

## Spielregeln in Kürze

- **Wertung:** Männer, Frauen oder Mixed. Bei Mixed: Positionen beliebig besetzen oder je Disziplin ein Mann und eine Frau.
- **Athletenpool:** DE-Toplisten (Senioren) des aktuellen Jahres und des Vorjahres, Lauf ab 800 m (inkl. Halle, Hindernis, Straße), Sprint, Hürden, Sprung, Wurf, Mehrkampf und Gehen, ab der Pool-Schwelle (`scoring_config.pool_threshold`). Jede Liga wählt ihre Bereiche (nur Lauf, alle oder eigene Auswahl).
- **Aufstellung:** Positionen 800, 1500, 5000, 10.000, Marathon, Hindernis (wählbar) plus Wildcards. Die Gruppe eines Athleten ergibt sich aus seiner besten Toplistenleistung.
- **Punkte je Ergebnis:** `(max(0, WA-Punkte − 1000) × Leistungsfaktor + WA-Platzierungspunkte × Platzierungsfaktor) × Disziplinfaktor`;
  Cross: `max(0, Wert der WA-Cross-Tabelle − 1000) × Cross-Faktor × Distanzfaktor` (bis 3 km 1, bis 6 km 1,3, bis 12 km 1,6, darüber 2; ohne Angabe 1,6 –
  Tabelle `cross_distance_factors`, die Distanz steht bei WA im Wettkampfnamen, z. B. „… - XC 7.5km“). Vorrunden zählen bei OW/DF/GW/GL (Q/q bzw. Gesamtplatz der Runde), geteilte Finals werden kombiniert.
  Leistungs-, Platzierungs- und Cross-Faktor sind standardmäßig 0,1 (gleiche Größenordnung wie im alten AppSheet-Spiel).
  Nachträge (Admin → Nachträge): Ergebnisse, die WA nicht führt (z. B. RaceResult), mit Bruttozeit und Link; WA-Punkte aus der
  nachgebauten Punkteformel (`scoring_coefficients`, nachts per `fit_scoring_coefficients()` aus den WA-Ergebnissen berechnet),
  nur Leistungspunkte; führt WA dasselbe Ergebnis (gleiche Disziplin, ±1 Tag), zählt nur das WA-Ergebnis.
  Schwellen und Faktoren sind im Admin-Bereich unter „Punkte und Athletenpool“ änderbar (gilt für alle Ligen).

Alle Details stehen in der App unter Mehr → Regeln.

## Automatische Abläufe

Der Zeitplaner läuft in der Datenbank (pg_cron, alle 15 Minuten, `scheduler_tick`): Er arbeitet fällige Fristen ab und startet die Workflows über die GitHub-API.

| Workflow | Wann | Was |
|---|---|---|
| Athletenpool laden (World Athletics) | täglich 6 Uhr | DE-Toplisten → Athleten, Disziplingruppe, Pool-Rang |
| Ergebnisse laden (World Athletics) | stündlich 8–23 Uhr („neu“), 3 Uhr („nacht“) | Ergebnisse von den WA-Profilseiten der Athleten (laufende Saison, mit WA-Punkten). „neu“: alle Kader-Athleten und die 30 am längsten nicht geprüften übrigen. „nacht“: neue Pool-Athleten, alle Kader-Athleten und ein Siebtel der übrigen (`athlete_sync`). Von Hand „voll“: alle. Wettkampf-Signal: bis 5 Tage nach dem Ende jedes Wettkampfs (aus Ergebnissen oder Kalender) die Ergebnisliste prüfen und fehlende Pool-Athleten sofort laden. Dazu Detailergebnisse (geteilte Finals, Vorrunden, Meisterschaften) für neue Ergebnisse. Danach Punkte, Saisonwertung, Stichtage |
| Benachrichtigungen senden | nach jedem Ergebnisabruf und bei neuen Nachrichten | Web-Push (Waiver, Draft, „Du bist dran“, neue Punkte …) |
| Feedback senden | direkt nach dem Absenden in der App | E-Mail mit Text und Bildern an den Betreiber |
| App veröffentlichen | bei Änderungen an `web/` auf `main` | App auf GitHub Pages |
| Datenbank einrichten | bei Änderungen an `supabase/*.sql` auf `main` | Schema und Referenzdaten einspielen |
| Tests | bei jedem Push | TypeScript, App-Syntax, Datenbank- und Parser-Tests |
| Datenstand prüfen / Datenbank abfragen | per Knopfdruck | Diagnose (nur lesend) |
| WA erkunden (Erkundungs-Skripte) | per Knopfdruck | z. B. `research/probe-rules.ts`, wenn World Athletics neue Ranking-Regeln veröffentlicht |

## Secrets (GitHub → Settings → Secrets and variables → Actions)

| Secret | Wofür |
|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | App: Project URL und **Publishable key** (`sb_publishable_…`, darf öffentlich sein; alter anon-Key geht auch) |
| `SUPABASE_SERVICE_KEY` | Datenabruf und Push-Versand: **Secret key** (`sb_secret_…`; alter service_role-Key geht auch) |
| `SUPABASE_DB_URL` | Schema einspielen, Diagnose |
| `GH_DISPATCH_TOKEN` | Zeitplaner darf Workflows starten (wird in den Supabase-Vault übernommen) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `FEEDBACK_TO` | Feedback per E-Mail (optional) |

## Einrichtung (einmalig)

1. **Supabase:** Projekt anlegen (Region Frankfurt). Unter *Database → Extensions* `pg_cron` und `pg_net` aktivieren.
2. **Secrets** anlegen (siehe oben). `GH_DISPATCH_TOKEN`: Fine-grained Token nur für dieses Repo mit „Actions: Read and write“.
3. **GitHub Pages** aktivieren: Settings → Pages → Source: *GitHub Actions*. (Bei einem privaten Repo braucht GitHub Pages ein kostenpflichtiges Konto – sonst das Repo öffentlich machen, wie bei UCI Fantasy.)
4. Auf `main` mergen – *Datenbank einrichten* und *App veröffentlichen* laufen automatisch.
5. **Daten laden:** Actions → *Athletenpool laden* → *Run workflow*; danach *Ergebnisse laden* mit Haken „Auch das Vorjahr laden“.
6. **Login-Weiterleitung:** Supabase → Authentication → URL Configuration → *Site URL* auf die App-Adresse.
7. **Google-Login (optional):** wie bei UCI Fantasy (OAuth-Client, Weiterleitung `https://<projekt>.supabase.co/auth/v1/callback`).

## Lokal testen

- **Alles:** `npm install`, dann `npm test` (Spiellogik gegen echtes PostgreSQL 16, Python-Skripte, Oberflächentest in der
  iPhone-Ansicht mit Playwright) und `npm run lint` (TypeScript). PostgreSQL: `TEST_DATABASE_URL`, Standard: lokale Instanz auf
  Port 54329, Socket in `/tmp/fa-pg`.
- **Oberfläche von Hand:** `npx tsx tests/ui/seed.ts` legt eine Testdatenbank mit Liga an, `npx tsx tests/ui/mock-api.ts` bildet die
  Supabase-Schnittstelle darauf nach (RLS aktiv). `web/config.example.js` als `web/config.js` kopieren (URL `http://localhost:54321`,
  nicht einchecken), `python3 -m http.server -d web` starten und im Browser in der iPhone-Ansicht öffnen.
- **Gemeinsame Dateien:** stehen in `scripts/shared.mjs`; nach einer Änderung in beide Apps kopieren und `node scripts/shared.mjs update`.

## Hinweise

- World Athletics hat keine offizielle öffentliche API; der Abruf nutzt die Toplisten-Seiten und die GraphQL-Schnittstelle der
  Website mit Pausen zwischen den Abfragen.
- Athleten-ID: `athletes.id` im Format `wa-<World-Athletics-ID>`, Wettkämpfe `wa-c<Wettkampf-ID>`.
