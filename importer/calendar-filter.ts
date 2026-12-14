// Kalender: Erkennen, welche Bereiche (Lauf, Sprint, Hürden, Sprung, Wurf, Mehrkampf, Gehen – wie die Liga-Bereiche) ein
// Wettkampf für Erwachsene anbietet – aus dem Programm oder ersatzweise aus dem Namen.

// Programm („Events to be staged“): „100m“, „400mH“, „1500m“, „3000mSC“, „5 km Road“, „Long Jump“, „20 km Race Walk“ …
// Jugend, Masters und Staffeln zählen nicht.
import { AREAS, eventGroup, groupArea } from "../web/sport/groups.js";

export const NOT_SENIOR = /\bU\s?\d{2}\b|\b[MW]\s?\d{2}\b|4\s*x|relay|staffel|masters/i;
/** Bereich einer Disziplin im Programm (null = Jugend, Staffel oder unbekannt) */
export const eventArea = (e: string): string | null => (NOT_SENIOR.test(e) ? null : groupArea(eventGroup(e)));
/** Disziplinen für Erwachsene, die einem Bereich zugeordnet werden können */
export const seniorEvents = (events: string[]) => events.filter((e) => eventArea(e));
/** Laufdisziplinen ab 800 m */
export const runningEvents = (events: string[]) => events.filter((e) => eventArea(e) === "Lauf");

// Ohne Programm: Bereiche, die der Name verrät (z. B. „Hylo Javelin Meeting“ → Wurf); sonst unbekannt
const AREA_NAME: [string, RegExp][] = [
  ["Wurf", /throw|hammer|javelin|discus|shot ?put|wurf|kugel|speer/i],
  ["Sprung", /pole vault|jump|stabhoch|sprung|springen/i],
  ["Mehrkampf", /combined events|multi|decathlon|heptathlon|pentathlon|mehrkampf/i],
  ["Gehen", /race ?walk|walking|geher/i],
  ["Sprint", /\bsprint/i],
];
export const nameAreas = (name: string) => {
  const found = AREA_NAME.filter(([, re]) => re.test(name)).map(([a]) => a);
  return found.length ? found : null;
};
/** Bereiche eines Wettkampfs: aus dem Programm, sonst aus Art (Straße/Cross = Lauf) und Name; null = unbekannt (alle) */
export function calendarAreas(units: { events: string[] }[] | null, kinds: string[], name: string): string[] | null {
  const set = new Set<string>();
  if (units) for (const u of units) for (const e of u.events) { const a = eventArea(e); if (a) set.add(a); }
  else {
    if (kinds.some((k) => k === "road" || k === "cross")) set.add("Lauf");
    const byName = nameAreas(name);
    if (byName) byName.forEach((a) => set.add(a));
    else if (kinds.includes("track")) return null;
  }
  return AREAS.filter((a) => set.has(a));
}

// Neue WA-Website (seit 14.12.2026): Programm als Disziplin-Kürzel („100“, „200sh“ Halle, „400H“, „3000SC“, „PV“, „HMAR“,
// „XSE“ Cross Erwachsene, „DEC“ …) → Programm-Name wie bisher („100m“, „400mH“, „Pole Vault“ …).
// null = nicht für Erwachsene (Jugendgeräte „SPY“/„SPYG“, Jugend-Cross „XJ“/„XU23“, Staffeln), undefined = unbekanntes Kürzel.
const CODE_NAME: Record<string, string> = {
  HJ: "High Jump", PV: "Pole Vault", LJ: "Long Jump", TJ: "Triple Jump", SP: "Shot Put", DT: "Discus Throw", HT: "Hammer Throw",
  JT: "Javelin Throw", DEC: "Decathlon", HEP: "Heptathlon", PEN: "Pentathlon", MAR: "Marathon", HMAR: "Half Marathon",
  XSE: "Cross Country", XC: "Cross Country", MILE: "Mile", ROADMILE: "Mile Road",
  HMW: "Half Marathon Race Walk", MARW: "Marathon Race Walk",
};
export function codeEvent(code: string): string | null | undefined {
  const c = code.trim().toUpperCase().replace(/SH$/, "");   // Halle wie draußen
  if (CODE_NAME[c]) return CODE_NAME[c];
  if (c === "HMARBC") return null;   // gemischtes Halbmarathon-Rennen der Straßenlauf-WM (Yangzhou 2027), kein Einzelrennen
  if (/^\d+X/.test(c) || /^X(?!SE$|C$)/.test(c) || /^(HJ|PV|LJ|TJ|SP|DT|HT|JT|DEC|HEP|PEN|\d+H)Y/.test(c) || /U\d{2}$/.test(c)) return null;
  let m: RegExpMatchArray | null;
  if ((m = c.match(/^(\d+)H$/))) return `${m[1]}mH`;
  if ((m = c.match(/^(\d+)SC$/))) return `${m[1]}mSC`;
  if ((m = c.match(/^(\d+)KSC$/))) return `${m[1]}000mSC`;                     // 3KSC = 3000 m Hindernis
  if ((m = c.match(/^(\d+)$/))) return `${m[1]}m`;
  if ((m = c.match(/^(\d+(?:\.\d+)?)KW$/))) return `${m[1]} km Race Walk`;
  if ((m = c.match(/^(\d+(?:\.\d+)?)(?:KR?|RR)$/))) return `${m[1]} km Road`;   // 10K, 10RR
  return undefined;
}

/** Programm je Geschlecht aus den Disziplin-Kürzeln; unbekannte Kürzel werden gesammelt (Hinweis im Protokoll) */
export function programme(c: { Disciplines?: { Code: string; GenderCode: string }[] | null }, unknown: Set<string>): { gender: string; events: string[] }[] | null {
  if (!c.Disciplines?.length) return null;
  const by = new Map<string, string[]>();
  for (const d of c.Disciplines) {
    const name = codeEvent(d.Code);
    if (name === undefined) { unknown.add(d.Code); continue; }
    if (name === null) continue;
    const g = d.GenderCode?.toLowerCase() === "w" ? "W" : d.GenderCode?.toLowerCase() === "m" ? "M" : String(d.GenderCode ?? "");
    const list = by.get(g) ?? [];
    if (!list.includes(name)) list.push(name);
    by.set(g, list);
  }
  return ["M", "W", ...[...by.keys()].filter((g) => g !== "M" && g !== "W")].filter((g) => by.has(g)).map((g) => ({ gender: g, events: by.get(g)! }));
}

// Eigener Ablauf ohne sync_status: ein Fehler im Kalender soll in der App nicht als Ergebnis-Fehler erscheinen
// Meisterschaften und Spiele anderer Kontinente bzw. Länder – dort starten keine Athleten aus den Pool-Ländern (homes)
export const OTHER_REGION = /\b(asian|african|africa|oceania|south american|pan[- ]?american|nacac|central american|caribbean|carifta|arab|gulf|commonwealth|bolivarian|francophonie|sea games|asean|mediterranean|island games|ibero-?american|balkan)\b/i;
export function irrelevantChampionship(e: { name: string; area?: string | null; country?: string | null; competitionGroup?: string | null },
                                       homes: readonly string[] = ["GER"]) {
  const text = `${e.name} ${e.competitionGroup ?? ""}`;
  if (OTHER_REGION.test(text)) return true;
  // Kontinentalmeisterschaften außerhalb Europas
  if (/\barea\b.*championships/i.test(e.competitionGroup ?? "") && e.area && !/^(Europe|EUR)$/.test(e.area)) return true;
  // nationale Meisterschaften anderer Länder
  if (/national.*championships|national championships/i.test(text) && !homes.includes(e.country ?? "")) return true;
  return false;
}
