// ============================================================
// De que ANO é um número de despacho/parecer.
//
// A numeração recomeça todo ano (urbis_numeracao_faixas.ano), então "o
// despacho 53 do processo X" pode ser o de 2026 ou o de 2027. Os satélites
// que identificam um documento por (processo, tipo, número) — MDP e o
// estorno — precisam do ano para não confundir os dois: sem ele, o 53 de
// 2027 sobrescrevia o registro do 53 de 2026 (achado em 17/12/2026).
//
// Comum a todos os slots (é regra da numeração, que é fonte única).
// Server-only.
// ============================================================
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export type SerieNumeracao = "despacho" | "parecer";

/** Mesma regra do gatilho mrp_registros_definir_serie e do estorno. */
export function serieDoTipoDocumento(tipo: string | null | undefined): SerieNumeracao {
  return tipo === "indeferimento" || tipo === "arquivamento" ? "parecer" : "despacho";
}

/** O ano da faixa em uso hoje — mesma conta de /api/numeracao/proximo. */
export function anoDaFaixaAtual(): number {
  return new Date().getFullYear();
}

/**
 * Ano do número `numero` da série `serie` no processo, emitido por `usuarioId`.
 *
 * Ordem (a escolha dos empates prefere DUPLICAR a APAGAR — uma linha a mais
 * aparece na lista, uma sobrescrita some em silêncio):
 *  1. já foi gravado (urbis_numeracao_uso) neste processo por uma faixa do
 *     ano corrente → ano corrente;
 *  2. é o PRÓXIMO de uma faixa do ano corrente do analista → ano corrente
 *     (o MDP do servidor grava ANTES do commit do número);
 *  3. foi gravado neste processo por uma faixa de ano anterior → esse ano
 *     (reemissão de documento antigo);
 *  4. nada disso (número digitado à mão, legado) → ano corrente.
 */
export async function anoDoNumero(params: {
  usuarioId: string | null | undefined;
  processoCodigo: string;
  serie: SerieNumeracao;
  numero: string | number | null | undefined;
  /** Só para teste: finge que hoje é este ano. */
  anoAtual?: number;
}): Promise<number> {
  const anoAtual = params.anoAtual ?? anoDaFaixaAtual();
  const n = Number(String(params.numero ?? "").trim());
  if (!Number.isInteger(n) || n <= 0) return anoAtual;

  const { data: usos } = await supabaseAdmin
    .from("urbis_numeracao_uso")
    .select("faixa_id")
    .eq("processo_codigo", params.processoCodigo)
    .eq("tipo_documento", params.serie)
    .eq("numero", n);
  const faixaIds = [...new Set((usos ?? []).map((u: any) => u.faixa_id as string))];
  let anosDeUso: number[] = [];
  if (faixaIds.length > 0) {
    const { data: faixas } = await supabaseAdmin
      .from("urbis_numeracao_faixas").select("ano").in("id", faixaIds);
    anosDeUso = (faixas ?? []).map((f: any) => Number(f.ano)).filter(Number.isFinite);
  }
  if (anosDeUso.includes(anoAtual)) return anoAtual;

  if (params.usuarioId) {
    const { data: pendente } = await supabaseAdmin
      .from("urbis_numeracao_faixas").select("id")
      .eq("usuario_id", params.usuarioId).eq("tipo", params.serie)
      .eq("ano", anoAtual).eq("proximo", n).limit(1);
    if (pendente && pendente.length > 0) return anoAtual;
  }

  if (anosDeUso.length > 0) return Math.max(...anosDeUso);
  return anoAtual;
}
