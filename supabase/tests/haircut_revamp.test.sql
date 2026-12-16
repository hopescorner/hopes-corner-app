begin;
select plan(19);

insert into public.guests (id, external_id, first_name, last_name, full_name, housing_status, age_group, gender, location) values
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'HC-TEST-1', 'Haircut', 'One', 'Haircut One', 'Unhoused', 'Adult 18-59', 'Unknown', 'Mountain View'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2', 'HC-TEST-2', 'Haircut', 'Two', 'Haircut Two', 'Unhoused', 'Adult 18-59', 'Unknown', 'Mountain View'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3', 'HC-TEST-3', 'Haircut', 'Three', 'Haircut Three', 'Unhoused', 'Adult 18-59', 'Unknown', 'Mountain View');

select is(
  (select status::text from public.book_haircut_slot('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', '2026-12-16', '08:00'::time, 'Stylist 1')),
  'assigned',
  'book_haircut_slot assigns a scheduled haircut with assigned status'
);

select throws_like(
  $$select * from public.book_haircut_slot('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', '2026-12-16', '08:15'::time, 'Stylist 2')$$,
  '%already has a haircut%',
  'prevents double booking the same guest on the same date'
);

select throws_like(
  $$select * from public.book_haircut_slot('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2', '2026-12-16', '08:00'::time, 'Stylist 1')$$,
  '%already assigned%',
  'prevents double booking the same stylist slot'
);

select lives_ok(
  $$update public.haircut_visits set status = 'cancelled'
    where guest_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1' and service_date = '2026-12-16'$$,
  'cancelling a haircut succeeds'
);

select lives_ok(
  $$select * from public.book_haircut_slot('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2', '2026-12-16', '08:00'::time, 'Stylist 1')$$,
  'another guest can take a cancelled stylist slot'
);

select lives_ok(
  $$select * from public.book_haircut_slot('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', '2026-12-16', '08:15'::time, 'Stylist 1', 'waiting')$$,
  'a cancelled guest can be re-booked on the same date'
);

select is(
  (select slot_time::text from public.move_haircut_slot(
    (select id from public.haircut_visits where guest_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1' and service_date = '2026-12-16' and status <> 'cancelled'),
    '08:30'::time,
    'Stylist 2',
    true
  )),
  '08:30:00',
  'move_haircut_slot moves a guest to an open slot'
);

select is(
  (select count(*)::integer from public.move_haircut_slot(
    (select id from public.haircut_visits where guest_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1' and service_date = '2026-12-16' and status <> 'cancelled'),
    '08:00'::time,
    'Stylist 1',
    true
  )),
  2,
  'move_haircut_slot atomically swaps two scheduled guests and returns both rows'
);

select is(
  (select stylist_name || '@' || to_char(slot_time, 'HH24:MI') from public.haircut_visits where guest_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2' and service_date = '2026-12-16' and status <> 'cancelled'),
  'Stylist 2@08:30',
  'swap places the displaced guest into the source guest previous slot'
);

select is(
  (select status::text from public.book_haircut_slot('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3', '2026-12-16', null, null, 'waiting')),
  'waiting',
  'book_haircut_slot supports unscheduled waitlist entries'
);

select is(
  (select stylist_name || '@' || to_char(slot_time, 'HH24:MI') from public.move_haircut_slot(
    (select id from public.haircut_visits where guest_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3' and service_date = '2026-12-16'),
    '09:00'::time,
    'Stylist 3',
    false
  )),
  'Stylist 3@09:00',
  'waitlisted guest can be moved into an open stylist slot'
);

select lives_ok(
  $$insert into public.haircut_photo_waivers (
      haircut_visit_id, guest_id, guest_printed_name, consent_text, signature_data_url, before_photo_data_url, before_photo_filename, before_photo_captured_at
    ) values (
      (select id from public.haircut_visits where guest_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3' and service_date = '2026-12-16'),
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3',
      'Haircut Three',
      'I consent to before and after haircut photos.',
      'data:image/png;base64,iVBORw0KGgo=',
      'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      'haircut-three-2026-12-16-before.jpg',
      now()
    )$$,
  'inserting a photo waiver and before photo succeeds'
);

select is(
  (select before_photo_filename from public.haircut_photo_waivers where guest_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3'),
  'haircut-three-2026-12-16-before.jpg',
  'before_photo_filename persists organized guest-name and date filename'
);

select is(
  (select (photo_waiver_signed_at is not null)::text || ':' || before_photo_captured::text || ':' || after_photo_captured::text
   from public.haircut_visits where guest_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3' and service_date = '2026-12-16'),
  'true:true:false',
  'sync trigger updates waiver and photo flags on haircut_visits upon insert'
);

select lives_ok(
  $$update public.haircut_photo_waivers
    set after_photo_data_url = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
        after_photo_filename = 'haircut-three-2026-12-16-after.jpg',
        after_photo_captured_at = now()
    where guest_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3'$$,
  'updating after photo succeeds'
);

select is(
  (select after_photo_filename from public.haircut_photo_waivers where guest_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3'),
  'haircut-three-2026-12-16-after.jpg',
  'after_photo_filename persists organized guest-name and date filename'
);

select is(
  (select after_photo_captured from public.haircut_visits where guest_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3' and service_date = '2026-12-16'),
  true,
  'sync trigger updates after_photo_captured on haircut_visits'
);

select is(
  (select relreplident::text from pg_class where relname = 'haircut_visits' and relnamespace = 'public'::regnamespace),
  'f',
  'haircut_visits uses replica identity full for realtime delete payloads'
);

select is(
  (select count(*)::integer from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'haircut_visits'),
  1,
  'haircut_visits is registered in supabase_realtime publication'
);

select * from finish();
rollback;
