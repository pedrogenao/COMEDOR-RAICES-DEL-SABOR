-- =====================================================================
-- MINIMARKET CIBAO SUR — SEGURIDAD (ejecutar UNA vez; se puede repetir sin riesgo)
-- Supabase → SQL Editor → New query → pega TODO esto → Run
--
-- Qué hace:
--  1. Cierra la tabla app_data: sin sesión válida, la llave pública ya NO lee ni escribe nada.
--  2. Saca las contraseñas (hash) y el token de Telegram de app_data a tablas privadas.
--  3. Crea sesiones, contadores de intentos (4 por día) y registro de eventos.
--  4. Vigila la base: caídas masivas de datos, intentos de tocar roles/administradores,
--     contraseñas cambiadas, nuevos administradores → y avisa por Telegram.
--  5. Mantiene el "tiempo real" con una tabla de avisos (app_ping) sin datos sensibles.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_net;

-- ─────────────────────────────────────────────────────────────────────
-- 1. TABLAS PRIVADAS (RLS activo y SIN políticas = nadie con la llave pública entra)
-- ─────────────────────────────────────────────────────────────────────
create table if not exists public.app_sessions (
  token_hash text primary key,
  username   text not null,
  ip         text,
  user_agent text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists app_sessions_user_idx on public.app_sessions (username);

create table if not exists public.login_security (
  username        text primary key,
  day             date not null default current_date,
  attempts        int  not null default 0,
  locked          boolean not null default false,
  locked_at       timestamptz,
  locked_until    timestamptz,          -- pausa temporal (cuentas de administrador): se levanta sola
  last_attempt_at timestamptz,
  last_ip         text,
  known_ips       text[] not null default '{}'
);

alter table public.login_security add column if not exists locked_until timestamptz;

create table if not exists public.ip_security (
  ip            text primary key,
  day           date not null,
  attempts      int  not null default 0,
  blocked_until timestamptz
);

create table if not exists public.security_events (
  id         bigserial primary key,
  created_at timestamptz not null default now(),
  type       text not null,
  severity   text not null default 'info',
  username   text,
  ip         text,
  detail     jsonb not null default '{}'::jsonb
);
create index if not exists security_events_created_idx on public.security_events (created_at desc);

create table if not exists public.private_config (
  key   text primary key,
  value text not null
);

create table if not exists public.user_secrets (
  username text primary key,
  password text not null
);

create table if not exists public.app_data_backup (
  id         bigserial primary key,
  key        text,
  value      jsonb,
  reason     text,
  created_at timestamptz not null default now()
);

-- Avisos de "algo cambió" para el tiempo real (no contiene datos del negocio)
create table if not exists public.app_ping (
  key        text primary key,
  updated_at timestamptz not null default now()
);

alter table public.app_sessions    enable row level security;
alter table public.login_security  enable row level security;
alter table public.ip_security     enable row level security;
alter table public.security_events enable row level security;
alter table public.private_config  enable row level security;
alter table public.user_secrets    enable row level security;
alter table public.app_data_backup enable row level security;
alter table public.app_ping        enable row level security;

revoke all on public.app_sessions, public.login_security, public.ip_security,
              public.security_events, public.private_config, public.user_secrets,
              public.app_data_backup from anon, authenticated;
revoke all on public.app_ping from anon, authenticated;
grant select on public.app_ping to anon, authenticated;

drop policy if exists "ping lectura" on public.app_ping;
create policy "ping lectura" on public.app_ping for select using (true);

-- ─────────────────────────────────────────────────────────────────────
-- 2. FUNCIONES DE SESIÓN
--    La app envía su token en la cabecera x-session-token. Solo se guarda su hash.
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.app_session_user()
returns text
language sql stable security definer
set search_path = public, extensions
as $$
  select s.username
  from public.app_sessions s
  where s.token_hash = encode(extensions.digest(
          coalesce(nullif(nullif(current_setting('request.headers', true), '')::json ->> 'x-session-token', ''), '-'),
          'sha256'), 'hex')
    and s.expires_at > now()
    and exists (
      select 1 from public.app_data d
      where d.key = 'usuarios'
        and d.value ? s.username
        and coalesce(d.value -> s.username ->> 'activo', 'true') <> 'false'
    )
  limit 1
$$;

create or replace function public.app_is_admin()
returns boolean
language plpgsql stable security definer
set search_path = public, extensions
as $$
declare u text := public.app_session_user();
begin
  if u is null then return false; end if;
  return coalesce((select d.value -> u ->> 'role' from public.app_data d where d.key = 'usuarios') = 'admin', false);
end
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 3. EVENTOS DE SEGURIDAD + AVISO A TELEGRAM (vía la función segura "secure")
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.sec_event(
  p_type text, p_sev text, p_user text, p_detail jsonb, p_notify boolean default true)
returns void
language plpgsql security definer
set search_path = public, extensions
as $$
declare v_url text; v_sec text;
begin
  insert into public.security_events (type, severity, username, detail)
  values (p_type, p_sev, p_user, coalesce(p_detail, '{}'::jsonb));

  if p_notify then
    select value into v_url from public.private_config where key = 'functions_url';
    select value into v_sec from public.private_config where key = 'alert_secret';
    if v_url is not null and v_sec is not null then
      begin
        perform net.http_post(
          url     := v_url,
          headers := jsonb_build_object('Content-Type', 'application/json', 'x-alert-secret', v_sec),
          body    := jsonb_build_object('action', 'alert', 'type', p_type, 'severity', p_sev,
                                        'username', p_user, 'detail', coalesce(p_detail, '{}'::jsonb))
        );
      exception when others then null;   -- un fallo de red nunca debe romper un guardado
      end;
    end if;
  end if;
end
$$;
revoke all on function public.sec_event(text, text, text, jsonb, boolean) from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────
-- 4. CONTADORES ATÓMICOS DE INTENTOS FALLIDOS
--    (atómicos para que nadie pueda saltarse el límite con peticiones simultáneas)
-- ─────────────────────────────────────────────────────────────────────
-- Cuentas normales: al llegar al máximo quedan BLOQUEADAS hasta que el administrador las desbloquee.
-- Cuentas de ADMINISTRADOR: nunca se bloquean de forma permanente (si no, nadie podría desbloquear a
-- los demás ni volver a entrar). Al llegar al máximo entran en una PAUSA de p_pausa_min minutos que se
-- levanta sola; además se pueden reactivar al instante con el botón de Telegram.
drop function if exists public.sec_register_fail(text, text, int, date);
create or replace function public.sec_register_fail(
  p_user text, p_ip text, p_max int, p_day date, p_admin boolean default false, p_pausa_min int default 15)
returns table (o_attempts int, o_locked boolean, o_until timestamptz)
language plpgsql security definer
set search_path = public
as $$
declare r public.login_security; v_attempts int; v_until timestamptz;
begin
  insert into public.login_security (username, day, attempts, last_attempt_at, last_ip)
  values (p_user, p_day, 0, now(), p_ip)
  on conflict (username) do nothing;

  select * into r from public.login_security where username = p_user for update;
  if r.day <> p_day and not r.locked then r.attempts := 0; end if;   -- día nuevo: contador a cero
  r.attempts := r.attempts + 1;
  v_attempts := r.attempts;

  if r.attempts >= p_max then
    if p_admin then
      r.locked := false;                                   -- el admin jamás queda bloqueado para siempre
      r.locked_until := now() + make_interval(mins => p_pausa_min);
      r.attempts := 0;                                     -- tras la pausa empieza de nuevo
    elsif not r.locked then
      r.locked := true;
      r.locked_at := now();
    end if;
  end if;
  v_until := r.locked_until;

  update public.login_security
     set day = p_day, attempts = r.attempts, locked = r.locked, locked_at = r.locked_at,
         locked_until = r.locked_until, last_attempt_at = now(), last_ip = p_ip
   where username = p_user;

  return query select v_attempts,
                      (r.locked or (v_until is not null and v_until > now())),
                      v_until;
end
$$;
revoke all on function public.sec_register_fail(text, text, int, date, boolean, int) from public, anon, authenticated;

create or replace function public.sec_register_ip_fail(p_ip text, p_max int, p_day date)
returns table (o_attempts int, o_blocked boolean)
language plpgsql security definer
set search_path = public
as $$
declare r public.ip_security; v_blocked boolean;
begin
  insert into public.ip_security (ip, day, attempts) values (p_ip, p_day, 0)
  on conflict (ip) do nothing;

  select * into r from public.ip_security where ip = p_ip for update;
  if r.day <> p_day and (r.blocked_until is null or r.blocked_until < now()) then
    r.attempts := 0;
    r.blocked_until := null;
  end if;
  r.attempts := r.attempts + 1;
  if r.attempts >= p_max and (r.blocked_until is null or r.blocked_until < now()) then
    r.blocked_until := now() + interval '1 hour';
  end if;

  update public.ip_security set day = p_day, attempts = r.attempts, blocked_until = r.blocked_until where ip = p_ip;
  v_blocked := r.blocked_until is not null and r.blocked_until > now();
  return query select r.attempts, v_blocked;
end
$$;
revoke all on function public.sec_register_ip_fail(text, int, date) from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────
-- 5. GUARDIA DE app_data (se ejecuta ANTES de cada guardado)
--    · "roles" solo lo cambia el administrador.
--    · "usuarios": las contraseñas se mueven a user_secrets (el navegador nunca las lee),
--      nadie sin ser admin puede crear admins, tocar a un admin ni cambiar su propio rol.
--    · Caída masiva de datos: se guarda copia, se avisa, y si no es admin se bloquea.
--    · "empresa": jamás guarda el token de Telegram.
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.app_data_guard()
returns trigger
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_role    text := coalesce(current_setting('role', true), '');
  -- De confianza: la función segura (service_role) y el SQL Editor (conexión directa como postgres).
  -- Las peticiones del navegador siempre llegan como "anon", nunca como estos roles.
  v_trusted boolean := v_role in ('service_role', 'postgres', 'supabase_admin')
                       or (v_role in ('', 'none') and session_user in ('postgres', 'supabase_admin'));
  v_sess    text;
  v_adm     boolean := false;
  v_old     jsonb;
  u         text;
  un        jsonb;
  uo        jsonb;
  v_pw      text;
  v_prev    text;
  v_old_n   int;
  v_new_n   int;
  v_old_adm int;
  v_new_adm int;
begin
  if v_trusted then
    v_adm := true;
  else
    v_sess := public.app_session_user();
    v_adm  := public.app_is_admin();
  end if;

  -- ── roles: solo administrador ─────────────────────────────────────
  if NEW.key = 'roles' and not v_adm then
    perform public.sec_event('roles_tamper', 'critical', v_sess,
      jsonb_build_object('detalle', 'Un usuario sin rol de administrador intentó modificar los roles y permisos'));
    if TG_OP = 'UPDATE' then return OLD; else return null; end if;
  end if;

  -- ── empresa: el token de Telegram nunca vuelve a la tabla ─────────
  if NEW.key = 'empresa' and jsonb_typeof(NEW.value) = 'object' then
    NEW.value := NEW.value - 'telegramToken' - 'telegramChatId';
  end if;

  -- ── usuarios ──────────────────────────────────────────────────────
  if NEW.key = 'usuarios' and jsonb_typeof(NEW.value) = 'object' then
    v_old := case when TG_OP = 'UPDATE' and jsonb_typeof(OLD.value) = 'object' then OLD.value else '{}'::jsonb end;

    if not v_adm then
      for u in select jsonb_object_keys(NEW.value) loop
        un := NEW.value -> u;
        uo := v_old -> u;
        -- crear o ascender a administrador
        if (un ->> 'role') = 'admin' and (uo is null or (uo ->> 'role') is distinct from 'admin') then
          perform public.sec_event('admin_escalation', 'critical', v_sess,
            jsonb_build_object('detalle', 'Intento de crear o ascender una cuenta a administrador', 'objetivo', u));
          if TG_OP = 'UPDATE' then return OLD; else return null; end if;
        end if;
        -- tocar una cuenta de administrador existente
        if uo is not null and (uo ->> 'role') = 'admin' and ((un - 'password') is distinct from uo or (un ? 'password')) then
          perform public.sec_event('admin_tamper', 'critical', v_sess,
            jsonb_build_object('detalle', 'Intento de modificar una cuenta de administrador', 'objetivo', u));
          if TG_OP = 'UPDATE' then return OLD; else return null; end if;
        end if;
        -- cambiarse a sí mismo el rol, los permisos o el estado
        if uo is not null and u = v_sess and (
             (un -> 'role')     is distinct from (uo -> 'role')
          or (un -> 'permisos') is distinct from (uo -> 'permisos')
          or (un -> 'activo')   is distinct from (uo -> 'activo')) then
          perform public.sec_event('self_escalation', 'critical', v_sess,
            jsonb_build_object('detalle', 'Un usuario intentó cambiar su propio rol o permisos'));
          if TG_OP = 'UPDATE' then return OLD; else return null; end if;
        end if;
      end loop;
      -- borrar a un administrador
      for u in select jsonb_object_keys(v_old) loop
        if (v_old -> u ->> 'role') = 'admin' and not (NEW.value ? u) then
          perform public.sec_event('admin_tamper', 'critical', v_sess,
            jsonb_build_object('detalle', 'Intento de eliminar una cuenta de administrador', 'objetivo', u));
          if TG_OP = 'UPDATE' then return OLD; else return null; end if;
        end if;
      end loop;
    end if;

    -- aviso: nuevo administrador creado por un admin
    select count(*) into v_old_adm from jsonb_each(v_old) e where (e.value ->> 'role') = 'admin';
    select count(*) into v_new_adm from jsonb_each(NEW.value) e where (e.value ->> 'role') = 'admin';
    if v_new_adm > v_old_adm and TG_OP = 'UPDATE' then
      perform public.sec_event('admin_created', 'warning', v_sess,
        jsonb_build_object('detalle', 'Se creó o promovió una cuenta de administrador'));
    end if;

    -- las contraseñas salen de aquí y van a user_secrets
    for u in select jsonb_object_keys(NEW.value) loop
      v_pw := NEW.value -> u ->> 'password';
      if v_pw is not null and v_pw <> '' then
        select password into v_prev from public.user_secrets where username = u;
        insert into public.user_secrets (username, password) values (u, v_pw)
        on conflict (username) do update set password = excluded.password;
        if v_prev is not null and v_prev <> v_pw and not v_trusted then
          perform public.sec_event('password_changed', 'info', v_sess,
            jsonb_build_object('detalle', 'Contraseña cambiada', 'objetivo', u));
        end if;
      end if;
      if (NEW.value -> u) ? 'password' then
        NEW.value := jsonb_set(NEW.value, array[u], (NEW.value -> u) - 'password');
      end if;
    end loop;
    delete from public.user_secrets
     where username not in (select jsonb_object_keys(NEW.value));
  end if;

  -- ── caída masiva de datos ─────────────────────────────────────────
  if TG_OP = 'UPDATE'
     and NEW.key not in ('auditorias','movimientosRecientes','enEspera','caja','secuencias','saldos','empresa','usuarios','roles') then
    v_old_n := case jsonb_typeof(OLD.value)
                 when 'array'  then jsonb_array_length(OLD.value)
                 when 'object' then (select count(*) from jsonb_object_keys(OLD.value))
                 else 0 end;
    v_new_n := case jsonb_typeof(NEW.value)
                 when 'array'  then jsonb_array_length(NEW.value)
                 when 'object' then (select count(*) from jsonb_object_keys(NEW.value))
                 else 0 end;
    if v_old_n >= 10 and v_new_n < v_old_n * 0.5 then
      insert into public.app_data_backup (key, value, reason) values (OLD.key, OLD.value, 'caida_masiva');
      perform public.sec_event('mass_delete', 'critical', v_sess,
        jsonb_build_object('coleccion', OLD.key, 'antes', v_old_n, 'despues', v_new_n,
                           'bloqueado', not v_adm, 'copia', 'guardada en app_data_backup'));
      if not v_adm then return OLD; end if;
    end if;
  end if;

  return NEW;
end
$$;

drop trigger if exists a_app_data_guard on public.app_data;
create trigger a_app_data_guard
  before insert or update on public.app_data
  for each row execute function public.app_data_guard();

-- Aviso de cambios para el tiempo real
create or replace function public.app_data_ping()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.app_ping (key, updated_at) values (NEW.key, now())
  on conflict (key) do update set updated_at = now();
  return null;
end
$$;

drop trigger if exists z_app_data_ping on public.app_data;
create trigger z_app_data_ping
  after insert or update on public.app_data
  for each row execute function public.app_data_ping();

-- ─────────────────────────────────────────────────────────────────────
-- 6. POLÍTICAS DE app_data: solo con sesión válida
-- ─────────────────────────────────────────────────────────────────────
alter table public.app_data enable row level security;

drop policy if exists "Acceso total (anon)" on public.app_data;
drop policy if exists app_data_select on public.app_data;
drop policy if exists app_data_insert on public.app_data;
drop policy if exists app_data_update on public.app_data;
drop policy if exists app_data_delete on public.app_data;

create policy app_data_select on public.app_data for select
  using ((select public.app_session_user()) is not null);
create policy app_data_insert on public.app_data for insert
  with check ((select public.app_session_user()) is not null);
create policy app_data_update on public.app_data for update
  using ((select public.app_session_user()) is not null)
  with check ((select public.app_session_user()) is not null);
create policy app_data_delete on public.app_data for delete
  using ((select public.app_is_admin()));

-- Tiempo real: ahora se escucha app_ping (app_data ya no entrega filas a la llave pública)
do $$
begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'app_data') then
    alter publication supabase_realtime drop table public.app_data;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'app_ping') then
    alter publication supabase_realtime add table public.app_ping;
  end if;
end $$;

-- ─────────────────────────────────────────────────────────────────────
-- 7. CONFIGURACIÓN INTERNA Y MIGRACIÓN DE LO QUE YA EXISTE
-- ─────────────────────────────────────────────────────────────────────
-- Dirección de la función segura. El último tramo es el NOMBRE con que quedó desplegada
-- (Supabase → Edge Functions). Si cambias de proyecto o de nombre, cámbiala aquí.
insert into public.private_config (key, value)
values ('functions_url', 'https://oukyavtsoedhybuyimxb.supabase.co/functions/v1/super-service')
on conflict (key) do update set value = excluded.value;

-- Clave que usa la base de datos para avisar a la función (se genera sola)
insert into public.private_config (key, value)
values ('alert_secret', encode(extensions.gen_random_bytes(24), 'hex'))
on conflict (key) do nothing;

-- Token y chat de Telegram que estaban dentro de "empresa" (visibles para cualquiera) → privado
insert into public.private_config (key, value)
select 'telegram_token', value ->> 'telegramToken' from public.app_data
 where key = 'empresa' and coalesce(value ->> 'telegramToken', '') <> ''
on conflict (key) do nothing;

insert into public.private_config (key, value)
select 'telegram_chat_id', value ->> 'telegramChatId' from public.app_data
 where key = 'empresa' and coalesce(value ->> 'telegramChatId', '') <> ''
on conflict (key) do nothing;

-- Banderas de bloqueo de la versión anterior (guardadas dentro de cada usuario): ya no se usan
update public.app_data
   set value = (select coalesce(jsonb_object_agg(e.key, e.value - 'bloqueadoPorIntentos' - 'fechaBloqueoIntentos' - 'intentosBloqueo'), '{}'::jsonb)
                  from jsonb_each(value) e)
 where key = 'usuarios' and jsonb_typeof(value) = 'object';

-- Dispara la guardia sobre los datos actuales: saca los hashes y el token de app_data
update public.app_data set value = value where key in ('usuarios', 'empresa');

-- Listo. Verificación rápida (debe dar 0 filas con "password" dentro de usuarios):
--   select key from public.app_data where key = 'usuarios' and value::text like '%"password"%';

-- ─────────────────────────────────────────────────────────────────────
-- EMERGENCIA: si por cualquier motivo nadie puede entrar, desbloquea TODO desde aquí
-- (SQL Editor de Supabase). No toca contraseñas ni datos.
--
--   update public.login_security set locked = false, locked_until = null, attempts = 0;
--   update public.ip_security    set blocked_until = null, attempts = 0;
--   delete from public.app_sessions;      -- (opcional) cierra todas las sesiones abiertas
-- ─────────────────────────────────────────────────────────────────────
