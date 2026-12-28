// Athleten-Übersicht: alle Athleten der Wertung mit Punkten der Saison und Besitzer in der Liga
import { html, useState, useMemo } from '../vendor/preact-htm.js';
import { teamHref } from '../views/owner.js';
import { FilterBar } from '../views/ui.js';
import { cached, fmtPts, Loading, normName, rpc, rpcAll, useLoad, useSaved } from '../lib.js';
import { GroupFilter, groupFilterMatch, rankBy } from './lib.js';
import { RiderCell } from './index.js';

export function Riders({ c }) {
  // Punkte ändern sich nur mit dem Ergebnisabruf: beim Wechsel zwischen den Seiten kurz behalten (cached)
  const nation = c.league.nation || 'GER';
  const recentPts = () => cached(`recent:${c.league.gender}:${nation}`, () => rpcAll('athlete_points_recent', { p_gender: c.league.gender, p_days: 30, p_nation: nation }));
  const years = useLoad(() => cached('result_years', () => rpc('result_years')), []);
  const [sort, setSort] = useSaved(`riders:${c.league.id}:sort`, String(new Date().getFullYear()));   // Jahr oder 'rank'
  // Punkte des gewählten Jahres; bei Sortierung nach Pool-Rang die des laufenden Jahres
  // gewähltes Jahr noch ohne Ergebnisse (z. B. Jahresanfang) → neuestes Jahr mit Ergebnissen
  const ys = (years.data || []).map(String);
  // Pool-Rang = Reihenfolge nach den Punkten im Vorjahr des Spieljahrs → eigene Sortierung nur, wenn es dieses Jahr nicht gibt
  const gy = useLoad(() => cached('game_year', () => rpc('game_year')), []);
  const showRank = !ys.includes(String((gy.data || new Date().getFullYear()) - 1));
  const sel0 = (sort === 'rank' && showRank) || (sort !== 'rank' && (!ys.length || ys.includes(sort))) ? sort : ys[0] || sort;
  const recent = sort === 'recent';
  const sel = recent ? 'recent' : sel0;
  const year = sel === 'rank' || recent ? +(ys[0] || new Date().getFullYear()) : +sel;
  const pts = useLoad(() => recent ? recentPts()
    : cached(`points:${c.league.gender}:${nation}:${year}`, () => rpcAll('athlete_points', { p_gender: c.league.gender, p_year: year, p_nation: nation })), [c.league.gender, year, recent]);
  // Heiße freie Athleten: die 10 freien mit den meisten Punkten der letzten 30 Tage (🔥 in der Liste)
  const hot = useLoad(recentPts, [c.league.gender]);
  const hotSet = useMemo(() => new Set((hot.data || []).filter((p) => !c.owner[p.athlete_id] && c.riderMap[p.athlete_id])
    .sort((a, b) => b.points - a.points).slice(0, 10).map((p) => p.athlete_id)), [hot.data]);
  const [term, setTerm] = useSaved(`riders:${c.league.id}:term`, '');
  const [group, setGroup] = useSaved(`riders:${c.league.id}:group`, '');
  const [gender, setGender] = useSaved(`riders:${c.league.id}:gender`, '');
  const [owner, setOwner] = useSaved(`riders:${c.league.id}:owner`, '');          // '' alle, 'free' frei, 'mine' meine, sonst Manager-ID
  const [limit, setLimit] = useState(100);

  const pmap = useMemo(() => Object.fromEntries((pts.data || []).map((p) => [p.athlete_id, p])), [pts.data]);
  if (!pts.data) return html`<${Loading} error=${pts.error} />`;

  const t = normName(term);
  const cmp = (a, b) => (sel === 'rank'
    ? (a.pool_rank ?? 1e9) - (b.pool_rank ?? 1e9)
    : (Number(pmap[b.id]?.points) || 0) - (Number(pmap[a.id]?.points) || 0) || (a.pool_rank ?? 1e9) - (b.pool_rank ?? 1e9));
  const base = c.people.filter((r) => recent ? pmap[r.id] : r.pool_rank || pmap[r.id] || c.owner[r.id]);   // 30 Tage: nur wer gepunktet hat
  // Platz und Positions-Platz nach der gewählten Sortierung (nicht der Draft-Rang), über alle Athleten der Liga
  const places = sel === 'rank' ? null : rankBy([...base].sort(cmp), c.league);
  const list = base
    .filter((r) => groupFilterMatch(group, r) && (!gender || r.gender === gender))
    .filter((r) => !owner || (owner === 'free' ? !c.owner[r.id] : owner === 'mine' ? c.owner[r.id] === c.me?.id : c.owner[r.id] === owner))
    .filter((r) => !t || t.split(' ').every((w) => normName(r.name).includes(w)))
    .sort(cmp);
  const rankTitle = recent ? 'nach Punkten der letzten 30 Tage' : `nach Punkten ${year}`;

  return html`<section class="card">
    <div class="row between"><h2>Athleten</h2><span class="muted small">${list.length} Athleten · Punkte ${recent ? 'letzte 30 Tage' : year}</span></div>
    <${FilterBar} search=${html`<input type="search" placeholder="Name" value=${term} onInput=${(e) => { setTerm(e.target.value); setLimit(100); }} />`}
      count=${[group, gender, sel !== String(ys[0] || year) && !(recent && owner === 'free'), !['', 'free', 'mine'].includes(owner)].filter(Boolean).length}
      onReset=${() => { setGroup(''); setGender(''); setSort(String(ys[0] || year)); if (!['', 'free', 'mine'].includes(owner)) setOwner(''); }}
      chips=${[{ key: 'all', label: 'Alle', on: !owner, onClick: () => { setOwner(''); if (recent) setSort(String(ys[0] || year)); } },
        ...(c.league.status === 'active' ? [{ key: 'hot', label: '🔥 Heiße freie Athleten', on: recent && owner === 'free',
          onClick: () => { if (recent && owner === 'free') { setSort(String(ys[0] || year)); setOwner(''); } else { setSort('recent'); setOwner('free'); } setLimit(100); } }] : []),
        // „Nur freie“ und „Mein Kader“ erst, wenn es Kader gibt (nach dem Draft)
        ...(Object.keys(c.owner || {}).length ? [{ key: 'free', label: 'Nur freie', on: owner === 'free' && !recent, onClick: () => { setOwner('free'); if (recent) setSort(String(ys[0] || year)); } },
          ...(c.me ? [{ key: 'mine', label: 'Mein Kader', on: owner === 'mine', onClick: () => setOwner(owner === 'mine' ? '' : 'mine') }] : [])] : [])]}>
      <${GroupFilter} league=${c.league} value=${group} onChange=${setGroup} />
      ${c.league.gender === 'mixed' && html`<select value=${gender} onChange=${(e) => setGender(e.target.value)} aria-label="Geschlecht">
        <option value="">Männer und Frauen</option><option value="men">Männer</option><option value="women">Frauen</option></select>`}
      <select value=${['', 'free', 'mine'].includes(owner) ? '' : owner} onChange=${(e) => setOwner(e.target.value)} aria-label="Kader">
        <option value="">Alle Kader</option>
        ${c.managers.filter((m) => m.id !== c.me?.id).map((m) => html`<option value=${m.id}>Kader ${m.team_name}</option>`)}
      </select>
      <select value=${sel} onChange=${(e) => setSort(e.target.value)} aria-label="Sortierung">
        ${(years.data?.length ? years.data : [year]).map((yy) => html`<option value=${String(yy)}>Sortiert nach Punkten ${yy}</option>`)}
        <option value="recent">Sortiert nach Punkten letzte 30 Tage</option>
        ${showRank && html`<option value="rank">Sortiert nach Pool-Rang</option>`}
      </select>
    <//>
    <div class="scroll-x"><table class="tbl people-tbl">
      <thead><tr><th class="num hide-sm col-no">#</th><th>Athlet</th><th class="col-owner hide-sm">Kader</th><th class="num hide-sm col-res">Ergebnisse</th><th class="num col-pts" title=${recent ? 'Fantasy-Punkte der letzten 30 Tage' : `Fantasy-Punkte ${year}`}>Pkt.</th></tr></thead>
      <tbody>${list.slice(0, limit).map((r, i) => {
        const m = c.managerMap[c.owner[r.id]];
        const p = pmap[r.id];
        // Kader: am Handy klein unter den Punkten, sonst eigene Spalte
        const own = m ? html`<a class="owner-name" href=${teamHref(c.league.id, m.id)}>${m.team_name}</a>` : html`<span class="tag ok">frei</span>${hotSet.has(r.id) ? html` <span title="Heiß: unter den 10 freien Athleten mit den meisten Punkten der letzten 30 Tage">🔥</span>` : ''}`;
        return html`<tr key=${r.id} class=${m && m.id === c.me?.id ? 'me' : ''}>
          <td class="num muted hide-sm">${i + 1}</td>
          <td><${RiderCell} r=${places ? { ...r, ...places[r.id] } : r} rankTitle=${places && rankTitle} /></td>
          <td class="col-owner hide-sm">${own}</td>
          <td class="num hide-sm">${p?.results || 0}</td>
          <td class="num"><strong>${fmtPts(p?.points)}</strong><span class="owner-sm">${own}</span></td></tr>`;
      })}</tbody>
    </table></div>
    ${list.length > limit && html`<div class="row"><button onClick=${() => setLimit(limit + 200)}>Mehr anzeigen (${list.length - limit} weitere)</button></div>`}
    ${(pts.data || []).length === 0 && html`<p class="muted small">Noch keine Ergebnisse ${recent ? 'in den letzten 30 Tagen' : 'für dieses Jahr'} – Ergebnisse werden stündlich von 8 bis 23 Uhr abgerufen.</p>`}
  </section>`;
}
