import { pendentesSei } from "@/lib/mdpEnviadoSei";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { autenticar, verificarOwnership } from "@/lib/auth";
import { exigirUsuarioAtivo } from "@/lib/autorizacao";
import { lerCondicoesParaPilha } from "@/lib/urbi/condicoesProcesso";
import { triar, type EntradaVigia, type LinhaRetrabalho } from "@/lib/bdi/vigia";
import { liberacoesValidas } from "@/lib/mobile/liberacoes";
import { situacaoGeral, situacaoLip, lipFinalizadoValeComoCompleto, situacaoMac, estaFinalizado, diasDesdeFinalizacao, descontarCampoFantasmaSlot5, type ResumoCamposLip, type TagProcesso, type UltimaPassadaMac } from "@/lib/bdi/situacao";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// Sentinela usada para forcar lista vazia quando a gerencia nao possui
// analistas cadastrados (evita 'in' com array vazio retornar resultados
// indesejados pelo driver). UUID nulo nao colidirá com nenhum id real.
/** Teto da lista. Antes cortava em 200 sem avisar; agora a resposta diz `cortado: true`. */
const LIMITE_PILHA = 200; // mesmo teto de antes — subir pesa no banco (lição do Radar)

const SENTINELA_ID_VAZIO = "00000000-0000-0000-0000-000000000000";

export async function GET(req: NextRequest) {
  try {
    // Sessão validada no Auth + cadastro ATIVO (C1, 21/10/2026): conta desativada com sessão
    // antiga deixa de ver a Pilha na hora. A gerência segue a regra de lib/auth.ts: a do perfil
    // de gerente, senão a de lotação.
    const barreira = await exigirUsuarioAtivo(req);
    if (!barreira.ok) return barreira.resposta;
    const eu = barreira.usuario;
    const userId = eu.id;
    const irrestrito = eu.irrestrito;
    const perfis = eu.perfis;
    const gerencia = eu.gerenciaDoPerfil ?? eu.gerencia;

    const { searchParams } = new URL(req.url);
    const busca = searchParams.get("busca") || "";
    const tipo = searchParams.get("tipo") || "";
    const analista = searchParams.get("analista") || "";
    // "situacao" substitui o antigo filtro por processos.status (02/09/2026):
    // essa coluna tem um único valor no banco inteiro ('CADASTRADO'), então
    // filtrar por ela nunca separou nada — ver lib/bdi/situacao.ts.
    const situacaoFiltro = searchParams.get("situacao") || "";

    let query = supabase
      .from("processos")
      .select("id, codigo, numero_sei, tipo_processo, assunto_id, status, criado_em, atualizado_em, dados, analista_id, tags, lip_incompleto, lip_finalizado, porte, area_construida")
      // Lixeira: o que foi excluído some da lista, mas continua no banco
      // e aparece em /admin/lixeira, de onde pode voltar.
      .is("excluido_em", null)
      .order("atualizado_em", { ascending: false })
      .limit(LIMITE_PILHA + 1);

    // A busca por interessado e numero de despacho depende de campos dentro
    // de jsonb (dados.proprietario / tags[].numero_despacho), que o filtro
    // .ilike do PostgREST nao alcança de forma confiável em arrays. Como o
    // volume de processos é pequeno, filtramos em memória após a query.
    const buscaLimpa = busca.replace(/[,()*]/g, " ").trim().toLowerCase();
    if (tipo) query = query.eq("tipo_processo", tipo);

    // Visibilidade de processos (briefing Cowork — item 2):
    // - Admin / Diretora / Diretor       → todos (perfis irrestritos)
    // - Gerência GERECCO/MP/GP                → processos dos analistas da sua gerência
    // - Analista com gerencia != null    → apenas os próprios (atribuídos)
    // - Analista com gerencia = null     → apenas os próprios (atribuídos)
    //   (antes via todos os processos — bug fixado conforme briefing:
    //   "Analistas só devem ver processos atribuídos a eles.")
    const ehGerenteDeGerencia = perfis.some((p) => p && p.startsWith("Gerência "));

    if (irrestrito) {
      // Admin/Diretora podem usar o filtro opcional ?analista
      if (analista) query = query.eq("analista_id", analista);
    } else if (ehGerenteDeGerencia && gerencia) {
      // Coleta ids dos analistas da mesma gerencia
      const { data: ids } = await supabase
        .from("usuarios")
        .select("id")
        .eq("gerencia", gerencia);
      const idList = (ids ?? []).map((u) => u.id);
      if (analista) {
        // Intersecciona com o filtro vindo do cliente: so passa se o analista
        // pedido pertencer a essa gerencia.
        query = query.eq("analista_id", idList.includes(analista) ? analista : SENTINELA_ID_VAZIO);
      } else if (idList.length > 0) {
        query = query.in("analista_id", idList);
      } else {
        query = query.eq("analista_id", SENTINELA_ID_VAZIO);
      }
    } else {
      // Qualquer outro perfil (Analista com ou sem gerência, ou perfis
      // não-gerenciais): vê apenas os processos atribuídos a si. Qualquer
      // ?analista vindo do cliente é ignorado.
      query = query.eq("analista_id", userId);
    }

    const { data, error } = await query;
    if (error) return NextResponse.json({ ok: false, erro: error.message }, { status: 500 });

    const cortado = (data ?? []).length > LIMITE_PILHA;
    let resultado = (data ?? []).slice(0, LIMITE_PILHA);
    if (buscaLimpa) {
      const palavrasBusca = buscaLimpa.split(/\s+/).filter(Boolean);
      resultado = resultado.filter((p: any) => {
        const codigo = (p.codigo || "").toLowerCase();
        const numeroSei = (p.numero_sei || "").toLowerCase();
        const interessado = (p.dados?.proprietario?.valor || "").toLowerCase();
        const processoFisico = String(p.dados?.processoFisico?.valor || "").toLowerCase();
        const tags = Array.isArray(p.tags) ? p.tags : [];
        const despachos = tags.map((t: any) => (t.numero_despacho || "").toLowerCase()).join(" ");
        // Cada palavra digitada precisa aparecer em algum campo (em qualquer
        // ordem): "maria cristina araujo" acha "MARIA CRISTINA DE ARAUJO".
        const alvo = [codigo, numeroSei, interessado, processoFisico, despachos].join(" | ");
        return palavrasBusca.every((w) => alvo.includes(w));
      });
    }

    // Classificação do vigia (lib/bdi/vigia.ts), a mesma usada em /api/bdi/vigia
    // (um processo por vez): aqui roda para a lista inteira já visível, numa
    // única consulta extra a vw_bdi_retrabalho — é contagem agregada, sem
    // recorte de perfil, então busca sem restrição de analista/gerência.
    const codigos = resultado.map((p: any) => p.codigo).filter(Boolean);
    const retrabalhoPorCodigo = new Map<string, LinhaRetrabalho>();
    if (codigos.length > 0) {
      const { data: linhasRetrabalho } = await supabase
        .from("vw_bdi_retrabalho")
        .select("processo_codigo, trocas_totais, virou_nao_conforme")
        .in("processo_codigo", codigos);
      for (const linha of linhasRetrabalho ?? []) {
        retrabalhoPorCodigo.set((linha as any).processo_codigo, linha as LinhaRetrabalho);
      }
    }

    // Situação geral (lib/bdi/situacao.ts) — substitui o antigo processos.status
    // morto. Duas consultas extras, mesma trave de "sem recorte de perfil"
    // do bloco de retrabalho acima: vw_bdi_campos_criticos (preenchimento
    // real do LIP) e analises_mac (passada mais recente + status), pelos
    // mesmos códigos já autorizados pela query principal.
    const camposPorCodigo = new Map<string, ResumoCamposLip>();
    const ultimaPassadaPorCodigo = new Map<string, UltimaPassadaMac>();
    if (codigos.length > 0) {
      const [{ data: linhasCampos }, { data: linhasAnalises }] = await Promise.all([
        supabase
          .from("vw_bdi_campos_criticos")
          .select("codigo, campos_vazios, campos_em_x, campos_totais")
          .in("codigo", codigos),
        supabase
          .from("analises_mac")
          .select("processo_codigo, numero_analise, status, numero_despacho, numero_parecer, mac_carregado")
          .in("processo_codigo", codigos)
          .is("excluido_em", null),
      ]);
      for (const linha of linhasCampos ?? []) {
        const l = linha as any;
        camposPorCodigo.set(l.codigo, {
          campos_vazios: Number(l.campos_vazios) || 0,
          campos_em_x: Number(l.campos_em_x) || 0,
          campos_totais: Number(l.campos_totais) || 0,
        });
      }
      // A view não agrega por processo — reduz aqui pra achar a passada de
      // maior numero_analise de cada um (a "atual").
      //
      // 08/09/2026, pedido do Fábio: "MAC só inicia importando PDF ou copiando a análise
      // anterior — sem isso, MAC não iniciado". Uma análise sem `mac_carregado` E sem
      // despacho/parecer é uma casca vazia (linha criada por autosave, nunca alimentada de
      // verdade) — não conta como "a passada atual" pra classificação. Se ela tiver número
      // maior que uma análise real anterior, a real anterior é que continua valendo.
      for (const linha of linhasAnalises ?? []) {
        const l = linha as any;
        const carregada = l.mac_carregado === true || !!l.numero_despacho || !!l.numero_parecer;
        if (!carregada) continue;
        const atual = ultimaPassadaPorCodigo.get(l.processo_codigo);
        if (!atual || Number(l.numero_analise) > atual.numero_analise) {
          ultimaPassadaPorCodigo.set(l.processo_codigo, {
            numero_analise: Number(l.numero_analise) || 0,
            status: l.status,
            numero_despacho: l.numero_despacho ?? null,
            numero_parecer: l.numero_parecer ?? null,
          });
        }
      }
    }

    // Dias aguardando retorno do interessado, pro badge da Pilha (Camada 6 da arquitetura
    // mestra do URBI, 05/09/2026). Só "ainda aguardando" é fato real de espera — mesma regra já
    // usada em lib/urbi/montarDossie.ts: "retornou" e "base insuficiente" nunca viram contagem
    // de dias. Se por algum motivo mais de um despacho da mesma passada aparecer aqui, fica o
    // de mais dias (o mais antigo em aberto, nunca o mais otimista).
    const diasAguardandoPorCodigo = new Map<string, number>();
    if (codigos.length > 0) {
      const { data: linhasRetorno } = await supabase
        .from("vw_bdi_aguardando_retorno")
        .select("processo_codigo, dias_aguardando_retorno, situacao")
        .in("processo_codigo", codigos)
        .eq("situacao", "ainda aguardando");
      for (const linha of linhasRetorno ?? []) {
        const l = linha as any;
        const dias = Number(l.dias_aguardando_retorno);
        if (!Number.isFinite(dias)) continue;
        const atual = diasAguardandoPorCodigo.get(l.processo_codigo);
        if (atual === undefined || dias > atual) diasAguardandoPorCodigo.set(l.processo_codigo, dias);
      }
    }

    /**
     * Quais documentos deste processo EXISTEM no MDP (08/09/2026, pedido do Fábio: "ao clicar nos
     * despachos e pareceres deve se abrir o MDP do documento CASO ELE EXISTA"). Guarda só o número
     * — é o que a tag da Pilha tem em mãos pra decidir se vira link ou não. Sem isso a tag levaria
     * o analista pra uma tela vazia, que é pior do que não levar a lugar nenhum.
     */
    // "Enviou no SEI?": códigos com despacho/parecer emitido e não confirmado (Slots 2-5).
    const naoEnviadoSei = new Set((await pendentesSei(codigos)).map((x) => x.processo_codigo));
    const documentosMdpPorCodigo = new Map<string, string[]>();
    if (codigos.length > 0) {
      const { data: linhasMdp } = await supabase
        .from("mdp_registros")
        .select("processo_codigo, numero")
        .in("processo_codigo", codigos)
        .not("numero", "is", null);
      for (const linha of linhasMdp ?? []) {
        const l = linha as any;
        const numero = String(l.numero ?? "").trim();
        if (!numero) continue;
        const lista = documentosMdpPorCodigo.get(l.processo_codigo) ?? [];
        if (!lista.includes(numero)) lista.push(numero);
        documentosMdpPorCodigo.set(l.processo_codigo, lista);
      }
    }

    /**
     * Esforço/pendências do Radar (Fase 2 do plano Assessor Ativo, 07/09/2026): nenhum cálculo
     * novo, a mesma fonte que já alimenta as perguntas da Pilha no chat
     * (lib/urbi/perguntasPilha.ts) e o relatório do Motor de Produção. Processo nunca visitado
     * não tem retrato — mostra "ainda não avaliado", nunca um esforço inventado.
     *
     * Lê `vw_urbi_radar_vigente` (uma linha por processo, já com os campos escalares prontos), e
     * não mais a tabela crua. Duas razões, das duas vezes que isto quebrou em 22/09/2026:
     *
     *   1. Ordenar por `versao` NÃO dá o retrato mais recente. Um laço no Radar criava "versão 1"
     *      repetidamente (39.829 linhas de versão 1 para 89 processos), então as versões ALTAS
     *      eram as ANTIGAS: a Pilha exibia esforço/pendências defasados em dias. A view ordena
     *      por `criado_em`, que é o sinal de recência de verdade.
     *   2. Trazer todas as linhas e escolher a primeira de cada processo no JavaScript esbarra no
     *      teto de linhas do PostgREST (~1000) em silêncio — processo fora do teto simplesmente
     *      some do mapa. A view devolve uma linha por processo, então não há o que truncar.
     *
     * Ver docs/URBIS_RADAR_DESLIGADO_22SET.md.
     */
    const radarPorCodigo = new Map<string, {
      esforco: string | null; pendencias: number | null;
      temAcaoBloqueante: boolean; semPendenciasMotor: boolean;
      /** Texto e motivo da ação tier 1, quando houver — ver comentário em `acaoTexto` abaixo. */
      acaoTexto: string | null; acaoMotivo: string | null;
    }>();
    if (codigos.length > 0) {
      const { data: linhasRadar } = await supabase
        .from("vw_urbi_radar_vigente")
        .select("processo_codigo, pendencias_mac, esforco, acao_tier, acao_texto, acao_motivo, acoes_total")
        .in("processo_codigo", codigos);
      for (const linha of linhasRadar ?? []) {
        const l = linha as any;
        radarPorCodigo.set(l.processo_codigo, {
          esforco: l.esforco ?? null,
          pendencias: typeof l.pendencias_mac === "number" ? l.pendencias_mac : null,
          // Fase 6 (Briefing do dia): tier 1 do Motor de Produção = pendência que impede
          // emissão/continuidade (item não conforme do MAC) — mesma prioridade fixa de
          // lib/urbi/motorProducao.ts, nunca recalculada aqui.
          temAcaoBloqueante: l.acao_tier === 1,
          semPendenciasMotor: l.acoes_total === 0,
          /**
           * O QUE é a ação e POR QUÊ — 08/09/2026, pedido do Fábio: "o certo seria ele explicar
           * por que tem ação bloqueante, qual ação é essa e por que tá pronto pra despachar".
           * Número sozinho não ajuda a decidir nada. Os dois campos já existiam dentro do
           * retrato do Radar (`alertas.acoes[].texto/motivo`, escritos por
           * lib/urbi/motorProducao.ts) — só não eram devolvidos. Nada recalculado aqui.
           */
          acaoTexto: l.acao_tier === 1 ? (l.acao_texto ?? null) : null,
          acaoMotivo: l.acao_tier === 1 ? (l.acao_motivo ?? null) : null,
        });
      }
    }

    // Condições bloqueantes do URBI (18/11/2026) — só LÊ o retrato gravado ao abrir LIP/MAC.
    const condicoesPorCodigo = await lerCondicoesParaPilha(codigos);

    resultado = resultado.map((p: any) => {
      const entrada: EntradaVigia = {
        processo: {
          codigo: p.codigo,
          tipo_processo: p.tipo_processo,
          area_construida: p.area_construida,
          dados: p.dados,
          tags: p.tags,
        },
        retrabalho: retrabalhoPorCodigo.get(p.codigo) ?? { trocas_totais: 0, virou_nao_conforme: 0 },
      };
      const tags: TagProcesso[] = Array.isArray(p.tags) ? p.tags.filter((t: any) => t && typeof t === "object") : [];
      const campos = descontarCampoFantasmaSlot5(camposPorCodigo.get(p.codigo) ?? null, p.tipo_processo, p.dados);
      const ultimaPassada = ultimaPassadaPorCodigo.get(p.codigo) ?? null;
      // As 3 situações (lib/bdi/situacao.ts) — LIP e MAC separadas, mais a
      // geral (que já é composta das duas). Mesma lógica, sem recalcular
      // nada: situacaoGeral() por dentro já chama situacaoMac(), mas o card
      // da Pilha quer ver LIP e MAC lado a lado, não só o resumo.
      const sitGeral = situacaoGeral(campos, ultimaPassada, tags, p.lip_incompleto === true);
      const sitMac = situacaoMac(ultimaPassada, tags);
      const sitLip = situacaoLip(campos, p.lip_incompleto === true, sitMac.classe === "Arquivado/indeferido",
        lipFinalizadoValeComoCompleto(p.tipo_processo, p.lip_finalizado));
      return {
        ...p,
        triagem: triar(entrada).classe,
        situacao_geral: sitGeral.classe, situacao_motivo: sitGeral.motivo,
        situacao_lip: sitLip.classe, situacao_lip_motivo: sitLip.motivo,
        situacao_mac: sitMac.classe, situacao_mac_motivo: sitMac.motivo,
        // Carimbo "Finalizado" (10/09/2026) — laudo emitido ou indeferido/arquivado há mais de 15
        // dias. Some dos filtros padrão da Pilha (lib/urbi/navegacao.ts); só aparece com o filtro
        // "mostrarFinalizados" ligado. Não substitui situacao_geral/situacao_mac.
        finalizado: estaFinalizado(sitMac, tags),
        dias_desde_finalizacao: diasDesdeFinalizacao(sitMac, tags),
        // Só populado quando a própria classificação MAC já é "Aguardando retorno" — nunca
        // um número solto sem a situação que o justifica.
        dias_aguardando_retorno: sitMac.classe === "Aguardando retorno do interessado"
          ? diasAguardandoPorCodigo.get(p.codigo) ?? null
          : null,
        esforco_provavel: radarPorCodigo.get(p.codigo)?.esforco ?? null,
        pendencias_radar: radarPorCodigo.get(p.codigo)?.pendencias ?? null,
        tem_acao_bloqueante: radarPorCodigo.get(p.codigo)?.temAcaoBloqueante ?? false,
        /**
         * "Pronto pra despachar" só faz sentido pra análise ABERTA — achado ao vivo em
         * 08/09/2026 (Fábio): processos já indeferidos ou com laudo emitido apareciam nesse
         * filtro, porque o retrato do Radar só olha se sobrou pendência no checklist, não se já
         * saiu documento. "Zero pendência" num processo já concluído não é "pronto pra
         * despachar" — é "já despachado". Só conta quando `situacaoMac` ainda está "Em análise"
         * (nenhum despacho/parecer/laudo commitado pra passada atual).
         */
        sem_pendencias_motor: sitMac.classe === "Em análise" && (radarPorCodigo.get(p.codigo)?.semPendenciasMotor ?? false),
        acao_bloqueante_texto: radarPorCodigo.get(p.codigo)?.acaoTexto ?? null,
        acao_bloqueante_motivo: radarPorCodigo.get(p.codigo)?.acaoMotivo ?? null,
        /** Números de documento deste processo que existem no MDP — a tag da Pilha só vira link
         *  pro MDP quando o número dela está aqui. */
        documentos_mdp: documentosMdpPorCodigo.get(p.codigo) ?? [],
        nao_enviado_sei: naoEnviadoSei.has(p.codigo),
        condicoes_urbi: condicoesPorCodigo.get(p.codigo) ?? [],
      };
    });

    if (situacaoFiltro) {
      resultado = resultado.filter((p: any) => p.situacao_geral === situacaoFiltro);
    }

    // Nome do analista de cada processo (C1, 21/10/2026). A Pilha lia a lista inteira de usuários
    // de /api/admin/usuarios só para isso. Agora o nome sai daqui, e só dos analistas dos processos
    // que este usuário já tem direito de ver — inclusive de quem foi desativado, com a marca
    // `analista_ativo: false`, para o processo antigo não ficar com "—".
    const idsAnalistas = Array.from(new Set(resultado.map((p) => p.analista_id).filter(Boolean))) as string[];
    const nomePorId = new Map<string, { nome: string; ativo: boolean }>();
    if (idsAnalistas.length > 0) {
      const { data: analistas } = await supabase
        .from("usuarios")
        .select("id, nome, status")
        .in("id", idsAnalistas);
      for (const a of (analistas ?? []) as { id: string; nome: string; status: string }[]) {
        nomePorId.set(a.id, { nome: a.nome, ativo: a.status === "Ativo" });
      }
    }
    // Selo "no celular" (URBIS Mobile, Fase E, 23/12/2026): processo liberado para análise no celular.
    // Sem liberação nenhuma custa uma consulta pequena; falha do Mobile nunca derruba a Pilha.
    const noCelular = await liberacoesValidas(resultado.map((p) => p.codigo)).catch(() => new Map());
    resultado = resultado.map((p) => ({
      ...p,
      analista_nome: p.analista_id ? nomePorId.get(p.analista_id)?.nome ?? null : null,
      analista_ativo: p.analista_id ? nomePorId.get(p.analista_id)?.ativo ?? null : null,
      no_celular: noCelular.has(p.codigo) ? { vence_em: noCelular.get(p.codigo)!.vence_em } : null,
    }));

    return NextResponse.json({ ok: true, data: resultado, cortado, limite: LIMITE_PILHA });
  } catch (e: any) {
    return NextResponse.json({ ok: false, erro: e.message }, { status: 500 });
  }
}

/**
 * PUT /api/processos — marcações da ficha que a tela do processo grava direto: `lip_incompleto`,
 * `lip_finalizado`, `laudo_campos_ocultos` (ProcessoClient.tsx).
 *
 * Até 21/10/2026 esta rota não tinha autenticação e também aceitava `analista_id` e `status`:
 * qualquer pessoa na internet reatribuía qualquer processo, contornando /api/processo/atribuir.
 * Nenhuma tela usava esses dois campos aqui. Agora (C1/P7):
 *   · sessão validada + cadastro ativo + origem do URBIS;
 *   · só quem enxerga o processo na Pilha pode marcá-lo (mesma regra do GET acima);
 *   · `analista_id` e `status` são RECUSADOS com 400 — atribuição só por /api/processo/atribuir.
 */
export async function PUT(req: NextRequest) {
  try {
    const barreira = await exigirUsuarioAtivo(req, { mutacao: true });
    if (!barreira.ok) return barreira.resposta;
    const eu = barreira.usuario;

    const body: unknown = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return NextResponse.json({ ok: false, erro: "Corpo inválido" }, { status: 400 });
    const { id, lip_incompleto, lip_finalizado, laudo_campos_ocultos, analista_id, status } = body as Record<string, unknown>;
    if (typeof id !== "string" || !id) return NextResponse.json({ ok: false, erro: "ID obrigatorio" }, { status: 400 });
    if (analista_id !== undefined || status !== undefined) {
      return NextResponse.json(
        { ok: false, erro: "Atribuição e status não são alterados por esta rota. Use a atribuição da Pilha." },
        { status: 400 },
      );
    }

    const { data: proc } = await supabase
      .from("processos").select("id, analista_id").eq("id", id).is("excluido_em", null).maybeSingle();
    if (!proc) return NextResponse.json({ ok: false, erro: "Processo não encontrado." }, { status: 404 });

    // Mesma visibilidade da Pilha (GET acima): irrestrito vê tudo; gerente, os processos dos
    // analistas lotados na gerência; demais, só os próprios. Processo sem analista: qualquer
    // usuário ativo (comportamento de hoje na tela do processo recém-cadastrado).
    const dono = (proc as { analista_id: string | null }).analista_id;
    let pode = eu.irrestrito || !dono || dono === eu.id;
    const gerenciaGerente = eu.perfis.some((p) => p && p.startsWith("Gerência ")) ? (eu.gerenciaDoPerfil ?? eu.gerencia) : null;
    if (!pode && gerenciaGerente) {
      const { data: analista } = await supabase.from("usuarios").select("gerencia").eq("id", dono).maybeSingle();
      pode = (analista as { gerencia: string | null } | null)?.gerencia === gerenciaGerente;
    }
    if (!pode) return NextResponse.json({ ok: false, erro: "Sem permissao para acessar este processo" }, { status: 403 });

    const atualizacao: Record<string, unknown> = { atualizado_em: new Date().toISOString() };
    if (lip_incompleto !== undefined) atualizacao.lip_incompleto = lip_incompleto === true;
    if (lip_finalizado !== undefined) {
      atualizacao.lip_finalizado = lip_finalizado === true;
      atualizacao.lip_finalizado_em = lip_finalizado === true ? new Date().toISOString() : null;
    }
    if (Array.isArray(laudo_campos_ocultos)) {
      atualizacao.laudo_campos_ocultos = laudo_campos_ocultos.filter((c: unknown) => typeof c === "string").slice(0, 500);
    }

    const { error } = await supabase.from("processos").update(atualizacao).eq("id", id);
    if (error) return NextResponse.json({ ok: false, erro: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ ok: false, erro: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    // Duas mudanças aqui, ambas por causa do mesmo susto: esta rota
    // apagava a linha do banco DE VEZ e SEM autenticação nenhuma — um
    // clique errado levava junto o LIP, o histórico e o vínculo com as
    // análises, sem registro de quem fez.
    const ctx = await autenticar(req);
    if (ctx instanceof NextResponse) return ctx;

    const { id, motivo } = await req.json();
    if (!id) return NextResponse.json({ ok: false, erro: "ID obrigatorio" }, { status: 400 });

    const { data: alvo } = await supabase
      .from("processos").select("id, analista_id, excluido_em").eq("id", id).maybeSingle();
    if (!alvo) return NextResponse.json({ ok: false, erro: "Processo não encontrado." }, { status: 404 });
    // Dono ou perfil irrestrito — mesma regra do salvar.
    const ownerErr = verificarOwnership(ctx, (alvo as any).analista_id);
    if (ownerErr) return ownerErr;

    const { error } = await supabase.from("processos").update({
      excluido_em: new Date().toISOString(),
      excluido_por: ctx.userId,
      excluido_motivo: typeof motivo === "string" ? motivo.slice(0, 300) : null,
    }).eq("id", id);
    if (error) return NextResponse.json({ ok: false, erro: error.message }, { status: 500 });

    await supabase.from("auditoria_log").insert({
      tabela: "processos", registro_id: id, operacao: "ENVIADO_PARA_LIXEIRA",
      dados_antes: null, dados_depois: { por: ctx.userId, motivo: motivo ?? null },
    });
    return NextResponse.json({ ok: true, lixeira: true });
  } catch (e: any) {
    return NextResponse.json({ ok: false, erro: e.message }, { status: 500 });
  }
}
