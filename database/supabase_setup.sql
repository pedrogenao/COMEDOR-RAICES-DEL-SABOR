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
--
-- ⚠️ IMPORTANTE — RIESGO REAL:
-- Cualquiera que conozca tu SUPABASE_URL + SUPABASE_ANON_KEY puede
-- leer o escribir la tabla app_data directamente (Postman, curl, etc.),
-- sin pasar por el login de la app. La app aplica protecciones en el
-- cliente (sesión, bloqueo de escrituras críticas, alertas Telegram),
-- pero eso NO detiene un ataque directo a la API de Supabase.
--
-- Recomendaciones:
-- 1) No publiques el código fuente con las claves en un repo abierto.
-- 2) En Supabase → Settings → API, rota la anon key si se filtró.
-- 3) Para máxima seguridad: migrar a Supabase Auth + RLS por usuario
--    o poner un backend (Edge Functions) que valide la sesión.
-- 4) Restringe orígenes permitidos en Supabase si tu plan lo permite.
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
