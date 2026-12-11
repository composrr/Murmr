-- Murmr accounts + sync (desktop now, iPhone later).
-- Lives in the shared personal project "draper-home", schema `murmr`
-- (schema created + exposed by the feedback work; `murmr.feedback` is not touched here).
--
-- Rules for every table:
--   * one set of rows per signed-in user; row-level security keeps each user to their own rows
--   * `updated_at` is the CLIENT's clock in unix ms and decides "last write wins"
--   * `server_updated_at` is stamped by the server on every write; clients pull "what changed since X" with it
--   * deletes are soft (`deleted = true`) so other devices learn about them
--   * ids are text, made by the client (32 hex chars on desktop; any unique string works)
--
-- Counters (streak days, filler words) are stored PER DEVICE and added up on read, so two
-- devices never overwrite each other's numbers.

grant usage on schema murmr to authenticated;

-- ---------- helpers ----------

create or replace function murmr.stamp_server_time() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.server_updated_at := clock_timestamp();
  return new;
end $$;

-- Last write wins: an update carrying an OLDER updated_at than the stored row is skipped.
create or replace function murmr.keep_newer() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.updated_at < old.updated_at then
    return null;
  end if;
  new.server_updated_at := clock_timestamp();
  return new;
end $$;

-- Milestones: the earliest crossing wins.
create or replace function murmr.keep_earliest() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.reached_at := least(new.reached_at, old.reached_at);
  new.server_updated_at := clock_timestamp();
  return new;
end $$;

-- ---------- tables ----------

create table if not exists murmr.devices (
  user_id      uuid not null default auth.uid() references auth.users on delete cascade,
  id           text not null,
  name         text not null,
  platform     text not null,            -- windows | macos | ios
  app_version  text,
  last_seen_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists murmr.dictionary_entries (
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  id          text not null,
  type        text not null check (type in ('word', 'replacement', 'snippet')),
  trigger     text not null,
  expansion   text,
  description text,
  is_regex    boolean not null default false,
  enabled     boolean not null default true,
  created_at  bigint not null,
  updated_at  bigint not null,
  deleted     boolean not null default false,
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);

create table if not exists murmr.dictionary_suggestions (
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  key           text not null,             -- type + lowercased trigger + lowercased expansion
  type          text not null check (type in ('word', 'replacement')),
  trigger       text not null,
  expansion     text,
  count         integer not null default 1,
  status        text not null default 'pending' check (status in ('pending', 'accepted', 'dismissed')),
  example       text,
  first_seen_at bigint not null,
  last_seen_at  bigint not null,
  updated_at    bigint not null,
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, key)
);

-- Insights need every dictation's numbers (no text). `text` is only filled when the
-- user turns on "Sync past dictations"; turning it off sets it back to null everywhere.
create table if not exists murmr.transcriptions (
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  id          text not null,
  device_id   text not null,
  created_at  bigint not null,
  word_count  integer not null,
  duration_ms bigint not null,
  target_app  text,
  text        text,
  updated_at  bigint not null,
  deleted     boolean not null default false,
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);

-- kind = 'streak_day' (key = yyyymmdd) or 'filler' (key = lowercased word).
-- value = that device's own running total; only that device writes its rows.
create table if not exists murmr.device_counters (
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  device_id  text not null,
  kind       text not null,
  key        text not null,
  value      bigint not null,
  updated_at bigint not null,
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, device_id, kind, key)
);

create table if not exists murmr.filler_events (
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  device_id  text not null,
  word       text not null,
  removed_at bigint not null,
  count      integer not null,
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, device_id, word, removed_at)
);

create table if not exists murmr.milestones (
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  key        text not null,
  reached_at bigint not null,
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, key)
);

-- The synced part of settings.json (never hotkeys, microphone, window or other per-machine keys).
create table if not exists murmr.settings (
  user_id    uuid not null default auth.uid() references auth.users on delete cascade primary key,
  data       jsonb not null,
  updated_at bigint not null,
  server_updated_at timestamptz not null default clock_timestamp()
);

-- ---------- triggers ----------

do $$
declare t text;
begin
  foreach t in array array['dictionary_entries', 'dictionary_suggestions', 'transcriptions', 'device_counters', 'settings'] loop
    execute format('drop trigger if exists keep_newer on murmr.%I', t);
    execute format('create trigger keep_newer before update on murmr.%I for each row execute function murmr.keep_newer()', t);
  end loop;
  foreach t in array array['dictionary_entries', 'dictionary_suggestions', 'transcriptions', 'device_counters', 'settings', 'filler_events', 'milestones'] loop
    execute format('drop trigger if exists stamp_insert on murmr.%I', t);
    execute format('create trigger stamp_insert before insert on murmr.%I for each row execute function murmr.stamp_server_time()', t);
  end loop;
  execute 'drop trigger if exists stamp_update on murmr.filler_events';
  execute 'create trigger stamp_update before update on murmr.filler_events for each row execute function murmr.stamp_server_time()';
  execute 'drop trigger if exists keep_earliest on murmr.milestones';
  execute 'create trigger keep_earliest before update on murmr.milestones for each row execute function murmr.keep_earliest()';
end $$;

-- ---------- indexes for "changed since" pulls ----------

create index if not exists dictionary_entries_changed on murmr.dictionary_entries (user_id, server_updated_at);
create index if not exists dictionary_suggestions_changed on murmr.dictionary_suggestions (user_id, server_updated_at);
create index if not exists transcriptions_changed on murmr.transcriptions (user_id, server_updated_at);
create index if not exists device_counters_changed on murmr.device_counters (user_id, server_updated_at);
create index if not exists filler_events_changed on murmr.filler_events (user_id, server_updated_at);
create index if not exists milestones_changed on murmr.milestones (user_id, server_updated_at);

-- ---------- row-level security ----------

do $$
declare t text;
begin
  foreach t in array array['devices', 'dictionary_entries', 'dictionary_suggestions', 'transcriptions', 'device_counters', 'filler_events', 'milestones', 'settings'] loop
    execute format('alter table murmr.%I enable row level security', t);
    execute format('drop policy if exists own_rows on murmr.%I', t);
    execute format('create policy own_rows on murmr.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('grant select, insert, update, delete on murmr.%I to authenticated', t);
  end loop;
end $$;
