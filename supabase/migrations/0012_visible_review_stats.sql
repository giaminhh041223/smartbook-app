-- Ensure hotel aggregates exclude hidden reviews after a re-run of earlier migrations.
update hotels h
set review_count = coalesce(
  (select count(*) from reviews r where r.hotel_id = h.id and r.hidden = false),
  0
);

update hotels h
set rating = coalesce(
  (select round(avg(r.score), 1) from reviews r where r.hotel_id = h.id and r.hidden = false),
  0
);
