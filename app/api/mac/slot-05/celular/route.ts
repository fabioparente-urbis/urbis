/**
 * app/api/mac/slot-05/celular/route.ts — "Liberar para análise no celular" (Fase E, etapa E2).
 *
 * Rota própria do Slot 5 (5 programas independentes). Só o analista dono do processo, ou um
 * Administrador, libera; e só se o dono tiver o nível "Consulta e análise" pelo celular. Libera a
 * análise ABERTA (o celular nunca cria análise), sem documento emitido, por 7 dias.
 * Para quem não tem nada a ver com isso, responde `disponivel: false` e a tela não mostra nada.
 */
import { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { exigirUsuarioAtivo, type UsuarioAtivo } from "@/lib/autorizacao";
import { resolverProcessoSlot5 } from "@/lib/mac-motor/slot5/autorizacao";
import { TIPO_PROCESSO_SLOT5 } from "@/lib/mac-motor/slot5/constantes";
import { recusar, registrarMap, responder } from "@/lib/mobile/nucleo";
import { nivelDe } from "@/lib/mobile/niveis";
import { VALIDADE_LIBERACAO_DIAS, liberacoesValidas } from "@/lib/mobile/liberacoes";

export const runtime = "nodejs";

type Situacao =
  | { disponivel: false }
  | { disponivel: true; codigo: string; analistaId: string; analistaNome: string; analise: { id: string; numero: number } | null;
      motivos: string[]; liberacao: { id: string; venceEm: string; numeroAnalise: number } | null };

async function situacao(u: UsuarioAtivo, codigo: string): Promise<Situacao | { erro: number }> {
  const r = await resolverProcessoSlot5(u, codigo);
  if (!r.ok) return { erro: r.status };
  const { data: p } = await supabaseAdmin.from("processos").select("analista_id").eq("id", r.processo.id).maybeSingle();
  const dono = p?.analista_id as string | null;
  if (!dono || (dono !== u.id && !u.ehAdministrador) || (await nivelDe(dono)) !== "analise") return { disponivel: false };

  const [{ data: an }, { data: nome }, lib] = await Promise.all([
    supabaseAdmin.from("analises_mac").select("id, numero_analise, numero_despacho, numero_parecer")
      .eq("processo_codigo", codigo).eq("tipo_processo", TIPO_PROCESSO_SLOT5).is("excluido_em", null)
      .order("numero_analise", { ascending: false }).limit(1),
    supabaseAdmin.from("usuarios").select("nome").eq("id", dono).maybeSingle(),
    liberacoesValidas([codigo]),
  ]);
  const ultima = an?.[0];
  const motivos: string[] = [];
  const dados = (r.processo.dados ?? {}) as Record<string, { valor?: unknown } | null>;
  // Campo com X é pendência legítima no LIP e não bloqueia: só exige que o LIP tenha sido salvo.
  if (!Object.values(dados).some((c) => c && typeof c === "object" && String(c.valor ?? "").trim())) motivos.push("O LIP ainda não foi salvo.");
  if (!ultima) motivos.push("Abra a análise no computador primeiro.");
  else if (ultima.numero_despacho || ultima.numero_parecer) motivos.push(`A análise ${ultima.numero_analise} já tem documento emitido. Abra a próxima no computador.`);
  const l = lib.get(codigo);
  return {
    disponivel: true, codigo, analistaId: dono, analistaNome: nome?.nome ?? "",
    analise: ultima ? { id: ultima.id, numero: ultima.numero_analise } : null, motivos,
    liberacao: l && l.analise_id === ultima?.id ? { id: l.id, venceEm: l.vence_em, numeroAnalise: ultima.numero_analise } : null,
  };
}

export async function GET(req: NextRequest) {
  const b = await exigirUsuarioAtivo(req);
  if (!b.ok) return b.resposta;
  const codigo = req.nextUrl.searchParams.get("codigo")?.trim() ?? "";
  const s = await situacao(b.usuario, codigo);
  if ("erro" in s) return recusar(s.erro, "SEM_PROCESSO");
  return responder({ ok: true, ...s });
}

export async function POST(req: NextRequest) {
  const b = await exigirUsuarioAtivo(req, { mutacao: true });
  if (!b.ok) return b.resposta;
  const { codigo, acao } = await req.json().catch(() => ({}));
  if (typeof codigo !== "string" || !codigo.trim() || (acao !== "liberar" && acao !== "retirar")) return recusar(400, "PEDIDO_INVALIDO");
  const s = await situacao(b.usuario, codigo.trim());
  if ("erro" in s) return recusar(s.erro, "SEM_PROCESSO");
  if (!s.disponivel) return recusar(403, "SEM_NIVEL");
  const agora = new Date().toISOString();

  if (acao === "retirar") {
    // Retira também as vencidas ou inválidas que ficaram em aberto: nunca sobra liberação esquecida.
    const { data, error } = await supabaseAdmin.from("mobile_liberacoes").update({ retirada_em: agora, retirada_por: b.usuario.id })
      .eq("processo_codigo", s.codigo).eq("tipo_processo", TIPO_PROCESSO_SLOT5).is("retirada_em", null).select("id");
    if (error) return recusar(503, "INDISPONIVEL");
    if (data?.length) await registrarMap(b.usuario, "MOBILE_LIBERACAO_RETIRADA", { analista_id: s.analistaId }, s.codigo);
    return responder({ ok: true });
  }

  if (s.motivos.length || !s.analise) return recusar(409, "NAO_PRONTO");
  if (s.liberacao) return responder({ ok: true, venceEm: s.liberacao.venceEm });
  // Liberação antiga em aberto (de análise anterior, vencida ou inválida) é fechada antes da nova.
  const { error: e1 } = await supabaseAdmin.from("mobile_liberacoes").update({ retirada_em: agora, retirada_por: b.usuario.id })
    .eq("processo_codigo", s.codigo).eq("tipo_processo", TIPO_PROCESSO_SLOT5).is("retirada_em", null);
  if (e1) return recusar(503, "INDISPONIVEL");
  const venceEm = new Date(Date.now() + VALIDADE_LIBERACAO_DIAS * 86_400_000).toISOString();
  const { error } = await supabaseAdmin.from("mobile_liberacoes").insert({
    processo_codigo: s.codigo, tipo_processo: TIPO_PROCESSO_SLOT5, analise_id: s.analise.id, analista_id: s.analistaId,
    liberado_por: b.usuario.id, liberado_em: agora, vence_em: venceEm,
  });
  if (error) return recusar(error.code === "23505" ? 409 : 503, error.code === "23505" ? "JA_LIBERADO" : "INDISPONIVEL");
  await registrarMap(b.usuario, "MOBILE_PROCESSO_LIBERADO", { analista_id: s.analistaId, analise_id: s.analise.id, numero_analise: s.analise.numero, vence_em: venceEm }, s.codigo);
  return responder({ ok: true, venceEm });
}
