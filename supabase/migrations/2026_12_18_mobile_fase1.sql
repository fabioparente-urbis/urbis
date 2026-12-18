-- URBIS Mobile, Fase 1 (18/12/2026): aparelhos, convites, desafios e sessões do celular.
-- Só cria tabelas novas; não altera nenhuma existente. Lidas e escritas apenas pelo servidor
-- (service role): RLS ligada, nenhuma política, nenhuma permissão para anon/authenticated.
-- O Mobile NASCE DESLIGADO (mobile_config.ativo = false) e sem ninguém autorizado.

create table if not exists public.mobile_config (
  id smallint primary key default 1 check (id = 1),
  ativo boolean not null default false,
  alterado_por uuid references public.usuarios(id),
  alterado_em timestamptz not null default now()
);
insert into public.mobile_config (id, ativo) values (1, false) on conflict (id) do nothing;

create table if not exists public.mobile_autorizados (
  usuario_id uuid primary key references public.usuarios(id),
  autorizado_por uuid not null references public.usuarios(id),
  criado_em timestamptz not null default now()
);

-- QR Code: vale 5 minutos, uma vez só. Guarda só o hash do código.
create table if not exists public.mobile_convites (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.usuarios(id),
  token_hash text not null unique,
  origem_ip text,
  origem_navegador text,
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null,
  usado_em timestamptz
);

create table if not exists public.mobile_aparelhos (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.usuarios(id),
  convite_id uuid not null unique references public.mobile_convites(id),
  nome text not null,
  credencial_id text not null unique,
  chave_publica text not null,
  contador bigint not null default 0,
  transportes text[] not null default '{}',
  sincronizavel boolean,
  situacao text not null default 'pendente' check (situacao in ('pendente', 'aprovado', 'derrubado')),
  navegador text,
  criado_em timestamptz not null default now(),
  aprovado_por uuid references public.usuarios(id),
  aprovado_em timestamptz,
  derrubado_por uuid references public.usuarios(id),
  derrubado_em timestamptz,
  ultimo_uso timestamptz
);
create index if not exists mobile_aparelhos_usuario on public.mobile_aparelhos (usuario_id, situacao);

create table if not exists public.mobile_desafios (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('cadastro', 'entrada')),
  desafio text not null,
  convite_id uuid references public.mobile_convites(id),
  ip text,
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null,
  usado_em timestamptz
);
create index if not exists mobile_desafios_ip on public.mobile_desafios (ip, criado_em desc);

create table if not exists public.mobile_sessoes (
  id uuid primary key default gen_random_uuid(),
  aparelho_id uuid not null references public.mobile_aparelhos(id),
  usuario_id uuid not null references public.usuarios(id),
  token_hash text not null unique,
  criada_em timestamptz not null default now(),
  expira_em timestamptz not null,
  ultimo_uso timestamptz not null default now(),
  encerrada_em timestamptz,
  motivo_fim text
);
create index if not exists mobile_sessoes_aparelho on public.mobile_sessoes (aparelho_id) where encerrada_em is null;

do $$
declare t text;
begin
  foreach t in array array['mobile_config','mobile_autorizados','mobile_convites','mobile_aparelhos','mobile_desafios','mobile_sessoes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
