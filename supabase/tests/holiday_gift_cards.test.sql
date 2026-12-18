begin;
select plan(11);
insert into public.holiday_registrations(id, ticket_number, event_year, parent_name, phone, time_slot)
values ('10000000-0000-4000-8000-000000000001', 801, 2026, 'One', '5550100', '09:00 AM'),
       ('10000000-0000-4000-8000-000000000002', 802, 2026, 'Two', '5550101', '09:20 AM');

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
select is(public.save_holiday_check_in('10000000-0000-4000-8000-000000000001', 2026, true, now(),
 'Other', '', 1, 1, array['000001'], array['TEEN-02'])->>'checked_in_by', 'Staff', 'editing preserves check-in attribution');
select is((select count(*) from public.holiday_gift_cards where serial='TEEN-01'), 0::bigint, 'edit releases replaced cards');
update public.holiday_registrations set status='registered' where ticket_number=801;
select is((select count(*) from public.holiday_gift_cards where registration_id='10000000-0000-4000-8000-000000000001'), 0::bigint, 'undo releases all cards');
select ok(not has_table_privilege('authenticated','public.holiday_gift_cards','select')
      and not has_table_privilege('anon','public.holiday_gift_cards','select'), 'serials unavailable to client roles');
select * from finish();
rollback;
