// Aufstellung für den nächsten Spieltag (Team → Kader): Leichtathletik mit festen Positionen je Disziplin
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { fmtDeadline } from '../views/deadline.js';
import { Msg, rpc, SlotTiles, useAction, useRiderPoints12m, useRiderPoints30d } from '../lib.js';
import { bestLineup, formScore } from '../views/best-lineup.js';
import { leagueSlots, SlotLabel, slotOk } from './lib.js';

// Feste Positionen: je Disziplingruppe (ggf. getrennt nach Männern/Frauen) plus Wildcards
export function Lineup({ c }) {
  const md = c.nextMatchday;
  const slots = leagueSlots(c.league);
  const mine = c.active.filter((r) => r.manager_id === c.me.id).map((r) => c.riderMap[r.athlete_id]).filter(Boolean);
  const [raw, setSel] = useState(null);         // { slot: athlete_id }
  // nur Athleten, die noch im Kader sind (nach Tausch oder Wechsel fliegen Abgegebene sofort heraus)
  const sel = raw && Object.fromEntries(Object.entries(raw).filter(([, id]) => mine.some((x) => x.id === id)));
  const rosterKey = mine.map((r) => r.id).join();
  const a = useAction();
  const p30 = useRiderPoints30d(c.league.gender), p12 = useRiderPoints12m(c.league.gender);
  useEffect(() => {
    if (!md) return;
    rpc('effective_lineup_slots', { p_matchday: md.id, p_manager: c.me.id })
      .then((rows) => setSel(Object.fromEntries(rows.filter((r) => mine.some((x) => x.id === r.athlete_id)).map((r) => [r.slot, r.athlete_id]))))
      .catch(() => setSel({}));
  }, [md?.id, rosterKey]);
  if (!md) return html`<section class="card"><h3>Aufstellung</h3><p class="muted">Kein kommender Spieltag angelegt.${c.isAdmin ? html` <a href=${`#/league/${c.league.id}/admin`}>Spieltag anlegen →</a>` : ''}</p></section>`;
  if (!sel) return null;
  const used = new Set(Object.values(sel).filter(Boolean));
  const filled = slots.filter((s) => sel[s]).length;
  const choose = (slot, slug) => {
    const next = { ...sel };
    for (const k of Object.keys(next)) if (next[k] === slug) delete next[k];   // Athlet wechselt die Position
    if (slug) next[slot] = slug; else delete next[slot];
    setSel(next);
  };
  return html`<section class="card">
    <h3>Aufstellung für ${md.name}</h3>
    <p class="muted small">${slots.length} Positionen: je Disziplin${c.league.lineup_mode === 'mf' ? ' ein Mann und eine Frau' : ''}, Wildcards nehmen jede Disziplin.
      Änderbar bis <strong>${fmtDeadline(md.deadline)}</strong>, danach ist sie für ${md.name} fest. Ohne neue Eingabe gilt die letzte Aufstellung.</p>
    <ul class="list compact lineup">${slots.map((slot) => {
      const options = mine.filter((r) => slotOk(slot, r));
      return html`<li key=${slot}>
        <span class="slot-name"><${SlotLabel} slot=${slot} /></span>
        <select value=${sel[slot] || ''} onChange=${(e) => choose(slot, e.target.value)}>
          <option value="">– leer –</option>
          ${options.map((r) => html`<option value=${r.id}>${r.name}${used.has(r.id) && sel[slot] !== r.id ? ' (andere Position)' : ''}</option>`)}
        </select></li>`;
    })}</ul>
    ${filled < slots.length && html`<p class="muted small">Für leere Positionen fehlt dir ein passender Athlet – hol dir einen per Wechsel-Antrag.</p>`}
    <div class="row">
      <button class="primary" disabled=${a.busy}
        onClick=${() => a.run(() => rpc('set_lineup', { p_matchday: md.id, p_lineup: sel }), 'Aufstellung gespeichert.')}>
        Speichern (${filled}/${slots.length})</button>
      <button type="button" onClick=${() => setSel(bestLineup(slots, mine, formScore(p30, p12), slotOk))}>✨ Beste Form aufstellen</button>
    </div>
    <p class="muted small">„Beste Form“ stellt nach den Punkten der letzten 30 Tage auf (ohne Punkte: letzte 12 Monate). Danach noch speichern.</p>
    <${Msg} msg=${a.msg} />
  </section>`;
}

// Feste Aufstellung eines laufenden Spieltags (Team → Kader → Laufender Spieltag): Position und Athlet
export const loadFixedLineup = (md, managerId) => rpc('effective_lineup_slots', { p_matchday: md.id, p_manager: managerId });
export const FixedSlot = ({ slot }) => html`<${SlotLabel} slot=${slot} />`;

/** Kader im Draft nach den Positionen der Liga (vor dem Draft leer): jeder Pick füllt die erste freie passende Position
 *  (erst Disziplin, dann Wildcard), danach die Reserveplätze; offene Plätze sind hervorgehoben */
export function DraftRoster({ c, managerId }) {
  const lineup = c.league.scoring_mode === 'lineup';
  const slots = lineup ? leagueSlots(c.league) : [];
  const reserve = Math.max(0, c.league.roster_size - slots.length);
  const mine = c.active.filter((r) => r.manager_id === managerId);   // in Pick-Reihenfolge
  const at = {};
  const place = (r, wild) => {
    const s = slots.find((x) => !at[x] && x.startsWith('WC') === wild && slotOk(x, c.riderMap[r.athlete_id]));
    if (s) at[s] = r;
    return !!s;
  };
  const extra = mine.filter((r) => !place(r, false)).filter((r) => !place(r, true));
  const name = (r) => r && (c.riderMap[r.athlete_id]?.name || r.athlete_id);
  const rows = [...slots.map((s) => ({ key: s, label: html`<${SlotLabel} slot=${s} />`, id: at[s]?.athlete_id, name: name(at[s]), extra: at[s]?.price || '' })),
    ...Array.from({ length: Math.max(reserve, extra.length) }, (_, i) => ({ key: `R${i}`, label: lineup ? `Reserve ${i + 1}` : `Platz ${i + 1}`, id: extra[i]?.athlete_id, name: name(extra[i]), extra: extra[i]?.price || '' }))];
  return html`<${SlotTiles} rows=${rows} />`;
}
