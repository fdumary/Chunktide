create table if not exists public.saved_readings (
  user_id uuid not null references auth.users (id) on delete cascade,
  reading_id text not null,
  reading jsonb not null,
  block_index integer not null default 0,
  finished boolean not null default false,
  saved_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, reading_id)
);

create table if not exists public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.saved_readings enable row level security;
alter table public.user_settings enable row level security;

create policy "own readings select" on public.saved_readings for select to authenticated using (auth.uid() = user_id);
create policy "own readings insert" on public.saved_readings for insert to authenticated with check (auth.uid() = user_id);
create policy "own readings update" on public.saved_readings for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own readings delete" on public.saved_readings for delete to authenticated using (auth.uid() = user_id);

create policy "own settings select" on public.user_settings for select to authenticated using (auth.uid() = user_id);
create policy "own settings insert" on public.user_settings for insert to authenticated with check (auth.uid() = user_id);
create policy "own settings update" on public.user_settings for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own settings delete" on public.user_settings for delete to authenticated using (auth.uid() = user_id);

revoke all on public.saved_readings from anon;
revoke all on public.user_settings from anon;
grant select, insert, update, delete on public.saved_readings to authenticated;
grant select, insert, update, delete on public.user_settings to authenticated;
