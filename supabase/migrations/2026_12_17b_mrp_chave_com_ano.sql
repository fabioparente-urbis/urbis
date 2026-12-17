-- MRP: a chave única (usuario_id, serie, numero_despacho) não tem o ANO, mas a numeração de
-- despachos e pareceres recomeça todo ano (urbis_numeracao_faixas.ano). Em 2027, o primeiro
-- número que repetir um de 2026 do mesmo analista ATUALIZARIA a linha de 2026 (upsert) em vez de
-- criar outra, e a produtividade antiga sumiria sem aviso. Achado em 17/12/2026.
--
-- ETAPA 1 (este arquivo): rodar ANTES do deploy do código que usa
--   onConflict "usuario_id,serie,ano,numero_despacho".
-- O upsert só funciona se existir um índice único com exatamente essas colunas; por isso o índice
-- novo nasce antes do código. O índice antigo continua até a ETAPA 2 (2026_12_17c), porque o
-- código antigo ainda depende dele enquanto o deploy não termina.
--
-- Medido em 17/12/2026 antes de escrever: 223 linhas, 0 com ano nulo, 0 colisões da chave antiga
-- e 0 da chave nova — o índice cria sem erro.
--
-- DESFAZER (se precisar voltar atrás, ANTES da etapa 2):
--   drop index if exists public.mrp_registros_usuario_serie_ano_numero;
-- (o índice antigo mrp_registros_usuario_serie_numero continua lá, nada mais a fazer)

-- `ano` já é NOT NULL na tabela e os dois caminhos de gravação o preenchem; reafirmar não custa
-- e garante que nenhuma linha fique fora da trava (NULL não colide em índice único).
alter table public.mrp_registros alter column ano set not null;

create unique index if not exists mrp_registros_usuario_serie_ano_numero
  on public.mrp_registros (usuario_id, serie, ano, numero_despacho);
