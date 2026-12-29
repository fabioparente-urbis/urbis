-- 2026-12-29 · Slot 5: aba ART com as quatro responsabilidades (projeto à esquerda, execução à direita).
-- Só muda a aba e a ordem dos campos: nenhuma chave, rótulo ou valor gravado é alterado. Idempotente.
update lip_campos c set aba_id = '33646542-fe3c-42e8-9c31-1c00df7d49d2', ordem = v.ordem
from (values
  ('anexouArtRrtProjeto', 0),               ('anexouArtRrtExecucao', 1),
  ('numeroDeArtProjeto', 2),                ('numeroDeArtExecucao', 3),
  ('areaNaArtDeProjeto', 4),                ('areaNaArtDeExecucao', 5),
  ('aAreaNaArtDeProjeto', 6),               ('aAreaNaArtDeExecucao', 7),
  ('artDeProjetoAtendeAAcessibilidade', 8), ('aArtDeExecucaoAtendeA', 9),
  ('numeroDeArtCaixaProjeto', 10),          ('numeroDeArtCaixaExecucao', 11),
  ('volumeNaArtDeCaixaProjeto', 12),        ('volumeNaArtDeCaixaExecucao', 13),
  ('anexouArtRrtCaixa', 14),                ('volumeConfereComOProjeto', 15)
) as v(chave, ordem)
where c.chave = v.chave
  and c.aba_id in ('33646542-fe3c-42e8-9c31-1c00df7d49d2', '609f36d8-a2f3-4825-8a7b-41be6f1f0832');

-- volume único antigo: aba OUTROS, logo depois do Número de ART Caixa (ordem 20)
update lip_campos set aba_id = '609f36d8-a2f3-4825-8a7b-41be6f1f0832', ordem = 21
 where chave = 'volumeNaArtDeCaixa'
   and aba_id in ('33646542-fe3c-42e8-9c31-1c00df7d49d2', '609f36d8-a2f3-4825-8a7b-41be6f1f0832');

-- REVERSÃO: numeroDeArtExecucao (OUTROS, 19) e numeroDeArtProjeto (OUTROS, 21); volumeNaArtDeCaixa (ART, 10);
-- demais na ART: anexouArtRrtProjeto 0, aAreaNaArtDeProjeto 1, artDeProjetoAtendeAAcessibilidade 2,
-- anexouArtRrtExecucao 3, aAreaNaArtDeExecucao 4, aArtDeExecucaoAtendeA 5, anexouArtRrtCaixa 6,
-- volumeConfereComOProjeto 7, areaNaArtDeProjeto 8, areaNaArtDeExecucao 9, numeroDeArtCaixaProjeto 11,
-- volumeNaArtDeCaixaProjeto 12, numeroDeArtCaixaExecucao 13, volumeNaArtDeCaixaExecucao 14.
