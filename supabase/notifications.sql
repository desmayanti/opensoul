-- ============================================================================
-- OpenSoul: Proactive 2-Day Character Notifications Schema & RLS Policies
-- Run in Supabase SQL Editor when enabling Cloud Web Push.
-- ============================================================================

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_user_id
  on public.push_subscriptions (user_id);

create table if not exists public.notification_preferences (
  user_id uuid primary key,
  enabled boolean not null default true,
  inactivity_threshold_hours integer not null default 48
    check (inactivity_threshold_hours in (24, 48, 72, 168)),
  quiet_hours_enabled boolean not null default true,
  quiet_start_hour integer not null default 22
    check (quiet_start_hour between 0 and 23),
  quiet_end_hour integer not null default 7
    check (quiet_end_hour between 0 and 23),
  timezone text not null default 'Asia/Jakarta',
  muted_character_ids text[] not null default '{}',
  updated_at timestamptz not null default now()
);

-- Optional reminder tracking columns on chat_sessions
alter table if exists public.chat_sessions
  add column if not exists last_user_message_at timestamptz,
  add column if not exists last_proactive_ping_at timestamptz,
  add column if not exists notifications_muted boolean not null default false;

create index if not exists idx_chat_sessions_inactive_ping
  on public.chat_sessions (user_id, last_user_message_at desc)
  where notifications_muted = false;

-- Row-Level Security (RLS)
alter table public.push_subscriptions enable row level security;
alter table public.notification_preferences enable row level security;

drop policy if exists "Users manage own push subscriptions" on public.push_subscriptions;
create policy "Users manage own push subscriptions"
  on public.push_subscriptions
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage own notification preferences" on public.notification_preferences;
create policy "Users manage own notification preferences"
  on public.notification_preferences
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
