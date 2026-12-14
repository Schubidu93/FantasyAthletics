// Welche kommenden Wettkämpfe im WA-Kalender nutzen ein Disziplin-Kürzel? (CODE, Standard HMARBC; gleiche Abfragen wie sync-calendar.ts)
import { fetchCompetitions } from "../importer/wa-site";

const CODE = process.env.CODE || "HMARBC";
const today = new Date().toISOString().slice(0, 10);
const queries: Record<string, string>[] = [
  ...[4, 11, 5, 6].map((id) => ({ rankingCategoryId: String(id) })), { areaCode: "EUR", rankingCategoryId: "1" },
  { countryCode: "GER" }, { countryCode: "NED" }];
const seen = new Set<number>();
for (const q of queries) {
  for (const c of await fetchCompetitions(today, q) as unknown as { Id: number; Name: string; ISOStartDate: string; Venue?: { Name?: string };
      Disciplines?: { Code: string; GenderCode: string; Name?: string }[] }[]) {
    if (seen.has(c.Id)) continue;
    seen.add(c.Id);
    const hits = (c.Disciplines ?? []).filter((d) => d.Code === CODE);
    if (hits.length) console.log(`TREFFER ${c.ISOStartDate?.slice(0, 10)} ${c.Name} (${c.Venue?.Name ?? ""}) https://worldathletics.org/competition/calendar-results/results/${c.Id} ${JSON.stringify(hits)}`);
  }
}
console.log(`${seen.size} Wettkämpfe geprüft`);
