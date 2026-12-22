// SLOT 5 — interruptor e chave da leitura única LIP+MAC. Próprio do slot; desligado por padrão.
import { createHash } from "crypto";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const TABELA_SUGESTAO_SLOT5 = "mac_sugestoes_leitura_unica_slot05";

/** Coluna ausente (migration não aplicada) ou erro de banco = desligado. */
export async function leituraUnicaSlot5Ativa(): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from("urbis_config").select("leitura_unica_slot_05_ativo").eq("id", 1).maybeSingle();
  if (error || !data) return false;
  return (data as any).leitura_unica_slot_05_ativo === true;
}

/** Mesmos arquivos, mesmo prompt e mesmo modelo = mesma chave: não se paga duas vezes. */
export function chaveDaSugestao(docs: { papel: string; hash: string }[], versaoPrompt: number, modelo: string) {
  const base = docs.map((d) => `${d.papel}:${d.hash}`).sort().join("|");
  return createHash("sha256").update(`${base}|${versaoPrompt}|${modelo}`).digest("hex");
}
