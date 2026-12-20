alter table public.holiday_registrations
  add column if not exists review_status text not null default 'none';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'holiday_registrations_review_status_check'
      and conrelid = 'public.holiday_registrations'::regclass
  ) then
    alter table public.holiday_registrations
      add constraint holiday_registrations_review_status_check
      check (review_status in ('none', 'needs_review', 'approved', 'rejected'));
  end if;
end;
$$;

alter table public.holiday_registrations
  add column if not exists fraud_flags jsonb not null default '[]'::jsonb,
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by text;

create index if not exists holiday_registrations_needs_review_idx
  on public.holiday_registrations (event_year)
  where review_status = 'needs_review';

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
