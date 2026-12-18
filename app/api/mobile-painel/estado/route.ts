import { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { exigirUsuarioAtivo } from "@/lib/autorizacao";
import { mobileAtivo, recusar, responder } from "@/lib/mobile/nucleo";

const CAMPOS = "id, usuario_id, nome, situacao, sincronizavel, criado_em, ultimo_uso, mobile_convites(origem_ip, origem_navegador, criado_em)";

/** Página MOBILE do computador: o dono vê os próprios aparelhos; o Administrador vê todos. */
export async function GET(req: NextRequest) {
  const b = await exigirUsuarioAtivo(req);
  if (!b.ok) return b.resposta;
  const u = b.usuario;
  const [ativo, aut, meus] = await Promise.all([
    mobileAtivo(),
    supabaseAdmin.from("mobile_autorizados").select("usuario_id"),
    supabaseAdmin.from("mobile_aparelhos").select("id, nome, situacao, criado_em, ultimo_uso").eq("usuario_id", u.id).neq("situacao", "derrubado").order("criado_em"),
  ]);
  if (aut.error || meus.error) return recusar(503, "INDISPONIVEL");
  const autorizados = new Set(aut.data.map((a) => a.usuario_id));
  const base = { ok: true, ativo, autorizado: autorizados.has(u.id), admin: u.ehAdministrador, meus: meus.data };
  if (!u.ehAdministrador) return responder(base);

  const [todos, pessoas] = await Promise.all([
    supabaseAdmin.from("mobile_aparelhos").select(CAMPOS).neq("situacao", "derrubado").order("criado_em", { ascending: false }),
    supabaseAdmin.from("usuarios").select("id, nome").eq("status", "Ativo").order("nome"),
  ]);
  if (todos.error || pessoas.error) return recusar(503, "INDISPONIVEL");
  return responder({ ...base, todos: todos.data, pessoas: pessoas.data.map((p) => ({ ...p, autorizado: autorizados.has(p.id) })) });
}
