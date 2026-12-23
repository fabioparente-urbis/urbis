-- URBIS Mobile, Fase E, etapa E2 (23/12/2026): processo liberado no computador para análise no celular.
-- Só cria uma tabela nova. Uma liberação vale para UMA análise, vence em 7 dias e pode ser retirada.
-- Nada é apagado: retirar grava retirada_em/retirada_por.

create table if not exists public.mobile_liberacoes (
  id uuid primary key default gen_random_uuid(),
  processo_codigo text not null,
  tipo_processo text not null,
  analise_id uuid not null references public.analises_mac(id),
  analista_id uuid not null references public.usuarios(id),
  liberado_por uuid not null references public.usuarios(id),
  liberado_em timestamptz not null default now(),
  vence_em timestamptz not null,
  retirada_em timestamptz,
  retirada_por uuid references public.usuarios(id)
);

-- No máximo uma liberação em aberto por análise.
create unique index if not exists mobile_liberacoes_uma_aberta
  on public.mobile_liberacoes (analise_id) where retirada_em is null;
create index if not exists mobile_liberacoes_codigo on public.mobile_liberacoes (processo_codigo);

alter table public.mobile_liberacoes enable row level security;
revoke all on public.mobile_liberacoes from anon, authenticated;
