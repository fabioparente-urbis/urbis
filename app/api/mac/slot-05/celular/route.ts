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

/** O que veio do celular e ainda não foi desfeito (etapa E4). */
type Alteracao = { id: string; itemId: string; itemTexto: string; campo: "status" | "obs"; antes: string | null; depois: string | null; quem: string; em: string };
type Situacao =
  | { disponivel: false; alteracoes?: Alteracao[] }
  | { disponivel: true; codigo: string; analistaId: string; analistaNome: string; analise: { id: string; numero: number } | null;
      motivos: string[]; liberacao: { id: string; venceEm: string; numeroAnalise: number } | null; alteracoes: Alteracao[] };

/** Lista do "Ver o que veio do celular". Sem a tabela (migration não aplicada), lista vazia. */
async function alteracoesDe(codigo: string): Promise<Alteracao[]> {
  const { data, error } = await supabaseAdmin.from("mobile_alteracoes")
    .select("id, item_id, campo, antes, depois, usuario_id, criado_em")
    .eq("processo_codigo", codigo).is("desfeita_em", null).order("criado_em", { ascending: false }).limit(300);
  if (error || !data?.length) return [];
  const [{ data: its }, { data: us }] = await Promise.all([
    supabaseAdmin.from("mac_checklist_itens").select("id, texto").in("id", [...new Set(data.map((x) => x.item_id))]),
    supabaseAdmin.from("usuarios").select("id, nome").in("id", [...new Set(data.map((x) => x.usuario_id))]),
  ]);
  return data.map((x) => ({
    id: x.id, itemId: x.item_id, itemTexto: its?.find((i) => i.id === x.item_id)?.texto ?? x.item_id, campo: x.campo,
    antes: x.antes, depois: x.depois, quem: us?.find((u) => u.id === x.usuario_id)?.nome ?? "", em: x.criado_em,
  }));
}

async function situacao(u: UsuarioAtivo, codigo: string): Promise<Situacao | { erro: number }> {
  const r = await resolverProcessoSlot5(u, codigo);
  if (!r.ok) return { erro: r.status };
  const { data: p } = await supabaseAdmin.from("processos").select("analista_id").eq("id", r.processo.id).maybeSingle();
  const dono = p?.analista_id as string | null;
  if (!dono || (dono !== u.id && !u.ehAdministrador)) return { disponivel: false };
  // O que veio do celular continua visível (e desfazível) mesmo depois de tirar o nível.
  const alteracoes = await alteracoesDe(codigo);
  if ((await nivelDe(dono)) !== "analise") return { disponivel: false, alteracoes };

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
    alteracoes,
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
  const { codigo, acao, alteracaoId } = await req.json().catch(() => ({}));
  if (typeof codigo !== "string" || !codigo.trim() || !["liberar", "retirar", "desfazer"].includes(acao)) return recusar(400, "PEDIDO_INVALIDO");
  const s = await situacao(b.usuario, codigo.trim());
  if ("erro" in s) return recusar(s.erro, "SEM_PROCESSO");
  if (acao === "desfazer") {
    if (typeof alteracaoId !== "string" || !s.alteracoes?.some((x) => x.id === alteracaoId)) return recusar(404, "NAO_ENCONTRADO");
    return desfazer(b.usuario, codigo.trim(), alteracaoId);
  }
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

/**
 * "Desfazer o que veio do celular" (etapa E4): devolve o valor de antes, só se o item ainda estiver
 * como o celular deixou. Se alguém mexeu depois (computador ou outra mudança), não passa por cima.
 * Análise com documento não muda. Nada é apagado: a mudança fica marcada como desfeita.
 */
async function desfazer(u: UsuarioAtivo, codigo: string, id: string) {
  const { data: m } = await supabaseAdmin.from("mobile_alteracoes")
    .select("id, analise_id, item_id, campo, antes, depois, fonte_antes").eq("id", id).is("desfeita_em", null).maybeSingle();
  if (!m) return recusar(404, "NAO_ENCONTRADO");
  const { data: a } = await supabaseAdmin.from("analises_mac")
    .select("itens, fontes, observacoes_por_item, atualizado_em, numero_despacho, numero_parecer, excluido_em").eq("id", m.analise_id).maybeSingle();
  if (!a || a.excluido_em) return recusar(404, "NAO_ENCONTRADO");
  if (a.numero_despacho || a.numero_parecer) return recusar(409, "DOCUMENTO_EMITIDO");
  const marcas = { ...((a.itens ?? {}) as Record<string, string>) };
  const fontes = { ...((a.fontes ?? {}) as Record<string, string>) };
  const obs = { ...((a.observacoes_por_item ?? {}) as Record<string, string>) };
  const atual = (m.campo === "status" ? marcas[m.item_id] : obs[m.item_id]) || null;
  if (atual !== m.depois) return recusar(409, "MUDOU_DEPOIS");
  if (m.campo === "status") {
    if (m.antes === null) { delete marcas[m.item_id]; delete fontes[m.item_id]; }
    else { marcas[m.item_id] = m.antes; if (m.fonte_antes) fontes[m.item_id] = m.fonte_antes; else delete fontes[m.item_id]; }
  } else if (m.antes === null) delete obs[m.item_id];
  else obs[m.item_id] = m.antes;
  const agora = new Date().toISOString();
  let q = supabaseAdmin.from("analises_mac").update({
    ...(m.campo === "status" ? { itens: marcas, fontes } : { observacoes_por_item: obs }), atualizado_em: agora,
  }).eq("id", m.analise_id).is("numero_despacho", null).is("numero_parecer", null);
  q = a.atualizado_em === null ? q.is("atualizado_em", null) : q.eq("atualizado_em", a.atualizado_em);
  const { data: ok } = await q.select("id");
  if (!ok?.length) return recusar(409, "TENTE_DE_NOVO");
  await supabaseAdmin.from("mobile_alteracoes").update({ desfeita_em: agora, desfeita_por: u.id }).eq("id", id);
  if (m.campo === "status") {
    const { data: it } = await supabaseAdmin.from("mac_checklist_itens").select("grupo, texto, ref").eq("id", m.item_id).maybeSingle();
    await supabaseAdmin.from("mac_historico").insert({
      analise_id: m.analise_id, processo_codigo: codigo, tipo_processo: TIPO_PROCESSO_SLOT5, analista_id: u.id, analista_nome: u.nome,
      checklist_item_id: m.item_id, aba: it?.grupo ?? null, item_texto: it?.texto ?? null, referencia_legal: it?.ref ?? null,
      status_anterior: m.depois, status_novo: m.antes ?? "limpo",
    });
  }
  await registrarMap(u, "MOBILE_ALTERACAO_DESFEITA", { analise_id: m.analise_id, item_id: m.item_id, campo: m.campo }, codigo);
  return responder({ ok: true });
}
