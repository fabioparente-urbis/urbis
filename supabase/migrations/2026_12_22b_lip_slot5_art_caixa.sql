-- 2026-12-22 · Slot 5, aba ART do LIP: a ART/RRT da caixa de recarga separada em PROJETO e EXECUÇÃO
-- (número e volume de cada uma). Pedido do Fábio no processo 48618.
-- Só acrescenta campos: nenhum existente muda. Idempotente.

insert into lip_campos (aba_id, chave, label, tipo, placeholder, valor_padrao, ordem, ativo)
select '33646542-fe3c-42e8-9c31-1c00df7d49d2'::uuid, v.chave, v.label, 'texto', v.placeholder, '', v.ordem, true
from (values
  ('numeroDeArtCaixaProjeto',   'Nº DA ART / RRT DE PROJETO DA CAIXA',            'ART/RRT com o projeto da rede de águas pluviais', 11),
  ('volumeNaArtDeCaixaProjeto', 'VOLUME NA ART / RRT DE PROJETO DA CAIXA (m³)',   'Linha de águas pluviais, em metro cúbico', 12),
  ('numeroDeArtCaixaExecucao',  'Nº DA ART / RRT DE EXECUÇÃO DA CAIXA',           'ART/RRT com a execução da rede de águas pluviais', 13),
  ('volumeNaArtDeCaixaExecucao','VOLUME NA ART / RRT DE EXECUÇÃO DA CAIXA (m³)',  'Linha de águas pluviais, em metro cúbico', 14)
) as v(chave, label, placeholder, ordem)
where not exists (
  select 1 from lip_campos c
  where c.chave = v.chave and c.aba_id = '33646542-fe3c-42e8-9c31-1c00df7d49d2'::uuid
);

-- REVERSÃO (os valores já digitados continuam em processos.dados):
-- delete from lip_campos where aba_id = '33646542-fe3c-42e8-9c31-1c00df7d49d2'
--   and chave in ('numeroDeArtCaixaProjeto','volumeNaArtDeCaixaProjeto','numeroDeArtCaixaExecucao','volumeNaArtDeCaixaExecucao');
