-- DONE! is isolated from Vampir Koylu. Apply to a separate Supabase project.
create schema if not exists done_private;
revoke all on schema done_private from public, anon, authenticated;
create table if not exists done_private.rooms (
  code text primary key check (code ~ '^[A-Z0-9]{6}$'),
  host_id uuid not null references auth.users(id),
  state jsonb not null,
  revision bigint not null default 0,
  touched_at timestamptz not null default now()
);
alter table done_private.rooms enable row level security;
revoke all on all tables in schema done_private from public, anon, authenticated;
create index if not exists rooms_host_touched_idx on done_private.rooms(host_id, touched_at);
create index if not exists rooms_touched_idx on done_private.rooms(touched_at);

-- Service-only storage gateway. Edge Function authenticates membership and runs shared rules.
create or replace function public.done_read(p_code text) returns jsonb
language sql security definer set search_path = '' as $$
  select jsonb_build_object('state', state, 'revision', revision)
  from done_private.rooms where code = p_code;
$$;
create or replace function public.done_create(p_code text, p_host uuid, p_state jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Serializes creation per owner; bounds accidental or scripted room creation.
  perform pg_advisory_xact_lock(hashtextextended(p_host::text, 0));
  if (select count(*) from done_private.rooms where host_id=p_host and touched_at > now()-interval '1 hour') >= 10 then
    raise exception 'Saatlik 10 masa sınırına ulaşıldı.';
  end if;
  insert into done_private.rooms(code,host_id,state) values(p_code,p_host,p_state);
end;
$$;
create or replace function public.done_commit(p_code text, p_revision bigint, p_state jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare result bigint;
begin
  update done_private.rooms set state=p_state, revision=revision+1, touched_at=now()
  where code=p_code and revision=p_revision returning revision into result;
  return result;
end;
$$;
revoke all on function public.done_read(text), public.done_create(text,uuid,jsonb), public.done_commit(text,bigint,jsonb) from public, anon, authenticated;
grant execute on function public.done_read(text), public.done_create(text,uuid,jsonb), public.done_commit(text,bigint,jsonb) to service_role;

-- Media lease renewal does not invalidate players' in-flight gameplay revisions.
create or replace function public.done_photo_heartbeat(p_code text, p_actor uuid) returns void
language sql security definer set search_path = '' as $$
  update done_private.rooms set state=jsonb_set(state, '{photoLeaseUntil}',
    to_jsonb((extract(epoch from clock_timestamp())*1000)::bigint + 15000))
  where code=p_code and host_id=p_actor and state->>'phase' <> 'closed'
    and jsonb_array_length(state->'characters') > 0;
$$;
revoke all on function public.done_photo_heartbeat(text,uuid) from public, anon, authenticated;
grant execute on function public.done_photo_heartbeat(text,uuid) to service_role;

-- Used only inside Realtime policies. No hidden game state leaves the function.
create or replace function public.done_channel_access(p_topic text, p_write boolean) returns boolean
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
revoke all on function public.done_channel_access(text,boolean) from public, anon;
grant execute on function public.done_channel_access(text,boolean) to authenticated;
drop policy if exists done_receive on realtime.messages;
create policy done_receive on realtime.messages for select to authenticated
using (public.done_channel_access((select realtime.topic()), false));
drop policy if exists done_send on realtime.messages;
create policy done_send on realtime.messages for insert to authenticated
with check (public.done_channel_access((select realtime.topic()), true));

-- Manual cleanup is safe and also suitable for a scheduled job. Photos never enter this table.
create or replace function public.done_cleanup() returns void
language sql security definer set search_path = '' as $$
  delete from done_private.rooms where touched_at < now()-interval '24 hours';
$$;
revoke all on function public.done_cleanup() from public, anon, authenticated;
grant execute on function public.done_cleanup() to service_role;
