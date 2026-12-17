-- PROPOSTA LOCAL, NÃO APLICADA. Planta Smart Homes · Palmela · 17/12/2026.
-- Usa a tabela existente festival_sensor_config (não cria sensor_config nova).
-- Dados brutos imutáveis: só inserções (sem UPDATE/DELETE para os papéis da aplicação).

-- 1) Leituras brutas por minuto (imutável)
create table if not exists public.leituras_brutas_minuto (
  id bigint generated always as identity primary key,
  sensor_id text not null,
  ts timestamptz not null,                 -- UTC
  wifi_bruto integer not null,
  ble_bruto integer not null,
  rssi_min_dbm integer,                    -- limiar RSSI ativo nesse minuto
  raio_m numeric,
  firmware_version text,
  config_version bigint,
  batt integer,                            -- se existir
  rssi_router_dbm integer,                 -- RSSI do nó até ao router, se existir
  uptime_s bigint,                         -- se existir
  inserido_em timestamptz not null default now(),
  unique (sensor_id, ts)
);

-- 2) Histórico de configuração: quem, quando, antes e depois
create table if not exists public.config_history (
  id bigint generated always as identity primary key,
  sensor_id text,
  campo text not null,                     -- ex.: thr_dbm, radius_m, divisor, peso, cobertura
  valor_antes jsonb,
  valor_depois jsonb,
  quem text not null,
  quando timestamptz not null default now()
);

-- 3) Execuções do modelo (cada recálculo é uma versão nova)
create table if not exists public.model_runs (
  id bigint generated always as identity primary key,
  modelo_versao text not null,             -- ex.: v11
  parametros jsonb not null,
  divisores jsonb not null,
  pesos jsonb not null,
  cobertura numeric not null,
  resultados_dia jsonb not null,           -- por dia: presenças, pico, hora do pico
  criado_em timestamptz not null default now(),
  unique (modelo_versao, criado_em)
);

-- 4) Contagens manuais (validação)
create table if not exists public.manual_counts (
  id bigint generated always as identity primary key,
  dia date not null,
  inicio timestamptz not null,
  fim timestamptz not null,
  zona text,
  pessoas integer not null,
  metodo text,
  quem text,
  inserido_em timestamptz not null default now()
);

-- Imutabilidade: bloquear UPDATE/DELETE/TRUNCATE nas tabelas de histórico
create or replace function public.bloquear_alteracao() returns trigger language plpgsql as $$
begin raise exception 'registo imutável: só inserções (nova versão em vez de alterar)'; end $$;
do $$
declare t text;
begin
  foreach t in array array['leituras_brutas_minuto','config_history','model_runs','manual_counts'] loop
    execute format('drop trigger if exists trg_imutavel on public.%I', t);
    execute format('create trigger trg_imutavel before update or delete or truncate on public.%I for each statement execute function public.bloquear_alteracao()', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
