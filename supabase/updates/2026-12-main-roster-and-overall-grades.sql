-- One-time update for the live database (2026-12). Run in the Supabase SQL
-- Editor. Safe to run more than once.
-- 1. Gack and Morgan join the main roster.
-- 2. Overall grades take the +/- from the "Clocktower Website Stuff" doc
--    (first value of each player's Tier line).

update public.players set core = true where name in ('Gack', 'Morgan');

update public.players as p
set overall_skill = v.grade
from (values
  ('Aden', 'C'),
  ('Alexandra', 'B+'),
  ('Asher', 'B'),
  ('Carina', 'A-'),
  ('Chris', 'C'),
  ('Filippos', 'C'),
  ('Jasmine', 'B'),
  ('Josh', 'D'),
  ('Kate', 'B-'),
  ('Natalie', 'C+'),
  ('Pavlik', 'S-'),
  ('Rohan', 'S'),
  ('Ryan', 'A+'),
  ('Vic', 'A'),
  ('Vincent', 'A'),
  ('Wendell', 'B-'),
  ('Will', 'C-'),
  ('Ziad', 'D+')
) as v(name, grade)
where p.name = v.name;

select name, core, overall_skill from public.players
where core or overall_skill <> '' order by name;
