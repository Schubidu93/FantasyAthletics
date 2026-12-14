// Erkundung der neuen WA-Website (Dezember 2026): welche Schnittstellen nutzen die Seiten (Toplisten, Athlet, Ergebnisse)?
// Öffnet einige Seiten wie ein normaler Browser (ehrliche Kennung, Pausen) und schreibt die Netzwerk-Anfragen ins Log.
import { chromium } from "playwright";

const PAGES = (process.env.PAGES || [
  "https://worldathletics.org/",
  "https://worldathletics.org/en/stats/top-lists?discipline=100m",
  "https://worldathletics.org/athletes/germany/gina-luckenkemper-14399838",
  "https://worldathletics.org/competition/calendar-results/results/7181228",
].join(" ")).split(/\s+/).filter(Boolean);

const short = (s: string, n = 600) => (s.length > n ? `${s.slice(0, n)}…` : s);

const browser = await chromium.launch();
const ua = await (await browser.newPage()).evaluate(() => navigator.userAgent);   // ehrlich: HeadlessChrome + App-Name
const page = await browser.newPage({ userAgent: `${ua} AthleticsFantasy-Probe` });
page.on("request", (r) => {
  const t = r.resourceType();
  if (t !== "fetch" && t !== "xhr") return;
  const h = r.headers();
  const keys = Object.keys(h).filter((k) => /key|auth|token/i.test(k)).map((k) => `${k}=${h[k].slice(0, 6)}…`);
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
  console.log(`TEXT ${short((await page.innerText("body").catch(() => "")).replace(/\s+/g, " "), 1500)}`);
  await page.waitForTimeout(3000);
}
await browser.close();
