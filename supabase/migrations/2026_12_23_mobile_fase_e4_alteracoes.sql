-- URBIS Mobile, Fase E, etapa E4 (23/12/2026): o que o celular mudou na análise, um registro por
-- mudança, com o valor de antes. É o que permite "Ver" e "Desfazer o que veio do celular" no
-- computador. Nada é apagado: desfazer só marca `desfeita_em`.
create table if not exists public.mobile_alteracoes (
  id uuid primary key default gen_random_uuid(),
  liberacao_id uuid not null references public.mobile_liberacoes(id),
  analise_id uuid not null references public.analises_mac(id) on delete cascade,
  processo_codigo text not null,
  item_id text not null,
  campo text not null check (campo in ('status', 'obs')),
  antes text,
  depois text,
  fonte_antes text,
  usuario_id uuid not null,
  aparelho_id uuid not null,
  criado_em timestamptz not null default now(),
  desfeita_em timestamptz,
  desfeita_por uuid
);
create index if not exists mobile_alteracoes_analise on public.mobile_alteracoes (analise_id, criado_em);
create index if not exists mobile_alteracoes_usuario on public.mobile_alteracoes (usuario_id, criado_em);
alter table public.mobile_alteracoes enable row level security;
revoke all on public.mobile_alteracoes from anon, authenticated;
