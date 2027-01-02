// Spielregeln – allgemeine Regeln plus die Einstellungen der aktuellen Liga
import { html } from '../vendor/preact-htm.js';
import { draftCosts, fmtDate, q, sb, useLoad } from '../lib.js';
import { AREA_GROUPS, AREAS, nationText, discLabel, GENDER_LABEL, GROUP_LABEL, groupArea, leagueAreas, leagueSlots, positionGroups, RUN_GROUPS, slotLabel } from './lib.js';

const DRAFT = {
  live: 'Live-Auktion',
  blind: 'Blind-Auktion (verdeckte Gebote)',
  snake: 'Snake-Draft',
  offline: 'Offline-Draft (Kader trägt der Admin ein)',
};

const fmtNum = (n) => Number(n).toLocaleString('de-DE');
// Disziplinfaktoren aus der Datenbank, zusammengefasst je Faktor (nur Bereiche der Liga, ohne Staffeln und Faktor 1):
// z. B. ×1,6 → „10.000 m, 10 km Straße, Cross, Berglauf“
const family = (name) => (/^Cross/.test(name) ? 'Cross' : /Mountain|Vertical/.test(name) ? 'Berglauf'
  : discLabel(name).replace(' (Halle)', ''));
function factorRows(disciplines, areas) {
  const by = new Map();
  for (const d of disciplines) {
    const f = Number(d.factor);
    if (!f || f === 1 || /Relay|Medley/.test(d.name) || !areas.includes(groupArea(d.event_group))) continue;
    if (!by.has(f)) by.set(f, []);
    const fam = family(d.name);
    if (!by.get(f).includes(fam)) by.get(f).push(fam);
  }
  return [...by.entries()].sort((a, b) => a[0] - b[0]);
}

export function Rules({ c }) {
  const l = c.league;
  const nt = nationText(l.nation);
  const cfg = useLoad(() => q(sb.from('scoring_config').select('*').eq('id', 1)).then((r) => r[0]), []).data;
  const disciplines = useLoad(() => q(sb.from('disciplines').select('name,factor,event_group')), []).data || [];
  const mf = Number(disciplines.find((d) => d.name === 'Marathon')?.factor || 1);
  // Spieljahr: ab 1. November das Folgejahr (wie game_year() in der Datenbank)
  const gy = cfg?.game_year || new Date().getFullYear() + (new Date().getMonth() >= 10 ? 1 : 0);
  const two = l.transfer_mode === 'waiver_free';
  const lineup = l.scoring_mode === 'lineup';
  const slots = leagueSlots(l);
  const areas = leagueAreas(l);
  const runOnly = areas.length === 1 && areas[0] === 'Lauf';
  const areaText = runOnly ? 'nur Lauf (ab 800 m)' : areas.length === AREAS.length ? 'alle Disziplinen' : areas.join(', ');
  const thr = cfg ? cfg.perf_threshold : 1000;
  const auction = ['live', 'blind'].includes(l.draft_mode);
  const row = (k, v) => html`<tr><td>${k}</td><td>${v}</td></tr>`;
  const groups = l.lineup_groups || RUN_GROUPS;
  // Schwerpunkt-Gruppen der Liga ohne eigene Position (z. B. Gehen): nur auf Wildcards
  const covered = new Set(groups.flatMap((g) => positionGroups(g)));
  const wildOnly = AREAS.filter((a) => areas.includes(a)).flatMap((a) => AREA_GROUPS[a]).filter((g) => !covered.has(g)).map((g) => GROUP_LABEL[g] || g);

  return html`<div class="stack rules">
    <section class="card">
      <h2>So funktioniert Athletics Fantasy</h2>
      <ol class="rule-steps">
        <li><strong>Team draften:</strong> ${l.roster_size} ${nt.adj} ${runOnly ? 'Läuferinnen und Läufer' : 'Leichtathletinnen und Leichtathleten'} pro Manager.</li>
        ${lineup ? html`<li><strong>Aufstellen:</strong> vor jedem Spieltag ${slots.length} Positionen besetzen.</li>` : html`<li><strong>Alle zählen:</strong> jeder Athlet im Kader punktet.</li>`}
        <li><strong>Punkte sammeln:</strong> für Leistung (WA-Punkte) und Platzierung jedes Ergebnisses.</li>
        <li><strong>Kader verbessern:</strong> per Wechsel-Antrag und Tausch. Am Saisonende gewinnt, wer die meisten Punkte hat.</li>
      </ol>
    </section>

    <section class="card">
      <h3>Diese Liga</h3>
      <table class="tbl rule-tbl"><tbody>
        ${row('Wertung', GENDER_LABEL[l.gender])}
        ${row('Disziplinen', areaText)}
        ${row('Saison', `${fmtDate(l.season_start)} – ${fmtDate(l.season_end)}`)}
        ${row('Mitspieler', `${c.managers.length} von max. ${l.max_managers}`)}
        ${row('Kader', `${l.roster_size} Athleten`)}
        ${row('Modus', lineup ? `Aufstellung, ${slots.length} Positionen` : 'Gesamtkader zählt')}
        ${lineup && row('Positionen', slots.map(slotLabel).join(', '))}
        ${row('Draft', DRAFT[l.draft_mode] + (auction ? ` · ${l.draft_order === 'ranking' ? 'nach WA-Punkten' : 'reihum nominieren'}` : ''))}
        ${l.draft_mode !== 'offline' && row(l.draft_mode === 'snake' ? 'Zeit pro Pick' : l.draft_mode === 'blind' ? 'Zeit pro Athlet' : 'Zeit pro Gebot', `${l.bid_seconds} Sekunden`)}
        ${draftCosts(l) ? row('Budget', `${l.budget} Punkte pro Manager`) : l.waiver_mode === 'faab' && row('FAAB-Budget', `${l.budget} Punkte für Wechsel-Gebote`)}
        ${row('Transfers', two ? 'ab dem 2. Spieltag Wechsel-Runde, dann freie Phase' : 'ab dem 2. Spieltag nur Wechsel-Runde')}
        ${row('Wechsel', l.waiver_mode === 'faab' ? 'FAAB (verdeckt bieten)' : 'Priorität (Letzter zuerst)')}
        ${l.keeper_count > 0 && row('Keeper', `bis ${l.keeper_count}, Preis Vorjahr + ${l.keeper_surcharge}`)}
      </tbody></table>
    </section>

    <details class="card rule-sec" open=${['setup', 'drafting'].includes(l.status)}>
      <summary><h3>Draft: ${DRAFT[l.draft_mode]}</h3></summary>
      <ul>
        ${l.draft_mode === 'snake' ? html`
          <li>Reihum je ein Athlet, jede Runde in umgekehrter Reihenfolge (1–2–3, 3–2–1). Startreihenfolge wird ausgelost.</li>
          <li>${l.bid_seconds} Sekunden pro Pick – sonst wird der oberste noch freie Athlet deiner Vormerkliste gewählt${l.scoring_mode === 'lineup' ? ', mit dem deine Aufstellung noch voll besetzbar bleibt' : ''}, ohne Liste automatisch ${l.scoring_mode === 'lineup' ? 'der beste freie Athlet, der eine offene Position deiner Aufstellung füllt (Wildcard zählt mit)' : 'der beste freie Athlet'}.</li>
          <li>Athleten kosten nichts${l.waiver_mode === 'faab' ? `; die ${l.budget} Punkte bleiben für FAAB-Wechsel` : ''}.</li>`
        : l.draft_mode === 'live' ? html`
          <li><strong>${l.budget} Budgetpunkte</strong> pro Manager. Athleten kommen ${l.draft_order === 'ranking' ? 'nach WA-Punkten' : 'reihum nominiert'} unter den Hammer.</li>
          <li>Jedes Gebot +1 oder mehr, die Uhr springt auf ${l.bid_seconds} Sekunden zurück. Läuft sie ab, gewinnt das Höchstgebot.</li>
          <li>Bietet niemand, ist der Athlet danach frei. Am Ende füllen alle reihum für je 1 Punkt auf.</li>`
        : l.draft_mode === 'blind' ? html`
          <li><strong>${l.budget} Budgetpunkte</strong> pro Manager. Athleten kommen ${l.draft_order === 'ranking' ? 'nach WA-Punkten' : 'reihum nominiert'} an die Reihe.</li>
          <li>Pro Athlet ${l.bid_seconds} Sekunden für ein <strong>verdecktes Gebot</strong>; das höchste gewinnt zu genau diesem Preis.</li>
          <li>Gleichstand: Stechen in Schritten von 1, bis keiner mehr erhöht.</li>
          <li>Bietet niemand, ist der Athlet danach frei.</li>`
        : html`<li>Offline – der Admin trägt die Kader samt Preisen ein.</li>`}
        ${auction && html`<li>Höchstgebot = Restbudget − (offene Plätze − 1), damit jeder Kader voll wird.</li>`}
        ${l.draft_mode !== 'offline' && html`<li>Die Uhr läuft weiter, auch wenn gerade niemand die App geöffnet hat.</li>`}
        <li>Mit Draft-Termin startet der Draft automatisch${l.draft_mode !== 'offline' ? '; wer dran ist, bekommt eine Push-Nachricht' : ''}. Den Termin erfahren alle per Mitteilung.</li>
        <li>Fristen liegen nie vor dem Draft: Wechsel-Runde und Stichtag rücken bei Bedarf automatisch nach – frühestens einen Tag nach dem Draft.</li>
        <li>Bis zum ersten Stichtag kann der Admin auch nach dem Draft Positionen, Wildcards und Kadergröße ändern; gesetzte Aufstellungen werden dann zurückgesetzt.</li>
        <li>Der Admin kann den Draft zurücksetzen, solange noch kein Stichtag vorbei ist – dann beginnt er von vorn.</li>
      </ul>
    </details>

    <details class="card rule-sec">
      <summary><h3>Athleten und Aufstellung</h3></summary>
      <ul>
        <li><strong>Wer ist dabei:</strong> ${nt.people} mit mindestens ${cfg ? cfg.pool_threshold : 975} WA-Punkten in der ${nt.adj}n Topliste (dieses oder letztes Jahr).
          Wer für ein anderes Land startet, fällt raus.</li>
        <li><strong>Diese Liga:</strong> ${areas.length === AREAS.length ? 'Athleten aller Disziplinen' : `nur Athleten mit Schwerpunkt in ${areaText}`}${l.gender !== 'mixed' ? `, nur ${GENDER_LABEL[l.gender]}` : ''}.
          Es zählen <strong>alle</strong> ihre Ergebnisse, auch in anderen Disziplinen${runOnly ? ' (z. B. die 400 m eines 800-m-Läufers)' : ''}.</li>
      </ul>
      ${lineup ? html`<h4 class="rule-sub">Positionen (${slots.length})</h4>
        <table class="tbl rule-tbl"><tbody>
          ${groups.map((g) => html`<tr key=${g}><td>${GROUP_LABEL[g] || g}${l.lineup_mode === 'mf' ? ' (M + F)' : ''}</td>
            <td>${positionGroups(g).map((x) => GROUP_LABEL[x]).join(' · ')}</td></tr>`)}
          ${l.wildcards > 0 && row(`Wildcard${l.wildcards > 1 ? ` (${l.wildcards}×)` : ''}`, `jede Disziplin der Liga${wildOnly.length ? `, auch ${wildOnly.join(', ')}` : ''}`)}
        </tbody></table>
        <ul>
          <li>Wer auf welche Position darf, entscheidet die Schwerpunkt-Disziplin des Athleten (siehe unten).
            ${wildOnly.length ? `${wildOnly.join(', ')} ${wildOnly.length > 1 ? 'haben' : 'hat'} keine eigene Position, nur Wildcards.` : ''}</li>
          <li>Änderbar bis zum Stichtag, dann fest. Ohne Änderung gilt die Aufstellung vom vorigen Spieltag (beim ersten: automatisch die besten passenden). Ein neuer Athlet übernimmt die Position des abgegebenen, wenn er passt; sonst rückt dort der beste passende übrige Athlet nach. Bewusst leer gelassene Positionen bleiben leer. Die Aufstellungen der anderen siehst du erst ab dem Stichtag.</li>
        </ul>` : html`<h4 class="rule-sub">Disziplinen</h4><table class="tbl rule-tbl"><tbody>
        ${AREAS.filter((a) => areas.includes(a)).map((a) => html`<tr key=${a}><td>${a}</td><td>${AREA_GROUPS[a].map((g) => GROUP_LABEL[g]).join(' · ')}</td></tr>`)}
      </tbody></table>`}
      <h4 class="rule-sub">Schwerpunkt-Disziplin</h4>
      <ul>
        <li>Disziplin mit den meisten Punkten ${gy - 1} ohne PB- und Rekord-Bonus (gilt die ganze Saison ${gy}). Verwandtes zählt mit: Meile → 1500 m, 3000 m → 5000 m,
          Halbmarathon → Marathon, 60 m → 100 m${areas.includes('Lauf') ? '; Cross nach Länge' : ''}.</li>
        <li>Ohne Punkte: beste Leistung; ganz Neue: erste Leistung ab ${cfg?.new_group_threshold ?? 975} WA-Punkten.</li>
      </ul>
      <h4 class="rule-sub">Ränge in den Listen</h4>
      <table class="tbl rule-tbl"><tbody>
        ${row('1. Name', `Rang unter den Athleten dieser Liga: nach Punkten ${gy - 1} ohne PB- und Rekord-Bonus, bei Gleichstand nach bester Leistung. Reihenfolge im Draft.`)}
        ${lineup && row(`#2 ${GROUP_LABEL[groups[0]] || ''}`, `Rang auf dieser Position der Liga${l.lineup_mode === 'mf' ? ', getrennt nach Männern und Frauen' : ''}.`)}
        ${lineup && l.wildcards > 0 && row('nur Wildcard', 'passt auf keine eigene Position, nur auf eine Wildcard.')}
      </tbody></table>
    </details>

    <details class="card rule-sec">
      <summary><h3>Punkte</h3></summary>
      <div class="rule-formula">
        <div><strong>Punkte = (Leistung + Platzierung) × Faktor + Bonus</strong></div>
        <div>Leistung = (WA-Punkte − ${thr}) × ${cfg ? fmtNum(cfg.perf_factor) : '0,1'} <span class="muted">(nur über ${thr})</span></div>
        <div>Platzierung = WA-Platzierungspunkte × ${cfg ? fmtNum(cfg.placing_factor) : '0,2'}</div>
      </div>
      ${cfg && thr === 1000 && html`<p class="muted small">Beispiel: Marathon 2:09:43 (1135 WA-Punkte), keine Platzierungspunkte:
        135 × ${fmtNum(cfg.perf_factor)} × ${fmtNum(mf)} = <strong>${fmtNum(Math.round(135 * cfg.perf_factor * mf * 100) / 100)}</strong>.</p>`}
      <h4 class="rule-sub">Faktoren</h4>
      <p class="muted small">Höher, wo es nur wenige Wettkämpfe im Jahr gibt. Alles andere × 1.</p>
      <table class="tbl rule-tbl"><tbody>
        ${factorRows(disciplines, areas).map(([f, names]) => html`<tr key=${f}><td class="num">× ${fmtNum(f)}</td><td>${names.join(' · ')}</td></tr>`)}
      </tbody></table>
      <h4 class="rule-sub">Bonus</h4>
      <table class="tbl rule-tbl"><tbody>
        ${row(`+ ${cfg?.pb_points ?? 10}`, 'Persönliche Bestleistung („=PB“ halb)')}
        ${row(`+ ${cfg?.record_dr ?? 50} / ${cfg?.record_er ?? 100} / ${cfg?.record_wr ?? 200}`, `${nt.record} (${nt.rec}) / Europa- / Weltrekord (eingestellt halb, nur der höchste)`)}
      </tbody></table>
      <p class="muted small">Bestleistung: besser als alles davor (auch vor 2025 und frühere Runden desselben Wettkampfs; Halle, Bahn, Straße getrennt), ab ${thr} WA-Punkten, nicht beim ersten Start.
        Rekorde erkennt die App täglich an den Listen von World Athletics.</p>
      <h4 class="rule-sub">Platzierung</h4>
      <ul>
        <li>Nach Kategorie und Platz (World-Ranking-Regeln 2026): OW Olympia/WM · DF DL-Finale · GW Hallen-WM, Diamond League · GL EM · dann A–F.</li>
        <li>Vorläufe und Halbfinals nur bei OW, DF, GW, GL – und nur die letzte Runde vor dem Finale.</li>
      </ul>
      <h4 class="rule-sub">Sonderfälle</h4>
      <table class="tbl rule-tbl"><tbody>
        ${row('Mehrere Runden', 'Leistung und Platzierung nur der besten Runde; Bonus in jeder Runde.')}
        ${row('Finale in Läufen', 'Platz über alle Läufe, wie ein Finale.')}
        ${row('Meisterschaft im offenen Rennen', 'der bessere Wert aus Rennplatz und Meisterschaftsplatz (🏆 = Titel).')}
        ${areas.includes('Mehrkampf') && row('Mehrkampf-Einzeldisziplin', `Leistung ab ${thr} WA-Punkten und Bonus, keine Platzierung (die zählt im Gesamtergebnis).`)}
        ${row('Staffel', 'Leistung und Platzierung wie die Einzelstrecke, davon ¼ (4er) bzw. ⅓ (3er); kein Bestleistungs-Bonus.')}
        ${row('Zwischenzeit', 'nur Bestleistungs- und Rekord-Bonus.')}
        ${row('Rückenwind über 2,0 m/s', 'Platz zählt; Leistung aus dem besseren WA-Wert (WA rechnet den Wind ein) und der besten gültigen Leistung; Bestleistungs- und Rekord-Bonus nur für gültige Leistungen.')}
        ${areas.includes('Lauf') && row('Straßenlauf mit krummer Distanz', 'Platzierung und Faktor wie die nächstkürzere Standarddistanz (z. B. 7,6 km wie 5 km Straße).')}
        ${areas.includes('Lauf') && row('Cross', `fester Wert je Platz und Kategorie (z. B. GL-Sieg 1200) statt WA-Punkten, × ${cfg ? fmtNum(cfg.cross_factor) : '0,1'} × Länge (bis 3 km 1 · 6 km 1,5 · 12 km 2 · länger 2,5; ohne Angabe Kurzstrecke 1, sonst 2).`)}
      </tbody></table>
      <p class="muted small">Punkte zählen nur, solange der Athlet in deinem Kader${lineup ? ' und aufgestellt' : ''} ist. Korrekturen von World Athletics werden übernommen, bis der Spieltag eingefroren ist.</p>
    </details>

    <details class="card rule-sec">
      <summary><h3>Spieltage, Wechsel und Tausch</h3></summary>
      <h4 class="rule-sub">Ablauf vor jedem Spieltag</h4>
      <table class="tbl rule-tbl"><tbody>
        ${row('Erster Spieltag', 'Keine Wechsel-Runde: gleich nach dem Draft freie Athleten sofort holen und abgeben – wer zuerst kommt.')}
        ${two ? html`
          ${row('Wechsel-Runde', 'bis eine Woche vor Spieltagstart (bei kurzen Spieltagen bis zur Hälfte des vorigen), dann Auswertung.')}
          ${row('Freie Phase', 'danach bis zum Stichtag: freie Athleten sofort holen und abgeben – wer zuerst kommt.')}
          ${row('Stichtag', `Ende des Vortags: Kader${lineup ? ' und Aufstellung' : ''} fest.`)}`
        : html`
          ${row('Wechsel', 'Anträge vom vorigen bis zum eigenen Stichtag.')}
          ${row('Stichtag', `Vortag 20 Uhr: Wechsel ausgeführt, Kader${lineup ? ' und Aufstellung' : ''} fest.`)}`}
        ${row('Spieltag', 'Wechsel gelten erst ab dem nächsten Spieltag. Punkte zwischen zwei Spieltagen verfallen.')}
        ${row('Danach', '7 Tage nach Ende eingefroren; bis dahin werden Korrekturen übernommen.')}
      </tbody></table>
      <h4 class="rule-sub">Wechsel</h4>
      <ul>
        <li>Freien Athleten wählen und einen eigenen abgeben (Kader bleibt voll); mehrere Anträge in Wunschreihenfolge.</li>
        <li>Geht auch direkt im Athletenprofil: freie Athleten beantragen bzw. in der freien Phase holen, Athleten anderer Teams zum Tausch vorschlagen.</li>
        <li>${l.waiver_mode === 'faab'
          ? 'FAAB: verdeckt mit dem Restbudget bieten; Höchstgebot gewinnt, bei Gleichstand der schlechter Platzierte.'
          : 'Priorität: Tabellenletzter zuerst; reihum je ein Athlet, dann wieder von vorn, solange Anträge gültig sind; vor dem ersten Spieltag umgekehrte Draft-Reihenfolge.'}</li>
        <li>Wird ein Antrag durch eine andere Änderung unmöglich (Wunsch-Athlet vergeben, abzugebender Athlet weg), endet er sofort – mit Push-Nachricht.</li>
        ${lineup ? html`<li>Bleibt nach einem Wechsel oder Tausch eine Position der Aufstellung unbesetzbar, zeigt die App einen Hinweis. Möglich ist es trotzdem – die Position bringt dann keine Punkte.</li>` : ''}
        <li>${two ? 'In der Wechsel-Runde Abgegebene sind ab der freien Phase wieder frei, in der freien Phase Abgegebene sofort.' : 'Abgegebene sind bis zum nächsten Stichtag gesperrt.'}</li>
        <li>Gesperrte oder zurückgetretene Athleten (vom Admin markiert, mit Grund und Quelle im Profil) sind sofort ersetzbar; der Ersatz punktet ab sofort${lineup ? ' (aufgestellt ab dem nächsten Spieltag)' : ''}.</li>
      </ul>
      <h4 class="rule-sub">Tausch</h4>
      <ul>
        <li>Beide stimmen zu – dann wird sofort getauscht; die neuen Besitzer bekommen die Punkte ab dem nächsten Spieltag. Andere offene Angebote mit denselben Athleten sind damit hinfällig.</li>
        <li>Ist ein Angebot nicht mehr möglich (z. B. ein Athlet daraus ist anderweitig weg), endet es sofort – beide bekommen eine Push-Nachricht. Unbeantwortete Angebote verfallen nach 14 Tagen.</li>
        <li>Der Admin kann einen Tausch 24 Stunden lang rückgängig machen (Veto), längstens bis zum Stichtag.</li>
        <li>Ungleich möglich (1 gegen 2): Wer mehr bekommt, nennt schon beim Angebot bzw. bei der Annahme, wen er dafür entlassen würde – entlassen wird nur, wenn der Kader sonst zu groß wäre; geht das nicht mehr, platzt der Tausch. Wer weniger bekommt, füllt per Wechsel-Antrag auf.</li>
      </ul>
      <h4 class="rule-sub">Tabelle und Nachrichten</h4>
      <ul>
        ${l.table_mode === 'duel'
          ? html`<li>Duelle je Spieltag: Jedes Team tritt reihum gegen ein anderes an (jeder gegen jeden, bei ungerader Zahl hat einer spielfrei). Mehr Punkte am Spieltag = Sieg (1 Punkt), weniger = Niederlage (0). Bei Gleichstand entscheidet das beste Einzelergebnis: wer am Spieltag die meisten Punkte mit einem Einzelnen geholt hat, dann mit dem Zweitbesten usw.; ist auch das gleich (z. B. 0:0), bekommt keiner einen Punkt. Das Ergebnis kommt nach jedem Spieltag per Push, die Wochen-Zusammenfassung nennt den nächsten Gegner.</li>
            <li>Tabelle nach Siegen; Gleichstand: mehr Gesamtpunkte, dann mehr Spieltagssiege.</li>`
          : html`<li>Gleichstand: mehr Spieltagssiege, dann bester Einzelspieltag${draftCosts(l) ? ', dann weniger Budget ausgegeben' : ''}. Ganz gleich (z. B. vor dem ersten Ergebnis): gleicher Platz.</li>`}
        <li>Push: jedes neue Ergebnis eines Athleten aus deinem Kader (mit Leistung, Platz, Punkten und ob sie zählen; Rekord oder persönliche Bestleistung steht gleich in der Überschrift), Wochen-Zusammenfassung (montags 9 Uhr), Erinnerung 24 Stunden vor Wechsel-Runde und Stichtag, Wechsel-Ergebnisse und alles rund um Tausche.</li>
      </ul>
    </details>

    <details class="card rule-sec">
      <summary><h3>Daten</h3></summary>
      <p class="muted small">Alles von World Athletics (${nt.adj} Toplisten und Ergebnislisten), Ergebnisse ab 2025.</p>
      <table class="tbl rule-tbl"><tbody>
        ${row('Ergebnisse', 'für Athleten in einem Kader stündlich 8–23 Uhr, für alle übrigen spätestens nach wenigen Tagen. Bis 5 Tage nach einem Wettkampf wird stündlich seine Ergebnisliste geprüft und fehlende Ergebnisse werden sofort nachgeladen (kleine Wettkämpfe veröffentlicht World Athletics manchmal erst Tage später).')}
        ${row('Kontrolle', 'nachts alle Kader-Athleten komplett, die übrigen wöchentlich – Korrekturen werden übernommen.')}
        ${row('Athletenpool', 'täglich 6 Uhr, danach Bestleistungen und Rekorde.')}
        ${row('Kalender', `täglich 6 Uhr: weltweit ab Gold Label, Europa ab A, ${nt.inName} ab E.`)}
        ${row('„Punkte 2026“', 'alle Wettkämpfe vom 1.1. bis 31.12.2026.')}
      </tbody></table>
      <h4 class="rule-sub">Was der Admin kann</h4>
      <ul>
        <li><strong>Athleten hinzufügen</strong> (z. B. unter der Pool-Grenze) – sie bleiben dauerhaft im Pool.</li>
        <li><strong>Nachtragen</strong>, was World Athletics nicht führt (z. B. RaceResult-Läufe, Staffeln 3 × 800 m): mit Zeit, Land, Kategorie und Quelle.
          Staffeln werden je Läufer über die Teilstrecke gewertet (Endzeit ÷ Läufer). Taucht das Ergebnis später bei WA auf, gilt WA.</li>
        <li><strong>Punkte korrigieren</strong> – jede Korrektur wird protokolliert.</li>
      </ul>
    </details>
  </div>`;
}
