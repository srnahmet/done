create index if not exists rooms_host_touched_idx on done_private.rooms(host_id, touched_at);
create index if not exists rooms_touched_idx on done_private.rooms(touched_at);

-- Used only inside Realtime policies. No hidden game state leaves the function.
create or replace function done_private.channel_access(p_topic text, p_write boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from done_private.rooms r
    where r.code = split_part(p_topic, ':', 2)
      and split_part(p_topic, ':', 1) = 'done'
      and array_length(string_to_array(p_topic, ':'),1) = 3
      and split_part(p_topic, ':', 3) in ('photos','requests','events')
      and r.state->>'phase' <> 'closed'
      and (r.host_id = auth.uid() or exists (
        select 1 from jsonb_array_elements(r.state->'players') p where p->>'id' = auth.uid()::text
      ))
      and (not p_write or split_part(p_topic, ':', 3) = 'requests'
        or (split_part(p_topic, ':', 3) = 'photos' and r.host_id = auth.uid()))
  );
$$;
revoke all on function done_private.channel_access(text,boolean) from public, anon;
grant usage on schema done_private to authenticated;
grant execute on function done_private.channel_access(text,boolean) to authenticated;
drop policy if exists done_receive on realtime.messages;
create policy done_receive on realtime.messages for select to authenticated
using (done_private.channel_access((select realtime.topic()), false));
drop policy if exists done_send on realtime.messages;
create policy done_send on realtime.messages for insert to authenticated
with check (done_private.channel_access((select realtime.topic()), true));


-- Public RPC access to the authorization helper is unnecessary.
drop function if exists public.done_channel_access(text,boolean);

-- Retire abandoned game rooms without storing or processing photos.
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;
select cron.schedule('done-room-retention', '17 * * * *', 'select public.done_cleanup();');
