import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { autenticarMobile, recusar, registrarConsulta, responder } from "@/lib/mobile/nucleo";
import { contarMarcados, itensDoSlot5, minhasLiberacoes } from "@/lib/mobile/analiseCelular";

/** "Minha fila de análise" (Fase E, E3): os processos liberados no computador para esta pessoa. */
export async function GET(req: NextRequest) {
  const s = await autenticarMobile(req);
  if (s instanceof NextResponse) return s;
  const libs = await minhasLiberacoes(s.usuario.id);
  if (!libs) return recusar(403, "SEM_NIVEL");
  const bloqueio = await registrarConsulta(s, req, "MOBILE_FILA_VISTA", null, { quantos: libs.length });
  if (bloqueio) return bloqueio;
  if (!libs.length) return responder({ ok: true, fila: [] });

  const [itens, proc, an] = await Promise.all([
    itensDoSlot5(),
    supabaseAdmin.from("processos").select("codigo, assuntos(nome)").in("codigo", libs.map((l) => l.processo_codigo)),
    supabaseAdmin.from("analises_mac").select("id, numero_analise, itens").in("id", libs.map((l) => l.analise_id)),
  ]);
  if (!itens || proc.error || an.error) return recusar(503, "INDISPONIVEL");
  const fila = libs
    .sort((a, b) => Date.parse(a.liberado_em) - Date.parse(b.liberado_em))
    .map((l) => {
      const p = proc.data.find((x) => x.codigo === l.processo_codigo);
      const a = an.data.find((x) => x.id === l.analise_id);
      const assunto = (Array.isArray(p?.assuntos) ? p?.assuntos[0] : p?.assuntos) as { nome?: string } | null;
      return {
        numero: l.processo_codigo, assunto: assunto?.nome ?? "Aprovação de Projeto", numeroAnalise: a?.numero_analise ?? null,
        marcados: contarMarcados(itens, a?.itens as Record<string, unknown>), total: itens.length, venceEm: l.vence_em,
      };
    });
  return responder({ ok: true, fila });
}
