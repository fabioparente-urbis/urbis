import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { analistasValidos, configAnalise } from "@/lib/mobile/niveis";

/**
 * URBIS Mobile, Fase E, etapa E2 (23/12/2026): processos liberados no computador para análise no
 * celular. Plano: docs/URBIS_MOBILE_PLANO.md, seção 6.5 (E.3).
 *
 * Uma liberação só vale enquanto TUDO continua certo: não foi retirada, não venceu (7 dias), a
 * análise não foi apagada nem recebeu documento, o analista ainda tem o nível de análise e a análise
 * pelo celular está ligada. Nada disso precisa de rotina rodando: é conferido na hora de ler.
 */
export const VALIDADE_LIBERACAO_DIAS = 7;

export type Liberacao = {
  id: string; processo_codigo: string; tipo_processo: string; analise_id: string;
  analista_id: string; liberado_por: string; liberado_em: string; vence_em: string;
};

/** Liberações válidas agora. `codigos` limita a busca; sem ele, todas. Banco fora = nenhuma. */
export async function liberacoesValidas(codigos?: string[]): Promise<Map<string, Liberacao>> {
  const fim = new Map<string, Liberacao>();
  if (codigos && !codigos.length) return fim;
  let q = supabaseAdmin.from("mobile_liberacoes")
    .select("id, processo_codigo, tipo_processo, analise_id, analista_id, liberado_por, liberado_em, vence_em")
    .is("retirada_em", null).gt("vence_em", new Date().toISOString());
  if (codigos) q = q.in("processo_codigo", codigos);
  // Sem liberação nenhuma (o caso de quase todos), uma consulta só: a Pilha do computador não paga mais.
  const { data, error } = await q;
  if (error || !data?.length) return fim;
  const [cfg, analistas] = await Promise.all([configAnalise(), analistasValidos()]);
  if (!cfg?.ativo || !analistas) return fim;
  const comNivel = new Set(analistas.map((a) => a.usuario_id));
  const { data: an, error: e2 } = await supabaseAdmin.from("analises_mac")
    .select("id, excluido_em, numero_despacho, numero_parecer").in("id", data.map((l) => l.analise_id));
  if (e2) return fim;
  const aberta = new Set((an ?? []).filter((a) => !a.excluido_em && !a.numero_despacho && !a.numero_parecer).map((a) => a.id));
  for (const l of data as Liberacao[]) if (aberta.has(l.analise_id) && comNivel.has(l.analista_id)) fim.set(l.processo_codigo, l);
  return fim;
}
