-- =====================================================================
-- Asegura que el tiempo real funcione (ejecutar una vez en SQL Editor).
-- Es seguro correrlo varias veces.
-- =====================================================================
do $$
begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and tablename = 'app_data') then
    alter publication supabase_realtime add table app_data;
  end if;
end $$;

-- Envía la fila completa en cada cambio (mejor entrega de datos grandes)
alter table app_data replica identity full;
