// Sportart Leichtathletik: alles, worin sich Athletics Fantasy von UCI Fantasy unterscheidet (Begriffe,
// Spaltennamen, Texte). Der übrige App-Code ist in beiden Apps gleich und liest diese Werte hier.
import { html } from '../vendor/preact-htm.js';
export * from './config.js';
import { pid, rank } from './config.js';
import './i18n-nl.js';   // niederländische Texte (Ligen in den Niederlanden)
import { normName, openRider, useSaved } from '../lib.js';
import { discLabel, eligible, rankBy, GROUP_LABEL, GroupFilter, groupFilterMatch, raceLabel, riderGroup, SexBadge, slotLabel, unfilledPositions } from './lib.js';

/** Darf in dieser Liga geholt werden (Waiver, Draft)? Im aktuellen Pool und in einem Bereich der Liga */
export const selectable = (r, league) => eligible(r, league);


/** Zeile unter dem Namen in Listen (Teampunkte): Sportart-Info und Zusatztext */
export const PersonLine = ({ r, sub }) => html`<${SexBadge} g=${r?.gender} /> ${sub}`;


/** Filter für Personenlisten (freie Athleten, Draft): Disziplin, in Mixed-Ligen auch Geschlecht. Liefert [Eingaben, Prüfung].
 *  opts.draft: nur Bereiche und Positionen der Liga (eigene Auswahl, getrennt von den freien Athleten) */
export function usePeopleFilter(c, list, opts = {}) {
  const key = opts.draft ? 'draft' : 'free';
  const [group, setGroup] = useSaved(`${key}:${c.league.id}:group`, '');
  const [gender, setGender] = useSaved(`${key}:${c.league.id}:gender`, '');
  const ui = html`<${GroupFilter} league=${c.league} value=${group} onChange=${setGroup} positions=${!!opts.draft} />
      ${c.league.gender === 'mixed' && html`<select value=${gender} onChange=${(e) => setGender(e.target.value)}>
        <option value="">Männer und Frauen</option><option value="men">Männer</option><option value="women">Frauen</option></select>`}`;
  // dazu: Zahl aktiver Filter und Zurücksetzen (für FilterBar)
  return [ui, (r) => groupFilterMatch(group, r) && (!gender || r.gender === gender), [group, gender].filter(Boolean).length, () => { setGroup(''); setGender(''); }];
}

// Bezeichnung eines gewerteten Ergebnisses: "1500 Metres · SF1" → "1500 m · Halbfinale 1"
export const labelText = (l) => {
  if (!l) return 'Ergebnis';
  const parts = l.split(' · ');
  const km = parts.find((x) => /^[\d.]+km$/.test(x));
  const run = parts.slice(1).find((x) => x !== km);
  const disc = discLabel(parts[0]) + (km ? ` ${Number(km.slice(0, -2)).toLocaleString('de-DE')} km` : '');
  return run ? `${disc} · ${raceLabel(run)}` : disc;
};

/** Name mit Kurzinfo (Gruppe/Jahrgang bzw. Nation/Team), antippen öffnet das Profil */
/** Zusatz zu einem Kader-Athleten in der Liga-Übersicht: Position in der Liga (Leichtathletik) */
export const RosterNote = ({ r }) => html`<span class="muted">${r?.pos_label || (r?.pos_wildcard ? 'Wildcard' : GROUP_LABEL[riderGroup(r)] || '')}</span>`;

// rankTitle: wonach Platz und Positions-Platz zählen (ohne Angabe: Draft-Rang, Punkte im Vorjahr der Saison)
/** Plätze in Listen, die nach Punkten des Jahres sortiert sind (Wechsel): unter allen holbaren Athleten der Liga */
export const ranksByPoints = (people, league, pts) => rankBy([...people].sort((a, b) => (pts[pid(b)] || 0) - (pts[pid(a)] || 0)
  || (rank(a) ?? 1e9) - (rank(b) ?? 1e9)), league);
export const pointsRankTitle = () => `nach Punkten ${new Date().getFullYear()}`;

export function RiderCell({ r, noRank, rankTitle }) {
  if (!r) return html`<span class="muted">unbekannt</span>`;
  const g = riderGroup(r);
  const meta = [g && (GROUP_LABEL[g] || g), r.birth_date && `Jg. ${r.birth_date.slice(0, 4)}`]
    .filter(Boolean).join(' · ');
  // beste Leistung der letzten 12 Monate
  const best = r.recent_mark && `${discLabel(r.recent_discipline)} ${r.recent_mark}${r.recent_score ? ` · ${r.recent_score} P.` : ''}`;
  return html`<span class="rider">
    <span class="rider-line">
      <span>${r.league_rank && !noRank
          ? html`<strong class="res-place" title=${`Platz unter den Athleten dieser Liga (${rankTitle || 'nach Punkten im Vorjahr der Saison'})`}>${r.league_rank}.</strong> ` : ''}<button type="button" class="rider-name linkish" title="Ergebnisse anzeigen"
        onClick=${(e) => { e.stopPropagation(); openRider(r.id); }}>${r.name}</button></span>
      ${r.pos_rank ? html`<span class="rank-chip" title=${`Platz unter den Athleten dieser Position der Liga (${rankTitle || 'nach Punkten im Vorjahr der Saison'})`}>#${r.pos_rank} ${r.pos_label}</span>`
        : r.pos_wildcard && html`<span class="rank-chip" title="Keine eigene Position in dieser Liga – nur auf einer Wildcard">nur Wildcard</span>`}
      ${r.inactive && html`<span class="tag warn">inaktiv</span>`}
    </span>
    <span class="rider-meta"><${SexBadge} g=${r.gender} />${meta ? ` ${meta}` : ''}</span>
    ${best && html`<span class="rider-team" title="Beste Leistung der letzten 12 Monate">${best}</span>`}
  </span>`;
}

/** Hinweis (kein Verbot), wenn nach einem Wechsel oder Tausch mehr Positionen der Aufstellung unbesetzbar sind als vorher.
 *  before/after: Athleten-IDs des eigenen Kaders vorher und nachher */
export function LineupGapHint({ c, before, after }) {
  if (c.league.scoring_mode !== 'lineup') return '';
  const gaps = (ids) => unfilledPositions(c.league, ids.map((id) => c.riderMap[id]).filter(Boolean));
  const now = gaps(after);
  if (now.length <= gaps(before).length) return '';
  return html`<p class="small"><span class="tag warn">Hinweis</span> Danach ist in deiner Aufstellung nicht mehr alles besetzbar – frei bleibt: ${now.map(slotLabel).join(', ')}. Möglich ist es trotzdem, leere Positionen bringen keine Punkte.</p>`;
}

/** Draft: passt r auf keine offene Position mehr (auch nicht Wildcard), sodass am Ende eine Position leer bliebe?
 *  Dann die offenen Positionen (Texte), sonst null. Reserve zählt mit: Überzählige stören nur, wenn Picks fehlen. */
export function draftGap(c, managerId, r) {
  if (c.league.scoring_mode !== 'lineup' || !managerId || !r) return null;
  const mine = c.active.filter((x) => x.manager_id === managerId).map((x) => c.riderMap[x.athlete_id]).filter(Boolean);
  const before = unfilledPositions(c.league, mine);
  const after = unfilledPositions(c.league, [...mine, r]);
  const left = c.league.roster_size - mine.length - 1;
  return after.length > left && after.length >= before.length ? before.map(slotLabel) : null;
}

/** Suchtext für die Personenauswahl (Name plus Disziplingruppe bzw. Team) */
export const searchText = (r) => normName(r.name + ' ' + (riderGroup(r) || ''));
