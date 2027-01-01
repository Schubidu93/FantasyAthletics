// Wettkämpfe: alle Wettkämpfe, bei denen Athleten aus dem Pool gestartet sind, mit deren Ergebnissen und Punkten
import { html, useState, useMemo } from '../vendor/preact-htm.js';
import { all, byMonth, cached, flag, fmtDate, fmtPts, Loading, monthTitle, MONTHS, nationCode, normName, openRider, q, rpcAll, sb, today, useLoad, useResultOwners, withFlag } from '../lib.js';
import { BackToAthlete, CatBadge, inRegion, leagueAreas, DiscFilter, discLabel, discsOf, discOrder, discWithKm, foldWind, markText, raceLabel, raceOrder, regionChips, SexBadge, compTitle, venueText, waResultUrl } from './lib.js';
import { FilterBar } from '../views/ui.js';

// WA-Wettkampfkategorien (World-Ranking-Regeln): OW = Olympia/WM … F = nationale Meetings
// Reihenfolge von der höchsten zur niedrigsten; Filter „von … bis …“ (eine Kategorie: beide gleich)
const CATS = [['OW', 'OW – Olympia/WM'], ['DF', 'DF – DL-Finale'], ['GW', 'GW – Hallen-WM, Diamond League'],
  ['GL', 'GL – EM, Gold-Meetings'], ['A', 'A'], ['B', 'B – u. a. DM'], ['C', 'C'], ['D', 'D'], ['E', 'E'], ['F', 'F']];
const catIdx = (k) => CATS.findIndex(([x]) => x === k);
/** Kategorie des Wettkampfs liegt zwischen from und to (leer = offen; vertauschte Grenzen sind egal) */
export function matchCat(r, from, to) {
  if (!from && !to) return true;
  const i = catIdx(r.category);
  if (i < 0) return false;
  const a = from ? catIdx(from) : 0, b = to ? catIdx(to) : CATS.length - 1;
  return i >= Math.min(a, b) && i <= Math.max(a, b);
}

// Filter bleiben beim Zurückkehren aus einem Wettkampf erhalten
const saved = { area: '', catFrom: '', country: '', term: '', year: 'auto', month: '', md: '', mine: false, disc: '' };
const keep = (key, setter) => (v) => { saved[key] = v; setter(v); };
// Wettkampf läuft (zumindest teilweise) im Monat ym = 'JJJJ-MM'
const overlapsMonth = (r, ym) => (r.start_date || '').slice(0, 7) <= ym && (r.end_date || r.start_date || '').slice(0, 7) >= ym;

export function Races({ c, sub }) {
  const races = useLoad(() => cached('competitions', () => all(() => sb.from('competitions').select('id,name,category,country,venue,start_date,end_date')
    .gte('start_date', '2025-01-01').order('start_date', { ascending: false }).order('id'))), []);
  if (sub) return html`<${RaceDetail} key=${sub} c=${c} slug=${decodeURIComponent(sub)} />`;
  if (!races.data) return html`<${Loading} error=${races.error} />`;
  return html`<${RaceList} c=${c} races=${races.data.map((r) => ({ ...r, country: r.country && nationCode(r.country) }))} />`;
}

// Disziplinen eines Wettkampfs je Geschlecht (wie im Kalender), deutsch, sortiert, lange Listen gekürzt
const MAX_DISCS = 6;
function RaceDiscs({ d, gender }) {
  if (!d) return '';
  const rows = [['M', d.men], ['W', d.women]].filter(([g, l]) => l.length && (gender === 'mixed' || gender === (g === 'M' ? 'men' : 'women')));
  return rows.map(([g, l]) => {
    const names = [...new Set([...l].sort(discOrder).map(discLabel))];
    const more = names.length - MAX_DISCS;
    return html`<small class="cal-unit"><${SexBadge} g=${g} /> ${names.slice(0, MAX_DISCS).join(', ')}${more > 0 ? ` +${more} weitere` : ''}</small>`;
  });
}


function RaceList({ c, races }) {
  const [catFrom, setCatFromRaw] = useState(saved.catFrom);
  const [country, setCountryRaw] = useState(saved.country);
  const [area, setAreaRaw] = useState(saved.area);
  const setArea = keep('area', setAreaRaw);
  const [term, setTermRaw] = useState(saved.term);
  const [yearSel, setYearRaw] = useState(saved.year);
  const [monthSel, setMonthRaw] = useState(saved.month);
  const [mdId, setMdRaw] = useState(saved.md);
  const [mine, setMineRaw] = useState(saved.mine);
  const [disc, setDiscRaw] = useState(saved.disc);
  const setDisc = keep('disc', setDiscRaw);
  // Disziplinen je Wettkampf (für den Disziplin-Filter)
  // nur Wettkämpfe mit Athleten, die es in dieser Liga gibt (Land und Bereiche der Liga)
  const nation = c.league.nation || 'GER', areas = leagueAreas(c.league);
  const discs = useLoad(() => cached(`discs:${nation}:${areas.join()}`, async () =>
    Object.fromEntries((await rpcAll('competition_disciplines', { p_nation: nation, p_areas: areas })).map((r) => [r.competition_id, r]))), [areas.join()]);
  const discNames = useMemo(() => [...new Set(Object.values(discs.data || {}).flatMap((x) => x.disciplines))], [discs.data]);
  const setCatFrom = keep('catFrom', setCatFromRaw), setCountry = keep('country', setCountryRaw), setTerm = keep('term', setTermRaw);
  const setMonth = keep('month', setMonthRaw), setMine = keep('mine', setMineRaw);
  const setYear = (v) => { keep('year', setYearRaw)(v); setMonth(''); if (v) keep('md', setMdRaw)(''); };
  const setMd = (v) => { keep('md', setMdRaw)(v); if (v) setYear(''); };
  // Monat schließt (wie das Jahr) den Spieltag aus
  const pickMonth = (v) => { setMonth(v); if (v) keep('md', setMdRaw)(''); };
  // Wettkämpfe mit Athleten aus Kadern dieser Liga (für den Filter „nur mit Liga-Athleten“)
  const owned = useLoad(async () => new Set((await rpcAll('athlete_competitions', { p_athletes: Object.keys(c.owner) }))
    .map((r) => r.competition_id)), [c.league.id]);
  const years = useMemo(() => [...new Set(races.filter((r) => discs.data?.[r.id]).map((r) => (r.start_date || '').slice(0, 4)).filter(Boolean))].sort().reverse(), [races, discs.data]);
  // 'auto': aktuelles Jahr, solange es darin noch nichts gibt (z. B. am 1.1.) das letzte Jahr mit Wettkämpfen
  const year = yearSel === 'auto' ? (years.includes(today().slice(0, 4)) ? today().slice(0, 4) : years[0] || '') : yearSel;
  // Monate nur, in denen es im gewählten Jahr Wettkämpfe gibt (neueste zuerst)
  const months = year ? MONTHS.map((_, i) => String(i + 1).padStart(2, '0'))
    .filter((m) => races.some((r) => discs.data?.[r.id] && overlapsMonth(r, `${year}-${m}`))).reverse() : [];
  const month = months.includes(monthSel) ? monthSel : '';
  const heute = today();
  // nur ein angezeigter (begonnener) Spieltag filtert – ein gemerkter künftiger würde die Liste sonst unsichtbar leeren
  const md = (c.matchdays || []).find((m) => m.id === mdId && m.starts_on <= heute);
  const t = normName(term);
  // nur Wettkämpfe mit Ergebnissen von Athleten der Liga; alle Filter außer dem Land – daraus auch die Länder-Auswahl (nur Länder, die hier vorkommen)
  const base = races.filter((r) => discs.data?.[r.id] && matchCat(r, catFrom, '')
    && (!year || (month ? overlapsMonth(r, `${year}-${month}`) : (r.start_date || '').slice(0, 4) === year))
    && (!md || (r.start_date <= md.ends_on && (r.end_date || r.start_date) >= md.starts_on))
    && (!mine || owned.data?.has(r.id))
    && (!disc || discsOf(disc).some((d) => discs.data?.[r.id]?.disciplines.includes(d)))
    && (!t || t.split(' ').every((w) => normName(`${r.name} ${r.venue || ''}`).includes(w))));
  const countries = [...new Set([...base.map((r) => r.country), country].filter(Boolean))].sort();
  const home = c.league.nation || 'GER';
  const list = base.filter((r) => (!country || r.country === country) && inRegion(r, area, home));

  // nur begonnene Spieltage: für künftige gibt es noch keine Ergebnisse
  const begun = (c.matchdays || []).filter((m) => m.starts_on <= heute);
  return html`<section class="card">
    <div class="row between"><h2>Wettkämpfe</h2><span class="muted small">${list.length} Wettkämpfe</span></div>
    <${FilterBar} search=${html`<input type="search" placeholder="Name oder Ort" value=${term} onInput=${(e) => setTerm(e.target.value)} />`} count=${[catFrom, yearSel !== 'auto' && yearSel, disc, country].filter(Boolean).length}
      onReset=${() => { setCatFrom(''); setYear('auto'); setDisc(''); setCountry(''); }}
      chips=${[...regionChips(home).map(([k, l]) => ({ key: `r-${k || 'all'}`, label: l, on: area === k, onClick: () => setArea(k) })),
        ...(begun.length ? [{ key: 'all', label: 'Alle Spieltage', on: !mdId, onClick: () => setMd('') },
        ...begun.map((m) => ({ key: m.id, label: m.name, on: m.id === mdId, onClick: () => setMd(m.id === mdId ? '' : m.id) }))] : []),
        // erst sinnvoll, wenn es Kader gibt (nach dem Draft)
        ...(Object.keys(c.owner || {}).length ? [{ key: 'mine', label: 'Mit Kader-Athleten', on: mine, onClick: () => setMine(!mine) }] : [])]}>
      <select class="span2" value=${catFrom} onChange=${(e) => setCatFrom(e.target.value)} aria-label="Kategorie">
        <option value="">Alle Kategorien</option>${CATS.map(([k, l]) => html`<option value=${k}>ab ${l}</option>`)}</select>
      <select value=${year} onChange=${(e) => setYear(e.target.value)} aria-label="Jahr">
        <option value="">Alle Jahre</option>${years.map((y) => html`<option value=${y}>${y}</option>`)}</select>
      <select value=${month} disabled=${!year} onChange=${(e) => pickMonth(e.target.value)} aria-label="Monat">
        <option value="">${year ? 'Alle Monate' : 'Monat'}</option>${months.map((m) => html`<option value=${m}>${MONTHS[+m - 1]}</option>`)}</select>
      <${DiscFilter} names=${discNames} areas=${leagueAreas(c.league)} value=${disc} onChange=${setDisc} />
      <select value=${country} onChange=${(e) => setCountry(e.target.value)} aria-label="Land"><option value="">Alle Länder</option>${countries.map((x) => html`<option value=${x}>${withFlag(x)}</option>`)}</select>
    <//>
    ${!discs.data ? html`<${Loading} error=${discs.error} />` : list.length === 0 ? html`<p class="muted">Keine Wettkämpfe gefunden.</p>` : byMonth(list.slice(0, 300)).map((m) => html`
      <h3 class="cal-month" key=${m.key}>${monthTitle(m.key)}</h3>
      <ul class="list race-list">${m.items.map((r) => html`<li key=${r.id} class=${r.country === (c.league.nation || 'GER') ? 'race-mark' : ''}>
      <a class="race-link cal-item" href=${`#/league/${c.league.id}/races/${encodeURIComponent(r.id)}`}>
        <span class="cal-text"><span class="race-date">${fmtDate(r.start_date)}${r.end_date && r.end_date !== r.start_date ? ` – ${fmtDate(r.end_date)}` : ''}</span>
        <span class="race-name"><strong>${compTitle(r.name, r.venue)}</strong>
          ${r.country && html`<small>${flag(r.country)} ${r.venue ? venueText(r.venue) : r.country}</small>`}
          <${RaceDiscs} d=${discs.data?.[r.id]} gender=${c.league.gender} /></span></span>
        <${CatBadge} cat=${r.category} />
      </a></li>`)}</ul>`)}
    ${list.length > 300 && html`<p class="muted small">Es werden die neuesten 300 angezeigt – Filter eingrenzen.</p>`}
  </section>`;
}

function RaceDetail({ c, slug }) {
  const [only, setOnly] = useState(saved.disc);
  const data = useLoad(async () => {
    // gleichzeitig: Wettkampf und nur Ergebnisse von Athleten aus dem Land der Liga (mit Fantasy-Punkten)
    const [[race], rows] = await Promise.all([q(sb.from('competitions').select('*').eq('id', slug)),
      rpcAll('competition_results', { p_competition: slug, p_nation: c.league.nation || 'GER' })]);
    return { race, rows: race ? rows : [] };
  }, [slug]);
  const counted = useResultOwners(c, [slug]);   // Team, für das ein Ergebnis gezählt hat
  if (!data.data) return html`<${Loading} error=${data.error} />`;
  const { race } = data.data;
  // nur Athleten, die es in dieser Liga gibt (Bereiche der Liga oder früher im Kader)
  const allRows = data.data.rows.filter((r) => c.riderMap[r.athlete_id]);
  // Rückenwind: gewertete und gültige Leistung einer Runde in einer Zeile
  const rows = foldWind(only ? allRows.filter((r) => discsOf(only).includes(r.discipline)) : allRows);
  const back = html`<div class="row between"><a href=${`#/league/${c.league.id}/races`} class="small-link">← Alle Wettkämpfe</a><${BackToAthlete} /></div>`;
  if (!race) return html`<section class="card">${back}<p class="muted">Wettkampf nicht gefunden.</p></section>`;
  // nach Disziplin und Lauf gruppieren, innerhalb nach Platz
  const groups = [];
  for (const r of rows) {
    // Cross: Rennen über verschiedene Distanzen (z. B. 1,5 und 7,5 km) getrennt
    const disc = discWithKm(r.discipline, r.competition);
    // Männer und Frauen getrennt
    const sex = c.riderMap[r.athlete_id]?.gender || '';
    const key = `${r.date}|${disc}|${r.wa_race}|${sex}|${r.category || ''}`;   // Teile mit eigener Kategorie (z. B. U20) getrennt
    let g = groups.find((x) => x.key === key);
    if (!g) groups.push(g = { key, date: r.date, disc, sex, race: r.wa_race, event: r.wa_event_id, cat: r.category, rows: [] });
    g.rows.push(r);
  }
  groups.forEach((g) => g.rows.sort((a, b) => (a.wa_place ?? 999) - (b.wa_place ?? 999)));
  // erst alle Männer-Disziplinen aufsteigend nach Strecke, dann die der Frauen; je Disziplin Vorläufe → Finale 1, 2, 3
  groups.sort((a, b) => (a.sex === 'women') - (b.sex === 'women') || discOrder(a.disc, b.disc)
    || a.disc.localeCompare(b.disc) || raceOrder(a.race) - raceOrder(b.race) || a.date.localeCompare(b.date));
  const total = rows.reduce((s, r) => s + Number(r.pts || 0), 0);
  return html`<section class="card stack">
    ${back}
    <div>
      <h2>${compTitle(race.name, race.venue)}</h2>
      <p class="muted small">${fmtDate(race.start_date)}${race.end_date && race.end_date !== race.start_date ? ` – ${fmtDate(race.end_date)}` : ''}
        ${race.venue ? ` · ${race.country ? `${flag(race.country)} ` : ''}${race.venue}` : ''} · ${fmtPts(total)} Punkte gesamt
        ${race.category ? html` <${CatBadge} cat=${race.category} />` : ''}</p>
      ${only && html`<p class="small">Nur ${discsOf(only).map(discLabel).join(', ')} ·${' '}
        <button type="button" class="linkish" onClick=${() => setOnly('')}>alle Disziplinen zeigen</button></p>`}
      ${race.id?.startsWith('wa-c') ? html`<a class="small" href=${waResultUrl(race.id.slice(4))} target="_blank" rel="noopener">WA-Ergebnisse ↗</a>`
        : allRows.find((r) => r.source_url) && html`<a class="small" href=${allRows.find((r) => r.source_url).source_url} target="_blank" rel="noopener">Ergebnisliste ↗</a>`}
    </div>
    ${groups.length === 0 ? html`<p class="muted">Keine Ergebnisse von Pool-Athleten.</p>` : groups.map((g) => html`<div class="detail-rider" key=${g.key}>
      <div class="row between split"><strong>${g.disc}${g.race && g.race !== 'F' ? ` · ${raceLabel(g.race)}` : ''}${g.sex
        ? html` · ${g.sex === 'women' ? 'Frauen' : 'Männer'} <${SexBadge} g=${g.sex} />` : ''}</strong>
        <span class="muted small">${g.cat && g.cat !== race.category ? html`<${CatBadge} cat=${g.cat} /> ` : ''}${fmtDate(g.date)}${race.id?.startsWith('wa-c') && g.event ? html` · <a href=${waResultUrl(race.id.slice(4), g.event)} target="_blank" rel="noopener">WA ↗</a>` : ''}</span></div>
      <ul class="list compact">${g.rows.map((r) => {
        const owner = counted(r.athlete_id, slug);
        const name = c.riderMap[r.athlete_id]?.name || r.athlete_id;
        return html`<li key=${r.id} class=${owner && owner.id === c.me?.id ? 'me' : ''}>
          <span><span class="res-place">${r.wa_place ? `${r.wa_place}.` : r.remark || '–'}</span>${' '}
            <button type="button" class="linkish" onClick=${() => openRider(r.athlete_id)}>${name}</button>
            <small class="muted"> ${markText(r)}${r.champ_place ? ` · ${r.champ_place === 1 ? '🏆 ' : ''}Meisterschaft ${r.champ_place}.` : ''}${owner ? ` · ${owner.team_name}` : ''}</small></span>
          <span>${r.pts ? html`<strong>${fmtPts(r.pts)}</strong>` : ''}</span></li>`;
      })}</ul></div>`)}
  </section>`;
}
