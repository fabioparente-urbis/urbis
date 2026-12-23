import { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { exigirAdministradorAtivo } from "@/lib/autorizacao";
import { encerrarSessoes, recusar, registrarMap, responder } from "@/lib/mobile/nucleo";

/** Quem pode usar o Mobile (padrão: ninguém). Retirar a autorização derruba os aparelhos da pessoa. */
export async function POST(req: NextRequest) {
  const b = await exigirAdministradorAtivo(req, { mutacao: true, acao: "autorizar pessoa no Mobile" });
  if (!b.ok) return b.resposta;
  const { usuarioId, autorizado } = await req.json().catch(() => ({}));
  if (typeof usuarioId !== "string" || !/^[0-9a-f-]{36}$/i.test(usuarioId) || typeof autorizado !== "boolean") return recusar(400, "PEDIDO_INVALIDO");

  if (autorizado) {
    const { data: u } = await supabaseAdmin.from("usuarios").select("status").eq("id", usuarioId).maybeSingle();
    if (u?.status !== "Ativo") return recusar(400, "PESSOA_INVALIDA");
    const { error } = await supabaseAdmin.from("mobile_autorizados").upsert({ usuario_id: usuarioId, autorizado_por: b.usuario.id });
    if (error) return recusar(503, "INDISPONIVEL");
  } else {
    // O nível de análise depende da consulta: sai junto (o banco também apaga em cascata).
    const { error: e0 } = await supabaseAdmin.from("mobile_analistas").delete().eq("usuario_id", usuarioId);
    if (e0) return recusar(503, "INDISPONIVEL");
    const { error } = await supabaseAdmin.from("mobile_autorizados").delete().eq("usuario_id", usuarioId);
    if (error) return recusar(503, "INDISPONIVEL");
    await supabaseAdmin.from("mobile_aparelhos")
      .update({ situacao: "derrubado", derrubado_por: b.usuario.id, derrubado_em: new Date().toISOString() })
      .eq("usuario_id", usuarioId).neq("situacao", "derrubado");
    await encerrarSessoes({ usuarioId }, "desautorizado");
  }
  await registrarMap(b.usuario, autorizado ? "MOBILE_PESSOA_AUTORIZADA" : "MOBILE_PESSOA_DESAUTORIZADA", { pessoa_id: usuarioId });
  return responder({ ok: true });
}
