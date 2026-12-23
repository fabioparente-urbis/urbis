import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { modeloDoSlot5 } from "@/lib/mac-motor/slot5/modeloChecklist";
import { TIPO_PROCESSO_SLOT5 } from "@/lib/mac-motor/slot5/constantes";
import { liberacoesValidas, type Liberacao } from "@/lib/mobile/liberacoes";
import { nivelDe } from "@/lib/mobile/niveis";

/**
 * URBIS Mobile, Fase E, etapa E3 (23/12/2026): o que o celular pode ler da análise.
 * Só quem tem o nível "Consulta e análise" e só nos processos liberados PARA ELE. Por enquanto só o
 * Slot 5. Sem dado pessoal: nem nome do requerente, nem endereço, nem CPF (camada 5 do plano).
 */
export const STATUS_VALIDOS = ["conforme", "nao_conforme", "nao_aplica"] as const;

/** Liberações válidas desta pessoa. Null = sem o nível (a rota recusa). */
export async function minhasLiberacoes(usuarioId: string): Promise<Liberacao[] | null> {
  if ((await nivelDe(usuarioId)) !== "analise") return null;
  const todas = await liberacoesValidas();
  return [...todas.values()].filter((l) => l.analista_id === usuarioId && l.tipo_processo === TIPO_PROCESSO_SLOT5);
}

export type ItemChecklist = { id: string; texto: string; grupo: string | null; ordem: number };
export async function itensDoSlot5(): Promise<ItemChecklist[] | null> {
  const modelo = await modeloDoSlot5();
  if (!modelo) return null;
  const { data, error } = await supabaseAdmin.from("mac_checklist_itens").select("id, texto, grupo, ordem")
    .eq("modelo_id", modelo).eq("ativo", true).order("ordem").limit(2000);
  return error ? null : (data as ItemChecklist[]);
}

/** Quantos dos itens ativos têm marca válida. */
export function contarMarcados(itens: ItemChecklist[], marcas: Record<string, unknown> | null): number {
  const m = marcas ?? {};
  return itens.filter((i) => (STATUS_VALIDOS as readonly string[]).includes(String(m[i.id]))).length;
}
