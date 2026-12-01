-- 2026_12_01c_lixeira_libera_numero.sql
-- Regra (Fábio, 01/12/2026): processo na Lixeira NÃO impede novo cadastro do mesmo número; o que se
-- impede é RESTAURAR quando já há um com o mesmo número na Pilha.
-- Como o número é único no banco, o da Lixeira é ARQUIVADO como "<numero>~L~<8 do id>", levando o
-- estado de trabalho dele (análises, histórico do MAC, lembretes…). O que registra o que SAIU ou
-- ENTROU (MDP, MRP, numeração, auditoria, MHD) continua no número original.
CREATE OR REPLACE FUNCTION processo_mover_estado(p_de text, p_para text) RETURNS void
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['analises_mac','mac_historico','mac_analises_puladas','mac_sugestoes_leitura_unica',
    'lip_jobs','processo_lembretes','processo_marco_temporal','urbi_condicoes_processo','urbi_condicoes_dispensa',
    'urbi_atendimento_ativo','urbi_sugestoes']
  LOOP
    EXECUTE format('UPDATE %I SET processo_codigo = $2 WHERE processo_codigo = $1', t) USING p_de, p_para;
  END LOOP;
END $$;

-- Libera o número segurado por um processo da Lixeira. Devolve o código arquivado (ou null).
CREATE OR REPLACE FUNCTION processo_arquivar_na_lixeira(p_codigo text) RETURNS text
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_id uuid; v_novo text;
BEGIN
  SELECT id INTO v_id FROM processos WHERE codigo = p_codigo AND excluido_em IS NOT NULL FOR UPDATE;
  IF v_id IS NULL THEN RETURN NULL; END IF;
  v_novo := p_codigo || '~L~' || left(v_id::text, 8);
  UPDATE processos SET codigo = v_novo WHERE id = v_id;
  PERFORM processo_mover_estado(p_codigo, v_novo);
  RETURN v_novo;
END $$;

-- Restaura. Devolve 'ok', 'ja_na_pilha' ou 'nao_encontrado'.
CREATE OR REPLACE FUNCTION processo_restaurar_da_lixeira(p_id uuid) RETURNS text
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_atual text; v_orig text;
BEGIN
  SELECT codigo INTO v_atual FROM processos WHERE id = p_id AND excluido_em IS NOT NULL FOR UPDATE;
  IF v_atual IS NULL THEN RETURN 'nao_encontrado'; END IF;
  v_orig := split_part(v_atual, '~L~', 1);
  IF EXISTS (SELECT 1 FROM processos WHERE codigo = v_orig AND id <> p_id AND excluido_em IS NULL) THEN
    RETURN 'ja_na_pilha';
  END IF;
  IF v_atual <> v_orig THEN
    PERFORM processo_arquivar_na_lixeira(v_orig);  -- outro da Lixeira segurando o número
    UPDATE processos SET codigo = v_orig WHERE id = p_id;
    PERFORM processo_mover_estado(v_atual, v_orig);
  END IF;
  UPDATE processos SET excluido_em = NULL, excluido_por = NULL, excluido_motivo = NULL WHERE id = p_id;
  RETURN 'ok';
END $$;

REVOKE ALL ON FUNCTION processo_mover_estado(text,text), processo_arquivar_na_lixeira(text), processo_restaurar_da_lixeira(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION processo_mover_estado(text,text), processo_arquivar_na_lixeira(text), processo_restaurar_da_lixeira(uuid) TO service_role;

-- Desfazer: DROP FUNCTION processo_restaurar_da_lixeira(uuid), processo_arquivar_na_lixeira(text), processo_mover_estado(text,text);
