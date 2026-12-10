-- =====================================================================
-- Aufstellung
-- =====================================================================

-- Gültige Aufstellung mit Positionen: letzte gesetzte Aufstellung bis zu diesem Spieltag, sonst automatisch: Positionen
-- der Reihe nach mit den teuersten bzw. bestplatzierten passenden Athleten des Kaders besetzen, Wildcards zuletzt.
-- Steht ein gesetzter Athlet nicht mehr im Kader (Tausch, Wechsel, Karriereende), rückt auf seine Position der beste
-- passende übrige Athlet; bewusst leer gelassene Positionen bleiben leer. Maßgeblich ist der Kader am Spieltagstart.
drop function if exists _auto_lineup(uuid, uuid);
create or replace function effective_lineup_slots(p_matchday uuid, p_manager uuid)
returns table (slot text, athlete_id text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare md matchdays; v_src uuid; v_slot text; v_used text[] := '{}'; v_set text[] := '{}'; v_roster text[]; v_pick text;
begin
  select * into md from matchdays where id = p_matchday;
  -- Fremde Aufstellung erst nach dem Stichtag (bzw. ab Spieltagsbeginn) – vorher bleibt sie geheim
  if auth.uid() is not null and now() < md.deadline and md.starts_on > current_date
     and p_manager is distinct from my_manager(md.league_id) then return; end if;
  select lm.id into v_src from matchdays lm
   where lm.league_id = md.league_id and lm.starts_on <= md.starts_on
     and exists (select 1 from lineups x where x.matchday_id = lm.id and x.manager_id = p_manager)
   order by lm.starts_on desc limit 1;
  select coalesce(array_agg(re.athlete_id), '{}') into v_roster from roster_entries re
   where re.manager_id = p_manager and re.acquired_on <= md.starts_on and (re.released_on is null or re.released_on > md.starts_on);
  if v_src is not null then
    select coalesce(array_agg(x.athlete_id), '{}') into v_set from lineups x where x.matchday_id = v_src and x.manager_id = p_manager;
    v_used := array(select unnest(v_set) intersect select unnest(v_roster));   -- gesetzt und noch im Kader
  end if;
  foreach v_slot in array league_slots(md.league_id) loop
    v_pick := null;
    if v_src is not null then
      select x.athlete_id into v_pick from lineups x where x.matchday_id = v_src and x.manager_id = p_manager and x.slot = v_slot;
      if not found then continue; end if;                       -- bewusst leer gelassen
      if v_pick = any (v_roster) then
        slot := v_slot; athlete_id := v_pick; return next; continue;
      end if;
      v_pick := null;                                           -- nicht mehr im Kader: Ersatz suchen
    end if;
    select re.athlete_id into v_pick
      from roster_entries re join athletes r on r.id = re.athlete_id
     where re.manager_id = p_manager and re.athlete_id = any (v_roster)
       and not (re.athlete_id = any (v_used)) and _slot_ok(v_slot, re.athlete_id)
     order by re.price desc, r.pool_rank nulls last, re.id
     limit 1;
    if v_pick is not null then
      v_used := v_used || v_pick;
      slot := v_slot; athlete_id := v_pick;
      return next;
    end if;
  end loop;
end $$;

create or replace function effective_lineup(p_matchday uuid, p_manager uuid) returns setof text
language sql stable security definer set search_path = public as $$
  select e.athlete_id from effective_lineup_slots(p_matchday, p_manager) e;
$$;

-- Aufstellung speichern: p_lineup = {"800": "wa-123", "1500:W": "wa-456", "WC1": null, …}
-- Leere Positionen sind erlaubt (z. B. wenn für eine Gruppe kein Athlet im Kader ist).
drop function if exists set_lineup(uuid, text[]);
create or replace function set_lineup(p_matchday uuid, p_lineup jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare md matchdays; l leagues; v_me uuid; v_slots text[]; e record;
begin
  select * into md from matchdays where id = p_matchday;
  if not found then raise exception 'Spieltag nicht gefunden.'; end if;
  v_me := _require_member(md.league_id);
  select * into l from leagues where id = md.league_id;
  if now() >= md.deadline then raise exception 'Der Stichtag für diesen Spieltag ist vorbei.'; end if;
  if l.scoring_mode <> 'lineup' then raise exception 'Die Liga wertet den Gesamtkader.'; end if;
  v_slots := league_slots(l.id);
  create temp table _lu on commit drop as
    select key slot, value athlete_id from jsonb_each_text(coalesce(p_lineup, '{}')) where value is not null and value <> '';
  if exists (select 1 from _lu where not (slot = any (v_slots))) then
    raise exception 'Unbekannte Position.';
  end if;
  if (select count(*) from _lu) <> (select count(distinct athlete_id) from _lu) then
    raise exception 'Ein Athlet kann nur einmal aufgestellt werden.';
  end if;
  for e in select * from _lu loop
    if not exists (select 1 from roster_entries re where re.manager_id = v_me and re.athlete_id = e.athlete_id and re.released_on is null) then
      raise exception 'Du kannst nur Athleten aus deinem Kader aufstellen.';
    end if;
    if not coalesce(_slot_ok(e.slot, e.athlete_id), false) then
      raise exception '% passt nicht auf die Position %.', _rname(e.athlete_id), e.slot;
    end if;
  end loop;
  delete from lineups where matchday_id = p_matchday and manager_id = v_me;
  insert into lineups (matchday_id, manager_id, athlete_id, slot) select p_matchday, v_me, athlete_id, slot from _lu;
  drop table _lu;
end $$;

-- Kaderwechsel ab p_from: der Neue übernimmt die Position des Abgegebenen in den Aufstellungen ab p_from, wenn er
-- dorthin passt. Gilt für den nächsten Spieltag nur eine früher gesetzte Aufstellung weiter, wird sie dafür übernommen.
-- Sonst bleibt der Abgegebene stehen; effective_lineup_slots besetzt die Position automatisch neu.
create or replace function _lineup_swap(p_league uuid, p_manager uuid, p_drop text, p_add text, p_from date) returns void
language sql security definer set search_path = public as $$
  insert into lineups (matchday_id, manager_id, athlete_id, slot)
  select n.id, p_manager, x.athlete_id, x.slot
    from (select id, starts_on from matchdays where league_id = p_league and starts_on >= p_from order by starts_on limit 1) n
    cross join lateral (select lm.id from matchdays lm
                         where lm.league_id = p_league and lm.starts_on < n.starts_on
                           and exists (select 1 from lineups y where y.matchday_id = lm.id and y.manager_id = p_manager)
                         order by lm.starts_on desc limit 1) src
    join lineups x on x.matchday_id = src.id and x.manager_id = p_manager
   where p_add is not null
     and not exists (select 1 from lineups z where z.matchday_id = n.id and z.manager_id = p_manager)
     and exists (select 1 from lineups w where w.matchday_id = src.id and w.manager_id = p_manager and w.athlete_id = p_drop);
  update lineups x set athlete_id = p_add
    from matchdays m
   where m.id = x.matchday_id and m.league_id = p_league and m.starts_on >= p_from
     and x.manager_id = p_manager and x.athlete_id = p_drop and p_add is not null
     and coalesce(_slot_ok(x.slot, p_add), false)
     and not exists (select 1 from lineups y where y.matchday_id = x.matchday_id and y.manager_id = x.manager_id and y.athlete_id = p_add);
$$;
