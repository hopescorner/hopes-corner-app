begin;
select plan(7);

insert into public.guests (id, external_id, first_name, last_name, full_name, housing_status, age_group, gender, location)
values
  ('00000000-0000-0000-0000-00000000a001'::uuid, 'WMG1', 'Test', 'GuestOne', 'Test GuestOne', 'Unhoused', 'Adult 18-59', 'Unknown', 'Mountain View'),
  ('00000000-0000-0000-0000-00000000a002'::uuid, 'WMG2', 'Test', 'GuestTwo', 'Test GuestTwo', 'Unhoused', 'Adult 18-59', 'Unknown', 'Mountain View')
on conflict (id) do nothing;

select lives_ok(
  $$insert into public.shower_walmart_gift_cards (guest_id, season, serial, handed_out_by)
    values ('00000000-0000-0000-0000-00000000a001'::uuid, '2026-2027', '874586-0001-0001', 'Isabelle')$$,
  'allows issuing one $25 Walmart gift card to a guest in a season'
);

select throws_ok(
  $$insert into public.shower_walmart_gift_cards (guest_id, season, serial, handed_out_by)
    values ('00000000-0000-0000-0000-00000000a001'::uuid, '2026-2027', '874586-0001-0002', 'Araceli')$$,
  '23505',
  null,
  'blocks issuing a second Walmart gift card to the same guest in the same season'
);

select throws_ok(
  $$insert into public.shower_walmart_gift_cards (guest_id, season, serial, handed_out_by)
    values ('00000000-0000-0000-0000-00000000a002'::uuid, '2026-2027', '87458600010001', 'Priscilla')$$,
  '23505',
  null,
  'blocks reusing the same card serial across guests even without hyphens'
);

select throws_ok(
  $$insert into public.shower_walmart_gift_cards (guest_id, season, serial, handed_out_by)
    values ('00000000-0000-0000-0000-00000000a002'::uuid, '2026-2027', '874586-0001-0003', 'SomeoneElse')$$,
  '23514',
  null,
  'rejects staff names outside Araceli, Isabelle, Priscilla'
);

select lives_ok(
  $$insert into public.shower_walmart_gift_cards (guest_id, season, serial, handed_out_by)
    values ('00000000-0000-0000-0000-00000000a001'::uuid, '2027-2028', '874586-0001-0004', 'Araceli')$$,
  'allows the same guest to receive a card in a future Dec-Jan season'
);

select ok(
  (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.shower_walmart_gift_cards'::regclass),
  'enforces RLS on shower_walmart_gift_cards'
);

insert into public.guests (id, external_id, first_name, last_name, full_name, housing_status, age_group, gender, location)
select
  ('00000000-0000-0000-0000-00000000b' || lpad(to_hex(i), 3, '0'))::uuid,
  'WMGL' || i,
  'Limit',
  'Guest' || i,
  'Limit Guest' || i,
  'Unhoused',
  'Adult 18-59',
  'Unknown',
  'Mountain View'
from generate_series(1, 30) as i
on conflict (id) do nothing;

insert into public.shower_walmart_gift_cards (guest_id, season, serial, handed_out_by)
select
  ('00000000-0000-0000-0000-00000000b' || lpad(to_hex(i), 3, '0'))::uuid,
  '2028-2029',
  '874586-2829-' || lpad(i::text, 4, '0'),
  'Isabelle'
from generate_series(1, 30) as i;

select throws_ok(
  $$insert into public.shower_walmart_gift_cards (guest_id, season, serial, handed_out_by)
    values ('00000000-0000-0000-0000-00000000a002'::uuid, '2028-2029', '874586-2829-0031', 'Priscilla')$$,
  'P0001',
  null,
  'blocks issuing a 31st Walmart gift card in the same Dec-Jan season'
);

select * from finish();
rollback;
