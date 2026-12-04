-- ETAPA 2: rodar LOGO DEPOIS do deploy do código que usa (usuario_id, serie, numero_despacho).
-- Antes disso o código antigo ainda depende desta chave.
alter table public.mrp_registros drop constraint if exists mrp_registros_usuario_despacho_unique;
