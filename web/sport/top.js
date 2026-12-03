// Top-Leistungen: einzelne Ergebnisse mit den meisten Punkten in einem Zeitraum (Standard: letzte 30 Tage), optional je Disziplin
import { html, useState } from '../vendor/preact-htm.js';
import { fmtDate, fmtPts, Loading, openRider, rpc, useLoad, useResultOwners } from '../lib.js';
import { BackToAthlete, DiscFilter, discLabel, raceLabel, SexBadge } from './lib.js';

const iso = (d) => d.toISOString().slice(0, 10);
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
const PERIODS = [['7', 'Letzte 7 Tage'], ['30', 'Letzte 30 Tage'], ['year', 'Dieses Jahr'], ['custom', 'Eigener Zeitraum']];
function range(period, from, to) {
  if (period === 'year') return [`${new Date().getFullYear()}-01-01`, iso(new Date())];
  if (period === 'custom') return [from || '2025-01-01', to || iso(new Date())];
  return [daysAgo(Number(period) - 1), iso(new Date())];
}

// Auswahl bleibt beim Zurückkehren aus einem Athletenprofil erhalten
const saved = { period: '30', from: daysAgo(29), to: iso(new Date()), disc: '', team: '', order: 'points' };
const ORDERS = [['points', 'Nach Fantasy-Pkt.'], ['wa', 'Nach WA-Punkten']];
const keep = (key, setter) => (v) => { saved[key] = v; setter(v); };

export function TopResults({ c }) {
  const [period, setPeriodRaw] = useState(saved.period);
  const [from, setFromRaw] = useState(saved.from);
  const [to, setToRaw] = useState(saved.to);
  const [disc, setDiscRaw] = useState(saved.disc);
  const setPeriod = keep('period', setPeriodRaw), setFrom = keep('from', setFromRaw), setTo = keep('to', setToRaw);
  const setDisc = keep('disc', setDiscRaw);
  const [teamRaw, setTeamRaw] = useState(saved.team);
  const setTeam = keep('team', setTeamRaw);
  const [order, setOrderRaw] = useState(saved.order);
  const setOrder = keep('order', setOrderRaw);
  // Team-Filter erst ab dem ersten Spieltag: Ergebnisse, die diesem Team in der Liga Punkte gebracht haben
  const started = (c.matchdays || []).some((m) => m.starts_on <= iso(new Date()));
  const team = started && c.managers.some((m) => m.id === teamRaw) ? teamRaw : '';
  const [a, b] = range(period, from, to);
  const list = useLoad(() => rpc('top_results', { p_gender: c.league.gender, p_from: a, p_to: b, p_discipline: disc || null, p_limit: 200,
    p_league: c.league.id, p_manager: team || null, p_order: order, p_nation: c.league.nation || 'GER' }), [c.league.id, c.league.gender, a, b, disc, team, order]);
  // nur Athleten, die es in dieser Liga gibt (Bereiche der Liga)
  const rows = (list.data || []).filter((r) => c.riderMap[r.athlete_id]).slice(0, 100);
  const counted = useResultOwners(c, rows.map((r) => r.competition_id));   // Team, für das ein Ergebnis gezählt hat

  return html`<section class="card">
    <${BackToAthlete} />
    <h2>Top-Leistungen</h2>
    <p class="muted small">Die einzelnen Ergebnisse mit den meisten Punkten.${team ? ' Nur Ergebnisse, die diesem Team in der Liga Punkte gebracht haben.' : ''}</p>
    <div class="filters">
      <select value=${period} onChange=${(e) => setPeriod(e.target.value)} aria-label="Zeitraum">
        ${PERIODS.map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select>
      <${DiscFilter} value=${disc} onChange=${setDisc} />
      <select value=${order} onChange=${(e) => setOrder(e.target.value)} aria-label="Sortierung">
        ${ORDERS.map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select>
      ${started && html`<select value=${team} onChange=${(e) => setTeam(e.target.value)} aria-label="Team">
        <option value="">Alle Teams</option>${c.managers.map((m) => html`<option value=${m.id}>${m.team_name}</option>`)}</select>`}
    </div>
    ${period === 'custom' && html`<div class="date-range">
      <label>von<input type="date" value=${from} max=${to} onChange=${(e) => setFrom(e.target.value)} /></label>
      <label>bis<input type="date" value=${to} min=${from} onChange=${(e) => setTo(e.target.value)} /></label></div>`}
    ${!list.data ? html`<${Loading} error=${list.error} />` : rows.length === 0 ? html`<p class="muted">Keine Ergebnisse mit Punkten in diesem Zeitraum.</p>` : html`
      <ul class="list compact">${rows.map((r, i) => {
        const p = c.riderMap[r.athlete_id];
        const owner = counted(r.athlete_id, r.competition_id);
        const bonus = [Number(r.pb_points) > 0 && 'PB', Number(r.record_points) > 0 && 'Rekord'].filter(Boolean).join(' + ');
        return html`<li key=${`${r.athlete_id}|${r.competition_id}|${r.discipline}|${r.race}|${i}`} class=${`pts-right${owner && owner.id === c.me?.id ? ' me' : ''}`}>
          <span><span class="res-place">${i + 1}.</span>${' '}
            <button type="button" class="linkish" onClick=${() => openRider(r.athlete_id)}>${p.name}</button>
            ${c.league.gender === 'mixed' && html` <${SexBadge} g=${p.gender} />`}
            <small class="muted"><br />${discLabel(r.discipline)}${r.race && r.race !== 'F' ? ` · ${raceLabel(r.race)}` : ''}${r.mark ? ` · ${r.mark}` : ''}${r.wa_points ? ` · ${r.wa_points} WA-P.` : ''}${bonus ? ` · ${bonus}` : ''}
              <br />${fmtDate(r.result_date)} · ${r.competition || ''}${owner ? ` · für ${owner.team_name}` : ''}</small></span>
          <span><strong>${fmtPts(r.points)}</strong></span></li>`;
      })}</ul>`}
  </section>`;
}
