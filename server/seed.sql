-- Fictional local fixtures. Reapplying leaves manual edits alone.
insert into planner_preferences values ('user_alex', 390, 1350), ('user_sam', 480, 1380)
on conflict do nothing;

insert into planner_chunks values ('user_alex', 'lunch', 'Lunch', 'bowl', 45), ('user_sam', 'lunch', 'Lunch break', 'bowl', 30)
on conflict do nothing;

insert into planner_days (account_id, local_date, revision, wake, bed, blocks) values
  ('user_alex', '2026-12-01', 1, 390, 1350, '[
    {"id":"run","title":"Morning run","icon":"run","start":420,"end":465,"done":true},
    {"id":"lunch-1","title":"Lunch","icon":"bowl","start":750,"end":795,"done":false}
  ]'),
  ('user_sam', '2026-12-01', 1, 480, 1380, '[
    {"id":"lunch-1","title":"Lunch break","icon":"bowl","start":720,"end":750,"done":false}
  ]')
on conflict do nothing;
