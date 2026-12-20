begin;
select plan(43);
insert into public.holiday_registrations(id, ticket_number, event_year, parent_name, phone, time_slot)
values ('10000000-0000-4000-8000-000000000001', 801, 2026, 'One', '5550100', '09:00 AM'),
       ('10000000-0000-4000-8000-000000000002', 802, 2026, 'Two', '5550101', '09:20 AM'),
       ('10000000-0000-4000-8000-000000000003', 803, 2026, 'Three', '5550102', 'Waitlist');
insert into public.holiday_children(registration_id, name, birthdate, age, age_group)
values (
  '10000000-0000-4000-8000-000000000003',
  'Waitlist Teen',
  ((now() at time zone 'America/Los_Angeles')::date - interval '16 years' - interval '1 day')::date,
  0,
  'infant'
);

select is(public.save_holiday_check_in('10000000-0000-4000-8000-000000000001', 2026, false, now(),
 'Staff', '', 1, 2, array['000001'], array['TEEN-01','TEEN-02'])->>'status', 'checked_in', 'check-in with multiple cards');
select is((select count(*) from public.holiday_gift_cards where serial in ('000001','TEEN-01','TEEN-02')), 3::bigint, 'all serials preserved');
select throws_ok($$select public.save_holiday_check_in('10000000-0000-4000-8000-000000000002', 2026, false, now(),
 'Staff', '', 1, 0, array['teen01'], '{}')$$, '23505', null, 'same card cannot be reused under another type or family');
select is((select status from public.holiday_registrations where ticket_number=802), 'registered', 'duplicate rolled back check-in');
select throws_ok($$select public.save_holiday_check_in('10000000-0000-4000-8000-000000000001', 2026, true, now(),
 'Staff', '', 1, 0, array['000001'], array['TEEN-02'])$$, '23514', null, 'reject excess numbers');
select is(public.save_holiday_check_in('10000000-0000-4000-8000-000000000001', 2026, true, now()-interval '1 second',
 'Other', '', 1, 0, '{}', '{}'), null::jsonb, 'stale edit rejected');
select is((select count(*) from public.holiday_gift_cards where registration_id='10000000-0000-4000-8000-000000000001'), 3::bigint, 'failed edits preserve assignments');
select ok(
  (select
    (s->>'checked_in_by') = 'Staff'
    and (s->>'grocery_cards')::integer = 1
    and (s->>'teen_cards')::integer = 1
   from (select public.save_holiday_check_in('10000000-0000-4000-8000-000000000001', 2026, true, now(),
     'Other', 'Test note', 3, 2, array['000001'], array['TEEN-02']) as s) e),
  'editing preserves check-in attribution and stores counts matching recorded serials'
);
select is((select count(*) from public.holiday_gift_cards where serial='TEEN-01'), 0::bigint, 'edit releases replaced cards');

select is(public.undo_holiday_check_in('10000000-0000-4000-8000-000000000001', 2026, now()-interval '1 second'),
 null::jsonb, 'stale undo rejected');
select is(public.undo_holiday_check_in('10000000-0000-4000-8000-000000000001', 2025, now()),
 null::jsonb, 'wrong year undo rejected');
select ok(
  (select status = 'checked_in' and notes = 'Test note' from public.holiday_registrations where ticket_number=801)
  and (select count(*) from public.holiday_gift_cards where registration_id='10000000-0000-4000-8000-000000000001') = 2,
  'failed undo keeps checked_in status, cards, and notes'
);
select ok(
  (select
    (u->>'status') = 'registered'
    and u->'checked_in_at' = 'null'::jsonb
    and u->'checked_in_by' = 'null'::jsonb
    and u->'notes' = 'null'::jsonb
    and (u->>'grocery_cards')::integer = 0
    and (u->>'teen_cards')::integer = 0
   from (select public.undo_holiday_check_in('10000000-0000-4000-8000-000000000001', 2026, now()) as u) t),
  'clean undo restores registered status, clears check-in fields and notes, resets card counts'
);
select is((select count(*) from public.holiday_gift_cards where registration_id='10000000-0000-4000-8000-000000000001'), 0::bigint, 'clean undo releases all cards');
select is(public.save_holiday_check_in('10000000-0000-4000-8000-000000000002', 2026, false, now(),
 'Staff', '', 1, 0, array['000001'], '{}')->>'status', 'checked_in', 'released serial can be reassigned after undo');
select is(public.undo_holiday_check_in('10000000-0000-4000-8000-000000000001', 2026, null),
 null::jsonb, 'undo rejects non-checked-in family');
select ok(
  (select
    (s->>'status') = 'checked_in'
    and (s->>'grocery_cards')::integer = 0
    and (s->>'teen_cards')::integer = 0
   from (select public.save_holiday_check_in('10000000-0000-4000-8000-000000000003', 2026, false, now(),
     'Staff', 'Waitlist note', 2, 0, '{}', '{}') as s) wc),
  'waitlist check-in without serials stores zero cards before undo'
);
select ok(
  (select
    (u->>'status') = 'waitlisted'
    and u->'checked_in_at' = 'null'::jsonb
    and u->'checked_in_by' = 'null'::jsonb
    and u->'notes' = 'null'::jsonb
    and (u->>'grocery_cards')::integer = 0
    and (u->>'teen_cards')::integer = 0
   from (select public.undo_holiday_check_in('10000000-0000-4000-8000-000000000003', 2026, now()) as u) w),
  'waitlist clean undo restores waitlisted status and resets cards to zero'
);
select is(public.save_holiday_check_in('10000000-0000-4000-8000-000000000003', 2026, false, now(),
 'Staff', '', 2, 1, array['GROC-1','GROC-2'], array['TEEN-9'], array['safeway', null], array['target'])->>'status',
 'checked_in', 'check-in records a store per card');
select is((select string_agg(coalesce(brand, 'none'), ',' order by kind, position) from public.holiday_gift_cards
  where registration_id='10000000-0000-4000-8000-000000000003'), 'safeway,none,target', 'stores follow their serials');
select throws_ok($$select public.save_holiday_check_in('10000000-0000-4000-8000-000000000003', 2026, true, now(),
 'Staff', '', 2, 1, array['GROC-1'], array['TEEN-9'], array['walmart'], array['safeway'])$$, '23514', null,
 'teen cards cannot be Safeway');
select throws_ok($$select public.save_holiday_check_in('10000000-0000-4000-8000-000000000003', 2026, true, now(),
 'Staff', '', 2, 1, array['GROC-1'], '{}', array['costco'], '{}')$$, '23514', null, 'unknown stores are rejected');
select is((select count(*) from public.holiday_gift_cards where registration_id='10000000-0000-4000-8000-000000000003'),
 3::bigint, 'a rejected store keeps the saved cards');
select is(public.save_holiday_check_in('10000000-0000-4000-8000-000000000003', 2026, true, now(),
 'Staff', '', 2, 1, array['GROC-1','GROC-2'], array['TEEN-9'], array['custom','walmart'], array['custom'],
 '[{"name":"Costco","amount":75}, null]'::jsonb, '[{"name":"Old Navy","amount":20}]'::jsonb)->>'status',
 'checked_in', 'other stores save with a name and amount');
select is((select string_agg(coalesce(brand_name, brand) || ':' || coalesce(amount::text, '-'), ',' order by kind, position)
  from public.holiday_gift_cards where registration_id='10000000-0000-4000-8000-000000000003'),
 'Costco:75,walmart:-,Old Navy:20', 'name and amount follow their serials');
select throws_ok($$select public.save_holiday_check_in('10000000-0000-4000-8000-000000000003', 2026, true, now(),
 'Staff', '', 2, 1, array['GROC-1'], '{}', array['custom'], '{}', '[{"name":"Costco"}]'::jsonb, '[]'::jsonb)$$,
 '23514', null, 'other store needs an amount');
select throws_ok($$select public.save_holiday_check_in('10000000-0000-4000-8000-000000000003', 2026, true, now(),
 'Staff', '', 2, 1, array['GROC-1'], '{}', array['target'], '{}', '[{"name":"Costco","amount":75}]'::jsonb, '[]'::jsonb)$$,
 '23514', null, 'listed stores cannot carry a custom amount');
insert into public.holiday_children(registration_id, name, birthdate, age, age_group)
values (
  '10000000-0000-4000-8000-000000000001',
  'Regular Teen',
  ((now() at time zone 'America/Los_Angeles')::date - interval '15 years' - interval '1 day')::date,
  0,
  'infant'
);
select ok(
  (select
    (s->>'status') = 'checked_in'
    and (s->>'grocery_cards')::integer = 0
    and (s->>'teen_cards')::integer = 0
   from (select public.save_holiday_check_in('10000000-0000-4000-8000-000000000001', 2026, false, now(),
     'Staff', '', 2, 0, '{}', '{}') as s) rc),
  'regular family check-in without serials stores zero cards before undo'
);
select ok(
  (select
    (u->>'status') = 'registered'
    and (u->>'grocery_cards')::integer = 1
    and (u->>'teen_cards')::integer = 2
   from (select public.undo_holiday_check_in('10000000-0000-4000-8000-000000000001', 2026, now()) as u) r),
  'regular clean undo still recomputes grocery and teen cards from birthdate'
);
insert into public.holiday_children(registration_id, name, birthdate, age, age_group)
values (
  '10000000-0000-4000-8000-000000000001',
  'Older Teen',
  ((now() at time zone 'America/Los_Angeles')::date - interval '17 years' - interval '1 day')::date,
  0,
  'infant'
), (
  '10000000-0000-4000-8000-000000000001',
  'Young Teen',
  ((now() at time zone 'America/Los_Angeles')::date - interval '13 years' - interval '1 day')::date,
  0,
  'infant'
);
select is(public.save_holiday_check_in('10000000-0000-4000-8000-000000000001', 2026, false, now(),
  'Staff', '', 0, 0, '{}', '{}')->>'status',
  'checked_in', 're-check-in regular family before older teen undo');
select ok(
  (select
    (u->>'status') = 'registered'
    and (u->>'grocery_cards')::integer = 1
    and (u->>'teen_cards')::integer = 5
   from (select public.undo_holiday_check_in('10000000-0000-4000-8000-000000000001', 2026, now()) as u) r),
  'undo allocates 1 card for age 13 and 2 cards each for ages 15 and 17'
);
select public.undo_holiday_check_in('10000000-0000-4000-8000-000000000003', 2026, now());
select ok(
  (select (s->>'grocery_cards')::integer = 0 and (s->>'teen_cards')::integer = 0
   from (select public.save_holiday_check_in('10000000-0000-4000-8000-000000000003', 2026, false, now(),
     'Staff', '', null, null, null, null) as s) w),
  'omitting card counts on waitlist check-in defaults to zero'
);
select is(public.save_holiday_check_in('10000000-0000-4000-8000-000000000001', 2026, false, now(),
  'Staff', '', 1, 1, array['LESS-G1'], array['LESS-T1'], null, null, null, null, true)->>'cards_completed',
  'true', 'check-in can mark cards completed when fewer cards are recorded');
select is(public.save_holiday_check_in('10000000-0000-4000-8000-000000000001', 2026, true, now(),
  'Staff', 'Edited note', 1, 1, array['LESS-G1'], array['LESS-T1'])->>'cards_completed',
  'true', 'editing without p_cards_completed preserves completed flag');
select is(public.set_holiday_cards_completed('10000000-0000-4000-8000-000000000001', 2026, now()-interval '1 second', false),
  null::jsonb, 'stale set_holiday_cards_completed rejected');
select is(public.set_holiday_cards_completed('10000000-0000-4000-8000-000000000001', 2026, now(), false)->>'cards_completed',
  'false', 'set_holiday_cards_completed clears completed flag');
select is(public.set_holiday_cards_completed('10000000-0000-4000-8000-000000000001', 2026, now(), true)->>'cards_completed',
  'true', 'set_holiday_cards_completed marks family complete');
select is((select count(*) from public.holiday_gift_cards where registration_id='10000000-0000-4000-8000-000000000001'),
  2::bigint, 'toggling cards_completed preserves saved serials');
select is(public.undo_holiday_check_in('10000000-0000-4000-8000-000000000001', 2026, now())->>'cards_completed',
  'false', 'undo resets cards_completed to false');
select is(public.set_holiday_cards_completed('10000000-0000-4000-8000-000000000001', 2026, null, true),
  null::jsonb, 'set_holiday_cards_completed rejects non-checked-in family');
select ok(not has_function_privilege('authenticated','public.set_holiday_cards_completed(uuid, integer, timestamptz, boolean)','execute')
      and not has_function_privilege('anon','public.set_holiday_cards_completed(uuid, integer, timestamptz, boolean)','execute'), 'set_holiday_cards_completed unavailable to client roles');
select ok(not has_function_privilege('authenticated','public.undo_holiday_check_in(uuid, integer, timestamptz)','execute')
      and not has_function_privilege('anon','public.undo_holiday_check_in(uuid, integer, timestamptz)','execute'), 'undo RPC unavailable to client roles');
select ok(not has_table_privilege('authenticated','public.holiday_gift_cards','select')
      and not has_table_privilege('anon','public.holiday_gift_cards','select'), 'serials unavailable to client roles');
select * from finish();
rollback;
