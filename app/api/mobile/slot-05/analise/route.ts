import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { autenticarMobile, lerCorpo, recusar, registrarConsulta, responder } from "@/lib/mobile/nucleo";
import { STATUS_VALIDOS, contarMarcados, itensDoSlot5, minhasLiberacoes } from "@/lib/mobile/analiseCelular";

/**
 * Análise do Slot 5 no celular, SÓ PARA VER (Fase E, E3). Rota própria do Slot 5.
 * Só o processo liberado no computador para esta pessoa, na análise liberada. Número no corpo do
 * pedido, nunca no endereço.
 */
export async function POST(req: NextRequest) {
  const c = await lerCorpo(req);
  if (c instanceof NextResponse) return c;
  const s = await autenticarMobile(req);
  if (s instanceof NextResponse) return s;
  const codigo = typeof c.codigo === "string" ? c.codigo.trim() : "";
  if (!codigo || codigo.length > 60) return recusar(400, "PEDIDO_INVALIDO");
  const libs = await minhasLiberacoes(s.usuario.id);
  if (!libs) return recusar(403, "SEM_NIVEL");
  const l = libs.find((x) => x.processo_codigo === codigo);
  if (!l) return recusar(404, "NAO_LIBERADO");
  const bloqueio = await registrarConsulta(s, req, "MOBILE_ANALISE_VISTA", codigo, { analise_id: l.analise_id });
  if (bloqueio) return bloqueio;

  const [itens, an, proc] = await Promise.all([
    itensDoSlot5(),
    supabaseAdmin.from("analises_mac").select("numero_analise, itens, observacoes, observacoes_por_item").eq("id", l.analise_id).maybeSingle(),
    supabaseAdmin.from("processos").select("dados").eq("codigo", codigo).eq("tipo_processo", "slot_05").maybeSingle(),
  ]);
  if (!itens || an.error || !an.data || proc.error) return recusar(503, "INDISPONIVEL");
  const marcas = (an.data.itens ?? {}) as Record<string, string>;
  const obs = (an.data.observacoes_por_item ?? {}) as Record<string, string>;
  const dados = (proc.data?.dados ?? {}) as Record<string, { valor?: unknown; status?: string } | null>;
  // Do LIP, só o que não é dado pessoal: a área e quantos campos ainda estão pendentes (vazio, X ou rascunho).
  const pendentes = Object.entries(dados).filter(([k, v]) => k !== "pag" && v && typeof v === "object"
    && (!v.valor || v.status === "rascunho" || String(v.valor).toLowerCase() === "x")).length;
  return responder({
    ok: true, numero: codigo, numeroAnalise: an.data.numero_analise, venceEm: l.vence_em,
    lip: { areaTotal: dados.areaTotal?.valor != null ? String(dados.areaTotal.valor) : null, pendentes },
    marcados: contarMarcados(itens, marcas), total: itens.length,
    observacoes: String(an.data.observacoes ?? ""),
    itens: itens.map((i) => ({
      id: i.id, texto: i.texto, grupo: i.grupo ?? "Outros",
      status: (STATUS_VALIDOS as readonly string[]).includes(marcas[i.id]) ? marcas[i.id] : null,
      obs: typeof obs[i.id] === "string" ? obs[i.id] : "",
    })),
  });
}
