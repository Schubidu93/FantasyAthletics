// Top-Leistungen: einzelne Ergebnisse mit den meisten Punkten in einem Zeitraum (Standard: laufender Spieltag, sonst letzte 30 Tage),
// optional je Disziplin, Team oder nur freie bzw. vergebene Athleten
import { html, useState } from '../vendor/preact-htm.js';
import { FilterBar } from '../views/ui.js';
import { daysAgo, fmtDate, fmtPts, Loading, openRider, rpc, today, useLoad, useResultOwners } from '../lib.js';
import { BackToAthlete, compShort, DiscFilter, discLabel, leagueAreas, raceLabel, SexBadge } from './lib.js';

const PERIODS = [['7', 'Letzte 7 Tage'], ['30', 'Letzte 30 Tage'], ['year', 'Dieses Jahr'], ['custom', 'Eigener Zeitraum']];
function range(period, from, to, matchdays) {
  const md = period.startsWith('md:') && matchdays.find((m) => `md:${m.id}` === period);
  if (md) return [md.starts_on, md.ends_on < today() ? md.ends_on : today()];
  if (period === 'year') return [`${new Date().getFullYear()}-01-01`, today()];
  if (period === 'custom') return [from || '2025-01-01', to || today()];
  return [daysAgo(Number(period) - 1), today()];
}

// Auswahl bleibt beim Zurückkehren aus einem Athletenprofil erhalten
const saved = { period: null, from: daysAgo(29), to: today(), disc: '', team: '', order: 'points' };
const ORDERS = [['points', 'Fantasy-Punkte'], ['wa', 'WA-Punkte']];
const keep = (key, setter) => (v) => { saved[key] = v; setter(v); };

export function TopResults({ c }) {
  const heute = today();
  const started = (c.matchdays || []).filter((m) => m.starts_on <= heute);
  const running = started.find((m) => m.ends_on >= heute);
  const [periodRaw, setPeriodRaw] = useState(saved.period || (running ? `md:${running.id}` : '30'));
  const period = periodRaw.startsWith('md:') && !started.some((m) => `md:${m.id}` === periodRaw) ? '30' : periodRaw;
  const [from, setFromRaw] = useState(saved.from);
  const [to, setToRaw] = useState(saved.to);
  const [disc, setDiscRaw] = useState(saved.disc);
  const setPeriod = keep('period', setPeriodRaw), setFrom = keep('from', setFromRaw), setTo = keep('to', setToRaw);
  const setDisc = keep('disc', setDiscRaw);
  const [teamRaw, setTeamRaw] = useState(saved.team);
  const setTeam = keep('team', setTeamRaw);
  const [order, setOrderRaw] = useState(saved.order);
  const setOrder = keep('order', setOrderRaw);
  // Team-Filter erst ab dem ersten Spieltag: Ergebnisse, die diesem Team in der Liga Punkte gebracht haben;
  // „frei“/„vergeben“ nach den Kadern von heute
  const team = started.length && c.managers.some((m) => m.id === teamRaw) ? teamRaw : '';
  const who = ['free', 'taken'].includes(teamRaw) ? teamRaw : '';
  const [a, b] = range(period, from, to, started);
  const list = useLoad(() => rpc('top_results', { p_gender: c.league.gender, p_from: a, p_to: b, p_discipline: disc || null, p_limit: 300,
    p_league: c.league.id, p_manager: team || null, p_order: order, p_nation: c.league.nation || 'GER' }), [c.league.id, c.league.gender, a, b, disc, team, order]);
  // nur Athleten, die es in dieser Liga gibt (Bereiche der Liga)
  const rows = (list.data || []).filter((r) => c.riderMap[r.athlete_id])
    .filter((r) => !who || (who === 'free') === !c.owner[r.athlete_id]).slice(0, 100);
  const counted = useResultOwners(c, rows.map((r) => r.competition_id));   // Team, für das ein Ergebnis gezählt hat

  return html`<section class="card">
    <${BackToAthlete} />
    <h2>Top-Leistungen</h2>
    <div class="seg small sort-seg" role="group" aria-label="Sortierung">${ORDERS.map(([k, l]) => html`<button type="button" key=${k}
      class=${order === k ? 'active' : ''} aria-pressed=${order === k} onClick=${() => setOrder(k)}>${l}</button>`)}</div>
    <p class="muted small">${order === 'wa' ? 'Die einzelnen Ergebnisse mit den meisten WA-Punkten (Leistung laut World Athletics).' : 'Die einzelnen Ergebnisse mit den meisten Fantasy-Punkten (Leistung, Platz und Bonus).'}${team ? ' Nur Ergebnisse, die diesem Team in der Liga Punkte gebracht haben.' : ''}</p>
    <${FilterBar} count=${[disc, team || who].filter(Boolean).length} onReset=${() => { setDisc(''); setTeam(''); }}
      chips=${[...[...started].reverse().map((m) => ({ key: m.id, label: m.name, on: period === `md:${m.id}`, onClick: () => setPeriod(`md:${m.id}`) })),
        ...PERIODS.map(([k, l]) => ({ key: k, label: l, on: period === k, onClick: () => setPeriod(k) }))]}>
      <${DiscFilter} areas=${leagueAreas(c.league)} value=${disc} onChange=${setDisc} />
      <select value=${team || who} onChange=${(e) => setTeam(e.target.value)} aria-label="Team">
        <option value="">Alle Athleten</option><option value="free">Freie Athleten</option><option value="taken">In einem Kader</option>
        ${started.length > 0 && html`<optgroup label="Gezählt für">${c.managers.map((m) => html`<option value=${m.id}>${m.team_name}</option>`)}</optgroup>`}</select>
    <//>
    ${period === 'custom' && html`<div class="date-range">
      <label>von<input type="date" value=${from} max=${to} onChange=${(e) => setFrom(e.target.value)} /></label>
      <label>bis<input type="date" value=${to} min=${from} onChange=${(e) => setTo(e.target.value)} /></label></div>`}
    ${!list.data ? html`<${Loading} error=${list.error} />` : rows.length === 0 ? html`<p class="muted">Keine Ergebnisse mit Punkten in diesem Zeitraum.</p>` : html`
      <ul class="list compact">${rows.map((r, i) => {
        const p = c.riderMap[r.athlete_id];
        const owner = counted(r.athlete_id, r.competition_id);
        const holder = !owner && c.managerMap[c.owner[r.athlete_id]];   // heute im Kader, Ergebnis hat (noch) nicht gezählt
        return html`<li key=${`${r.athlete_id}|${r.competition_id}|${r.discipline}|${r.race}|${i}`} class=${`pts-right${owner && owner.id === c.me?.id ? ' me' : ''}`}>
          <span><span class="res-place">${i + 1}.</span>${' '}
            <button type="button" class="linkish" onClick=${() => openRider(r.athlete_id)}>${p.name}</button>
            ${c.league.gender === 'mixed' && html` <${SexBadge} g=${p.gender} />`}
            <small class="muted"><br />${discLabel(r.discipline)}${r.race && r.race !== 'F' ? ` · ${raceLabel(r.race)}` : ''}${r.mark ? ` · ${r.mark}` : ''}${order === 'wa' ? ` · ${fmtPts(r.points)} Fantasy-P.` : r.wa_points ? ` · ${r.wa_points} WA-P.` : ''}${Number(r.pb_points) > 0 ? html` <span class="badge b-pb" title="Persönliche Bestleistung">PB</span>` : ''}${Number(r.record_points) > 0 ? html` <span class="badge b-rec" title="Rekord">Rekord</span>` : ''}
              <span class="one-line" title=${r.competition || ''}>${fmtDate(r.result_date)} · ${compShort(r.competition)}</span>
              ${(owner || holder) && html`<span class="one-line">${owner ? `für ${owner.team_name}` : `Kader: ${holder.team_name}`}</span>`}</small></span>
          <span class="top-val"><strong>${order === 'wa' ? r.wa_points || '–' : fmtPts(r.points)}</strong><small class="muted">${order === 'wa' ? 'WA-P.' : 'Pkt.'}</small></span></li>`;
      })}</ul>`}
  </section>`;
}
