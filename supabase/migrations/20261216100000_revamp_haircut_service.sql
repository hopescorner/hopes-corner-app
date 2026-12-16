-- Revamp Haircut Service: lifecycle statuses, atomic slot booking & move/swap RPCs,
-- realtime replication, updated check-in snapshot & guest history, and privacy-protected
-- optional photo waiver + before/after photo storage.

do $$
begin
  if not exists (select 1 from pg_type where typname = 'haircut_status_enum') then
    create type public.haircut_status_enum as enum (
      'assigned',
      'waiting',
      'done',
      'cancelled',
      'no_show'
    );
  end if;
end
$$;

alter table public.haircut_visits
  add column if not exists status public.haircut_status_enum,
  add column if not exists notes text,
  add column if not exists photo_waiver_signed_at timestamptz,
  add column if not exists before_photo_captured boolean not null default false,
  add column if not exists after_photo_captured boolean not null default false,
  add column if not exists updated_at timestamptz not null default now();

update public.haircut_visits
set status = 'done'
where status is null;

alter table public.haircut_visits
  alter column status set default 'assigned',
  alter column status set not null;

drop trigger if exists trg_haircut_visits_updated_at on public.haircut_visits;
create trigger trg_haircut_visits_updated_at
  before update on public.haircut_visits
  for each row execute function public.touch_updated_at();

drop index if exists public.haircut_visits_schedule_unique;
create unique index haircut_visits_schedule_unique
  on public.haircut_visits (service_date, slot_time, stylist_name)
  where service_date is not null
    and slot_time is not null
    and stylist_name is not null
    and status in ('assigned', 'waiting', 'done');

drop index if exists public.haircut_visits_one_per_guest_per_day;
create unique index haircut_visits_one_per_guest_per_day
  on public.haircut_visits (
    guest_id,
    coalesce(service_date, (served_at at time zone 'America/Los_Angeles')::date)
  )
  where status in ('assigned', 'waiting', 'done');

create index if not exists haircut_visits_service_date_status_idx
  on public.haircut_visits (service_date, status);

alter table public.haircut_visits replica identity full;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'haircut_visits'
  ) then
    alter publication supabase_realtime add table public.haircut_visits;
  end if;
end
$$;

create table if not exists public.haircut_photo_waivers (
  id uuid primary key default gen_random_uuid(),
  haircut_visit_id uuid not null references public.haircut_visits(id) on delete cascade,
  guest_id uuid not null references public.guests(id) on delete cascade,
  guest_printed_name text not null,
  consent_version text not null default 'v1',
  consent_text text not null,
  signature_data_url text not null,
  signed_at timestamptz not null default now(),
  before_photo_data_url text,
  before_photo_filename text,
  before_photo_captured_at timestamptz,
  after_photo_data_url text,
  after_photo_filename text,
  after_photo_captured_at timestamptz,
  recorded_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.haircut_photo_waivers
  add column if not exists before_photo_filename text,
  add column if not exists after_photo_filename text;

create unique index if not exists haircut_photo_waivers_visit_unique
  on public.haircut_photo_waivers (haircut_visit_id);

create index if not exists haircut_photo_waivers_guest_id_idx
  on public.haircut_photo_waivers (guest_id);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'haircut_photo_waivers_signature_check'
      and conrelid = 'public.haircut_photo_waivers'::regclass
  ) then
    alter table public.haircut_photo_waivers
      add constraint haircut_photo_waivers_signature_check
      check (signature_data_url like 'data:image/%' and octet_length(signature_data_url) <= 500000);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'haircut_photo_waivers_before_photo_check'
      and conrelid = 'public.haircut_photo_waivers'::regclass
  ) then
    alter table public.haircut_photo_waivers
      add constraint haircut_photo_waivers_before_photo_check
      check (
        before_photo_data_url is null
        or (before_photo_data_url like 'data:image/%' and octet_length(before_photo_data_url) <= 2500000)
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'haircut_photo_waivers_after_photo_check'
      and conrelid = 'public.haircut_photo_waivers'::regclass
  ) then
    alter table public.haircut_photo_waivers
      add constraint haircut_photo_waivers_after_photo_check
      check (
        after_photo_data_url is null
        or (after_photo_data_url like 'data:image/%' and octet_length(after_photo_data_url) <= 2500000)
      );
  end if;
end
$$;

drop trigger if exists trg_haircut_photo_waivers_updated_at on public.haircut_photo_waivers;
create trigger trg_haircut_photo_waivers_updated_at
  before update on public.haircut_photo_waivers
  for each row execute function public.touch_updated_at();

alter table public.haircut_photo_waivers enable row level security;
revoke all on public.haircut_photo_waivers from public, anon, authenticated;
grant all on public.haircut_photo_waivers to service_role;

create or replace function public.sync_haircut_visit_media_flags()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if TG_OP = 'DELETE' then
    update public.haircut_visits
    set
      photo_waiver_signed_at = null,
      before_photo_captured = false,
      after_photo_captured = false
    where id = OLD.haircut_visit_id;
    return OLD;
  end if;

  update public.haircut_visits
  set
    photo_waiver_signed_at = NEW.signed_at,
    before_photo_captured = (NEW.before_photo_data_url is not null),
    after_photo_captured = (NEW.after_photo_data_url is not null)
  where id = NEW.haircut_visit_id;

  return NEW;
end;
$$;

drop trigger if exists trg_haircut_photo_waivers_sync_flags on public.haircut_photo_waivers;
create trigger trg_haircut_photo_waivers_sync_flags
  after insert or update or delete on public.haircut_photo_waivers
  for each row execute function public.sync_haircut_visit_media_flags();

create or replace function public.book_haircut_slot(
  p_guest_id uuid,
  p_service_date date,
  p_slot_time time default null,
  p_stylist_name text default null,
  p_status public.haircut_status_enum default 'assigned',
  p_notes text default null
)
returns setof public.haircut_visits
language plpgsql
set search_path = public
as $$
declare
  v_stylist text := nullif(trim(coalesce(p_stylist_name, '')), '');
  v_notes text := nullif(trim(coalesce(p_notes, '')), '');
  v_status public.haircut_status_enum := coalesce(p_status, 'assigned');
begin
  if p_guest_id is null then
    raise exception 'Guest ID is required';
  end if;

  if (p_slot_time is null) is distinct from (v_stylist is null) then
    raise exception 'Both slot time and stylist are required for scheduled haircuts';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('haircut_day:' || p_service_date::text, 0)
  );

  if v_status in ('assigned', 'waiting', 'done') then
    if exists (
      select 1
      from public.haircut_visits h
      where h.guest_id = p_guest_id
        and coalesce(h.service_date, (h.served_at at time zone 'America/Los_Angeles')::date) = p_service_date
        and h.status in ('assigned', 'waiting', 'done')
    ) then
      raise exception 'This guest already has a haircut for this date.';
    end if;

    if p_slot_time is not null and v_stylist is not null and exists (
      select 1
      from public.haircut_visits h
      where coalesce(h.service_date, (h.served_at at time zone 'America/Los_Angeles')::date) = p_service_date
        and h.slot_time = p_slot_time
        and h.stylist_name = v_stylist
        and h.status in ('assigned', 'waiting', 'done')
    ) then
      raise exception 'That stylist slot is already assigned. Please choose another slot.';
    end if;
  end if;

  return query
  insert into public.haircut_visits (
    guest_id,
    served_at,
    service_date,
    slot_time,
    stylist_name,
    status,
    notes
  ) values (
    p_guest_id,
    now(),
    p_service_date,
    p_slot_time,
    v_stylist,
    v_status,
    v_notes
  )
  returning *;
end;
$$;

grant execute on function public.book_haircut_slot(uuid, date, time, text, public.haircut_status_enum, text)
  to anon, authenticated, service_role;

create or replace function public.move_haircut_slot(
  p_record_id uuid,
  p_slot_time time default null,
  p_stylist_name text default null,
  p_allow_swap boolean default true,
  p_next_status public.haircut_status_enum default null
)
returns setof public.haircut_visits
language plpgsql
set search_path = public
as $$
declare
  v_stylist text := nullif(trim(coalesce(p_stylist_name, '')), '');
  v_source public.haircut_visits%rowtype;
  v_target public.haircut_visits%rowtype;
  v_date date;
  v_resolved_status public.haircut_status_enum;
begin
  if (p_slot_time is null) is distinct from (v_stylist is null) then
    raise exception 'Both slot time and stylist are required for scheduled haircuts';
  end if;

  select * into v_source
  from public.haircut_visits
  where id = p_record_id;

  if not found then
    raise exception 'Haircut record not found';
  end if;

  if v_source.status in ('cancelled', 'no_show') then
    raise exception 'Cannot move a cancelled or no-show haircut.';
  end if;

  v_date := coalesce(v_source.service_date, (v_source.served_at at time zone 'America/Los_Angeles')::date);

  perform pg_advisory_xact_lock(
    hashtextextended('haircut_day:' || v_date::text, 0)
  );

  select * into v_source
  from public.haircut_visits
  where id = p_record_id
  for update;

  if p_slot_time is null then
    v_resolved_status := coalesce(
      p_next_status,
      case when v_source.status = 'assigned' then 'waiting'::public.haircut_status_enum else v_source.status end
    );
    return query
    update public.haircut_visits
    set
      service_date = v_date,
      slot_time = null,
      stylist_name = null,
      status = v_resolved_status
    where id = v_source.id
    returning *;
    return;
  end if;

  v_resolved_status := coalesce(p_next_status, v_source.status);

  select * into v_target
  from public.haircut_visits h
  where coalesce(h.service_date, (h.served_at at time zone 'America/Los_Angeles')::date) = v_date
    and h.slot_time = p_slot_time
    and h.stylist_name = v_stylist
    and h.status in ('assigned', 'waiting', 'done')
    and h.id <> v_source.id
  for update;

  if not found then
    return query
    update public.haircut_visits
    set
      service_date = v_date,
      slot_time = p_slot_time,
      stylist_name = v_stylist,
      status = v_resolved_status
    where id = v_source.id
    returning *;
    return;
  end if;

  if not coalesce(p_allow_swap, true) or v_source.slot_time is null or v_source.stylist_name is null then
    raise exception 'That stylist slot is already assigned. Please choose another slot.';
  end if;

  update public.haircut_visits
  set
    service_date = v_date,
    slot_time = null,
    stylist_name = null
  where id = v_target.id;

  update public.haircut_visits
  set
    service_date = v_date,
    slot_time = p_slot_time,
    stylist_name = v_stylist,
    status = v_resolved_status
  where id = v_source.id;

  update public.haircut_visits
  set
    service_date = v_date,
    slot_time = v_source.slot_time,
    stylist_name = v_source.stylist_name
  where id = v_target.id;

  return query
  select *
  from public.haircut_visits
  where id in (v_source.id, v_target.id);
end;
$$;

grant execute on function public.move_haircut_slot(uuid, time, text, boolean, public.haircut_status_enum)
  to anon, authenticated, service_role;

create or replace function public.get_checkin_snapshot(
  p_service_date date default (now() at time zone 'America/Los_Angeles')::date
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
with all_visits as (
  select guest_id, served_on as visit_date from public.meal_attendance where guest_id is not null
  union all
  select guest_id, scheduled_for from public.shower_reservations where guest_id is not null
  union all
  select guest_id, scheduled_for from public.laundry_bookings where guest_id is not null
  union all
  select guest_id, (requested_at at time zone 'America/Los_Angeles')::date from public.bicycle_repairs where guest_id is not null
  union all
  select guest_id, coalesce(service_date, (served_at at time zone 'America/Los_Angeles')::date) from public.haircut_visits where guest_id is not null and status not in ('cancelled', 'no_show')
  union all
  select guest_id, coalesce(visit_date, (served_at at time zone 'America/Los_Angeles')::date) from public.holiday_visits where guest_id is not null
),
visit_summary as (
  select guest_id, max(visit_date) as last_visit_date
  from all_visits
  group by guest_id
),
recent_meals as (
  select guest_id
  from public.meal_attendance
  where guest_id is not null
    and served_on between p_service_date - 6 and p_service_date
  group by guest_id
),
warning_counts as (
  select guest_id, count(*)::integer as warning_count
  from public.guest_warnings
  where active = true
  group by guest_id
),
proxy_counts as (
  select guest_id, count(distinct proxy_id)::integer as linked_guest_count
  from public.guest_proxies
  group by guest_id
),
reminder_counts as (
  select guest_id, count(*)::integer as reminder_count
  from public.guest_reminders
  where dismissed_at is null
  group by guest_id
),
guest_directory as (
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', g.id,
      'external_id', g.external_id,
      'first_name', g.first_name,
      'last_name', g.last_name,
      'full_name', g.full_name,
      'preferred_name', g.preferred_name,
      'housing_status', g.housing_status,
      'age_group', g.age_group,
      'gender', g.gender,
      'location', g.location,
      'banned_at', g.banned_at,
      'banned_until', g.banned_until,
      'ban_reason', g.ban_reason,
      'banned_from_meals', coalesce(g.banned_from_meals, false),
      'banned_from_shower', coalesce(g.banned_from_shower, false),
      'banned_from_laundry', coalesce(g.banned_from_laundry, false),
      'banned_from_bicycle', coalesce(g.banned_from_bicycle, false),
      'shelter_guest', coalesce(g.shelter_guest, false),
      'created_at', g.created_at,
      'updated_at', g.updated_at,
      'warning_count', coalesce(w.warning_count, 0),
      'linked_guest_count', coalesce(p.linked_guest_count, 0),
      'reminder_count', coalesce(r.reminder_count, 0),
      'last_visit_date', v.last_visit_date,
      'recent_meal', rm.guest_id is not null
    ) order by g.updated_at desc, g.id
  ), '[]'::jsonb) as guests,
  concat(coalesce(max(g.updated_at)::text, 'epoch'), ':', count(*)::text) as directory_version
  from public.guests g
  left join visit_summary v on v.guest_id = g.id
  left join recent_meals rm on rm.guest_id = g.id
  left join warning_counts w on w.guest_id = g.id
  left join proxy_counts p on p.guest_id = g.id
  left join reminder_counts r on r.guest_id = g.id
),
today_guest_ids as (
  select guest_id from public.meal_attendance where served_on = p_service_date and guest_id is not null
  union
  select guest_id from public.shower_reservations where scheduled_for = p_service_date and guest_id is not null
  union
  select guest_id from public.laundry_bookings where scheduled_for = p_service_date and guest_id is not null
  union
  select guest_id from public.bicycle_repairs where (requested_at at time zone 'America/Los_Angeles')::date = p_service_date and guest_id is not null
  union
  select guest_id from public.haircut_visits where coalesce(service_date, (served_at at time zone 'America/Los_Angeles')::date) = p_service_date and guest_id is not null and status not in ('cancelled', 'no_show')
  union
  select guest_id from public.holiday_visits where coalesce(visit_date, (served_at at time zone 'America/Los_Angeles')::date) = p_service_date and guest_id is not null
),
today_status as (
  select coalesce(jsonb_object_agg(ids.guest_id::text, jsonb_build_object(
    'meal_count', coalesce((select sum(m.quantity) from public.meal_attendance m where m.guest_id = ids.guest_id and m.served_on = p_service_date and m.meal_type = 'guest'), 0),
    'extra_meal_count', coalesce((select sum(m.quantity) from public.meal_attendance m where m.guest_id = ids.guest_id and m.served_on = p_service_date and m.meal_type = 'extra'), 0),
    'shower', (select jsonb_build_object('id', s.id, 'time', s.scheduled_time, 'status', s.status) from public.shower_reservations s where s.guest_id = ids.guest_id and s.scheduled_for = p_service_date and s.status not in ('cancelled', 'no_show') order by s.updated_at desc limit 1),
    'laundry', (select jsonb_build_object('id', l.id, 'time', l.slot_label, 'status', l.status) from public.laundry_bookings l where l.guest_id = ids.guest_id and l.scheduled_for = p_service_date and l.status not in ('cancelled', 'no_show') order by l.updated_at desc limit 1),
    'bicycle', (select jsonb_build_object('id', b.id, 'status', b.status) from public.bicycle_repairs b where b.guest_id = ids.guest_id and (b.requested_at at time zone 'America/Los_Angeles')::date = p_service_date order by b.updated_at desc limit 1),
    'haircut', (select jsonb_build_object('id', h.id, 'time', to_char(h.slot_time, 'HH24:MI'), 'status', h.status::text, 'stylist_name', h.stylist_name) from public.haircut_visits h where h.guest_id = ids.guest_id and coalesce(h.service_date, (h.served_at at time zone 'America/Los_Angeles')::date) = p_service_date and h.status not in ('cancelled', 'no_show') order by h.updated_at desc, h.created_at desc limit 1),
    'holiday', (select jsonb_build_object('id', hv.id, 'status', 'done') from public.holiday_visits hv where hv.guest_id = ids.guest_id and coalesce(hv.visit_date, (hv.served_at at time zone 'America/Los_Angeles')::date) = p_service_date order by hv.created_at desc limit 1)
  )), '{}'::jsonb) as today_by_guest
  from today_guest_ids ids
),
notes as (
  select coalesce(jsonb_agg(to_jsonb(d) order by d.note_date desc, d.service_type), '[]'::jsonb) as daily_notes
  from public.daily_notes d
  where d.note_date <= p_service_date
    and coalesce(d.note_end_date, d.note_date) >= p_service_date
)
select jsonb_build_object(
  'generated_at', clock_timestamp(),
  'directory_version', guest_directory.directory_version,
  'service_date', p_service_date,
  'guests', guest_directory.guests,
  'today_by_guest', today_status.today_by_guest,
  'daily_notes', notes.daily_notes
)
from guest_directory cross join today_status cross join notes;
$$;

revoke all on function public.get_checkin_snapshot(date) from public, anon, authenticated;
grant execute on function public.get_checkin_snapshot(date) to service_role;

create or replace function public.get_guest_history(p_guest_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
with history_events as (
  select
    g.id,
    'profile'::text as event_type,
    g.created_at as occurred_at,
    'Profile created'::text as title,
    null::text as detail,
    null::text as status
  from public.guests g
  where g.id = p_guest_id

  union all

  select
    g.id,
    'ban'::text,
    g.banned_at,
    'Ban applied'::text,
    nullif(g.ban_reason, ''),
    case when g.banned_until > now() then 'active' else 'expired' end
  from public.guests g
  where g.id = p_guest_id and g.banned_at is not null

  union all

  select
    m.id,
    'meal'::text,
    m.served_on::timestamp at time zone 'America/Los_Angeles',
    case
      when m.picked_up_by_guest_id = p_guest_id and m.guest_id is distinct from p_guest_id then 'Proxy pickup'
      when m.meal_type = 'extra' then 'Extra meal'
      when m.meal_type = 'lunch_bag' then 'Lunch bag'
      else 'Meal'
    end,
    case
      when m.picked_up_by_guest_id = p_guest_id and m.guest_id is distinct from p_guest_id
        then 'Pickup for ' || coalesce(receiver.preferred_name, receiver.full_name, 'linked guest')
      else m.quantity::text || case when m.quantity = 1 then ' meal' else ' meals' end
    end,
    replace(m.meal_type::text, '_', ' ')
  from public.meal_attendance m
  left join public.guests receiver on receiver.id = m.guest_id
  where m.guest_id = p_guest_id or m.picked_up_by_guest_id = p_guest_id

  union all

  select s.id, 'shower', s.scheduled_for::timestamp at time zone 'America/Los_Angeles', 'Shower',
    nullif('Time ' || coalesce(s.scheduled_time, ''), 'Time '), replace(s.status::text, '_', ' ')
  from public.shower_reservations s where s.guest_id = p_guest_id

  union all

  select l.id, 'laundry', l.scheduled_for::timestamp at time zone 'America/Los_Angeles', 'Laundry',
    concat_ws(' · ', initcap(l.laundry_type), nullif('Bag ' || coalesce(l.bag_number, ''), 'Bag ')),
    replace(l.status::text, '_', ' ')
  from public.laundry_bookings l where l.guest_id = p_guest_id

  union all

  select b.id, 'bicycle', b.requested_at, 'Bicycle repair',
    coalesce(nullif(array_to_string(b.repair_types, ', '), ''), b.repair_type, b.notes),
    replace(b.status::text, '_', ' ')
  from public.bicycle_repairs b where b.guest_id = p_guest_id

  union all

  select h.id, 'haircut', coalesce(h.service_date::timestamp at time zone 'America/Los_Angeles', h.served_at), 'Haircut',
    nullif(concat_ws(' · ',
      case when h.slot_time is not null then to_char(h.slot_time, 'HH24:MI') else null end,
      case when h.stylist_name is not null then 'Stylist: ' || h.stylist_name else null end
    ), ''),
    replace(h.status::text, '_', ' ')
  from public.haircut_visits h where h.guest_id = p_guest_id

  union all

  select v.id, 'holiday', v.served_at, 'Holiday visit', null, null
  from public.holiday_visits v where v.guest_id = p_guest_id

  union all

  select i.id, 'item', i.distributed_at, 'Item received', initcap(replace(i.item_key, '_', ' ')), null
  from public.items_distributed i where i.guest_id = p_guest_id

  union all

  select w.id, 'warning', w.created_at, 'Warning', w.message,
    case when w.active then 'active' else 'inactive' end
  from public.guest_warnings w where w.guest_id = p_guest_id

  union all

  select r.id, 'reminder', r.created_at, 'Reminder', r.message,
    case when r.dismissed_at is null then 'active' else 'dismissed' end
  from public.guest_reminders r where r.guest_id = p_guest_id

  union all

  select waiver.id, 'waiver', waiver.signed_at, 'Service waiver', initcap(waiver.service_type),
    case when waiver.dismissed_at is null then 'signed' else 'dismissed' end
  from public.service_waivers waiver where waiver.guest_id = p_guest_id
)
select jsonb_build_object(
  'events', coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', id,
        'event_type', event_type,
        'occurred_at', occurred_at,
        'title', title,
        'detail', detail,
        'status', status
      ) order by occurred_at desc, event_type, id
    ),
    '[]'::jsonb
  )
)
from history_events;
$$;

revoke all on function public.get_guest_history(uuid) from public, anon, authenticated;
grant execute on function public.get_guest_history(uuid) to service_role;

create or replace function public.merge_duplicate_guests(
  p_keep_guest_id uuid,
  p_duplicate_guest_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_guest_count integer;
  v_records integer;
  v_linked_ids uuid[];
  v_linked_id uuid;
  v_keep_banned_until timestamptz;
begin
  if p_keep_guest_id is null
     or p_duplicate_guest_id is null
     or p_keep_guest_id = p_duplicate_guest_id then
    raise exception 'MERGE_REQUIRES_TWO_DIFFERENT_GUESTS';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(
    'guest_merge:' || least(p_keep_guest_id, p_duplicate_guest_id)::text || ':' ||
    greatest(p_keep_guest_id, p_duplicate_guest_id)::text,
    0
  ));
  perform id
  from public.guests
  where id in (p_keep_guest_id, p_duplicate_guest_id)
  order by id
  for update;

  select count(*)::integer into v_guest_count
  from public.guests
  where id in (p_keep_guest_id, p_duplicate_guest_id);
  if v_guest_count <> 2 then
    raise exception 'MERGE_GUEST_NOT_FOUND';
  end if;

  select banned_until into v_keep_banned_until
  from public.guests
  where id = p_keep_guest_id;

  select
    (select count(*) from public.meal_attendance where guest_id = p_duplicate_guest_id or picked_up_by_guest_id = p_duplicate_guest_id) +
    (select count(*) from public.shower_reservations where guest_id = p_duplicate_guest_id) +
    (select count(*) from public.laundry_bookings where guest_id = p_duplicate_guest_id) +
    (select count(*) from public.bicycle_repairs where guest_id = p_duplicate_guest_id) +
    (select count(*) from public.haircut_visits where guest_id = p_duplicate_guest_id) +
    (select count(*) from public.holiday_visits where guest_id = p_duplicate_guest_id) +
    (select count(*) from public.items_distributed where guest_id = p_duplicate_guest_id) +
    (select count(*) from public.guest_reminders where guest_id = p_duplicate_guest_id) +
    (select count(*) from public.guest_warnings where guest_id = p_duplicate_guest_id) +
    (select count(*) from public.guest_proxies where guest_id = p_duplicate_guest_id) +
    (select count(*) from public.service_waivers where guest_id = p_duplicate_guest_id)
  into v_records;

  select coalesce(array_agg(distinct linked_id), '{}'::uuid[]) into v_linked_ids
  from (
    select case when guest_id in (p_keep_guest_id, p_duplicate_guest_id) then proxy_id else guest_id end as linked_id
    from public.guest_proxies
    where guest_id in (p_keep_guest_id, p_duplicate_guest_id)
       or proxy_id in (p_keep_guest_id, p_duplicate_guest_id)
  ) links
  where linked_id not in (p_keep_guest_id, p_duplicate_guest_id);

  if cardinality(v_linked_ids) > 3 then
    raise exception 'MERGE_PROXY_LIMIT_EXCEEDED';
  end if;

  delete from public.meal_attendance duplicate_meal
  where duplicate_meal.guest_id = p_duplicate_guest_id
    and duplicate_meal.meal_type = 'guest'
    and exists (
      select 1 from public.meal_attendance kept_meal
      where kept_meal.guest_id = p_keep_guest_id
        and kept_meal.meal_type = 'guest'
        and kept_meal.served_on = duplicate_meal.served_on
    );

  delete from public.meal_attendance duplicate_extra
  where duplicate_extra.guest_id = p_duplicate_guest_id
    and duplicate_extra.meal_type = 'extra'
    and exists (
      select 1 from public.meal_attendance kept_extra
      where kept_extra.guest_id = p_keep_guest_id
        and kept_extra.meal_type = 'extra'
        and kept_extra.served_on = duplicate_extra.served_on
    );

  delete from public.meal_attendance duplicate_bag
  where duplicate_bag.guest_id = p_duplicate_guest_id
    and duplicate_bag.meal_type = 'lunch_bag'
    and duplicate_bag.deduplication_key = 'lunch_bag_auto_' || p_duplicate_guest_id::text || '_' || duplicate_bag.served_on::text
    and exists (
      select 1 from public.meal_attendance kept_bag
      where kept_bag.deduplication_key = 'lunch_bag_auto_' || p_keep_guest_id::text || '_' || duplicate_bag.served_on::text
    );

  update public.meal_attendance
  set deduplication_key = 'lunch_bag_auto_' || p_keep_guest_id::text || '_' || served_on::text
  where guest_id = p_duplicate_guest_id
    and meal_type = 'lunch_bag'
    and deduplication_key = 'lunch_bag_auto_' || p_duplicate_guest_id::text || '_' || served_on::text;

  delete from public.shower_reservations duplicate_row
  where duplicate_row.guest_id = p_duplicate_guest_id
    and exists (
      select 1 from public.shower_reservations kept_row
      where kept_row.guest_id = p_keep_guest_id
        and kept_row.scheduled_for = duplicate_row.scheduled_for
    );
  delete from public.laundry_bookings duplicate_row
  where duplicate_row.guest_id = p_duplicate_guest_id
    and exists (
      select 1 from public.laundry_bookings kept_row
      where kept_row.guest_id = p_keep_guest_id
        and kept_row.scheduled_for = duplicate_row.scheduled_for
    );
  delete from public.holiday_visits duplicate_row
  where duplicate_row.guest_id = p_duplicate_guest_id
    and duplicate_row.visit_date is not null
    and exists (
      select 1 from public.holiday_visits kept_row
      where kept_row.guest_id = p_keep_guest_id
        and kept_row.visit_date = duplicate_row.visit_date
    );
  delete from public.haircut_visits duplicate_row
  where duplicate_row.guest_id = p_duplicate_guest_id
    and duplicate_row.status in ('assigned', 'waiting', 'done')
    and exists (
      select 1 from public.haircut_visits kept_row
      where kept_row.guest_id = p_keep_guest_id
        and kept_row.status in ('assigned', 'waiting', 'done')
        and coalesce(kept_row.service_date, (kept_row.served_at at time zone 'America/Los_Angeles')::date) =
            coalesce(duplicate_row.service_date, (duplicate_row.served_at at time zone 'America/Los_Angeles')::date)
    );
  delete from public.service_waivers duplicate_row
  where duplicate_row.guest_id = p_duplicate_guest_id
    and duplicate_row.dismissed_at is null
    and exists (
      select 1 from public.service_waivers kept_row
      where kept_row.guest_id = p_keep_guest_id
        and kept_row.service_type = duplicate_row.service_type
        and kept_row.dismissed_at is null
    );

  perform set_config('app.merge_duplicate_guests', 'on', true);

  update public.guests set banned_until = null where id = p_keep_guest_id and banned_until is not null;

  update public.meal_attendance set guest_id = p_keep_guest_id where guest_id = p_duplicate_guest_id;
  update public.meal_attendance set picked_up_by_guest_id = p_keep_guest_id where picked_up_by_guest_id = p_duplicate_guest_id;
  update public.shower_reservations set guest_id = p_keep_guest_id where guest_id = p_duplicate_guest_id;
  update public.laundry_bookings set guest_id = p_keep_guest_id where guest_id = p_duplicate_guest_id;
  update public.bicycle_repairs set guest_id = p_keep_guest_id where guest_id = p_duplicate_guest_id;
  update public.haircut_visits set guest_id = p_keep_guest_id where guest_id = p_duplicate_guest_id;
  update public.haircut_photo_waivers set guest_id = p_keep_guest_id where guest_id = p_duplicate_guest_id;
  update public.holiday_visits set guest_id = p_keep_guest_id where guest_id = p_duplicate_guest_id;
  update public.items_distributed set guest_id = p_keep_guest_id where guest_id = p_duplicate_guest_id;
  update public.guest_reminders set guest_id = p_keep_guest_id where guest_id = p_duplicate_guest_id;
  update public.guest_warnings set guest_id = p_keep_guest_id where guest_id = p_duplicate_guest_id;
  update public.service_waivers set guest_id = p_keep_guest_id where guest_id = p_duplicate_guest_id;

  delete from public.guest_proxies
  where guest_id = p_duplicate_guest_id or proxy_id = p_duplicate_guest_id;
  foreach v_linked_id in array v_linked_ids loop
    if not exists (
      select 1 from public.guest_proxies
      where guest_id = p_keep_guest_id and proxy_id = v_linked_id
    ) then
      insert into public.guest_proxies (guest_id, proxy_id)
      values (p_keep_guest_id, v_linked_id);
    end if;
  end loop;

  delete from public.guests where id = p_duplicate_guest_id;
  update public.guests set banned_until = v_keep_banned_until where id = p_keep_guest_id;

  return jsonb_build_object(
    'kept_guest_id', p_keep_guest_id,
    'deleted_guest_id', p_duplicate_guest_id,
    'transferred_records', v_records
  );
end;
$$;

revoke all on function public.merge_duplicate_guests(uuid, uuid) from public, anon, authenticated;
grant execute on function public.merge_duplicate_guests(uuid, uuid) to service_role;
