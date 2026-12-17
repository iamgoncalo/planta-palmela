-- PROPOSTA v15 (17/12/2026) · Planta Smart Homes · NÃO APLICADA. Só leitura/inserção; nunca UPDATE/DELETE dos brutos.
-- 1) Dados brutos imutáveis por minuto e por sensor
create table if not exists public.palmela_v15_bruto_minuto (
  id bigint generated always as identity primary key,
  sensor_id text not null,
  minuto timestamptz not null,
  wifi_bruto real, ble_bruto real,
  dbm_aplicado smallint,          -- thr_dbm em vigor nesse minuto
  dbm_configurado smallint,       -- thr_dbm pedido na configuração
  config_version text,
  firmware_version text,
  estado smallint,                -- 0 calmo · 1 mais gente · 2 pico · 3 pós-pico (estado do sensor nesse minuto)
  divisor real,                   -- divisor aplicado depois da rampa de 15 min
  versao_modelo text not null default 'palmela-v15',
  inserido_em timestamptz not null default now(),
  unique (sensor_id, minuto)
);
-- 2) Resultados por versão: cada recálculo é uma versão nova, nunca apaga a anterior
create table if not exists public.palmela_v15_resultados (
  id bigint generated always as identity primary key,
  versao_modelo text not null,
  versao_calculo integer not null,
  minuto timestamptz not null,
  modelo real, site_v142 real, final real,
  zona_01 real, zona_02 real, zona_03 real, zona_04 real, zona_05 real, zona_06 real, zona_07 real,  -- zona = peso × final
  calculado_em timestamptz not null default now(),
  calculado_por text,
  unique (versao_modelo, versao_calculo, minuto)
);
create or replace function public.palmela_v15_bloquear_alteracao() returns trigger language plpgsql as $$
begin raise exception 'imutável: inserir nova versão em vez de alterar'; end $$;
create trigger palmela_v15_bruto_imutavel before update or delete on public.palmela_v15_bruto_minuto
  for each row execute function public.palmela_v15_bloquear_alteracao();
create trigger palmela_v15_resultados_imutavel before update or delete on public.palmela_v15_resultados
  for each row execute function public.palmela_v15_bloquear_alteracao();
