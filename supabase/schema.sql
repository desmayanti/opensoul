-- ==============================================================================
-- OpenSoul Optional Supabase Schema
-- Run this in your Supabase SQL Editor ONLY if you want optional multi-user auth
-- and cloud syncing. Out of the box, OpenSoul runs 100% locally with zero setup.
-- ==============================================================================

create extension if not exists "pgcrypto";

-- 1. User Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Wanderer',
  email text not null default '',
  age integer,
  pronouns text not null default '',
  personality_traits text[] not null default '{}',
  personality_custom text not null default '',
  bio text not null default '',
  avatar_url text not null default '',
  onboarding_completed boolean not null default false,
  followers_count integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Profiles are readable by everyone"
  on public.profiles for select using (true);

create policy "Users can upsert own profile"
  on public.profiles for all
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- 2. User Personas (e.g., Zoe Natio)
create table if not exists public.personas (
  id text primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  pronouns text not null default '',
  description text not null default '',
  avatar_url text not null default '',
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.personas enable row level security;

create policy "Users manage their own personas"
  on public.personas for all
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- 3. Characters (Public Explore + Private Bots)
create table if not exists public.characters (
  id text primary key,
  owner_id uuid references auth.users (id) on delete set null,
  creator_name text not null default 'OpenSoul',
  name text not null,
  title text not null,
  tagline text not null default '',
  avatar_url text not null default '',
  story_background text not null,
  first_message text not null,
  tags text[] not null default '{}',
  joined_character_ids text[] not null default '{}',
  visibility text not null default 'public' check (visibility in ('public', 'private', 'draft')),
  chat_count integer not null default 0,
  is_featured boolean not null default false,
  is_seeded boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_characters_visibility on public.characters (visibility);
create index if not exists idx_characters_tags on public.characters using gin (tags);
create index if not exists idx_characters_chat_count on public.characters (chat_count desc);

alter table public.characters enable row level security;

create policy "Public characters are readable by everyone"
  on public.characters for select
  using (visibility = 'public' or auth.uid() = owner_id);

create policy "Users can insert own characters"
  on public.characters for insert
  with check (auth.uid() = owner_id);

create policy "Users can update own characters"
  on public.characters for update
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

create policy "Users can delete own characters"
  on public.characters for delete
  using (auth.uid() = owner_id);

-- 4. Conversation Sessions (Multi-Session / Parallel Storylines per Character)
create table if not exists public.chats (
  id text primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  character_id text not null references public.characters (id) on delete cascade,
  title text not null default '',
  persona_id text,
  vibe_mode text not null default 'immersive' check (vibe_mode in ('short', 'immersive', 'detailed')),
  temperature numeric(3,2) not null default 0.70,
  model_override text,
  last_message_preview text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_chats_owner_updated on public.chats (owner_id, updated_at desc);
create index if not exists idx_chats_owner_character on public.chats (owner_id, character_id, updated_at desc);

alter table public.chats enable row level security;

create policy "Users manage their own chats"
  on public.chats for all
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- 5. Messages (with Regenerate Variants support)
create table if not exists public.messages (
  id text primary key,
  chat_id text not null references public.chats (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  variants jsonb not null default '[]'::jsonb,
  active_variant_index integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_messages_chat_created on public.messages (chat_id, created_at asc);

alter table public.messages enable row level security;

create policy "Users manage their own messages"
  on public.messages for all
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- Helper RPC for atomic chat count bump on public characters
create or replace function public.increment_chat_count(char_id text)
returns void
language sql
security definer
as $$
  update public.characters
  set chat_count = chat_count + 1
  where id = char_id;
$$;
