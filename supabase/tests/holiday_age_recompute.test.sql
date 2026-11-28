begin;

select plan(7);

-- helper exists
select has_function('public', 'holiday_child_age', array['date', 'integer', 'date']);

-- recompute age from birthdate (reference date supplied => deterministic)
select is(public.holiday_child_age('2010-05-04'::date, 0, '2026-12-20'::date), 16,
    'stored 0 does not hide an older child when birthdate is present');

select is(public.holiday_child_age('2010-05-04'::date, 16, '2026-12-20'::date), 16,
    'correct stored age is preserved');

-- no birthdate => fall back to provided age
select is(public.holiday_child_age(null, 5, '2026-12-20'::date), 5,
    'falls back to provided age when no birthdate');

select is(public.holiday_child_age(null, null, '2026-12-20'::date), null,
    'null age with no birthdate stays null');

-- genuine infant
select is(public.holiday_child_age('2026-12-19'::date, 0, '2026-12-20'::date), 0,
    'newborn is age 0');

select is(public.holiday_child_age('2026-12-20'::date, 0, '2026-12-20'::date), 0,
    'birthdate today is age 0');

select * from finish();

rollback;
