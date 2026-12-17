-- Fase S (17/12/2026): limite de tentativas de login.
-- Guarda só erros de senha. O e-mail fica como hash SHA-256 (nunca em texto) e o IP como veio
-- do proxy. Lido e escrito apenas pelo servidor (service role): RLS ligada e nenhuma política,
-- então a chave pública não enxerga nada (lição da Fase 2, 01/09).
create table if not exists public.login_tentativas (
  id bigserial primary key,
  email_hash text not null,
  ip text,
  criado_em timestamptz not null default now()
);
create index if not exists login_tentativas_email_ip on public.login_tentativas (email_hash, ip, criado_em desc);
create index if not exists login_tentativas_ip on public.login_tentativas (ip, criado_em desc);
alter table public.login_tentativas enable row level security;
revoke all on public.login_tentativas from anon, authenticated;
