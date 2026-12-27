// Kalender: kommende Wettkämpfe in den Bereichen der Liga (aus dem WA-Kalender, täglich aktualisiert)
// International ab Gold Label, Europa ab Kategorie A, im Land der Liga ab E – siehe importer/sync-calendar.ts
import { html, useState } from '../vendor/preact-htm.js';
import { all, flag, Loading, nationCode, normName, sb, today, useLoad } from '../lib.js';
import { FilterBar } from '../views/ui.js';
import { CatBadge, eventGroup, GroupFilter, groupFilterMatch, leagueAreas, MONTHS, nationText, SexBadge } from './lib.js';

const KIND_LABEL = { track: 'Bahn', road: 'Straße', cross: 'Cross' };
const TOP = ['OW', 'DF', 'GW', 'GL'];
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const day = (d) => new Date(`${d}T00:00:00`);
const dm = (d) => `${d.slice(8, 10)}.${d.slice(5, 7)}.`;
const when = (e) => (!e.end_date || e.end_date === e.start_date
  ? `${WD[day(e.start_date).getDay()]} ${dm(e.start_date)}`
  : `${dm(e.start_date)}–${dm(e.end_date)}`);

const saved = { kind: '', area: '', term: '', disc: '', month: '' };
// Hat der Wettkampf laut Programm eine Disziplin der gewählten Gruppe bzw. des Blocks? (ohne Programm: unbekannt → nein)
const hasDisc = (e, value) => (e.events || []).some((u) => u.events.some((ev) => groupFilterMatch(value, { event_group: eventGroup(ev) })));

const INTERNATIONAL = ['OW', 'DF', 'GW', 'GL', 'A'];

export function Calendar({ c }) {
  const home = c?.league?.nation || 'GER';   // Wettkämpfe im Land der Liga hervorheben
  const events = useLoad(() => all(() => sb.from('calendar_events')
    .select('id,name,venue,country,category,kinds,competition_group,start_date,end_date,events,areas')
    .gte('start_date', new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10))
    // international ab A, kleinere Wettkämpfe (B–E) nur aus dem Land der Liga
    .or(`category.in.(${INTERNATIONAL.join(',')}),country.eq.${home}`)
    .order('start_date').order('id')), [home]);
  const [kind, setKind] = useState(saved.kind);
  const [area, setArea] = useState(saved.area);
  const [term, setTerm] = useState(saved.term);
  const [disc, setDiscRaw] = useState(saved.disc);
  const [month, setMonth] = useState(saved.month);
  const setDisc = (v) => { saved.disc = v; setDiscRaw(v); };
  const set = (k, f) => (e) => { saved[k] = e.target.value; f(e.target.value); };
  const pick = (value) => ({ target: { value } });   // Knopf statt Auswahlliste
  if (!events.data) return html`<${Loading} error=${events.error} />`;

  const now = today();
  const areas = leagueAreas(c?.league);
  const t = normName(term);
  const upcoming = events.data.filter((e) => (e.end_date || e.start_date) >= now);
  // Monate mit kommenden Wettkämpfen (für den Monatsfilter; mehrtägige zählen in jedem berührten Monat)
  const monthKeys = [...new Set(upcoming.map((e) => e.start_date.slice(0, 7)))];
  const mon = monthKeys.includes(month) ? month : '';   // gemerkter Monat ist schon vorbei → alle
  const inMonth = (e) => e.start_date.slice(0, 7) <= mon && (e.end_date || e.start_date).slice(0, 7) >= mon;
  const list = upcoming
    .filter((e) => !mon || inMonth(e))
    // nur Wettkämpfe mit Disziplinen der Liga (Bereiche unbekannt → anzeigen)
    .filter((e) => !e.areas || e.areas.some((a) => areas.includes(a)))
    .filter((e) => !kind || (e.kinds || []).includes(kind))
    .filter((e) => !disc || hasDisc(e, disc))
    .filter((e) => !area || (area === 'de' ? e.country === home : area === 'top' ? TOP.includes(e.category) : e.country !== home))
    .filter((e) => !t || t.split(' ').every((w) => normName(`${e.name} ${e.venue || ''} ${e.competition_group || ''}`).includes(w)));
  const months = [];
  for (const e of list) {
    const key = e.start_date.slice(0, 7);
    if (!months.length || months[months.length - 1].key !== key) months.push({ key, items: [] });
    months[months.length - 1].items.push(e);
  }

  return html`<section class="card">
    <div class="row between"><h2>Kalender</h2><span class="muted small">${list.length} Wettkämpfe</span></div>
    <p class="muted small">Kommende Wettkämpfe mit Disziplinen dieser Liga (${areas.join(', ')}): international ab Gold Label, in Europa ab Kategorie A,
      ${nationText(home).inName} ab Kategorie E. Das Programm stammt von World Athletics, sobald der Veranstalter es eingetragen hat.</p>
    <${FilterBar} search=${html`<input type="search" placeholder="Name oder Ort" value=${term} onInput=${set('term', setTerm)} />`} count=${[kind, mon, disc].filter(Boolean).length}
      onReset=${() => { set('kind', setKind)(pick('')); set('month', setMonth)(pick('')); setDisc(''); }}
      chips=${[['', 'Alle Regionen'], ['top', 'Höchste Kategorien'], ['int', 'International'], ['de', nationText(home).name]]
        .map(([k, l]) => ({ key: k || 'all', label: l, on: area === k, onClick: () => set('area', setArea)(pick(k)) }))}>
      <select value=${kind} onChange=${set('kind', setKind)} aria-label="Art">
        <option value="">Alle Arten</option>
        ${Object.entries(KIND_LABEL).map(([k, l]) => html`<option value=${k}>${l}</option>`)}
      </select>
      <select value=${mon} onChange=${set('month', setMonth)} aria-label="Monat">
        <option value="">Alle Monate</option>
        ${monthKeys.map((k) => html`<option value=${k}>${MONTHS[+k.slice(5, 7) - 1]} ${k.slice(0, 4)}</option>`)}
      </select>
      <${GroupFilter} league=${c?.league} value=${disc} onChange=${setDisc} />
    <//>
    ${disc && html`<p class="muted small">Nur Wettkämpfe, deren Programm diese Disziplin enthält.</p>`}
    ${list.length === 0 ? html`<p class="muted">Keine Wettkämpfe gefunden.</p>` : months.map((m) => html`
      <h3 class="cal-month" key=${m.key}>${MONTHS[+m.key.slice(5, 7) - 1]} ${m.key.slice(0, 4)}</h3>
      <ul class="list race-list">${m.items.map((e) => html`<li key=${e.id} class=${e.country === home ? 'cal-de' : ''}>
        <div class="cal-item">
          <span class="cal-text"><span class="race-date">${when(e)}</span>
          <span class="race-name"><strong>${e.name}</strong>
            <small>${[e.country && `${flag(nationCode(e.country))} ${(e.venue || '').replace(/\s*\([A-Z]{3}\)\s*$/, '')}`,
              (e.kinds || []).map((k) => KIND_LABEL[k]).join(', ')].filter(Boolean).join(' · ')}</small>
            ${(e.events || []).length > 0 && html`<small class="cal-events">${e.events.map((u) =>
              html`<span class="cal-unit">${['M', 'W'].includes(u.gender) ? html`<${SexBadge} g=${u.gender} />` : u.gender} ${u.events.join(', ')}</span>`)}</small>`}
            ${e.competition_group && html`<small class="muted">${e.competition_group}</small>`}</span></span>
          <${CatBadge} cat=${e.category} />
        </div></li>`)}</ul>`)}
  </section>`;
}
