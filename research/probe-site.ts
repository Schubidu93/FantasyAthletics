// Erkundung der neuen WA-Website (Dezember 2026): welche Schnittstellen nutzen die Seiten (Toplisten, Athlet, Ergebnisse)?
// Öffnet einige Seiten wie ein normaler Browser (ehrliche Kennung, Pausen) und schreibt die Netzwerk-Anfragen ins Log.
import { chromium } from "playwright";

const PAGES = (process.env.PAGES || [
  "https://worldathletics.org/",
  "https://worldathletics.org/en/stats/top-lists?discipline=100m",
  "https://worldathletics.org/athletes/germany/gina-luckenkemper-14399838",
  "https://worldathletics.org/competition/calendar-results/results/7181228",
].join(" ")).split(/\s+/).filter(Boolean);

// Alte GraphQL-Schnittstelle (bis 14.12.2026 im JavaScript der Website): antwortet sie noch?
const OLD_HOSTS = ["4897", "4875", "4861"].map((n) => `https://graphql-prod-${n}.edge.aws.worldathletics.org/graphql`);
const OLD_KEYS = ["da2-wwstcy3ygvbrvmxohiq72k4szq", "da2-jkcja3ykujbf3cz64fs7w5gl6m"];
for (const url of OLD_HOSTS) for (const key of OLD_KEYS) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "x-api-key": key },
    body: JSON.stringify({ query: "query { getSingleCompetitorResultsDate(id: 14399838, resultsByYear: 2026) { resultsByDate { date competition mark } } }" }),
    signal: AbortSignal.timeout(20_000) }).catch((e) => ({ status: 0, text: async () => String(e.cause?.code || e.message) }) as unknown as Response);
  console.log(`GRAPHQL ${url} ${key.slice(0, 8)}… → ${res.status} ${(await res.text()).slice(0, 300)}`);
}

// Rohtext ohne Browser (so wie der Importer abrufen würde): HTML und React-Daten (RSC) je Seite in probe-out/ speichern.
import { mkdirSync, writeFileSync } from "node:fs";
mkdirSync("probe-out", { recursive: true });
const UA = "AthleticsFantasy/1.0 (+https://github.com/Schubidu93/FantasyAthletics)";
let n = 0;
// Nur im Rohtext-Modus. Die React-Daten über eine eigene Adresse (_rsc=…) holen: sonst merkt sich der Zwischenspeicher
// der Website die React-Daten unter der normalen Adresse und liefert sie danach auch Browsern aus.
for (const url of process.env.RAW_ONLY ? PAGES : []) {
  for (const [kind, headers] of [["html", {}], ["rsc", { RSC: "1" }]] as const) {
    const target = kind === "rsc" ? `${url}${url.includes("?") ? "&" : "?"}_rsc=probe` : url;
    const res = await fetch(target, { headers: { "User-Agent": UA, ...headers }, signal: AbortSignal.timeout(60_000) })
      .catch((e) => { console.log(`RAW ${kind} ${url}: ${e.cause?.code || e.message}`); return null; });
    if (!res) continue;
    const text = await res.text();
    writeFileSync(`probe-out/${++n}-${kind}.txt`, `${url}\n${res.status} ${res.headers.get("content-type")}\n\n${text}`);
    console.log(`RAW ${kind} ${res.status} ${text.length} Zeichen ${url}`);
    await new Promise((r) => setTimeout(r, 2000));
  }
}

if (process.env.RAW_ONLY) process.exit(0);

const short = (s: string, n = 600) => (s.length > n ? `${s.slice(0, n)}…` : s);

const browser = await chromium.launch();
const ua = await (await browser.newPage()).evaluate(() => navigator.userAgent);   // ehrlich: HeadlessChrome + App-Name
const page = await browser.newPage({ userAgent: `${ua} AthleticsFantasy-Probe` });
page.on("request", async (r) => {
  const t = r.resourceType();
  if (t !== "fetch" && t !== "xhr") return;
  const h = await r.allHeaders().catch(() => r.headers());
  const keys = Object.keys(h).filter((k) => r.method() === "POST" ? !/cookie/i.test(k) : /key|auth|token/i.test(k))
    .map((k) => `${k}=${r.method() === "POST" ? h[k] : `${h[k].slice(0, 6)}…`}`);
  console.log(`REQ ${r.method()} ${r.url()} ${keys.join(" ")}\n    BODY ${short(r.postData() || "")}`);
});
page.on("response", async (r) => {
  const t = r.request().resourceType();
  if (t !== "fetch" && t !== "xhr") return;
  const body = await r.text().catch(() => "");
  console.log(`RES ${r.status()} ${r.url()}\n    ${short(body.replace(/\s+/g, " "), 800)}`);
});
for (const url of PAGES) {
  console.log(`\n===== ${url}`);
  const res = await page.goto(url, { waitUntil: "networkidle", timeout: 60_000 }).catch((e) => { console.log(`goto: ${e.message}`); return null; });
  console.log(`STATUS ${res?.status()} FINAL ${page.url()}`);
  const html = await page.content();
  console.log(`SCRIPTS ${[...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]).slice(0, 40).join(" ")}`);
  for (const m of html.matchAll(/(graphql[^"'\s<]{0,80}|da2-[a-z0-9]{26}|https:\/\/[a-z0-9.-]*api[a-z0-9.-]*\.[a-z]+[^"'\s<]{0,60})/gi)) console.log(`HIT ${m[0]}`);
  const links = [...new Set(await page.$$eval("a[href], button", (els) => els.map((e) => `${e.tagName} ${(e as HTMLAnchorElement).getAttribute("href") || ""} ${(e.textContent || "").trim().slice(0, 30)}`)))];
  console.log(`LINKS ${links.filter((l) => /result|best|progress|tab|athlete|competition|top-list|calendar/i.test(l)).slice(0, 60).join(" | ")}`);
  for (const w of (process.env.FIND || "resultScore|competitionId|eventId").split("|")) {
    const i = html.indexOf(w);
    console.log(`DATA ${w}: ${html.split(w).length - 1}× ${i >= 0 ? short(html.slice(Math.max(0, i - 300), i + 1500).replace(/\s+/g, " "), 1800) : ""}`);
  }
  console.log(`TEXT ${short((await page.innerText("body").catch(() => "")).replace(/\s+/g, " "), 1500)}`);
  // Reiter/Knöpfe antippen (CLICK="Results|Bests|Progression"), um die nachgeladenen Daten zu sehen
  // Cookie-Hinweis schließen (sonst verdeckt er die Knöpfe); nur notwendige Cookies
  for (const sel of ["#onetrust-reject-all-handler", "#onetrust-accept-btn-handler"]) {
    if (await page.locator(sel).isVisible().catch(() => false)) { await page.locator(sel).click().catch(() => {}); console.log(`COOKIE ${sel}`); break; }
  }
  for (const label of (process.env.CLICK || "").split("|").filter(Boolean)) {
    console.log(`--- CLICK ${label}`);
    // „sel:…“ = CSS-Auswahl, sonst sichtbarer Text
    const target = label.startsWith("sel:") ? page.locator(label.slice(4)) : page.getByText(label, { exact: true });
    await target.first().click({ timeout: 10_000, force: true }).catch((e) => console.log(`click: ${e.message.split("\n")[0]}`));
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(3000);
    console.log(`TEXT ${short((await page.innerText("main").catch(() => "")).replace(/\s+/g, " "), 1500)}`);
  }
  await page.waitForTimeout(3000);
}
await browser.close();
