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
