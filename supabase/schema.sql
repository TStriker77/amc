-- Carteira pessoal do Horizonte. Cole no Supabase: SQL Editor → New query → Run. Pode rodar de novo sem perder dados.
create table if not exists public.operations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date date not null,
  ticker text not null check (ticker ~ '^[A-Z0-9.]{1,12}$'),
  cls text not null check (cls in ('acao','fii','internacional')),
  side text not null check (side in ('buy','sell')),
  qty numeric not null check (qty > 0),
  price numeric not null check (price >= 0),
  fees numeric not null default 0 check (fees >= 0),
  note text,
  created_at timestamptz not null default now()
);
create table if not exists public.dividends (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date date not null,
  ticker text not null check (ticker ~ '^[A-Z0-9.]{1,12}$'),
  amount numeric not null check (amount > 0),
  kind text not null default 'dividendo' check (kind in ('dividendo','jcp','rendimento','outro')),
  note text,
  created_at timestamptz not null default now()
);
create table if not exists public.fixed_income (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  indexer text not null check (indexer in ('cdi','pre','ipca','manual')),
  rate numeric,
  amount numeric not null check (amount >= 0),
  start_date date,
  maturity date,
  tax_exempt boolean not null default false,
  current_value numeric check (current_value >= 0),
  current_value_date date,
  created_at timestamptz not null default now()
);
do $$
declare t text;
begin
  foreach t in array array['operations','dividends','fixed_income'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "dono le" on public.%I', t);
    execute format('drop policy if exists "dono insere" on public.%I', t);
    execute format('drop policy if exists "dono altera" on public.%I', t);
    execute format('drop policy if exists "dono apaga" on public.%I', t);
    execute format('create policy "dono le" on public.%I for select to authenticated using (user_id = auth.uid())', t);
    execute format('create policy "dono insere" on public.%I for insert to authenticated with check (user_id = auth.uid())', t);
    execute format('create policy "dono altera" on public.%I for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format('create policy "dono apaga" on public.%I for delete to authenticated using (user_id = auth.uid())', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke all on public.%I from authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
