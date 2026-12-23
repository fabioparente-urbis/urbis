import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { autenticarMobile, lerCorpo, recusar, registrarMap, responder } from "@/lib/mobile/nucleo";
import { STATUS_VALIDOS, itensDoSlot5, minhasLiberacoes } from "@/lib/mobile/analiseCelular";

/**
 * Marcar pelo celular (Fase E, etapa E4, 23/12/2026). Rota própria do Slot 5. UMA mudança por pedido:
 * a marca de um item ou a observação de um item. Nada mais: não emite, não usa número, não apaga,
 * não cria análise, não chama IA, não mexe na observação geral nem no LIP.
 *
 * Travas, todas no servidor, a cada pedido:
 *  - sessão do celular viva + nível "Consulta e análise" + liberação válida PARA ESTA PESSOA;
 *  - Face ID confirmado há no máximo 15 min (senão CONFIRMAR, e a tela pede o Face ID de novo);
 *  - item ativo do checklist do Slot 5;
 *  - `antes` (o que o celular viu) tem que ser o que está no banco. Se o computador mudou o mesmo
 *    item, nada é gravado e a tela recebe o valor atual (CONFLITO);
 *  - gravação condicionada a `atualizado_em` e a não haver documento: corrida com o computador ou
 *    com a emissão perde sem gravar por cima;
 *  - no máximo 60 mudanças por minuto por pessoa.
 * Cada mudança vai para mobile_alteracoes (com o valor de antes, para desfazer), mac_historico
 * (marca) e MAP.
 */
const FACE_ID_MIN = 15;
const OBS_MAX = 4000;

export async function POST(req: NextRequest) {
  const c = await lerCorpo(req);
  if (c instanceof NextResponse) return c;
  const s = await autenticarMobile(req);
  if (s instanceof NextResponse) return s;

  const codigo = typeof c.codigo === "string" ? c.codigo.trim() : "";
  const itemId = typeof c.itemId === "string" ? c.itemId : "";
  const campo = c.campo === "status" || c.campo === "obs" ? c.campo : null;
  const norm = (v: unknown) => (v === null || v === undefined || v === "" ? null : typeof v === "string" ? v : undefined);
  const valor = norm(c.valor), antes = norm(c.antes);
  if (!codigo || codigo.length > 60 || !itemId || itemId.length > 100 || !campo || valor === undefined || antes === undefined) return recusar(400, "PEDIDO_INVALIDO");
  if (campo === "status" && valor !== null && !(STATUS_VALIDOS as readonly string[]).includes(valor)) return recusar(400, "PEDIDO_INVALIDO");
  if (campo === "obs" && valor !== null && valor.length > OBS_MAX) return recusar(400, "PEDIDO_INVALIDO");

  const libs = await minhasLiberacoes(s.usuario.id);
  if (!libs) return recusar(403, "SEM_NIVEL");
  const l = libs.find((x) => x.processo_codigo === codigo);
  if (!l) return recusar(404, "NAO_LIBERADO");
  if (Date.now() - Date.parse(s.criadaEm) > FACE_ID_MIN * 60_000) return recusar(401, "CONFIRMAR");

  const umMinuto = new Date(Date.now() - 60_000).toISOString();
  const { count, error: eC } = await supabaseAdmin.from("mobile_alteracoes").select("id", { count: "exact", head: true })
    .eq("usuario_id", s.usuario.id).gte("criado_em", umMinuto);
  if (eC) return recusar(503, "INDISPONIVEL");
  if ((count ?? 0) >= 60) return recusar(429, "MUITAS_CONSULTAS");

  const itens = await itensDoSlot5();
  if (!itens) return recusar(503, "INDISPONIVEL");
  const item = itens.find((i) => i.id === itemId);
  if (!item) return recusar(400, "PEDIDO_INVALIDO");

  const { data: a, error: eA } = await supabaseAdmin.from("analises_mac")
    .select("itens, fontes, observacoes_por_item, atualizado_em").eq("id", l.analise_id).maybeSingle();
  if (eA || !a) return recusar(503, "INDISPONIVEL");
  const marcas = { ...((a.itens ?? {}) as Record<string, string>) };
  const fontes = { ...((a.fontes ?? {}) as Record<string, string>) };
  const obs = { ...((a.observacoes_por_item ?? {}) as Record<string, string>) };
  // Igual ao que o celular mostra: marca fora das três válidas aparece como "Falta marcar".
  const bruto = campo === "status" ? marcas[itemId] : obs[itemId];
  const atual = campo === "status" ? ((STATUS_VALIDOS as readonly string[]).includes(bruto) ? bruto : null) : (typeof bruto === "string" && bruto) || null;
  if (atual !== antes) return responder({ ok: false, erro: "CONFLITO", atual }, 409);
  if (atual === valor) return responder({ ok: true, valor });

  const fonteAntes = fontes[itemId] ?? null;
  if (campo === "status") {
    if (valor === null) { delete marcas[itemId]; delete fontes[itemId]; }
    else { marcas[itemId] = valor; fontes[itemId] = `Celular — ${s.usuario.nome}`; }
  } else if (valor === null) delete obs[itemId];
  else obs[itemId] = valor;

  let q = supabaseAdmin.from("analises_mac").update({
    ...(campo === "status" ? { itens: marcas, fontes } : { observacoes_por_item: obs }),
    atualizado_em: new Date().toISOString(),
  }).eq("id", l.analise_id).is("numero_despacho", null).is("numero_parecer", null).is("excluido_em", null);
  q = a.atualizado_em === null ? q.is("atualizado_em", null) : q.eq("atualizado_em", a.atualizado_em);
  const { data: gravou, error: eU } = await q.select("id");
  if (eU) return recusar(503, "INDISPONIVEL");
  if (!gravou?.length) return responder({ ok: false, erro: "TENTE_DE_NOVO" }, 409);

  await supabaseAdmin.from("mobile_alteracoes").insert({
    liberacao_id: l.id, analise_id: l.analise_id, processo_codigo: codigo, item_id: itemId, campo,
    antes, depois: valor, fonte_antes: campo === "status" ? fonteAntes : null, usuario_id: s.usuario.id, aparelho_id: s.aparelhoId,
  });
  if (campo === "status") {
    await supabaseAdmin.from("mac_historico").insert({
      analise_id: l.analise_id, processo_codigo: codigo, tipo_processo: "slot_05",
      analista_id: s.usuario.id, analista_nome: s.usuario.nome, analista_gerencia: s.usuario.gerencia,
      checklist_item_id: itemId, aba: item.grupo, item_texto: item.texto,
      status_anterior: antes, status_novo: valor ?? "limpo",
    });
  }
  await registrarMap(s.usuario, "MOBILE_ITEM_ALTERADO", { analise_id: l.analise_id, item_id: itemId, campo, antes, depois: campo === "obs" ? (valor ? "(texto)" : null) : valor }, codigo);
  return responder({ ok: true, valor });
}
