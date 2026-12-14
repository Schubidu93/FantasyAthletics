// Ruft Server-Aktionen der WA-Website auf (wie der Browser beim Filtern) und zeigt die Antworten.
// CALLS: JSON-Liste [{ page, action, args }] ; die Kennung der Aktion wird aus dem JavaScript der Seite gelesen.
const UA = "AthleticsFantasy/1.0 (+https://github.com/Schubidu93/FantasyAthletics)";
const calls = JSON.parse(process.env.CALLS || "[]") as { page: string; action: string; args: unknown[] }[];
const ids = new Map<string, string>();
const sources: string[] = [];   // JavaScript der Seite (für „?Name“: Aufrufstellen einer Aktion zeigen)
async function discover(page: string) {
  const html = await (await fetch(page, { headers: { "User-Agent": UA } })).text();
  for (const m of html.matchAll(/<script[^>]+src="([^"]+\.js[^"]*)"/g)) {
    const js = await (await fetch(new URL(m[1], page), { headers: { "User-Agent": UA } })).text();
    sources.push(js);
    for (const a of js.matchAll(/createServerReference\)\("([0-9a-f]+)",[^)]*?"(\w+)"\)/g)) ids.set(a[2], a[1]);
    await new Promise((r) => setTimeout(r, 200));
  }
}
for (const c of calls) {
  // action "*": alle Server-Aktionen der Seite auflisten
  // action "?Name": wo und mit welchen Argumenten das JavaScript der Seite die Aktion aufruft
  if (c.action.startsWith("?")) {
    await discover(c.page);
    const name = c.action.slice(1);
    for (const js of sources) {
      const at = js.indexOf(`"${name}")`);
      if (at < 0) continue;
      // Umgebung der Definition (Modul mit Export-Namen) und Aufrufe über den Export-Namen in allen Skripten
      console.log(`\n### ${name} DEF ${js.slice(Math.max(0, at - 1500), at + 300)}`);
      const v = js.slice(Math.max(0, at - 300), at).match(/([\w$]+)=\(0,[\w$.]+\.createServerReference\)\("[0-9a-f]+"[^"]*$/)?.[1];
      const exp = v ? js.slice(Math.max(0, at - 4000), at + 4000).match(new RegExp(`([\\w$]+):\\(\\)=>${v.replace(/\$/g, "\\$")}[,}]|([\\w$]+):function\\(\\)\\{return ${v.replace(/\$/g, "\\$")}\\}`)) : null;
      const key = exp?.[1] ?? exp?.[2];
      console.log(`VAR ${v} EXPORT ${key}`);
      if (!key) continue;
      let k = 0;
      for (const src of sources) for (const m of src.matchAll(new RegExp(`\\.${key.replace(/\$/g, "\\$")}\\)\\(`, "g"))) {
        if (k++ > 6) break;
        const i = m.index ?? 0;
        console.log(`CALL ${src.slice(Math.max(0, i - 900), i + 500)}`);
      }
    }
    continue;
  }
  if (c.action === "*") { await discover(c.page); console.log(`\n### Aktionen auf ${c.page}:\n${[...ids.keys()].sort().join(" ")}`); continue; }
  if (!ids.has(c.action)) await discover(c.page);
  const id = ids.get(c.action);
  if (!id) { console.log(`\n### ${c.action}: keine Kennung`); continue; }
  const res = await fetch(c.page, { method: "POST", body: JSON.stringify(c.args),
    headers: { "User-Agent": UA, "Next-Action": id, Accept: "text/x-component", "Content-Type": "text/plain;charset=UTF-8" } });
  const text = await res.text();
  console.log(`\n### ${c.action} ${JSON.stringify(c.args)} → ${res.status} ${res.headers.get("content-type")} ${text.length} Zeichen\n${text.slice(0, Number(process.env.SHOW || 2500))}`);
  // Aufbau der Antwort (Schlüssel, Listen nur mit erstem Eintrag) und alle Läufe kompakt
  const line = text.split("\n").find((l) => l.startsWith("1:"));
  if (line && line.length > 3000) {
    const shape = (v: unknown, path: string, out: string[]) => {
      if (Array.isArray(v)) { out.push(`${path}[${v.length}]`); if (v.length) shape(v[0], `${path}[0]`, out); }
      else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) shape(x, `${path}.${k}`, out);
      else out.push(`${path} = ${JSON.stringify(v)?.slice(0, 60)}`);
    };
    // vollständige Antwort in Stücken (zum Zusammensetzen als Testdaten)
    for (let i = 0; i < line.length; i += 8000) console.log(`JSON ${String(i / 8000).padStart(4, "0")} ${line.slice(i, i + 8000)}`);
    const data = JSON.parse(line.slice(2)) as unknown;
    const out: string[] = [];
    shape(data, "", out);
    console.log(`SHAPE\n${out.filter((l) => !/\.rows\[0\]\.(?!athlete\.id|rank|result|qualified)/.test(l)).slice(0, 150).join("\n")}`);
    const walk = (v: unknown, ctx: string) => {
      if (Array.isArray(v)) v.forEach((x) => walk(x, ctx));
      else if (v && typeof v === "object") {
        const o = v as Record<string, unknown>;
        if ("roundLabel" in o && Array.isArray(o.rows)) {
          console.log(`RACE ${JSON.stringify({ ctx, d: o.disciplineName, r: o.roundLabel, h: o.heatNumber,
            e: (o.rows as { athlete?: { id?: number; lastName?: string }; rank?: string; result?: string; qualified?: string }[])
              .map((x) => [x.athlete?.id ?? null, x.athlete?.lastName ?? "", x.rank, x.result, x.qualified]) })}`);
          return;
        }
        const label = typeof o.title === "string" ? o.title : typeof o.label === "string" ? o.label : typeof o.name === "string" ? o.name : "";
        for (const x of Object.values(o)) walk(x, label ? `${ctx}/${label}` : ctx);
      }
    };
    walk(data, "");
  }
  await new Promise((r) => setTimeout(r, 1500));
}
export {};
