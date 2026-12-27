-- Run this once on a fresh database to create the correct schema with triggers, functions, views, and helpers.

-- 1. Extensions & helper updated-at trigger
create extension if not exists "pgcrypto";

create or replace function public.touch_updated_at()
returns trigger as $$
begin
  new.updated_at = greatest(now(), coalesce(new.updated_at, now()));
  return new;
end;
$$ language plpgsql;

create or replace function public.ensure_guest_not_banned()
returns trigger as $$
declare
  ban_until timestamptz;
  ban_reason text;
  guest_name text;
  bicycle_ban boolean;
  meal_ban boolean;
  shower_ban boolean;
  laundry_ban boolean;
  shelter_guest boolean;
  has_program_specific boolean;
  all_programs_banned boolean;
  normalized_service text;
  formatted_until text;
  service_label text;
  closing_status text;
begin
  -- A buddy (proxy picker) may pick up meals for a linked guest even when
  -- that linked guest is banned from meals or from all services. Row-level
  -- custody is recorded via picked_up_by_guest_id, so the recipient's ban does
  -- not apply to proxy meal pickups.
  -- NOTE: to_jsonb(NEW) access is required here because this is a shared
  -- trigger function and only meal_attendance has a picked_up_by_guest_id
  -- column. Direct NEW.picked_up_by_guest_id access raises 42703 on every
  -- other table and blocks all of its writes.
  if TG_TABLE_NAME = 'meal_attendance'
     and TG_OP in ('INSERT', 'UPDATE')
     and (to_jsonb(NEW)->>'picked_up_by_guest_id') is not null
     and (to_jsonb(NEW)->>'picked_up_by_guest_id') is distinct from (to_jsonb(NEW)->>'guest_id') then
    return new;
  end if;

  -- Closing out a booking (cancel / no-show / completion / pickup) must
  -- never be blocked by a ban recorded after the booking was made.
  -- Otherwise a newly-banned guest's rows are stuck open forever because
  -- every status update raises and rolls back (including End-of-Day).
  -- Tables without a status column (e.g. meal_attendance) yield NULL here
  -- and fall through to the normal ban check below.
  if TG_OP = 'UPDATE' then
    closing_status := to_jsonb(NEW)->>'status';
    if closing_status in ('cancelled', 'no_show', 'done', 'picked_up', 'offsite_picked_up', 'returned') then
      return NEW;
    end if;
  end if;

  if new.guest_id is null then
    return new;
  end if;

  select g.banned_until, g.ban_reason, g.full_name,
         g.banned_from_bicycle, g.banned_from_meals,
         g.banned_from_shower, g.banned_from_laundry, g.shelter_guest
    into ban_until, ban_reason, guest_name,
         bicycle_ban, meal_ban, shower_ban, laundry_ban, shelter_guest
  from public.guests g
  where g.id = new.guest_id;

  service_label := CASE WHEN TG_NARGS > 0 THEN TG_ARGV[0] ELSE NULL END;
  normalized_service := lower(trim(coalesce(service_label, '')));

  if coalesce(shelter_guest, false) and normalized_service in ('shower', 'showers', 'shower booking', 'shower bookings', 'laundry', 'laundry booking', 'laundry bookings') then
    raise exception using
      message = format(
        'Guest %s is enrolled as a shelter guest and cannot book shower or laundry services.',
        coalesce(guest_name, new.guest_id::text)
      ),
      detail = 'Shower and laundry services provided at shelter.',
      hint = 'Remove the shelter guest designation to book these services.';
  end if;

  if ban_until is null then
    return new;
  end if;

  if ban_until <= now() then
    return new;
  end if;

  formatted_until := to_char(ban_until at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI"Z"');

  has_program_specific := coalesce(bicycle_ban, false)
    or coalesce(meal_ban, false)
    or coalesce(shower_ban, false)
    or coalesce(laundry_ban, false);

  -- Haircut/holiday/items have no per-program flags, so a ban covering all
  -- four flagged programs must behave like a blanket ban for them.
  all_programs_banned := coalesce(bicycle_ban, false)
    and coalesce(meal_ban, false)
    and coalesce(shower_ban, false)
    and coalesce(laundry_ban, false);

  if has_program_specific then
    if normalized_service in ('meals', 'meal service', 'meal') then
      if meal_ban then
        raise exception using
          message = format(
            'Guest %s is banned from meals until %s',
            coalesce(guest_name, new.guest_id::text),
            formatted_until
          ),
          detail = coalesce(ban_reason, ''),
          hint = 'Update the guest''s ban settings or wait until it expires.';
      end if;
      return new;
    elsif normalized_service in ('shower', 'showers', 'shower booking', 'shower bookings') then
      if shower_ban then
        raise exception using
          message = format(
            'Guest %s is banned from showers until %s',
            coalesce(guest_name, new.guest_id::text),
            formatted_until
          ),
          detail = coalesce(ban_reason, ''),
          hint = 'Update the guest''s ban settings or wait until it expires.';
      end if;
      return new;
    elsif normalized_service in ('laundry', 'laundry booking', 'laundry bookings') then
      if laundry_ban then
        raise exception using
          message = format(
            'Guest %s is banned from laundry until %s',
            coalesce(guest_name, new.guest_id::text),
            formatted_until
          ),
          detail = coalesce(ban_reason, ''),
          hint = 'Update the guest''s ban settings or wait until it expires.';
      end if;
      return new;
    elsif normalized_service in ('bicycle repairs', 'bicycle repair', 'bicycle') then
      if bicycle_ban then
        raise exception using
          message = format(
            'Guest %s is banned from bicycle repairs until %s',
            coalesce(guest_name, new.guest_id::text),
            formatted_until
          ),
          detail = coalesce(ban_reason, ''),
          hint = 'Update the guest''s ban settings or wait until it expires.';
      end if;
      return new;
    else
      -- Services without per-program flags (haircut, holiday, items, ...):
      -- allow single-program bans, block only when all four are banned.
      if all_programs_banned then
        raise exception using
          message = format(
            'Guest %s is banned from services until %s',
            coalesce(guest_name, new.guest_id::text),
            formatted_until
          ),
          detail = coalesce(ban_reason, ''),
          hint = 'Update the guest''s ban settings or wait until it expires.';
      end if;
      return new;
    end if;
  end if;

  raise exception using
    message = format(
      'Guest %s is banned from services until %s',
      coalesce(guest_name, new.guest_id::text),
      formatted_until
    ),
    detail = coalesce(ban_reason, ''),
    hint = 'Update the guest''s ban settings or wait until it expires.';
end;
$$ language plpgsql;

-- 2. Enumerations mirroring app constants (idempotent creation)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'gender_enum') THEN
    CREATE TYPE public.gender_enum AS enum ('Male','Female','Unknown','Non-binary');
  END IF;
END$$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'age_group_enum') THEN
    CREATE TYPE public.age_group_enum AS enum ('Adult 18-59','Senior 60+','Child 0-17');
  END IF;
END$$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'housing_status_enum') THEN
    CREATE TYPE public.housing_status_enum AS enum ('Unhoused','Housed','Temp. shelter','RV or vehicle');
  END IF;
END$$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'laundry_status_enum') THEN
    CREATE TYPE public.laundry_status_enum AS enum (
      'waiting','washer','dryer','done','picked_up','pending','transported','returned','offsite_picked_up','cancelled','no_show','waitlisted'
    );
  END IF;
END$$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'bicycle_repair_status_enum') THEN
    CREATE TYPE public.bicycle_repair_status_enum AS enum ('pending','in_progress','done');
  END IF;
END$$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'donation_type_enum') THEN
    CREATE TYPE public.donation_type_enum AS enum ('Protein','Carbs','Vegetables','Fruit','Veggie Protein','Deli Foods','Pastries','School Lunch');
  END IF;
END$$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'meal_type_enum') THEN
    CREATE TYPE public.meal_type_enum AS enum (
      'guest',
      'extra',
      'rv',
      'shelter',
      'united_effort',
      'day_worker',
      'lunch_bag'
    );
  END IF;
END$$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'shower_status_enum') THEN
    CREATE TYPE public.shower_status_enum as enum ('booked','waitlisted','done','cancelled','no_show');
  END IF;
END$$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'haircut_status_enum') THEN
    CREATE TYPE public.haircut_status_enum AS enum ('assigned','waiting','done','cancelled','no_show');
  END IF;
END$$;

-- 3. Core reference tables
create table if not exists public.guests (
  id uuid primary key default gen_random_uuid(),
  external_id text unique not null,           -- matches Firestore guestId or legacy ID (e.g. "GABC123" or "M80926591")
  first_name text not null,
  last_name text not null,
  full_name text not null,
  preferred_name text,
  housing_status public.housing_status_enum not null default 'Unhoused',
  age_group public.age_group_enum not null,
  gender public.gender_enum not null,
  location text not null default 'Mountain View',
  notes text,
  bicycle_description text,
  ban_reason text,
  banned_at timestamptz,
  banned_until timestamptz,
  -- Program-specific ban columns (from migration 010)
  banned_from_bicycle boolean default false,
  banned_from_meals boolean default false,
  banned_from_shower boolean default false,
  banned_from_laundry boolean default false,
  shelter_guest boolean default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint guests_ban_window_valid check (
    banned_until is null
    or banned_at is null
    or banned_until > banned_at
  )
);

comment on column public.guests.banned_from_bicycle is 'If true, guest is banned from bicycle repair services when banned_until is in the future';
comment on column public.guests.banned_from_meals is 'If true, guest is banned from meal services when banned_until is in the future';
comment on column public.guests.banned_from_shower is 'If true, guest is banned from shower services when banned_until is in the future';
comment on column public.guests.banned_from_laundry is 'If true, guest is banned from laundry services when banned_until is in the future';
comment on column public.guests.shelter_guest is 'If true, shower and laundry bookings are disabled because these services are provided at shelter';

drop trigger if exists trg_guests_updated_at on public.guests;
create trigger trg_guests_updated_at
before update on public.guests
for each row execute function public.touch_updated_at();

-- 3a. Guest Warnings (from migrations)
create table if not exists public.guest_warnings (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid references public.guests(id) on delete cascade,
  message text not null,
  severity smallint not null default 1, -- 1:low, 2:medium, 3:high
  issued_by text, -- optional: staff id or name
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists guest_warnings_guest_id_idx on public.guest_warnings (guest_id);
create index if not exists idx_guest_warnings_active_guest_id on public.guest_warnings (guest_id) where active = true;
create index if not exists guest_warnings_created_at_idx on public.guest_warnings (created_at desc);

drop trigger if exists trg_guest_warnings_updated_at on public.guest_warnings;
create trigger trg_guest_warnings_updated_at
before update on public.guest_warnings
for each row execute function public.touch_updated_at();

-- RLS for guest_warnings table
alter table public.guest_warnings enable row level security;

drop policy if exists "Authenticated users can view guest warnings" on public.guest_warnings;
create policy "Authenticated users can view guest warnings"
  on public.guest_warnings for select
  to authenticated, anon
  using (true);

drop policy if exists "Authenticated users can manage guest warnings" on public.guest_warnings;
create policy "Authenticated users can manage guest warnings"
  on public.guest_warnings for all
  to authenticated, anon
  using (true)
  with check (true);

-- 3a-2. Guest Reminders (staff reminders that must be dismissed)
create table if not exists public.guest_reminders (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid not null references public.guests(id) on delete cascade,
  message text not null,
  -- Services this reminder applies to: 'shower', 'laundry', 'bicycle', or 'all'
  applies_to text[] not null default '{all}',
  created_by text, -- optional: staff id or name who created the reminder
  dismissed_at timestamptz, -- null means active, set when dismissed
  dismissed_by text, -- optional: staff who dismissed
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.guest_reminders is 'Reminders for guests that staff must acknowledge before providing services';
comment on column public.guest_reminders.applies_to is 'Array of services: shower, laundry, bicycle, or all. Reminder shows on these service cards.';
comment on column public.guest_reminders.dismissed_at is 'When set, the reminder is considered dismissed and will not show on service cards.';

create index if not exists guest_reminders_guest_id_idx on public.guest_reminders (guest_id);
create index if not exists guest_reminders_active_idx on public.guest_reminders (guest_id) where dismissed_at is null;
create index if not exists guest_reminders_created_at_idx on public.guest_reminders (created_at desc);

drop trigger if exists trg_guest_reminders_updated_at on public.guest_reminders;
create trigger trg_guest_reminders_updated_at
before update on public.guest_reminders
for each row execute function public.touch_updated_at();

-- RLS for guest_reminders table
alter table public.guest_reminders enable row level security;

drop policy if exists "Authenticated users can view guest reminders" on public.guest_reminders;
create policy "Authenticated users can view guest reminders"
  on public.guest_reminders for select
  to authenticated, anon
  using (true);

drop policy if exists "Authenticated users can manage guest reminders" on public.guest_reminders;
create policy "Authenticated users can manage guest reminders"
  on public.guest_reminders for all
  to authenticated, anon
  using (true)
  with check (true);

-- 3b. Guest Proxies (from migrations)
create table if not exists public.guest_proxies (
    id uuid primary key default gen_random_uuid(),
    guest_id uuid not null references public.guests(id) on delete cascade,
    proxy_id uuid not null references public.guests(id) on delete cascade,
    created_at timestamptz not null default now(),
    
    constraint guest_proxies_no_self_link check (guest_id <> proxy_id),
    constraint guest_proxies_unique_link unique (guest_id, proxy_id)
);

create index if not exists guest_proxies_guest_id_idx on public.guest_proxies (guest_id);
create index if not exists guest_proxies_proxy_id_idx on public.guest_proxies (proxy_id);

alter table public.guest_proxies enable row level security;

drop policy if exists "Authenticated users can view guest proxies" on public.guest_proxies;
create policy "Authenticated users can view guest proxies"
    on public.guest_proxies for select
    to authenticated, anon
    using (true);

drop policy if exists "Authenticated users can manage guest proxies" on public.guest_proxies;
create policy "Authenticated users can manage guest proxies"
    on public.guest_proxies for all
    to authenticated, anon
    using (true)
    with check (true);

-- Function to maintain symmetry (A->B implies B->A)
create or replace function public.maintain_guest_proxy_symmetry()
returns trigger as $$
begin
    if (TG_OP = 'INSERT') then
        insert into public.guest_proxies (guest_id, proxy_id)
        values (new.proxy_id, new.guest_id)
        on conflict (guest_id, proxy_id) do nothing;
    elsif (TG_OP = 'DELETE') then
        delete from public.guest_proxies
        where guest_id = old.proxy_id and proxy_id = old.guest_id;
    end if;
    return null;
end;
$$ language plpgsql;

drop trigger if exists trg_maintain_guest_proxy_symmetry on public.guest_proxies;
create trigger trg_maintain_guest_proxy_symmetry
after insert or delete on public.guest_proxies
for each row execute function public.maintain_guest_proxy_symmetry();

-- Function to check limit of 3 proxies
create or replace function public.check_guest_proxy_limit()
returns trigger as $$
begin
    if (select count(*) from public.guest_proxies where guest_id = new.guest_id) >= 3 then
        raise exception 'A guest can have at most 3 linked accounts.';
    end if;
    return new;
end;
$$ language plpgsql;

drop trigger if exists trg_check_guest_proxy_limit on public.guest_proxies;
create trigger trg_check_guest_proxy_limit
before insert on public.guest_proxies
for each row execute function public.check_guest_proxy_limit();

-- 3c. Guest Families (Family Meal Program)
create table if not exists public.guest_families (
  id uuid primary key default gen_random_uuid(),
  primary_guest_id uuid not null references public.guests(id) on delete cascade,
  enrolled_in_family_meal boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint guest_families_primary_guest_unique unique (primary_guest_id)
);

create table if not exists public.guest_family_members (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.guest_families(id) on delete cascade,
  guest_id uuid not null references public.guests(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint guest_family_members_unique_family_guest unique (family_id, guest_id),
  constraint guest_family_members_unique_guest unique (guest_id)
);

create table if not exists public.family_meal_distributions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.guest_families(id) on delete cascade,
  meals_per_member smallint not null check (meals_per_member > 0),
  member_count_snapshot smallint not null check (member_count_snapshot > 0),
  total_meals integer generated always as (meals_per_member * member_count_snapshot) stored,
  served_on date not null,
  recorded_at timestamptz not null default now(),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint family_meal_distributions_family_day_unique unique (family_id, served_on)
);

drop trigger if exists trg_guest_families_updated_at on public.guest_families;
create trigger trg_guest_families_updated_at
before update on public.guest_families
for each row execute function public.touch_updated_at();

drop trigger if exists trg_family_meal_distributions_updated_at on public.family_meal_distributions;
create trigger trg_family_meal_distributions_updated_at
before update on public.family_meal_distributions
for each row execute function public.touch_updated_at();

create index if not exists guest_families_primary_guest_id_idx
  on public.guest_families (primary_guest_id);

create index if not exists guest_families_enrolled_idx
  on public.guest_families (created_at desc)
  where enrolled_in_family_meal = true;

create index if not exists guest_family_members_family_id_idx
  on public.guest_family_members (family_id);

create index if not exists guest_family_members_guest_id_idx
  on public.guest_family_members (guest_id);

create index if not exists family_meal_distributions_family_id_idx
  on public.family_meal_distributions (family_id);

create index if not exists family_meal_distributions_served_on_idx
  on public.family_meal_distributions (served_on desc);

alter table public.guest_families enable row level security;
alter table public.guest_family_members enable row level security;
alter table public.family_meal_distributions enable row level security;

drop policy if exists "Authenticated users can view guest families" on public.guest_families;
create policy "Authenticated users can view guest families"
  on public.guest_families for select
  to authenticated, anon
  using (true);

drop policy if exists "Authenticated users can manage guest families" on public.guest_families;
create policy "Authenticated users can manage guest families"
  on public.guest_families for all
  to authenticated, anon
  using (true)
  with check (true);

drop policy if exists "Authenticated users can view guest family members" on public.guest_family_members;
create policy "Authenticated users can view guest family members"
  on public.guest_family_members for select
  to authenticated, anon
  using (true);

drop policy if exists "Authenticated users can manage guest family members" on public.guest_family_members;
create policy "Authenticated users can manage guest family members"
  on public.guest_family_members for all
  to authenticated, anon
  using (true)
  with check (true);

drop policy if exists "Authenticated users can view family meal distributions" on public.family_meal_distributions;
create policy "Authenticated users can view family meal distributions"
  on public.family_meal_distributions for select
  to authenticated, anon
  using (true);

drop policy if exists "Authenticated users can manage family meal distributions" on public.family_meal_distributions;
create policy "Authenticated users can manage family meal distributions"
  on public.family_meal_distributions for all
  to authenticated, anon
  using (true)
  with check (true);

-- Add multiple household members in one transaction.
create or replace function public.create_family_members(
  p_family_id uuid,
  p_members jsonb
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_family public.guest_families%rowtype;
  v_member jsonb;
  v_guest public.guests%rowtype;
  v_membership public.guest_family_members%rowtype;
  v_guests jsonb := '[]'::jsonb;
  v_members jsonb := '[]'::jsonb;
  v_first text;
  v_last text;
begin
  select * into v_family
  from public.guest_families
  where id = p_family_id;

  if not found then
    raise exception 'Household not found' using errcode = 'P0002';
  end if;

  if p_members is null
    or jsonb_typeof(p_members) <> 'array'
    or jsonb_array_length(p_members) = 0 then
    raise exception 'At least one family member is required' using errcode = '22023';
  end if;

  if jsonb_array_length(p_members) > 50 then
    raise exception 'No more than 50 family members may be added at once' using errcode = '22023';
  end if;

  update public.guest_families
  set enrolled_in_family_meal = true
  where id = p_family_id;

  for v_member in select value from jsonb_array_elements(p_members) loop
    v_first := trim(coalesce(v_member->>'first_name', ''));
    v_last := trim(coalesce(v_member->>'last_name', ''));

    if v_first = '' or v_last = '' then
      raise exception 'First and last name are required for every family member' using errcode = '22023';
    end if;

    insert into public.guests (
      external_id,
      first_name,
      last_name,
      full_name,
      preferred_name,
      housing_status,
      age_group,
      gender,
      location,
      notes,
      bicycle_description,
      shelter_guest
    ) values (
      coalesce(
        nullif(trim(v_member->>'external_id'), ''),
        'G' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))
      ),
      v_first,
      v_last,
      trim(concat_ws(' ', v_first, v_last)),
      coalesce(v_member->>'preferred_name', ''),
      coalesce(nullif(v_member->>'housing_status', '')::public.housing_status_enum, 'Unhoused'::public.housing_status_enum),
      coalesce(nullif(v_member->>'age_group', '')::public.age_group_enum, 'Child 0-17'::public.age_group_enum),
      coalesce(nullif(v_member->>'gender', '')::public.gender_enum, 'Unknown'::public.gender_enum),
      coalesce(nullif(v_member->>'location', ''), 'Mountain View'),
      coalesce(v_member->>'notes', ''),
      coalesce(v_member->>'bicycle_description', ''),
      coalesce((v_member->>'shelter_guest')::boolean, false)
    )
    returning * into v_guest;

    insert into public.guest_family_members (family_id, guest_id)
    values (p_family_id, v_guest.id)
    returning * into v_membership;

    v_guests := v_guests || jsonb_build_array(to_jsonb(v_guest));
    v_members := v_members || jsonb_build_array(to_jsonb(v_membership));
  end loop;

  return jsonb_build_object('guests', v_guests, 'members', v_members);
end;
$$;

grant execute on function public.create_family_members(uuid, jsonb) to authenticated, anon;

create index if not exists guests_banned_until_idx
  on public.guests (banned_until)
  where banned_until is not null;

-- Index for program-specific bans
create index if not exists guests_program_bans_idx on public.guests (banned_until)
  where banned_from_bicycle = true or banned_from_meals = true or banned_from_shower = true or banned_from_laundry = true;

-- Performance indexes for large guest tables (100k+ records)
create index if not exists guests_created_at_idx
  on public.guests (created_at desc);

create index if not exists guests_full_name_idx
  on public.guests (full_name);

create index if not exists guests_external_id_idx
  on public.guests (external_id);

-- RLS for guests table
alter table public.guests enable row level security;

drop policy if exists "Authenticated users can view guests" on public.guests;
create policy "Authenticated users can view guests"
  on public.guests for select
  to authenticated, anon
  using (true);

drop policy if exists "Authenticated users can manage guests" on public.guests;
create policy "Authenticated users can manage guests"
  on public.guests for all
  to authenticated, anon
  using (true)
  with check (true);

create or replace function public.save_guest_profile(
  p_guest_id uuid default null,
  p_guest_data jsonb default '{}'::jsonb
)
returns public.guests
language plpgsql
as $$
declare
  has_shelter_guest boolean;
  sql text;
  result public.guests;
begin
  select exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'guests'
      and column_name = 'shelter_guest'
  ) into has_shelter_guest;

  if (p_guest_data ? 'shelter_guest') and not has_shelter_guest then
    raise exception 'Column shelter_guest is not available on guests table';
  end if;

  if p_guest_id is null then
    sql := '
      insert into public.guests (
        external_id,
        first_name,
        last_name,
        full_name,
        preferred_name,
        housing_status,
        age_group,
        gender,
        location,
        notes,
        bicycle_description';
    if has_shelter_guest then
      sql := sql || ',
        shelter_guest';
    end if;
    sql := sql || '
      )
      values (
        coalesce(nullif($1->>''external_id'', ''''), gen_random_uuid()::text),
        coalesce($1->>''first_name'', ''''),
        coalesce($1->>''last_name'', ''''),
        coalesce(
          $1->>''full_name'',
          concat_ws('' '', coalesce($1->>''first_name'', ''''), coalesce($1->>''last_name'', ''''))
        ),
        coalesce($1->>''preferred_name'', ''''),
        coalesce(nullif($1->>''housing_status'', '''')::public.housing_status_enum, ''Unhoused''::public.housing_status_enum),
        coalesce(nullif($1->>''age_group'', '''')::public.age_group_enum, ''Adult 18-59''::public.age_group_enum),
        coalesce(nullif($1->>''gender'', '''')::public.gender_enum, ''Unknown''::public.gender_enum),
        coalesce($1->>''location'', ''Mountain View''),
        coalesce($1->>''notes'', ''''),
        coalesce($1->>''bicycle_description'', '''')';
    if has_shelter_guest then
      sql := sql || ',
        coalesce(($1->>''shelter_guest'')::boolean, false)';
    end if;
    sql := sql || '
      )
      returning *';
    execute sql using p_guest_data into result;
    if (p_guest_data ? 'shelter_guest') and has_shelter_guest then
      if result.shelter_guest is distinct from (p_guest_data->>'shelter_guest')::boolean then
        raise exception 'Failed to persist shelter_guest value';
      end if;
    end if;
    return result;
  end if;

  sql := '
    update public.guests
    set
      external_id = coalesce(nullif($2->>''external_id'', ''''), external_id),
      first_name = coalesce($2->>''first_name'', first_name),
      last_name = coalesce($2->>''last_name'', last_name),
      full_name = coalesce($2->>''full_name'', full_name),
      preferred_name = coalesce($2->>''preferred_name'', preferred_name),
      housing_status = coalesce(nullif($2->>''housing_status'', '''')::public.housing_status_enum, housing_status),
      age_group = coalesce(nullif($2->>''age_group'', '''')::public.age_group_enum, age_group),
      gender = coalesce(nullif($2->>''gender'', '''')::public.gender_enum, gender),
      location = coalesce($2->>''location'', location),
      notes = coalesce($2->>''notes'', notes),
      bicycle_description = coalesce($2->>''bicycle_description'', bicycle_description)';
  if has_shelter_guest then
    sql := sql || ',
      shelter_guest = coalesce(($2->>''shelter_guest'')::boolean, shelter_guest)';
  end if;
  sql := sql || '
    where id = $1
    returning *';

  execute sql using p_guest_id, p_guest_data into result;
  if not found then
    raise exception 'Guest not found';
  end if;
  if (p_guest_data ? 'shelter_guest') and has_shelter_guest then
    if result.shelter_guest is distinct from (p_guest_data->>'shelter_guest')::boolean then
      raise exception 'Failed to persist shelter_guest value';
    end if;
  end if;
  return result;
end;
$$;

-- 4. Program attendance & services
create table if not exists public.meal_attendance (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid references public.guests(id) on delete set null,
  picked_up_by_guest_id uuid references public.guests(id) on delete set null,  -- Tracks who physically picked up the meal (linked/proxy guest)
  meal_type public.meal_type_enum not null default 'guest',
  quantity smallint not null check (quantity > 0),
  served_on date not null,
  deduplication_key text unique default null,
  recorded_at timestamptz not null default now(),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_meal_attendance_updated_at on public.meal_attendance;
create trigger trg_meal_attendance_updated_at
before update on public.meal_attendance
for each row execute function public.touch_updated_at();

drop trigger if exists trg_meal_attendance_ban_guard on public.meal_attendance;
create trigger trg_meal_attendance_ban_guard
before insert or update on public.meal_attendance
for each row execute function public.ensure_guest_not_banned('meals');

-- Enforce one primary meal per guest per day
create unique index if not exists meal_attendance_guest_unique
  on public.meal_attendance (guest_id, served_on)
  where meal_type = 'guest';

-- Enforce daily meal limits (2 base, 2 extra, 4 total per guest per day) in
-- the database, serialized per guest+day with the same advisory-lock key the
-- check-in RPC uses, so parallel devices cannot exceed the limits.
create or replace function public.enforce_daily_meal_limits()
returns trigger
language plpgsql
as $$
declare
  base_count integer;
  extra_count integer;
begin
  if new.guest_id is null or new.meal_type not in ('guest', 'extra') then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(new.guest_id::text || ':' || new.served_on::text, 0));

  select
    coalesce(sum(quantity) filter (where meal_type = 'guest'), 0)::integer,
    coalesce(sum(quantity) filter (where meal_type = 'extra'), 0)::integer
  into base_count, extra_count
  from public.meal_attendance
  where guest_id = new.guest_id
    and served_on = new.served_on
    and id is distinct from new.id;

  if new.meal_type = 'guest' and base_count + new.quantity > 2 then
    raise exception 'MEAL_LIMIT_REACHED';
  end if;
  if new.meal_type = 'extra' and extra_count + new.quantity > 2 then
    raise exception 'MEAL_LIMIT_REACHED';
  end if;
  if base_count + extra_count + new.quantity > 4 then
    raise exception 'MEAL_LIMIT_REACHED';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_meal_attendance_daily_limits on public.meal_attendance;
create trigger trg_meal_attendance_daily_limits
  before insert or update of quantity, guest_id, served_on, meal_type
  on public.meal_attendance
  for each row execute function public.enforce_daily_meal_limits();

-- Performance indexes for meal attendance queries
create index if not exists meal_attendance_served_on_idx
  on public.meal_attendance (served_on desc);

create index if not exists meal_attendance_guest_id_idx
  on public.meal_attendance (guest_id);

create index if not exists meal_attendance_created_at_idx
  on public.meal_attendance (created_at desc);

create index if not exists meal_attendance_picked_up_by_idx
  on public.meal_attendance (picked_up_by_guest_id)
  where picked_up_by_guest_id is not null;

create index if not exists idx_meal_attendance_recent_meals
  on public.meal_attendance (served_on, guest_id)
  where guest_id is not null;

-- RLS for meal_attendance table
alter table public.meal_attendance enable row level security;

drop policy if exists "Authenticated users can view meal attendance" on public.meal_attendance;
create policy "Authenticated users can view meal attendance"
  on public.meal_attendance for select
  to authenticated, anon
  using (true);

drop policy if exists "Authenticated users can manage meal attendance" on public.meal_attendance;
create policy "Authenticated users can manage meal attendance"
  on public.meal_attendance for all
  to authenticated, anon
  using (true)
  with check (true);

create table if not exists public.shower_reservations (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid references public.guests(id) on delete cascade,
  scheduled_for date not null,
  scheduled_time text,  -- "07:30" etc; keep as text to match UI
  status public.shower_status_enum not null default 'booked',
  waitlist_position smallint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  note text
);

alter table public.shower_reservations replica identity full;

drop trigger if exists trg_shower_reservations_updated_at on public.shower_reservations;
create trigger trg_shower_reservations_updated_at
before update on public.shower_reservations
for each row execute function public.touch_updated_at();

drop trigger if exists trg_shower_reservations_ban_guard on public.shower_reservations;
create trigger trg_shower_reservations_ban_guard
before insert or update on public.shower_reservations
for each row execute function public.ensure_guest_not_banned('shower');

create unique index if not exists shower_one_per_day
  on public.shower_reservations (guest_id, scheduled_for);

-- Helps enforce max 2 per slot; also enforced by trg_shower_slot_capacity trigger
create index if not exists shower_slot_idx
  on public.shower_reservations (scheduled_for, scheduled_time);

-- Trigger: enforce max 2 guests per shower time slot
create or replace function public.check_shower_slot_capacity()
returns trigger as $$
declare
  slot_count integer;
  max_per_slot constant integer := 2;
begin
  if NEW.status not in ('booked', 'done') then
    return NEW;
  end if;
  if NEW.scheduled_time is null then
    return NEW;
  end if;

  select count(*) into slot_count
    from public.shower_reservations
   where scheduled_for  = NEW.scheduled_for
     and scheduled_time = NEW.scheduled_time
     and status in ('booked', 'done')
     and id != NEW.id;

  if slot_count >= max_per_slot then
    raise exception 'Shower slot % on % is full (%/% taken)',
      NEW.scheduled_time, NEW.scheduled_for, slot_count, max_per_slot;
  end if;

  return NEW;
end;
$$ language plpgsql;

drop trigger if exists trg_shower_slot_capacity on public.shower_reservations;
create trigger trg_shower_slot_capacity
  before insert or update on public.shower_reservations
  for each row execute function public.check_shower_slot_capacity();

-- Performance indexes for shower_reservations (from migration 004)
create index if not exists shower_scheduled_for_idx
  on public.shower_reservations (scheduled_for desc);

create index if not exists shower_created_at_idx
  on public.shower_reservations (created_at desc);

create index if not exists shower_guest_id_idx
  on public.shower_reservations (guest_id);

-- RLS for shower_reservations table
alter table public.shower_reservations enable row level security;

drop policy if exists "Authenticated users can view shower reservations" on public.shower_reservations;
create policy "Authenticated users can view shower reservations"
  on public.shower_reservations for select
  to authenticated, anon
  using (true);

drop policy if exists "Authenticated users can manage shower reservations" on public.shower_reservations;
create policy "Authenticated users can manage shower reservations"
  on public.shower_reservations for all
  to authenticated, anon
  using (true)
  with check (true);

create table if not exists public.laundry_bookings (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid references public.guests(id) on delete cascade,
  scheduled_for date not null,
  slot_label text,
  laundry_type text not null check (laundry_type in ('onsite','offsite')),
  bag_number text,
  status public.laundry_status_enum not null default 'waiting',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  note text
);

alter table public.laundry_bookings replica identity full;

drop trigger if exists trg_laundry_bookings_updated_at on public.laundry_bookings;
create trigger trg_laundry_bookings_updated_at
before update on public.laundry_bookings
for each row execute function public.touch_updated_at();

drop trigger if exists trg_laundry_bookings_ban_guard on public.laundry_bookings;
create trigger trg_laundry_bookings_ban_guard
before insert or update on public.laundry_bookings
for each row execute function public.ensure_guest_not_banned('laundry');

create unique index if not exists laundry_one_per_day
  on public.laundry_bookings (guest_id, scheduled_for);

-- Trigger: enforce max 1 guest per onsite laundry time slot
create or replace function public.check_laundry_slot_capacity()
returns trigger as $$
declare
  slot_count integer;
  max_per_slot constant integer := 1;
begin
  if NEW.laundry_type != 'onsite' then
    return NEW;
  end if;
  if NEW.slot_label is null then
    return NEW;
  end if;
  if NEW.status not in ('waiting', 'washer', 'dryer', 'done', 'picked_up') then
    return NEW;
  end if;

  -- Serialize per (date, slot) so parallel devices can't both see the slot
  -- empty under READ COMMITTED and double-book it.
  perform pg_advisory_xact_lock(hashtextextended('laundry_slot:' || NEW.scheduled_for::text || ':' || NEW.slot_label, 0));

  select count(*) into slot_count
    from public.laundry_bookings
   where scheduled_for = NEW.scheduled_for
     and slot_label    = NEW.slot_label
     and laundry_type  = 'onsite'
     and status in ('waiting', 'washer', 'dryer', 'done', 'picked_up')
     and id != NEW.id;

  if slot_count >= max_per_slot then
    raise exception 'Laundry slot % on % is already booked',
      NEW.slot_label, NEW.scheduled_for;
  end if;

  return NEW;
end;
$$ language plpgsql;

drop trigger if exists trg_laundry_slot_capacity on public.laundry_bookings;
create trigger trg_laundry_slot_capacity
  before insert or update on public.laundry_bookings
  for each row execute function public.check_laundry_slot_capacity();

-- Enforce the weekly laundry allowance (2 loads per guest per Monday-start
-- week) in the database. Only new counting entries are checked, so status
-- progression on existing bookings is never blocked.
create or replace function public.enforce_weekly_laundry_limit()
returns trigger
language plpgsql
as $$
declare
  week_start date;
  week_count integer;
  max_per_week constant integer := 2;
begin
  if new.guest_id is null or new.scheduled_for is null then
    return new;
  end if;
  if new.status in ('cancelled', 'no_show', 'waitlisted') then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and old.guest_id = new.guest_id
     and old.scheduled_for = new.scheduled_for
     and old.status not in ('cancelled', 'no_show', 'waitlisted') then
    return new;
  end if;

  week_start := date_trunc('week', new.scheduled_for)::date;

  perform pg_advisory_xact_lock(hashtextextended('laundry_week:' || new.guest_id::text || ':' || week_start::text, 0));

  select count(*) into week_count
  from public.laundry_bookings
  where guest_id = new.guest_id
    and scheduled_for >= week_start
    and scheduled_for < week_start + 7
    and status not in ('cancelled', 'no_show', 'waitlisted')
    and id is distinct from new.id;

  if week_count >= max_per_week then
    raise exception 'LAUNDRY_WEEKLY_LIMIT_REACHED';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_laundry_weekly_limit on public.laundry_bookings;
create trigger trg_laundry_weekly_limit
  before insert or update of status, guest_id, scheduled_for
  on public.laundry_bookings
  for each row execute function public.enforce_weekly_laundry_limit();

-- Performance indexes for laundry_bookings (from migration 004)
create index if not exists laundry_scheduled_for_idx
  on public.laundry_bookings (scheduled_for desc);

create index if not exists laundry_created_at_idx
  on public.laundry_bookings (created_at desc);

create index if not exists laundry_guest_id_idx
  on public.laundry_bookings (guest_id);

-- RLS for laundry_bookings table
alter table public.laundry_bookings enable row level security;

drop policy if exists "Authenticated users can view laundry bookings" on public.laundry_bookings;
create policy "Authenticated users can view laundry bookings"
  on public.laundry_bookings for select
  to authenticated, anon
  using (true);

drop policy if exists "Authenticated users can manage laundry bookings" on public.laundry_bookings;
create policy "Authenticated users can manage laundry bookings"
  on public.laundry_bookings for all
  to authenticated, anon
  using (true)
  with check (true);

create table if not exists public.blocked_slots (
  id uuid default gen_random_uuid() primary key,
  service_type text not null, -- 'shower' or 'laundry'
  slot_time text not null, -- e.g. '09:00', '10:30 - 12:00'
  date text not null, -- YYYY-MM-DD
  blocked_count integer check (blocked_count is null or blocked_count between 1 and 2), -- null = legacy fully blocked
  created_at timestamptz default now() not null,
  blocked_by uuid -- references auth.users(id) -- Optional: who blocked it
);

create index if not exists idx_blocked_slots_lookup 
  on public.blocked_slots(date, service_type);

create unique index if not exists uq_blocked_slots_slot
  on public.blocked_slots(service_type, slot_time, date);

alter table public.blocked_slots enable row level security;

drop policy if exists "Enable read access for authenticated users" on public.blocked_slots;
create policy "Enable read access for authenticated users"
  on public.blocked_slots for select
  to authenticated, anon
  using (true);

drop policy if exists "Enable insert access for authenticated users" on public.blocked_slots;
create policy "Enable insert access for authenticated users"
  on public.blocked_slots for insert
  to authenticated, anon
  with check (true);

drop policy if exists "Enable delete access for authenticated users" on public.blocked_slots;
create policy "Enable delete access for authenticated users"
  on public.blocked_slots for delete
  to authenticated, anon
  using (true);

drop policy if exists "Enable update access for authenticated users" on public.blocked_slots;
create policy "Enable update access for authenticated users"
  on public.blocked_slots for update
  to authenticated, anon
  using (true)
  with check (true);

create table if not exists public.bicycle_repairs (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid references public.guests(id) on delete set null,
  requested_at timestamptz not null default now(),
  repair_type text,
  repair_types text[] not null,
  completed_repairs text[] not null default array[]::text[],
  notes text,
  status public.bicycle_repair_status_enum not null default 'pending',
  priority integer not null default 0,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint bicycle_repairs_requires_repair_types check (cardinality(repair_types) > 0)
);

drop trigger if exists trg_bicycle_repairs_updated_at on public.bicycle_repairs;
create trigger trg_bicycle_repairs_updated_at
before update on public.bicycle_repairs
for each row execute function public.touch_updated_at();

drop trigger if exists trg_bicycle_repairs_ban_guard on public.bicycle_repairs;
create trigger trg_bicycle_repairs_ban_guard
before insert or update on public.bicycle_repairs
for each row execute function public.ensure_guest_not_banned('bicycle repairs');

-- Performance indexes for bicycle_repairs (from migration 004)
create index if not exists bicycle_requested_at_idx
  on public.bicycle_repairs (requested_at desc);

create index if not exists bicycle_guest_id_idx
  on public.bicycle_repairs (guest_id);

create index if not exists bicycle_status_idx
  on public.bicycle_repairs (status);

-- RLS for bicycle_repairs table
alter table public.bicycle_repairs enable row level security;

drop policy if exists "Authenticated users can view bicycle repairs" on public.bicycle_repairs;
create policy "Authenticated users can view bicycle repairs"
  on public.bicycle_repairs for select
  to authenticated, anon
  using (true);

drop policy if exists "Authenticated users can manage bicycle repairs" on public.bicycle_repairs;
create policy "Authenticated users can manage bicycle repairs"
  on public.bicycle_repairs for all
  to authenticated, anon
  using (true)
  with check (true);

create table if not exists public.holiday_visits (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid references public.guests(id) on delete cascade,
  served_at timestamptz not null default now(),
  visit_date date,
  created_at timestamptz not null default now()
);

drop trigger if exists trg_holiday_visits_ban_guard on public.holiday_visits;
create trigger trg_holiday_visits_ban_guard
before insert or update on public.holiday_visits
for each row execute function public.ensure_guest_not_banned('holiday');

-- One holiday visit per guest per day
create unique index if not exists holiday_visits_one_per_guest_per_day
  on public.holiday_visits (guest_id, visit_date)
  where visit_date is not null;

-- Performance indexes for holiday_visits (from migration 004)
create index if not exists holiday_served_at_idx
  on public.holiday_visits (served_at desc);

create index if not exists holiday_created_at_idx
  on public.holiday_visits (created_at desc);

create index if not exists holiday_guest_id_idx
  on public.holiday_visits (guest_id);

-- RLS for holiday_visits table
alter table public.holiday_visits enable row level security;

drop policy if exists "Authenticated users can view holiday visits" on public.holiday_visits;
create policy "Authenticated users can view holiday visits"
  on public.holiday_visits for select
  to authenticated, anon
  using (true);

drop policy if exists "Authenticated users can manage holiday visits" on public.holiday_visits;
create policy "Authenticated users can manage holiday visits"
  on public.holiday_visits for all
  to authenticated, anon
  using (true)
  with check (true);

create table if not exists public.haircut_visits (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid references public.guests(id) on delete cascade,
  served_at timestamptz not null default now(),
  service_date date,
  slot_time time,
  stylist_name text,
  status public.haircut_status_enum not null default 'assigned',
  notes text,
  photo_waiver_signed_at timestamptz,
  before_photo_captured boolean not null default false,
  after_photo_captured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_haircut_visits_updated_at on public.haircut_visits;
create trigger trg_haircut_visits_updated_at
before update on public.haircut_visits
for each row execute function public.touch_updated_at();

drop trigger if exists trg_haircut_visits_ban_guard on public.haircut_visits;
create trigger trg_haircut_visits_ban_guard
before insert or update on public.haircut_visits
for each row execute function public.ensure_guest_not_banned('haircut');

-- Performance indexes for haircut_visits (from migration 004)
create index if not exists haircut_served_at_idx
  on public.haircut_visits (served_at desc);

create index if not exists haircut_created_at_idx
  on public.haircut_visits (created_at desc);

create index if not exists haircut_guest_id_idx
  on public.haircut_visits (guest_id);

create index if not exists haircut_visits_service_date_status_idx
  on public.haircut_visits (service_date, status);

create unique index if not exists haircut_visits_schedule_unique
  on public.haircut_visits (service_date, slot_time, stylist_name)
  where service_date is not null
    and slot_time is not null
    and stylist_name is not null
    and status in ('assigned', 'waiting', 'done');

-- Enforce at most one active haircut visit per guest per day
create unique index if not exists haircut_visits_one_per_guest_per_day
  on public.haircut_visits (
    guest_id,
    coalesce(service_date, (served_at at time zone 'America/Los_Angeles')::date)
  )
  where status in ('assigned', 'waiting', 'done');

alter table public.haircut_visits replica identity full;

-- RLS for haircut_visits table
alter table public.haircut_visits enable row level security;

drop policy if exists "Authenticated users can view haircut visits" on public.haircut_visits;
create policy "Authenticated users can view haircut visits"
  on public.haircut_visits for select
  to authenticated, anon
  using (true);

drop policy if exists "Authenticated users can manage haircut visits" on public.haircut_visits;
create policy "Authenticated users can manage haircut visits"
  on public.haircut_visits for all
  to authenticated, anon
  using (true)
  with check (true);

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

create table if not exists public.items_distributed (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid references public.guests(id) on delete cascade,
  item_key text not null,          -- 'tshirt','sleeping_bag','backpack','tent','flip_flops','jacket', etc.
  distributed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

comment on table public.items_distributed is 'Track distribution of items (t-shirt, sleeping_bag, backpack, tent, flip_flops, jacket, etc). 
Jacket has special 15-day validity - guests can receive another jacket 15+ days after distribution.
Other items use app logic for frequency limits.';

comment on column public.items_distributed.item_key is 'Item type: tshirt, sleeping_bag, backpack, tent, flip_flops, jacket, etc. 
Jacket items become available again after 15 days (distributed_at + 15 days).';

drop trigger if exists trg_items_distributed_ban_guard on public.items_distributed;
create trigger trg_items_distributed_ban_guard
before insert or update on public.items_distributed
for each row execute function public.ensure_guest_not_banned('items');

create index if not exists items_distributed_lookup
  on public.items_distributed (guest_id, item_key, distributed_at desc);

-- Jacket-specific index for faster lookups (from migration 007_add_jacket_tracking)
create index if not exists items_distributed_jacket_lookup
  on public.items_distributed (guest_id, item_key, distributed_at desc)
  where item_key = 'jacket';

-- RLS for items_distributed table
alter table public.items_distributed enable row level security;

drop policy if exists "Authenticated users can view items distributed" on public.items_distributed;
create policy "Authenticated users can view items distributed"
  on public.items_distributed for select
  to authenticated, anon
  using (true);

drop policy if exists "Authenticated users can manage items distributed" on public.items_distributed;
create policy "Authenticated users can manage items distributed"
  on public.items_distributed for all
  to authenticated, anon
  using (true)
  with check (true);

create table if not exists public.donations (
  id uuid primary key default gen_random_uuid(),
  donation_type public.donation_type_enum not null,
  item_name text not null,
  trays numeric(6,2) not null default 0,
  weight_lbs numeric(6,2) not null default 0,
  servings numeric(8,2) default 0,
  temperature text,
  donor text not null,
  donated_at timestamptz not null default now(),
  date_key date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_donations_updated_at on public.donations;
create trigger trg_donations_updated_at
before update on public.donations
for each row execute function public.touch_updated_at();

-- Function to compute date_key from donated_at timestamp in Pacific timezone
-- Only sets date_key if not already provided (client can send it explicitly)
create or replace function public.set_donation_date_key()
returns trigger as $$
begin
  -- Only compute if date_key is not already set
  if new.date_key is null then
    new.date_key := (new.donated_at at time zone 'America/Los_Angeles')::date;
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_donations_set_date_key on public.donations;
create trigger trg_donations_set_date_key
before insert or update on public.donations
for each row execute function public.set_donation_date_key();

create index if not exists donations_date_key_idx
  on public.donations (date_key desc);

-- RLS for donations table
alter table public.donations enable row level security;

drop policy if exists "Authenticated users can view donations" on public.donations;
create policy "Authenticated users can view donations"
  on public.donations for select
  to authenticated, anon
  using (true);

drop policy if exists "Authenticated users can manage donations" on public.donations;
create policy "Authenticated users can manage donations"
  on public.donations for all
  to authenticated, anon
  using (true)
  with check (true);

-- 5. Settings store (single row replacing Firestore doc appSettings/global)
create table if not exists public.app_settings (
  id text primary key default 'global',
  site_name text not null default 'Hope''s Corner',
  max_onsite_laundry_slots smallint not null default 5,
  enable_offsite_laundry boolean not null default true,
  auto_meal_additions_enabled boolean not null default true,
  ui_density text not null default 'comfortable',
  show_charts boolean not null default true,
  default_report_days smallint not null default 7,
  donation_autofill boolean not null default true,
  default_donation_type public.donation_type_enum not null default 'Protein',
  targets jsonb not null default jsonb_build_object(
    'monthlyMeals', 1500,
    'yearlyMeals', 18000,
    'monthlyShowers', 300,
    'yearlyShowers', 3600,
    'monthlyLaundry', 200,
    'yearlyLaundry', 2400,
    'monthlyBicycles', 50,
    'yearlyBicycles', 600,
    'monthlyHaircuts', 100,
    'yearlyHaircuts', 1200,
    'monthlyHolidays', 80,
    'yearlyHolidays', 960
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- RLS for app_settings table
alter table public.app_settings enable row level security;

drop policy if exists "Authenticated users can view app settings" on public.app_settings;
create policy "Authenticated users can view app settings"
  on public.app_settings for select
  to authenticated, anon
  using (true);

drop policy if exists "Authenticated users can manage app settings" on public.app_settings;
create policy "Authenticated users can manage app settings"
  on public.app_settings for all
  to authenticated, anon
  using (true)
  with check (true);

drop trigger if exists trg_app_settings_updated_at on public.app_settings;
create trigger trg_app_settings_updated_at
before update on public.app_settings
for each row execute function public.touch_updated_at();

-- Seed the single settings row (safe upsert)
insert into public.app_settings (id) values ('global')
on conflict (id) do nothing;

-- 6. Optional sync metadata table (handy if you persist SupabaseSync state)
create table if not exists public.sync_state (
  id uuid primary key default gen_random_uuid(),
  table_name text not null,
  last_synced_at timestamptz not null default now(),
  last_error text,
  payload jsonb,
  constraint sync_state_unique_table unique (table_name)
);

-- RLS for sync_state table
alter table public.sync_state enable row level security;

drop policy if exists "Authenticated users can view sync state" on public.sync_state;
create policy "Authenticated users can view sync state"
  on public.sync_state for select
  to authenticated, anon
  using (true);

drop policy if exists "Authenticated users can manage sync state" on public.sync_state;
create policy "Authenticated users can manage sync state"
  on public.sync_state for all
  to authenticated, anon
  using (true)
  with check (true);

-- 7. Service waivers (from migrations)
-- Track if a guest has an active waiver for shower, laundry, or bicycle
create table if not exists public.service_waivers (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid not null references public.guests(id) on delete cascade,
  service_type text not null check (service_type in ('shower', 'laundry', 'bicycle')),
  signed_at timestamptz not null default now(),
  dismissed_at timestamptz,
  dismissed_by_user_id uuid,
  dismissed_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.service_waivers is 'Tracks service waivers for shower, laundry, and bicycle programs. Each waiver is valid for one calendar year.';

drop trigger if exists trg_service_waivers_updated_at on public.service_waivers;
create trigger trg_service_waivers_updated_at
before update on public.service_waivers
for each row execute function public.touch_updated_at();

-- Indexes to speed up waiver queries
create index if not exists service_waivers_guest_idx
  on public.service_waivers (guest_id);

create index if not exists service_waivers_service_type_idx
  on public.service_waivers (service_type);

-- Enforce a single active waiver (no dismissed_at) per guest, per service
create unique index if not exists service_waivers_unique_active_idx
  on public.service_waivers (guest_id, service_type)
  where dismissed_at is null;

-- View for guests needing waivers (yearly logic applied below)
drop view if exists public.guests_needing_waivers cascade;
create or replace view public.guests_needing_waivers as
select distinct g.id,
  g.external_id,
  g.full_name,
  g.preferred_name,
  'shower' as service_type
from public.guests g
where 
  exists (
    select 1 from public.shower_reservations sr
    where sr.guest_id = g.id 
      and sr.scheduled_for >= date_trunc('year', now())::date
  ) 
  and (
    not exists (
      select 1 from public.service_waivers sw
      where sw.guest_id = g.id 
        and sw.service_type = 'shower'
    )
    or
    exists (
      select 1 from public.service_waivers sw
      where sw.guest_id = g.id
        and sw.service_type = 'shower'
        and sw.dismissed_at < date_trunc('year', now())::date
    )
  )
union all
select distinct g.id,
  g.external_id,
  g.full_name,
  g.preferred_name,
  'laundry' as service_type
from public.guests g
where 
  exists (
    select 1 from public.laundry_bookings lb
    where lb.guest_id = g.id
      and lb.scheduled_for >= date_trunc('year', now())::date
  )
  and (
    not exists (
      select 1 from public.service_waivers sw
      where sw.guest_id = g.id 
        and sw.service_type = 'laundry'
    )
    or
    exists (
      select 1 from public.service_waivers sw
      where sw.guest_id = g.id
        and sw.service_type = 'laundry'
        and sw.dismissed_at < date_trunc('year', now())::date
    )
  )
union all
select distinct g.id,
  g.external_id,
  g.full_name,
  g.preferred_name,
  'bicycle' as service_type
from public.guests g
where 
  exists (
    select 1 from public.bicycle_repairs br
    where br.guest_id = g.id
      and br.requested_at >= date_trunc('year', now())
  )
  and (
    not exists (
      select 1 from public.service_waivers sw
      where sw.guest_id = g.id 
        and sw.service_type = 'bicycle'
    )
    or
    exists (
      select 1 from public.service_waivers sw
      where sw.guest_id = g.id
        and sw.service_type = 'bicycle'
        and sw.dismissed_at < date_trunc('year', now())::date
    )
  );

-- Helper functions for waivers
-- has_active_waiver: checks if a guest has an acknowledged waiver for THIS calendar year
-- When staff confirms a waiver is signed, dismiss_waiver() sets dismissed_at = now()
-- So an "active" waiver is one where dismissed_at IS NOT NULL (was acknowledged) AND dismissed_at >= year_start
create or replace function public.has_active_waiver(
  p_guest_id uuid,
  p_service_type text
) returns boolean as $$
declare
  v_year_start timestamptz;
begin
  v_year_start := date_trunc('year', now());
  -- A waiver is "active" if it was dismissed (acknowledged) this year
  return exists (
    select 1
    from public.service_waivers sw
    where sw.guest_id = p_guest_id
      and sw.service_type = p_service_type
      and sw.dismissed_at is not null
      and sw.dismissed_at >= v_year_start
  );
end;
$$ language plpgsql stable;

-- Drop existing function first (may have different return type from migrations)
drop function if exists public.dismiss_waiver(uuid, text, text);
create or replace function public.dismiss_waiver(
  p_guest_id uuid,
  p_service_type text,
  p_dismissed_reason text default 'signed_by_staff'
) returns void as $$
begin
  insert into public.service_waivers (
    guest_id,
    service_type,
    signed_at,
    dismissed_at,
    dismissed_reason
  ) values (
    p_guest_id,
    p_service_type,
    now(),
    now(),
    p_dismissed_reason
  )
  on conflict (guest_id, service_type) where dismissed_at is null
  do update set
    dismissed_at = now(),
    dismissed_reason = p_dismissed_reason;
end;
$$ language plpgsql;

-- Check if a guest needs a waiver reminder for a service
-- Uses scheduled_for date (when service is scheduled) rather than created_at
create or replace function public.guest_needs_waiver_reminder(
  p_guest_id uuid,
  p_service_type text
) returns boolean as $$
declare
  v_year_start date;
begin
  v_year_start := date_trunc('year', now())::date;
  
  -- Check for bicycle service type
  if p_service_type = 'bicycle' then
    -- Check if guest has any bicycle repair this year
    if not exists (
      select 1 from public.bicycle_repairs br
      where br.guest_id = p_guest_id
        and br.requested_at >= v_year_start
    ) then
      return false;
    end if;
    
    -- Check for existing waiver this year
    if exists (
      select 1 from public.service_waivers sw
      where sw.guest_id = p_guest_id
        and sw.service_type = 'bicycle'
        and sw.dismissed_at >= v_year_start
    ) then
      return false;
    end if;
    
    return true;
  end if;
  
  -- Original logic for shower
  if p_service_type = 'shower' then
    if not exists (
      select 1 from public.shower_reservations sr
      where sr.guest_id = p_guest_id
        and sr.scheduled_for >= v_year_start
    ) then
      return false;
    end if;
    
    if exists (
      select 1 from public.service_waivers sw
      where sw.guest_id = p_guest_id
        and sw.service_type = 'shower'
        and sw.dismissed_at >= v_year_start
    ) then
      return false;
    end if;
    
    return true;
  end if;
  
  -- Original logic for laundry
  if p_service_type = 'laundry' then
    if not exists (
      select 1 from public.laundry_bookings lb
      where lb.guest_id = p_guest_id
        and lb.scheduled_for >= v_year_start
    ) then
      return false;
    end if;
    
    if exists (
      select 1 from public.service_waivers sw
      where sw.guest_id = p_guest_id
        and sw.service_type = 'laundry'
        and sw.dismissed_at >= v_year_start
    ) then
      return false;
    end if;
    
    return true;
  end if;
  
  return false;
end;
$$ language plpgsql stable;

create or replace function public.reset_waivers_for_new_year()
returns table (reset_count integer) as $$
declare
  v_reset_count integer;
begin
  delete from public.service_waivers
  where dismissed_at is not null
    and dismissed_at < date_trunc('year', now())::date;
  get diagnostics v_reset_count = row_count;
  return query select v_reset_count;
end;
$$ language plpgsql;

-- RLS policies for service_waivers
alter table public.service_waivers enable row level security;

-- Allow authenticated and anon users to read waivers (anon needed for Firebase proxy)
drop policy if exists "Authenticated users can view waivers" on public.service_waivers;
create policy "Authenticated users can view waivers"
  on public.service_waivers for select
  to authenticated, anon
  using (true);

-- Allow authenticated and anon users to manage waivers
drop policy if exists "Authenticated users can manage waivers" on public.service_waivers;
create policy "Authenticated users can manage waivers"
  on public.service_waivers for all
  to authenticated, anon
  using (true)
  with check (true);

-- 8. Blocked slots cleanup function (from migration 009)
-- Function to clean up old blocked slots (older than 7 days)
create or replace function public.cleanup_old_blocked_slots()
returns integer as $$
declare
  deleted_count integer;
begin
  delete from public.blocked_slots
  where date::date < current_date - interval '7 days';
  
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$ language plpgsql;

comment on function public.cleanup_old_blocked_slots() is 'Removes blocked slots older than 7 days';

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  role text not null default 'checkin' check (role in ('checkin', 'staff', 'admin', 'board', 'bicycle')),
  full_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- RLS for profiles table
alter table public.profiles enable row level security;

-- Users can view all profiles (needed for app functionality)
drop policy if exists "Authenticated users can view profiles" on public.profiles;
create policy "Authenticated users can view profiles"
  on public.profiles for select
  to authenticated
  using (true);

-- Users can only update their own profile
drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Only allow insert for the user's own profile (typically via trigger on auth.users)
drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
before update on public.profiles
for each row execute function public.touch_updated_at();

-- ============================================
-- 9. SLOT CAPACITY CONSTRAINTS
-- Prevents race conditions when multiple staff book the same slot simultaneously
-- ============================================

-- ATOMIC SHOWER BOOKING RPC
-- Serializes access per slot via advisory lock, checks capacity, inserts.
create or replace function public.book_shower_slot(
    p_guest_id uuid,
    p_scheduled_for date,
    p_scheduled_time text,
    p_status text default 'booked'
)
returns setof public.shower_reservations
language plpgsql
as $$
declare
    v_count integer;
    v_existing_id uuid;
    v_existing_status public.shower_status_enum;
    v_max_capacity constant integer := 2;
    v_blocked_count integer;
    v_effective_capacity integer;
begin
    perform pg_advisory_xact_lock(
        hashtextextended(p_scheduled_for::text || '_' || coalesce(p_scheduled_time, ''), 0)
    );

    if p_scheduled_time is not null then
        select (case when blocked_count is null then 2 else blocked_count end)
          into v_blocked_count
          from public.blocked_slots
         where date = p_scheduled_for::text
           and service_type = 'shower'
           and slot_time = p_scheduled_time
         limit 1;
        v_effective_capacity := greatest(0, v_max_capacity - coalesce(v_blocked_count, 0));
        if v_effective_capacity = 0 then
            raise exception 'SLOT_BLOCKED: Shower slot % on % is blocked',
                p_scheduled_time, p_scheduled_for;
        end if;
    else
        v_effective_capacity := v_max_capacity;
    end if;

    select id, status
    into v_existing_id, v_existing_status
    from public.shower_reservations
    where guest_id = p_guest_id
      and scheduled_for = p_scheduled_for
    for update;

    if v_existing_id is not null and v_existing_status not in ('cancelled', 'no_show', 'waitlisted') then
        raise exception 'This guest already has a shower reservation for this date.';
    end if;

    select count(*) into v_count
    from public.shower_reservations
    where scheduled_for  = p_scheduled_for
      and scheduled_time = p_scheduled_time
      and status in ('booked', 'done')
      and (v_existing_id is null or id <> v_existing_id);

    if v_count >= v_effective_capacity then
        raise exception 'This shower slot is full (%/%). Please choose another time.',
            v_count, v_effective_capacity;
    end if;

    if v_existing_id is not null then
        return query
        update public.shower_reservations
        set scheduled_time = p_scheduled_time,
            status = p_status::public.shower_status_enum
        where id = v_existing_id
        returning *;
    else
        return query
        insert into public.shower_reservations
            (guest_id, scheduled_for, scheduled_time, status)
        values
            (p_guest_id, p_scheduled_for, p_scheduled_time, p_status::public.shower_status_enum)
        returning *;
    end if;
end;
$$;

comment on function public.book_shower_slot(uuid, date, text, text) is
'Atomically books a shower slot, reusing a waitlisted or cancelled/no-show reservation for the same guest and date. Fully blocked times raise SLOT_BLOCKED; half-blocked times enforce their single remaining spot with the slot-full error.';

-- SHOWER SLOT CAPACITY CONSTRAINT (safety-net trigger)
-- Limits to 2 guests per slot (or 1 when half-blocked), uses advisory lock for concurrency safety
create or replace function public.check_shower_slot_capacity()
returns trigger as $$
declare
    v_slot_count integer;
    v_blocked_count integer;
    v_effective_capacity integer;
begin
    if NEW.status not in ('booked', 'done') or NEW.scheduled_time is null then
        return NEW;
    end if;

    if TG_OP = 'UPDATE' then
        if OLD.status in ('booked', 'done')
           and NEW.guest_id is not distinct from OLD.guest_id
           and NEW.scheduled_for is not distinct from OLD.scheduled_for
           and NEW.scheduled_time is not distinct from OLD.scheduled_time then
            return NEW;
        end if;
    end if;

    perform pg_advisory_xact_lock(
        hashtextextended(NEW.scheduled_for::text || '_' || NEW.scheduled_time, 0)
    );

    select coalesce(bs.blocked_count, 2) into v_blocked_count
      from public.blocked_slots bs
     where bs.date = NEW.scheduled_for::text
       and bs.service_type = 'shower'
       and bs.slot_time = NEW.scheduled_time;
    v_effective_capacity := greatest(0, 2 - coalesce(v_blocked_count, 0));

    select count(*) into v_slot_count
      from public.shower_reservations sr
     where sr.scheduled_for = NEW.scheduled_for
       and sr.scheduled_time = NEW.scheduled_time
       and sr.status in ('booked', 'done')
       and sr.id <> NEW.id;
    if v_slot_count >= v_effective_capacity then
        raise exception 'Shower slot % on % is full (%/% taken)',
            NEW.scheduled_time, NEW.scheduled_for, v_slot_count, v_effective_capacity;
    end if;
    return NEW;
end;
$$ language plpgsql;

drop trigger if exists trg_shower_slot_capacity on public.shower_reservations;
create trigger trg_shower_slot_capacity
before insert or update on public.shower_reservations
for each row execute function public.check_shower_slot_capacity();

comment on function public.check_shower_slot_capacity() is 
'Trigger function to enforce max 2 guests per shower time slot. Uses advisory lock to prevent race conditions.';

-- Blocked-slot enforcement: no new/changed booking may occupy a fully blocked slot.
-- Half-blocked slots (blocked_count = 1) are admitted here; the capacity
-- trigger enforces their single remaining spot.
-- Closing/void transitions are exempt so End-of-Day cancel never fails.
create or replace function public.check_shower_blocked_slot()
returns trigger as $$
begin
    if NEW.scheduled_time is null or NEW.status in ('cancelled', 'no_show', 'waitlisted') then
        return NEW;
    end if;
    if TG_OP = 'UPDATE' then
        if OLD.status in ('booked', 'done')
           and NEW.guest_id is not distinct from OLD.guest_id
           and NEW.scheduled_for is not distinct from OLD.scheduled_for
           and NEW.scheduled_time is not distinct from OLD.scheduled_time then
            return NEW;
        end if;
    end if;
    if exists (
        select 1 from public.blocked_slots bs
         where bs.date = NEW.scheduled_for::text
           and bs.service_type = 'shower'
           and bs.slot_time = NEW.scheduled_time
           and coalesce(bs.blocked_count, 2) >= 2
    ) then
        raise exception 'SLOT_BLOCKED: Shower slot % on % is blocked', NEW.scheduled_time, NEW.scheduled_for;
    end if;
    return NEW;
end;
$$ language plpgsql;

drop trigger if exists trg_shower_blocked_slot on public.shower_reservations;
create trigger trg_shower_blocked_slot
before insert or update of status, scheduled_time, scheduled_for, guest_id
on public.shower_reservations
for each row execute function public.check_shower_blocked_slot();

create or replace function public.check_laundry_blocked_slot()
returns trigger as $$
begin
    if NEW.laundry_type <> 'onsite' or NEW.slot_label is null
       or NEW.status in ('cancelled', 'no_show', 'waitlisted') then
        return NEW;
    end if;
    if TG_OP = 'UPDATE' then
        if OLD.status in ('waiting', 'washer', 'dryer', 'done', 'picked_up')
           and NEW.guest_id is not distinct from OLD.guest_id
           and NEW.scheduled_for is not distinct from OLD.scheduled_for
           and NEW.slot_label is not distinct from OLD.slot_label
           and NEW.laundry_type is not distinct from OLD.laundry_type then
            return NEW;
        end if;
    end if;
    if exists (
        select 1 from public.blocked_slots bs
         where bs.date = NEW.scheduled_for::text
           and bs.service_type = 'laundry'
           and bs.slot_time = NEW.slot_label
    ) then
        raise exception 'SLOT_BLOCKED: Laundry slot % on % is blocked', NEW.slot_label, NEW.scheduled_for;
    end if;
    return NEW;
end;
$$ language plpgsql;

drop trigger if exists trg_laundry_blocked_slot on public.laundry_bookings;
create trigger trg_laundry_blocked_slot
before insert or update of status, slot_label, scheduled_for, laundry_type, guest_id
on public.laundry_bookings
for each row execute function public.check_laundry_blocked_slot();

-- LAUNDRY SLOT CAPACITY CONSTRAINT
-- Limits to 1 guest per slot for onsite laundry (canonical: matches the app
-- constant MAX_GUESTS_PER_LAUNDRY_SLOT and the concurrency-hardening
-- migration; a stale duplicate definition with max 2 used to live below).
create or replace function public.check_laundry_slot_capacity()
returns trigger as $$
declare
    slot_count integer;
    max_per_slot constant integer := 1; -- 1 guest per onsite laundry slot
begin
    -- Only check for onsite laundry with a slot
    if new.laundry_type = 'onsite' and new.slot_label is not null then
        -- Only check occupying statuses
        if new.status in ('waiting', 'washer', 'dryer', 'done', 'picked_up') then
            perform pg_advisory_xact_lock(hashtextextended('laundry_slot:' || new.scheduled_for::text || ':' || new.slot_label, 0));
            -- Count existing occupying bookings for this slot
            select count(*) into slot_count
            from public.laundry_bookings
            where scheduled_for = new.scheduled_for
              and slot_label = new.slot_label
              and laundry_type = 'onsite'
              and status in ('waiting', 'washer', 'dryer', 'done', 'picked_up')
              and id != new.id;

            if slot_count >= max_per_slot then
                raise exception 'Laundry slot % on % is already booked',
                    new.slot_label, new.scheduled_for;
            end if;
        end if;
    end if;

    return new;
end;
$$ language plpgsql;

drop trigger if exists trg_laundry_slot_capacity on public.laundry_bookings;
create trigger trg_laundry_slot_capacity
before insert or update on public.laundry_bookings
for each row execute function public.check_laundry_slot_capacity();

comment on function public.check_laundry_slot_capacity() is
'Trigger function to enforce max 1 guest per laundry time slot for onsite laundry. Prevents race conditions when multiple staff book simultaneously.';

-- HELPER FUNCTION: Get available shower slots
-- Returns slots that have capacity available
create or replace function public.get_available_shower_slots(
    check_date date,
    max_per_slot integer default 2
)
returns table (slot_time text, current_count bigint, available_spots integer)
language sql
as $$
    with all_slots as (
        select to_char(t.slot, 'HH24:MI') as time_slot
          from generate_series(
            check_date + case when extract(isodow from check_date) = 6 then time '08:30' else time '07:30' end,
            check_date + case when extract(isodow from check_date) = 6 then time '13:30' else time '12:00' end,
            interval '30 minutes'
          ) as t(slot)
    ), booked as (
        select sr.scheduled_time, count(*) as booked_count
          from public.shower_reservations sr
         where sr.scheduled_for = check_date and sr.status in ('booked', 'done')
         group by sr.scheduled_time
    )
    select s.time_slot, coalesce(b.booked_count, 0),
           greatest(0, max_per_slot - coalesce(b.booked_count, 0)
             - case when bs.id is null then 0 else coalesce(bs.blocked_count, max_per_slot) end)::integer
      from all_slots s
      left join booked b on b.scheduled_time = s.time_slot
      left join public.blocked_slots bs on bs.service_type = 'shower'
          and bs.date = check_date::text and bs.slot_time = s.time_slot
     order by s.time_slot;
$$;

-- HELPER FUNCTION: Get available laundry slots
-- Returns slots that have capacity available
create or replace function public.get_available_laundry_slots(
    check_date date,
    max_per_slot integer default 1
)
returns table (
    slot_label text,
    current_count bigint,
    available_spots integer
) as $$
begin
    return query
    with all_slots as (
        -- Generate common time slots
        select unnest(array[
            '07:30', '08:00', '08:30', '09:00', '09:30', 
            '10:00', '10:30', '11:00'
        ]) as time_slot
    ),
    booked_slots as (
        select 
            lb.slot_label as slot,
            count(*) as booked_count
        from public.laundry_bookings lb
        where lb.scheduled_for = check_date
          and lb.laundry_type = 'onsite'
          and lb.status in ('waiting', 'washer', 'dryer', 'done', 'picked_up')
          and lb.slot_label is not null
        group by lb.slot_label
    )
    select 
        all_slots.time_slot as slot_label,
        coalesce(booked_slots.booked_count, 0) as current_count,
        (max_per_slot - coalesce(booked_slots.booked_count, 0))::integer as available_spots
    from all_slots
    left join booked_slots on all_slots.time_slot = booked_slots.slot
    order by all_slots.time_slot;
end;
$$ language plpgsql;

-- ============================================
-- 9b. DAILY NOTES (for operational context in analytics)
-- Stores per-day-per-service notes explaining data anomalies
-- ============================================

create table if not exists public.daily_notes (
  id uuid primary key default gen_random_uuid(),
  note_date date not null,
  note_end_date date,
  service_type text not null check (service_type in ('meals', 'showers', 'laundry', 'general')),
  note_text text not null,
  created_by text,
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  
  constraint daily_notes_unique_per_day unique (note_date, service_type),
  constraint daily_notes_end_date_check check (note_end_date is null or note_end_date >= note_date)
);

comment on table public.daily_notes is 'Stores daily operational notes for meals, showers, laundry, and general services to explain data anomalies in reports.';

drop trigger if exists trg_daily_notes_updated_at on public.daily_notes;
create trigger trg_daily_notes_updated_at
before update on public.daily_notes
for each row execute function public.touch_updated_at();

-- Performance indexes
create index if not exists daily_notes_date_idx on public.daily_notes (note_date desc);
create index if not exists daily_notes_service_date_idx on public.daily_notes (service_type, note_date desc);

-- RLS policies
alter table public.daily_notes enable row level security;

drop policy if exists "Authenticated users can view daily notes" on public.daily_notes;
create policy "Authenticated users can view daily notes"
  on public.daily_notes for select
  to authenticated, anon
  using (true);

drop policy if exists "Authenticated users can manage daily notes" on public.daily_notes;
create policy "Authenticated users can manage daily notes"
  on public.daily_notes for all
  to authenticated, anon
  using (true)
  with check (true);

-- ============================================
-- 9b. DAILY WEATHER
-- ============================================

create table if not exists public.daily_weather (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  location text not null default 'Mountain View, CA',
  temp_high numeric(5, 1) not null,
  temp_low numeric(5, 1) not null,
  temp_unit text not null default 'F',
  weather_code integer,
  condition text not null,
  condition_category text not null check (condition_category in ('sunny', 'cloudy', 'rain', 'fog', 'snow', 'other')),
  precipitation_sum numeric(5, 2) not null default 0.0,
  has_rain boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint daily_weather_unique_date_loc unique (date, location)
);

comment on table public.daily_weather is 'Stores daily weather observations and forecasts for Mountain View to correlate weather patterns with guest attendance.';

drop trigger if exists trg_daily_weather_updated_at on public.daily_weather;
create trigger trg_daily_weather_updated_at
before update on public.daily_weather
for each row execute function public.touch_updated_at();

create index if not exists daily_weather_date_idx on public.daily_weather (date desc);
create index if not exists daily_weather_condition_category_idx on public.daily_weather (condition_category, date desc);

alter table public.daily_weather enable row level security;

drop policy if exists "Anyone can view daily weather" on public.daily_weather;
create policy "Anyone can view daily weather"
  on public.daily_weather for select
  to authenticated, anon
  using (true);

drop policy if exists "Authenticated users can manage daily weather" on public.daily_weather;
create policy "Authenticated users can manage daily weather"
  on public.daily_weather for all
  to authenticated, anon
  using (true)
  with check (true);

-- ============================================
-- 9c. DAILY HEADLINES
-- ============================================

create table if not exists public.daily_headlines (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  rank smallint not null check (rank between 1 and 5),
  headline text not null,
  source text not null default 'Bay Area News',
  url text,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint daily_headlines_unique_date_rank unique (date, rank)
);

comment on table public.daily_headlines is 'Stores the top Bay Area news headlines per day (ranks 1-5) to correlate major news events with guest attendance.';

drop trigger if exists trg_daily_headlines_updated_at on public.daily_headlines;
create trigger trg_daily_headlines_updated_at
before update on public.daily_headlines
for each row execute function public.touch_updated_at();

create index if not exists daily_headlines_date_idx on public.daily_headlines (date desc);

alter table public.daily_headlines enable row level security;

drop policy if exists "Anyone can view daily headlines" on public.daily_headlines;
create policy "Anyone can view daily headlines"
  on public.daily_headlines for select
  to authenticated, anon
  using (true);

drop policy if exists "Authenticated users can manage daily headlines" on public.daily_headlines;
create policy "Authenticated users can manage daily headlines"
  on public.daily_headlines for all
  to authenticated, anon
  using (true)
  with check (true);

-- ============================================
-- 10. ENABLE REALTIME FOR TABLES
-- Required for Supabase Realtime subscriptions (cross-device sync)
-- Note: If tables are already in the publication, these will error safely
-- ============================================

-- Enable realtime for critical tables
do $$
begin
  -- Add tables to realtime publication if not already added
  if not exists (
    select 1 from pg_publication_tables 
    where pubname = 'supabase_realtime' and tablename = 'shower_reservations'
  ) then
    alter publication supabase_realtime add table public.shower_reservations;
  end if;
  
  if not exists (
    select 1 from pg_publication_tables 
    where pubname = 'supabase_realtime' and tablename = 'daily_weather'
  ) then
    alter publication supabase_realtime add table public.daily_weather;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'daily_headlines'
  ) then
    alter publication supabase_realtime add table public.daily_headlines;
  end if;
  
  if not exists (
    select 1 from pg_publication_tables 
    where pubname = 'supabase_realtime' and tablename = 'laundry_bookings'
  ) then
    alter publication supabase_realtime add table public.laundry_bookings;
  end if;
  
  if not exists (
    select 1 from pg_publication_tables 
    where pubname = 'supabase_realtime' and tablename = 'meal_attendance'
  ) then
    alter publication supabase_realtime add table public.meal_attendance;
  end if;
  
  if not exists (
    select 1 from pg_publication_tables 
    where pubname = 'supabase_realtime' and tablename = 'bicycle_repairs'
  ) then
    alter publication supabase_realtime add table public.bicycle_repairs;
  end if;
  
  if not exists (
    select 1 from pg_publication_tables 
    where pubname = 'supabase_realtime' and tablename = 'guests'
  ) then
    alter publication supabase_realtime add table public.guests;
  end if;
  
  if not exists (
    select 1 from pg_publication_tables 
    where pubname = 'supabase_realtime' and tablename = 'guest_warnings'
  ) then
    alter publication supabase_realtime add table public.guest_warnings;
  end if;
  
  if not exists (
    select 1 from pg_publication_tables 
    where pubname = 'supabase_realtime' and tablename = 'guest_reminders'
  ) then
    alter publication supabase_realtime add table public.guest_reminders;
  end if;
  
  if not exists (
    select 1 from pg_publication_tables 
    where pubname = 'supabase_realtime' and tablename = 'daily_notes'
  ) then
    alter publication supabase_realtime add table public.daily_notes;
  end if;

  if not exists (
    select 1 from pg_publication_tables 
    where pubname = 'supabase_realtime' and tablename = 'blocked_slots'
  ) then
    alter publication supabase_realtime add table public.blocked_slots;
  end if;

  if not exists (
    select 1 from pg_publication_tables 
    where pubname = 'supabase_realtime' and tablename = 'guest_proxies'
  ) then
    alter publication supabase_realtime add table public.guest_proxies;
  end if;

  if not exists (
    select 1 from pg_publication_tables 
    where pubname = 'supabase_realtime' and tablename = 'donations'
  ) then
    alter publication supabase_realtime add table public.donations;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'guest_families'
  ) then
    alter publication supabase_realtime add table public.guest_families;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'guest_family_members'
  ) then
    alter publication supabase_realtime add table public.guest_family_members;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'family_meal_distributions'
  ) then
    alter publication supabase_realtime add table public.family_meal_distributions;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'haircut_visits'
  ) then
    alter publication supabase_realtime add table public.haircut_visits;
  end if;

end $$;

-- 19. Holiday Toy Distribution Program
create table if not exists public.holiday_registrations (
  id uuid primary key default gen_random_uuid(),
  ticket_number serial unique not null,
  event_year integer not null default (extract(year from (now() at time zone 'America/Los_Angeles'))::integer),
  parent_name text not null check (char_length(parent_name) <= 200),
  phone text not null check (char_length(phone) <= 50),
  city text not null default 'Mountain View' check (char_length(city) <= 100),
  housing_status text not null default 'house_apartment',
  income_range text not null default '0_40k',
  time_slot text not null,
  language text not null default 'en',
  status text not null default 'registered',
  grocery_cards integer not null default 1 check (grocery_cards between 0 and 100),
  teen_cards integer not null default 0 check (teen_cards between 0 and 100),
  cards_completed boolean not null default false,
  review_status text not null default 'none' check (review_status in ('none', 'needs_review', 'approved', 'rejected')),
  fraud_flags jsonb not null default '[]'::jsonb,
  reviewed_at timestamptz,
  reviewed_by text,
  notes text check (char_length(notes) <= 2000),
  checked_in_at timestamptz,
  checked_in_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists holiday_registrations_ticket_idx on public.holiday_registrations (ticket_number);
create index if not exists holiday_registrations_slot_idx on public.holiday_registrations (event_year, time_slot);
create index if not exists holiday_registrations_phone_idx on public.holiday_registrations (phone);
create index if not exists holiday_registrations_status_idx on public.holiday_registrations (status);
create index if not exists holiday_registrations_needs_review_idx on public.holiday_registrations (event_year) where review_status = 'needs_review';

drop trigger if exists trg_holiday_registrations_updated_at on public.holiday_registrations;
create trigger trg_holiday_registrations_updated_at
before update on public.holiday_registrations
for each row execute function public.touch_updated_at();

create table if not exists public.holiday_children (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null references public.holiday_registrations(id) on delete cascade,
  name text not null check (char_length(name) <= 200),
  birthdate date,
  age integer not null check (age >= 0 and age <= 18),
  school text check (char_length(school) <= 200),
  gender text check (char_length(gender) <= 50),
  age_group text not null,
  created_at timestamptz not null default now()
);

create index if not exists holiday_children_reg_idx on public.holiday_children (registration_id);
create index if not exists holiday_children_age_group_idx on public.holiday_children (age_group);

-- Strict RLS: only service-role server routes can access family and child PII.
alter table public.holiday_registrations enable row level security;
alter table public.holiday_children enable row level security;
alter table public.holiday_registrations force row level security;
alter table public.holiday_children force row level security;

drop policy if exists "Authenticated users can view holiday registrations" on public.holiday_registrations;
drop policy if exists "Authenticated users can manage holiday registrations" on public.holiday_registrations;
drop policy if exists "Authenticated users can view holiday children" on public.holiday_children;
drop policy if exists "Authenticated users can manage holiday children" on public.holiday_children;

revoke all on table public.holiday_registrations, public.holiday_children from public, anon, authenticated;
grant select, insert, update, delete on table public.holiday_registrations, public.holiday_children to service_role;
grant usage, select on sequence public.holiday_registrations_ticket_number_seq to service_role;

-- Shared fixed-window limiter used by the public server route. Client IPs are HMAC-hashed before storage.
create table if not exists public.holiday_registration_rate_limits (
  client_hash text primary key check (client_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null default now(),
  attempt_count integer not null default 0 check (attempt_count >= 0)
);

alter table public.holiday_registration_rate_limits enable row level security;
alter table public.holiday_registration_rate_limits force row level security;
revoke all on table public.holiday_registration_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on table public.holiday_registration_rate_limits to service_role;

create or replace function public.consume_holiday_registration_attempt(p_client_hash text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attempt_count integer;
begin
  if p_client_hash is null or p_client_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid client hash' using errcode = '22023';
  end if;

  insert into public.holiday_registration_rate_limits (client_hash, window_started_at, attempt_count)
  values (p_client_hash, clock_timestamp(), 1)
  on conflict (client_hash) do update
  set
    attempt_count = case
      when public.holiday_registration_rate_limits.window_started_at <= clock_timestamp() - interval '5 minutes' then 1
      else public.holiday_registration_rate_limits.attempt_count + 1
    end,
    window_started_at = case
      when public.holiday_registration_rate_limits.window_started_at <= clock_timestamp() - interval '5 minutes'
        then clock_timestamp()
      else public.holiday_registration_rate_limits.window_started_at
    end
  returning attempt_count into v_attempt_count;

  return v_attempt_count <= 10;
end;
$$;

revoke all on function public.consume_holiday_registration_attempt(text) from public, anon, authenticated;
grant execute on function public.consume_holiday_registration_attempt(text) to service_role;

create or replace function public.current_holiday_event_year()
returns integer
language sql
stable
set search_path = ''
as $$
  select extract(year from (now() at time zone 'America/Los_Angeles'))::integer;
$$;

revoke all on function public.current_holiday_event_year() from public, anon, authenticated;
grant execute on function public.current_holiday_event_year() to service_role;

-- Public read-only slot capacities RPC (prevents exposing raw rows to anon)
create or replace function public.get_holiday_slot_capacities(
  p_event_year integer default null
)
returns table (
  time_slot text,
  booked_count bigint
)
language sql
security definer
stable
set search_path = ''
as $$
  select
    time_slot,
    count(*)::bigint as booked_count
  from public.holiday_registrations
  where event_year = coalesce(p_event_year, public.current_holiday_event_year())
    and status != 'cancelled'
    and status != 'waitlisted'
    and time_slot != 'Waitlist'
  group by time_slot;
$$;

revoke all on function public.get_holiday_slot_capacities(integer) from public, anon, authenticated;
grant execute on function public.get_holiday_slot_capacities(integer) to service_role;

-- Atomic transactional registration RPC: auto-assigns next open slot, locks capacity, and creates parent + children
create or replace function public.holiday_child_age(
  p_birthdate date,
  p_fallback_age integer,
  p_reference_date date default (now() at time zone 'America/Los_Angeles')::date
)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_birthdate is not null then
      greatest(0, extract(year from age(p_reference_date, p_birthdate))::integer)
    else p_fallback_age
  end;
$$;

revoke all on function public.holiday_child_age(date, integer, date) from public, anon, authenticated;
grant execute on function public.holiday_child_age(date, integer, date) to service_role;

create or replace function public.sync_holiday_child_age_and_group()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_computed_age integer;
begin
  if new.birthdate is not null then
    v_computed_age := public.holiday_child_age(new.birthdate, new.age);
    if tg_op = 'INSERT' or new.birthdate is distinct from old.birthdate then
      new.age := v_computed_age;
    elsif (new.age is null or new.age = 0) and v_computed_age between 0 and 18 then
      new.age := v_computed_age;
    end if;
  end if;

  if new.age is not null and new.age between 0 and 18 then
    if new.age <= 1 then new.age_group := 'infant';
    elsif new.age <= 4 then new.age_group := 'toddler';
    elsif new.age <= 12 then new.age_group := 'child';
    elsif new.age = 13 then new.age_group := 'teen_13';
    elsif new.age = 14 then new.age_group := 'teen_14';
    elsif new.age = 15 then new.age_group := 'teen_15';
    else new.age_group := 'teen_16_18';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.sync_holiday_child_age_and_group() from public, anon, authenticated;
grant execute on function public.sync_holiday_child_age_and_group() to service_role;

drop trigger if exists trg_sync_holiday_child_age_and_group on public.holiday_children;
create trigger trg_sync_holiday_child_age_and_group
before insert or update on public.holiday_children
for each row execute function public.sync_holiday_child_age_and_group();

create or replace function public.holiday_normalize_phone(p_phone text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
begin
  if length(v_digits) = 11 and left(v_digits, 1) = '1' then
    v_digits := substr(v_digits, 2);
  end if;
  return left(v_digits, 10);
end;
$$;

revoke all on function public.holiday_normalize_phone(text) from public, anon, authenticated;
grant execute on function public.holiday_normalize_phone(text) to service_role;

create or replace function public.register_holiday_family(
  p_parent_name text,
  p_phone text,
  p_city text,
  p_housing_status text default 'house_apartment',
  p_income_range text default '0_40k',
  p_time_slot text default null,
  p_language text default 'en',
  p_children jsonb default '[]'::jsonb,
  p_review_status text default 'none',
  p_fraud_flags jsonb default '[]'::jsonb,
  p_staff text default null,
  p_block_duplicate_phone boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_year integer := public.current_holiday_event_year();
  c_max_per_slot constant integer := 16;
  v_assigned_slot text := trim(coalesce(p_time_slot, ''));
  v_slot_count integer;
  v_slots text[] := array[
    '09:00 AM - 09:20 AM',
    '09:20 AM - 09:40 AM',
    '09:40 AM - 10:00 AM',
    '10:00 AM - 10:20 AM',
    '10:20 AM - 10:40 AM',
    '10:40 AM - 11:00 AM',
    '11:00 AM - 11:20 AM',
    '11:20 AM - 11:40 AM',
    '11:40 AM - 12:00 PM',
    '12:00 PM - 12:20 PM',
    '12:20 PM - 12:40 PM',
    '12:40 PM - 01:00 PM',
    '01:00 PM - 01:20 PM',
    '01:20 PM - 01:40 PM',
    '01:40 PM - 02:00 PM'
  ];
  v_slot_item text;
  v_grocery_cards integer := 0;
  v_teen_cards integer := 0;
  v_child jsonb;
  v_child_age integer;
  v_child_name text;
  v_child_group text;
  v_reg_id uuid;
  v_ticket_number integer;
  v_created_at timestamptz;
  v_updated_at timestamptz;
  v_inserted_children jsonb := '[]'::jsonb;
  v_child_record record;
  v_review_status text := coalesce(nullif(trim(p_review_status), ''), 'none');
  v_fraud_flags jsonb := case
    when jsonb_typeof(p_fraud_flags) = 'array' then p_fraud_flags
    else '[]'::jsonb
  end;
  v_phone_key text := public.holiday_normalize_phone(p_phone);
  v_existing_review text;
  v_existing_ticket integer;
  v_child_key text;
  v_child_dob date;
  v_related_ticket integer;
begin
  if v_review_status not in ('none', 'needs_review', 'approved', 'rejected') then
    raise exception 'INVALID_REVIEW_STATUS' using errcode = '22023';
  end if;
  if p_parent_name is null or trim(p_parent_name) = '' then
    raise exception 'Parent/Guardian name is required' using errcode = '22023';
  end if;
  if p_phone is null or trim(p_phone) = '' then
    raise exception 'Phone number is required' using errcode = '22023';
  end if;
  if p_city is null or trim(p_city) = '' then
    raise exception 'City is required' using errcode = '22023';
  end if;
  if jsonb_array_length(p_children) = 0 then
    raise exception 'At least one child is required' using errcode = '22023';
  end if;
  if jsonb_array_length(p_children) > 20 then
    raise exception 'No more than 20 children may be registered' using errcode = '22023';
  end if;
  if char_length(p_parent_name) > 200 or char_length(p_phone) > 50 or char_length(p_city) > 100 then
    raise exception 'Registration field is too long' using errcode = '22023';
  end if;

  if v_assigned_slot != '' and not (v_assigned_slot = any(v_slots)) then
    raise exception 'INVALID_TIME_SLOT' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('holiday_registration_' || v_event_year::text));

  -- Same-year duplicate phone check runs inside the year lock so concurrent
  -- submissions cannot both pass the application-level check.
  v_existing_ticket := null;
  v_existing_review := null;
  select hr.review_status, hr.ticket_number
  into v_existing_review, v_existing_ticket
  from public.holiday_registrations hr
  where hr.event_year = v_event_year
    and hr.status <> 'cancelled'
    and public.holiday_normalize_phone(hr.phone) = v_phone_key
  order by hr.ticket_number
  limit 1;

  if v_existing_ticket is not null then
    if p_block_duplicate_phone then
      return jsonb_build_object(
        'duplicatePhone', true,
        'existingReviewStatus', v_existing_review,
        'relatedTicketNumber', v_existing_ticket
      );
    end if;

    if not exists (
      select 1
      from jsonb_array_elements(v_fraud_flags) f
      where f->>'code' = 'duplicate_same_year_phone'
    ) then
      v_fraud_flags := v_fraud_flags || jsonb_build_array(jsonb_build_object(
        'code', 'duplicate_same_year_phone',
        'severity', 'high',
        'relatedTicketNumber', v_existing_ticket,
        'message', 'Phone number is already registered for this year under Ticket #' || v_existing_ticket || '.'
      ));
    end if;
  end if;

  -- Re-check shared children across families under the same lock.
  for v_child in select * from jsonb_array_elements(p_children) loop
    if nullif(trim(v_child->>'birthdate'), '') is not null then
      v_child_dob := (v_child->>'birthdate')::date;
      v_child_key := lower(regexp_replace(btrim(coalesce(v_child->>'name', '')), '\s+', ' ', 'g'));
      if v_child_key <> '' then
        v_related_ticket := null;
        select hr.ticket_number
        into v_related_ticket
        from public.holiday_children hc
        join public.holiday_registrations hr on hr.id = hc.registration_id
        where hr.event_year = v_event_year
          and hr.status <> 'cancelled'
          and hc.birthdate = v_child_dob
          and lower(regexp_replace(btrim(hc.name), '\s+', ' ', 'g')) = v_child_key
        order by hr.ticket_number
        limit 1;

        if v_related_ticket is not null and not exists (
          select 1
          from jsonb_array_elements(v_fraud_flags) f
          where f->>'code' = 'shared_child_across_families'
            and (f->>'relatedTicketNumber')::integer = v_related_ticket
        ) then
          v_fraud_flags := v_fraud_flags || jsonb_build_array(jsonb_build_object(
            'code', 'shared_child_across_families',
            'severity', 'high',
            'relatedTicketNumber', v_related_ticket,
            'message', trim(v_child->>'name') || ' (' || to_char(v_child_dob, 'MM/DD/YYYY') || ') is already registered under Ticket #' || v_related_ticket || '.'
          ));
        end if;
      end if;
    end if;
  end loop;

  if jsonb_array_length(v_fraud_flags) > 0 and v_review_status = 'none' then
    v_review_status := 'needs_review';
  end if;

  if v_assigned_slot = '' then
    foreach v_slot_item in array v_slots loop
      select count(*)
      into v_slot_count
      from public.holiday_registrations
      where event_year = v_event_year
        and time_slot = v_slot_item
        and status != 'cancelled';

      if v_slot_count < c_max_per_slot then
        v_assigned_slot := v_slot_item;
        exit;
      end if;
    end loop;

    if v_assigned_slot = '' then
      raise exception 'ALL_SLOTS_FULL' using errcode = 'P0001';
    end if;
  else
    select count(*)
    into v_slot_count
    from public.holiday_registrations
    where event_year = v_event_year
      and time_slot = v_assigned_slot
      and status != 'cancelled';

    if v_slot_count >= c_max_per_slot then
      raise exception 'SLOT_FULL' using errcode = 'P0001';
    end if;
  end if;

  if jsonb_array_length(p_children) > 0 then
    v_grocery_cards := 1;
  end if;

  for v_child in select * from jsonb_array_elements(p_children) loop
    v_child_age := public.holiday_child_age(
      case when nullif(v_child->>'birthdate', '') is not null then (v_child->>'birthdate')::date else null end,
      coalesce((v_child->>'age')::integer, 0)
    );
    if v_child_age >= 15 and v_child_age <= 18 then
      v_teen_cards := v_teen_cards + 2;
    elsif v_child_age >= 13 and v_child_age <= 14 then
      v_teen_cards := v_teen_cards + 1;
    end if;
  end loop;

  insert into public.holiday_registrations (
    event_year,
    parent_name,
    phone,
    city,
    housing_status,
    income_range,
    time_slot,
    language,
    status,
    grocery_cards,
    teen_cards,
    review_status,
    fraud_flags,
    reviewed_at,
    reviewed_by
  ) values (
    v_event_year,
    trim(p_parent_name),
    trim(p_phone),
    trim(p_city),
    coalesce(nullif(trim(p_housing_status), ''), 'house_apartment'),
    coalesce(nullif(trim(p_income_range), ''), '0_40k'),
    v_assigned_slot,
    coalesce(nullif(trim(p_language), ''), 'en'),
    'registered',
    v_grocery_cards,
    v_teen_cards,
    v_review_status,
    v_fraud_flags,
    case when v_review_status = 'approved' then now() else null end,
    case when v_review_status = 'approved' then nullif(trim(coalesce(p_staff, '')), '') else null end
  )
  returning id, ticket_number, created_at, updated_at
  into v_reg_id, v_ticket_number, v_created_at, v_updated_at;

  for v_child in select * from jsonb_array_elements(p_children) loop
    v_child_name := trim(v_child->>'name');
    v_child_age := public.holiday_child_age(
      case when nullif(v_child->>'birthdate', '') is not null then (v_child->>'birthdate')::date else null end,
      coalesce((v_child->>'age')::integer, 0)
    );

    if v_child_name is null or v_child_name = '' then
      raise exception 'Child name is required' using errcode = '22023';
    end if;
    if v_child_age is null or v_child_age < 0 or v_child_age > 18 then
      raise exception 'Child age must be 18 or younger' using errcode = '22023';
    end if;

    if v_child_age <= 1 then v_child_group := 'infant';
    elsif v_child_age <= 4 then v_child_group := 'toddler';
    elsif v_child_age <= 12 then v_child_group := 'child';
    elsif v_child_age = 13 then v_child_group := 'teen_13';
    elsif v_child_age = 14 then v_child_group := 'teen_14';
    elsif v_child_age = 15 then v_child_group := 'teen_15';
    else v_child_group := 'teen_16_18';
    end if;

    insert into public.holiday_children (
      registration_id,
      name,
      birthdate,
      age,
      school,
      gender,
      age_group
    ) values (
      v_reg_id,
      v_child_name,
      case when nullif(v_child->>'birthdate', '') is not null then (v_child->>'birthdate')::date else null end,
      v_child_age,
      nullif(trim(v_child->>'school'), ''),
      nullif(trim(v_child->>'gender'), ''),
      v_child_group
    )
    returning id, name, birthdate, age, school, gender, age_group, created_at
    into v_child_record;

    v_inserted_children := v_inserted_children || jsonb_build_object(
      'id', v_child_record.id,
      'registrationId', v_reg_id,
      'name', v_child_record.name,
      'birthdate', v_child_record.birthdate,
      'age', v_child_record.age,
      'school', v_child_record.school,
      'gender', v_child_record.gender,
      'ageGroup', v_child_record.age_group,
      'createdAt', v_child_record.created_at
    );
  end loop;

  return jsonb_build_object(
    'id', v_reg_id,
    'ticketNumber', v_ticket_number,
    'eventYear', v_event_year,
    'parentName', trim(p_parent_name),
    'phone', trim(p_phone),
    'city', trim(p_city),
    'housingStatus', coalesce(nullif(trim(p_housing_status), ''), 'house_apartment'),
    'incomeRange', coalesce(nullif(trim(p_income_range), ''), '0_40k'),
    'timeSlot', v_assigned_slot,
    'language', coalesce(nullif(trim(p_language), ''), 'en'),
    'status', 'registered',
    'reviewStatus', v_review_status,
    'fraudFlags', v_fraud_flags,
    'groceryCards', v_grocery_cards,
    'teenCards', v_teen_cards,
    'children', v_inserted_children,
    'createdAt', v_created_at,
    'updatedAt', v_updated_at
  );
end;
$$;

revoke all on function public.register_holiday_family(text, text, text, text, text, text, text, jsonb, text, jsonb, text, boolean) from public, anon, authenticated;
grant execute on function public.register_holiday_family(text, text, text, text, text, text, text, jsonb, text, jsonb, text, boolean) to service_role;

create or replace function public.create_holiday_waitlist_family(
  p_parent_name text,
  p_phone text,
  p_city text,
  p_housing_status text default 'house_apartment',
  p_income_range text default '0_40k',
  p_language text default 'en',
  p_children jsonb default '[]'::jsonb,
  p_review_status text default 'none',
  p_fraud_flags jsonb default '[]'::jsonb,
  p_staff text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_year integer := public.current_holiday_event_year();
  c_waitlist_slot constant text := 'Waitlist';
  c_waitlist_ticket_start constant integer := 241;
  v_ticket_number integer;
  v_grocery_cards integer := 0;
  v_teen_cards integer := 0;
  v_child jsonb;
  v_child_age integer;
  v_child_name text;
  v_child_group text;
  v_reg_id uuid;
  v_created_at timestamptz;
  v_updated_at timestamptz;
  v_inserted_children jsonb := '[]'::jsonb;
  v_child_record record;
  v_review_status text := coalesce(nullif(trim(p_review_status), ''), 'none');
  v_fraud_flags jsonb := case
    when jsonb_typeof(p_fraud_flags) = 'array' then p_fraud_flags
    else '[]'::jsonb
  end;
begin
  if v_review_status not in ('none', 'needs_review', 'approved', 'rejected') then
    raise exception 'INVALID_REVIEW_STATUS' using errcode = '22023';
  end if;
  if p_parent_name is null or trim(p_parent_name) = '' then
    raise exception 'Parent/Guardian name is required' using errcode = '22023';
  end if;
  if p_phone is null or trim(p_phone) = '' then
    raise exception 'Phone number is required' using errcode = '22023';
  end if;
  if p_city is null or trim(p_city) = '' then
    raise exception 'City is required' using errcode = '22023';
  end if;
  if jsonb_array_length(p_children) = 0 then
    raise exception 'At least one child is required' using errcode = '22023';
  end if;
  if jsonb_array_length(p_children) > 20 then
    raise exception 'No more than 20 children may be registered' using errcode = '22023';
  end if;
  if char_length(p_parent_name) > 200 or char_length(p_phone) > 50 or char_length(p_city) > 100 then
    raise exception 'Registration field is too long' using errcode = '22023';
  end if;

  if jsonb_array_length(v_fraud_flags) > 0 and v_review_status = 'none' then
    v_review_status := 'needs_review';
  end if;

  loop
    v_ticket_number := nextval('public.holiday_registrations_ticket_number_seq');
    exit when v_ticket_number >= c_waitlist_ticket_start;
  end loop;

  insert into public.holiday_registrations (
    ticket_number,
    event_year,
    parent_name,
    phone,
    city,
    housing_status,
    income_range,
    time_slot,
    language,
    status,
    grocery_cards,
    teen_cards,
    review_status,
    fraud_flags,
    reviewed_at,
    reviewed_by
  ) values (
    v_ticket_number,
    v_event_year,
    trim(p_parent_name),
    trim(p_phone),
    trim(p_city),
    coalesce(nullif(trim(p_housing_status), ''), 'house_apartment'),
    coalesce(nullif(trim(p_income_range), ''), '0_40k'),
    c_waitlist_slot,
    coalesce(nullif(trim(p_language), ''), 'en'),
    'waitlisted',
    v_grocery_cards,
    v_teen_cards,
    v_review_status,
    v_fraud_flags,
    case when v_review_status = 'approved' then now() else null end,
    case when v_review_status = 'approved' then nullif(trim(coalesce(p_staff, '')), '') else null end
  )
  returning id, created_at, updated_at
  into v_reg_id, v_created_at, v_updated_at;

  for v_child in select * from jsonb_array_elements(p_children) loop
    v_child_name := trim(v_child->>'name');
    v_child_age := public.holiday_child_age(
      case when nullif(v_child->>'birthdate', '') is not null then (v_child->>'birthdate')::date else null end,
      coalesce((v_child->>'age')::integer, 0)
    );

    if v_child_name is null or v_child_name = '' then
      raise exception 'Child name is required' using errcode = '22023';
    end if;
    if v_child_age is null or v_child_age < 0 or v_child_age > 18 then
      raise exception 'Child age must be 18 or younger' using errcode = '22023';
    end if;

    if v_child_age <= 1 then v_child_group := 'infant';
    elsif v_child_age <= 4 then v_child_group := 'toddler';
    elsif v_child_age <= 12 then v_child_group := 'child';
    elsif v_child_age = 13 then v_child_group := 'teen_13';
    elsif v_child_age = 14 then v_child_group := 'teen_14';
    elsif v_child_age = 15 then v_child_group := 'teen_15';
    else v_child_group := 'teen_16_18';
    end if;

    insert into public.holiday_children (
      registration_id,
      name,
      birthdate,
      age,
      school,
      gender,
      age_group
    ) values (
      v_reg_id,
      v_child_name,
      case when nullif(v_child->>'birthdate', '') is not null then (v_child->>'birthdate')::date else null end,
      v_child_age,
      nullif(trim(v_child->>'school'), ''),
      nullif(trim(v_child->>'gender'), ''),
      v_child_group
    )
    returning id, name, birthdate, age, school, gender, age_group, created_at
    into v_child_record;

    v_inserted_children := v_inserted_children || jsonb_build_object(
      'id', v_child_record.id,
      'registrationId', v_reg_id,
      'name', v_child_record.name,
      'birthdate', v_child_record.birthdate,
      'age', v_child_record.age,
      'school', v_child_record.school,
      'gender', v_child_record.gender,
      'ageGroup', v_child_record.age_group,
      'createdAt', v_child_record.created_at
    );
  end loop;

  return jsonb_build_object(
    'id', v_reg_id,
    'ticketNumber', v_ticket_number,
    'eventYear', v_event_year,
    'parentName', trim(p_parent_name),
    'phone', trim(p_phone),
    'city', trim(p_city),
    'housingStatus', coalesce(nullif(trim(p_housing_status), ''), 'house_apartment'),
    'incomeRange', coalesce(nullif(trim(p_income_range), ''), '0_40k'),
    'timeSlot', c_waitlist_slot,
    'language', coalesce(nullif(trim(p_language), ''), 'en'),
    'status', 'waitlisted',
    'reviewStatus', v_review_status,
    'fraudFlags', v_fraud_flags,
    'groceryCards', v_grocery_cards,
    'teenCards', v_teen_cards,
    'children', v_inserted_children,
    'createdAt', v_created_at,
    'updatedAt', v_updated_at
  );
end;
$$;

revoke all on function public.create_holiday_waitlist_family(text, text, text, text, text, text, jsonb, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.create_holiday_waitlist_family(text, text, text, text, text, text, jsonb, text, jsonb, text) to service_role;

create or replace function public.reset_holiday_ticket_counter(
  p_clear_registrations boolean default true,
  p_target_number integer default 1
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_year integer := public.current_holiday_event_year();
  v_seq_name text;
  v_deleted_count integer := 0;
  v_target integer := greatest(1, coalesce(p_target_number, 1));
begin
  if p_clear_registrations then
    with deleted as (
      delete from public.holiday_registrations
      where event_year = v_event_year
      returning id
    )
    select count(*) into v_deleted_count from deleted;

    -- Also clear rate limit attempts for fresh start. The WHERE clause is
    -- required: unqualified DELETEs are rejected by the database guard.
    delete from public.holiday_registration_rate_limits where true;
  end if;

  v_seq_name := pg_get_serial_sequence('public.holiday_registrations', 'ticket_number');

  if v_seq_name is not null then
    perform setval(v_seq_name, v_target, false);
  end if;

  return jsonb_build_object(
    'success', true,
    'deletedRegistrations', v_deleted_count,
    'nextTicketNumber', v_target
  );
end;
$$;

revoke all on function public.reset_holiday_ticket_counter(boolean, integer) from public, anon, authenticated;
grant execute on function public.reset_holiday_ticket_counter(boolean, integer) to service_role;

-- Staff family edit RPC: update parent info and replace children for a
-- registration that has not checked in yet. Ticket number, time slot, and
-- check-in state are never changed. Card entitlements are recalculated.
create or replace function public.update_holiday_family(
  p_registration_id uuid,
  p_parent_name text,
  p_phone text,
  p_city text,
  p_housing_status text default 'house_apartment',
  p_income_range text default '0_40k',
  p_language text default 'en',
  p_children jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reg record;
  v_grocery_cards integer := 0;
  v_teen_cards integer := 0;
  v_child jsonb;
  v_child_age integer;
  v_child_name text;
  v_child_group text;
  v_inserted_children jsonb := '[]'::jsonb;
  v_child_record record;
  v_updated_at timestamptz;
begin
  if p_registration_id is null then
    raise exception 'REGISTRATION_NOT_FOUND' using errcode = 'P0001';
  end if;
  if p_parent_name is null or trim(p_parent_name) = '' then
    raise exception 'Parent/Guardian name is required' using errcode = '22023';
  end if;
  if p_phone is null or trim(p_phone) = '' then
    raise exception 'Phone number is required' using errcode = '22023';
  end if;
  if p_city is null or trim(p_city) = '' then
    raise exception 'City is required' using errcode = '22023';
  end if;
  if p_children is null or jsonb_array_length(p_children) = 0 then
    raise exception 'At least one child is required' using errcode = '22023';
  end if;
  if jsonb_array_length(p_children) > 20 then
    raise exception 'No more than 20 children may be registered' using errcode = '22023';
  end if;
  if char_length(p_parent_name) > 200 or char_length(p_phone) > 50 or char_length(p_city) > 100 then
    raise exception 'Registration field is too long' using errcode = '22023';
  end if;

  select *
  into v_reg
  from public.holiday_registrations
  where id = p_registration_id
  for update;

  if not found then
    raise exception 'REGISTRATION_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_reg.status not in ('registered', 'waitlisted') then
    raise exception 'ALREADY_CHECKED_IN' using errcode = 'P0001';
  end if;

  if v_reg.status <> 'waitlisted' and v_reg.time_slot <> 'Waitlist' then
    if jsonb_array_length(p_children) > 0 then
      v_grocery_cards := 1;
    end if;

    for v_child in select * from jsonb_array_elements(p_children) loop
      v_child_age := public.holiday_child_age(
        case when nullif(v_child->>'birthdate', '') is not null then (v_child->>'birthdate')::date else null end,
        coalesce((v_child->>'age')::integer, 0)
      );
      if v_child_age >= 15 and v_child_age <= 18 then
        v_teen_cards := v_teen_cards + 2;
      elsif v_child_age >= 13 and v_child_age <= 14 then
        v_teen_cards := v_teen_cards + 1;
      end if;
    end loop;
  end if;

  update public.holiday_registrations
  set
    parent_name = trim(p_parent_name),
    phone = trim(p_phone),
    city = trim(p_city),
    housing_status = coalesce(nullif(trim(p_housing_status), ''), 'house_apartment'),
    income_range = coalesce(nullif(trim(p_income_range), ''), '0_40k'),
    language = coalesce(nullif(trim(p_language), ''), 'en'),
    grocery_cards = v_grocery_cards,
    teen_cards = v_teen_cards,
    updated_at = now()
  where id = p_registration_id
  returning updated_at
  into v_updated_at;

  delete from public.holiday_children
  where registration_id = p_registration_id;

  for v_child in select * from jsonb_array_elements(p_children) loop
    v_child_name := trim(v_child->>'name');
    v_child_age := public.holiday_child_age(
      case when nullif(v_child->>'birthdate', '') is not null then (v_child->>'birthdate')::date else null end,
      coalesce((v_child->>'age')::integer, 0)
    );

    if v_child_name is null or v_child_name = '' then
      raise exception 'Child name is required' using errcode = '22023';
    end if;
    if v_child_age is null or v_child_age < 0 or v_child_age > 18 then
      raise exception 'Child age must be 18 or younger' using errcode = '22023';
    end if;

    if v_child_age <= 1 then v_child_group := 'infant';
    elsif v_child_age <= 4 then v_child_group := 'toddler';
    elsif v_child_age <= 12 then v_child_group := 'child';
    elsif v_child_age = 13 then v_child_group := 'teen_13';
    elsif v_child_age = 14 then v_child_group := 'teen_14';
    elsif v_child_age = 15 then v_child_group := 'teen_15';
    else v_child_group := 'teen_16_18';
    end if;

    insert into public.holiday_children (
      registration_id,
      name,
      birthdate,
      age,
      school,
      gender,
      age_group
    ) values (
      p_registration_id,
      v_child_name,
      case when nullif(v_child->>'birthdate', '') is not null then (v_child->>'birthdate')::date else null end,
      v_child_age,
      nullif(trim(v_child->>'school'), ''),
      nullif(trim(v_child->>'gender'), ''),
      v_child_group
    )
    returning id, name, birthdate, age, school, gender, age_group, created_at
    into v_child_record;

    v_inserted_children := v_inserted_children || jsonb_build_object(
      'id', v_child_record.id,
      'registrationId', p_registration_id,
      'name', v_child_record.name,
      'birthdate', v_child_record.birthdate,
      'age', v_child_record.age,
      'school', v_child_record.school,
      'gender', v_child_record.gender,
      'ageGroup', v_child_record.age_group,
      'createdAt', v_child_record.created_at
    );
  end loop;

  return jsonb_build_object(
    'id', p_registration_id,
    'ticketNumber', v_reg.ticket_number,
    'eventYear', v_reg.event_year,
    'parentName', trim(p_parent_name),
    'phone', trim(p_phone),
    'city', trim(p_city),
    'housingStatus', coalesce(nullif(trim(p_housing_status), ''), 'house_apartment'),
    'incomeRange', coalesce(nullif(trim(p_income_range), ''), '0_40k'),
    'timeSlot', v_reg.time_slot,
    'language', coalesce(nullif(trim(p_language), ''), 'en'),
    'status', v_reg.status,
    'groceryCards', v_grocery_cards,
    'teenCards', v_teen_cards,
    'notes', v_reg.notes,
    'children', v_inserted_children,
    'createdAt', v_reg.created_at,
    'updatedAt', v_updated_at
  );
end;
$$;

revoke all on function public.update_holiday_family(uuid, text, text, text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.update_holiday_family(uuid, text, text, text, text, text, text, jsonb) to service_role;

-- Staff-only serials. A card can belong to only one family, even across
-- concurrent check-ins at different stations. Preserve leading zeroes.
create table if not exists public.holiday_gift_cards (
  registration_id uuid not null references public.holiday_registrations(id) on delete cascade,
  kind text not null check (kind in ('grocery', 'teen')),
  serial text not null check (serial ~ '^[A-Za-z0-9-]{4,80}$'),
  position integer not null check (position between 1 and 100),
  -- Store the card is for. Grocery cards are $50 and teen cards are $25.
  brand text,
  -- Only for brand = 'custom': the other store's name and the card's dollar amount.
  brand_name text,
  amount integer,
  primary key (registration_id, kind, position),
  constraint holiday_gift_cards_brand_check check (
    case when brand = 'custom'
      then brand_name is not null and brand_name = btrim(brand_name)
        and char_length(brand_name) between 1 and 40
        and amount is not null and amount between 1 and 1000
      else brand_name is null and amount is null and (
        brand is null
        or (kind = 'grocery' and brand in ('walmart', 'target', 'safeway'))
        or (kind = 'teen' and brand in ('walmart', 'target'))
      )
    end
  )
);
create unique index if not exists holiday_card_serial_unique
  on public.holiday_gift_cards (upper(replace(serial, '-', '')));

alter table public.holiday_gift_cards enable row level security;
alter table public.holiday_gift_cards force row level security;
revoke all on public.holiday_gift_cards from public, anon, authenticated;
grant select, insert, delete on public.holiday_gift_cards to service_role;

create or replace function public.clear_holiday_cards_on_undo()
returns trigger language plpgsql set search_path = '' as $$
begin
  delete from public.holiday_gift_cards where registration_id = old.id;
  return new;
end;
$$;

drop trigger if exists holiday_cards_undo on public.holiday_registrations;
create trigger holiday_cards_undo after update of status on public.holiday_registrations
for each row when (old.status = 'checked_in' and new.status <> 'checked_in')
execute function public.clear_holiday_cards_on_undo();

-- The registration update locks the family and checks the reviewed version.
-- A duplicate serial rolls back the entire save, including a replacement list.
create or replace function public.save_holiday_check_in(
  p_id uuid, p_year integer, p_editing boolean, p_expected timestamptz,
  p_staff text, p_notes text, p_grocery integer, p_teen integer,
  p_grocery_numbers text[], p_teen_numbers text[],
  p_grocery_brands text[] default null, p_teen_brands text[] default null,
  p_grocery_custom jsonb default null, p_teen_custom jsonb default null,
  p_cards_completed boolean default null
) returns jsonb language plpgsql set search_path = '' as $$
declare
  saved public.holiday_registrations;
  v_grocery integer := case when p_grocery_numbers is null or p_teen_numbers is null then 0 else cardinality(p_grocery_numbers) end;
  v_teen integer := case when p_grocery_numbers is null or p_teen_numbers is null then 0 else cardinality(p_teen_numbers) end;
  v_review_status text;
  v_reg_status text;
begin
  select hr.review_status, hr.status
  into v_review_status, v_reg_status
  from public.holiday_registrations hr
  where hr.id = p_id and hr.event_year = p_year
  for update;

  if not p_editing
    and v_review_status = 'needs_review'
    and v_reg_status in ('registered', 'waitlisted') then
    raise exception 'REGISTRATION_NEEDS_REVIEW' using errcode = 'P0001';
  end if;

  update public.holiday_registrations
  set status = 'checked_in',
      grocery_cards = v_grocery,
      teen_cards = v_teen,
      notes = p_notes,
      cards_completed = case
        when p_cards_completed is not null then p_cards_completed
        when p_editing then cards_completed
        else false
      end,
      checked_in_at = case when p_editing then checked_in_at else now() end,
      checked_in_by = case when p_editing then checked_in_by else p_staff end
  where id = p_id and event_year = p_year
    and (updated_at = p_expected or (not p_editing and p_expected is null))
    and (case when p_editing then status = 'checked_in' else status in ('registered','waitlisted') end)
  returning * into saved;
  if not found then return null; end if;

  if p_grocery_numbers is null or p_teen_numbers is null then
    if exists (select from public.holiday_gift_cards where registration_id = p_id) then
      raise exception 'Reopen the check-in to review its cards' using errcode = '40001';
    end if;
  else
    if (p_grocery is not null and v_grocery > p_grocery)
      or (p_teen is not null and v_teen > p_teen) then
      raise exception 'Too many card numbers' using errcode = '23514';
    end if;
    delete from public.holiday_gift_cards where registration_id = p_id;
    insert into public.holiday_gift_cards(registration_id, kind, serial, position, brand, brand_name, amount)
      select p_id, 'grocery', number, n, p_grocery_brands[n::integer],
        p_grocery_custom->(n::integer - 1)->>'name', (p_grocery_custom->(n::integer - 1)->>'amount')::integer
      from unnest(p_grocery_numbers) with ordinality as cards(number, n)
      union all
      select p_id, 'teen', number, n, p_teen_brands[n::integer],
        p_teen_custom->(n::integer - 1)->>'name', (p_teen_custom->(n::integer - 1)->>'amount')::integer
      from unnest(p_teen_numbers) with ordinality as cards(number, n);
  end if;
  return to_jsonb(saved);
end;
$$;

revoke all on function public.save_holiday_check_in(uuid, integer, boolean, timestamptz, text, text, integer, integer, text[], text[], text[], text[], jsonb, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.save_holiday_check_in(uuid, integer, boolean, timestamptz, text, text, integer, integer, text[], text[], text[], text[], jsonb, jsonb, boolean) to service_role;

create or replace function public.set_holiday_cards_completed(
  p_id uuid, p_year integer, p_expected timestamptz, p_completed boolean
) returns jsonb language plpgsql set search_path = '' as $$
declare
  saved public.holiday_registrations;
begin
  update public.holiday_registrations
  set cards_completed = coalesce(p_completed, false)
  where id = p_id
    and event_year = p_year
    and status = 'checked_in'
    and (p_expected is null or updated_at = p_expected)
  returning * into saved;

  if not found then return null; end if;
  return to_jsonb(saved);
end;
$$;

revoke all on function public.set_holiday_cards_completed(uuid, integer, timestamptz, boolean) from public, anon, authenticated;
grant execute on function public.set_holiday_cards_completed(uuid, integer, timestamptz, boolean) to service_role;

create or replace function public.undo_holiday_check_in(
  p_id uuid, p_year integer, p_expected timestamptz
) returns jsonb language plpgsql set search_path = '' as $$
declare
  saved public.holiday_registrations;
begin
  update public.holiday_registrations r
  set
    status = case when r.time_slot = 'Waitlist' then 'waitlisted' else 'registered' end,
    checked_in_at = null,
    checked_in_by = null,
    grocery_cards = case when r.time_slot = 'Waitlist' then 0 else stats.grocery_cards end,
    teen_cards = case when r.time_slot = 'Waitlist' then 0 else stats.teen_cards end,
    cards_completed = false,
    notes = null
  from (
    select
      case when count(*) > 0 then 1 else 0 end as grocery_cards,
      coalesce(sum(
        case
          when public.holiday_child_age(c.birthdate, c.age) between 15 and 18 then 2
          when public.holiday_child_age(c.birthdate, c.age) between 13 and 14 then 1
          else 0
        end
      ), 0)::integer as teen_cards
    from public.holiday_children c
    where c.registration_id = p_id
  ) stats
  where r.id = p_id
    and r.event_year = p_year
    and r.status = 'checked_in'
    and (p_expected is null or r.updated_at = p_expected)
  returning r.* into saved;

  if not found then return null; end if;
  return to_jsonb(saved);
end;
$$;

revoke all on function public.undo_holiday_check_in(uuid, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.undo_holiday_check_in(uuid, integer, timestamptz) to service_role;

create or replace function public.review_holiday_registration(
  p_id uuid,
  p_year integer,
  p_action text,
  p_staff text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff text := nullif(trim(coalesce(p_staff, '')), '');
  v_saved public.holiday_registrations;
begin
  if p_action is null or p_action not in ('approve', 'cancel') then
    raise exception 'INVALID_REVIEW_ACTION' using errcode = '22023';
  end if;

  if p_action = 'approve' then
    update public.holiday_registrations
    set
      review_status = 'approved',
      reviewed_at = now(),
      reviewed_by = v_staff,
      updated_at = now()
    where id = p_id
      and event_year = p_year
      and status != 'cancelled'
    returning * into v_saved;
  else
    update public.holiday_registrations
    set
      status = 'cancelled',
      review_status = 'rejected',
      reviewed_at = now(),
      reviewed_by = v_staff,
      updated_at = now()
    where id = p_id
      and event_year = p_year
      and status in ('registered', 'waitlisted')
    returning * into v_saved;
  end if;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'id', v_saved.id,
    'status', v_saved.status,
    'review_status', v_saved.review_status,
    'reviewed_at', v_saved.reviewed_at,
    'reviewed_by', v_saved.reviewed_by,
    'updated_at', v_saved.updated_at
  );
end;
$$;

revoke all on function public.review_holiday_registration(uuid, integer, text, text) from public, anon, authenticated;
grant execute on function public.review_holiday_registration(uuid, integer, text, text) to service_role;

create table if not exists public.shower_walmart_gift_cards (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid not null references public.guests(id) on delete cascade,
  shower_reservation_id uuid references public.shower_reservations(id) on delete set null,
  season text not null check (season ~ '^\d{4}-\d{4}$'),
  brand text not null default 'walmart' check (brand = 'walmart'),
  amount integer not null default 25 check (amount = 25),
  serial text not null check (length(btrim(serial)) between 4 and 120 and serial !~ '\s'),
  handed_out_by text not null check (handed_out_by in ('Araceli', 'Isabelle', 'Priscilla')),
  recorded_by text,
  issued_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (guest_id, season)
);

create unique index if not exists shower_walmart_gift_cards_serial_unique
  on public.shower_walmart_gift_cards (upper(replace(serial, '-', '')));

create index if not exists shower_walmart_gift_cards_season_idx
  on public.shower_walmart_gift_cards (season);

alter table public.shower_walmart_gift_cards enable row level security;
alter table public.shower_walmart_gift_cards force row level security;
revoke all on public.shower_walmart_gift_cards from public, anon, authenticated;
grant select, insert, delete on public.shower_walmart_gift_cards to service_role;

create or replace function public.enforce_shower_walmart_gift_card_limit()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  perform pg_advisory_xact_lock(hashtext('shower_walmart_gift_cards:' || new.season));
  select count(*) into v_count
  from public.shower_walmart_gift_cards
  where season = new.season;

  if v_count >= 30 then
    raise exception 'All 30 Walmart $25 gift cards for season % have already been handed out.', new.season
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_shower_walmart_gift_cards_limit on public.shower_walmart_gift_cards;
create trigger trg_shower_walmart_gift_cards_limit
  before insert on public.shower_walmart_gift_cards
  for each row execute function public.enforce_shower_walmart_gift_card_limit();

-- Year-in-review aggregate totals. Server-only (service_role) so the client
-- fetches exact sums in one round trip without exposing guest-level rows.
create or replace function public.get_year_in_review_totals(
  p_year integer,
  p_end_date date default null
)
returns table (
  meals_served bigint,
  lunch_bags bigint,
  showers_given bigint,
  laundry_loads bigint,
  bikes_repaired bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_start date;
  v_end date;
begin
  if p_year is null or p_year < 2000 or p_year > 3000 then
    raise exception 'Invalid year' using errcode = '22023';
  end if;

  v_start := make_date(p_year, 1, 1);
  v_end := least(
    coalesce(p_end_date, (now() at time zone 'America/Los_Angeles')::date),
    make_date(p_year, 12, 31)
  );

  return query
  select
    (
      coalesce((
        select sum(m.quantity)
        from public.meal_attendance m
        where m.served_on between v_start and v_end
          and m.meal_type <> 'lunch_bag'
      ), 0)
      + coalesce((
        select sum(f.total_meals)
        from public.family_meal_distributions f
        where f.served_on between v_start and v_end
      ), 0)
    )::bigint as meals_served,
    coalesce((
      select sum(m.quantity)
      from public.meal_attendance m
      where m.served_on between v_start and v_end
        and m.meal_type = 'lunch_bag'
    ), 0)::bigint as lunch_bags,
    (
      select count(*)
      from public.shower_reservations s
      where s.scheduled_for between v_start and v_end
        and s.status = 'done'
    )::bigint as showers_given,
    (
      select count(*)
      from public.laundry_bookings l
      where l.scheduled_for between v_start and v_end
        and l.status::text in ('done', 'picked_up', 'offsite_picked_up')
    )::bigint as laundry_loads,
    (
      select count(*)
      from public.bicycle_repairs b
      where b.status = 'done'
        and b.requested_at >= (v_start::timestamp at time zone 'America/Los_Angeles')
        and b.requested_at < ((v_end + 1)::timestamp at time zone 'America/Los_Angeles')
    )::bigint as bikes_repaired;
end;
$$;

revoke all on function public.get_year_in_review_totals(integer, date) from public, anon, authenticated;
grant execute on function public.get_year_in_review_totals(integer, date) to service_role;
