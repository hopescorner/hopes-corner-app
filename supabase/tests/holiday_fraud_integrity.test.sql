begin;
select plan(20);

select is(
  public.holiday_normalize_phone('+1 (650) 555-9001'),
  '6505559001',
  'holiday_normalize_phone strips formatting and country code'
);

create temp table flagged_result as
select public.register_holiday_family(
  'Flagged Family',
  '6505559001',
  'Mountain View',
  p_time_slot => '09:00 AM - 09:20 AM',
  p_children => '[{"name":"Flagged Kid","birthdate":"2015-04-10","age":11,"school":"MVHS"}]',
  p_review_status => 'needs_review',
  p_fraud_flags => '[{"code":"prior_year_birthdate_mismatch","severity":"high","message":"Mismatch"}]'
) as payload;

select is(
  (select payload->>'reviewStatus' from flagged_result),
  'needs_review',
  'register_holiday_family returns the stored review status'
);

select is(
  (select payload->'fraudFlags'->0->>'code' from flagged_result),
  'prior_year_birthdate_mismatch',
  'register_holiday_family returns the stored fraud flags'
);

select is(
  (select review_status || '|' || (fraud_flags->0->>'code')
   from public.holiday_registrations
   where phone = '6505559001'),
  'needs_review|prior_year_birthdate_mismatch',
  'registration row stores review status and flags in the insert transaction'
);

create temp table dup_result as
select public.register_holiday_family(
  'Duplicate Family',
  '(650) 555-9001',
  'Mountain View',
  p_time_slot => '09:20 AM - 09:40 AM',
  p_children => '[{"name":"Other Kid","birthdate":"2016-05-05","age":10,"school":"MVHS"}]'
) as payload;

select is(
  (select payload->>'duplicatePhone' from dup_result),
  'true',
  'second same-year registration with the same phone returns duplicatePhone'
);

select is(
  (select payload->>'existingReviewStatus' from dup_result),
  'needs_review',
  'duplicate-phone response reports the existing review status'
);

select is(
  (select count(*) from public.holiday_registrations
   where public.holiday_normalize_phone(phone) = '6505559001'),
  1::bigint,
  'duplicate-phone registration is not inserted'
);

create temp table staff_dup_result as
select public.register_holiday_family(
  'Desk Family',
  '650-555-9001',
  'Mountain View',
  p_time_slot => '09:40 AM - 10:00 AM',
  p_children => '[{"name":"Desk Kid","birthdate":"2014-06-06","age":12,"school":"MVHS"}]',
  p_review_status => 'approved',
  p_staff => 'Desk Staff',
  p_block_duplicate_phone => false
) as payload;

select is(
  (select payload->>'reviewStatus' from staff_dup_result),
  'approved',
  'staff-created duplicate phone keeps the approved review status'
);

select ok(
  exists (
    select 1
    from staff_dup_result, jsonb_array_elements(payload->'fraudFlags') f
    where f->>'code' = 'duplicate_same_year_phone'
      and (f->>'relatedTicketNumber')::integer =
        (select (payload->>'relatedTicketNumber')::integer from dup_result)
  ),
  'staff-created duplicate phone stores the duplicate_same_year_phone flag'
);

select is(
  (select review_status || '|' || reviewed_by
   from public.holiday_registrations
   where parent_name = 'Desk Family'),
  'approved|Desk Staff',
  'staff-created flagged row records the reviewer'
);

select ok(
  (select reviewed_at is not null
   from public.holiday_registrations
   where parent_name = 'Desk Family'),
  'staff-created approved row records reviewed_at'
);

create temp table shared_result as
select public.register_holiday_family(
  'Second Family',
  '6505559002',
  'Mountain View',
  p_time_slot => '10:00 AM - 10:20 AM',
  p_children => '[{"name":"  flagged   kid  ","birthdate":"2015-04-10","age":11,"school":"MVHS"}]'
) as payload;

select is(
  (select payload->>'reviewStatus' from shared_result),
  'needs_review',
  'register_holiday_family auto-holds a shared child registration'
);

select ok(
  exists (
    select 1
    from shared_result, jsonb_array_elements(payload->'fraudFlags') f
    where f->>'code' = 'shared_child_across_families'
      and (f->>'relatedTicketNumber')::integer =
        (select (payload->>'ticketNumber')::integer from flagged_result)
  ),
  'shared child flag references the existing ticket'
);

select is(
  (select review_status from public.holiday_registrations where phone = '6505559002'),
  'needs_review',
  'shared child registration row is stored as needs_review'
);

select throws_ok(
  format(
    $$select public.save_holiday_check_in(%L::uuid, %s, false, null, %L, null, 1, 0, null, null)$$,
    (select payload->>'id' from flagged_result),
    public.current_holiday_event_year(),
    'Staff'
  ),
  'P0001',
  'REGISTRATION_NEEDS_REVIEW',
  'check-in is refused for a registration held for review'
);

select is(
  public.review_holiday_registration(
    (select (payload->>'id')::uuid from flagged_result),
    public.current_holiday_event_year(),
    'approve',
    'Staff Reviewer'
  )->>'review_status',
  'approved',
  'staff approval clears the check-in hold'
);

select ok(
  public.save_holiday_check_in(
    (select (payload->>'id')::uuid from flagged_result),
    public.current_holiday_event_year(),
    false,
    null,
    'Staff',
    null,
    1,
    0,
    null,
    null
  ) is not null,
  'approved registration can check in'
);

select is(
  (select status from public.holiday_registrations
   where id = (select (payload->>'id')::uuid from flagged_result)),
  'checked_in',
  'approved registration status becomes checked_in'
);

select ok(
  public.save_holiday_check_in(
    (select (payload->>'id')::uuid from staff_dup_result),
    public.current_holiday_event_year(),
    false,
    null,
    'Desk Staff',
    null,
    1,
    0,
    null,
    null
  ) is not null,
  'staff-approved flagged registration can check in without another approval'
);

create temp table different_dob_result as
select public.register_holiday_family(
  'Third Family',
  '6505559003',
  'Mountain View',
  p_time_slot => '10:20 AM - 10:40 AM',
  p_children => '[{"name":"Flagged Kid","birthdate":"2016-04-10","age":10,"school":"MVHS"}]'
) as payload;

select is(
  (select payload->>'reviewStatus' from different_dob_result),
  'none',
  'same child name with a different birthdate is not flagged as shared'
);

select * from finish();
rollback;
