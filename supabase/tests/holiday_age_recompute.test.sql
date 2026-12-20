begin;

select plan(14);

-- helper exists
select has_function('public', 'holiday_child_age', array['date', 'integer', 'date']);
select has_function('public', 'sync_holiday_child_age_and_group', array[]::text[]);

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

-- RPC + table trigger enforcement when client supplies age = 0 with an older birthdate
with reg as (
    select public.register_holiday_family(
        'Sample Parent',
        '(650) 555-0109',
        'Mountain View',
        'house_apartment',
        '0_40k',
        '09:00 AM - 09:20 AM',
        'es',
        jsonb_build_array(
            jsonb_build_object(
                'name', 'Sample Teen',
                'birthdate', (((now() at time zone 'America/Los_Angeles')::date - interval '15 years')::date)::text,
                'age', 0,
                'school', 'Mountain View High'
            )
        )
    ) as payload
)
select is((payload->>'teenCards')::integer, 2,
    'register_holiday_family allocates 2 teen cards when birthdate is 15 even if client sent age 0')
from reg;

select is(c.age, 15,
    'holiday_children stores recomputed age 15 instead of client 0')
from public.holiday_children c
join public.holiday_registrations r on r.id = c.registration_id
where r.parent_name = 'Sample Parent'
limit 1;

select is(c.age_group, 'teen_15',
    'holiday_children stores recomputed age_group teen_15 instead of infant')
from public.holiday_children c
join public.holiday_registrations r on r.id = c.registration_id
where r.parent_name = 'Sample Parent'
limit 1;

-- Direct table insert with age = 0 and older birthdate is corrected by trigger
insert into public.holiday_children (registration_id, name, birthdate, age, age_group)
select
    r.id,
    'Direct Insert Kid',
    ((now() at time zone 'America/Los_Angeles')::date - interval '8 years')::date,
    0,
    'infant'
from public.holiday_registrations r
where r.parent_name = 'Sample Parent'
limit 1;

select is(
    (select row(age, age_group)::text from public.holiday_children where name = 'Direct Insert Kid'),
    '(8,child)',
    'trigger corrects direct holiday_children insert with age 0 and older birthdate'
);

with reg_older as (
    select public.register_holiday_family(
        'Older Teen Parent',
        '(650) 555-0118',
        'Mountain View',
        'house_apartment',
        '0_40k',
        '09:20 AM - 09:40 AM',
        'en',
        jsonb_build_array(
            jsonb_build_object(
                'name', 'Older Teen',
                'birthdate', (((now() at time zone 'America/Los_Angeles')::date - interval '17 years')::date)::text,
                'age', 0,
                'school', 'Mountain View High'
            )
        )
    ) as payload
)
select is((payload->>'teenCards')::integer, 2,
    'register_holiday_family allocates 2 teen cards when birthdate is 17 even if client sent age 0')
from reg_older;

with reg_younger as (
    select public.register_holiday_family(
        'Young Teen Parent',
        '(650) 555-0113',
        'Mountain View',
        'house_apartment',
        '0_40k',
        '09:40 AM - 10:00 AM',
        'en',
        jsonb_build_array(
            jsonb_build_object(
                'name', 'Young Teen',
                'birthdate', (((now() at time zone 'America/Los_Angeles')::date - interval '13 years')::date)::text,
                'age', 0,
                'school', 'Graham Middle'
            )
        )
    ) as payload
)
select is((payload->>'teenCards')::integer, 1,
    'register_holiday_family allocates 1 teen card when birthdate is 13 even if client sent age 0')
from reg_younger;

select * from finish();

rollback;
