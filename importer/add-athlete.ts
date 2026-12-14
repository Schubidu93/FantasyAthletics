// Athlet hinzufügen (Admin → Athleten): offene Aufträge aus athlete_requests abarbeiten.
//   Eingabe: WA-ID oder Link zum WA-Profil („…/athletes/germany/tom-thurley-14682657“). Namen findet die neue WA-Website
//   nicht für uns (ihre Suche ist nicht abrufbar) – ein Name wird nur unter den schon bekannten Athleten gesucht.
//   Stammdaten (Name, Land, Geburtsdatum, Geschlecht) von der Profilseite → athletes (manual = true, damit immer im Pool).
// Aufruf: `tsx importer/add-athlete.ts` (schreibt ATHLETE_IDS nach $GITHUB_ENV für die nächsten Schritte)
//         `tsx importer/add-athlete.ts --finish` (Aufträge auf „fertig“ setzen, Pool neu bilden)
import { appendFileSync } from "node:fs";
import { idFromQuery } from "./add-athlete-id";
import { normalizeName } from "./placings";
import { adminClient, rpc, selectAll } from "./supabase";
import { sleep } from "./wa";
import { fetchAthleteBests } from "./wa-site";

const db = adminClient();
type Req = { id: number; query: string; status: string };
type Gender = "men" | "women";

/** Stammdaten von der WA-Profilseite */
async function basic(id: number): Promise<{ name: string; nation: string | null; birth: string | null; gender: Gender | null }> {
  await sleep(700);
  const b = await fetchAthleteBests(id);
  if (!b.name) throw new Error(`Keine Daten für WA-ID ${id}`);
  return { name: b.name, nation: b.nation, birth: b.birth, gender: b.gender };
}

// Von Hand hinzugefügte Athleten: Geschlecht mit World Athletics abgleichen (früher wurde es von Hand gewählt)
async function checkGenders(log: string[]): Promise<boolean> {
  const { data } = await db.from("athletes").select("id, wa_id, name, gender").eq("manual", true);
  let changed = false;
  for (const a of data ?? []) {
    if (!a.wa_id) continue;
    try {
      const g = (await basic(a.wa_id)).gender;
      if (g && g !== a.gender) {
        const { error } = await db.from("athletes").update({ gender: g, updated_at: new Date().toISOString() }).eq("id", a.id);
        if (error) throw new Error(error.message);
        log.push(`${a.name}: Geschlecht ${a.gender} → ${g} (laut World Athletics)`);
        changed = true;
      }
    } catch (err) {
      log.push(`${a.name}: Geschlecht nicht prüfbar (${(err as Error).message})`);
    }
  }
  return changed;
}

/** Name unter den bekannten Athleten (alle Wörter der Eingabe im Namen) */
async function knownByName(query: string) {
  const words = normalizeName(query).split(" ");
  const all = await selectAll<{ wa_id: number | null; name: string; nation: string | null }>((a, b) =>
    db.from("athletes").select("wa_id, name, nation").ilike("name", `%${words.sort((x, y) => y.length - x.length)[0]}%`).order("id").range(a, b));
  return all.filter((h) => h.wa_id && words.every((w) => normalizeName(h.name).includes(w)));
}

const finish = process.argv.includes("--finish");

const main = async () => {
  if (finish) {
    await rpc(db, "refresh_pool", {});
    const { data } = await db.from("athlete_requests").update({ status: "fertig", done_at: new Date().toISOString() })
      .eq("status", "läuft").select("id");
    return `Athlet hinzufügen: ${data?.length ?? 0} Aufträge fertig, Pool neu gebildet`;
  }
  const { data: reqs, error } = await db.from("athlete_requests").select("id, query, status").eq("status", "offen").order("id");
  if (error) throw new Error(error.message);
  const ids: string[] = [];
  const log: string[] = [];
  if (await checkGenders(log)) {
    // Punkte (WA-Punkte für Nachträge), Saisonränge und Pool hängen vom Geschlecht ab
    await rpc(db, "rebuild_results", {});
    for (let y = 2025; y <= new Date().getFullYear(); y++) await rpc(db, "refresh_season_stats", { p_year: y });
    await rpc(db, "refresh_pool", {});
  }
  for (const r of (reqs ?? []) as Req[]) {
    const set = (patch: Record<string, unknown>) => db.from("athlete_requests").update(patch).eq("id", r.id);
    try {
      let id = idFromQuery(r.query);
      if (!id) {
        const hits = await knownByName(r.query);
        if (hits.length !== 1) {
          const list = hits.slice(0, 6).map((h) => `${h.name} (${[h.nation, `ID ${h.wa_id}`].filter(Boolean).join(", ")})`);
          await set({ status: hits.length ? "mehrdeutig" : "fehler", done_at: new Date().toISOString(),
            message: hits.length ? `Mehrere Treffer – bitte mit WA-ID neu anlegen: ${list.join("; ")}`
              : "Name nicht gefunden – bitte den Link zum Profil bei World Athletics oder die WA-ID angeben." });
          log.push(`${r.query}: ${hits.length} Treffer`);
          continue;
        }
        id = hits[0].wa_id!;
      }
      const b = await basic(id);
      const gender = b.gender;
      if (!gender) throw new Error(`Geschlecht von ${b.name} bei World Athletics nicht gefunden.`);
      const slug = `wa-${id}`;
      const { error: e } = await db.from("athletes").upsert({ id: slug, wa_id: id, name: b.name, gender, nation: b.nation,
        ...(b.birth ? { birth_date: b.birth } : {}), manual: true, updated_at: new Date().toISOString() }, { onConflict: "id" });
      if (e) throw new Error(e.message);
      await set({ status: "läuft", athlete_id: slug, message: `${b.name} (${b.nation ?? "?"}) angelegt, Ergebnisse werden geladen …` });
      ids.push(slug);
      log.push(`${r.query} → ${b.name} (${slug})`);
    } catch (err) {
      await set({ status: "fehler", done_at: new Date().toISOString(), message: (err as Error).message.slice(0, 300) });
      log.push(`${r.query}: Fehler ${(err as Error).message}`);
    }
  }
  if (!reqs?.length) log.push("Keine offenen Aufträge");
  if (process.env.GITHUB_ENV) appendFileSync(process.env.GITHUB_ENV, `ATHLETE_IDS=${ids.join(",")}\n`);
  return `Athlet hinzufügen:\n${log.join("\n")}`;
};

try {
  console.log(await main());
} catch (e) {
  console.error(e instanceof Error ? (e.stack ?? e.message) : JSON.stringify(e));
  process.exitCode = 1;
}
