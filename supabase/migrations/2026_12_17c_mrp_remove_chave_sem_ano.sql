-- ETAPA 2: rodar LOGO DEPOIS do deploy do código que usa (usuario_id, serie, ano, numero_despacho).
-- Enquanto o índice antigo existir, o mesmo número do mesmo analista em anos diferentes continua
-- dando erro de duplicidade (não some dado, mas a emissão de 2027 falha no MRP). Precisa sair
-- antes do primeiro número repetido de 2027.
--
-- DESFAZER (só funciona se ainda não houver o mesmo número em dois anos):
--   create unique index if not exists mrp_registros_usuario_serie_numero
--     on public.mrp_registros (usuario_id, serie, numero_despacho);
drop index if exists public.mrp_registros_usuario_serie_numero;
