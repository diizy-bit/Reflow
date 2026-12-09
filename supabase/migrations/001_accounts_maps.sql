-- Reflow v0.6.0 — accounts + per-user private maps (Supabase / Postgres).
--
-- HOW TO APPLY (Trey — this is the one manual step):
--   1. Open your Supabase project → SQL Editor → New query.
--   2. Paste this whole file and Run it.
--   3. In Supabase → Authentication → Providers, turn on Email (on by
--      default) and, if you want it, Google (needs a Google Cloud OAuth
--      client id/secret — see docs/hosted-accounts.md).
--   4. In Vercel → Project → Settings → Environment Variables, set:
--        VITE_SUPABASE_URL       = your Supabase project URL
--        VITE_SUPABASE_ANON_KEY  = your Supabase anon (public) key
--        SUPABASE_URL            = same project URL (server, /api/mcp)
--        SUPABASE_ANON_KEY       = same anon key (server, /api/mcp)
--      Never put the service_role key in the browser or in the repo.
--      The server only needs the anon key: it validates the user's JWT
--      with supabase.auth.getUser(token), and Row Level Security below
--      does the actual isolation.
--
-- SECURITY MODEL
--   * Every map and every proposal has an owner_id (auth.users id).
--   * Row Level Security is ON for both tables. A user can only
--     SELECT / INSERT / UPDATE / DELETE rows where owner_id = auth.uid().
--   * The ONLY exception is reading a map whose is_public = true — that
--     is the explicit "publish/share" flag, off by default. Nothing is
--     public unless a user turns it on for that one map.
--   * Local-first is unchanged: maps stay in the browser until the user
--     signs in and explicitly clicks "Import my local maps" in the app.
--     Sign-in alone uploads nothing.

create table if not exists public.reflow_maps (
  id text primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null default '',
  description text not null default '',
  process jsonb not null,
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.reflow_proposals (
  id text primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  map_id text not null,
  result_map_id text not null,
  kind text not null,
  status text not null default 'pending',
  description text not null default '',
  result_process jsonb not null,
  base_fingerprint text not null default '',
  before_health integer not null default 0,
  after_health integer not null default 0,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

create index if not exists reflow_maps_owner_idx on public.reflow_maps (owner_id);
create index if not exists reflow_proposals_owner_idx on public.reflow_proposals (owner_id);
create index if not exists reflow_proposals_map_idx on public.reflow_proposals (map_id);

alter table public.reflow_maps enable row level security;
alter table public.reflow_proposals enable row level security;

-- Maps: owners can do everything to their own rows. Anyone (signed in)
-- can read a map that its owner explicitly marked public.
drop policy if exists "reflow_maps_owner_all" on public.reflow_maps;
create policy "reflow_maps_owner_all" on public.reflow_maps
  for all
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists "reflow_maps_public_read" on public.reflow_maps;
create policy "reflow_maps_public_read" on public.reflow_maps
  for select
  using (is_public = true);

-- Proposals: owners only, all operations. A proposal is never public —
-- it is a staged change to one of your maps.
drop policy if exists "reflow_proposals_owner_all" on public.reflow_proposals;
create policy "reflow_proposals_owner_all" on public.reflow_proposals
  for all
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());
