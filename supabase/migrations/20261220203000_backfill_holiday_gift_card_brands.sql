update public.holiday_gift_cards
set brand = case
  when upper(replace(serial, '-', '')) ~ '^(SC)?874586[0-9]{10,}$' then 'walmart'
  when upper(replace(serial, '-', '')) ~ '^(04181[78][0-9]{22}|042000[0-9]{20}|AT[0-9]{9}|196742[0-9]{5}605812[0-9]{13})$' then 'target'
  when kind = 'grocery' and upper(replace(serial, '-', '')) ~ '^799366968676394252[0-9]{12}$' then 'safeway'
  else null
end
where brand is null
  and brand_name is null
  and amount is null
  and (
    upper(replace(serial, '-', '')) ~ '^(SC)?874586[0-9]{10,}$'
    or upper(replace(serial, '-', '')) ~ '^(04181[78][0-9]{22}|042000[0-9]{20}|AT[0-9]{9}|196742[0-9]{5}605812[0-9]{13})$'
    or (kind = 'grocery' and upper(replace(serial, '-', '')) ~ '^799366968676394252[0-9]{12}$')
  );
