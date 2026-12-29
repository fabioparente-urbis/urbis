-- 2026-12-29 · Slot 5, aba USO DO SOLO do LIP: CNAE 1 a 10 (código e descrição), igual ao Slot 1.
-- Só acrescenta campos. O campo antigo "CNAE" (aba OUTROS), usado pelo Laudo e pelo EIT/EIV, não muda.
-- "ALERTAS EMITIDOS NO USO DO SOLO" vai para o fim, para código e descrição ficarem lado a lado. Idempotente.

insert into lip_campos (aba_id, chave, label, tipo, placeholder, valor_padrao, ordem, ativo)
select 'e8933b1d-92ad-4459-b5d8-f6c2bbc850d1'::uuid, v.chave, v.label, 'texto', 'Se não houver: NP', 'NP', v.ordem, true
from generate_series(1, 10) n
cross join lateral (values
  ('cnae' || n,     'CÓDIGO CNAE ' || n,    18 + 2 * (n - 1)),
  ('descCnae' || n, 'DESCRIÇÃO CNAE ' || n, 19 + 2 * (n - 1))
) as v(chave, label, ordem)
where not exists (
  select 1 from lip_campos c
  where c.chave = v.chave and c.aba_id = 'e8933b1d-92ad-4459-b5d8-f6c2bbc850d1'::uuid
);

update lip_campos set ordem = 38
 where aba_id = 'e8933b1d-92ad-4459-b5d8-f6c2bbc850d1' and chave = 'alertasDoUsoDoSolo';

-- REVERSÃO (os valores já gravados continuam em processos.dados):
-- delete from lip_campos where aba_id = 'e8933b1d-92ad-4459-b5d8-f6c2bbc850d1' and chave ~ '^(cnae|descCnae)([1-9]|10)$';
-- update lip_campos set ordem = 18 where aba_id = 'e8933b1d-92ad-4459-b5d8-f6c2bbc850d1' and chave = 'alertasDoUsoDoSolo';
