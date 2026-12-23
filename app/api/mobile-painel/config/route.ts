import { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { exigirAdministradorAtivo } from "@/lib/autorizacao";
import { encerrarSessoes, recusar, registrarMap, responder } from "@/lib/mobile/nucleo";

/**
 * Interruptor geral do Mobile (desligar encerra todas as sessões de celular na hora) e, separado,
 * o da análise pelo celular (Fase E): desligar a análise mantém a consulta.
 */
export async function POST(req: NextRequest) {
  const b = await exigirAdministradorAtivo(req, { mutacao: true, acao: "ligar/desligar o Mobile" });
  if (!b.ok) return b.resposta;
  const { ativo, analise } = await req.json().catch(() => ({}));
  if (typeof analise === "boolean" && ativo === undefined) {
    const { error } = await supabaseAdmin.from("mobile_config").update({ analise_ativo: analise, alterado_por: b.usuario.id, alterado_em: new Date().toISOString() }).eq("id", 1);
    if (error) return recusar(503, "INDISPONIVEL");
    await registrarMap(b.usuario, analise ? "MOBILE_ANALISE_LIGADA" : "MOBILE_ANALISE_DESLIGADA", {});
    return responder({ ok: true });
  }
  if (typeof ativo !== "boolean") return recusar(400, "PEDIDO_INVALIDO");
  const { error } = await supabaseAdmin.from("mobile_config")
    .update({ ativo, alterado_por: b.usuario.id, alterado_em: new Date().toISOString() }).eq("id", 1);
  if (error) return recusar(503, "INDISPONIVEL");
  if (!ativo) await encerrarSessoes({ todas: true }, "mobile_desligado");
  await registrarMap(b.usuario, ativo ? "MOBILE_LIGADO" : "MOBILE_DESLIGADO", {});
  return responder({ ok: true });
}
