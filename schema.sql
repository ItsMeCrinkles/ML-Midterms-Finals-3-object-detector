-- Supabase PostgreSQL Schema & Row-Level Security Policies
-- Three-Model Object Detection Website (phone, mouse, charger)
--
-- Tables documented here match the serverless API routes in api/:
--   - public.profiles   (api/users.js, role lookups in detections/feedback/analytics)
--   - public.detections (api/detections.js, api/analytics.js, api/health.js)
--   - public.feedback   (api/feedback.js)
--
-- Note: Vercel API routes use SUPABASE_SERVICE_ROLE_KEY server-side and enforce
-- authentication, ownership, and admin role checks in code. RLS policies below
-- enforce equivalent least-privilege rules for direct authenticated client access.

create extension if not exists pgcrypto;

-- ============================================================================
-- 1. Tables
-- ============================================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  role text not null default 'user' check (role in ('user', 'admin')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.detections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  model_name text not null,
  source_name text not null default 'upload',
  mode text not null default 'single',
  confidence_threshold double precision not null default 0.5,
  object_count integer not null default 0 check (object_count >= 0),
  no_object_detected boolean not null default false,
  inference_ms double precision not null default 0 check (inference_ms >= 0),
  summary_labels text not null default '',
  detections_json jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  detection_id uuid references public.detections (id) on delete set null,
  user_id uuid not null references auth.users (id) on delete cascade,
  feedback_type text not null default 'wrong_label',
  expected_label text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 2. Indexes
-- ============================================================================

create index if not exists idx_detections_user_created
  on public.detections (user_id, created_at desc);

create index if not exists idx_detections_model_name
  on public.detections (model_name);

create index if not exists idx_feedback_user_created
  on public.feedback (user_id, created_at desc);

create index if not exists idx_feedback_detection_id
  on public.feedback (detection_id);

-- ============================================================================
-- 3. Auto-Provision Profile on Sign-Up
-- ============================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, role, is_active)
  values (new.id, new.email, 'user', true)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ============================================================================
-- 4. Row-Level Security (RLS)
-- ============================================================================

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
      and is_active = true
  );
$$;

alter table public.profiles enable row level security;
alter table public.detections enable row level security;
alter table public.feedback enable row level security;

-- profiles policies
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin"
  on public.profiles
  for select
  to authenticated
  using (auth.uid() = id or public.is_admin());

drop policy if exists "profiles_update_admin_only" on public.profiles;
create policy "profiles_update_admin_only"
  on public.profiles
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- detections policies
drop policy if exists "detections_select_own_or_admin" on public.detections;
create policy "detections_select_own_or_admin"
  on public.detections
  for select
  to authenticated
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "detections_insert_own" on public.detections;
create policy "detections_insert_own"
  on public.detections
  for insert
  to authenticated
  with check (auth.uid() = user_id);

-- feedback policies
drop policy if exists "feedback_select_own_or_admin" on public.feedback;
create policy "feedback_select_own_or_admin"
  on public.feedback
  for select
  to authenticated
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "feedback_insert_own" on public.feedback;
create policy "feedback_insert_own"
  on public.feedback
  for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and (
      detection_id is null
      or exists (
        select 1
        from public.detections d
        where d.id = detection_id
          and (d.user_id = auth.uid() or public.is_admin())
      )
    )
  );
