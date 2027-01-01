// Ergebnisabruf von Anfang bis Ende: Importer (eigener Prozess) gegen den Nachbau der Supabase-Schnittstelle
// (tests/ui/mock-api.ts, lokale Datenbank) und einen Nachbau der WA-Schnittstelle in diesem Test.
// Geprüft wird vor allem, dass nur geladen wird, was nötig ist.
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { createServer, type Server } from "node:http";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, athlete, createUser, freshDb, urlFor, type Db } from "./db";
import { ACTIONS_SCRIPT, COMPETITION_ACTION, RESULTS_ACTION, actionsScript, athletePage, competitionPage } from "./wa-page";

const run = promisify(execFile);
const Y = new Date().getFullYear();
const today = new Date().toISOString().slice(0, 10);
const d3 = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10);   // Kalender-Wettkampf vor 3 Tagen (Anfang Januar im Vorjahr)
// Profilseiten je Athlet: im Januar lädt die Nacht auch das Vorjahr (eine Seite je Jahr), daher ohne Wiederholungen zählen
const pages = () => [...new Set(calls.pages)].sort();
const jan = (d: number) => `${Y}-01-${String(d).padStart(2, "0")}`;   // Tage im laufenden Jahr, nicht nach heute

// --- Nachbau WA-Website (Profilseiten) -------------------------------------------------------
type Res = { date: string; competition: string; venue?: string; discipline: string; disciplineId: number; race: string; place: string;
  mark: string; score: number; category: string; competitionId: number };
const wa = new Map<number, Res[] | "leer">();   // Athleten-ID -> Ergebnisse ("leer": Seite ohne Daten)
const calls = { pages: [] as number[], years: [] as string[], competitions: [] as number[], other: 0 };
let waServer: Server;
let waUrl = "";

function seasonsOf(id: number): Record<string, object[]> {
  const rows = wa.get(id);
  const seasons: Record<string, object[]> = {};
  if (!rows || rows === "leer") return seasons;
  for (const r of rows) {
    (seasons[r.date.slice(0, 4)] ??= []).push({ discipline: `Men's ${r.discipline.toLowerCase()}`, result: r.mark, resultNumeric: 0, wind: null,
      score: r.score, competitionName: r.competition, venueDisplayName: r.venue ?? "Ort (GER)", venueCountry: "GER", dateIso: r.date,
      competitionId: r.competitionId, disciplineId: r.disciplineId, listPosition: 0, category: r.category, place: r.place, race: r.race,
      remark: "", notLegal: false, records: [] });
  }
  return seasons;
}

/** Ergebnisseite eines Wettkampfs: alle Athleten mit einem Ergebnis daraus (ein Tag, ein Lauf je Disziplin) */
function competitionView(id: number) {
  const byDisc = new Map<number, object[]>();
  for (const [athleteId, rows] of wa) {
    if (rows === "leer") continue;
    for (const r of rows.filter((x) => x.competitionId === id)) {
      byDisc.set(r.disciplineId, [...(byDisc.get(r.disciplineId) ?? []),
        { rank: r.place.replace(".", ""), result: r.mark, athlete: { id: athleteId, firstName: "", lastName: "" } }]);
    }
  }
  return { dayOptions: [], selectedDay: "1",
    groups: [{ heading: null, disciplines: [...byDisc].map(([d, rows]) => ({ id: d, races: [{ roundLabel: "Final", rows }] })) }] };
}

/** Antwort der WA-Website: Profilseite (GET), Skript mit den Server-Aktionen, Jahresauswahl (POST fetchResultsData) */
function handleWa(method: string, url: string, action: string | undefined, body: string): string | null {
  if (url === ACTIONS_SCRIPT) return actionsScript();
  const c = url.match(/^\/en\/competitions\/calendar-results\/results\/(\d+)$/);
  if (c) {
    if (method !== "POST") return competitionPage();
    if (action !== COMPETITION_ACTION) return null;
    calls.competitions.push(Number(c[1]));
    return `0:{"a":"$@1","f":"","b":"2.0.0"}\n1:${JSON.stringify(competitionView(Number(c[1])))}\n`;
  }
  const m = url.match(/^\/en\/athletes\/[^/]*-(\d+)\/results$/);
  if (!m) { calls.other++; return null; }
  const id = Number(m[1]);
  if (method === "POST") {
    if (action !== RESULTS_ACTION) return null;
    const [[api, year]] = JSON.parse(body) as [[string, string], object];
    if (!api.endsWith(`/athlete-profile/${id}/results-by-year/${year}`)) return null;
    calls.years.push(`${id}/${year}`);
    return `0:{"a":"$@1","f":"","b":"2.0.0"}\n1:${JSON.stringify({ rowsBySeason: { [year]: seasonsOf(id)[year] ?? [] }, eventGroupsBySeason: {} })}\n`;
  }
  calls.pages.push(id);
  return athletePage(seasonsOf(id));
}

// --- Ablauf ----------------------------------------------------------------------------------
let db: Db;
let api: ChildProcess;
const PORT = 54391 + Math.floor(Math.random() * 500);
const serviceJwt = `x.${Buffer.from(JSON.stringify({ role: "service_role" })).toString("base64url")}.x`;

async function importer(modus: string, years = String(Y)) {
  calls.pages = []; calls.years = []; calls.competitions = []; calls.other = 0;
  const { stdout } = await run("npx", ["tsx", "importer/sync-results.ts"], {
    env: { ...process.env, MODUS: modus, SUPABASE_URL: `http://localhost:${PORT}`, SUPABASE_SERVICE_KEY: serviceJwt,
           WA_SITE_URL: waUrl, WA_CONCURRENCY: "2", WA_HOURLY: "1", RESULT_YEARS: years },
  });
  return stdout.trim();
}
const stored = async () => (await db.all(
  "select athlete_id, date::text, discipline, mark, result_score from wa_results order by athlete_id, date, discipline"))
  .map((r) => `${r.athlete_id} ${r.date} ${r.discipline} ${r.mark} ${r.result_score}`);
const EVENT: Record<string, number> = { "800 Metres": 10229501, "1500 Metres": 10229502, "5000 Metres": 10229609, "Cross Country": 10229623 };
const res = (date: string, discipline: string, mark: string, score: number, comp = 7400100): Res =>
  ({ date, competition: `Meeting ${comp}`, discipline, disciplineId: EVENT[discipline], race: "F", place: "1.", mark, score, category: "F",
     competitionId: comp });

beforeAll(async () => {
  db = await freshDb();
  await athlete(db, 101, "Läufer A", "men", "800 Metres", 1150);
  await athlete(db, 102, "Läuferin B", "women", "1500 Metres", 1150);
  await athlete(db, 103, "Läufer C", "men", "5000 Metres", 1150);
  await db.query("select refresh_pool(null)");
  waServer = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => { body += String(d); });
    req.on("end", () => {
      const html = handleWa(req.method ?? "GET", req.url ?? "", req.headers["next-action"] as string | undefined, body);
      res.writeHead(html === null ? 404 : 200, { "Content-Type": req.method === "POST" ? "text/x-component" : "text/html; charset=utf-8" });
      res.end(html ?? "Not found");
    });
  });
  await new Promise<void>((r) => waServer.listen(0, r));
  waUrl = `http://localhost:${(waServer.address() as { port: number }).port}`;
  api = spawn(process.execPath, ["--import", "tsx", "tests/ui/mock-api.ts"], { env: { ...process.env, DATABASE_URL: urlFor((db as unknown as { database: string }).database), PORT: String(PORT) }, stdio: "pipe" });
  // bereit, sobald die Mock-API meldet; bricht sie vorher ab, sofort mit ihrer Fehlermeldung scheitern (statt Zeitüberschreitung)
  let err = "";
  api.stderr!.on("data", (d) => { err += String(d); });
  await new Promise<void>((resolve, reject) => {
    api.stdout!.on("data", (d) => String(d).includes("Mock-API") && resolve());
    api.once("exit", (code) => reject(new Error(`Mock-API beendet (${code}): ${err.slice(-2000)}`)));
  });
}, 180_000);
afterAll(async () => {
  if (api.exitCode === null && api.signalCode === null) {
    api.kill();
    await new Promise((r) => api.once("exit", r));
  }
  waServer.close();
  await db.end();
});

describe("Ergebnisabruf", () => {
  it("nachts: neue Athleten einmal komplett, danach Kader und ein Siebtel", async () => {
    wa.set(101, [res(jan(1), "800 Metres", "1:46.00", 1150, 7400101), res(today, "800 Metres", "1:45.50", 1160)]);
    wa.set(102, [res(jan(1), "1500 Metres", "4:05.00", 1120)]);
    const out = await importer("nacht");
    expect(out).toMatch(/3 neue Athleten/);
    expect(pages()).toEqual([101, 102, 103]);
    expect(calls.other).toBe(0);
    expect(await stored()).toHaveLength(3);
    expect(Number((await db.one("select count(*) n from results")).n)).toBe(3);

    // zweite Nacht: nur noch ein Siebtel zur Kontrolle (bei 3 Athleten: einer) ...
    await importer("nacht");
    expect(pages()).toHaveLength(1);
    // ... plus alle Kader-Athleten
    const u = await createUser(db, "admin");
    await as(db, u);
    const lg = (await db.one("select create_league('Liga', 'Team', '{}') id")).id;
    const mgr = (await db.one("select id from managers where league_id = $1", [lg])).id;
    await db.query("insert into roster_entries (league_id, manager_id, athlete_id, price, source, acquired_on) values ($1, $2, 'wa-103', 1, 'offline', $3)", [lg, mgr, today]);
    await importer("nacht");
    expect(pages()).toContain(103);
    expect(pages()).toHaveLength(2);   // wa-103 (Kader) + eines der beiden übrigen
  });

  it("stündlich: Kader und die am längsten nicht geprüften; ohne Änderung keine Neuberechnung", async () => {
    const out = await importer("neu");
    expect(calls.pages).toHaveLength(2);   // wa-103 (Kader) + einer (WA_HOURLY=1)
    expect(calls.pages).toContain(103);
    expect(out).toMatch(/keine Änderungen/);
    // reihum: beim nächsten Mal ist der andere übrige Athlet dran
    const before = calls.pages.find((p) => p !== 103);
    await importer("neu");
    expect(calls.pages.find((p) => p !== 103)).not.toBe(before);
  });

  it("neue und korrigierte Ergebnisse, gelöschte verschwinden, Nachträge bleiben", async () => {
    // neues Ergebnis des Kader-Athleten: gespeichert und gewertet
    wa.set(103, [res(today, "5000 Metres", "13:40.00", 1170, 7400300)]);
    expect(await importer("neu")).toMatch(/1 Änderungen/);
    expect(await stored()).toContain(`wa-103 ${today} 5000 Metres 13:40.00 1170`);
    expect(Number((await db.one("select count(*) n from results where athlete_id = 'wa-103'")).n)).toBe(1);
    // Korrektur der Zeit
    (wa.get(103) as Res[])[0].mark = "13:40.10";
    (wa.get(103) as Res[])[0].score = 1169;
    await importer("neu");
    expect(await stored()).toContain(`wa-103 ${today} 5000 Metres 13:40.10 1169`);
    expect((await stored()).filter((s) => s.startsWith("wa-103"))).toHaveLength(1);
    // gelöschtes Ergebnis verschwindet beim nächsten Abruf des Athleten; Nachträge (z. B. RaceResult) bleiben
    (wa.get(101) as Res[]).splice(1, 1);
    await db.query(`insert into wa_results (athlete_id, date, competition, discipline, race, wa_race, mark, result_score, source)
                    values ('wa-101', $1, 'Stadtlauf', '10 Kilometres Road', 'F', 'F', '29:00', 1200, 'manual')`, [jan(2)]);
    await importer("voll");
    expect(calls.pages.sort()).toEqual([101, 102, 103]);
    expect((await stored()).filter((s) => s.startsWith("wa-101"))).toEqual([
      `wa-101 ${jan(1)} 800 Metres 1:46.00 1150`, `wa-101 ${jan(2)} 10 Kilometres Road 29:00 1200`]);
  });

  it("bekannte Ergebnisse behalten ihre bisherigen Namen (Cross-Distanz der alten Schnittstelle)", async () => {
    await db.query(`insert into wa_results (athlete_id, date, competition, venue, discipline, race, wa_race, wa_place, place, mark,
                      result_score, category, wa_competition_id, wa_event_id, source)
                    values ('wa-102', $1, 'Crosslauf, Ort - XC 7.5km', 'Ort (GER)', 'Cross Country', 'F', 'F', 3, 3, '24:00', 0, 'F',
                            7400400, 10229623, 'wa')`, [jan(3)]);
    wa.set(102, [...(wa.get(102) as Res[]), { ...res(jan(3), "Cross Country", "24:00", 0, 7400400), competition: "Crosslauf", place: "3." }]);
    expect(await importer("voll")).toMatch(/keine Änderungen/);
    const cross = await db.all("select competition, discipline from wa_results where athlete_id = 'wa-102' and date = $1", [jan(3)]);
    expect(cross).toEqual([{ competition: "Crosslauf, Ort - XC 7.5km", discipline: "Cross Country" }]);
  });

  it("Seite ohne Daten (z. B. falsche Kennung bei WA): nichts löschen", async () => {
    const before = (await stored()).filter((s) => s.startsWith("wa-101"));
    wa.set(101, "leer");
    const out = await importer("voll");
    expect(out).toMatch(/1 ohne Daten/);
    expect((await stored()).filter((s) => s.startsWith("wa-101"))).toEqual(before);
  });

  it("Wettkampf-Signal: bis 5 Tage nach dem Wettkampf übrige Teilnehmer aus dem Pool im selben Lauf nachladen", async () => {
    // alle drei waren beim Wettkampf; stündlich dran sind nur wa-103 (Kader) und einer der beiden übrigen (WA_HOURLY=1)
    wa.set(101, [res(jan(1), "800 Metres", "1:46.00", 1150, 7400101), res(today, "800 Metres", "1:47.00", 1130, 7400600)]);
    wa.set(102, [res(jan(1), "1500 Metres", "4:05.00", 1120), res(today, "1500 Metres", "4:06.00", 1110, 7400600)]);
    wa.set(103, [...(wa.get(103) as Res[]), res(today, "5000 Metres", "13:45.00", 1160, 7400600)]);
    const out = await importer("neu");
    expect(out).toMatch(/Wettkämpfe: 1 Athleten aus 1 Wettkämpfen nachgeladen/);
    expect(calls.competitions).toContain(7400600);
    expect(calls.pages.sort()).toEqual([101, 102, 103]);
    const got = async () => (await db.all("select athlete_id from wa_results where wa_competition_id = 7400600 order by 1")).map((r) => r.athlete_id);
    expect(await got()).toEqual(["wa-101", "wa-102", "wa-103"]);
    // WA trägt später einen weiteren Teilnehmer nach: nächster Abruf prüft die Ergebnisseite wieder und lädt ihn
    await athlete(db, 104, "Läufer D", "men", "800 Metres", 1150);
    await db.query("select refresh_pool(null)");
    await db.query("insert into athlete_sync (athlete_id, year, checked_at) values ('wa-104', $1, now())", [Y]);
    wa.set(104, [res(today, "800 Metres", "1:48.00", 1120, 7400600)]);
    expect(await importer("neu")).toMatch(/Wettkämpfe: 1 Athleten/);
    expect(await got()).toEqual(["wa-101", "wa-102", "wa-103", "wa-104"]);
    // vollständig: niemand zusätzlich
    expect(await importer("neu")).not.toMatch(/Wettkämpfe:/);
    // Kalender-Wettkampf von vor 3 Tagen, noch ohne Ergebnis in der App: wird ebenfalls geprüft
    await db.query("insert into calendar_events (id, name, start_date, end_date) values (7400700, 'Meeting', $1, $1)", [d3]);
    wa.set(102, [...(wa.get(102) as Res[]), res(d3, "1500 Metres", "4:04.00", 1125, 7400700)]);
    await importer("neu");
    expect(calls.competitions).toContain(7400700);
    expect(await db.all("select athlete_id from wa_results where wa_competition_id = 7400700")).toEqual([{ athlete_id: "wa-102" }]);
    wa.delete(104);
  });

  it("ältere Jahre wie die Jahresauswahl der Seite (fetchResultsData), nur wenn WA das Jahr anbietet", async () => {
    wa.set(103, [...(wa.get(103) as Res[]), res(`${Y - 1}-06-01`, "5000 Metres", "13:50.00", 1150, 7400500)]);
    await importer("voll", `${Y},${Y - 1}`);
    // 101/102 haben kein Vorjahr: keine Anfrage, nichts geändert (Anfang Januar liegt das Meeting von 102 vor 3 Tagen im Vorjahr)
    expect(calls.years).toEqual(d3 < `${Y}` ? [`102/${Y - 1}`, `103/${Y - 1}`] : [`103/${Y - 1}`]);
    expect(await stored()).toContain(`wa-103 ${Y - 1}-06-01 5000 Metres 13:50.00 1150`);
    expect(await stored()).toContain(`wa-103 ${today} 5000 Metres 13:40.10 1169`);
    expect(calls.other).toBe(0);
  });
});
