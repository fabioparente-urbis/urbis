import { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { exigirAdministradorAtivo } from "@/lib/autorizacao";
import { recusar, registrarMap, responder } from "@/lib/mobile/nucleo";
import { VALIDADE_ANALISE_DIAS, analistasValidos, configAnalise } from "@/lib/mobile/niveis";

/**
 * Dá, renova ou tira o nível "Consulta e análise" (Fase E, E1). Só Administrador.
 * Exige a pessoa ativa e já autorizada a consultar; respeita o teto de pessoas.
 */
export async function POST(req: NextRequest) {
  const b = await exigirAdministradorAtivo(req, { mutacao: true, acao: "nível de análise no Mobile" });
  if (!b.ok) return b.resposta;
  const { usuarioId, conceder } = await req.json().catch(() => ({}));
  if (typeof usuarioId !== "string" || !/^[0-9a-f-]{36}$/i.test(usuarioId) || typeof conceder !== "boolean") return recusar(400, "PEDIDO_INVALIDO");

  if (!conceder) {
    const { error } = await supabaseAdmin.from("mobile_analistas").delete().eq("usuario_id", usuarioId);
    if (error) return recusar(503, "INDISPONIVEL");
    await registrarMap(b.usuario, "MOBILE_ANALISE_RETIRADA", { pessoa_id: usuarioId });
    return responder({ ok: true });
  }

  const [u, aut, cfg, validos, antes] = await Promise.all([
    supabaseAdmin.from("usuarios").select("status").eq("id", usuarioId).maybeSingle(),
    supabaseAdmin.from("mobile_autorizados").select("usuario_id").eq("usuario_id", usuarioId).maybeSingle(),
    configAnalise(),
    analistasValidos(),
    supabaseAdmin.from("mobile_analistas").select("vence_em").eq("usuario_id", usuarioId).maybeSingle(),
  ]);
  if (u.error || aut.error || !cfg || !validos || antes.error) return recusar(503, "INDISPONIVEL");
  if (u.data?.status !== "Ativo") return recusar(400, "PESSOA_INVALIDA");
  if (!aut.data) return recusar(400, "SEM_CONSULTA");
  const jaTinha = validos.some((v) => v.usuario_id === usuarioId);
  if (!jaTinha && validos.length >= cfg.teto) return recusar(409, "TETO_ATINGIDO");

  const venceEm = new Date(Date.now() + VALIDADE_ANALISE_DIAS * 86_400_000).toISOString();
  const { error } = await supabaseAdmin.from("mobile_analistas").upsert({
    usuario_id: usuarioId, concedido_por: b.usuario.id, concedido_em: new Date().toISOString(), vence_em: venceEm,
  });
  if (error) return recusar(503, "INDISPONIVEL");

  // Dois Administradores ao mesmo tempo podem passar juntos pelo teto: confere depois e desfaz o excesso.
  const depois = await analistasValidos();
  if (!jaTinha && depois && depois.length > cfg.teto) {
    const ultimos = [...depois].sort((a, c) => Date.parse(c.concedido_em) - Date.parse(a.concedido_em));
    if (ultimos.slice(0, depois.length - cfg.teto).some((v) => v.usuario_id === usuarioId)) {
      if (antes.data) await supabaseAdmin.from("mobile_analistas").update({ vence_em: antes.data.vence_em }).eq("usuario_id", usuarioId);
      else await supabaseAdmin.from("mobile_analistas").delete().eq("usuario_id", usuarioId);
      return recusar(409, "TETO_ATINGIDO");
    }
  }
  const { data: nome } = await supabaseAdmin.from("usuarios").select("nome").eq("id", usuarioId).maybeSingle();
  await registrarMap(b.usuario, jaTinha ? "MOBILE_ANALISE_RENOVADA" : "MOBILE_ANALISE_CONCEDIDA", { pessoa_id: usuarioId, pessoa_nome: nome?.nome ?? null, vence_em: venceEm });
  return responder({ ok: true, venceEm });
}
