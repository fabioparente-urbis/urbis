-- Trava contra apagamento definitivo: só se apaga processo que JÁ está na Lixeira.
create or replace function public.processos_so_apaga_da_lixeira() returns trigger
language plpgsql as $$
begin
  if tg_op = 'TRUNCATE' then
    raise exception 'URBIS: a tabela processos não pode ser esvaziada (TRUNCATE).';
  end if;
  if old.excluido_em is null then
    raise exception 'URBIS: o processo % não está na Lixeira e não pode ser apagado de vez.', old.codigo;
  end if;
  return old;
end $$;

drop trigger if exists processos_trava_delete on public.processos;
create trigger processos_trava_delete before delete on public.processos
  for each row execute function public.processos_so_apaga_da_lixeira();

drop trigger if exists processos_trava_truncate on public.processos;
create trigger processos_trava_truncate before truncate on public.processos
  for each statement execute function public.processos_so_apaga_da_lixeira();
