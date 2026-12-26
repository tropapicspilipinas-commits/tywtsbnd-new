-- Run once in the SQL Editor of the *tywtsbnd-voicemails* project (not the letters project).

create table public.voicemails (
  id           uuid primary key default gen_random_uuid(),
  code_hash    text not null unique,              -- scrambled submission number, never the number itself
  path         text not null unique,
  mime         text not null,
  bytes        integer not null check (bytes > 0),
  seconds      numeric(5,1) not null check (seconds > 0 and seconds <= 190),
  peaks        jsonb not null,
  may_share    boolean not null default false,    -- the person's own choice
  published_at timestamptz,                       -- Geloy's approval
  heard_at     timestamptz,
  created_at   timestamptz not null default now(),
  -- A private recording can never be public, whatever the website's code does.
  constraint private_is_never_public check (published_at is null or may_share)
);
create index voicemails_public on public.voicemails (published_at desc) where published_at is not null;

create table public.voicemail_limits (
  key        text primary key,
  hits       integer not null,
  started_at timestamptz not null
);

-- Counts attempts per visitor. Forgets everything older than a day.
create function public.voicemail_allow(p_key text, p_limit integer, p_minutes integer)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare n integer;
begin
  delete from public.voicemail_limits where started_at < now() - interval '1 day';
  insert into public.voicemail_limits as l (key, hits, started_at) values (p_key, 1, now())
  on conflict (key) do update set
    hits       = case when l.started_at < now() - make_interval(mins => p_minutes) then 1 else l.hits + 1 end,
    started_at = case when l.started_at < now() - make_interval(mins => p_minutes) then now() else l.started_at end
  returning hits into n;
  return n <= p_limit;
end $$;

-- Stops new recordings at about 850 MB, before the free plan's 1 GB is full.
create function public.voicemail_has_room()
returns boolean language sql security invoker set search_path = '' as $$
  select coalesce(sum(bytes), 0) < 850000000 from public.voicemails
$$;

-- Locked: only the website's server can reach any of this.
alter table public.voicemails enable row level security;
alter table public.voicemail_limits enable row level security;
revoke all on public.voicemails, public.voicemail_limits from anon, authenticated;
revoke all on function public.voicemail_allow(text, integer, integer), public.voicemail_has_room() from public, anon, authenticated;
grant usage on schema public to service_role;
grant select, insert, update, delete on public.voicemails, public.voicemail_limits to service_role;
grant execute on function public.voicemail_allow(text, integer, integer), public.voicemail_has_room() to service_role;

-- Private storage for the audio files.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('voicemails', 'voicemails', false, 4194304, array['audio/mp4', 'audio/webm', 'audio/ogg']);
