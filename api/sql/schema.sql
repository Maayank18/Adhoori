-- Adhoori schema for Supabase Postgres.
-- Enable RLS and create no public policies. The API uses the service role.

create extension if not exists pgcrypto;

create table if not exists families (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  access_token_hash text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists members (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  name text not null,
  relation text not null default '',
  language text not null default 'hi-IN',
  voice_id text,
  created_at timestamptz not null default now()
);

create table if not exists photos (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  path text not null,
  created_at timestamptz not null default now()
);

create table if not exists tags (
  id uuid primary key default gen_random_uuid(),
  photo_id uuid not null references photos(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  x double precision not null check (x >= 0 and x <= 1),
  y double precision not null check (y >= 0 and y <= 1),
  created_at timestamptz not null default now()
);

create table if not exists stories (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  photo_id uuid not null references photos(id) on delete cascade,
  asker_id uuid not null references members(id),
  teller_id uuid not null references members(id),
  question text not null,
  status text not null default 'ASKED',
  title text,
  follow_up text,
  cut_ms integer,
  error text,
  suspense boolean,
  transcript_original text,
  transcript_translated text,
  transcript_part1 text,
  transcript_part2 text,
  translated_part1 text,
  translated_part2 text,
  sentences_json jsonb,
  pipeline_json jsonb,
  created_at timestamptz not null default now()
);

create table if not exists elder_links (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references stories(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists consents (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  story_id uuid not null references stories(id) on delete cascade,
  granted boolean not null,
  audio_path text,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists audio (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references stories(id) on delete cascade,
  kind text not null,
  language text,
  path text not null,
  created_at timestamptz not null default now()
);

create table if not exists calls (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references stories(id) on delete cascade,
  room text not null,
  overlap_seconds integer not null default 0,
  completed_at timestamptz,
  asker_joined_at timestamptz,
  teller_joined_at timestamptz,
  both_since timestamptz,
  processed_events jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists processing_artifacts (
  story_id uuid primary key references stories(id) on delete cascade,
  wav_path text,
  transcript_json jsonb,
  sentences_json jsonb,
  cut_json jsonb,
  created_at timestamptz not null default now()
);

alter table families enable row level security;
alter table members enable row level security;
alter table photos enable row level security;
alter table tags enable row level security;
alter table stories enable row level security;
alter table elder_links enable row level security;
alter table consents enable row level security;
alter table audio enable row level security;
alter table calls enable row level security;
alter table processing_artifacts enable row level security;
