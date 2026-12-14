// Wertet probe-out/ aus: React-Daten (self.__next_f) entschlüsseln, häufige Feldnamen und Ausschnitte um Suchwörter ausgeben.
import { readdirSync, readFileSync } from "node:fs";

const FIND = (process.env.FIND || "").split("|").filter(Boolean);
for (const f of readdirSync("probe-out").filter((f) => f.endsWith("-html.txt")).sort((a, b) => parseInt(a) - parseInt(b))) {
  const raw = readFileSync(`probe-out/${f}`, "utf8");
  let flight = "";
  for (const m of raw.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) flight += JSON.parse(m[1]);
  console.log(`\n===== ${f} ${raw.split("\n")[0]} flight=${flight.length}`);
  const keys = new Map<string, number>();
  for (const m of flight.matchAll(/"([A-Za-z_][A-Za-z0-9_]{1,40})":/g)) keys.set(m[1], (keys.get(m[1]) || 0) + 1);
  console.log(`KEYS ${[...keys].filter(([, c]) => c >= 3).sort((a, b) => b[1] - a[1]).slice(0, 150).map(([k, c]) => `${k}:${c}`).join(" ")}`);
  for (const w of FIND) {
    let i = -1;
    for (let k = 0; k < 2; k++) {
      i = flight.indexOf(w, i + 1);
      if (i < 0) break;
      console.log(`FIND ${w} @${i}: ${flight.slice(Math.max(0, i - 400), i + 2500)}`);
      i += 3000;
    }
  }
}

// Server-Aktionen (Next.js): Kennungen im JavaScript der Seiten suchen
if (process.env.ACTIONS) {
  const raw = readFileSync("probe-out/1-html.txt", "utf8");
  const base = raw.split("\n")[0];
  const scripts = [...new Set([...raw.matchAll(/<script[^>]+src="([^"]+\.js[^"]*)"/g)].map((m) => new URL(m[1], base).href))];
  console.log(`\nSCRIPTS ${scripts.length}`);
  for (const src of scripts) {
    const js = await (await fetch(src, { headers: { "User-Agent": "AthleticsFantasy/1.0 (+https://github.com/Schubidu93/FantasyAthletics)" } })).text();
    for (const m of js.matchAll(/createServerReference\)?\(\s*"([0-9a-f]{40,})"[^)]{0,200}\)/g)) console.log(`ACTION ${src.split("/").pop()} ${m[0].slice(0, 300)}`);
    for (const w of (process.env.JSFIND || "").split("|").filter(Boolean)) {
      let i = -1;
      for (let k = 0; k < 3; k++) {
        i = js.indexOf(w, i + 1);
        if (i < 0) break;
        console.log(`JS ${w} ${src.split("/").pop()}: ${js.slice(Math.max(0, i - 600), i + 900)}`);
        i += 900;
      }
    }
    for (const name of (process.env.ACTIONS || "").split("|")) {
      const def = js.match(new RegExp(`([\\w$]+)=\\(0,[\\w$.]+createServerReference\\)\\("[0-9a-f]+",[^)]*"${name}"\\)`));
      if (!def) continue;
      console.log(`DEF ${name} var=${def[1]}`);
      // Aufrufstellen der Variablen im selben Skript
      const re = new RegExp(`[^\\w$.]${def[1].replace(/\$/g, "\\$")}\\(`, "g");
      let k = 0;
      for (const m of js.matchAll(re)) { if (k++ > 3) break; const i = m.index ?? 0; console.log(`CALL ${name}: ${js.slice(Math.max(0, i - 700), i + 500)}`); }
    }
    await new Promise((r) => setTimeout(r, 300));
  }
}

// DUMP=Schlüssel: den JSON-Wert nach "Schlüssel": vollständig ausgeben (eine Zeile je Listeneintrag)
function jsonAfter(text: string, key: string): unknown {
  const i = text.indexOf(`"${key}":`);
  if (i < 0) return undefined;
  let j = i + key.length + 3, depth = 0, inStr = false;
  const start = j;
  for (; j < text.length; j++) {
    const ch = text[j];
    if (inStr) { if (ch === "\\") j++; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') inStr = true;
    else if (ch === "{" || ch === "[") depth++;
    else if (ch === "}" || ch === "]") { if (--depth === 0) break; }
  }
  return JSON.parse(text.slice(start, j + 1));
}
for (const key of (process.env.DUMP || "").split("|").filter(Boolean)) {
  for (const f of readdirSync("probe-out").filter((f) => f.endsWith("-html.txt")).sort((a, b) => parseInt(a) - parseInt(b))) {
    const raw = readFileSync(`probe-out/${f}`, "utf8");
    let flight = "";
    for (const m of raw.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) flight += JSON.parse(m[1]);
    const v = jsonAfter(flight, key);
    console.log(`\nDUMP ${key} ${raw.split("\n")[0]}`);
    const rows = Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v as object).flat() : [v];
    for (const r of rows as unknown[]) console.log(`ROW ${JSON.stringify(r)}`);
  }
}

// RACES=1: alle Läufe (Objekte mit roundLabel und rows) einer Ergebnisseite kompakt ausgeben – eine Zeile je Lauf (JSON)
if (process.env.RACES) {
  for (const f of readdirSync("probe-out").filter((f) => f.endsWith("-html.txt")).sort((a, b) => parseInt(a) - parseInt(b))) {
    const raw = readFileSync(`probe-out/${f}`, "utf8");
    let flight = "";
    for (const m of raw.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) flight += JSON.parse(m[1]);
    console.log(`\nRACES ${raw.split("\n")[0]}`);
    let i = -1;
    while ((i = flight.indexOf('{"id":"group-', i + 1)) >= 0) {
      if (!flight.startsWith('"roundLabel"', flight.indexOf(",", i) + 1)) continue;
      const v = jsonAfter(`{"x":${flight.slice(i)}`, "x") as { disciplineName: string; roundLabel: string; heatNumber: string;
        rows: { rank: string; athlete: { id: number; firstName: string; lastName: string } | null; result: string; qualified: string | null }[] };
      console.log(`RACE ${JSON.stringify({ d: v.disciplineName, r: v.roundLabel, h: v.heatNumber,
        e: v.rows.map((x) => [x.athlete?.id ?? null, `${x.athlete?.firstName ?? ""} ${x.athlete?.lastName ?? ""}`.trim(), x.rank, x.result, x.qualified]) })}`);
    }
  }
}
