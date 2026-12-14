// Rekorde (DR = Landesrekord, ER, WR) an Ergebnissen ab 2025 kennzeichnen – aus den All-time-Listen von World Athletics
// (je Land aus pool_nations, Europa, Welt; alle Leistungen statt nur der besten je Athlet). Erkennt auch Rekorde,
// die inzwischen wieder verbessert wurden. Täglich im Ablauf „Athletenpool laden“.
import { gendersOf, TOPLIST_DISCIPLINES } from "./disciplines";
import { recordMarks } from "./records";
import { adminClient, rpc } from "./supabase";
import { sleep } from "./wa";
import { fetchAllTime, type Region } from "./wa-site";

const db = adminClient();
const SINCE = "2025-01-01";
const WIDE: [string, Region][] = [["ER", { scope: "area", code: "EUR" }], ["WR", { scope: "world" }]];

// eigener Ablauf ohne sync_status: ein Fehler hier soll in der App nicht als Ergebnis-Fehler erscheinen
const main = async () => {
  const { data: nations, error } = await db.from("pool_nations").select("wa_code").order("sort");
  if (error) throw error;
  const REGIONS: [string, Region][] = [...(nations as { wa_code: string }[]).map((n): [string, Region] =>
    ["DR", { scope: "federation", code: n.wa_code.toUpperCase() }]), ...WIDE];
  const found: { athlete_id: string; discipline: string; date: string; mark: string; record: string }[] = [];
  const failures: string[] = [];
  let lists = 0;
  for (const d of TOPLIST_DISCIPLINES) {
    for (const gender of gendersOf(d)) {
      for (const [rec, region] of REGIONS) {
        try {
          const rows = await fetchAllTime(d.ids[gender]!, region, SINCE);
          lists++;
          // leere Liste = vermutlich falscher Aufruf (z. B. Region) – sichtbar machen statt still nichts zu finden
          if (!rows.length) failures.push(`${rec} ${d.name} ${gender}: leere Liste`);
          else if (!rows.some((r) => r.date)) failures.push(`${rec} ${d.name} ${gender}: Liste ohne Datum`);
          for (const r of recordMarks(rows, SINCE, d.name)) {
            const record = r.tied ? `=${rec}` : rec;
            found.push({ athlete_id: `wa-${r.athleteId}`, discipline: d.name, date: r.date!, mark: r.mark, record });
            console.log(`${record} ${d.name} ${gender}: ${r.name} ${r.mark} (${r.date})`);
          }
        } catch (e) {
          failures.push(`${rec} ${d.name} ${gender}: ${(e as Error).message}`);
        }
        await sleep(800);
      }
    }
  }
  if (failures.length > lists) throw new Error(`Zu viele Fehler:\n${failures.slice(0, 20).join("\n")}`);
  const marked = found.length ? await rpc<number>(db, "apply_records", { p_rows: found }) : 0;
  return `Rekorde: ${lists} All-time-Listen gelesen, ${found.length} Rekordleistungen seit ${SINCE}, ${marked} Ergebnisse neu gekennzeichnet` +
    (failures.length ? `\n${failures.length} Fehler:\n${failures.slice(0, 20).join("\n")}` : "");
};

try {
  console.log(await main());
} catch (e) {
  console.error(e instanceof Error ? (e.stack ?? e.message) : JSON.stringify(e));
  process.exitCode = 1;
}
