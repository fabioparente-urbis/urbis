-- 2026_12_01b_custos_tamanho_banco.sql
-- Admin → Custos: medir o espaço usado no Supabase. Só leitura; só a service role executa.
CREATE OR REPLACE FUNCTION custos_tamanho_banco()
RETURNS TABLE (banco_bytes bigint, arquivos_bytes bigint, maiores jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog
AS $$
  SELECT
    pg_database_size(current_database())::bigint,
    (SELECT COALESCE(SUM((metadata->>'size')::bigint), 0)::bigint FROM storage.objects),
    (SELECT jsonb_agg(x) FROM (
       SELECT c.relname AS tabela, pg_total_relation_size(c.oid) AS bytes
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind IN ('r','m')
       ORDER BY 2 DESC LIMIT 5) x);
$$;
REVOKE ALL ON FUNCTION custos_tamanho_banco() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION custos_tamanho_banco() TO service_role;

-- Desfazer: DROP FUNCTION IF EXISTS custos_tamanho_banco();
