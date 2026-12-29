# Athletics Fantasy – Hinweise für Claude

Überblick über Aufbau, Hosting, Abläufe und Secrets: siehe `README.md`. Grundlage ist UCI Fantasy
(github.com/Schubidu93/UCI-Fantasy); Verbesserungen dort lassen sich meist direkt übernehmen.

## Arbeitsregeln

- Sprache der App und der Antworten: Deutsch. Die Nutzer sind keine Entwickler – kurz, verständlich, ohne Fachjargon antworten.
- **Architektur:** stabil, nachhaltig, gut gegliedert, nach aktuellem Stand – nicht nur „läuft“. Jede Regel an genau einer Stelle,
  keine doppelte Logik, Änderungen mit Tests absichern, beide Apps gleich aufgebaut (ausdrücklicher Wunsch des Nutzers).
- **Immer beide Apps prüfen:** Bei jeder Änderung prüfen, ob sie auch in UCI Fantasy (github.com/Schubidu93/UCI-Fantasy) gehört, und wo sinnvoll ohne Rückfrage
  im selben Durchgang dort mit umsetzen (ausdrücklicher Wunsch des Nutzers). Design, Bedienung, Spielregeln, Code-Regeln und Tests
  immer in beiden Apps; nur Sportart-Eigenes (z. B. Disziplinen, Datenquelle, Begriffe in `web/sport/`; UCI Fantasy bleibt deutsch) bleibt einseitig.
  In der Antwort kurz sagen, was nur in einer App geändert wurde und warum.
- Wünsche kritisch prüfen: Ist eine Anforderung unsinnig, widersprüchlich oder schadet sie der App, das offen sagen und nicht
  umsetzen, sondern kurz begründen und eine bessere Lösung vorschlagen (ausdrücklicher Wunsch des Nutzers).
- **Regeln mitziehen:** Bei jeder Änderung an Spielregeln, Wertung, Positionen, Draft, Waiver, Tausch, Spieltagen,
  Datenabruf (Zeiten, Quellen, Umfang) oder Liga-Einstellungen immer auch `web/sport/rules.js`
  (Reiter „Regeln“) aktualisieren. Die Regeln sind dynamisch: Texte hängen von den Liga-Einstellungen
  (`gender`, `lineup_mode`, `wildcards`, `scoring_mode`, `transfer_mode`, `waiver_mode`, `draft_mode`) und von `scoring_config` ab.
- Der Draft-Report (Noten, „beste Aufstellung“) ist bewusst **nicht** in den Regeln beschrieben – Überraschung für die Mitspieler.
- Datenbankänderungen nur über `supabase/schema/NN_*.sql` (nach Themen, Einspielen in Dateireihenfolge), und zwar **idempotent** (`create or replace`, `add column if not exists`,
  `drop function if exists` bei geänderter Signatur). Referenzdaten (Disziplinen, WA-Platzierungstabellen) nur über
  `research/build_placing_sql.py` → `supabase/reference_data.sql`. Nach dem Merge spielt „Datenbank einrichten“ beides ein.
- **Kaderwechsel stimmig halten** (ausdrücklicher Wunsch des Nutzers): Bei jeder Änderung an Tausch, Waiver/Wechsel, freier Phase,
  Sofort-Ersatz, Veto oder Aufstellung prüfen, dass alles zusammenpasst – keine Logikfehler, keine doppelt vergebenen Sportler,
  keine unmöglichen Kader oder hängenden Angebote (Ablauf: Skill `aenderung`, Abschnitt „Absichern“).
- Spielregeln werden in der Datenbank erzwungen (security-definer-Funktionen), nicht in der App. Fremde Aufstellungen erst ab dem Stichtag
  (Zeilenschutz `lineups`, Prüfung in `effective_lineup`), fremde offene Anträge nie (`waiver_claims`). Positionsregeln gibt es doppelt:
  `_slot_ok`/`league_slots`/`_position_groups`/`_group_area`/`_eligible` in der Datenbank und `slotOk`/`leagueSlots`/`positionGroups`/`groupArea`/`eligible`
  in `web/sport/lib.js` – immer beide ändern. Bereiche je Liga: `leagues.areas` (Lauf, Sprint, Hürden, Sprung, Wurf, Mehrkampf, Gehen);
  es gibt nur Athleten mit Schwerpunkt-Disziplin darin (`_eligible`; in der App blendet `loadPeople` die übrigen aus, außer sie standen
  in der Liga je im Kader); von ihnen zählen alle Ergebnisse, auch in anderen Bereichen. Gruppen (Schwerpunkt-Disziplin,
  `disciplines.event_group`): Lauf 800…Hindernis, Sprint 100/200/400, Hürden Kurz-/Langhürden, Sprung 4, Wurf 4, Mehrkampf, Gehen.
  Blöcke als Positionen: „Mittel“, „Lang“, „Sprint“, „Hürden“, „Sprung“, „Wurf“. Spiele (Voreinstellungen `AREA_PRESETS` in
  `web/sport/lib.js`): nur Lauf, Sprint und Hürden, nur Sprung, nur Wurf (kleine Ligen empfohlen), alle (Blöcke) oder eigene Auswahl. Sprung/Wurf/Mehrkampf: mehr ist besser (`disciplines.higher_better`,
  `_mark_cost` in der Datenbank, `markCost`/`higherBetter` in `importer/disciplines.ts`; Test prüft Gleichstand mit `research/disciplines.txt`).
- `web/config.js` ist nur für lokale Tests und darf nicht eingecheckt werden. Keine Secrets in Code oder Chat.
- Mobile first: Die App wird fast nur auf dem iPhone (installiert als Web-App) genutzt. Nichts darf rechts
  abgeschnitten sein; lieber umbrechen oder kürzen. Fristen mit 0:00 Uhr als Vortag ohne Uhrzeit anzeigen (`fmtUntil` in `web/lib.js`).

## Plan des Nutzers

- Der Nutzer führt einen Plan als Dokument: „Runner Fantasy – mein Plan“
  (https://claude.ai/artifact/9zo7NFLFnNTV7QsQFuRgJC, Claude-Docs-Dokument).
- **Nach jeder Aktion und jeder Anfrage aktualisieren:** neue Aufgaben eintragen, Erledigtes abhaken bzw. in „Schon erledigt“
  verschieben, länger Erledigtes und nicht mehr Relevantes entfernen. Kurz halten.

## Aufbau der App (in beiden Apps gleich)

- `web/app.js`, `web/views/*.js`, `web/views/admin/*.js`: **in Athletics Fantasy und UCI Fantasy wortgleich**. Änderungen dort immer in
  beiden Apps vornehmen (Datei kopieren). Alles, worin sich die Sportarten unterscheiden, steht in `web/sport/`:
  - `sport/index.js`: `SPORT` (Begriffe Athlet/Fahrer in allen Fällen, Texte; Datenbank-Namen sind in beiden Apps gleich), `pid()`, `rank()`,
    `selectable()`, `usePeopleFilter()`, `PersonLine`, `labelText()`
  - `sport/views.js` (Navigation, eigene Seiten, Laden der Personen), `sport/settings.js` (Liga-Einstellungen), `sport/lineup.js`
    (Aufstellung), `sport/matchdays.js` (Spieltag-Vorschläge), `sport/admin.js` (Zusatzbereiche im Admin) und die Sportart-Seiten
    (Personenliste, Wettkämpfe/Rennen, Profil, ggf. Kalender/Toplisten).
- Datenbank: `supabase/schema/NN_*.sql` mit gleichen Nummern und Namen in beiden Apps. Sportart-Schicht `02_sportart.sql`:
  `_word()` (Begriffe in Meldungen wie `SPORT`), `_fmt_pts()`, `_pts_digits()`, `_eligible(liga, athlet)` (darf geholt werden), `_app()` (Repository, Kurzname),
  `_sport_tick()` (Datenabruf-Zeiten), `_draft_open_slots()`/`_draft_fits()` (Snake-Draft: automatischer Pick füllt offene Positionen;
  vorher gilt die Vormerkliste `draft_queue`, `set_draft_queue`), `_league_lang()` (Sprache der Push-Texte je Liga), ggf. Positionen/Gruppen.
  Fristen nie vor dem Draft: `_fit_deadlines` (`08_spieltage.sql`) schiebt Waiver-Runde/Stichtag offener Spieltage hinter den Draft (+1/+2 Tage) –
  bei Spieltag anlegen, Draft-Termin, Draft-Ende und im Zeitplaner, solange die Liga im Aufbau ist.
  Vor dem ersten Spieltag keine Wechsel-/Waiver-Runde (ausdrücklicher Wunsch des Nutzers): beim Draft-Ende setzt `_open_first_matchday` (`12_waiver.sql`)
  die freie Phase, `_first_matchday`/`_free_phase` prüfen sie, in der App `isFirstMatchday` (`views/deadline.js`); Test `tests/sql/26_erster_spieltag.sql`. Ganzer Saisonablauf mit Prüfungen: `tests/sql/24_saisonablauf.sql`. Draft-Uhr ohne offene App: `_draft_clock()` (`17_zeitplaner.sql`, pg_cron alle 10 Sekunden).
  Erinnerung 24 Stunden vor Waiver-Runde und Stichtag: `remind_deadlines()` (`14_stichtage.sql`, aus `scheduler_tick`).
  Hinfällige Tauschangebote/Anträge beendet `_check_offers()` (`13_tausch.sql`, gleiche Prüfung wie bei der Ausführung: `_trade_problem`/`_claim_valid`)
  sofort mit Push – nach jeder Kaderänderung und im Zeitplaner; unbeantwortete Tauschangebote verfallen dort nach 14 Tagen.
  Geschäfte im Profil (`OwnerLine` in `views/owner.js`): `athlete_market()` (`12_waiver.sql`) sagt Besitzer, holbar und Phase; die Knöpfe
  öffnen die üblichen Formulare über `#/league/<id>/waiver/<Person>` bzw. `#/league/<id>/trade/<Person>` (Reiter Team → Tausch).
  Hinweis (kein Verbot) bei unbesetzbaren Positionen nach Wechsel/Tausch: `LineupGapHint` (`sport/index.js`, `unfilledPositions` in `sport/lib.js`). Wortgleich in beiden Apps: 03, 05–08, 12–14, 16, 17 und alle `tests/sql/*` außer `06_deadlines`/`fixtures` (Liste in `scripts/shared.mjs`) – Meldungen dort nur
  mit `_word('one'|'oneAcc'|'many'|'manyDat'|'team'|'teamGen'|'waiver'|…)`, nie „Athlet“/„Fahrer“ fest. Ebenso heißt der
  Antrag auf freie Personen je App anders: `SPORT.waiver` / `_word('waiver')` = „Wechsel“ (Athletics Fantasy) bzw. „Waiver“ (UCI Fantasy).
- Gemeinsame Dateien sind in `scripts/shared.mjs` aufgezählt, ihre Prüfsummen stehen in `shared-files.json` (in beiden Apps gleich).
  `tests/shared.test.ts` scheitert, wenn eine davon nur in einer App geändert wurde: Änderung in die andere App kopieren und in beiden
  `node scripts/shared.mjs update` ausführen. `web/lib.js` und `web/style.css` sind gemeinsam; Leichtathletik-Helfer stehen in `web/sport/lib.js`, Farben und
  sportartspezifische Gestaltung in `web/sport/style.css`.
  Gemeinsam sind auch `datasync/db.py`, `send_push.py`, `send_feedback.py` (App-Name aus `datasync/app_info.py`), `web/vendor/`,
  `tsconfig.json` und der Testablauf `ci.yml`; ihre Tests stehen in `tests/datasync/test_common.py`.
- Sprache: Die App ist deutsch geschrieben. `SPORT.uiLang(liga)` (in `sport/config.js`) wählt die Sprache je Liga (Niederlande → `nl`);
  `setLang`/`registerTexts` in `web/i18n.js` (gemeinsam) übersetzen dann die fertige Seite Satz für Satz aus dem Wörterbuch
  `web/sport/i18n-nl.js` (Test `tests/i18n.test.ts`: jeder deutsche Text der App und jede Meldung der Datenbank (`raise exception`) hat eine
  Übersetzung, jeder Schlüssel kommt vor). Neue Texte dort mit eintragen. Rückfragen nur über `ask()` (`web/lib.js`, übersetzt), nie `confirm()`. UCI Fantasy bleibt deutsch.
- Tests: `tests/sql/NN_*.sql` (Spiellogik, in beiden Apps gleich), `tests/*.test.ts` (u. a. `workflows.test.ts`: jeder von der
  Datenbank gestartete Ablauf existiert), Oberflächentest `tests/ui/smoke.test.ts`
  (öffnet alle Seiten in der iPhone-Ansicht und scheitert bei jedem Fehler; dazu Abläufe per Klick mit Prüfung in der Datenbank:
  Wechsel-/Waiver-Antrag, Tausch anbieten, Snake-Pick mit Ja/Nein – neue Abläufe dort ergänzen; beide Apps gleich).

- Draft (Snake): Filter wie bei freien Personen (`usePeopleFilter`); Hinweis vor dem Pick, wenn die Person auf keine offene Position mehr passt und am Ende eine leer bliebe (`draftGap` in `sport/index.js`), die Uhr wählt trotzdem (aus der Vormerkliste nur, wer die Aufstellung besetzbar lässt: `_draft_pick_ok` in `02_sportart.sql`). Aufstellung: Abgegebene fallen sofort heraus (`sport/lineup.js`).

## Ablauf einer Änderung

Schritt für Schritt: Skill `aenderung` (`.claude/skills/aenderung/SKILL.md`, in beiden Apps gleich). Beim Start einer Cloud-Sitzung
richtet `.claude/hooks/session-start.sh` Pakete und das Test-PostgreSQL ein.

1. Auf einem Arbeitszweig ändern, lokal prüfen (siehe unten).
2. Pull Request auf `main` erstellen und mergen (Squash). Danach laufen automatisch:
   „App veröffentlichen“ (GitHub Pages, wenige Minuten) und bei SQL-Änderungen „Datenbank einrichten“.
3. Live-Daten prüfen: täglich automatisch „Gesundheitscheck“ (`health.yml`, `_health_check()` in `17_zeitplaner.sql`; schlägt bei
   Problemen fehl, GitHub mailt) – nach einer Änderung von Hand starten. Gezielt: „Datenbank abfragen (nur lesen)“ (`db-query.yml`) mit einer SQL-Abfrage starten,
   Ergebnis steht im Job-Log. Für einen Überblick: „Datenstand prüfen“ (`db-status.yml`).
4. Dem Nutzer sagen, dass er die App neu laden soll (installierte App: ganz schließen und neu öffnen).

- Updates: `.github/dependabot.yml` öffnet monatlich Pull Requests für neue Versionen (Actions, npm, pip; Sicherheitsupdates sofort).
  Prüfen wie jede Änderung (Tests grün, ggf. Hinweise in den Release Notes) und mergen; `web/vendor/` wird von Hand erneuert.

## Code-Regeln (App)

- Bausteine wiederverwenden statt neu bauen (`web/views/ui.js`): `RankList` (Ranglisten mit Medaille und `TeamBadge`), `FilterBar`
  (Suchfeld, Schnellfilter, „Filter“ mit Zähler), `StatTiles`, `MenuItem`, `Choice`/`NumberChips`, `TeamSelect`, `Ico`. Teams immer mit Logo (`TeamBadge`).
- Datum und Namen nur über `web/format.js` (`today()`, `isoDate()`, `daysAgo()`, `fmtDate`, `fmtUntil`, `normName`): Kalendertage in deutscher
  Zeit, nie `toISOString().slice(0, 10)` (UTC – ESLint verbietet es). Reine Helfer gehören in `format.js` (ohne Seite/Datenbank, Test `tests/format.test.ts`).
- `npm run lint` prüft streng (`eslint.config.mjs`: u. a. `eqeqeq`, `no-shadow`, `no-param-reassign`, `prefer-const`, `prefer-template`, keine Konsole,
  `confirm()` nur in `ask()`); `tests/code-rules.test.ts`: jede Datei beginnt mit einem Kommentar (Zweck, was sie erwartet), Helfer gibt es nur einmal.

## Lokal testen

- `npm test`: Spiellogik gegen echtes PostgreSQL 16 und Oberflächentest (Playwright, Chromium) (Schema wird zweimal eingespielt = Wiederholbarkeit), Punkte nach
  WA-Regeln, Positionen/Mixed, Draft; Parser- und Platzierungstests mit echten Daten der WM Tokio 2025 (`tests/fixtures/`).
  Lokal z. B. `initdb` + `pg_ctl` mit Socket in `/tmp/fa-pg`, Port 54329 (`TEST_DATABASE_URL` überschreibt).
  SQL-Tests in `tests/sql/NN_*.sql` (pgTAP-Schreibweise `is`/`ok`/`throws_ok`, kleiner Ersatz in `tests/sql/_tap.sql`, Beispieldaten
  `tests/sql/fixtures.sql`): Kader, Draft, Waiver, Tausch, Wertung/Einfrieren, Fristen, Berechtigungen – in beiden Apps gleich gehalten.
- `npm run lint`: TypeScript (`tsc`) und ESLint für den App-Code in `web/` (`eslint.config.mjs`, gemeinsam): unbekannte Namen
  (Tippfehler, fehlender Import – sonst Absturz erst beim Klick) und unbenutzte Variablen sind Fehler. Syntax einzeln: `node --check web/views/<datei>.js`.
- Python-Skripte (Push, Feedback): `tests/datasync/test_*.py` (unittest, ohne Netz, `FakeDb` statt `db.py`), laufen in `npm test` mit.
- Oberfläche: `tests/ui/seed.ts` (Testliga) + `tests/ui/mock-api.ts` (Supabase-Schnittstelle auf lokalem Postgres, RLS aktiv),
  `web/config.js` mit `http://localhost:54321`, `python3 -m http.server -d web`, Playwright in iPhone-Ansicht
  (Sitzung als `sb-localhost-auth-token` in localStorage). Die App scrollt innen (`.scroll`) – für ganze Seiten das Fenster hochstellen.
- Achtung: Die echte API liefert max. **1000 Zeilen** pro Abfrage – große Abfragen seitenweise (`all()` / `rpcAll()` in `web/lib.js`).
- Achtung: Bei Einbettungen (`leagues(...)`) den Fremdschlüssel nennen, sobald es mehrere Wege gibt
  (z. B. `leagues!managers_league_id_fkey(...)`).

## Daten

- Quelle nur **World Athletics**. Seit 14.12.2026 ist worldathletics.org eine neue Website (Next.js); die alte GraphQL-Schnittstelle
  liefert nichts mehr. Zugriff über `importer/wa-site.ts`: Seiten wie ein Browser laden und das eingebettete JSON lesen
  (`pageData`/`jsonAfter`). Ehrliche Kennung, Pausen zwischen Abfragen, keine Umgehung von Bot-Schutz.
  Umgestellt: Ergebnisse (`importer/sync-results.ts`), Toplisten/Pool (`sync-pool.ts`) und Rekorde (`sync-records.ts`) über die
  Server-Aktion `getTopListsData` (`serverAction` in `wa-site.ts`: Kennung aus dem JavaScript der Seite; Disziplin-Kennungen `ids` je
  Geschlecht in `importer/disciplines.ts`, Test gleicht sie mit `wa-disciplines.ts` ab), Bestleistungen (`sync-pbs.ts`: Profilseite
  `…/a-<WA-ID>/progression` mit Name, Land und Saisonbestleistungen je Disziplin-Kennung; Rückenwind über 2,0 ist dort nicht markiert →
  `athleteBests` filtert ihn; täglich nur Athleten ohne Bestleistungen, mit neuen Ergebnissen und reihum ein Siebtel, `PBS_ALL=1` alle).
  Kalender (`sync-calendar.ts`: JSON von `/en/api/competitions?toggle=upcoming&today=…&countryCode=GER|areaCode=EUR|rankingCategoryId=…`,
  Programm als Disziplin-Kürzel → `codeEvent`/`programme` in `calendar-filter.ts`; unbekannte Kürzel stehen im Protokoll).
  Detailergebnisse (geteilte Finals, Vorrunden, Meisterschaft im offenen Rennen): Server-Aktion `getCompetitionResultsView(Wettkampf, Tag)`
  (`fetchCompetitionDays`, alle Tage eines Wettkampfs) → `blocksFromDays` in `placings.ts` (Blöcke mit Überschrift „Titel - Kategorie“,
  z. B. „Dutch 10km Ch. - B“, Hauptwertung ohne). Nur für neue oder höchstens 14 Tage alte Ergebnisse (`DETAIL_DAYS`).
- Ergebnisse: Profilseite `…/en/athletes/a-<WA-ID>/results` (neueste Saison des Athleten, mit WA-Punkten); ältere Jahre wie die Jahresauswahl der Seite über die Server-Aktion `fetchResultsData` (`[[<DE_API_BASE_URL>/athlete-profile/<ID>/results-by-year/<Jahr>, "<Jahr>"], {}]`, nur Jahre aus `activeSeasons`; Vorjahr nachts im Januar, bei „Athlet hinzufügen“ und per Ablauf mit „Vorjahr“). Stündlich
  alle Kader-Athleten und die 30 am längsten nicht geprüften übrigen, nachts neue Athleten, Kader und ein Siebtel; Wettkampf-Signal (`importer/competition-signal.ts`: bis 5 Tage nach dem Ende jedes Wettkampfs aus Ergebnissen oder Kalender bei jedem Lauf die Ergebnisliste prüfen, fehlende Pool-Athleten im selben Lauf laden); Toplisten-Signal (Leistung in der Topliste, Ergebnis fehlt: 3 Tage stündlich, dann alle 24 Stunden bis 14 Tage, `toplist-signal.ts`)
  wie bisher. Ohne Änderung keine Neuberechnung. Disziplinnamen über die WA-Kennung (`importer/wa-disciplines.ts`); schon
  bekannte Ergebnisse behalten ihre bisherigen Namen (`adoptKnown`: Cross-Distanz, Wettkampfteile, Wind kamen nur von der alten
  Schnittstelle). Bei neuen Cross-/Straßenlauf-Ergebnissen hängt `resolveEventPlacings` die Strecke aus der Überschrift des
  Wettkampfteils an („- XC 7.5km“, `partTitle`). Ende-zu-Ende-Test: `tests/importer.test.ts`
  (Nachbau der Profilseite `tests/wa-page.ts` und der Supabase-Schnittstelle), echte Daten in `tests/fixtures/wa-site-results-*.json`.
- Nachträge: `wa_results.source = 'manual'` (+ `source_url`), angelegt über `save_manual_result`; der Importer löscht/überschreibt
  nur `source = 'wa'`. Nachtrag, Rekord und Meisterschaftsplatz von Hand rechnen nur die betroffenen Athleten neu
  (`rebuild_results(datum, array[athlet])`, ohne `refresh_pool`) – sonst bricht die App-Anfrage nach wenigen Sekunden ab. WA-Punkte (`wa_points`) aus den offiziellen WA-Tabellen `wa_scoring_tables` (`research/build_wa_scoring.py` → `research/wa_scoring.txt`,
  PDF über Ablauf „WA-Punktetabellen laden“), sonst aus `scoring_coefficients` (Parabel je Disziplin/Geschlecht aus WA-Ergebnissen, nachts neu berechnet).
  RaceResult/LADV nicht automatisch abrufen (siehe `research/fremdquellen-notizen.md`).
- Rohdaten in `wa_results`; `rebuild_results()` berechnet daraus die Punkte in `results` (die Spiellogik von UCI Fantasy liest nur `results`).
  Pool: `toplist_entries` → `refresh_pool()` setzt Bestleistung, `athletes.pool_rank` und `event_group`. Gruppe und Pool-Rang
  nach den Fantasy-Punkten ohne PB- und Rekord-Bonus (`_projection_points`, wie im Draft-Report) im Vorjahr des Spieljahrs (`game_year()`: ab 1.11. das Folgejahr; Cross nach Länge über `_result_group`; `rebuild_results` ruft danach `refresh_pool`),
  ohne Punkte beste Leistung, neue Athleten erste Leistung ab `new_group_threshold` (975) im Spieljahr, sonst Toplisten.
  Listen zeigen die beste Leistung der letzten 12 Monate (`athletes.recent_*`, in `refresh_pool`; ohne Staffeln/Zwischenzeiten/Mehrkampf-Teile).
  Namen: neue Athleten aus der Topliste, danach aus dem Kopf der WA-Profilseite (`sync-pbs.ts`, `athleteHeader`: „Vorname NACHNAME“, Groß-/Kleinschreibung egal) – so kommen Namenswechsel an.
  Länder: `pool_nations` (GER, NED; je Land Toplisten, Landesrekord „DR“, ggf. eigene Pool-Schwelle). Im Pool nur Athleten dieser Länder (`athletes.nation` laut WA-Profil, täglich aus `sync-pbs.ts`;
  neue zunächst mit dem Land der Topliste; Nationenwechsel → `refresh_pool` löscht sie über `prune_athletes(true)`, außer in einer Liga verwendet) oder `manual`.
  Jede Liga hat ein Land (`leagues.nation`, beim Anlegen gewählt, danach fest); `_eligible`/`eligible` lassen nur Athleten dieses Landes zu (auch von Hand hinzugefügte).
  Alles Länderbezogene fragt die App nur für das Land der Liga ab (`_nation_ok`, Parameter `p_nation`: `athlete_points`, `athlete_points_recent`,
  `top_results`, `competition_disciplines`, `competition_results`, `toplist`; `loadPeople` lädt nur Athleten des Landes und frühere Kader-Athleten).
  Faktoren je Disziplin in `research/disciplines.txt`; Änderungen an bestehenden Faktoren einmalig über `schema_changes` in `build_placing_sql.py`
  (Mehrkampf: Zehnkampf 4, Siebenkampf (auch Halle) 3, Fünfkampf Halle 2,5; Lauf: 3000 m/2 Meilen 1,3, 5000 m/Hindernis 1,5, 10.000 m/10 km/Cross 2, Halbmarathon 2,5, Marathon 4;
  Gehen wie Lauf über die gleiche Strecke; Sprung und Speer 1,3, Kugel/Diskus 1, Hammer 1,5).
  `rebuild_results`: je Athlet, Wettkampf und Disziplin Leistung + Platzierung nur der besten Runde (PB-/Rekord-Bonus jede Runde); Mehrkampf-Einzeldisziplinen (`wa_race` CE…) Leistung (ab 1000) und PB-/Rekord-Bonus, keine Platzierung;
  Staffeln (`_is_relay`) nie PB-Bonus.
- Bestleistungen: `importer/sync-pbs.ts` (Saisonbestleistungen der Profilseite, `fetchAthleteBests`) → `athlete_pbs` (Profil)
  und `athlete_pb_before` (beste Leistung vor 2025). PB-Bonus `scoring_config.pb_points` über `_pb_factor()` in `rebuild_results`
  (schneller als alles davor = 1, gleich = 0,5 „=PB“; eingestellte Rekorde `=DR/=ER/=WR` halb; ab Schwelle, auch Zwischenzeiten, keine Staffeln; Halle = „… Short Track“).
- Rekorde: `importer/sync-records.ts` liest die All-time-Listen (alle Leistungen) DE/Europa/Welt, `recordMarks()` erkennt Rekorde ab 2025
  (auch inzwischen verbesserte) → `apply_records` setzt `wa_results.record` (DR/ER/WR, nur hochstufen) → Bonus aus `scoring_config.record_*`.
  Meisterschaft im offenen Rennen: Die Ergebnisse eines Wettkampfs haben mehrere Blöcke (offenes Rennen ohne Überschrift und
  „Dutch 10km Ch. - B“); das Athletenergebnis nennt nur die Kategorie der Meisterschaft (B) – Kandidaten sind daher Ergebnisse mit
  Kategorie B in Wettkämpfen, die selbst keine Meisterschaft sind. `championshipPlacing()` (Platz über alle Finalläufe des Blocks) →
  `wa_results.champ_place/champ_category` (separates Update, Admin per `set_result_champ`); `category` = Kategorie des offenen Rennens
  aus dem Kalender (`fetchCompetitionCategory`, Kalender „Results“). Platzierung = höherer Wert.
  Zwischenzeiten (`_is_split`: „… - Split times“ / ST) geben nur Rekord- und PB-Bonus. „Datenbank einrichten“ rechnet danach alle Punkte neu.
- Athlet hinzufügen (Admin → Athleten): `request_athlete` → `athlete_requests` → Ablauf `add-athlete.yml` (`importer/add-athlete.ts`:
  WA-ID oder Profil-Link; Namen nur unter bekannten Athleten, die Suche der WA-Website ist nicht abrufbar; Stammdaten von der
  Profilseite `fetchAthleteBests`: Name, Land, Geburtsdatum aus dem Kopf, Geschlecht aus den Disziplinen, nicht von Hand; bei jedem
  Lauf werden alle `manual`-Athleten abgeglichen und ggf. korrigiert) → `athletes.manual = true` (immer im Pool,
  `ranking_points` aus bester WA-Leistung), dann Ergebnisse/Bestleistungen nur für diese Athleten (`ATHLETE_IDS`).
- Kalender: `importer/sync-calendar.ts` → `calendar_events` (WA-Kalender: weltweit ab GL, Europa ab A, Pool-Länder ab E;
  Programm aus den Disziplin-Kürzeln der Kalender-Schnittstelle, Bereiche je Wettkampf in `calendar_events.areas` aus `importer/calendar-filter.ts`;
  Programm-Disziplin → Schwerpunkt-Gruppe in `web/sport/groups.js` (`eventGroup`, auch Disziplin-Filter im Kalender; von App und Importer genutzt)).
  Kalender-Seite und Spieltag-Vorschläge (`web/sport/matchday-plan.js`, Tests `tests/matchdays.test.ts`) richten sich nach den
  Bereichen der Liga: Fachmeisterschaften (Cross/Straße, Winterwurf, Mehrkampf) nur in Ligen, die nur diesen Bereich spielen;
  ohne Lauf ab Oktober „Saisonpause“. Normale Spieltage unter 10 Tagen (Reste neben Meisterschaften) gehen im vorherigen auf (`mergeShort`).
  Landesmeisterschaften je Land der Liga (`NATIONAL` in `web/sport/matchday-plan.js`: DM/Hallen-DM bzw. NK/NK indoor, erkannt am WA-Namen
  „German …“/„Dutch … Championships“). Fehlen sie für ein Jahr bei WA, nicht raten: einmalig beim Verband nachschlagen (DLV-Terminliste
  bzw. Atletiekunie) und in `extra_calendar_events` (`supabase/schema/01_tabellen.sql`, mit `nation` und `source_url`) eintragen;
  der Spieltag-Vorschlag nimmt sie, solange WA keinen Termin hat. Vorgeschlagene Spieltage werden in der Sprache der Liga gespeichert.
- Cross: Disziplin heißt nur „Cross Country“, die Distanz steht im Wettkampfnamen („… - XC 7.5km“) → `cross_km()` in der Datenbank,
  `crossKm()`/`discWithKm()` in `web/lib.js`; Distanzfaktor aus `cross_distance_factors`. Mehrere Rennen eines Wettkampfs
  (z. B. Pforzheim 1,5 und 7,5 km) haben dieselbe Wettkampf-ID und werden über die Distanz im Label getrennt.
- Straßenlauf mit krummer Distanz: WA-Disziplin „Road Race“, Distanz im Wettkampfnamen („… - Non-standard distance 4.737 Mile“) →
  `road_km()`; gewertet wie die nächstkürzere Standarddistanz (`_scoring_discipline()` in `rebuild_results`: Platzierungstabelle und Faktor).
- Q/q: in den Ergebnissen der Website steht im Feld `qualified` „Q“ bzw. „q“, für Ausgeschiedene `null`.
- worldathletics.org ist aus der Claude-Umgebung gesperrt; erkunden per Workflow „WA-Website erkunden“ (`probe-site.yml`:
  Seiten im Browser, Rohtext mit Auswertung des eingebetteten JSON, Aufruf von Server-Aktionen).
- Namen: `athletes.id` = `wa-<WA-ID>` (Fremdschlüssel überall `athlete_id`), `competitions.id` = `wa-c<Wettkampf-ID>`
  (`results.competition_id`), Fantasy-Punkte `results.points`, Pool-Rang `athletes.pool_rank` – seit November 2026 in beiden Apps
  dieselben Namen (vorher `riders`/`pcs_slug`/`rider_slug`/`races`/`uci_*`; die Umbenennung steht oben in `supabase/schema/01_tabellen.sql`).
  In App-Code heißen manche Variablen noch `rider…` (z. B. `RiderCell`, `riderMap`). Daten ab 2025.

## Push „Neue Punkte“ und heiße freie Athleten

- `notify_new_points()` (aus `run_maintenance` nach jedem Ergebnisabruf): neue Zeilen aus `_score_rows` (zählen für einen Spieltag,
  bei Aufstellung nur Aufgestellte, höchstens 14 Tage alt) → eine Nachricht je Manager; gemeldet wird je Manager/Athlet/Wettkampf/Lauf
  einmal (`point_pushes`). Beim Einführen wurden alle bisherigen Punkte als gemeldet eingetragen.
- Athleten → „🔥 Heiße freie Athleten“: `athlete_points_recent(p_gender, p_days)`; 🔥 = die 10 freien mit den meisten Punkten der letzten 30 Tage.

## Mitteilungen (Glocke)

- Jede Nachricht (`notifications`) steht auch in der App: Glocke rechts im Liga-Kopf und mit Zahl der ungelesenen auf jeder Karte der Ligenliste (`web/views/inbox.js`, gemeinsam), nur die der geöffneten
  Liga (`league_id`: aus dem Manager bzw. dem Ziel „#/league/<id>/…“, `_notification_league`), die letzten 50, gelöscht nach 60 Tagen (`scheduler_tick`); Öffnen setzt `read_at` (`mark_notifications_read(liga)`). Nachrichten gehen an alle
  Manager mit Konto; ohne Push-Gerät gelten sie beim Anlegen schon als verschickt (Trigger `_notification_presend` in `03_hilfsfunktionen.sql`).
  Ausnahme „Du bist dran“ (`_notify_turn`): nur mit Push.
- Neuer Mitspieler (Beitritt oder freier Platz übernommen) und Mitspieler verlässt die Liga (Team → „Liga verlassen“, `remove_manager` für sich selbst): Mitteilung an den Liga-Admin (`_notify_admin_join`/`_notify_admin_leave` in `03_hilfsfunktionen.sql`).

## Feedback

- App: Mehr → Feedback (`web/views/feedback.js`), Bilder werden im Browser verkleinert (JPEG, max. 1600 px).
- Datenbank: `submit_feedback` → Tabellen `feedback`/`feedback_images`; startet sofort „Feedback senden“ (`feedback.yml`,
  `datasync/send_feedback.py`, SMTP-Secrets). Bilder werden nach dem Versand gelöscht.

## Offene Punkte (Stand November 2026)

- Einrichtung (Supabase-Projekt, Secrets, GitHub Pages) steht noch aus – siehe README „Einrichtung“.
- Der Importer ist mit echten Daten nur über die Erkundungs-Workflows geprüft; der erste echte Lauf sollte im Log kontrolliert werden.
- Ideen für später: Startlisten, Verletzungen/Pausen markieren.
- LADV als Zusatzquelle: automatisches Auslesen laut Nutzungsbedingungen verboten, API-Keys derzeit nicht vergeben
  (siehe `research/fremdquellen-notizen.md`). Erst wieder angehen, wenn ein Key vorliegt.
