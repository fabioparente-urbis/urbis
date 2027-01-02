-- MDP: o documento é identificado por (processo_codigo, tipo, numero), sem o ANO. A numeração
-- recomeça todo ano (urbis_numeracao_faixas.ano), então o despacho 53 de 2027 de um processo
-- SOBRESCREVIA o registro do despacho 53 de 2026 do mesmo processo (/api/mdp faz update no que
-- acha), e o estorno de um apagava o rastro do outro. Achado em 17/12/2026.
--
-- Esta migration cria a coluna `ano` (ano do NÚMERO, isto é, da faixa que o emitiu) e preenche
-- as linhas existentes. RODAR ANTES do deploy do código que filtra por ela (/api/mdp,
-- lib/mdpGravar.ts, /api/admin/numeracao/estornar): sem a coluna esse código falha.
--
-- Preenchimento, nesta ordem:
--   1. ano da faixa do uso de numeração do mesmo processo/série/número (138 de 155 numeradas
--      em 17/12/2026; nenhuma casava com mais de um uso);
--   2. ano escrito em data_despacho ("dd/mm/aaaa");
--   3. ano de criado_em.
-- O default cobre quem insere sem informar o ano (rotas de despacho interno dos slots):
-- mesma conta de /api/numeracao/proximo (ano do relógio do banco, UTC).
--
-- DESFAZER: alter table public.mdp_registros drop column if exists ano;
-- (só depois de voltar o código; o código novo exige a coluna)

alter table public.mdp_registros add column if not exists ano integer;

update public.mdp_registros r
   set ano = f.ano
  from public.urbis_numeracao_uso u
  join public.urbis_numeracao_faixas f on f.id = u.faixa_id
 where r.ano is null
   and r.numero ~ '^[0-9]+$'
   and u.processo_codigo = r.processo_codigo
   and u.tipo_documento = case when r.tipo in ('indeferimento','arquivamento') then 'parecer' else 'despacho' end
   and u.numero = r.numero::int;

update public.mdp_registros
   set ano = substring(data_despacho from '(\d{4})')::int
 where ano is null and data_despacho ~ '\d{4}';

update public.mdp_registros set ano = extract(year from criado_em)::int where ano is null;

alter table public.mdp_registros alter column ano set default (extract(year from now()))::integer;
alter table public.mdp_registros alter column ano set not null;

create index if not exists mdp_registros_processo_tipo_numero_ano
  on public.mdp_registros (processo_codigo, tipo, numero, ano);
