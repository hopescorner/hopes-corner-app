-- Title-case existing holiday program child names so every entry, including
-- single-word surnames, starts each word with a capital letter.
-- New and edited registrations are normalized by the app before RPC writes.
update public.holiday_children
set name = initcap(btrim(regexp_replace(name, '\s+', ' ', 'g')))
where name is distinct from initcap(btrim(regexp_replace(name, '\s+', ' ', 'g')));
