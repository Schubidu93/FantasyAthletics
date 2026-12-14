// Toplisten, aus denen der Athletenpool gebildet wird (Senioren): Lauf ab 800 m, Sprint, Hürden, Sprung, Wurf,
// Mehrkampf und Gehen. `name` muss exakt dem WA-Disziplinnamen in den Ergebnissen entsprechen (Tabelle `disciplines`).
// `ids`: WA-Kennung der Disziplin je Geschlecht (Toplisten der neuen WA-Website); fehlt ein Geschlecht, gibt es keine
// Liste (z. B. 110 m Hürden nur Männer).
import type { Gender } from "./wa";

export type ToplistDiscipline = { name: string; ids: Partial<Record<Gender, number>> };

export const TOPLIST_DISCIPLINES: ToplistDiscipline[] = [
  { name: "800 Metres", ids: { M: 10229501, W: 10229512 } },
  { name: "800 Metres Short Track", ids: { M: 10229556, W: 10229579 } },
  { name: "1000 Metres", ids: { M: 10229606, W: 10229516 } },
  { name: "1000 Metres Short Track", ids: { M: 10229557, W: 10229580 } },
  { name: "1500 Metres", ids: { M: 10229502, W: 10229513 } },
  { name: "1500 Metres Short Track", ids: { M: 10229558, W: 10229581 } },
  { name: "Mile", ids: { M: 10229503, W: 10229517 } },
  { name: "Mile Short Track", ids: { M: 10229559, W: 10229582 } },
  { name: "2000 Metres", ids: { M: 10229632, W: 10229518 } },
  { name: "2000 Metres Short Track", ids: { M: 10229561, W: 10229583 } },
  { name: "3000 Metres", ids: { M: 10229607, W: 10229519 } },
  { name: "3000 Metres Short Track", ids: { M: 10229560, W: 10229584 } },
  { name: "2 Miles", ids: { M: 10229608, W: 10229520 } },
  { name: "2 Miles Short Track", ids: { M: 10229599, W: 10229585 } },
  { name: "5000 Metres", ids: { M: 10229609, W: 10229514 } },
  { name: "5000 Metres Short Track", ids: { M: 10229562, W: 10229586 } },
  { name: "10,000 Metres", ids: { M: 10229610, W: 10229521 } },
  { name: "2000 Metres Steeplechase", ids: { M: 10229613, W: 10229525 } },
  { name: "3000 Metres Steeplechase", ids: { M: 10229614, W: 10229524 } },
  { name: "Mile Road", ids: { M: 10229752, W: 10229753 } },
  { name: "5 Kilometres Road", ids: { M: 204597, W: 204598 } },
  { name: "10 Kilometres Road", ids: { M: 10229507, W: 10229537 } },
  { name: "15 Kilometres Road", ids: { M: 10229504, W: 10229538 } },
  { name: "10 Miles Road", ids: { M: 10229505, W: 10229539 } },
  { name: "20 Kilometres Road", ids: { M: 10229506, W: 10229540 } },
  { name: "Half Marathon", ids: { M: 10229633, W: 10229541 } },
  { name: "Marathon", ids: { M: 10229634, W: 10229534 } },
  { name: "60 Metres", ids: { M: 10229683, W: 10229684 } },
  { name: "100 Metres", ids: { M: 10229630, W: 10229509 } },
  { name: "200 Metres", ids: { M: 10229605, W: 10229510 } },
  { name: "200 Metres Short Track", ids: { M: 10229552, W: 10229575 } },
  { name: "400 Metres", ids: { M: 10229631, W: 10229511 } },
  { name: "400 Metres Short Track", ids: { M: 10229554, W: 10229577 } },
  { name: "60 Metres Hurdles", ids: { M: 10230176, W: 10230177 } },
  { name: "100 Metres Hurdles", ids: { W: 10229522 } },
  { name: "110 Metres Hurdles", ids: { M: 10229611 } },
  { name: "400 Metres Hurdles", ids: { M: 10229612, W: 10229523 } },
  { name: "High Jump", ids: { M: 10229615, W: 10229526 } },
  { name: "Pole Vault", ids: { M: 10229616, W: 10229527 } },
  { name: "Long Jump", ids: { M: 10229617, W: 10229528 } },
  { name: "Triple Jump", ids: { M: 10229618, W: 10229529 } },
  { name: "Shot Put", ids: { M: 10229619, W: 10229530 } },
  { name: "Discus Throw", ids: { M: 10229620, W: 10229531 } },
  { name: "Hammer Throw", ids: { M: 10229621, W: 10229532 } },
  { name: "Javelin Throw", ids: { M: 10229636, W: 10229533 } },
  { name: "Decathlon", ids: { M: 10229629 } },
  { name: "Heptathlon", ids: { W: 10229536 } },
  { name: "Heptathlon Short Track", ids: { M: 10229571 } },
  { name: "Pentathlon Short Track", ids: { W: 10229595 } },
  { name: "20 Kilometres Race Walk", ids: { M: 10229508, W: 10229535 } },
  { name: "35 Kilometres Race Walk", ids: { M: 10229627, W: 10229989 } },
];

/** Geschlechter mit eigener Liste für diese Disziplin. */
export const gendersOf = (d: ToplistDiscipline): Gender[] => (["M", "W"] as Gender[]).filter((g) => d.ids[g]);

/** Sprung, Wurf und Mehrkampf: mehr ist besser (wie `disciplines.higher_better` in der Datenbank). */
export const higherBetter = (discipline: string) => /Jump|Vault|Put|Throw|athlon/.test(discipline);


