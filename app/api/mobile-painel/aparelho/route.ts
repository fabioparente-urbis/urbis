import { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { exigirAdministradorAtivo, exigirUsuarioAtivo } from "@/lib/autorizacao";
import { encerrarSessoes, recusar, registrarMap, responder } from "@/lib/mobile/nucleo";

/** Aprovar (só Administrador) ou derrubar (dono ou Administrador) um aparelho. */
export async function POST(req: NextRequest) {
  const b = await exigirUsuarioAtivo(req, { mutacao: true });
  if (!b.ok) return b.resposta;
  const { id, acao } = await req.json().catch(() => ({}));
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id) || (acao !== "aprovar" && acao !== "derrubar")) return recusar(400, "PEDIDO_INVALIDO");
  const agora = new Date().toISOString();

  if (acao === "aprovar") {
    const adm = await exigirAdministradorAtivo(req, { mutacao: true, acao: "aprovar celular" });
    if (!adm.ok) return adm.resposta;
    const { data, error } = await supabaseAdmin.from("mobile_aparelhos")
      .update({ situacao: "aprovado", aprovado_por: adm.usuario.id, aprovado_em: agora })
      .eq("id", id).eq("situacao", "pendente").select("id, nome, usuario_id").maybeSingle();
    if (error) return recusar(503, "INDISPONIVEL");
    if (!data) return recusar(409, "NAO_PENDENTE");
    await registrarMap(adm.usuario, "MOBILE_APARELHO_APROVADO", { aparelho_id: id, nome: data.nome, dono_id: data.usuario_id });
    return responder({ ok: true });
  }

  let q = supabaseAdmin.from("mobile_aparelhos")
    .update({ situacao: "derrubado", derrubado_por: b.usuario.id, derrubado_em: agora })
    .eq("id", id).neq("situacao", "derrubado");
  if (!b.usuario.ehAdministrador) q = q.eq("usuario_id", b.usuario.id);
  const { data, error } = await q.select("id, nome, usuario_id").maybeSingle();
  if (error) return recusar(503, "INDISPONIVEL");
  if (!data) return recusar(404, "NAO_ENCONTRADO");
  // A situação do aparelho já barra tudo; encerrar a sessão é a segunda tranca.
  await encerrarSessoes({ aparelhoId: id }, "derrubado");
  await registrarMap(b.usuario, "MOBILE_APARELHO_DERRUBADO", { aparelho_id: id, nome: data.nome, dono_id: data.usuario_id });
  return responder({ ok: true });
}
