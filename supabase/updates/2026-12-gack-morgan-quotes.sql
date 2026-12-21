-- One-time update for the live database (2026-12): quotes for Gack and
-- Morgan. Run in the Supabase SQL Editor. Safe to run more than once.

update public.players as p
set quote = v.quote
from (values
  ('Gack', 'i would take a bullet for rohan'),
  ('Morgan', 'I’ll tell you my character after the next execution.')
) as v(name, quote)
where p.name = v.name;

select name, quote from public.players where name in ('Gack', 'Morgan');
