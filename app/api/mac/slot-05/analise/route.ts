/**
 * app/api/mac/slot-05/analise/route.ts — carga e gravação da análise do MAC no Slot 5.
 *
 * Isolada do Slot 1: não importa nada de app/api/analise-regularizacao nem de
 * app/api/analise-aceite-sei; sempre filtra por `tipo_processo = "slot_05"`, então uma chamada
 * daqui nunca alcança uma análise da Regularização/Aceite.
 *
 * Armazenamento é o mesmo `analises_mac` (mapa item_id → status em `itens`) — é a tabela do
 * módulo, não do Slot 1. `observacoes_por_item` (mapa item_id → texto) é a observação POR ITEM
 * do Slot 5 — mais granular que o `observacoes_por_aba` do Slot 1 (por grupo); mesma coluna
 * jsonb da tabela compartilhada, só que Slot 1 nunca lê/grava nela.
 */

import { NextRequest, NextResponse } from "next/server";
import { proximoNumeroComPuladas } from "@/lib/macAnalisesPuladas";
import { limiteAnalisesDoSlot } from "@/lib/macLimiteAnalises";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { resolverProcessoSlot5, usuarioDaRequisicao } from "@/lib/mac-motor/slot5/autorizacao";
import { ASSUNTO_ID_SLOT5, TIPO_PROCESSO_SLOT5 } from "@/lib/mac-motor/slot5/constantes";
import { mesclarAnalise, mesclarSemBase, normalizarEstado } from "@/lib/mac-motor/slot5/mesclarAnalise";
import { modeloDoSlot5 } from "@/lib/mac-motor/slot5/modeloChecklist";

export const runtime = "nodejs";

const TIPO = TIPO_PROCESSO_SLOT5;

export async function GET(req: NextRequest) {
  try {
    const usuario = await usuarioDaRequisicao(req);
    if (!usuario) return NextResponse.json({ ok: false, erro: "Sessão não encontrada" }, { status: 401 });

    const codigo = req.nextUrl.searchParams.get("codigo")?.trim();
    if (!codigo) return NextResponse.json({ ok: false, erro: "codigo obrigatório" }, { status: 400 });

    const resolucao = await resolverProcessoSlot5(usuario, codigo);
    if (!resolucao.ok) {
      return NextResponse.json({ ok: false, erro: resolucao.erro }, { status: resolucao.status });
    }

    const modeloId = await modeloDoSlot5();
    if (!modeloId) {
      return NextResponse.json({
        ok: false,
        erro: "nenhum modelo de checklist cadastrado para o Slot 5 (tipo_processo = slot_05)",
      }, { status: 404 });
    }

    // Flag "MAC não concluído". A coluna pode não existir ainda (migration pendente) —
    // nesse caso a tela simplesmente mostra o botão desmarcado.
    const { data: flag } = await supabaseAdmin
      .from("processos").select("mac_incompleto").eq("id", resolucao.processo.id).maybeSingle();

    const [{ data: analises }, { data: itensChecklist }] = await Promise.all([
      supabaseAdmin.from("analises_mac")
        .select("*").eq("processo_codigo", codigo).eq("tipo_processo", TIPO)
        .is("excluido_em", null).order("numero_analise", { ascending: false }),
      supabaseAdmin.from("mac_checklist_itens")
        .select("id, texto, grupo, ordem, ref")
        .eq("modelo_id", modeloId).eq("ativo", true).order("ordem").limit(2000),
    ]);

    const dados = (resolucao.processo.dados ?? {}) as Record<string, any>;

    return NextResponse.json({
      ok: true,
      processo: {
        codigo,
        proprietario: dados?.proprietario?.valor ?? null,
        bairro: dados?.bairro?.valor ?? null,
        logradouro: dados?.logradouro?.valor ?? null,
        areaTotal: dados?.areaTotal?.valor ?? null,
        numeroSei: dados?.processo?.valor ?? codigo,
      },
      // Campos do LIP em rascunho/vazios/"x" — alimentam a barra de pendências,
      // mesma leitura que a tela do Slot 1 faz sobre processos.dados.
      pendenciasLip: Object.entries(dados)
        .filter(([chave, campo]: [string, any]) =>
          chave !== "pag" && // campo só do Slot 1/2; no Slot 5 não existe na tela (MVO 50724)
          campo && typeof campo === "object" &&
          (!campo.valor || campo.status === "rascunho" || String(campo.valor).toLowerCase() === "x"))
        .map(([chave]) => chave),
      macIncompleto: (flag as any)?.mac_incompleto === true,
      modeloId,
      analises: analises ?? [],
      // Mesmo conteúdo com o nome que a fila offline (lib/offline/fila.ts) procura para avisar conflito.
      data: analises ?? [],
      itens: itensChecklist ?? [],
    });
  } catch (e: any) {
    return NextResponse.json({ ok: false, erro: e?.message || "erro interno" }, { status: 500 });
  }
}

/** Cria a análise N do processo (numeração própria do Slot 5, máximo 5). */
export async function POST(req: NextRequest) {
  try {
    const usuario = await usuarioDaRequisicao(req);
    if (!usuario) return NextResponse.json({ ok: false, erro: "Sessão não encontrada" }, { status: 401 });

    const { codigo, itens, fontes, observacoes, observacoes_por_item } = await req.json().catch(() => ({}));
    if (!codigo) return NextResponse.json({ ok: false, erro: "codigo obrigatório" }, { status: 400 });

    const resolucao = await resolverProcessoSlot5(usuario, codigo);
    if (!resolucao.ok) {
      return NextResponse.json({ ok: false, erro: resolucao.erro }, { status: resolucao.status });
    }

    /* Só as VIVAS contam para a numeração. Sem `is("excluido_em", null)`, um "Limpar MAC" — que
     * exclui logicamente todas — faria a próxima análise nascer como nº 4 num processo que voltou
     * a ter zero análises. */
    const { data: existentes } = await supabaseAdmin
      .from("analises_mac").select("numero_analise")
      .eq("processo_codigo", codigo).eq("tipo_processo", TIPO)
      .is("excluido_em", null)
      .order("numero_analise", { ascending: false }).limit(1);

    const maiorExistente = existentes?.length ? Number((existentes[0] as any).numero_analise) || 0 : 0;
    // Análise "pulada" no MAC (feita por outro analista ou no Excel) ocupa o número dela.
    const proximo = await proximoNumeroComPuladas(codigo, maiorExistente);
    // Limite configurável no admin (/admin/configuracoes, coluna "Análises" em Assuntos); padrão 5.
    const limiteAnalises = await limiteAnalisesDoSlot(TIPO);
    if (proximo > limiteAnalises) {
      return NextResponse.json({ ok: false, erro: `Limite de ${limiteAnalises} análises atingido. Processo deve ser indeferido.` }, { status: 400 });
    }

    const { data, error } = await supabaseAdmin.from("analises_mac").insert({
      processo_codigo: codigo,
      tipo_processo: TIPO,
      assunto_id: ASSUNTO_ID_SLOT5,
      analista_id: usuario.id,
      numero_analise: proximo,
      status: "em_andamento",
      itens: itens ?? {},
      fontes: fontes ?? {},
      aceites: {},
      observacoes: observacoes ?? "",
      observacoes_por_aba: {},
      observacoes_por_item: observacoes_por_item ?? {},
    }).select().maybeSingle();

    if (error) return NextResponse.json({ ok: false, erro: error.message }, { status: 500 });

    // Início da PASSAGEM atual (não do processo inteiro — ver a rota de conclusão, que fecha o
    // mesmo conceito do lado de saída). `processos.analise_iniciada_em` só marca a primeira vez
    // que o processo entrou em análise, igual ao Slot 1/2 (mesma coluna, mesma regra, reproduzida
    // por leitura — CLAUDE.md). O evento em auditoria_eventos, por outro lado, é por PASSAGEM: uma
    // retomada (proximo > 1) também gera o seu próprio ANALISE_INICIADA, com numero_analise no
    // detalhe. Servidor, aguardado — não é o registrar() client-side de outras telas, que engole
    // erro em silêncio.
    if (maiorExistente === 0) {
      const { error: erroInicio } = await supabaseAdmin
        .from("processos")
        .update({ analise_iniciada_em: new Date().toISOString() })
        .eq("codigo", codigo)
        .is("analise_iniciada_em", null);
      if (erroInicio) console.error("[slot-05/analise] processos.analise_iniciada_em falhou:", erroInicio.message);
    }

    const { error: erroEvento } = await supabaseAdmin.from("auditoria_eventos").insert({
      analista_id: usuario.id,
      analista_nome: "",
      modulo: "MAC",
      acao: "ANALISE_INICIADA",
      processo_codigo: codigo,
      assunto_id: ASSUNTO_ID_SLOT5,
      detalhe: { numero_analise: proximo, slot: TIPO },
      origem: "SISTEMA",
    });
    if (erroEvento) console.error("[slot-05/analise] evento ANALISE_INICIADA falhou:", erroEvento.message);

    return NextResponse.json({ ok: true, analise: data });
  } catch (e: any) {
    return NextResponse.json({ ok: false, erro: e?.message || "erro interno" }, { status: 500 });
  }
}

/**
 * Atualiza itens/fontes/observações de uma análise já existente do Slot 5.
 *
 * NÃO grava o mapa recebido por cima: junta com o que está no banco (ver mesclarAnalise.ts), para uma
 * tela desatualizada nunca apagar o que foi gravado por fora. `substituir: true` é só para os atos que
 * trocam a análise inteira de propósito (zerar, copiar a anterior).
 */
export async function PUT(req: NextRequest) {
  try {
    const usuario = await usuarioDaRequisicao(req);
    if (!usuario) return NextResponse.json({ ok: false, erro: "Sessão não encontrada" }, { status: 401 });

    const { id, itens, fontes, observacoes, observacoes_por_item, status, aceites, base, substituir } = await req.json().catch(() => ({}));
    if (!id) return NextResponse.json({ ok: false, erro: "id obrigatório" }, { status: 400 });

    // trava de escopo: só atualiza se a análise for mesmo do Slot 5
    const { data: alvo } = await supabaseAdmin.from("analises_mac")
      .select("id, processo_codigo, tipo_processo, excluido_em").eq("id", id).maybeSingle();
    if (!alvo || (alvo as any).tipo_processo !== TIPO) {
      return NextResponse.json({ ok: false, erro: "análise não é do Slot 5" }, { status: 403 });
    }

    if ((alvo as any).excluido_em) {
      return NextResponse.json({ ok: false, erro: "Esta análise foi apagada em outra tela. Aperte F5." }, { status: 409 });
    }

    const resolucao = await resolverProcessoSlot5(usuario, (alvo as any).processo_codigo);
    if (!resolucao.ok) {
      return NextResponse.json({ ok: false, erro: resolucao.erro }, { status: resolucao.status });
    }

    const temMapa = [itens, fontes, observacoes, observacoes_por_item].some((x) => x !== undefined);
    const recebido = {
      ...(itens !== undefined ? { itens } : {}),
      ...(fontes !== undefined ? { fontes } : {}),
      ...(observacoes !== undefined ? { observacoes } : {}),
      ...(observacoes_por_item !== undefined ? { observacoes_por_item } : {}),
    };

    // Lê, junta e grava SÓ se ninguém gravou no meio (`atualizado_em` é a trava); senão refaz a junção.
    let anteriores: Record<string, string> = {};
    let gravada: any = null;
    for (let tentativa = 0; tentativa < 5 && !gravada; tentativa++) {
      const { data: antes, error: erroLer } = await supabaseAdmin.from("analises_mac")
        .select("itens, fontes, observacoes, observacoes_por_item, aceites, atualizado_em").eq("id", id).maybeSingle();
      if (erroLer || !antes) {
        return NextResponse.json({ ok: false, erro: erroLer?.message ?? "análise não encontrada" }, { status: 500 });
      }
      const noBanco = normalizarEstado(antes);
      anteriores = noBanco.itens;
      const mapa = !temMapa ? {}
        : substituir === true ? recebido
        : base ? mesclarAnalise(noBanco, normalizarEstado({ ...normalizarEstado(base), ...recebido }), normalizarEstado(base))
        : mesclarSemBase(noBanco, recebido);
      const aceitesBanco = ((antes as any).aceites ?? {}) as Record<string, any>;
      const novosAceites = aceites === undefined ? undefined
        : substituir === true ? aceites
        : { ...aceitesBanco, ...aceites,
            ...(aceitesBanco.filtros || aceites?.filtros
              ? { filtros: { ...(aceitesBanco.filtros ?? {}), ...(aceites?.filtros ?? {}) } } : {}) };

      const lido = (antes as any).atualizado_em as string | null;
      let q = supabaseAdmin.from("analises_mac").update({
        ...mapa,
        ...(novosAceites !== undefined ? { aceites: novosAceites } : {}),
        ...(status !== undefined ? { status } : {}),
        atualizado_em: new Date().toISOString(),
      }).eq("id", id);
      q = lido === null ? q.is("atualizado_em", null) : q.eq("atualizado_em", lido);
      const { data: linhas, error } = await q.select("itens, fontes, observacoes, observacoes_por_item");
      if (error) return NextResponse.json({ ok: false, erro: error.message }, { status: 500 });
      gravada = linhas?.[0] ?? null;
    }
    if (!gravada) {
      return NextResponse.json({ ok: false, erro: "Outra tela está gravando esta análise. Tente de novo." }, { status: 409 });
    }
    const resultado = normalizarEstado(gravada);

    // Trilha de alterações — mesma tabela que a tela do Slot 1 alimenta, para o
    // histórico do item aparecer igual. Só registra o que MUDOU de status, já depois da junção.
    if (itens) {
      const finais = resultado.itens;
      // A união das duas chaves: um item DESMARCADO some do mapa novo, então comparar só as
      // chaves de `itens` deixava toda limpeza/desfazer fora da trilha — o histórico mostrava a
      // marcação aparecendo e nunca sumindo (regra do CLAUDE.md: nada some em silêncio).
      const alterados = [...new Set([...Object.keys(finais), ...Object.keys(anteriores)])]
        .filter((k) => (finais[k] ?? null) !== (anteriores[k] ?? null));

      if (alterados.length) {
        const modeloId = await modeloDoSlot5();
        // Quem ASSINA a mudança é quem está mexendo agora, não o dono da análise: a trilha
        // responde "quem alterou", e creditar outro analista falsifica a auditoria do MAP.
        const [{ data: checkItens }, { data: analista }, { data: proc }] = await Promise.all([
          modeloId
            ? supabaseAdmin.from("mac_checklist_itens").select("id, grupo, texto, ref").eq("modelo_id", modeloId)
            : Promise.resolve({ data: [] as any[] }),
          supabaseAdmin.from("usuarios").select("nome, gerencia").eq("id", usuario.id).maybeSingle(),
          supabaseAdmin.from("processos").select("dados").eq("codigo", (alvo as any).processo_codigo)
            .eq("tipo_processo", TIPO).maybeSingle(),
        ]);
        const d = ((proc as any)?.dados ?? {}) as Record<string, any>;
        const idx = new Map(((checkItens ?? []) as any[]).map((i: any) => [i.id, i]));

        await supabaseAdmin.from("mac_historico").insert(alterados.map((itemId) => {
          const it = idx.get(itemId) as any;
          return {
            analise_id: id,
            processo_codigo: (alvo as any).processo_codigo,
            tipo_processo: TIPO,
            area_total: d?.areaTotal?.valor ? Number(String(d.areaTotal.valor).replace(/\./g, "").replace(",", ".")) : null,
            analista_id: usuario.id,
            analista_nome: (analista as any)?.nome ?? null,
            analista_gerencia: (analista as any)?.gerencia ?? null,
            proprietario: d?.proprietario?.valor ?? null,
            autor_projeto: d?.nome_responsavel_arq?.valor ?? null,
            autor_levantamento: d?.nome_responsavel_eng?.valor ?? null,
            checklist_item_id: itemId,
            aba: it?.grupo ?? null,
            item_texto: it?.texto ?? null,
            referencia_legal: it?.ref ?? null,
            status_anterior: anteriores[itemId] ?? null,
            // Sem resposta nova = o item foi devolvido para pendente. "limpo" é o mesmo rótulo
            // que a rota de manutenção já usa, para o histórico falar uma língua só.
            status_novo: finais[itemId] ?? "limpo",
          };
        }));
      }
    }

    // A tela troca a memória dela por ISTO: é assim que uma aba velha se atualiza sozinha.
    return NextResponse.json({ ok: true, analise: { id, ...resultado } });
  } catch (e: any) {
    return NextResponse.json({ ok: false, erro: e?.message || "erro interno" }, { status: 500 });
  }
}
