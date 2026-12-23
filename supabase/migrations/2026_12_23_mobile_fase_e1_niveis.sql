-- URBIS Mobile, Fase E, etapa E1 (23/12/2026): nível "Consulta e análise" para pouquíssimas pessoas.
-- Só acrescenta: uma tabela nova e duas colunas no mobile_config. Nada existente muda de valor.
-- A análise pelo celular NASCE DESLIGADA (analise_ativo = false) e sem ninguém com o nível.

alter table public.mobile_config
  add column if not exists analise_ativo boolean not null default false,
  add column if not exists analise_teto smallint not null default 3 check (analise_teto between 1 and 10);

-- Quem tem o nível. Depende de estar autorizado a consultar: retirar a consulta retira a análise.
create table if not exists public.mobile_analistas (
  usuario_id uuid primary key references public.mobile_autorizados(usuario_id) on delete cascade,
  concedido_por uuid not null references public.usuarios(id),
  concedido_em timestamptz not null default now(),
  vence_em timestamptz not null
);

alter table public.mobile_analistas enable row level security;
revoke all on public.mobile_analistas from anon, authenticated;
