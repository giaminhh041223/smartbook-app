-- Keep hotel aggregates derived from their real rows instead of synthetic display values.
update hotels h
set review_count = coalesce((select count(*) from reviews r where r.hotel_id = h.id), 0);

update hotels h
set rating = round((select avg(r.score) from reviews r where r.hotel_id = h.id), 1)
where exists (select 1 from reviews r where r.hotel_id = h.id);

update hotels h
set price_from = s.min_price,
    original_price_from = greatest(s.min_price, s.min_original)
from (
  select hotel_id, min(price) as min_price, min(original_price) as min_original
  from room_types
  group by hotel_id
) s
where s.hotel_id = h.id;

update hotels h
set free_cancellation = exists (
      select 1 from room_types rt where rt.hotel_id = h.id and rt.refundable
    ),
    breakfast_included = exists (
      select 1 from room_types rt where rt.hotel_id = h.id and rt.breakfast
    );
