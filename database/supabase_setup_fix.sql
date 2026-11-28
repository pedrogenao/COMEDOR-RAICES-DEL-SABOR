-- =====================================================================
-- MINIMARKET CIBAO SUR — Configuración inicial de Supabase (continuación)
-- Solo lo que falta, sin repetir lo que ya quedó hecho.
-- =====================================================================

-- Tabla (si por algo no se llegó a crear, esto la crea; si ya existe, no hace nada)
create table if not exists app_data (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Realtime: la agregamos SOLO si todavía no está en la publicación
-- (evita el error "already member of publication" que te salió)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'app_data'
  ) then
    alter publication supabase_realtime add table app_data;
  end if;
end $$;

-- Seguridad: acceso abierto con la llave pública (anon), porque la app
-- tiene su propio login interno y no usa Supabase Auth.
alter table app_data enable row level security;

drop policy if exists "Acceso total (anon)" on app_data;
create policy "Acceso total (anon)" on app_data
  for all
  using (true)
  with check (true);

-- Trigger para que "updated_at" se actualice solo en cada cambio
create or replace function set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_app_data_updated_at on app_data;
create trigger trg_app_data_updated_at
  before update on app_data
  for each row
  execute function set_updated_at();
