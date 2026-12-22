/**
 * app/api/mac/slot-05/laudo/route.ts — gera o Laudo de Análise do Slot 5 (.xlsx), EXCLUSIVO do Slot 5.
 *
 * Devolve a planilha pronta para download. Todo o conteúdo sai do LIP (processos.dados) — o mesmo
 * cálculo que o Excel do Fábio faz hoje no Painel/Laudo5, reescrito em lib/mac-motor/slot5/laudoSlot5.ts.
 * A assinatura é o usuário logado (quem emite assina), como no despacho.
 *
 * NÃO consome número de faixa: o Laudo não é despacho nem parecer (manual do MAC, seção 8.3). O
 * que o LIP não tem sai vazio e volta em `X-Avisos` — nada é preenchido por chute.
 *
 * Isolada do Slot 1: não importa app/api/mac/gerar-laudo nem lib/geradores/gerarLaudo.ts.
 */

import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { resolverProcessoSlot5, usuarioDaRequisicao } from "@/lib/mac-motor/slot5/autorizacao";
import { ERRO_VIAS, viasForamVerificadas } from "@/lib/mac-motor/slot5/viasVerificadas";
import { gerarLaudoSlot5 } from "@/lib/geradores/gerarLaudoSlot5";
import { valorPainel } from "@/lib/mac-motor/slot5/laudoSlot5";
import { ASSUNTO_ID_SLOT5, TIPO_PROCESSO_SLOT5 } from "@/lib/mac-motor/slot5/constantes";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const usuario = await usuarioDaRequisicao(req);
    if (!usuario) return NextResponse.json({ ok: false, erro: "Sessão não encontrada" }, { status: 401 });

    const { codigo, analiseId } = await req.json().catch(() => ({}));
    if (!codigo) return NextResponse.json({ ok: false, erro: "codigo obrigatório" }, { status: 400 });

    const resolucao = await resolverProcessoSlot5(usuario, codigo);
    if (!resolucao.ok) return NextResponse.json({ ok: false, erro: resolucao.erro }, { status: resolucao.status });

    const dados = (resolucao.processo.dados ?? {}) as Record<string, { valor?: unknown }>;
    if (!Object.values(dados).some((v) => v?.valor)) {
      return NextResponse.json({
        ok: false, erro: "O LIP deste processo está vazio — leia a pasta no LIP antes de gerar o laudo.",
      }, { status: 400 });
    }

    const { data: analises } = await supabaseAdmin
      .from("analises_mac").select("id, aceites")
      .eq("processo_codigo", codigo).eq("tipo_processo", TIPO_PROCESSO_SLOT5)
      .is("excluido_em", null).order("numero_analise", { ascending: false }).limit(10);
    const daVez = (analises ?? []).find((a: any) => a.id === analiseId) ?? analises?.[0];
    if (daVez && !viasForamVerificadas((daVez as any).aceites, (dados as any).vias)) {
      return NextResponse.json({ ok: false, erro: ERRO_VIAS }, { status: 409 });
    }

    const { data: membro } = await supabaseAdmin
      .from("usuarios").select("nome, cargo").eq("id", usuario.id).maybeSingle();
    const assinatura = [(membro as any)?.nome || "—", (membro as any)?.cargo, "DIRAAP/SEFIC", "PREFEITURA DE GOIÂNIA"]
      .filter(Boolean).join("\n");

    const { buffer, avisos } = await gerarLaudoSlot5({ dados, assinatura });

    // Laudo emitido = LIP concluído (regra do Fábio, 25/09/2026, vale em qualquer slot). Mesmo
    // efeito do botão "Finalizar LIP"; idempotente, não sobrescreve a data de quem já finalizou.
    await supabaseAdmin
      .from("processos")
      .update({ lip_finalizado: true, lip_finalizado_em: new Date().toISOString() })
      .eq("codigo", codigo)
      .eq("tipo_processo", "slot_05")
      .or("lip_finalizado.is.null,lip_finalizado.eq.false");

    // MDP: o laudo é documento emitido e precisa constar no registro do que SAIU (regra dos satélites do
    // CLAUDE.md; achado no teste de 02/10/2026 — este slot nunca gravava). Falha silenciosa: o laudo não
    // quebra se o MDP estiver fora. Reemissão da mesma análise atualiza a linha, não duplica.
    try {
      const { data: ultima } = await supabaseAdmin
        .from("analises_mac").select("numero_analise")
        .eq("processo_codigo", codigo).eq("tipo_processo", TIPO_PROCESSO_SLOT5)
        .order("numero_analise", { ascending: false }).limit(1).maybeSingle();
      const { gravarRegistroMDPLaudo } = await import("@/lib/mdpGravar");
      const r = await gravarRegistroMDPLaudo({
        processo_codigo: codigo,
        assunto_id: ASSUNTO_ID_SLOT5,
        numero_analise: (ultima as any)?.numero_analise ?? null,
        interessado: valorPainel(dados, 10) ?? null,
        cookie_header: req.headers.get("cookie") ?? "",
      });
      if (!r.ok) console.warn("[MAC/slot-05/laudo] MDP não gravado:", r.motivo);
    } catch (e: any) {
      console.warn("[MAC/slot-05/laudo] falha ao gravar no MDP:", e?.message);
    }

    // Laudo emitido = projeto atende à acessibilidade (regra do Fábio, 02/10/2026). Grava só esse campo,
    // atômico (lip_gravar_campo — migration 2026_10_02); não reescreve a ficha. Se a função ainda não
    // existe no banco, o laudo sai igual (a célula já vai SIM) e o aviso fica no log.
    if ((dados as any).atendeAcessibilidade?.valor !== "SIM") {
      const { error: errCampo } = await supabaseAdmin.rpc("lip_gravar_campo", {
        p_codigo: codigo, p_tipo_processo: "slot_05", p_chave: "atendeAcessibilidade",
        p_valor: { valor: "SIM", origem: "urbis", fonte: "laudo emitido — atende à acessibilidade" },
      });
      if (errCampo) console.warn("[MAC/slot-05/laudo] atendeAcessibilidade não gravada no LIP:", errCampo.message);
    }

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="LAUDO_${codigo}.xlsx"`,
        // A tela mostra o que ficou para o analista completar/conferir na planilha.
        "X-Avisos": encodeURIComponent(JSON.stringify(avisos)),
        "X-Avisos-Total": String(avisos.length),
      },
    });
  } catch (e: any) {
    console.error("[MAC/slot-05/laudo]", e?.message);
    return NextResponse.json({ ok: false, erro: e?.message || "erro interno" }, { status: 500 });
  }
}
