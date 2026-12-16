-- Lecture seule. À lancer avant la migration (volumes), puis après : chaque
-- compte doit avoir « ecart » = 0. Sinon, des séances du journal n'ont pas été
-- copiées (doublon ou séance inexploitable) : les examiner avant de continuer.
select
  l.user_id,
  jsonb_array_length(coalesce(l.data -> 'sessions', '[]'::jsonb)) as seances_journal,
  (select count(*) from public.training_sessions s where s.user_id = l.user_id) as seances_table,
  jsonb_array_length(coalesce(l.data -> 'sessions', '[]'::jsonb))
    - (select count(*) from public.training_sessions s where s.user_id = l.user_id) as ecart,
  jsonb_array_length(coalesce(l.data -> 'records', '[]'::jsonb))
    - (select count(*) from public.athlete_records r where r.user_id = l.user_id) as ecart_records,
  jsonb_array_length(coalesce(l.data -> 'vitals', '[]'::jsonb))
    - (select count(*) from public.physiology_measures m where m.user_id = l.user_id) as ecart_mesures
from public.training_log l
order by ecart desc;
