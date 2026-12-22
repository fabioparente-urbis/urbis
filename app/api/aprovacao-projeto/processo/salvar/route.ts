// ============================================================
// SLOT 5 — APROVAÇÃO DE PROJETO · rota PRÓPRIA do slot. CÓPIA POR LEITURA de app/api/processo/salvar/route.ts,
// 16/10/2026 (separação do Slot 5, molde da Etapa 2 em docs/URBIS_PLANO_SLOTS_3_4_PED.md —
// "5 programas independentes"). Diferenças: grava sempre como Slot 5 (a rota comum caía em "regularizacao" quando a tela não mandava o tipo); recalcula a outorga onerosa a cada save, como antes; saíram as dispensas do Slot 1 (caixa) e do Slot 2 (Aceite), que já davam vazio para o Slot 5. Satélites seguem COMUNS.
// ============================================================
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { autenticar, renovarCookieAuth, verificarOwnership } from "@/lib/auth";
import { extrairMetricasProcesso } from "@/lib/mrp";
import { recalcularOutorgaOnerosa } from "@/lib/mac-motor/slot5/outorgaOnerosa";
import { SLUG_APROVACAO_PROJETO } from "@/lib/aprovacaoProjeto/identidade";
import { modeloDoSlot5 } from "@/lib/mac-motor/slot5/modeloChecklist";
import { preservarForaDaFicha } from "@/lib/aprovacaoProjeto/preservarForaDaFicha";
import { sincronizarProfissionaisDoLip, precisaResincronizarProfissionais } from "@/lib/profissionais/sincronizar";

/**
 * Extrai data_protocolo de dados.data_protocolo.valor (campo do LIP,
 * preenchido manualmente pelo analista) para espelhar na coluna
 * estruturada processos.data_protocolo. Retorna null se ausente ou
 * inválido — nunca deriva de criado_em nem de outra fonte automática.
 */
function extrairDataProtocolo(dados: any): string | null {
  const bruto = dados?.data_protocolo?.valor ?? dados?.dataProtocolo?.valor;
  if (!bruto || typeof bruto !== "string") return null;
  const iso = bruto.trim();
  // Aceita "YYYY-MM-DD" (input type=date) ou "DD/MM/YYYY" (texto livre).
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/) ?? iso.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const [, a, b, c] = m;
  const dataFormatada = a.length === 4 ? `${a}-${b}-${c}` : `${c}-${b}-${a}`;
  return isNaN(Date.parse(dataFormatada)) ? null : dataFormatada;
}

function chavesComX(dados: any): string[] {
  return Object.keys(dados ?? {}).filter((k) => String(dados[k]?.valor ?? "").trim().toUpperCase() === "X");
}

async function marcarXNoMac(codigo: string, chaves: string[], usuarioId: string) {
  const modeloId = await modeloDoSlot5(); // a análise do Slot 5 não guarda modelo_id
  if (!modeloId) return;
  const { data: ligados, error } = await supabaseAdmin
    .from("mac_checklist_itens").select("id, chave_lip, grupo, texto, ref")
    .eq("modelo_id", modeloId).eq("ativo", true).in("chave_lip", chaves);
  if (error) throw new Error(error.message);
  if (!ligados?.length) return;

  // Só grava se ninguém gravou no meio (a tela do MAC pode estar aberta); senão relê e refaz.
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    const { data: a } = await supabaseAdmin
      .from("analises_mac").select("id, itens, fontes, status, numero_despacho, numero_parecer, atualizado_em")
      .eq("processo_codigo", codigo).eq("tipo_processo", SLUG_APROVACAO_PROJETO).is("excluido_em", null)
      .order("numero_analise", { ascending: false }).limit(1).maybeSingle();
    const analise = a as any;
    // Análise que já virou documento é histórico: não muda mais.
    if (!analise || analise.numero_despacho || analise.numero_parecer
      || ["deferido", "indeferido", "arquivado"].includes(analise.status)) return;

    const itens = { ...(analise.itens ?? {}) };
    const fontes = { ...(analise.fontes ?? {}) };
    const novos = (ligados as any[]).filter((it) => !itens[it.id] || itens[it.id] === "nao_respondido");
    if (!novos.length) return;
    for (const it of novos) { itens[it.id] = "nao_conforme"; fontes[it.id] = `X no LIP (${it.chave_lip})`; }

    let q = supabaseAdmin.from("analises_mac")
      .update({ itens, fontes, atualizado_em: new Date().toISOString() }).eq("id", analise.id);
    q = analise.atualizado_em ? q.eq("atualizado_em", analise.atualizado_em) : q.is("atualizado_em", null);
    const { data: gravadas, error: erroGravar } = await q.select("id");
    if (erroGravar) throw new Error(erroGravar.message);
    if (!gravadas?.length) continue;

    await supabaseAdmin.from("mac_historico").insert(novos.map((it) => ({
      analise_id: analise.id, processo_codigo: codigo, tipo_processo: SLUG_APROVACAO_PROJETO, analista_id: usuarioId,
      checklist_item_id: it.id, aba: it.grupo ?? null, item_texto: it.texto ?? null, referencia_legal: it.ref ?? null,
      status_anterior: null, status_novo: "nao_conforme",
    })));
    return;
  }
  throw new Error("a análise estava sendo gravada por outra tela");
}

export async function POST(req: NextRequest) {
  try {
    const auth = await autenticar(req);
    if (auth instanceof NextResponse) return auth;
    const usuarioId = auth.userId;

    const body = await req.json();
    const { id, dados: dadosRecebidos, camposAlterados } = body;
    // Rota do Slot 5: grava SEMPRE como Slot 5, qualquer que seja o `tipo` do corpo.
    void body.tipo;
    const tipoProcesso: string = SLUG_APROVACAO_PROJETO;
    // Recalcula outorgaOnerosa a cada save do LIP do Slot 5.
    const dados = dadosRecebidos !== undefined
      ? recalcularOutorgaOnerosa(dadosRecebidos)
      : dadosRecebidos;

    if (!id) {
      return NextResponse.json({ ok: false, erro: "ID obrigatorio" }, { status: 400 });
    }

    // Busca processo EXATAMENTE do par (codigo, tipo). Sem o tipo, REG e
    // ACEITE do mesmo SEI colidem.
    const { data: existente, error: erroBusca } = await supabaseAdmin
      .from("processos")
      .select("id, codigo, analista_id, tipo_processo, assunto_id, dados")
      .eq("codigo", id)
      .eq("tipo_processo", tipoProcesso)
      .limit(1).then(r => ({ data: r.data?.[0] ?? null, error: r.error }));

    if (erroBusca) {
      return NextResponse.json({ ok: false, erro: erroBusca.message }, { status: 500 });
    }

    // Resolve assunto_id a partir do slug (já é o valor canônico do banco).
    // ATENÇÃO: tem que ser o client ADMIN. `assuntos` tem RLS e, com a
    // chave anônima, esta consulta voltava `null` SEM erro — o processo
    // nascia com assunto_id nulo e a tela caía no fallback (Regularização).
    // Era a origem dos 36 processos órfãos que o backfill de 2026-07-24
    // teve que consertar depois.
    const { data: assuntoRow } = await supabaseAdmin
      .from("assuntos")
      .select("id")
      .eq("slug", tipoProcesso)
      .maybeSingle();
    const assuntoIdResolvido: string | null = assuntoRow?.id ?? null;

    let processoId: string | null = null;
    let acao = "inserido";

    if (existente?.id) {
      // UPDATE: so o analista dono (ou perfil irrestrito) pode salvar
      const ownerErr = verificarOwnership(auth, existente.analista_id);
      if (ownerErr) return ownerErr;

      processoId = existente.id;
      acao = "atualizado";
      const update: any = {
        codigo: id,
        status: "CADASTRADO",
        tipo_processo: tipoProcesso,
        edicao_autorizada: true,
        atualizado_em: new Date().toISOString(),
      };
      // Só sobrescreve `dados` quando o cliente envia (a Home cria o
      // processo só com tipo + id; o LIP envia depois com `dados`).
      // O que outras telas guardam em `dados` (vias) não é da ficha e não pode sumir.
      if (dados !== undefined) update.dados = preservarForaDaFicha(existente.dados, dados);
      // Espelha data_protocolo (preenchida manualmente no LIP) na coluna
      // estruturada. Só sobrescreve quando o analista de fato preencheu
      // um valor válido — nunca apaga um valor já gravado com um save
      // que não tocou nesse campo.
      const dataProtocoloExtraida = dados !== undefined ? extrairDataProtocolo(dados) : null;
      if (dataProtocoloExtraida) {
        update.data_protocolo = dataProtocoloExtraida;
        update.data_protocolo_origem = "analista_lip";
      }
      // Sessão 4: backfill de assunto_id. Não rebatiza processos que já
      // têm um assunto (proteção contra trocar assunto no meio do
      // caminho); apenas preenche quando ainda está NULL e o lookup
      // resolveu.
      if (!existente.assunto_id && assuntoIdResolvido) {
        update.assunto_id = assuntoIdResolvido;
      }

      // Espelha área e porte nas colunas estruturadas. A view do BDI
      // (vw_bdi_por_assunto) soma `processos.area_construida` e agrupa por
      // `processos.porte` — ambas nunca eram preenchidas por código algum,
      // então o painel mostrava área 0 e porte nulo. A área real vive em
      // dados.areaTotal.valor como texto PT-BR.
      if (dados !== undefined) {
        const m = extrairMetricasProcesso(dados);
        if (m.area > 0) {
          update.area_construida = m.area;
          update.porte = m.porte;
        }
      }

      const { error } = await supabaseAdmin
        .from("processos")
        .update(update)
        .eq("id", existente.id);

      if (error) {
        return NextResponse.json({ ok: false, erro: error.message }, { status: 500 });
      }
    } else {
      // INSERT: atribui o criador como analista responsavel.
      // Sem isso, o processo recem-criado nasceria com analista_id=null
      // e sumiria da lista do proprio criador (que e Analista, nao irrestrito).
      const dataProtocoloInicial = extrairDataProtocolo(dados ?? {});
      const { data, error } = await supabaseAdmin
        .from("processos")
        .insert([{
          codigo: id,
          dados: dados ?? {},
          status: "CADASTRADO",
          tipo_processo: tipoProcesso,
          edicao_autorizada: true,
          analista_id: usuarioId,
          // Sessão 4: grava o vínculo com o assunto. Pode ser NULL se o
          // slug não bater com nenhum registro em `assuntos` (não deveria
          // acontecer, mas não bloqueia o insert).
          assunto_id: assuntoIdResolvido,
          // Mesmas colunas espelhadas do caminho de UPDATE (ver comentário lá).
          ...(() => {
            const m = extrairMetricasProcesso(dados ?? {});
            return m.area > 0 ? { area_construida: m.area, porte: m.porte } : {};
          })(),
          ...(dataProtocoloInicial ? { data_protocolo: dataProtocoloInicial, data_protocolo_origem: "analista_lip" } : {}),
        }])
        .select();

      if (error) {
        return NextResponse.json({ ok: false, erro: error.message }, { status: 500 });
      }
      processoId = data?.[0]?.id ?? null;
    }

    if (processoId && camposAlterados && camposAlterados.length > 0) {
      await supabaseAdmin
        .from("processo_historico")
        .insert([{
          processo_id: processoId,
          usuario_id: usuarioId,
          acao: acao === "inserido" ? "Processo criado" : "Auto-save",
          detalhe: { campos: camposAlterados },
        }]);
    }

    // X no LIP = pendência do analista: o item do MAC ligado ao campo vira Não Conforme na análise ABERTA.
    // Nunca passa por cima de resposta existente. Só o X: campo em branco não é problema apontado.
    try {
      const chavesX = dados ? chavesComX(dados) : [];
      if (chavesX.length > 0) await marcarXNoMac(String(id), chavesX, usuarioId);
    } catch (erroX: any) {
      console.error("[aprovacao-projeto/salvar] X do LIP não chegou ao MAC:", erroX?.message);
    }

    // Sincronização ao vivo do módulo Profissionais (achado 08/09/2026: a tabela só tinha a
    // carga inicial de julho, nunca era atualizada por save nenhum — ver lib/profissionais/
    // sincronizar.ts). Só roda quando CAU/CREA/nome do RT de fato mudou desde o `dados` anterior
    // (evita bater no banco a cada autosave de campo que não tem nada a ver com isso). Nunca
    // aguarda nem deixa erro chegar na resposta — não é isso que define se o LIP foi salvo.
    if (processoId && dados && precisaResincronizarProfissionais(existente?.dados ?? null, dados)) {
      sincronizarProfissionaisDoLip(processoId, dados).catch((erroSyncProfissionais: any) => {
        console.error("[processo/salvar] falha ao sincronizar profissionais (RT):", erroSyncProfissionais?.message);
      });
    }

    return renovarCookieAuth(
      NextResponse.json({
        ok: true,
        acao,
        tipo: tipoProcesso,
      }),
      auth.userId,
    );
  } catch (e: any) {
    return NextResponse.json({ ok: false, erro: e?.message || "Erro interno" }, { status: 500 });
  }
}
