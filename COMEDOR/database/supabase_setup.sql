-- =====================================================================
-- MINIMARKET CIBAO SUR — Configuración inicial de Supabase
-- Corre esto UNA SOLA VEZ en: Supabase → SQL Editor → New query → Run
-- =====================================================================

-- Tabla única estilo "key-value": cada fila es una colección
-- (productos, clientes, facturas, etc.), igual que las claves
-- que ya existían dentro de data.json. Esto permite migrar sin
-- tener que rediseñar todos los módulos de la app.
create table if not exists app_data (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Habilita Realtime para esta tabla: así, cuando un dispositivo
-- guarda algo, los demás lo reciben al instante sin necesidad de F5.
alter publication supabase_realtime add table app_data;

-- Seguridad a nivel de fila. Como esta app NO usa el sistema de
-- autenticación de Supabase (tiene su propio login con usuario/clave
-- guardados dentro de la misma tabla), abrimos acceso completo con
-- la llave pública (anon). 
-- ⚠️ Esto significa que cualquiera con tu URL + anon key podría leer
-- o escribir datos directamente (sin pasar por tu app). Para un
-- sistema interno de un solo negocio normalmente es un riesgo
-- aceptable, pero si más adelante quieres cerrarlo mejor, dímelo y
-- te ayudo a moverlo a Supabase Auth + políticas por usuario.
alter table app_data enable row level security;

drop policy if exists "Acceso total (anon)" on app_data;
create policy "Acceso total (anon)" on app_data
  for all
  using (true)
  with check (true);

-- Función auxiliar para que "updated_at" se actualice solo en cada cambio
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
