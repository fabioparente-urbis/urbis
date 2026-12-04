-- MRP: despacho e parecer têm faixas próprias e repetem números. A chave única só por
-- (usuario_id, numero_despacho) fazia um sobrescrever o outro. ETAPA 1: rodar ANTES do deploy.
-- A coluna é preenchida por gatilho (e não gerada) para restauração de backup continuar funcionando.
alter table public.mrp_registros add column if not exists serie text;

create or replace function public.mrp_registros_definir_serie() returns trigger
language plpgsql as $$
begin
  new.serie := case when new.tipo_despacho in ('indeferimento','arquivamento') then 'parecer' else 'despacho' end;
  return new;
end $$;

drop trigger if exists mrp_registros_serie on public.mrp_registros;
create trigger mrp_registros_serie before insert or update on public.mrp_registros
  for each row execute function public.mrp_registros_definir_serie();

update public.mrp_registros set serie = null;  -- o gatilho preenche
alter table public.mrp_registros alter column serie set not null;

create unique index if not exists mrp_registros_usuario_serie_numero
  on public.mrp_registros (usuario_id, serie, numero_despacho);
