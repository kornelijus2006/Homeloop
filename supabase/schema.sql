-- Homeloop database. Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Also turn on: Authentication -> Sign In / Providers -> "Allow anonymous sign-ins".

create extension if not exists pgcrypto;

create table if not exists families (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique,
  clock_offset_min integer not null default 0,
  created_at timestamptz not null default now()
);

-- Which signed-in device belongs to which family. Filled only by the two functions below.
create table if not exists memberships (
  user_id uuid not null references auth.users on delete cascade,
  family_id uuid not null references families on delete cascade,
  primary key (user_id, family_id)
);

create table if not exists members (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families on delete cascade,
  name text not null,
  role text not null check (role in ('parent', 'child')),
  color text not null,
  -- Live GPS position, shared with the family while the app is open. Only the latest point is kept, no history.
  lat double precision,
  lng double precision,
  loc_label text,
  loc_at timestamptz,
  points integer not null default 0
);

alter table members add column if not exists points integer not null default 0;
alter table families add column if not exists payout_points integer not null default 100;
alter table families add column if not exists payout_eur numeric(8,2) not null default 10;
alter table members add column if not exists accuracy double precision;
alter table pickups add column if not exists claimed_at timestamptz;
alter table pickups alter column place_lat drop not null;
alter table pickups alter column place_lng drop not null;
alter table members add column if not exists user_id uuid references auth.users on delete set null;

create table if not exists pickups (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families on delete cascade,
  child_id uuid not null references members on delete cascade,
  place_name text not null,
  -- Null when the place is just words everyone knows ("Močiutės namai"); then every adult is asked at once.
  place_lat double precision,
  place_lng double precision,
  pickup_at timestamptz not null,
  status text not null default 'open' check (status in ('open', 'asking', 'claimed', 'done', 'nobody')),
  claimed_by uuid references members on delete set null,
  claimed_at timestamptz,
  asked_member uuid references members on delete set null,
  asked_at timestamptz,
  declined uuid[] not null default '{}',
  version integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists items (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families on delete cascade,
  name text not null,
  done boolean not null default false,
  added_by uuid references members on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists chores (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families on delete cascade,
  title text not null,
  assignee uuid references members on delete set null,
  points integer not null default 5,
  repeat text not null default 'none' check (repeat in ('none', 'daily', 'weekly')),
  done_by uuid references members on delete set null,
  done_at timestamptz,
  -- A child's "done" waits here until a parent checks it.
  pending_by uuid references members on delete set null,
  pending_at timestamptz,
  created_at timestamptz not null default now()
);

alter table chores add column if not exists pending_by uuid references members on delete set null;
alter table chores add column if not exists pending_at timestamptz;

create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families on delete cascade,
  title text not null,
  starts_at timestamptz not null,
  duration_min integer not null default 0,
  member_ids uuid[] not null default '{}',
  created_by uuid references members on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists notes (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families on delete cascade,
  text text not null,
  color text not null default '#ffd84d',
  author uuid references members on delete set null,
  created_at timestamptz not null default now()
);

-- Pocket money: a child asks to cash in points, a parent marks it paid (money itself changes hands outside the app).
create table if not exists payouts (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families on delete cascade,
  member_id uuid not null references members on delete cascade,
  points integer not null check (points > 0),
  eur numeric(8,2) not null,
  status text not null default 'requested' check (status in ('requested', 'paid', 'declined')),
  paid_by uuid references members on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists activity (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families on delete cascade,
  kind text not null,
  text text not null,
  created_at timestamptz not null default now()
);

-- ---------- Access rules: a device sees only the families it joined ----------

create or replace function is_member(fid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships where family_id = fid and user_id = auth.uid())
$$;

alter table families enable row level security;
alter table memberships enable row level security;
alter table members enable row level security;
alter table pickups enable row level security;
alter table items enable row level security;
alter table activity enable row level security;
alter table chores enable row level security;
alter table events enable row level security;
alter table notes enable row level security;
alter table payouts enable row level security;

drop policy if exists fam_read on families;
create policy fam_read on families for select using (is_member(id));
drop policy if exists fam_update on families;
create policy fam_update on families for update using (is_member(id));

drop policy if exists own_memberships on memberships;
create policy own_memberships on memberships for select using (user_id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['members', 'pickups', 'items', 'activity', 'chores', 'events', 'notes', 'payouts'] loop
    execute format('drop policy if exists family_rows on %I', t);
    execute format(
      'create policy family_rows on %I for all using (is_member(family_id)) with check (is_member(family_id))', t);
  end loop;
end $$;

-- ---------- Creating and joining a family ----------

create or replace function create_family(p_name text) returns families
language plpgsql security definer set search_path = public as $$
declare f families;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into families (name, code)
  values (p_name, upper(substr(md5(gen_random_uuid()::text), 1, 6)))
  returning * into f;
  insert into memberships (user_id, family_id) values (auth.uid(), f.id);
  return f;
end $$;

create or replace function join_family(p_code text) returns families
language plpgsql security definer set search_path = public as $$
declare f families;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into f from families where code = upper(trim(p_code));
  if f.id is null then raise exception 'no such family'; end if;
  insert into memberships (user_id, family_id) values (auth.uid(), f.id) on conflict do nothing;
  return f;
end $$;

-- Leaving a family: this account stops belonging to it, so signing in again (e.g. with Google) won't bring it back.
create or replace function leave_family(p_family uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update members set user_id = null where family_id = p_family and user_id = auth.uid();
  delete from memberships where family_id = p_family and user_id = auth.uid();
end $$;

-- Points are added on the server so two phones can't overwrite each other's total.
create or replace function add_points(p_member uuid, p_points integer) returns void
language plpgsql security invoker set search_path = public as $$
begin
  update members set points = points + p_points where id = p_member;
end $$;

-- Paying out takes the points in the same step, and only once per request.
create or replace function settle_payout(p_id uuid, p_status text, p_by uuid) returns boolean
language plpgsql security invoker set search_path = public as $$
declare r payouts;
begin
  update payouts set status = p_status, paid_by = p_by
  where id = p_id and status = 'requested' and p_status in ('paid', 'declined')
  returning * into r;
  if r.id is null then return false; end if;
  if p_status = 'paid' then
    update members set points = points - r.points where id = r.member_id;
  end if;
  return true;
end $$;

grant execute on function create_family(text), join_family(text), leave_family(uuid), add_points(uuid, integer), settle_payout(uuid, text, uuid) to authenticated;

-- New Supabase projects don't give the API roles access to tables made in SQL; row-level security above still decides which rows.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on memberships from authenticated;
grant select on memberships to authenticated;

-- ---------- Live updates to every phone ----------

alter table families replica identity full;
alter table members replica identity full;
alter table pickups replica identity full;
alter table items replica identity full;
alter table activity replica identity full;
alter table chores replica identity full;
alter table events replica identity full;
alter table notes replica identity full;
alter table payouts replica identity full;

do $$
declare t text;
begin
  foreach t in array array['families', 'members', 'pickups', 'items', 'activity', 'chores', 'events', 'notes', 'payouts'] loop
    if not exists (
      select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table %I', t);
    end if;
  end loop;
end $$;

-- ---------- Notifications (server clock + web push) ----------
-- The server function supabase/functions/tick runs every minute: it asks, reminds and raises alarms
-- even when every phone is closed, and sends push notifications to the phones that turned them on.

alter table pickups add column if not exists reminded_at timestamptz;

-- One row per phone that turned notifications on. Only the server reads it.
create table if not exists push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references auth.users on delete cascade,
  family_id uuid not null references families on delete cascade,
  member_id uuid references members on delete cascade,
  p256dh text not null,
  auth text not null,
  lang text not null default 'lt',
  updated_at timestamptz not null default now()
);
alter table push_subscriptions enable row level security;
revoke all on push_subscriptions from anon, authenticated;

-- The server's own key pair for signing pushes. The server makes it on its first run; nobody types it anywhere.
create table if not exists push_keys (
  id text primary key,
  public_key text not null,
  private_jwk jsonb not null
);
alter table push_keys enable row level security;
revoke all on push_keys from anon, authenticated;

-- Phones need only the public half, to subscribe.
create or replace function vapid_public_key() returns text
language sql stable security definer set search_path = public as $$
  select public_key from push_keys where id = 'vapid'
$$;

-- A phone saves (or updates) its subscription for the member using it, in its language.
create or replace function save_push(p_endpoint text, p_p256dh text, p_auth text, p_family uuid, p_member uuid, p_lang text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not is_member(p_family) then raise exception 'not allowed'; end if;
  if not exists (select 1 from members where id = p_member and family_id = p_family) then raise exception 'no such member'; end if;
  insert into push_subscriptions (endpoint, user_id, family_id, member_id, p256dh, auth, lang, updated_at)
  values (p_endpoint, auth.uid(), p_family, p_member, p_p256dh, p_auth, case when p_lang = 'en' then 'en' else 'lt' end, now())
  on conflict (endpoint) do update set
    user_id = excluded.user_id, family_id = excluded.family_id, member_id = excluded.member_id,
    p256dh = excluded.p256dh, auth = excluded.auth, lang = excluded.lang, updated_at = now();
end $$;

grant execute on function vapid_public_key(), save_push(text, text, text, uuid, uuid, text) to authenticated;

-- The server function signs in as service_role; new projects don't grant it table access either.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;

-- Every minute, call the server function (deployed as "tick", without JWT verification: it only does work that is due).
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule('homeloop-tick') where exists (select 1 from cron.job where jobname = 'homeloop-tick');
select cron.schedule(
  'homeloop-tick',
  '* * * * *',
  $$ select net.http_post(
       url := 'https://ikakyintgdiunurroanl.supabase.co/functions/v1/tick',
       headers := '{"Content-Type": "application/json"}'::jsonb,
       body := '{}'::jsonb
     ) $$
);
