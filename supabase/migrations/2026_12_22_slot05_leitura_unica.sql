-- Slot 5 (Aprovação de Projeto): leitura única LIP+MAC. Só acrescenta; nasce DESLIGADA.
-- A tabela é lida e escrita apenas pelo servidor (service role): RLS ligada, sem política.

BEGIN;

ALTER TABLE public.urbis_config
  ADD COLUMN IF NOT EXISTS leitura_unica_slot_05_ativo boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.mac_sugestoes_leitura_unica_slot05 (
  processo_codigo text PRIMARY KEY,
  sugestao jsonb NOT NULL,
  documentos_chave text NOT NULL,
  aplicado boolean NOT NULL DEFAULT false,
  criado_em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.mac_sugestoes_leitura_unica_slot05 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mac_sugestoes_leitura_unica_slot05 FROM anon, authenticated;

COMMIT;

-- Para LIGAR (decisão do Fábio):
--   UPDATE public.urbis_config SET leitura_unica_slot_05_ativo = true WHERE id = 1;
