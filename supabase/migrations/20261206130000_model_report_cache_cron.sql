-- The model report cache has never filled (found 2026-12-06).
--
-- pg_cron's `ai-model-report-cache` (20261104170000) has failed on every run since it was
-- scheduled: "invalid transaction termination ... at COMMIT". The procedure commits after each
-- report so one slow model cannot hold back the rest, and two things each forbid that:
--   1. the job's command was `set statement_timeout = '45min'; call ...` - two statements in one
--      command run as one implicit transaction block, inside which a procedure may not COMMIT;
--   2. the procedure carried `set search_path to 'public'`, and a procedure with a SET clause may
--      not COMMIT either.
-- So Admin model reports were always computed on demand, which is what timed out into "Retry".
--
-- Now the job's command is the CALL alone, the procedure sets its own statement timeout (for the
-- session, so it outlives each COMMIT), and it has no SET clause; every name in it is already
-- schema-qualified. The body is otherwise unchanged.
begin;

create or replace procedure public.refresh_ai_model_report_cache()
language plpgsql as $refresh$
declare
  days integer;
  today date := (now() at time zone 'UTC')::date;
  first_day date;
  from_at bigint; to_at bigint; previous_from bigint;
  summary jsonb;
  model jsonb;
begin
  perform pg_catalog.set_config('statement_timeout', '45min', false);
  foreach days in array array[30, 7, 90] loop
    first_day := today - (days - 1);
    from_at := (extract(epoch from first_day::timestamp) * 1000)::bigint;
    to_at := least((extract(epoch from (today + 1)::timestamp) * 1000)::bigint, (extract(epoch from clock_timestamp()) * 1000)::bigint);
    previous_from := from_at - (to_at - from_at);
    summary := public.read_ai_model_report_cached(first_day::text, today::text, from_at, to_at, previous_from, null, null, null, 0);
    commit;
    if days = 30 then
      for model in select value from pg_catalog.jsonb_array_elements(summary -> 'models') loop
        begin
          perform public.read_ai_model_report_cached(first_day::text, today::text, from_at, to_at, previous_from,
            model ->> 'provider', model ->> 'modelId', model ->> 'upstreamModel', 0);
        exception when others then
          raise warning 'model report % failed: %', model ->> 'modelId', sqlerrm;
        end;
        commit;
      end loop;
    end if;
  end loop;
  delete from public.ai_model_report_cache where built_at < (extract(epoch from now()) * 1000)::bigint - 8::bigint * 86400000;
  commit;
end
$refresh$;

revoke all on procedure public.refresh_ai_model_report_cache() from public, anon, authenticated;

do $$
declare
  v_job bigint;
begin
  for v_job in select jobid from cron.job where jobname = 'ai-model-report-cache' loop
    perform cron.unschedule(v_job);
  end loop;
  perform cron.schedule('ai-model-report-cache', '7 */3 * * *', $job$call public.refresh_ai_model_report_cache()$job$);
end $$;

commit;
