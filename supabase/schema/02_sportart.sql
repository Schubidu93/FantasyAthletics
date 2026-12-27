-- =====================================================================
-- Sportart Leichtathletik: alles, worin sich die Datenbank von UCI Fantasy unterscheidet
-- (Begriffe in Meldungen, Punkteformat, Pool, Disziplingruppen, Positionen). Die übrigen
-- Dateien sind in beiden Apps gleich und nutzen nur diese Funktionen.
-- =====================================================================

-- Begriffe in Meldungen – wie SPORT in web/sport/config.js
create or replace function _word(p_key text) returns text
language sql immutable as $$
  select case p_key when 'one' then 'Athlet' when 'oneAcc' then 'Athleten' when 'many' then 'Athleten'
                    when 'manyDat' then 'Athleten' when 'team' then 'Team' when 'teamGen' then 'Teams'
                    when 'pool' then 'im Athletenpool' when 'importHint' then 'Workflow "Athletenpool laden"'
                    when 'emoji' then '🏃' when 'waiver' then 'Wechsel' end;
$$;

-- Punkte in Nachrichten wie in der App: zwei Nachkommastellen mit Komma (z. B. 30,00)
create or replace function _fmt_pts(p numeric) returns text
language sql immutable as $$ select replace(to_char(round(coalesce(p, 0), 2), 'FM999999990.00'), '.', ',') $$;

-- App: GitHub-Repository (Zeitplaner startet dort die Abläufe), Kurzname (Zeitplan, Kennung), längste Pause des Datenabrufs in Stunden
create or replace function _app(p_key text) returns text
language sql immutable as $$
  select case p_key when 'repo' then 'Schubidu93/FantasyAthletics' when 'slug' then 'fantasy-athletics'
                    when 'sync_hours' then '8' end;   -- Datenabruf stündlich 8–23 und 3 Uhr
$$;

-- Nachkommastellen der Punkte (Anzeige, Draft-Prognose)
create or replace function _pts_digits() returns int language sql immutable as $$ select 2 $$;

-- Prognose im Draft-Report: nur Leistungs- und Platzierungspunkte – Bestleistung und Rekord lassen sich nicht wiederholen
create or replace function _projection_points(r results) returns numeric
language sql immutable as $$ select r.points - r.pb_points - r.record_points $$;

-- Datenabruf zur vollen Stunde (deutsche Zeit), aufgerufen vom Zeitplaner (alle 15 Minuten, h = Stunde, m = Minute)
drop function if exists _sport_tick(int);
create or replace function _sport_tick(h int, m int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if m >= 15 then return; end if;
  if h = 6 then perform dispatch_workflow('import-athletes.yml'); end if;          -- Athletenpool aus den DE-Toplisten
  -- Ergebnisse: stündlich Kader-Athleten und die am längsten nicht geprüften, nachts neue Athleten, Kader und ein Siebtel des Pools
  if h between 8 and 23 then perform dispatch_workflow('import-results.yml', '{"modus": "neu"}'); end if;
  if h = 3 then perform dispatch_workflow('import-results.yml', '{"modus": "nacht"}'); end if;
end $$;

-- Leistung als Zahl: Zeiten in Sekunden ("2:04:45" → 7485), Weiten/Höhen/Punkte als Zahl ("8.29" → 8.29)
create or replace function mark_seconds(p text) returns numeric
language plpgsql immutable as $$
declare v text := replace(regexp_replace(coalesce(p, ''), '[^0-9:.,]', '', 'g'), ',', '.'); parts text[]; t numeric := 0; x text;
begin
  if v !~ '^\d+(:\d{1,2})*(\.\d+)?$' then return null; end if;
  parts := string_to_array(v, ':');
  if cardinality(parts) > 3 then return null; end if;
  foreach x in array parts loop t := t * 60 + x::numeric; end loop;
  return t;
end $$;

-- Vergleichswert einer Leistung: kleiner = besser (Zeiten direkt; Sprung, Wurf und Mehrkampf: mehr ist besser)
create or replace function _mark_cost(p_higher_better boolean, p_mark text) returns numeric
language sql immutable as $$
  select case when coalesce(p_higher_better, false) then -mark_seconds(p_mark) else mark_seconds(p_mark) end;
$$;
create or replace function _mark_cost(p_discipline text, p_mark text) returns numeric
language sql stable as $$
  select _mark_cost((select higher_better from disciplines where name = p_discipline), p_mark);
$$;

-- Bereich einer Disziplingruppe (Schwerpunkt-Disziplin eines Athleten):
--   Lauf: 800, 1500, 5000, 10000, Marathon, Hindernis · Sprint: 100, 200, 400 · Hürden: Kurzhürden, Langhürden
--   Sprung: Hochsprung, Stabhochsprung, Weitsprung, Dreisprung · Wurf: Kugel, Diskus, Hammer, Speer · Mehrkampf · Gehen
create or replace function _group_area(p_group text) returns text
language sql immutable as $$
  select case when p_group in ('800', '1500', '5000', '10000', 'Marathon', 'Hindernis') then 'Lauf'
              when p_group in ('100', '200', '400') then 'Sprint'
              when p_group in ('Kurzhürden', 'Langhürden') then 'Hürden'
              when p_group in ('Hochsprung', 'Stabhochsprung', 'Weitsprung', 'Dreisprung') then 'Sprung'
              when p_group in ('Kugel', 'Diskus', 'Hammer', 'Speer') then 'Wurf'
              when p_group in ('Mehrkampf', 'Gehen') then p_group end;
$$;

-- Positionen der Aufstellung → erlaubte Disziplingruppen. Neben den Gruppen selbst fassen Blöcke mehrere zusammen:
-- „Mittel“ (800/1500), „Lang“ (5000/10.000/Hindernis) und je Bereich Sprint, Hürden, Sprung, Wurf (alle Gruppen des Bereichs).
create or replace function _position_groups(p_position text) returns text[]
language sql immutable as $$
  select case p_position when 'Mittel' then array['800', '1500'] when 'Lang' then array['5000', '10000', 'Hindernis']
              when 'Sprint' then array['100', '200', '400'] when 'Hürden' then array['Kurzhürden', 'Langhürden']
              when 'Sprung' then array['Hochsprung', 'Stabhochsprung', 'Weitsprung', 'Dreisprung']
              when 'Wurf' then array['Kugel', 'Diskus', 'Hammer', 'Speer']
              else array[p_position] end;
$$;

-- Darf der Athlet in dieser Liga geholt werden (Draft, Waiver, freie Phase)? Im Athletenpool und in einem Bereich
-- der Liga (ohne bekannte Gruppe: überall)
drop function if exists _selectable(int);
create or replace function _eligible(l leagues, a athletes) returns boolean
language sql stable as $$
  select a.pool_rank is not null
     and coalesce(a.nation, 'GER') = l.nation
     and coalesce(_group_area(coalesce(a.group_override, a.event_group)) = any (l.areas), true);
$$;

-- Disziplingruppe (Schwerpunkt-Disziplin) eines Athleten, siehe _group_area
create or replace function athlete_group(p_slug text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(group_override, event_group) from athletes where id = p_slug;
$$;

-- Positionen der Aufstellung, z. B. {800,1500,…,WC1,WC2} oder im Mixed-Modus "je Disziplin m+w"
-- {800:M,800:W,1500:M,…,WC1,WC2}
create or replace function league_slots(p_groups text[], p_mode text, p_wildcards int) returns text[]
language sql immutable as $$
  select coalesce(array_agg(x order by o), '{}') from (
    select g || case when p_mode = 'mf' then sfx else '' end x, gi * 10 + si o
      from unnest(p_groups) with ordinality a(g, gi)
      cross join (values (':M', 1), (':W', 2)) b(sfx, si)
     where p_mode = 'mf' or si = 1
    union all
    select 'WC' || n, 100000 + n from generate_series(1, greatest(coalesce(p_wildcards, 0), 0)) n
  ) t;
$$;

create or replace function league_slots(p_league uuid) returns text[]
language sql stable security definer set search_path = public as $$
  select league_slots(lineup_groups, lineup_mode, wildcards) from leagues where id = p_league;
$$;

-- Darf der Athlet auf diese Position? Gruppe muss zur Position passen (außer Wildcard), bei ":M"/":W" auch das Geschlecht.
create or replace function _slot_ok(p_slot text, p_rider text) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when split_part(p_slot, ':', 2) = 'M' and r.gender <> 'men' then false
    when split_part(p_slot, ':', 2) = 'W' and r.gender <> 'women' then false
    when p_slot like 'WC%' then true
    else coalesce(r.group_override, r.event_group) = any (_position_groups(split_part(p_slot, ':', 1))) end
  from athletes r where r.id = p_rider;
$$;

-- Sprache der Liga für Nachrichten der Datenbank (wie SPORT.uiLang in der App): niederländische Ligen auf Niederländisch
create or replace function _league_lang(p_league uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when nation = 'NED' then 'nl' else 'de' end from leagues where id = p_league;
$$;

-- Höhepunkt eines gewerteten Ergebnisses für die Sofort-Nachricht (notify_new_points): Rekord (WR/ER/DR, nicht eingestellt)
-- oder echte persönliche Bestleistung (voller PB-Bonus, nicht „=PB“); sonst null
create or replace function _point_highlight(p_athlete text, p_competition text, p_label text) returns text
language sql stable security definer set search_path = public as $$
  select case when w.record in ('WR', 'ER', 'DR') then w.record
              when r.pb_points > 0 and r.pb_points >= (select pb_points from scoring_config where id = 1) then 'PB' end
    from results r left join wa_results w on w.id = r.wa_result_id
   where r.athlete_id = p_athlete and r.competition_id = p_competition and r.label = p_label;
$$;

-- Kurzfassung eines Ergebnisses für die Push-Nachricht (bester Lauf des Wettkampfs): Leistung und Platz, z. B. „1:44.90 · Platz 2“
create or replace function _result_text(p_athlete text, p_competition text, p_league uuid) returns text
language sql stable security definer set search_path = public as $$
  select concat_ws(' · ', nullif(w.mark, ''), case when w.place > 0 then
           case when _league_lang(p_league) = 'nl' then 'plaats ' else 'Platz ' end || w.place end)
    from results r join wa_results w on w.id = r.wa_result_id
   where r.athlete_id = p_athlete and r.competition_id = p_competition
   order by r.points desc, w.place nulls last limit 1;
$$;

-- Überschrift dazu in der Sprache der Liga; DR = Rekord des Landes der Liga
create or replace function _highlight_title(p_kind text, p_league uuid) returns text
language sql stable security definer set search_path = public as $$
  select case p_kind
    when 'WR' then case when nl then 'Wereldrecord!' else 'Weltrekord!' end
    when 'ER' then case when nl then 'Europees record!' else 'Europarekord!' end
    when 'DR' then case when nation = 'NED' then case when nl then 'Nederlands record!' else 'Niederländischer Rekord!' end
                        else case when nl then 'Duits record!' else 'Deutscher Rekord!' end end
    when 'PB' then case when nl then 'Persoonlijk record!' else 'Persönliche Bestleistung!' end end
    from (select nation, _league_lang(id) = 'nl' nl from leagues where id = p_league) x;
$$;

-- Snake-Draft, automatischer Pick: welche Positionen der Aufstellung muss der nächste Pick füllen? Der Kader wird wie bei
-- der automatischen Aufstellung auf die festen Positionen verteilt, übrige Athleten belegen Wildcards. null = jeder passt
-- (Wildcard frei, Aufstellung voll – dann Bank – oder Gesamtkader-Wertung), sonst die offenen Positionen.
create or replace function _draft_open_slots(l leagues, p_manager uuid) returns text[]
language plpgsql stable security definer set search_path = public as $$
declare v_slot text; v_used text[] := '{}'; v_pick text; v_open text[] := '{}'; v_wc int := 0; v_rest int;
begin
  if l.scoring_mode <> 'lineup' then return null; end if;
  foreach v_slot in array league_slots(l.id) loop
    if v_slot like 'WC%' then v_wc := v_wc + 1; continue; end if;
    select re.athlete_id into v_pick from roster_entries re
     where re.manager_id = p_manager and re.released_on is null and not (re.athlete_id = any (v_used)) and _slot_ok(v_slot, re.athlete_id)
     order by re.id limit 1;
    if v_pick is null then v_open := v_open || v_slot; else v_used := v_used || v_pick; end if;
  end loop;
  v_rest := (select count(*)::int from roster_entries where manager_id = p_manager and released_on is null) - cardinality(v_used);
  if v_rest < v_wc or cardinality(v_open) = 0 then return null; end if;
  return v_open;
end $$;

-- Bleibt die Aufstellung nach diesem Pick noch vollständig besetzbar? Ja, wenn der Athlet eine offene Position oder eine
-- offene Wildcard füllt oder danach noch genug Picks für alle offenen Positionen bleiben (Vormerkliste bei Zeitablauf)
create or replace function _draft_pick_ok(l leagues, p_manager uuid, p_athlete text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v_slot text; v_used text[] := '{}'; v_pick text; v_open text[] := '{}'; v_wc int := 0; v_n int; v_rest int;
begin
  if l.scoring_mode <> 'lineup' then return true; end if;
  foreach v_slot in array league_slots(l.id) loop
    if v_slot like 'WC%' then v_wc := v_wc + 1; continue; end if;
    select re.athlete_id into v_pick from roster_entries re
     where re.manager_id = p_manager and re.released_on is null and not (re.athlete_id = any (v_used)) and _slot_ok(v_slot, re.athlete_id)
     order by re.id limit 1;
    if v_pick is null then v_open := v_open || v_slot; else v_used := v_used || v_pick; end if;
  end loop;
  select count(*)::int into v_n from roster_entries where manager_id = p_manager and released_on is null;
  v_rest := v_n - cardinality(v_used);
  return exists (select 1 from unnest(v_open) s where _slot_ok(s, p_athlete))
      or v_rest < v_wc
      or cardinality(v_open) + greatest(v_wc - v_rest, 0) < l.roster_size - v_n;
end $$;

-- Füllt der Athlet eine der offenen Positionen (null = jeder passt)?
create or replace function _draft_fits(p_open text[], p_athlete text) returns boolean
language sql stable as $$
  select p_open is null or exists (select 1 from unnest(p_open) s where _slot_ok(s, p_athlete));
$$;

-- Liga-Einstellungen vereinheitlichen: Zahl der Positionen = wertende Athleten
create or replace function _league_defaults() returns trigger
language plpgsql as $$
begin
  if new.gender <> 'mixed' then new.lineup_mode := 'free'; end if;
  new.lineup_groups := coalesce(new.lineup_groups, '{}');
  new.areas := coalesce(new.areas, '{}');
  if cardinality(new.areas) = 0 then raise exception 'Bitte mindestens einen Bereich wählen.'; end if;
  if exists (select 1 from unnest(new.areas) x where x not in ('Lauf', 'Sprint', 'Hürden', 'Sprung', 'Wurf', 'Mehrkampf', 'Gehen')) then
    raise exception 'Unbekannter Bereich.';
  end if;
  -- Jede Position muss zu einem gespielten Bereich gehören
  if exists (select 1 from unnest(new.lineup_groups) p
              where not exists (select 1 from unnest(_position_groups(p)) g where _group_area(g) = any (new.areas))) then
    raise exception 'Jede Position muss zu einem Bereich der Liga gehören.';
  end if;
  if new.scoring_mode = 'lineup' then
    new.lineup_size := cardinality(league_slots(new.lineup_groups, new.lineup_mode, new.wildcards));
    if new.lineup_size = 0 then raise exception 'Die Aufstellung braucht mindestens eine Position.'; end if;
    if new.lineup_size > new.roster_size then
      raise exception 'Der Kader muss mindestens so groß sein wie die Aufstellung (% Positionen).', new.lineup_size;
    end if;
  else
    new.lineup_size := null;
  end if;
  return new;
end $$;
drop trigger if exists leagues_defaults on leagues;
create trigger leagues_defaults before insert or update on leagues for each row execute function _league_defaults();
