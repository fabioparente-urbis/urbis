"use client";
import CaixaMarcoTemporal from "@/components/urbi/CaixaMarcoTemporal";
import { LIMITE_ANALISES_PADRAO } from "@/lib/macLimiteAnalisesSlots";
import { perfilDe } from "@/lib/numeracao";
import { filtrosDoAssunto, type FiltroMac } from "@/lib/macFiltros";
import { useAuditoria } from "@/hooks/useAuditoria";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { BotaoGerarLaudo } from "@/components/mac/BotaoGerarLaudo";
import { parseAreaBR } from "@/lib/mrp";
import { MOTIVO_IMOVEL_DUPLICADO } from "@/lib/urbi/indeferimentoImovelDuplicado";
import { avisoModeloArquivoGrande, LIMITE_BYTES_PLATAFORMA } from "@/lib/modeloGemini";
import { usePularAnalise } from "@/components/mac/usePularAnalise";
import ModalPularAnalise from "@/components/mac/ModalPularAnalise";
import TextoItem from "@/components/mac/TextoItem";
import ContraAnaliseRegularizacaoSei, { type DecisaoContraAnalise } from "@/components/regularizacao/ContraAnaliseRegularizacaoSei";

/** Contra-análise com o ChatGPT no Slot 1: DESLIGADA até o Fábio aprovar. Trocar para `true` libera
 * para todos. Desligada, só o Administrador vê, abrindo a página com `contra=1` no endereço. */
const CONTRA_GPT_LIBERADA = false;

type StatusItem = "conforme" | "nao_conforme" | "nao_aplica" | null;

/** Foto anexa ao parecer de indeferimento — legenda sugerida pela IA, sempre editável. */
type FotoAnexo = {
  id: string;
  dataUrl: string;
  tipo: "png" | "jpg";
  legenda: string;
  gerandoLegenda: boolean;
};


type Item = {
  id: string;
  grupo: string;
  texto: string;
  ref?: string;
  ordem: number;
  /** Item que, nao conforme, leva a indeferimento — nao e mera exigencia. */
  gera_indeferimento?: boolean;
};

type Modelo = {
  id: string;
  nome: string;
  tipo_processo: string | null;
  dono_id: string | null;
  assunto_id: string | null;
};

export default function MacPage() {
  const params = useParams();
  const router = useRouter();
  // Quantas análises este slot permite — configurável no admin (coluna "Análises" em Assuntos). A última
  // indefere, a penúltima avisa. Padrão 5 até a resposta chegar (comportamento de antes).
  const [limiteAnalises, setLimiteAnalises] = useState<number>(LIMITE_ANALISES_PADRAO);
  useEffect(() => {
    fetch("/api/mac/limite-analises", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => { const n = Number(j?.data?.["regularizacao"]); if (j?.ok && n >= 1) setLimiteAnalises(n); })
      .catch(() => {});
  }, []);
  const codigo = decodeURIComponent(params?.codigo as string ?? "");

  const [analises, setAnalises] = useState<any[]>([]);
  const [analiseAtual, setAnaliseAtual] = useState<any | null>(null);
  const [itens, setItens] = useState<Record<string, StatusItem>>({});
  const [fontes, setFontes] = useState<Record<string, "auto" | "p2" | "manual" | null>>({});
  const [aceites, setAceites] = useState<Record<string, boolean>>({});
  // Desfazer ações em lote (24/11/2026): guarda as 3 últimas fotos de itens/fontes/aceites tiradas
  // ANTES de cada ação em lote. Só vive na tela — não grava nada no banco por si só.
  const pilhaDesfazerRef = useRef<{ rotulo: string; itens: Record<string, StatusItem>; fontes: Record<string, "auto" | "p2" | "manual" | null>; aceites: Record<string, boolean> }[]>([]);
  const [qtdDesfazer, setQtdDesfazer] = useState(0);
  const [confirmandoVoltar, setConfirmandoVoltar] = useState(false);
  // Trocou de análise (1ª, 2ª, 3ª…): as fotos de outra análise não servem mais.
  useEffect(() => { pilhaDesfazerRef.current = []; setQtdDesfazer(0); setConfirmandoVoltar(false); }, [analiseAtual]);
  const [itensPendentesIA, setItensPendentesIA] = useState<any[]>([]);
  // Reemissão: gerar de novo o documento de uma análise já concluída,
  // mantendo o número que ela já tem e pegando o checklist como está
  // agora. Sem isto, "Gerar Despacho" numa análise concluída pedia um
  // número NOVO e queimava a numeração.
  const [reemitindo, setReemitindo] = useState(false);
  const [modalItensPendentesIA, setModalItensPendentesIA] = useState(false);
  const [analisandoP2, setAnalisandoP2] = useState(false);
  // LER PROCESSO e LER ARQUIVOS INDIVIDUAIS dividem a trava `analisandoP2`
  // (nunca rodam ao mesmo tempo), mas cada botão precisa saber SE É ELE quem
  // está rodando pra não mostrar "⏳ Analisando..." no botão errado.
  const [origemLeituraP3, setOrigemLeituraP3] = useState<"processo" | "individual" | null>(null);
  const [modalLimparAnalise, setModalLimparAnalise] = useState<number | null>(null);
  const [modalCopiarAnalise, setModalCopiarAnalise] = useState<number | null>(null);
  const [modalExportar, setModalExportar] = useState(false);
  const [modalImportar, setModalImportar] = useState(false);
  const [progressoP2, setProgressoP2] = useState(0);
  const progressoP2Ref = useRef<ReturnType<typeof setInterval> | null>(null);
  const [timerP2, setTimerP2] = useState(0);
  const timerP2Ref = useRef<ReturnType<typeof setInterval> | null>(null);
  // Botão "Parar leitura" do MAC (igual ao do LIP): cancela a chamada em voo; nada é aplicado nos itens.
  const abortP2Ref = useRef<AbortController | null>(null);
  const pararP2Ref = useRef(false);
  function novoAbortP2(): AbortSignal {
    pararP2Ref.current = false;
    abortP2Ref.current = new AbortController();
    return abortP2Ref.current.signal;
  }
  function pararLeituraMac() {
    pararP2Ref.current = true;
    abortP2Ref.current?.abort();
  }
  const inputP2Ref = useRef<HTMLInputElement>(null);
  // LER ARQUIVOS INDIVIDUAIS do MAC — mesma ideia do VCP do LIP: em vez de um
  // PDF único (que só cabe se o processo inteiro estiver compactado), o
  // analista escolhe os documentos já separados. Reaproveita analisandoP2/
  // progressoP2/timerP2 de propósito — os dois botões nunca rodam ao mesmo
  // tempo, então uma trava de "ocupado" só serve pros dois.
  const [modalP3Individual, setModalP3Individual] = useState(false);
  const [arquivosP3Individual, setArquivosP3Individual] = useState<File[]>([]);
  // "substituir" grava por cima do que a leitura devolver, mesmo item já
  // marcado; "sugerir" só preenche o que está em branco (mesma regra que o
  // botão único sempre seguiu). Escolha obrigatória quando já há item
  // marcado — mesmo mecanismo do VCP do LIP (ProcessoClient.tsx).
  const [modoP3Individual, setModoP3Individual] = useState<"substituir" | "sugerir" | null>(null);
  const inputP3IndividualRef = useRef<HTMLInputElement>(null);
  const carregandoHistoricoRef = useRef(false);
  // Trava de concorrência: impede dois POST simultâneos de análise nova
  // (corrida do autosave). Ver salvarSilencioso() e iniciarNovaAnalise().
  const criandoAnaliseRef = useRef(false);
  const [checklistItens, setChecklistItens] = useState<Item[]>([]);
  // Fase 9B (docs/UPGRADE_NA_LEITURA_DE_PDF_SLOT_1_E_2.md): quando a leitura combinada do LIP
  // (LER PROCESSO) já sugeriu o checklist deste processo, mostra um aviso pra aplicar em vez de
  // ler tudo de novo aqui. null = ainda não checou ou não há nada pendente.
  const [sugestaoLeituraUnica, setSugestaoLeituraUnica] = useState<{
    itens: Record<string, StatusItem>; fontes: Record<string, "p2">; documentos: any[]; incompatibilidades: string[];
  } | null>(null);
  const [aplicandoSugestaoLeituraUnica, setAplicandoSugestaoLeituraUnica] = useState(false);
  const [observacoes, setObservacoes] = useState("");
  const [observacoesPorAba, setObservacoesPorAba] = useState<Record<string, string>>({});
  const [carregando, setCarregando] = useState(true);
  const [dadosLip, setDadosLip] = useState<Record<string,any>>({});
  const [tagsProcesso, setTagsProcesso] = useState<any[]>([]);
  const [bannerCritico, setBannerCritico] = useState<string | null>(null);
  // chave do LIP -> rótulo de tela ("artCx" -> "DOC SEI — ART/RRT da Caixa de
  // Recarga"). Sem isso o banner de pendências mostrava a chave crua, que não
  // diz ao analista qual documento está faltando.
  const [rotulosLip, setRotulosLip] = useState<Record<string, string>>({});
  // Nome do documento em emissão, só para o texto do modal de pendências.
  const [rotuloEmissao, setRotuloEmissao] = useState("o documento");
  // O modal de pendências avisa, nunca proíbe. Guarda o `resolve` da promise
  // de quem pediu a emissão: "Emitir mesmo assim" resolve true e o fluxo segue
  // de onde parou; "Voltar e revisar" resolve false e o fluxo desiste.
  const resolverPendencias = useRef<((seguir: boolean) => void) | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [statusSalvo, setStatusSalvo] = useState<""|"pendente"|"salvando"|"salvo"|"erro">("");
  const [historicoAberto, setHistoricoAberto] = useState<number|null>(null);
  const [historicoMac, setHistoricoMac] = useState<{momento:string;total:number;abas:string[];analista:string;itens:{aba:string;texto:string;ref:string|null;de:string|null;para:string}[]}[]>([]);
  const [novaAnalise, setNovaAnalise] = useState(false);
  const { puladas, salvando: salvandoPulo, erro: erroPulo, pular: pularAnalise, desfazer: desfazerPulo, comPuladas, confirmarSaida: confirmarSaidaMac } = usePularAnalise(codigo);
  const [modalPulo, setModalPulo] = useState<number | null>(null);
  const abriuPuloSemDados = useRef(false);
  useEffect(() => {
    // Marca feita antes da regra (sem nº/data): pede os dados agora; sem resposta em 1 min, o pulo é desfeito.
    const p = puladas.find((x) => !x.data);
    if (p && !abriuPuloSemDados.current) { abriuPuloSemDados.current = true; setModalPulo(p.numero); }
  }, [puladas]);
  /**
   * "MAC só inicia importando PDF ou copiando análise anterior" — 08/09/2026, pedido do Fábio.
   * `true` só depois de LER PROCESSO/LER ARQUIVOS INDIVIDUAIS terminar com sucesso, ou de copiar
   * a análise anterior — nunca por edição manual solta de checklist. Monotônico: uma vez `true`
   * (nesta sessão ou já vindo do banco), o próximo save manda `mac_carregado: true`; nunca `false`.
   */
  const macCarregadoRef = useRef(false);
  // Número da análise iniciada mas ainda não gravada. Enquanto ela não
  // existe no banco, analiseAtual é null — sem isso nenhum botão 1..5
  // acende e o analista não vê em qual análise está.
  const [numeroAnaliseNova, setNumeroAnaliseNova] = useState<number | null>(null);
  const [toast, setToast] = useState("");
  const [abaAtual, setAbaAtual] = useState(0);
  const [gerandoDespacho, setGerandoDespacho] = useState(false);
  const [confirmarNaoRespondidos, setConfirmarNaoRespondidos] = useState(false);
  const [modalDespacho, setModalDespacho] = useState(false);
  const [modalDespachoInterno, setModalDespachoInterno] = useState(false);
  const [numDI, setNumDI] = useState("");
  const [numDIBloqueio, setNumDIBloqueio] = useState<string | null>(null);
  // Reemissão do Despacho Interno: só dentro de 15 min da emissão original
  // (checado no clique do botão contra o mdp_registros.criado_em), senão
  // pede número novo. Mesma ideia do "reemitindo" do despacho ao interessado,
  // que já reaproveita número sem consultar a série (ver prepararNumeracao).
  const [reemitindoDI, setReemitindoDI] = useState(false);
  const [dataDI, setDataDI] = useState(() => new Date().toLocaleDateString("pt-BR"));
  const [destinoDI, setDestinoDI] = useState("");
  const [destinoCustomDI, setDestinoCustomDI] = useState("");
  const [corpoDI, setCorpoDI] = useState("");
  const [gerandoDI, setGerandoDI] = useState(false);
  const [padroesDI, setPadroesDI] = useState<{ id: string; titulo: string; corpo: string; destinatario_padrao: string | null }[]>([]);
  const [padraoSelecionadoDI, setPadraoSelecionadoDI] = useState("");
  const [padroesExterno, setPadroesExterno] = useState<{ id: string; titulo: string; corpo: string }[]>([]);
  const [padraoSelecionadoExterno, setPadraoSelecionadoExterno] = useState("");
  const [modalPendenciasLip, setModalPendenciasLip] = useState(false);
  const [pendenciasLip, setPendenciasLip] = useState<string[]>([]);
  const [modalIndeferimento, setModalIndeferimento] = useState(false);
  const [motivosIndeferimento, setMotivosIndeferimento] = useState<string[]>([]);
  const [obsIndeferimento, setObsIndeferimento] = useState("");
  const [fotosIndeferimento, setFotosIndeferimento] = useState<FotoAnexo[]>([]);
  const [indeferimentoPendente, setIndeferimentoPendente] = useState<{motivos: string[], obs: string, fotos: FotoAnexo[]} | null>(null);
  const [indeferimentoParaReimprimir, setIndeferimentoParaReimprimir] = useState<{motivos: string[], obs: string, numeroParecer: string, data?: string, fotos: FotoAnexo[]} | null>(null);
  const [tipoDespacho, setTipoDespacho] = useState<"despacho" | "indeferimento" | "arquivamento">("despacho");
  const [numeroDespacho, setNumeroDespacho] = useState("");
  // Data de emissão do documento (editável no modal). Alimenta documento, tag e
  // MRP com a MESMA data — evita o descasamento de dia perto da meia-noite.
  const [dataEmissao, setDataEmissao] = useState(() => new Date().toLocaleDateString("pt-BR"));
  const [numeracaoBloqueio, setNumeracaoBloqueio] = useState<string | null>(null);
  // COND_180_DIAS (URBI, pedido do Fábio 08/09/2026): regra determinística e sem ambiguidade
  // ("se tiver 180 dias já não pode emitir nenhum documento") — trava de verdade, reaproveitando
  // o mesmo mecanismo de numeracaoBloqueio (ver prepararNumeracao). Desligada por padrão em
  // urbi_regras_bloqueio; null enquanto a regra não acender ou ainda não tiver sido lida.
  const [bloqueio180DiasMsg, setBloqueio180DiasMsg] = useState<string | null>(null);

  /**
   * Item apontado pelo URBI (`?item=<id>`) — 08/09/2026, Fábio: "pelo menos ele poderia me levar
   * até o lugar pra proceder a correção e deixar o local selecionado chamando atenção".
   * Concordar com a intervenção passa a ter consequência: a tela abre já rolada no item, com ele
   * destacado. O destaque some no primeiro clique — cumpriu o papel de apontar, não fica piscando
   * no caminho de quem já achou.
   *
   * Lê de `window.location.search` de propósito, e não de `useSearchParams`: aquele hook obriga
   * fronteira de Suspense no build (ver o comentário em app/processos/page.tsx), e não vale
   * reestruturar esta tela por um parâmetro opcional.
   */
  const [itemDestacado, setItemDestacado] = useState<string | null>(null);
  useEffect(() => {
    if (checklistItens.length === 0) return;
    const id = new URLSearchParams(window.location.search).get("item");
    if (!id) return;
    setItemDestacado(id);
    const rolar = setTimeout(() => {
      document.getElementById(`mac-item-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 300);
    const limpar = () => setItemDestacado(null);
    window.addEventListener("click", limpar, { once: true });
    return () => { clearTimeout(rolar); window.removeEventListener("click", limpar); };
  }, [checklistItens.length]);
  const [numeracaoCarregando, setNumeracaoCarregando] = useState(false);
  const [numeroRevisao, setNumeroRevisao] = useState<number>(1);
  const [historicoAnalises, setHistoricoAnalises] = useState("");
  // CAU/CREA do responsável técnico do projeto (item 3 Cowork).

  // Seleção de modelo
  const [modalModelo, setModalModelo] = useState(false);
  const [modelos, setModelos] = useState<Modelo[]>([]);
  const [modeloSelecionado, setModeloSelecionado] = useState<Modelo | null>(null);
  const [tipoProcesso, setTipoProcesso] = useState<string>("");

  /**
   * Execução do que o URBI propôs: quando o analista responde "Faz sentido" numa intervenção com
   * `acaoLocal`, o chat devolve este evento pra TELA fazer — só a tela tem os botões e o estado.
   * Hoje só exportação (leitura pura, não altera análise); qualquer ação que mude dado tem que
   * passar pelo aceite explícito do lugar onde ela mora, não por aqui.
   */
  useEffect(() => {
    function onAcao(e: Event) {
      const { acao } = (e as CustomEvent).detail || {};
      if (acao !== "exportar_backup") return;
      /**
       * Backup completo em dois arquivos — "ele pode exportar os dois simultaneamente pegando
       * todo o LIP e TODAS AS ANÁLISES DO MAC... tudo, 2 arquivos de Excel" (Fábio, 08/09/2026).
       * Usa as MESMAS rotas dos botões da tela (nada novo, nada paralelo que possa divergir):
       * `exportar-lip` e `exportar-mac?todas=true`. Um respiro entre os dois porque navegador
       * costuma engolir o segundo download disparado no mesmo instante.
       */
      window.open(`/api/regularizacao-sei/processo/exportar-lip?codigo=${encodeURIComponent(codigo)}&tipo=${tipoProcesso || "regularizacao"}`, "_blank");
      setTimeout(() => {
        window.open(`/api/regularizacao-sei/mac/exportar-mac?todas=true&codigo=${encodeURIComponent(codigo)}`, "_blank");
      }, 800);
    }
    window.addEventListener("urbi:executar", onAcao);
    return () => window.removeEventListener("urbi:executar", onAcao);
  }, [codigo, tipoProcesso]);

  const [assuntoId, setAssuntoId] = useState<string | null>(null);
  const [assuntoNome, setAssuntoNome] = useState<string>("");
  // Numeração do assunto: define se o número mostrado é Processo SEI
  // ou Nº do Alvará (Projeto). Ver lib/numeracao.ts.
  const [numeracao, setNumeracao] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [contraGptAberta, setContraGptAberta] = useState(false);
  // `isAdmin` só vira true no navegador: a leitura do endereço nunca roda no servidor.
  const contraGptVisivel = CONTRA_GPT_LIBERADA || (isAdmin && new URLSearchParams(window.location.search).get("contra") === "1");
  // Só usado quando MUITOS_GRUPOS: mostra o índice ou a página do grupo.
  const [verIndice, setVerIndice] = useState(true);
  // Busca no checklist: o filtro é local e instantâneo; a busca semântica
  // (Gemini) só sai quando o analista pede, para não torrar o orçamento
  // de chamadas por tecla digitada.
  const [buscaTexto, setBuscaTexto] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [buscaErro, setBuscaErro] = useState("");
  const [buscaIA, setBuscaIA] = useState<{ id: string; grupo: string; texto: string; motivo: string }[] | null>(null);

  const GRUPOS = [...new Set(checklistItens.map((i) => i.grupo))];
  const grupoAtual = GRUPOS[abaAtual] ?? "";
  // Com poucos grupos (Regularização e Aceite têm 9) a régua horizontal de
  // sempre dá conta. A Aprovação de Projeto tem 48: viram uma parede
  // ilegível. Acima do limite, a navegação vira índice vertical + uma
  // página por grupo. Abaixo dele, NADA muda — é o fluxo de produção.
  const MUITOS_GRUPOS = GRUPOS.length > 12;
  const itensGrupo = checklistItens.filter((i) => i.grupo === grupoAtual);

  function mostrarToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(""), 3000);
  }

  const inputImportRef = useRef<HTMLInputElement>(null);
  const { registrar } = useAuditoria();
  const [importando, setImportando] = useState(false);
  const [importScope, setImportScope] = useState<"atual" | "todas">("atual");

  async function importarExcel(file: File, scope: "atual" | "todas" = "atual") {
    if (!file) return;
    if (scope === "atual" && !analiseAtual?.id) {
      mostrarToast("Crie/salve a análise antes de importar.");
      return;
    }
    try {
      setImportando(true);
      const fd = new FormData();
      fd.append("file", file);
      if (scope === "todas") {
        fd.append("todas", "true");
        fd.append("codigo", codigo);
      } else {
        fd.append("analiseId", analiseAtual!.id);
      }
      const res = await fetch("/api/regularizacao-sei/mac/importar-mac", { method: "POST", body: fd });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        mostrarToast(`Erro ao importar: ${json?.erro || res.statusText}`);
        return;
      }
      const naoEnc = Array.isArray(json.naoEncontrados) ? json.naoEncontrados.length : 0;
      mostrarToast(`✅ ${json.atualizados} item(ns) importado(s)${naoEnc ? ` · ${naoEnc} não encontrado(s)` : ""}`);
      registrar({ modulo: "MAC", acao: "MAC_EXCEL_IMPORTADO", processo_codigo: codigo, detalhe: { scope, atualizados: json.atualizados } });
      await carregar();
    } catch (e: any) {
      mostrarToast(`Erro ao importar: ${e?.message || "falha"}`);
    } finally {
      setImportando(false);
      if (inputImportRef.current) inputImportRef.current.value = "";
    }
  }

  /** Gravação da contra-análise: diferente do salvamento automático, só devolve `true` quando o
   * servidor confirma. A tela muda depois disso, nunca antes. */
  async function gravarContraAnalise(novo: { itens: typeof itens; fontes: typeof fontes; aceites: typeof aceites }): Promise<boolean> {
    if (!analiseAtual?.id) return false;
    try {
      const res = await fetch("/api/analise-regularizacao", {
        method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: analiseAtual.id, ...novo, observacoes, observacoes_por_aba: observacoesPorAba,
          status: analiseAtual.status || "em_andamento", numero_revisao: numeroRevisao, historico_analises: historicoAnalises,
        }),
      });
      const j = await res.json().catch(() => null);
      return res.ok && j?.ok === true;
    } catch { return false; }
  }

  async function aceitarContraAnalise(d: DecisaoContraAnalise): Promise<boolean> {
    if (documentoDaAnalise()) return false;
    const novosAceites = { ...aceites };
    // Sem chave em `aceites`: "Recusar todas IA" apaga o que tem `false`, e `true` contaria como
    // acerto da leitura automática no Monitor IA.
    delete novosAceites[d.itemId];
    const novo = { itens: { ...itens, [d.itemId]: d.status as StatusItem }, fontes: { ...fontes, [d.itemId]: "manual" as const }, aceites: novosAceites };
    if (!(await gravarContraAnalise(novo))) return false;
    guardarParaDesfazer(`contra-análise, item ${d.ref}`);
    setItens(novo.itens); setFontes(novo.fontes); setAceites(novo.aceites);
    registrar({ modulo: "MAC", acao: "MAC_ITEM_MARCADO", processo_codigo: codigo, detalhe: { item_id: d.itemId, status: d.status, origem: "contra-análise ChatGPT", prova: d.prova } });
    mostrarToast(`Item gravado: ${d.status === "conforme" ? "Conforme" : d.status === "nao_conforme" ? "Não Conforme" : "Não se Aplica"}.`);
    return true;
  }

  /** Documento já emitido nesta análise. O laudo não grava número nela: só a tag prova que saiu. */
  function documentoDaAnalise(): string | null {
    if (!analiseAtual) return null;
    if (analiseAtual.numero_despacho || analiseAtual.numero_parecer) return String(analiseAtual.numero_despacho || analiseAtual.numero_parecer);
    const tag = (tagsProcesso ?? []).find((t: any) => t && typeof t === "object" && t.tipo === "laudo" && Number(t.numero_analise) === Number(analiseAtual.numero_analise));
    return tag ? "laudo" : null;
  }

  /**
   * EXCLUI a análise — 08/09/2026, pedido do Fábio: "ao clicar na lixeira de uma análise, ela
   * conste como se nunca tivesse sido clicada, nunca iniciada, excluísse tudo dela".
   *
   * Antes isto só ZERAVA os campos: a linha continuava no banco, então o botão da análise seguia
   * aceso como "já iniciada" (é `existente` que acende o botão, ver a lista de Ações) e revisão e
   * histórico da análise sobreviviam. Agora a linha some da lista de verdade — exclusão lógica no
   * servidor, que preserva o rastro de auditoria sem deixar nada aparecendo na tela.
   *
   * Análise que já emitiu documento é RECUSADA pelo servidor (409): o número saiu da faixa e não
   * volta, e apagar deixaria MDP/MRP com a emissão sem a análise que a originou. A tela avisa em
   * vez de fingir que apagou.
   */
  async function limparAnalise(numeroAnalise: number) {
    const alvo = analises.find((a) => a.numero_analise === numeroAnalise);
    if (!alvo) return;
    const res = await fetch(`/api/analise-regularizacao?id=${encodeURIComponent(alvo.id)}`, { method: "DELETE" });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      mostrarToast(json?.erro || `Não foi possível excluir a Análise ${numeroAnalise}.`);
      setModalLimparAnalise(null);
      return;
    }
    registrar({ modulo: "MAC", acao: "MAC_ANALISE_EXCLUIDA", processo_codigo: codigo, detalhe: { numero_analise: numeroAnalise } });
    // Atualiza lista
    const resLista = await fetch(`/api/analise-regularizacao?codigo=${encodeURIComponent(codigo)}`);
    const jsonLista = await resLista.json();
    if (jsonLista.ok) setAnalises(jsonLista.data);

    // Se foi a análise em exibição: vai para a análise anterior (ou mantém se for só uma)
    if (analiseAtual?.numero_analise === numeroAnalise) {
      const listaAtualizada: any[] = jsonLista.ok ? jsonLista.data : analises;
      const anterior = listaAtualizada
        .filter((a: any) => a.numero_analise < numeroAnalise)
        .sort((a: any, b: any) => b.numero_analise - a.numero_analise)[0];
      if (anterior) {
        selecionarAnalise(anterior);
      } else {
        // Era a única análise: a tela fica sem análise nenhuma, como um processo que nunca teve
        // MAC iniciado — que é exatamente o pedido ("como se nunca tivesse sido clicada").
        setItens({});
        setFontes({});
        setAceites({});
        setObservacoes("");
        setObservacoesPorAba({});
        setAnaliseAtual(null);
        // Sem análise em tela, a próxima gravação tem que poder criar de novo.
        criandoAnaliseRef.current = false;
      }
    } else if (jsonLista.ok && analiseAtual?.id) {
      // Excluiu outra análise: recarrega a que está em tela, senão ela fica
      // defasada em relação à lista (inclusive nos números de documento).
      const restaurada = jsonLista.data.find((a: any) => a.id === analiseAtual.id);
      if (restaurada) setAnaliseAtual(restaurada);
    }
    mostrarToast(`🗑️ Análise ${numeroAnalise} excluída.`);
    setModalLimparAnalise(null);
  }

  async function carregarModelos(tipo: string, assunto?: string | null) {
    const meRes = await fetch("/api/auth/me");
    const meJson = await meRes.json();
    const uid = meJson.ok ? meJson.data.id : "";
    let url = `/api/regularizacao-sei/mac/checklists?analista_id=${uid}`;
    if (assunto) url += `&assunto_id=${encodeURIComponent(assunto)}`;
    const res = await fetch(url);
    const json = await res.json();
    if (json.ok) {
      const filtrados = json.data.filter((m: Modelo) =>
        m.tipo_processo === null || m.tipo_processo === tipo
      );
      setModelos(filtrados);
    }
  }

  async function carregarItensModelo(modeloId: string) {
    const res = await fetch(`/api/regularizacao-sei/mac/checklists/itens?modelo_id=${modeloId}`);
    const json = await res.json();
    if (json.ok) setChecklistItens(json.data);
  }

  async function carregar() {
    setCarregando(true);

    // Busca tipo e assunto do processo
    const resPoc = await fetch(`/api/processos?busca=${encodeURIComponent(codigo)}`);
    const jsonPoc = await resPoc.json();
    const tipo = jsonPoc.ok && jsonPoc.data.length > 0 ? jsonPoc.data[0].tipo_processo : "regularizacao";
    const assunto: string | null = jsonPoc.ok && jsonPoc.data.length > 0 ? (jsonPoc.data[0].assunto_id ?? null) : null;
    setTipoProcesso(tipo);
    setAssuntoId(assunto);
    // Resolve por assunto_id e, se o processo for antigo e não tiver,
    // cai no slug — antes disso a tela assumia "Regularização SEI".
    fetch("/api/admin/assuntos").then(r=>r.json()).then(j=>{
      const lista = j?.data ?? [];
      const a = lista.find((x: {id:string}) => x.id === assunto) ?? lista.find((x: {slug:string}) => x.slug === tipo);
      if (a) { setAssuntoNome(a.nome); setNumeracao(a.numeracao ?? null); }
    }).catch(()=>{});
    fetch("/api/auth/me").then(r=>r.json()).then(j=>{ if(j.ok){ const p=Array.isArray(j.data?.perfis)?j.data.perfis:[]; setIsAdmin(p.includes("Administrador")); } });

    const res = await fetch(`/api/analise-regularizacao?codigo=${encodeURIComponent(codigo)}`);
    const json = await res.json();

    if (json.ok && json.data.length > 0) {
      setAnalises(json.data);
      const ultima = json.data[0];
      setAnaliseAtual(ultima);
      if (analiseAtual?.id) {
        carregarHistoricoMac(analiseAtual.id);
      }
      setItens(ultima.itens || {});
      setFontes(ultima.fontes || {});
      setAceites(ultima.aceites || {});
      setObservacoes(ultima.observacoes || "");
      setObservacoesPorAba(ultima.observacoes_por_aba || {});
      setNumeroRevisao(Number(ultima.numero_revisao) || 1);
      setHistoricoAnalises(ultima.historico_analises || "");
      setNovaAnalise(false);
      // Carrega campos LIP para o banner crítico
      fetch(`/api/regularizacao-sei/processo/carregar?id=${encodeURIComponent(codigo)}${tipoProcesso ? `&tipo=${encodeURIComponent(tipoProcesso)}` : ""}`, { credentials: "include" })
        .then(r => r.json())
        .then(j => { setDadosLip(j?.data?.dados || j?.dados || {}); setTagsProcesso(j?.data?.tags || j?.tags || []); });

      // Carrega itens do modelo salvo na análise
      if (ultima.modelo_id) {
        await carregarItensModelo(ultima.modelo_id);
      } else if (!ultima.modelo_id && Object.keys(ultima.itens || {}).length === 0) {
        // Análise existe mas sem modelo e sem itens — força seleção de modelo
        await carregarModelos(tipo, assunto);
        setModeloSelecionado(null);
        setModalModelo(true);
        setNovaAnalise(false);
      } else {
        await carregarItensModelo("00000000-0000-0000-0000-000000000001");
      }

      // Pedido do Fábio (23/10/2026): ao entrar no MAC, já abrir na análise
      // SEGUINTE quando a última já foi emitida (despacho/parecer) e ainda há
      // vaga no limite do slot. Análise não emitida, indeferida/arquivada ou no
      // limite: continua abrindo na última, como antes. É o mesmo caminho do botão
      // da próxima análise (gravação pelo autosave).
      const maisRecente = [...json.data].sort((a: any, b: any) => b.numero_analise - a.numero_analise)[0];
      const emitida = !!(maisRecente?.numero_despacho || maisRecente?.numero_parecer);
      const encerrada = ["indeferido", "arquivado"].includes(String(maisRecente?.status ?? ""));
      if (maisRecente?.modelo_id && emitida && !encerrada) {
        let limite = limiteAnalises;
        try {
          const rl = await fetch("/api/mac/limite-analises", { cache: "no-store" });
          const jl = await rl.json();
          const n = Number(jl?.data?.["regularizacao"]);
          if (jl?.ok && n >= 1) limite = n;
        } catch {}
        if (json.data.length < limite) iniciarNovaAnalise(json.data, limite);
      }
    } else {
      // Sem análise — abre modal de seleção de modelo
      await carregarModelos(tipo, assunto);
      setModalModelo(true);
      setNovaAnalise(true);
    }

    setCarregando(false);
  }

  useEffect(() => { carregar(); }, [codigo]);

  // Fase 9B — pergunta uma vez, ao abrir a tela, se a leitura do LIP já deixou sugestão
  // pendente. Melhor esforço: qualquer erro (tabela não migrada, rede) só deixa o aviso não
  // aparecer, nunca trava a tela.
  useEffect(() => {
    if (!codigo) return;
    fetch(`/api/regularizacao-sei/mac/leitura-unica?codigo=${encodeURIComponent(codigo)}`)
      .then((r) => r.json())
      .then((json) => { if (json?.ok && json.encontrado && json.sugestao) setSugestaoLeituraUnica(json.sugestao); })
      .catch(() => {});
  }, [codigo]);

  function aplicarSugestaoLeituraUnica() {
    if (!sugestaoLeituraUnica) return;
    setAplicandoSugestaoLeituraUnica(true);
    /* Achado em auditoria, Bloco E do plano docs/PLANO_LEITURA_INDIVIDUAL_E_ACEITE_SLOT2.md
     * (18/09/2026, mesmo defeito corrigido no Aceite): a versão antiga preenchia `itens` só nos
     * vazios (certo), mas escrevia `fontes`/`aceites` para TODOS os ids da sugestão, inclusive
     * os que o analista já tinha respondido. Isso deixava `fontes[id] = "p2"` e
     * `aceites[id] = false` num item que nunca veio da IA — e "Recusar todas IA" apaga qualquer
     * item com `aceites === false`, então uma resposta manual do analista podia sumir numa ação
     * que nada tinha a ver com ela. Calcula ANTES de escrever quais ids realmente vão ser
     * preenchidos, e só mexe nesses. */
    const idsAplicados = Object.keys(sugestaoLeituraUnica.itens).filter(
      (id) => itens[id] == null && sugestaoLeituraUnica.itens[id] != null,
    );
    setItens((prev) => {
      const novo = { ...prev };
      idsAplicados.forEach((id) => { novo[id] = sugestaoLeituraUnica.itens[id]; });
      return novo;
    });
    setFontes((prev) => {
      const novo = { ...prev };
      idsAplicados.forEach((id) => { novo[id] = sugestaoLeituraUnica.fontes[id]; });
      return novo;
    });
    setAceites((prev) => {
      const novo = { ...prev };
      idsAplicados.forEach((id) => { novo[id] = false; });
      return novo;
    });
    const total = idsAplicados.length;
    const totalSugeridos = Object.keys(sugestaoLeituraUnica.itens).length;
    setObservacoes((prev: string) => {
      const linha = `━━━ SUGESTÃO DA LEITURA ÚNICA (LIP+MAC) ━━━\n✅ Aplicada em ${new Date().toLocaleString("pt-BR")} | ${total} item(ns) preenchido(s) (de ${totalSugeridos} sugerido(s) — os demais já tinham resposta do analista e não foram tocados)`;
      return prev ? prev + "\n\n" + linha : linha;
    });
    registrar({ modulo: "MAC", acao: "MAC_LEITURA_UNICA_APLICADA", processo_codigo: codigo, origem: "IA", detalhe: { itens_preenchidos: total, itens_sugeridos: totalSugeridos } });
    mostrarToast(`🤖 Sugestão da leitura única aplicada — ${total} item(ns) preenchido(s).`);
    fetch("/api/regularizacao-sei/mac/leitura-unica", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ codigo }),
    }).catch(() => {});
    setSugestaoLeituraUnica(null);
    setAplicandoSugestaoLeituraUnica(false);
  }

  function dispensarSugestaoLeituraUnica() {
    fetch("/api/regularizacao-sei/mac/leitura-unica", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ codigo }),
    }).catch(() => {});
    setSugestaoLeituraUnica(null);
  }

  useEffect(() => {
    if (!modalDespachoInterno || !assuntoId) return;
    fetch(`/api/despacho-padroes?assunto_id=${assuntoId}&modulo=MAC&tipo_despacho=interno`)
      .then(r => r.json()).then(json => { if (json.ok) setPadroesDI(json.data); }).catch(() => {});
  }, [modalDespachoInterno, assuntoId]);

  useEffect(() => {
    if (!modalDespacho || tipoDespacho !== "despacho" || !assuntoId) { setPadraoSelecionadoExterno(""); return; }
    fetch(`/api/despacho-padroes?assunto_id=${assuntoId}&modulo=MAC&tipo_despacho=externo`)
      .then(r => r.json()).then(json => { if (json.ok) setPadroesExterno(json.data); }).catch(() => {});
  }, [modalDespacho, tipoDespacho, assuntoId]);

  // auto-save ao alterar itens/obs
  //
  // Só agenda gravação se o estado em tela DIVERGE do que já está salvo na
  // análise atual. Sem essa checagem, apenas CONSULTAR uma análise (trocar
  // de aba via selecionarAnalise, ou o carregamento inicial) já dispara
  // este efeito — porque também popula `itens` via setItens — e o autosave
  // regravava esse snapshot por cima do banco mesmo sem edição nenhuma do
  // analista. Isso apagou uma reconstituição manual em 26/08/2026 só por a
  // tela ter sido aberta com cache desatualizado.
  useEffect(() => {
    if (checklistItens.length === 0) return;
    if (analiseAtual) {
      const inalterado =
        JSON.stringify(itens) === JSON.stringify(analiseAtual.itens || {}) &&
        observacoes === (analiseAtual.observacoes || "") &&
        JSON.stringify(observacoesPorAba) === JSON.stringify(analiseAtual.observacoes_por_aba || {}) &&
        JSON.stringify(fontes) === JSON.stringify(analiseAtual.fontes || {}) &&
        JSON.stringify(aceites) === JSON.stringify(analiseAtual.aceites || {});
      if (inalterado) { setStatusSalvo(""); return; }
    }
    setStatusSalvo("pendente");
    const t = setTimeout(() => salvarSilencioso("em_andamento"), 400);
    return () => clearTimeout(t);
  }, [itens, observacoes, observacoesPorAba, fontes, aceites, analiseAtual]);


  /** Tira a foto do estado atual antes de uma ação em lote (máx. 3 — a mais antiga sai). */
  function guardarParaDesfazer(rotulo: string) {
    const pilha = pilhaDesfazerRef.current;
    pilha.push({ rotulo, itens: { ...itens }, fontes: { ...fontes }, aceites: { ...aceites } });
    if (pilha.length > 3) pilha.shift();
    setQtdDesfazer(pilha.length);
  }

  function voltarUltimaAcao() {
    const foto = pilhaDesfazerRef.current.pop();
    setQtdDesfazer(pilhaDesfazerRef.current.length);
    setConfirmandoVoltar(false);
    if (!foto) return;
    setItens(foto.itens);
    setFontes(foto.fontes);
    setAceites(foto.aceites);
    mostrarToast(`↩️ Voltou: "${foto.rotulo}" desfeita.`);
  }

  function setItem(id: string, status: StatusItem) {
    setItens((prev) => ({ ...prev, [id]: status }));
    setFontes((prev) => ({ ...prev, [id]: "manual" }));
    setAceites((prev) => ({ ...prev, [id]: fontes[id] !== undefined ? false : prev[id] }));
    registrar({ modulo: "MAC", acao: "MAC_ITEM_MARCADO", processo_codigo: codigo, detalhe: { item_id: id, status } });
  }

  /**
   * Filtro rápido: derruba de uma vez os grupos que não se aplicam ao
   * projeto ("não é posto", "sem marquise"). Mesma trava do resto: só
   * marca item ainda não respondido e confirma mostrando os números.
   */
  function aplicarFiltro(f: FiltroMac) {
    if (f.grupos.length === 0) { mostrarToast(`Filtro "${f.nome}" ainda não foi configurado.`); return; }
    const existentes = f.grupos.filter((g) => GRUPOS.includes(g));
    if (existentes.length === 0) { mostrarToast(`Nenhum grupo deste filtro existe neste checklist.`); return; }
    const alvo = checklistItens.filter((i) => existentes.includes(i.grupo) && !itens[i.id]);
    if (alvo.length === 0) { mostrarToast("Esses grupos já estão respondidos."); return; }
    if (!confirm(`"${f.nome}" — marcar como NÃO SE APLICA:\n\n${existentes.map((g) => "• " + g).join("\n")}\n\n${alvo.length} item(ns). Itens já respondidos não são tocados.`)) return;
    guardarParaDesfazer(`Filtro "${f.nome}"`);
    setItens((prev) => {
      const novo = { ...prev };
      for (const i of alvo) novo[i.id] = "nao_aplica";
      return novo;
    });
    setFontes((prev) => {
      const novo = { ...prev };
      for (const i of alvo) novo[i.id] = "manual";
      return novo;
    });
    void salvarSilencioso();
    mostrarToast(`✅ ${f.nome}: ${alvo.length} item(ns) marcados como N/A.`);
  }

  // O índice mostra, por grupo, quantos itens existem, quantos foram
  // respondidos e se há não-conformidade. Calcular isso dentro do map
  // custava 3 varreduras dos 561 itens POR grupo — ~80 mil operações a
  // cada tecla digitada na busca. Aqui é uma varredura só, memoizada.
  const statsPorGrupo = useMemo(() => {
    const m: Record<string, { total: number; respondidos: number; temErro: boolean; busca: string }> = {};
    for (const i of checklistItens) {
      const g = m[i.grupo] ?? (m[i.grupo] = { total: 0, respondidos: 0, temErro: false, busca: "" });
      g.total++;
      if (itens[i.id]) g.respondidos++;
      if (itens[i.id] === "nao_conforme") g.temErro = true;
      g.busca += " " + String(i.texto ?? "");
    }
    for (const k of Object.keys(m)) {
      m[k].busca = (k + m[k].busca).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    }
    return m;
  }, [checklistItens, itens]);

  const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

  async function buscarComIA() {
    const pergunta = buscaTexto.trim();
    if (pergunta.length < 3) { setBuscaErro("Escreva o que você procura."); return; }
    if (!assuntoId) { setBuscaErro("Assunto do processo não resolvido."); return; }
    setBuscando(true); setBuscaErro(""); setBuscaIA(null);
    try {
      const res = await fetch("/api/regularizacao-sei/mac/buscar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assunto_id: assuntoId, pergunta }),
      });
      const json = await res.json();
      if (!json.ok) { setBuscaErro(json.erro || "Falha na busca."); return; }
      setBuscaIA(json.itens ?? []);
      if ((json.itens ?? []).length === 0) setBuscaErro("Nenhum item trata desse assunto.");
    } catch (e: any) { setBuscaErro(e?.message || "Erro inesperado."); } finally { setBuscando(false); }
  }

  /**
   * Marca como "não se aplica" tudo que está FORA dos grupos informados.
   * Só toca em item ainda não respondido — nunca sobrescreve o que o
   * analista já decidiu.
   */
  function marcarDemaisComoNA(gruposManter: string[]) {
    const manter = new Set(gruposManter);
    const alvo = checklistItens.filter((i) => !manter.has(i.grupo) && !itens[i.id]);
    if (alvo.length === 0) { mostrarToast("Nada a marcar — os outros grupos já estão respondidos."); return; }
    if (!confirm(`Marcar ${alvo.length} item(ns) de ${new Set(alvo.map(i => i.grupo)).size} grupo(s) como "não se aplica"?\n\nItens já respondidos não são tocados.`)) return;
    guardarParaDesfazer("Marcar demais como N/A");
    setItens((prev) => {
      const novo = { ...prev };
      for (const i of alvo) novo[i.id] = "nao_aplica";
      return novo;
    });
    setFontes((prev) => {
      const novo = { ...prev };
      for (const i of alvo) novo[i.id] = "manual";
      return novo;
    });
    void salvarSilencioso();
    mostrarToast(`✅ ${alvo.length} item(ns) marcados como não se aplica.`);
  }

  function marcarGrupo(grupo: string, status: "conforme" | "nao_conforme" | "nao_aplica") {
    guardarParaDesfazer(`Todos ${status === "conforme" ? "Conformes" : status === "nao_conforme" ? "Não Conformes" : "N/A"} (${grupo})`);
    const ids = checklistItens.filter((i) => i.grupo === grupo).map((i) => i.id);
    setItens((prev) => {
      const novo = { ...prev };
      ids.forEach((id) => { novo[id] = status; });
      return novo;
    });
    setFontes((prev) => {
      const novo = { ...prev };
      ids.forEach((id) => { novo[id] = "manual"; });
      return novo;
    });
    setAceites((prev) => {
      const novo = { ...prev };
      ids.forEach((id) => { novo[id] = true; });
      return novo;
    });
  }

  async function deferirTudo() {
    // Sem número de despacho disponível, não salva como deferido — a análise
    // deferida sempre desemboca em geração de despacho.
    try {
      const _peekDespacho = await fetch(`/api/numeracao/proximo?tipo=despacho&processo=${encodeURIComponent(codigo)}&modo=peek`, { credentials: "include" });
      const _jPeekDespacho = await _peekDespacho.json();
      if (!_jPeekDespacho.ok) {
        mostrarToast(_jPeekDespacho.esgotado
          ? "❌ Faixa de despachos esgotada. Acesse Configurações → Numeração para cadastrar nova faixa."
          : "❌ Nenhuma faixa de despacho cadastrada. Acesse Configurações → Numeração.");
        return;
      }
    } catch {
      mostrarToast("❌ Erro ao verificar numeração de despacho.");
      return;
    }

    const idsTodos = checklistItens.map((i) => i.id);
    const novoItens = { ...itens };
    const novoFontes = { ...fontes };
    const novoAceites = { ...aceites };
    idsTodos.forEach((id) => {
      novoItens[id] = "conforme";
      novoFontes[id] = "manual";
      novoAceites[id] = true;
    });
    setItens(novoItens);
    setFontes(novoFontes);
    setAceites(novoAceites);
    await salvar("deferido", novoItens, novoFontes, novoAceites);
  }


  async function salvarObs() {
    try {
      registrar({ modulo: "LIP", acao: "LIP_SALVO", processo_codigo: codigo, detalhe: { campos: Object.keys(dadosLip).length } });
      const res = await fetch("/api/regularizacao-sei/processo/salvar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codigo, campos: { observacoes: { valor: obsText, origem: "manual", status: "confirmado" } } })
      });
      mostrarToast(res.ok ? "✅ Observações salvas!" : "Erro ao salvar.");
    } catch { mostrarToast("Erro ao salvar."); }
  }

  /** Adiciona fotos ao indeferimento e pede pro URBIS sugerir a legenda de cada uma — o analista sempre pode editar antes de gerar o documento. */
  async function adicionarFotosIndeferimento(arquivos: FileList | null) {
    if (!arquivos?.length) return;
    for (const arquivo of Array.from(arquivos)) {
      if (!arquivo.type.startsWith("image/")) continue;
      const tipo: "png" | "jpg" = arquivo.type.includes("png") ? "png" : "jpg";
      const dataUrl = await new Promise<string>((res) => {
        const r = new FileReader();
        r.onload = () => res(r.result as string);
        r.readAsDataURL(arquivo);
      });
      const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      setFotosIndeferimento((prev) => [...prev, { id, dataUrl, tipo, legenda: "", gerandoLegenda: true }]);
      try {
        const base64 = dataUrl.split(",")[1];
        const r = await fetch("/api/regularizacao-sei/lip/legenda-foto", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imagemBase64: base64, mimeType: arquivo.type, processo: codigo }),
        });
        const d = await r.json();
        setFotosIndeferimento((prev) => prev.map((f) => f.id === id
          ? { ...f, legenda: d.ok ? d.legenda : "", gerandoLegenda: false } : f));
      } catch {
        setFotosIndeferimento((prev) => prev.map((f) => f.id === id ? { ...f, gerandoLegenda: false } : f));
      }
    }
  }

  function aceitarTodasIA(grupo: string) {
    guardarParaDesfazer(`Aceitar todas IA (${grupo})`);
    const ids = checklistItens.filter((i) => i.grupo === grupo).map((i) => i.id);
    setAceites((prev) => {
      const novo = { ...prev };
      ids.forEach((id) => { if (fontes[id] !== undefined) novo[id] = true; });
      return novo;
    });
  }

  function recusarTodasIA(grupo: string) {
    guardarParaDesfazer(`Recusar todas IA (${grupo})`);
    const ids = checklistItens.filter((i) => i.grupo === grupo).map((i) => i.id);
    setItens((prev) => {
      const novo = { ...prev };
      ids.forEach((id) => { if (fontes[id] !== undefined && aceites[id] === false) novo[id] = null; });
      return novo;
    });
    setFontes((prev) => {
      const novo = { ...prev };
      ids.forEach((id) => { if (aceites[id] === false) delete novo[id]; });
      return novo;
    });
    setAceites((prev) => {
      const novo = { ...prev };
      ids.forEach((id) => { if (aceites[id] === false) delete novo[id]; });
      return novo;
    });
  }

  function limparGrupo(grupo: string) {
    guardarParaDesfazer(`Limpar Aba (${grupo})`);
    const ids = checklistItens.filter((i) => i.grupo === grupo).map((i) => i.id);
    setItens((prev) => {
      const novo = { ...prev };
      ids.forEach((id) => { delete novo[id]; });
      return novo;
    });
    setFontes((prev) => {
      const novo = { ...prev };
      ids.forEach((id) => { delete novo[id]; });
      return novo;
    });
    setAceites((prev) => {
      const novo = { ...prev };
      ids.forEach((id) => { delete novo[id]; });
      return novo;
    });
  }

  function limparTodasAbas() {
    const ids = checklistItens.map((i) => i.id);
    const marcados = ids.filter((id) => itens[id] !== undefined && itens[id] !== null).length;
    const abas = new Set(checklistItens.map((i) => i.grupo)).size;
    if (marcados === 0) {
      window.alert("Nenhum item marcado em nenhuma aba. Nada para limpar.");
      return;
    }
    const ok = window.confirm(
      `Limpar TODAS as abas desta análise?\n\n` +
      `Serão apagadas as marcações de ${marcados} item(ns) em ${abas} aba(s), ` +
      `junto com as fontes e os aceites da IA desses itens.\n\n` +
      `As observações escritas não são apagadas. Continuar?`
    );
    if (!ok) return;
    guardarParaDesfazer("Limpar Todas as Abas");
    const apagar = (prev: Record<string, unknown>) => {
      const novo = { ...prev };
      ids.forEach((id) => { delete novo[id]; });
      return novo;
    };
    setItens((prev) => apagar(prev) as typeof prev);
    setFontes((prev) => apagar(prev) as typeof prev);
    setAceites((prev) => apagar(prev) as typeof prev);
  }

  async function confirmarModelo() {
    if (!modeloSelecionado) return;
    await carregarItensModelo(modeloSelecionado.id);
    setModalModelo(false);
    await salvarSilencioso("em_andamento");
  }

  // Auto-save silencioso para disparar em troca de aba / clique de botão,
  // sem chamar carregar() (que resetaria estado da UI).

  function carregarHistoricoMac(id: string) {
    if (carregandoHistoricoRef.current) return;
    carregandoHistoricoRef.current = true;
    fetch(`/api/regularizacao-sei/mac/historico?analiseId=${id}`)
      .then(r => r.json())
      .then(j => { if (j.ok) setHistoricoMac(j.eventos); })
      .finally(() => { carregandoHistoricoRef.current = false; });
  }
  async function salvarSilencioso(status = "em_andamento", skipStateUpdate = false, forcar = false) {
    setStatusSalvo("salvando");
    try {
      if (novaAnalise || !analiseAtual) {
        // Entrar no MAC e sair sem fazer nada NÃO grava análise vazia (pedido do Fábio, 18/11/2026):
        // sem isto, só escolher o checklist já criava a análise no banco, e ao voltar o MAC abria nela
        // direto — sem perguntar o checklist de novo. Só grava quando há algo preenchido.
        if (!forcar && status === "em_andamento" && Object.keys(itens || {}).length === 0 && !(observacoes || "").trim()
            && Object.keys(observacoesPorAba || {}).length === 0 && Object.keys(fontes || {}).length === 0) {
          setStatusSalvo("");
          return;
        }
        // Trava de concorrência: se já há um POST de análise nova em curso,
        // não dispara outro (evita criar duas análises com o mesmo número).
        // Ao criar com sucesso, a trava permanece — os próximos saves caem no
        // PUT; só é liberada ao iniciar outra análise (iniciarNovaAnalise).
        if (criandoAnaliseRef.current) { setStatusSalvo(""); return; }
        criandoAnaliseRef.current = true;
        let criouOk = false;
        try {
          const res = await fetch("/api/analise-regularizacao", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              processo_codigo: codigo,
              itens,
              fontes,
              aceites,
              observacoes,
              observacoes_por_aba: observacoesPorAba,
              status,
              modelo_id: modeloSelecionado?.id || "00000000-0000-0000-0000-000000000001",
              numero_revisao: numeroRevisao,
              historico_analises: historicoAnalises,
              ...(macCarregadoRef.current ? { mac_carregado: true } : {}),
            }),
          });
          const json = await res.json().catch(() => null);
          if (json?.ok && json?.data) {
            criouOk = true;
            if (!skipStateUpdate) {
              setAnaliseAtual(json.data);
              setNovaAnalise(false);
              // Atualiza lista de análises para que botões 1-5 e lixeiras fiquem corretos
              fetch(`/api/analise-regularizacao?codigo=${encodeURIComponent(codigo)}`)
                .then(r => r.json())
                .then(j => { if (j.ok) setAnalises(j.data); })
                .catch(() => {});
            }
          }
        } finally {
          // Só libera a trava se NÃO criou (falha) — permite nova tentativa.
          if (!criouOk) criandoAnaliseRef.current = false;
        }
      } else {
        await fetch("/api/analise-regularizacao", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: analiseAtual.id,
            itens,
            fontes,
            aceites,
            observacoes,
            observacoes_por_aba: observacoesPorAba,
            status,
            numero_revisao: numeroRevisao,
            historico_analises: historicoAnalises,
            ...(macCarregadoRef.current ? { mac_carregado: true } : {}),
          }),
        });
        // Mantém o cache analises[] em sincronia — sem isso, ao clicar em outra
        // análise e voltar, selecionarAnalise() carregava dados antigos do cache
        // e o despacho saía com obs/checklist desatualizados.
        if (!skipStateUpdate) {
          setAnalises(prev => prev.map(a => a.id === analiseAtual.id
            ? { ...a, itens, fontes, aceites, observacoes, observacoes_por_aba: observacoesPorAba, numero_revisao: numeroRevisao, historico_analises: historicoAnalises }
            : a
          ));
        }
      }
      setStatusSalvo("salvo");
      setTimeout(() => setStatusSalvo(""), 2500);
    } catch {
      setStatusSalvo("erro");
    } finally {
      if (analiseAtual?.id) carregarHistoricoMac(analiseAtual.id);
    }
  }

  async function salvar(status = "em_andamento", itensOverride?: Record<string, StatusItem>, fontesOverride?: Record<string, "auto" | "p2" | "manual" | null>, aceitesOverride?: Record<string, boolean>) {
    const itensParaSalvar = itensOverride ?? itens;
    const fontesParaSalvar = fontesOverride ?? fontes;
    const aceitesParaSalvar = aceitesOverride ?? aceites;
    setSalvando(true);
    try {
      if (novaAnalise || !analiseAtual) {
        // Mesma trava do salvarSilencioso(). Sem ela, "Deferir tudo" mexia nos itens, o autosave
        // disparava 400ms depois com a análise ainda não criada e o processo ganhava DUAS análises
        // de um clique só (26.5.000008654-7, 18/11/2026: nasceram a 3 e a 4 juntas).
        if (criandoAnaliseRef.current) { mostrarToast("Aguarde: a análise está sendo criada."); return; }
        criandoAnaliseRef.current = true;
        let res: Response;
        try {
          res = await fetch("/api/analise-regularizacao", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            processo_codigo: codigo,
            itens: itensParaSalvar,
            fontes: fontesParaSalvar,
            aceites: aceitesParaSalvar,
            observacoes,
            observacoes_por_aba: observacoesPorAba,
            status,
            modelo_id: modeloSelecionado?.id || "00000000-0000-0000-0000-000000000001",
            numero_revisao: numeroRevisao,
            historico_analises: historicoAnalises,
          }),
          });
        } catch (e) {
          criandoAnaliseRef.current = false;
          throw e;
        }
        const json = await res.json().catch(() => null);
        // Só libera a trava se NÃO criou — igual ao salvarSilencioso(); criada, os próximos saves vão pro PUT.
        if (!json?.ok) { criandoAnaliseRef.current = false; mostrarToast("Erro: " + (json?.erro || "falha ao criar a análise")); return; }
        mostrarToast("Análise criada!");
        registrar({ modulo: "MAC", acao: "MAC_ANALISE_CRIADA", processo_codigo: codigo, detalhe: { numero_revisao: numeroRevisao } });
        await carregar();
      } else {
        const res = await fetch("/api/analise-regularizacao", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: analiseAtual.id,
            itens: itensParaSalvar,
            fontes: fontesParaSalvar,
            aceites: aceitesParaSalvar,
            observacoes,
            observacoes_por_aba: observacoesPorAba,
            status,
            numero_revisao: numeroRevisao,
            historico_analises: historicoAnalises,
          }),
        });
        const json = await res.json();
        if (!json.ok) { mostrarToast("Erro: " + json.erro); return; }
        mostrarToast("Salvo!");
        registrar({ modulo: "MAC", acao: "MAC_ANALISE_SALVA", processo_codigo: codigo, detalhe: { numero_revisao: numeroRevisao } });
        // Não chama carregar() — mantém a análise atual selecionada sem troca.
        // Apenas atualiza a lista de análises para refletir mudanças de status.
        const analiseAtualId = analiseAtual.id;
        const resLista = await fetch(`/api/analise-regularizacao?codigo=${encodeURIComponent(codigo)}`);
        const jsonLista = await resLista.json();
        if (jsonLista.ok) {
          setAnalises(jsonLista.data);
          // Restaura a análise que estava sendo editada
          const restaurada = jsonLista.data.find((a: any) => a.id === analiseAtualId);
          if (restaurada) setAnaliseAtual(restaurada);
        }
      }
    } finally {
      setSalvando(false);
      if (analiseAtual?.id) carregarHistoricoMac(analiseAtual.id);
    }
  }

  /**
   * Prepara a numeração e abre o modal de emissão.
   *
   * Existe como função única porque havia DOIS caminhos até aqui — o botão
   * "Gerar Despacho" e o "Emitir mesmo assim" do modal de pendências — e o
   * segundo tinha a lógica escrita no próprio onClick. Resultado: em
   * processo com pendência de LIP, a reemissão pedia número novo e
   * queimava a numeração, mesmo com o botão dizendo "Reemitir nº X".
   */
  // Busca 1x por abertura de tela — mesmo endpoint que já alimenta o avatar do URBI
  // (app/api/bdi/vigia), sem duplicar lógica de cálculo.
  useEffect(() => {
    if (!codigo) return;
    let vivo = true;
    fetch(`/api/bdi/vigia?codigo=${encodeURIComponent(codigo)}&registrar=mac`, { credentials: "include" })
      .then(r => (r.ok ? r.json() : null))
      .then(j => {
        if (!vivo || !j?.ok) return;
        const aviso = (j.avisos ?? []).find((a: any) => a.id === "cond_180_dias");
        setBloqueio180DiasMsg(aviso ? String(aviso.detalhe) : null);
      })
      .catch(() => {});
    return () => { vivo = false; };
  }, [codigo]);

  async function prepararNumeracao(tipo: "despacho" | "arquivamento") {
    if (bloqueio180DiasMsg) {
      setReemitindo(false);
      setNumeroDespacho("");
      setNumeracaoBloqueio(bloqueio180DiasMsg);
      setNumeracaoCarregando(false);
      setModalDespacho(true);
      return;
    }
    const serie = tipo === "arquivamento" ? "parecer" : "despacho";
    const jaEmitido = serie === "parecer" ? analiseAtual?.numero_parecer : analiseAtual?.numero_despacho;

    // Reemissão: reaproveita o número da análise e não consulta a série.
    if (jaEmitido) {
      setReemitindo(true);
      setNumeroDespacho(String(jaEmitido));
      setNumeracaoBloqueio(null);
      setNumeracaoCarregando(false);
      setModalDespacho(true);
      return;
    }

    setReemitindo(false);
    setNumeracaoCarregando(true);
    setNumeracaoBloqueio(null);
    try {
      const r = await fetch(`/api/numeracao/proximo?tipo=${serie}&processo=${encodeURIComponent(codigo)}&modo=peek`, { credentials: "include" });
      const j = await r.json();
      if (j.ok) {
        setNumeroDespacho(String(j.numero).padStart(3, "0"));
        setNumeracaoBloqueio(null);
      } else {
        setNumeroDespacho("");
        const label = serie === "parecer" ? "pareceres" : "despachos";
        setNumeracaoBloqueio(j.esgotado
          ? `Faixa de ${label} esgotada. Acesse Configurações → Numeração para cadastrar nova faixa.`
          : `Nenhuma faixa de ${label} cadastrada. Acesse Configurações → Numeração.`);
      }
    } catch {
      setNumeroDespacho("");
      setNumeracaoBloqueio("Erro ao buscar número de despacho.");
    } finally {
      setNumeracaoCarregando(false);
    }
    setModalDespacho(true);
  }

  // Abre o modal de emissão já com o tipo definido pelo botão de origem.
  // Arquivamento sai da série de parecer; despacho, da série de despacho.
  // Coleta o que está pendente: itens do MAC sugeridos pela IA e ainda não
  // confirmados, mais campos do LIP marcados com X (o analista afirmando que o
  // documento não traz aquilo). Não bloqueia nada — só levanta a lista.
  async function coletarPendencias() {
    // origem explícita — sem isso o modal prefixava "MAC —" também nos
    // itens vindos do LIP, virando "MAC — LIP — 3. Uso do Solo".
    const pendentesIA = checklistItens
      .filter((i) => fontes[i.id] === "p2" && !aceites[i.id])
      .map((i) => ({ id: i.id, texto: i.texto, grupo: i.grupo, origem: "mac" as const }));
    try {
      const [procRes, lipRes] = await Promise.all([
        fetch(`/api/regularizacao-sei/processo/carregar?id=${encodeURIComponent(codigo)}${tipoProcesso ? `&tipo=${encodeURIComponent(tipoProcesso)}` : ""}`, { credentials: "include" }),
        fetch(`/api/regularizacao-sei/lip/estrutura${assuntoId ? `?assunto_id=${encodeURIComponent(assuntoId)}` : ""}`),
      ]);
      const procJson = await procRes.json();
      const lipJson = await lipRes.json();
      const dados = procJson?.data?.dados || procJson?.dados || {};
      const vistosLip = new Set<string>();
      const pendentesLipX = (lipJson?.data || []).flatMap((a: any) =>
        (a.lip_campos || [])
          // O X é digitado pelo analista e chega dos dois jeitos ("X" e "x") —
          // o resto do sistema já normaliza (processo/salvar usa toUpperCase, o
          // banner desta tela usa toLowerCase). Só este portão comparava exato,
          // e deixava passar em silêncio todo campo marcado em minúscula.
          .filter((c: any) => String(dados[c.chave]?.valor ?? "").trim().toUpperCase() === "X")
          .filter((c: any) => (vistosLip.has(c.chave) ? false : (vistosLip.add(c.chave), true)))
          .map((c: any) => ({ id: `lip_${c.chave}`, texto: `${c.label} — marcado com X`, grupo: a.nome || "LIP", origem: "lip" as const }))
      );
      return [...pendentesIA, ...pendentesLipX];
    } catch {
      // Se a consulta falhar, não inventa pendência nem trava a emissão —
      // devolve só o que já se sabia pelo estado da tela.
      return pendentesIA;
    }
  }

  // Portão único de emissão. Havendo pendência, mostra a lista e pergunta;
  // resolve true se o analista decidir emitir assim mesmo. Sem pendência,
  // segue direto. NUNCA impede a emissão — a decisão é do analista.
  function confirmarSePendente(rotulo: string): Promise<boolean> {
    return new Promise((resolve) => {
      void (async () => {
        const avisos = await coletarPendencias();
        if (avisos.length === 0) { resolve(true); return; }
        setItensPendentesIA(avisos);
        setRotuloEmissao(rotulo);
        resolverPendencias.current = resolve;
        setModalItensPendentesIA(true);
      })();
    });
  }

  async function abrirModalDespacho(tipo: "despacho" | "arquivamento") {
    setTipoDespacho(tipo);
    setDataEmissao(new Date().toLocaleDateString("pt-BR"));
    await salvarSilencioso();
    if (!(await confirmarSePendente(tipo === "arquivamento" ? "o arquivamento" : "o despacho"))) return;
    await prepararNumeracao(tipo);
  }

  /**
   * PRÉVIA DO DESPACHO (Fábio, 24/11/2026): baixa o despacho como está na tela, SEM consumir número,
   * SEM salvar a análise, SEM as verificações de pendência e SEM registrar nada (MDP/MRP/auditoria).
   * O número sai como "PRÉVIA" — o documento não vale como emitido.
   */
  const [gerandoPrevia, setGerandoPrevia] = useState(false);
  async function gerarPreviaDespacho() {
    setGerandoPrevia(true);
    try {
      const numeroAtual = analiseAtual?.numero_analise ?? numeroAnaliseNova ?? 1;
      const res = await fetch("/api/despacho-regularizacao", {
        credentials: "include", method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          previa: true,
          processo: codigo,
          tipo: "despacho",
          numeroDespacho: "PRÉVIA",
          naoConformes: checklistItens.filter((i) => itens[i.id] === "nao_conforme").map((i) => i.texto),
          idsNaoConformes: checklistItens.filter((i) => itens[i.id] === "nao_conforme").map((i) => i.id),
          modelo_id: modeloSelecionado?.id ?? analiseAtual?.modelo_id ?? null,
          observacoes,
          observacoesPorAba,
          analises: comPuladas(analises.slice().sort((a, b) => a.numero_analise - b.numero_analise).filter((a) => a.numero_analise <= numeroAtual).map((a) => ({
            numero: a.numero_analise,
            data: dataDaAnalise(a),
            ultima: a.numero_analise === limiteAnalises,
          })), numeroAtual),
          analiseId: null,
          assunto_id: assuntoId,
          numero_revisao: numeroRevisao,
          data: dataEmissao,
        }),
      });
      if (!res.ok) { mostrarToast("Erro ao gerar a prévia."); return; }
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url; a.download = `PREVIA_despacho_${codigo}.docx`; a.click();
      URL.revokeObjectURL(url);
      mostrarToast("📝 Prévia gerada — nenhum número foi consumido e nada foi registrado.");
    } catch { mostrarToast("Erro ao gerar a prévia."); }
    finally { setGerandoPrevia(false); }
  }

  async function gerarDespacho() {
    setGerandoDespacho(true);
    setModalDespacho(false);
    // Captura antes de qualquer await — o estado React pode mudar entre
    // awaits (ex: salvarSilencioso cria a análise e faz setAnaliseAtual),
    // mas a closure capturada aqui reflete o render em que o clique ocorreu.
    const capturedAnaliseId = analiseAtual?.id ?? null;
    const capturedNumeroAnalise = analiseAtual?.numero_analise ?? null;
    // Garante que itens e observações atuais estejam persistidos antes do
    // docx — é isto que faz a reemissão sair com o checklist e as
    // observações COMO ESTÃO AGORA (a rota relê `analises_mac.itens`).
    // Preserva o status: sem isso, reemitir uma análise concluída a
    // reabria como "em andamento", porque salvarSilencioso() assume
    // "em_andamento" quando não recebe status.
    await salvarSilencioso(analiseAtual?.status || "em_andamento");
    try {
      const naoConformesIds = checklistItens
        .filter((i) => itens[i.id] === "nao_conforme")
        .map((i) => i.texto);

      const res = await fetch("/api/despacho-regularizacao", { credentials: "include",
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          processo: codigo,
          tipo: tipoDespacho,
          numeroDespacho,
          naoConformes: naoConformesIds,
          observacoes,
          observacoesPorAba,
          analises: comPuladas(analises.slice().sort((a,b) => a.numero_analise - b.numero_analise).filter((a) => a.numero_analise <= (capturedNumeroAnalise ?? 1)).map((a) => ({
            numero: a.numero_analise,
            data: dataDaAnalise(a),
            ultima: a.numero_analise === limiteAnalises,
          })), capturedNumeroAnalise ?? 1),
          analiseId: capturedAnaliseId,
          assunto_id: assuntoId,
          numero_revisao: numeroRevisao,
          data: dataEmissao,
          padrao_id: tipoDespacho === "despacho" ? (padraoSelecionadoExterno || null) : null,
        }),
      });

      if (!res.ok) { mostrarToast("Erro ao gerar despacho."); return; }
      // Gravação automática de MDP/MRP feita no servidor (rede de segurança, ver
      // despacho-regularizacao/route.ts) — captura aqui pra avisar no fim da função,
      // depois dos outros toasts, senão um sucesso mais tarde apaga o aviso.
      const mdpFalhouServidor = res.headers.get("X-MDP-Falhou");
      const mrpFalhouServidor = res.headers.get("X-MRP-Falhou");
      registrar({ modulo: "DESPACHO", acao: "DESPACHO_GERADO", processo_codigo: codigo, detalhe: { tipo: tipoDespacho, numero: numeroDespacho } });
      // Auto-registro MRP
      const dlFresh = await fetch(`/api/regularizacao-sei/processo/carregar?id=${encodeURIComponent(codigo)}${tipoProcesso ? `&tipo=${encodeURIComponent(tipoProcesso)}` : ""}`, { credentials: "include" }).then(r => r.json()).then(j => j?.data?.dados || j?.dados || {}).catch(() => ({}));
      fetch("/api/mrp/registros", {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          processo_codigo: codigo,
          tipo_despacho: (tipoDespacho || "despacho").toLowerCase(),
          numero_despacho: numeroDespacho,
          numero_analise: capturedNumeroAnalise,
          numero_revisao: numeroRevisao,
          area_construida: parseAreaBR(dlFresh?.areaTotal?.valor),
          interessado: dlFresh?.proprietario?.valor ?? null,
          bairro: dlFresh?.bairro?.valor ?? null,
          numero_sei: dlFresh?.processo?.valor ?? codigo,
          numero_fisico: dlFresh?.processoFisico?.valor ?? null,
          // O slot vai por id; `assunto` (obra) o servidor extrai do LIP.
          assunto_id: assuntoId,
          tipo_processo: tipoProcesso || null,
          data_despacho: dataBRparaISO(dataEmissao),
          auto_gerado: true,
        }),
      }).then(async r => { const j = await r.json(); console.log("[MRP-AUTO]", r.status, JSON.stringify(j)); }).catch(e => console.error("[MRP-AUTO] ERRO:", e?.message));

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `despacho_${codigo}_${tipoDespacho}.docx`;
      a.click();
      URL.revokeObjectURL(url);
      mostrarToast("✅ Despacho gerado!");

      /**
       * "MAC só finaliza com a exportação de documento — o mesmo botão, depois de exportar o
       * documento, exporta o Excel" (08/09/2026, pedido do Fábio, corrigindo o entendimento
       * anterior: não é aviso pra confirmar, é automático). Respiro de 800ms — mesmo padrão já
       * usado no backup LIP+MAC (comentário logo abaixo), porque o navegador costuma engolir um
       * segundo download disparado no mesmo instante do primeiro.
       */
      if (capturedAnaliseId) {
        setTimeout(() => {
          window.open(`/api/regularizacao-sei/mac/exportar-mac?analiseId=${capturedAnaliseId}&codigo=${encodeURIComponent(codigo)}`, "_blank");
        }, 800);
      }

      // Despacho exporta também o Excel do LIP (pedido do Fábio, 17/11/2026), depois do Excel do MAC.
      setTimeout(() => {
        window.open(`/api/regularizacao-sei/processo/exportar-lip?codigo=${encodeURIComponent(codigo)}&tipo=${tipoProcesso || "regularizacao"}`, "_blank");
      }, 1600);

      /**
       * Backup ao concluir a análise — 08/09/2026, ideia do Fábio: "o URBI poderia recomendar
       * exportar o LIP e o MAC ao concluir uma análise pra ter backup de reserva".
       *
       * Momento escolhido: DEPOIS do documento sair, que é quando a análise de fato virou ato.
       * Antes disso o analista ainda está mexendo, e recomendar backup no meio do trabalho seria
       * interromper à toa.
       *
       * Este é um dos poucos casos em que "Faz sentido" faz o URBI EXECUTAR de verdade em vez de
       * só levar até o lugar: exportar é leitura, não muda análise nenhuma — não há juízo do
       * analista sendo substituído. `acaoLocal` é o canal pra tela executar o que o URBI propôs.
       */
      window.dispatchEvent(new CustomEvent("urbi:intervir", {
        detail: {
          chave: `backup:${codigo}:${numeroDespacho}`,
          processoCodigo: codigo,
          mensagem: `Despacho ${numeroDespacho} emitido. Quer que eu baixe o backup? São dois Excel: o LIP inteiro e TODAS as análises do MAC.`,
          comoResolver: "Baixando os dois: o LIP inteiro e todas as análises do MAC. Confere na pasta de downloads.",
          acaoLocal: "exportar_backup",
        },
      }));

      // Consome o número SOMENTE após o download bem-sucedido — e nunca na
      // reemissão, onde o número já foi consumido na primeira vez.
      const _tipoSerieCommit = tipoDespacho === "arquivamento" || tipoDespacho === "indeferimento" ? "parecer" : "despacho";
      const _numCommit = parseInt(numeroDespacho, 10);
      if (_numCommit > 0 && !reemitindo) {
        // Confirma a numeração de forma confiável: tenta até 3x em falha de
        // rede/5xx. 409 = servidor já avançou o número (re-emissão) → ok.
        // Se todas falharem, avisa o analista (não trava o fluxo).
        const _urlCommit = `/api/numeracao/proximo?tipo=${_tipoSerieCommit}&processo=${encodeURIComponent(codigo)}&modo=commit&numero=${encodeURIComponent(_numCommit)}&data=${encodeURIComponent(dataEmissao)}${capturedAnaliseId ? `&analise_id=${encodeURIComponent(capturedAnaliseId)}&analise_numero=${capturedNumeroAnalise}` : ""}`;
        let _commitOk = false;
        for (let _t = 1; _t <= 3 && !_commitOk; _t++) {
          try {
            const _r = await fetch(_urlCommit, { credentials: "include" });
            if (_r.ok || _r.status === 409) { _commitOk = true; break; }
          } catch { /* rede — tenta de novo */ }
          if (_t < 3) await new Promise(res => setTimeout(res, _t * 800));
        }
        if (!_commitOk) mostrarToast("⚠️ Despacho gerado, mas a numeração não foi confirmada. Confira a numeração antes de gerar o próximo.");
      }

      // MDP: registra despacho. Não bloqueia o fluxo (o .docx já foi baixado),
      // mas nunca falha em silêncio — sem isso o despacho "concluído" na tela
      // nunca aparece no MDP e os 16 campos de documento emitido do LIP
      // ficam aguardando o fato para sempre (ver lib/lipDocumentosEmitidos.ts).
      fetch("/api/mdp", {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          processo_codigo: codigo,
          assunto_id: assuntoId || null,
          tipo: tipoDespacho === "indeferimento" ? "indeferimento" : tipoDespacho === "arquivamento" ? "arquivamento" : "despacho",
          numero: numeroDespacho,
          destinatario: null,
          data_despacho: dataEmissao,
          conteudo: {
            pendencias_mac: checklistItens
              .filter(i => itens[i.id] === "nao_conforme")
              .map(i => ({ grupo: i.grupo, texto: i.texto })),
            pendencias_lip: pendenciasLip,
            observacoes: observacoes || "",
            observacoes_por_aba: observacoesPorAba || {},
            padrao_id: tipoDespacho === "despacho" ? (padraoSelecionadoExterno || null) : null,
            padrao_titulo: tipoDespacho === "despacho" ? (padroesExterno.find(p => p.id === padraoSelecionadoExterno)?.titulo || null) : null,
          },
        }),
      })
        .then((r) => { if (!r.ok) mostrarToast("⚠️ Despacho gerado, mas não foi registrado no MDP. Avise o suporte."); })
        .catch(() => mostrarToast("⚠️ Despacho gerado, mas não foi registrado no MDP. Avise o suporte."));

      // Grava tag permanente no processo (STEP 2a)
      await gravarTag({
        tipo: tipoDespacho,
        numero_analise: capturedNumeroAnalise ?? undefined,
        numero_despacho: numeroDespacho || undefined,
        data: dataEmissao,
      });

      // Reflete o número na análise em tela, sem esperar um reload — quem
      // grava em analises_mac é a rota de numeração, fora deste estado.
      setAnaliseAtual((prev: any) => prev ? {
        ...prev,
        [_tipoSerieCommit === "parecer" ? "numero_parecer" : "numero_despacho"]: numeroDespacho,
      } : prev);

      // Salva DEPOIS de emitir, além do save que antecede o docx. Na
      // reemissão não há commit de numeração — e é o commit que normalmente
      // grava em analises_mac depois da emissão. Sem este save, o que foi
      // ajustado no checklist ficava só no save anterior e a tela seguia
      // marcando alteração pendente. Status preservado para não reabrir
      // análise concluída.
      await salvarSilencioso(analiseAtual?.status || "em_andamento");

      // Falha no registro automático de MDP/MRP no servidor — nunca some em
      // silêncio (CLAUDE.md). Mostrado por último de propósito: é o aviso mais
      // importante desta operação, não pode ser apagado por um toast de sucesso.
      if (mdpFalhouServidor) mostrarToast(`⚠️ Despacho gerado, mas o registro automático de MDP falhou: ${decodeURIComponent(mdpFalhouServidor)}`);
      else if (mrpFalhouServidor) mostrarToast(`⚠️ Despacho gerado, mas o registro automático de MRP falhou: ${decodeURIComponent(mrpFalhouServidor)}`);

      // Última análise (limite do slot) + despacho ao interessado → abre indeferimento (STEP 1d)
      if (
        tipoDespacho === "despacho" &&
        analiseAtual?.numero_analise === limiteAnalises
      ) {
        setTimeout(() => setModalIndeferimento(true), 400);
      }
    } catch {
      mostrarToast("Erro ao gerar despacho.");
    } finally {
      setGerandoDespacho(false);
    }
  }

  // A data de cada análise no despacho é a data em que aquela análise foi
  // efetivamente despachada. Fonte primária: data_despacho/data_parecer,
  // gravada atomicamente em analises_mac junto com o número (numeracao/
  // proximo). A tag em processos.tags é fallback (gravação client-side,
  // best-effort — pode ter sido perdida em análises emitidas antes desta
  // coluna existir). `criado_em` é o último fallback, para análises que
  // ainda não geraram documento.
  function dataDaAnalise(a: any): string {
    if (a.data_despacho) return a.data_despacho;
    if (a.data_parecer) return a.data_parecer;
    const tag = (tagsProcesso ?? []).find((t: any) =>
      t?.numero_analise === a.numero_analise &&
      ["despacho", "indeferimento", "arquivamento"].includes(t?.tipo)
    );
    if (tag?.data) return tag.data;
    // Sem tag = ainda não despachada. Se é a análise que está sendo emitida
    // agora, vale a data escolhida no modal de emissão (padrão hoje) — não a
    // hora do clique, que perto da meia-noite cai no dia seguinte.
    if (a.numero_analise === analiseAtual?.numero_analise) {
      return dataEmissao;
    }
    return new Date(a.criado_em).toLocaleDateString("pt-BR");
  }

  // "dd/mm/aaaa" → ISO ao meio-dia local (data não escorrega ao exibir em UTC).
  function dataBRparaISO(dataBR: string): string {
    const m = String(dataBR ?? "").trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!m) return new Date().toISOString();
    return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), 12, 0, 0).toISOString();
  }

  // Máscara progressiva dd/mm/aaaa enquanto o usuário digita.
  function mascararDataBR(v: string): string {
    const d = String(v ?? "").replace(/\D/g, "").slice(0, 8);
    if (d.length <= 2) return d;
    if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
    return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
  }

  // `listaBase`/`limite` só vêm da abertura da tela, onde o state `analises` e o
  // limite ainda estão no valor inicial (a closure de carregar() é antiga).
  function iniciarNovaAnalise(listaBase: any[] = analises, limite: number = limiteAnalises) {
    if (listaBase.length >= limite) {
      mostrarToast(`Limite de ${limite} análises atingido.`);
      return;
    }
    // `analises` vem da API ordenada por numero_analise DESC, então a posição
    // final do array é a análise 1 — não a mais recente. Buscar pelo maior
    // numero_analise torna a cópia independente da ordenação.
    const ultima = [...listaBase].sort((a, b) => b.numero_analise - a.numero_analise)[0];
    setNumeroAnaliseNova(Math.max(ultima ? ultima.numero_analise : 0, ...puladas.map((x) => x.numero), 0) + 1);
    setAnaliseAtual(null);
    macCarregadoRef.current = false;
    // Análise nova nasce EM BRANCO, herdando apenas os "não se aplica".
    //
    // O "não se aplica" descreve o lote e o tipo de edificação (não é
    // corredor viário, não é tombado, não fica no Setor Central) — isso não
    // muda de uma análise para a outra. Já "conforme"/"não conforme" é juízo
    // sobre a prancha em mãos, e a prancha da análise nova é outra: herdar
    // esses status faria o analista carimbar aprovação em desenho que não
    // reexaminou.
    //
    // Antes daqui a análise nova era cópia integral da anterior. Isso tornava
    // "análise N idêntica à N-1" o estado NORMAL da tela — indistinguível de
    // uma gravação indevida, o que escondeu um clobber real em 26/08/2026.
    // Nascendo em branco, duas análises iguais viram evidência de defeito.
    // Para copiar de propósito existe o botão 📄 ao lado de cada análise.
    const herdados: Record<string, StatusItem> = {};
    Object.entries((ultima?.itens || {}) as Record<string, StatusItem>).forEach(([id, st]) => {
      if (st === "nao_aplica") herdados[id] = "nao_aplica";
    });
    setItens(herdados);
    setFontes({});
    setAceites({});
    setObservacoes("");
    setObservacoesPorAba({});
    // CAU/CREA propagam da análise anterior (mesmo projeto = mesmo RT).
    criandoAnaliseRef.current = false; // libera a trava para criar a nova análise
    setNovaAnalise(true);
    // Reutiliza o checklist da análise anterior sem perguntar
    if (ultima?.modelo_id) {
      setModeloSelecionado({ id: ultima.modelo_id, nome: "", tipo_processo: null, dono_id: null, assunto_id: null });
      carregarItensModelo(ultima.modelo_id);
    } else {
      carregarModelos(tipoProcesso, assuntoId).then(() => setModalModelo(true));
    }
  }

  async function selecionarAnalise(a: any) {
    // Relê a análise do servidor em vez de confiar no objeto da lista em
    // memória. `analises` é carregada uma vez e não acompanha gravações
    // feitas depois — por outra aba, outro dispositivo ou correção direta no
    // banco. Abrir a aba com o objeto velho e mexer em um item só bastava
    // para o autosave regravar o snapshot desatualizado INTEIRO por cima do
    // que estava gravado.
    let alvo = a;
    try {
      const res = await fetch(`/api/analise-regularizacao?codigo=${encodeURIComponent(codigo)}`);
      const json = await res.json();
      if (json.ok) {
        setAnalises(json.data);
        const fresca = json.data.find((x: any) => x.id === a.id);
        if (fresca) alvo = fresca;
      }
    } catch { /* rede fora — segue com o que há em memória */ }

    setNumeroAnaliseNova(null);
    setAnaliseAtual(alvo);
    setItens(alvo.itens || {});
    setFontes(alvo.fontes || {});
    setAceites(alvo.aceites || {});
    setObservacoes(alvo.observacoes || "");
    setObservacoesPorAba(alvo.observacoes_por_aba || {});
    setNumeroRevisao(Number(alvo.numero_revisao) || 1);
    setHistoricoAnalises(alvo.historico_analises || "");
    setNovaAnalise(false);
    macCarregadoRef.current = alvo.mac_carregado === true;
    if (alvo.modelo_id) carregarItensModelo(alvo.modelo_id);
  }

  /**
   * Copia a análise anterior (N-1) por cima da análise N, a pedido explícito.
   *
   * Substitui a cópia automática que existia em `iniciarNovaAnalise`: o
   * atalho continua disponível para quem quer repetir o checklist inteiro,
   * mas agora é um ato deliberado, com confirmação — e não o padrão silencioso.
   */
  async function copiarAnaliseAnterior(n: number) {
    setModalCopiarAnalise(null);
    // Lê a lista fresca do servidor: o cache `analises` pode estar defasado
    // (a análise anterior pode ter sido editada depois de carregada).
    let lista: any[] = analises;
    try {
      const rl = await fetch(`/api/analise-regularizacao?codigo=${encodeURIComponent(codigo)}`);
      const jl = await rl.json();
      if (jl.ok && Array.isArray(jl.data)) lista = jl.data;
    } catch {}
    const anterior = lista.find((a) => a.numero_analise === n - 1);
    const alvo = lista.find((a) => a.numero_analise === n);
    if (!anterior || !alvo) {
      mostrarToast(`❌ Não achei a Análise ${!anterior ? n - 1 : n} para copiar.`);
      return;
    }

    const resPut = await fetch("/api/analise-regularizacao", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: alvo.id,
        itens: anterior.itens || {},
        fontes: anterior.fontes || {},
        aceites: anterior.aceites || {},
        observacoes: anterior.observacoes || "",
        observacoes_por_aba: anterior.observacoes_por_aba || {},
        status: alvo.status || "em_andamento",
        numero_revisao: Number(alvo.numero_revisao) || 1,
        historico_analises: alvo.historico_analises || "",
        mac_carregado: true,
      }),
    });
    const jsonPut = await resPut.json().catch(() => null);
    if (!resPut.ok || !jsonPut?.ok) {
      mostrarToast(`❌ Não foi possível copiar: ${jsonPut?.erro || resPut.status}`);
      return;
    }
    macCarregadoRef.current = true;

    const resLista = await fetch(`/api/analise-regularizacao?codigo=${encodeURIComponent(codigo)}`);
    const jsonLista = await resLista.json();
    if (jsonLista.ok) {
      setAnalises(jsonLista.data);
      const atualizada = jsonLista.data.find((x: any) => x.numero_analise === n);
      if (atualizada) {
        setAnaliseAtual(atualizada);
        setItens(atualizada.itens || {});
        setFontes(atualizada.fontes || {});
        setAceites(atualizada.aceites || {});
        setObservacoes(atualizada.observacoes || "");
        setObservacoesPorAba(atualizada.observacoes_por_aba || {});
      }
    }
    registrar({ modulo: "MAC", acao: "MAC_ANALISE_COPIADA", processo_codigo: codigo, detalhe: { de: n - 1, para: n } });
    mostrarToast(`📄 Análise ${n - 1} copiada para a Análise ${n}.`);
  }

  // Seleciona uma análise existente (numero_analise === n) ou inicia o fluxo
  // de criação se ainda não existir. Os botões 1..5 ficam liberados apenas
  // quando a análise anterior já foi emitida (regra na UI).
  function selecionarOuCriarAnalise(n: number) {
    const existente = analises.find((a) => a.numero_analise === n);
    if (existente) {
      selecionarAnalise(existente);
      return;
    }
    // Defesa em profundidade: o botão já vem `disabled` quando a análise
    // anterior não foi emitida, mas a checagem se repete aqui — nunca criar
    // a próxima análise sem despacho/parecer da anterior.
    const anterior = analises.find((a) => a.numero_analise === n - 1);
    if (n !== 1 && !(anterior && (anterior.numero_despacho || anterior.numero_parecer)) && !puladas.some((x) => x.numero === n - 1)) {
      mostrarToast(`Emita o despacho da Análise ${n - 1} antes de abrir a Análise ${n}.`);
      return;
    }
    // Backend incrementa numero_analise automaticamente; com a regra de
    // liberação sequencial, o próximo será exatamente N.
    iniciarNovaAnalise();
  }

  // Grava uma tag permanente no processo (jsonb processos.tags).
  // Falha silenciosamente — não bloqueia o fluxo principal (download).
  async function gravarTag(tag: {
    tipo: "despacho" | "indeferimento" | "arquivamento" | "laudo";
    numero_analise?: number;
    numero_despacho?: string;
    data?: string;
  }) {
    try {
      await fetch("/api/processo/tag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          codigo,
          tag: {
            ...tag,
            data: tag.data || new Date().toLocaleDateString("pt-BR"),
          },
        }),
      });
    } catch {
      // silencioso
    }
  }

  // Laudo já emitido (tag "laudo" em processos.tags) — pedido do Fábio, 30/09/2026, depois de um
  // laudo emitido por engano: o MAC mostra que o laudo saiu e pergunta antes de emitir de novo.
  const laudoEmitido = (() => {
    const t = (tagsProcesso ?? []).filter((x: any) => x && typeof x === "object" && x.tipo === "laudo").pop();
    return t ? { data: String(t.data || new Date(t.criado_em).toLocaleDateString("pt-BR")), numero_analise: t.numero_analise as number | undefined } : null;
  })();

  // Análise em andamento: a já gravada, ou a que acabou de ser iniciada.
  const numeroAnaliseEmAndamento = analiseAtual?.numero_analise ?? numeroAnaliseNova;

  const naoConformes = checklistItens.filter((i) => itens[i.id] === "nao_conforme");
  const conformes = checklistItens.filter((i) => itens[i.id] === "conforme");
  const naoAplica = checklistItens.filter((i) => itens[i.id] === "nao_aplica");
  const naoRespondidos = checklistItens.filter((i) => !itens[i.id]);

  function temNaoConformeNaAba(idx: number) {
    const temItemNaoConforme = checklistItens.filter((i) => i.grupo === GRUPOS[idx]).some((i) => itens[i.id] === "nao_conforme");
    const temObservacao = !!observacoesPorAba[GRUPOS[idx]]?.trim();
    return temItemNaoConforme || temObservacao;
  }

  const [mostrarBanner, setMostrarBanner] = useState(false);
  const [obsText, setObsText] = useState("");
  const [pendentesLIPItems, setPendentesLIPItems] = useState<{label:string}[]>([]);
  useEffect(() => {
    const items: {label:string}[] = [];
    (Object.entries(dadosLip) as [string, any][]).forEach(([chave, campo]) => {
      if (campo && (!campo.valor || campo.status === "rascunho" || campo.valor?.toLowerCase() === "x")) {
        items.push({ label: rotulosLip[chave] ?? chave.replace(/_/g, " ") });
      }
    });
    setPendentesLIPItems(items);
    setBannerCritico(items.length > 0 ? "ativo" : null);
  }, [dadosLip, rotulosLip]);
  useEffect(() => {
    if (!assuntoId) return;
    let vivo = true;
    fetch(`/api/regularizacao-sei/lip/estrutura?assunto_id=${encodeURIComponent(assuntoId)}`)
      .then((r) => r.json())
      .then((j) => {
        if (!vivo) return;
        const mapa: Record<string, string> = {};
        for (const aba of j?.data || [])
          for (const c of aba.lip_campos || [])
            if (c?.chave && c?.label && !mapa[c.chave]) mapa[c.chave] = c.label;
        setRotulosLip(mapa);
      })
      .catch(() => { /* banner cai no fallback da chave crua */ });
    return () => { vivo = false; };
  }, [assuntoId]);

  useEffect(() => {
    const obs = dadosLip["observacoes"]?.valor;
    if (obs) setObsText(obs);
  }, [dadosLip]);

  if (carregando) {
    return (
      <div className="min-h-screen bg-[var(--bg-primary)] flex items-center justify-center">
        <p className="text-[var(--text-muted)]">Carregando...</p>
      </div>
    );
  }

  async function handleDespachoInterno() {
    setGerandoDI(true);
    try {
      const res = await fetch("/api/despacho-interno", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codigo, tipoProcesso: tipoProcesso || "regularizacao", numeroDespacho: numDI, data: dataDI, destino: destinoDI === "outro" ? destinoCustomDI : destinoDI, corpo: corpoDI, assunto_id: assuntoId, pendencias_lip: pendenciasLip, numero_analise: analiseAtual?.numero_analise, analise_id: analiseAtual?.id, padrao_id: padraoSelecionadoDI || null, padrao_titulo: padroesDI.find(p => p.id === padraoSelecionadoDI)?.titulo || null }),
      });
      if (!res.ok) throw new Error("Erro");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url;
      a.download = `DespachoInterno_${codigo}_${numDI}.docx`; a.click();
      URL.revokeObjectURL(url); setModalDespachoInterno(false);
      registrar({ modulo: "DESPACHO", acao: "DESPACHO_INTERNO_GERADO", processo_codigo: codigo, detalhe: { numero: numDI } });

      // Consome o número SOMENTE após o download bem-sucedido (peek não commita)
      // — e nunca na reemissão, onde o número já foi consumido na primeira vez.
      const _numCommitDI = parseInt(numDI, 10);
      if (_numCommitDI > 0) {
        if (!reemitindoDI) {
          let _commitOkDI = false;
          for (let _t = 1; _t <= 3 && !_commitOkDI; _t++) {
            try {
              const _rc = await fetch(`/api/numeracao/proximo?tipo=despacho&processo=${encodeURIComponent(codigo)}&modo=commit&numero=${encodeURIComponent(_numCommitDI)}&documento=despacho_interno${analiseAtual?.id ? `&analise_id=${encodeURIComponent(analiseAtual.id)}&analise_numero=${analiseAtual.numero_analise}` : ""}`, { credentials: "include" });
              if (_rc.ok || _rc.status === 409) { _commitOkDI = true; break; }
            } catch { /* rede — tenta de novo */ }
            if (_t < 3) await new Promise((r) => setTimeout(r, _t * 800));
          }
          if (!_commitOkDI) mostrarToast("⚠️ Despacho interno gerado, mas a numeração não foi confirmada. Confira antes de gerar o próximo.");
        }
        setAnaliseAtual((prev: any) => prev ? { ...prev, numero_despacho_interno: numDI } : prev);
      }
      const dlFresh = await fetch(`/api/regularizacao-sei/processo/carregar?id=${encodeURIComponent(codigo)}${tipoProcesso ? `&tipo=${encodeURIComponent(tipoProcesso)}` : ""}`, { credentials: "include" }).then(r => r.json()).then(j => j?.data?.dados || j?.dados || {}).catch(() => ({}));
      fetch("/api/mrp/registros", {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          processo_codigo: codigo,
          tipo_despacho: "DESPACHO_INTERNO",
          numero_despacho: numDI,
          area_construida: parseAreaBR(dlFresh?.areaTotal?.valor),
          interessado: dlFresh?.proprietario?.valor ?? null,
          bairro: dlFresh?.bairro?.valor ?? null,
          numero_sei: dlFresh?.processo?.valor ?? codigo,
          numero_fisico: dlFresh?.processoFisico?.valor ?? null,
          assunto_id: assuntoId,
          tipo_processo: tipoProcesso || null,
          auto_gerado: true,
        }),
      }).then(async r => { const j = await r.json(); console.log("[MRP-AUTO]", r.status, JSON.stringify(j)); }).catch(e => console.error("[MRP-AUTO] ERRO:", e?.message));
    } catch { alert("Erro ao gerar despacho interno"); } finally { setGerandoDI(false); }
  }

  /**
   * LER ARQUIVOS INDIVIDUAIS do MAC — cada arquivo passa pelo mesmo `/api/regularizacao-sei/mac/p3`
   * do botão único, um de cada vez; os itens são mesclados sem sobrescrever o
   * que o analista já respondeu (`if (prev[id] == null)`), igual ao botão
   * único já fazia — só que agora somando o que cada documento contribui.
   */
  async function processarArquivosIndividuaisP3() {
    const arquivos = arquivosP3Individual;
    if (arquivos.length === 0 || !modoP3Individual) return;
    // Botão Processar só habilita com o modo escolhido — não há branch "sem escolha".
    const modoFinal: "substituir" | "sugerir" = modoP3Individual;
    setModalP3Individual(false);
    const _inicio = Date.now();
    const _dataLeitura = new Date().toLocaleString("pt-BR");
    try {
      setAnalisandoP2(true);
      setOrigemLeituraP3("individual");
      setTimerP2(0);
      timerP2Ref.current = setInterval(() => setTimerP2((t) => t + 1), 1000);

      const itensAcumulados: Record<string, StatusItem> = {};
      const fontesAcumuladas: Record<string, "p2"> = {};
      const documentosTodos: any[] = [];
      const incompatTodas: string[] = [];
      /** Mantido vazio: numa chamada só, com todos os documentos vistos juntos pelo modelo,
       * não há mais como dois arquivos responderem o mesmo item de formas diferentes — o que
       * causava conflito era cada arquivo ser lido isolado dos outros. Ver [[urbis_fatiador...]]
       * e a auditoria de 16/09/2026 (15 conflitos em 24 arquivos, resolvida por este código). */
      const conflitos: string[] = [];
      let totalPreenchidos = 0;

      // Manda TODOS os arquivos marcados numa chamada só (`files`, plural) — desde 16/09/2026.
      // Antes disso era 1 chamada por arquivo em fila, cada uma sem ver os outros documentos:
      // além de lento (soma o tempo de todas), o modelo não conseguia cruzar informação entre
      // arquivos, o que gerava respostas divergentes pro mesmo item. Ver app/api/regularizacao-sei/mac/p3/route.ts.
      const totalBytes = arquivos.reduce((soma, a) => soma + a.size, 0);
      if (totalBytes > LIMITE_BYTES_PLATAFORMA) {
        throw new Error(`Os ${arquivos.length} arquivos somam ${(totalBytes / 1024 / 1024).toFixed(0)}MB — acima de ${LIMITE_BYTES_PLATAFORMA / 1024 / 1024}MB o servidor não aceita numa leitura só. Leia em dois lotes menores.`);
      }
      // Aviso de modelo caro segue o MAIOR arquivo, não a soma — tem que bater com o critério
      // real usado pela rota (app/api/regularizacao-sei/mac/p3/route.ts), senão o toast avisa custo que não
      // vai acontecer (ou fica calado quando vai).
      const maiorArquivo = Math.max(...arquivos.map((a) => a.size));
      const avisoModelo = avisoModeloArquivoGrande(maiorArquivo);
      if (avisoModelo) mostrarToast(`⚠️ ${avisoModelo}`);
      setProgressoP2(15);
      mostrarToast(`📎 Lendo ${arquivos.length} arquivo(s) juntos...`);

      const fd = new FormData();
      arquivos.forEach((arquivo) => fd.append("files", arquivo));
      fd.append("codigo", codigo);
      fd.append("checklistItens", JSON.stringify(
        checklistItens.map((it) => ({ id: it.id, texto: it.texto, grupo: it.grupo }))
      ));
      if (analiseAtual?.id) fd.append("analiseId", analiseAtual.id);
      if (assuntoId) fd.append("assunto_id", assuntoId);
      const res = await fetch("/api/regularizacao-sei/mac/p3", { method: "POST", body: fd, signal: novoAbortP2() });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        // Mesmo achado do "LER PROCESSO" (08/09/2026, linha ~2388): Railway serve por HTTP/2,
        // `res.statusText` vem sempre vazio — sem isso a mensagem virava "falha na leitura"
        // genérico, escondendo se foi timeout de proxy (502/504) ou falha da própria rota.
        throw new Error(`${json?.erro || `HTTP ${res.status}` || "falha na leitura"}`);
      }

      Object.entries(json.itens || {}).forEach(([id, status]) => {
        if (status == null) return;
        itensAcumulados[id] = status as StatusItem;
        fontesAcumuladas[id] = "p2";
      });
      if (Array.isArray(json.documentos)) documentosTodos.push(...json.documentos);
      if (Array.isArray(json.incompatibilidades)) incompatTodas.push(...json.incompatibilidades);

      setProgressoP2(95);
      setItens((prev) => {
        const novo = { ...prev };
        Object.entries(itensAcumulados).forEach(([id, status]) => {
          if (modoFinal === "substituir" || prev[id] == null) novo[id] = status;
        });
        return novo;
      });
      setFontes((prev) => ({ ...prev, ...fontesAcumuladas }));
      setAceites((prev) => {
        const novo = { ...prev };
        Object.keys(fontesAcumuladas).forEach((id) => { novo[id] = false; });
        return novo;
      });
      totalPreenchidos = Object.keys(itensAcumulados).length;

      const _fmtDoc = (d: any): string => {
        if (!d) return "";
        if (typeof d === "string") return d;
        const nome = d.nome || d.tipo || d.documento || d.descricao || "Documento";
        const sei = d.sei || d.numero_sei || d.numeroSei || d.numero || null;
        const pag = d.pagina || d.paginas || d.pag || null;
        const partes: string[] = [];
        if (sei) partes.push(`SEI ${sei}`);
        if (pag) partes.push(`pág. ${pag}`);
        return partes.length ? `${nome} (${partes.join(", ")})` : String(nome);
      };
      const incompatUnicas = Array.from(new Set(incompatTodas.filter(Boolean).map(String)));
      const _seg = Math.round((Date.now() - _inicio) / 1000);
      const _min = String(Math.floor(_seg / 60)).padStart(2, "0");
      const _ss = String(_seg % 60).padStart(2, "0");
      const nomeArquivos = arquivos.map((a) => a.name).join(", ");
      const _obsLeitura =
        `━━━ LEITURA DO PROCESSO (MAC) ━━━\n` +
        `✅ Status: LEITURA CONCLUÍDA | ${_dataLeitura} | Modo: ${modoFinal.toUpperCase()} | Duração: ${_min}:${_ss} | ${totalPreenchidos} item(ns) ${modoFinal === "substituir" ? "sobrescrito(s)" : "sugerido(s)"}\n` +
        `📎 Arquivos (${arquivos.length}): ${nomeArquivos}\n` +
        `📄 Documentos analisados (${documentosTodos.length}):\n${documentosTodos.length ? documentosTodos.map((d) => `  • ${_fmtDoc(d)}`).join("\n") : "  • (mapa de documentos não retornado pela IA)"}\n` +
        `🔎 Incompatibilidades:\n${incompatUnicas.length ? incompatUnicas.map((p) => `  ⚠ ${p}`).join("\n") : "  • Nenhuma incompatibilidade apontada pela IA."}` +
        (conflitos.length
          ? `\n⚖️ Itens com resposta divergente entre documentos (ficou a 1ª, confira):\n${conflitos.map((c) => `  • ${c}`).join("\n")}`
          : "");
      setObservacoes((prev: string) => prev ? prev + "\n\n" + _obsLeitura : _obsLeitura);
      macCarregadoRef.current = true;
      registrar({ modulo: "MAC", acao: "MAC_ANALISE_IA_CONCLUIDA", processo_codigo: codigo, origem: "IA", detalhe: { itens_sugeridos: totalPreenchidos, arquivos: arquivos.length } });
      mostrarToast(`🤖 ${arquivos.length} arquivo(s) lido(s), ${totalPreenchidos} item(ns) sugerido(s) — revise e aceite.`);
    } catch (err: any) {
      if (pararP2Ref.current) err = new Error("Leitura interrompida pelo analista (botão Parar leitura).");
      const _seg = Math.round((Date.now() - _inicio) / 1000);
      const _min = String(Math.floor(_seg / 60)).padStart(2, "0");
      const _ss = String(_seg % 60).padStart(2, "0");
      const _obsErro =
        `━━━ LEITURA DO PROCESSO (MAC) ━━━\n` +
        `❌ Status: ERRO NA LEITURA | ${_dataLeitura} | Duração até o erro: ${_min}:${_ss}\n` +
        `⚠ Motivo: ${err?.message || "falha desconhecida"}`;
      setObservacoes((prev: string) => prev ? prev + "\n\n" + _obsErro : _obsErro);
      mostrarToast(pararP2Ref.current ? "⏹ Leitura interrompida." : `Erro: ${err?.message || "falha"}`);
    } finally {
      if (timerP2Ref.current) { clearInterval(timerP2Ref.current); timerP2Ref.current = null; }
      setProgressoP2(0);
      setTimerP2(0);
      setAnalisandoP2(false);
      setOrigemLeituraP3(null);
      setArquivosP3Individual([]);
      setModoP3Individual(null);
    }
  }


  return (
    <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)] flex flex-col">
      {(pendentesLIPItems.length > 0 || naoRespondidos.length > 0) && (
        <div style={{ position:"sticky", top:0, zIndex:100 }}>
          <div
            onClick={() => setMostrarBanner((v) => !v)}
            style={{ cursor:"pointer", background:"var(--error)", color:"var(--accent-fg)", padding:"10px 16px", fontSize:13, fontWeight:600, borderBottom:"2px solid var(--border-strong)", display:"flex", justifyContent:"space-between", alignItems:"center" }}
          >
            <span>
              {pendentesLIPItems.length > 0 && `⚠ LIP: ${pendentesLIPItems.map((p) => p.label).join(", ")}. `}
              {naoRespondidos.length > 0 && `⬜ ${naoRespondidos.length} não verificado(s) no MAC. `}
            </span>
            <span style={{ marginLeft:12, whiteSpace:"nowrap" }}>{mostrarBanner ? "▲ Fechar" : "▼ Ver itens"}</span>
          </div>
          {mostrarBanner && (
            <div style={{ background:"#7f1d1d", borderBottom:"2px solid var(--border-strong)", padding:"8px 16px 12px", maxHeight:"40vh", overflowY:"auto" }}>
              {pendentesLIPItems.length > 0 && (
                <div style={{ marginBottom:10 }}>
                  <p style={{ fontSize:11, color:"#fca5a5", fontWeight:700, marginBottom:4, textTransform:"uppercase" }}>Campos LIP em rascunho</p>
                  <div style={{ display:"flex", flexWrap:"wrap", gap:6 }}>
                    {pendentesLIPItems.map((p, i) => (
                      <a key={i} href={`/lip-regularizacao-sei/${codigo}`}
                        style={{ fontSize:12, color:"white", background:"rgba(255,255,255,0.2)", borderRadius:4, padding:"3px 10px", textDecoration:"none", fontWeight:600 }}>
                        {p.label} →
                      </a>
                    ))}
                  </div>
                </div>
              )}
              {naoRespondidos.length > 0 && (
                <div>
                  <p style={{ fontSize:11, color:"#fca5a5", fontWeight:700, marginBottom:4, textTransform:"uppercase" }}>Não verificados no MAC</p>
                  <div style={{ display:"flex", flexDirection:"column", gap:3 }}>
                    {naoRespondidos.map((item) => {
                      const grupoIdx = GRUPOS.indexOf(item.grupo);
                      return (
                        <button key={item.id}
                          onClick={() => { setAbaAtual(grupoIdx >= 0 ? grupoIdx : 0); setMostrarBanner(false); }}
                          style={{ fontSize:11, color:"white", textAlign:"left", background:"rgba(255,255,255,0.15)", borderRadius:4, padding:"4px 10px", cursor:"pointer", border:"none", width:"100%" }}>
                          ❌ <strong>[{item.grupo}]</strong> {item.texto.length > 100 ? item.texto.slice(0,100)+"…" : item.texto}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-[var(--bg-card)] border border-[var(--border)] text-[var(--text-primary)] px-5 py-3 rounded-xl shadow-2xl text-sm">
          {toast}
        </div>
      )}

      {/* MODAL SELEÇÃO DE MODELO */}
      {modalModelo && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl p-6 w-full max-w-lg shadow-2xl">
            <div className="mb-5">
              <h2 className="text-[var(--text-primary)] font-bold text-lg mb-1">📋 Selecione o Checklist</h2>
              <p className="text-[var(--text-muted)] text-sm">Escolha o modelo de checklist para esta análise</p>
            </div>

            <div className="flex flex-col gap-2 max-h-80 overflow-y-auto">
              {modelos.map((m) => (
                <button key={m.id}
                  onClick={() => setModeloSelecionado(m)}
                  className={`flex items-start gap-3 p-4 rounded-xl border text-left transition-colors ${
                    modeloSelecionado?.id === m.id
                      ? "bg-[var(--accent)] border-[var(--accent-hover)] text-[var(--accent-fg)]"
                      : "bg-[var(--bg-secondary)] border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--bg-card-hover)]"
                  }`}>
                  <div className="flex-1">
                    <p className="font-semibold text-sm">
                      {m.dono_id === null ? "⭐ " : "👤 "}{m.nome}
                    </p>
                    {m.tipo_processo && (
                      <p className="text-xs opacity-60 mt-0.5">{m.tipo_processo}</p>
                    )}
                    {m.dono_id === null && (
                      <p className="text-xs text-[var(--warning)] mt-0.5">Padrão global</p>
                    )}
                  </div>
                  {modeloSelecionado?.id === m.id && (
                    <span className="text-blue-400 text-lg">✓</span>
                  )}
                </button>
              ))}
            </div>

            {numeracaoBloqueio && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-3 mb-2 text-xs text-red-700 font-medium">
                ⚠ Emissão bloqueada: {numeracaoBloqueio}
              </div>
            )}
            <div className="flex gap-3 mt-6">
              <button
                onClick={confirmarModelo}
                disabled={!modeloSelecionado}
                className="flex-1 bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 disabled:cursor-not-allowed text-[var(--accent-fg)] font-bold py-2.5 rounded-lg text-sm transition-colors">
                Usar este checklist →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL GERAR DESPACHO */}
      {modalDespacho && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl p-6 w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-[var(--text-primary)] font-bold text-lg">
                {reemitindo
                  ? (tipoDespacho === "arquivamento" ? "🔄 Reemitir Arquivamento" : "🔄 Reemitir Despacho")
                  : (tipoDespacho === "arquivamento" ? "🗂️ Gerar Arquivamento" : "📄 Gerar Despacho")}
              </h2>
              <button onClick={() => setModalDespacho(false)} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] text-xl">✕</button>
            </div>
            <div className="flex flex-col gap-4">
              {reemitindo && (
                <div className="rounded-lg border border-[var(--accent)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                  Reemissão da <strong className="text-[var(--text-primary)]">Análise {analiseAtual?.numero_analise}</strong>: o número
                  não muda e a numeração não avança. O documento sai com o
                  checklist <strong className="text-[var(--text-primary)]">como está agora</strong>.
                </div>
              )}
              <div className="flex flex-col gap-1">
                <label className="text-xs text-[var(--text-muted)] font-semibold uppercase tracking-wide">{tipoDespacho === "arquivamento" ? "Número do Parecer" : "Número do Despacho"}</label>
                {numeracaoCarregando ? (
                  <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm text-[var(--text-muted)]">Buscando número…</div>
                ) : numeracaoBloqueio ? (
                  <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-xs text-red-700 font-medium">
                    ⚠ {numeracaoBloqueio}
                  </div>
                ) : (
                  <input
                    type="text"
                    value={numeroDespacho}
                    onChange={(e) => setNumeroDespacho(e.target.value.replace(/\D/g, ""))}
                    placeholder="—"
                    className="bg-[var(--bg-secondary)] border border-[var(--accent)] rounded-lg px-3 py-2 text-sm font-bold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                )}
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs text-[var(--text-muted)] font-semibold uppercase tracking-wide">Data de emissão</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={dataEmissao}
                  onChange={(e) => setDataEmissao(mascararDataBR(e.target.value))}
                  placeholder="dd/mm/aaaa"
                  className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm font-bold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
                <span className="text-[10px] text-[var(--text-muted)]">Vai para o documento, a tag da pilha e o MRP.</span>
              </div>

              {tipoDespacho === "despacho" && (
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-[var(--text-muted)] font-semibold uppercase tracking-wide">Usar um padrão (opcional)</label>
                  <select value={padraoSelecionadoExterno} onChange={e => setPadraoSelecionadoExterno(e.target.value)}
                    className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]">
                    <option value="">Nenhum — usar itens do checklist</option>
                    {padroesExterno.map(p => <option key={p.id} value={p.id}>{p.titulo}</option>)}
                  </select>
                  {padraoSelecionadoExterno && (
                    <span className="text-[10px] text-amber-500">⚠ Com um padrão selecionado, os itens não-conformes do checklist NÃO entram no documento — só o texto do padrão.</span>
                  )}
                </div>
              )}

            </div>
            {confirmarNaoRespondidos && (
              <div className="bg-[#FEF9C3] border border-[#CA8A04] rounded-lg p-3 mb-2">
                <p className="text-xs text-[#92400E] font-semibold mb-2">⚠ {naoRespondidos.length} item(ns) não verificado(s) no MAC. Gerar mesmo assim?</p>
                <div className="flex gap-2">
                  <button onClick={() => { setConfirmarNaoRespondidos(false); gerarDespacho(); }} disabled={!!numeracaoBloqueio}
                    className="flex-1 bg-[#CA8A04] hover:bg-[#A16207] text-white font-bold py-1.5 rounded text-xs disabled:opacity-50">
                    Gerar mesmo assim
                  </button>
                  <button onClick={() => { setConfirmarNaoRespondidos(false); setModalDespacho(false); }}
                    className="flex-1 bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text-secondary)] font-bold py-1.5 rounded text-xs">
                    Voltar e analisar
                  </button>
                </div>
              </div>
            )}
            <div className="flex gap-3 mt-6">
              <button onClick={() => { if (naoRespondidos.length > 0 && !confirmarNaoRespondidos) { setConfirmarNaoRespondidos(true); } else { setConfirmarNaoRespondidos(false); gerarDespacho(); } }} disabled={gerandoDespacho}
                className="flex-1 bg-[var(--ia)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white font-bold py-2.5 rounded-lg text-sm transition-colors">
                {gerandoDespacho ? "⏳ Gerando..." : "📄 Gerar e Baixar"}
              </button>
              <button onClick={() => setModalDespacho(false)}
                className="bg-[var(--bg-secondary)] hover:bg-[var(--border)] text-[var(--text-secondary)] font-bold py-2.5 px-4 rounded-lg text-sm transition-colors">
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CABEÇALHO */}
      <div className="bg-[var(--bg-card)] border-b border-[var(--border)] px-6 py-4">
        <div className="flex items-center justify-between gap-4 mb-3">
          <div className="flex items-center gap-3">
            <button onClick={() => { if (confirmarSaidaMac()) router.push("/"); }}
              className="bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] px-3 py-1.5 rounded text-sm font-medium transition-colors">
              🏠 Home
            </button>
            <button onClick={async () => { if (!confirmarSaidaMac()) return; await fetch("/api/auth/logout", { method: "POST" }); router.push("/login"); }}
              className="bg-[var(--error-bg)] hover:bg-[var(--error)] hover:text-white text-[var(--error)] px-3 py-1.5 rounded text-sm font-medium transition-colors">
              🚪 Sair
            </button>
            <button onClick={() => { if (confirmarSaidaMac()) router.push("/processos"); }}
              className="bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] px-3 py-1.5 rounded text-sm font-medium transition-colors">
              ← Pilha de Processo
            </button>
                        <button onClick={() => { if (!confirmarSaidaMac()) return; void salvarSilencioso("em_andamento").then(() => router.push(`/lip-regularizacao-sei/${encodeURIComponent(codigo)}`)); }}
              className="bg-[var(--primary)] hover:bg-[var(--accent-hover)] text-white font-bold px-3 py-1.5 rounded text-sm transition-colors">
              ← LIP
            </button>
            <button onClick={() => window.open(`/lip-regularizacao-sei/${codigo}`, "_blank")}
              className="bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] px-3 py-1.5 rounded text-sm font-medium transition-colors border border-[var(--border)]">
              🔍 Ver LIP ↗
            </button>
            
            <button
              className="bg-[var(--primary)] hover:bg-[var(--accent-hover)] text-white font-bold px-3 py-1.5 rounded text-sm transition-colors"
              onClick={async () => {
                setNumDIBloqueio(null);
                // Reemissão: só dentro de 15 min da emissão original — depois
                // disso pede número novo. O criado_em vem do MDP porque é o
                // único timestamp real do despacho interno já emitido.
                let _reaproveitarDI = false;
                if (analiseAtual?.numero_despacho_interno) {
                  try {
                    const _rm = await fetch(`/api/mdp?processo=${encodeURIComponent(codigo)}`, { credentials: "include" });
                    const _jm = await _rm.json();
                    const _regDI = (_jm?.data || []).find((r: any) => r.tipo === "interno" && String(r.numero) === String(analiseAtual.numero_despacho_interno));
                    if (_regDI?.criado_em && (Date.now() - new Date(_regDI.criado_em).getTime()) / 60000 <= 15) {
                      _reaproveitarDI = true;
                    }
                  } catch { /* falha na checagem — segue pro caminho de número novo */ }
                }
                if (_reaproveitarDI) {
                  setReemitindoDI(true);
                  setNumDI(String(analiseAtual.numero_despacho_interno));
                  setNumDIBloqueio(null);
                } else {
                  setReemitindoDI(false);
                  try {
                    const _r = await fetch(`/api/numeracao/proximo?tipo=despacho&processo=${encodeURIComponent(codigo)}&modo=peek`, { credentials: "include" });
                    const _j = await _r.json();
                    if (_j.ok) { setNumDI(String(_j.numero).padStart(3, "0")); setNumDIBloqueio(null); }
                    else { setNumDI(""); setNumDIBloqueio(_j.esgotado ? "Faixa de despachos esgotada. Acesse Configurações → Numeração." : "Nenhuma faixa de despacho cadastrada. Acesse Configurações → Numeração."); }
                  } catch { setNumDI(""); setNumDIBloqueio("Erro ao buscar número de despacho."); }
                }
                setModalDespachoInterno(true);
              }}>
              {analiseAtual?.numero_despacho_interno ? `🔄 Despacho Interno nº ${analiseAtual.numero_despacho_interno}` : "📨 Despacho Interno"}
            </button>
            {isAdmin && (
              <button onClick={() => router.push("/admin/checklists")}
                className="bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] px-3 py-1.5 rounded text-sm font-medium transition-colors">
                ⚙️ Gerenciar Checklist
              </button>
            )}
            <button
              type="button"
              onClick={() => setModalExportar(true)}
              disabled={!analiseAtual?.id && analises.length === 0}
              className="bg-[var(--primary)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white font-bold px-3 py-1.5 rounded text-sm transition-colors">
              📊 Exportar Excel
            </button>
            <button
              type="button"
              onClick={() => setModalImportar(true)}
              disabled={importando || (!analiseAtual?.id && analises.length === 0)}
              className="bg-[var(--primary)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white font-bold px-3 py-1.5 rounded text-sm transition-colors">
              {importando ? "⏳ Importando..." : "📥 Importar Excel"}
            </button>
            <input
              ref={inputImportRef}
              type="file"
              accept=".xlsx"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) { importarExcel(f, importScope); }
              }}
            />
            <div>
              <h1 className="text-xl font-bold">🔍 MAC — Módulo de Análises e Conformidades</h1>
              <p className="text-[var(--text-muted)] text-xs">{assuntoNome}</p>
              <div className="text-xs h-4 mt-0.5">{statusSalvo==="pendente"&&<span className="text-[var(--warning)]">● Alterações não salvas</span>}{statusSalvo==="salvando"&&<span className="text-[var(--warning)] animate-pulse">⏳ Salvando...</span>}{statusSalvo==="salvo"&&<span className="text-[var(--success)]">✓ Salvo automaticamente</span>}{statusSalvo==="erro"&&<span className="text-[var(--error)]">✗ Erro ao salvar</span>}</div>
              <p className="text-sm"><span className="text-[var(--text-muted)]">{perfilDe(numeracao).rotulo}: </span><span className="text-[var(--accent)] font-mono">{codigo}</span></p>
{dadosLip?.proprietario?.valor && (
  <p className="text-[var(--text-muted)] text-xs mt-0.5">{dadosLip.proprietario.valor}</p>
)}
{numeroAnaliseEmAndamento && (() => {
  // Uma análise pode ter emitido despacho E parecer — são séries distintas.
  const emitidos = [
    analiseAtual?.numero_despacho ? `Despacho nº ${analiseAtual.numero_despacho}` : null,
    analiseAtual?.numero_despacho_interno ? `Despacho Interno nº ${analiseAtual.numero_despacho_interno}` : null,
    analiseAtual?.numero_parecer ? `Parecer nº ${analiseAtual.numero_parecer}` : null,
  ].filter(Boolean);
  /**
   * Data da conclusão — 08/09/2026, pedido do Fábio: "tem que aparecer a data ali verdinho que
   * foi concluída a análise 1". Vem da TAG do processo (a mesma data que a Pilha mostra ao lado
   * do documento), não de `atualizado_em`: `atualizado_em` muda a cada mexida posterior na
   * análise, e "quando foi concluída" tem que ser a data em que o documento saiu.
   */
  const tagDestaAnalise = (tagsProcesso ?? []).find(
    (t: any) => t && typeof t === "object" && Number(t.numero_analise) === Number(numeroAnaliseEmAndamento),
  );
  const dataConclusao = tagDestaAnalise?.data || tagDestaAnalise?.criado_em || null;
  const dataFormatada = dataConclusao
    ? (/^\d{2}\/\d{2}\/\d{4}$/.test(String(dataConclusao))
        ? String(dataConclusao)
        : new Date(dataConclusao).toLocaleDateString("pt-BR"))
    : null;
  return emitidos.length > 0 ? (
    <p className="text-[var(--success)] text-xs font-bold mt-0.5">
      Análise {numeroAnaliseEmAndamento} concluída{dataFormatada ? ` em ${dataFormatada}` : ""} — {emitidos.join(" e ")}
    </p>
  ) : (
    <p className="text-[var(--accent)] text-xs font-bold mt-0.5">
      Análise {numeroAnaliseEmAndamento} em andamento
      {analiseAtual ? "" : " (não salva)"}
    </p>
  );
})()}
{laudoEmitido && (
  <p className="text-[var(--success)] text-xs font-bold mt-0.5">
    📊 Laudo emitido em {laudoEmitido.data}{laudoEmitido.numero_analise ? ` (Análise ${laudoEmitido.numero_analise})` : ""}
  </p>
)}
{modeloSelecionado && (
  <p className="text-[var(--text-muted)] text-xs mt-0.5">📋 {modeloSelecionado.nome}</p>
)}
            </div>
          </div>

        </div>

        {(() => {
        const itensRespondidos = checklistItens.filter((i: any) => itens[i.id]);
        const itensAceitosIA = itensRespondidos.filter((i: any) => aceites[i.id] === true);
        const pctMacIA = itensRespondidos.length > 0 ? Math.round((itensAceitosIA.length / itensRespondidos.length) * 100) : 0;
        const cor = pctMacIA >= 70 ? "#22c55e" : pctMacIA >= 40 ? "#eab308" : "#ef4444";
        const circ = 2 * Math.PI * 38;
        return (
          <div style={{ position: "fixed", top: 60, right: 16, display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
            <svg width="90" height="90" viewBox="0 0 90 90">
              <circle cx="45" cy="45" r="38" fill="none" stroke="var(--border)" strokeWidth="8"/>
              <circle cx="45" cy="45" r="38" fill="none"
                stroke={cor} strokeWidth="8"
                strokeDasharray={`${(pctMacIA / 100) * circ} ${circ}`}
                strokeLinecap="round"
                transform="rotate(-90 45 45)"
              />
              <text x="45" y="49" textAnchor="middle" fontSize="20" fontWeight="bold" fill={cor}>
                {pctMacIA}%
              </text>
            </svg>
            <span style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>Monitor IA</span>
            <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 4 }}>
              <a href="https://www.ilovepdf.com/pt/comprimir_pdf" target="_blank" rel="noopener noreferrer"
                style={{ fontSize: 11, color: "var(--text-muted)", display: "flex", alignItems: "center", gap: 4, textDecoration: "none" }}
                onMouseEnter={e => (e.currentTarget.style.color = "var(--accent)")}
                onMouseLeave={e => (e.currentTarget.style.color = "var(--text-muted)")}>
                <span>🗜️</span><span>Comprimir PDF</span>
              </a>
            </div>
          </div>
        );
      })()}
      <div className="flex flex-wrap items-center gap-4 text-xs mb-3">
          <span className="flex items-center gap-1"><span className="bg-[#ECFDF5] border border-[#059669] text-[#059669] px-2 py-0.5 rounded font-bold">✅</span> <span className="text-[var(--text-secondary)]">Conforme</span></span>
          <span className="flex items-center gap-1"><span className="bg-[#FEF2F2] border border-[#DC2626] text-[#DC2626] px-2 py-0.5 rounded font-bold">❌</span> <span className="text-[var(--text-secondary)]">Não Conforme</span></span>
          <span className="flex items-center gap-1"><span className="bg-[#EFF6FF] border border-[#2563EB] text-[#2563EB] px-2 py-0.5 rounded font-bold">⬜</span> <span className="text-[var(--text-secondary)]">Não se Aplica</span></span>
          <a href="https://www.ilovepdf.com/pt/comprimir_pdf" target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--accent)] transition-colors">
            <span>🗜️</span><span>Comprimir PDF</span>
          </a>
        </div>

        <div className="mt-2 flex flex-col gap-1">
          <label className="text-[var(--text-muted)] text-xs font-semibold uppercase tracking-wide">
            Observações das análises
          </label>
          <textarea
            value={historicoAnalises}
            onChange={(e) => setHistoricoAnalises(e.target.value)}
            onBlur={() => void salvarSilencioso()}
            placeholder="Ex: 1ª análise: Analista João — 2ª análise: Analista Maria"
            rows={2}
            className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded px-2 py-1 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] resize-none"
          />
        </div>



      </div>

      <div className="flex flex-1 gap-0 overflow-hidden">
        {abaAtual === GRUPOS.length && !(MUITOS_GRUPOS && verIndice) && (
          <div className="flex-1 flex flex-col overflow-y-auto px-6 pb-6 pt-4 gap-3">
            <p className="text-xs text-[var(--text-muted)] font-semibold uppercase tracking-wide mb-1">📝 Observações do MAC</p>
            <textarea value={observacoes} onChange={(e) => setObservacoes(e.target.value)} rows={20}
              className="flex-1 w-full bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] resize-vertical" />
            <button onClick={() => salvarSilencioso("em_andamento", false, true).then(() => mostrarToast("✅ Observações do MAC salvas!"))}
              className="bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white px-4 py-2 rounded text-sm font-medium transition-colors w-fit">
              💾 Salvar Observações
            </button>
          </div>
        )}
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Progresso da leitura (LER PROCESSO ou LER ARQUIVOS INDIVIDUAIS) — fica
              ACIMA das abas de propósito, porque antes vivia dentro do container que
              some quando a aba OBS está selecionada: o analista trocava de aba durante
              a leitura e perdia a barra inteira. Aqui é visível não importa a aba. */}
          {/* Fase 9B — a leitura combinada do LIP (LER PROCESSO) já pode ter sugerido este
              checklist. Fica ACIMA das abas pelo mesmo motivo da barra de progresso: visível não
              importa em qual aba o analista está. Nunca aplica sozinha. */}
          {sugestaoLeituraUnica && (
            <div className="flex items-center justify-between gap-3 mx-6 mt-3 px-4 py-2.5 rounded-lg border border-[var(--accent)] bg-[var(--bg-secondary)] text-sm">
              <span className="text-[var(--text-primary)]">
                🤖 A leitura do LIP já sugeriu {Object.keys(sugestaoLeituraUnica.itens).length} item(ns) deste checklist.
              </span>
              <span className="flex gap-2 shrink-0">
                <button onClick={aplicarSugestaoLeituraUnica} disabled={aplicandoSugestaoLeituraUnica}
                  className="bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50">
                  Aplicar sugestão
                </button>
                <button onClick={dispensarSugestaoLeituraUnica}
                  className="bg-transparent border border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--bg-card-hover)] text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors">
                  Dispensar
                </button>
              </span>
            </div>
          )}
          {progressoP2 > 0 && (
            <div className="flex flex-col gap-1 px-6 pt-3">
              <div className="flex justify-between text-xs text-indigo-300 font-semibold">
                <span>🤖 {origemLeituraP3 === "individual" ? "Lendo arquivos individuais com IA..." : "Analisando PDF com IA..."}</span>
                <span className="flex gap-2">
                  <span>{progressoP2}%</span>
                  <span className="text-[var(--text-muted)]">{String(Math.floor(timerP2/60)).padStart(2,"0")}:{String(timerP2%60).padStart(2,"0")}</span>
                  <button type="button" onClick={pararLeituraMac} className="px-2 py-0.5 rounded text-xs font-bold bg-red-600 hover:bg-red-700 text-white" title="Interrompe a leitura em andamento; nada é aplicado nos itens">⏹ Parar leitura</button>
                </span>
              </div>
              <div className="w-full bg-[var(--bg-secondary)] rounded-full h-2">
                <div className="bg-[var(--primary)] h-2 rounded-full transition-all duration-300" style={{ width: `${progressoP2}%` }} />
              </div>
            </div>
          )}
          {/* ABAS — sempre visíveis */}
          {MUITOS_GRUPOS && !verIndice && (
            <div className="flex items-center gap-3 px-6 pt-4 pb-2 bg-[var(--bg-primary)]">
              <button onClick={() => { void salvarSilencioso(); setVerIndice(true); }}
                className="px-3 py-1.5 rounded text-sm font-medium bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:bg-[var(--bg-card-hover)] transition-colors">← Índice</button>
              <span className="font-bold text-[var(--text-primary)] truncate">{abaAtual === GRUPOS.length ? "📝 OBS" : grupoAtual}</span>
            </div>
          )}
          {MUITOS_GRUPOS && verIndice && (
            <div className="flex-1 overflow-y-auto px-6 pt-4 pb-6">
              {filtrosDoAssunto(tipoProcesso).length > 0 && (
                <div className="max-w-4xl mb-4">
                  <p className="text-xs text-[var(--text-muted)] font-semibold uppercase tracking-wide mb-2">Filtros rápidos — derrubam abas inteiras para N/A</p>
                  <div className="flex flex-wrap gap-2">
                    {filtrosDoAssunto(tipoProcesso).map((f) => (
                      <button key={f.nome} onClick={() => aplicarFiltro(f)} title={f.grupos.length ? f.grupos.join(" · ") : "Ainda não configurado"}
                        className={`px-3 py-2 rounded text-xs font-bold uppercase tracking-wide transition-colors ${
                          f.grupos.length
                            ? "bg-[var(--primary)] hover:bg-[var(--accent-hover)] text-white"
                            : "bg-[var(--bg-secondary)] text-[var(--text-muted)] border border-dashed border-[var(--border)]"
                        }`}>
                        {f.nome}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="max-w-4xl mb-4">
                <div className="flex gap-2 flex-wrap">
                  <input value={buscaTexto} onChange={(e) => { setBuscaTexto(e.target.value); setBuscaErro(""); }}
                    onKeyDown={(e) => e.key === "Enter" && buscarComIA()}
                    placeholder="Procurar no checklist — ex.: vaga de idoso, acessibilidade, recuo frontal"
                    className="flex-1 min-w-[260px] bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]" />
                  <button onClick={buscarComIA} disabled={buscando}
                    className="bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[var(--accent-fg)] px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap">
                    {buscando ? "⏳ Buscando..." : "🔎 Buscar com IA"}
                  </button>
                  {(buscaTexto || buscaIA) && (
                    <button onClick={() => { setBuscaTexto(""); setBuscaIA(null); setBuscaErro(""); }}
                      className="bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] px-3 py-2 rounded-lg text-sm">Limpar</button>
                  )}
                </div>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Digitar já filtra a lista pelo texto. O botão usa a IA para achar também o que fala do assunto com outras palavras.
                </p>
                {buscaErro && <p className="text-xs text-[var(--error)] mt-2">{buscaErro}</p>}

                {buscaIA && buscaIA.length > 0 && (
                  <div className="mt-3 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-3">
                    <div className="flex items-center justify-between gap-3 flex-wrap mb-2">
                      <span className="text-sm font-bold text-[var(--text-primary)]">
                        {buscaIA.length} item(ns) em {new Set(buscaIA.map((x) => x.grupo)).size} grupo(s)
                      </span>
                      <button onClick={() => marcarDemaisComoNA([...new Set(buscaIA.map((x) => x.grupo))])}
                        className="bg-[#EFF6FF] hover:bg-[#2563EB] hover:text-white border border-[#2563EB] text-[#2563EB] text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors">
                        ⬜ Marcar os outros grupos como N/A
                      </button>
                    </div>
                    <div className="flex flex-col gap-1 max-h-64 overflow-y-auto">
                      {buscaIA.map((r) => (
                        <button key={r.id} onClick={() => { const idx = GRUPOS.indexOf(r.grupo); if (idx >= 0) { void salvarSilencioso(); setAbaAtual(idx); setVerIndice(false); } }}
                          className="text-left px-3 py-2 rounded border border-[var(--border)] hover:border-[var(--accent)] hover:bg-[var(--bg-card-hover)] transition-colors">
                          <span className="text-xs text-[var(--accent)] font-semibold">{r.grupo}</span>
                          {r.motivo && <span className="text-xs text-[var(--text-muted)]"> — {r.motivo}</span>}
                          <span className="block text-xs text-[var(--text-secondary)] mt-0.5">{String(r.texto).slice(0, 160)}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <p className="text-xs text-[var(--text-muted)] font-semibold uppercase tracking-wide mb-3">Itens do checklist — {GRUPOS.length} grupos</p>
              <div className="flex flex-col gap-1.5 max-w-4xl">
                {GRUPOS.filter((grupo) => {
                  const q = semAcento(buscaTexto.trim());
                  return !q || (statsPorGrupo[grupo]?.busca ?? "").includes(q);
                }).map((grupo) => {
                  const idx = GRUPOS.indexOf(grupo);
                  const st = statsPorGrupo[grupo] ?? { total: 0, respondidos: 0, temErro: false };
                  const total = st.total;
                  const respondidos = st.respondidos;
                  const temErro = st.temErro;
                  return (
                    <button key={grupo} onClick={() => { void salvarSilencioso(); setAbaAtual(idx); setVerIndice(false); }}
                      className="flex items-center gap-3 text-left px-4 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] hover:border-[var(--accent)] transition-colors">
                      <span className="text-xs text-[var(--text-muted)] font-mono w-7 shrink-0">{idx + 1}</span>
                      <span className="flex-1 text-sm text-[var(--text-primary)] font-medium">{grupo}</span>
                      {respondidos < total && <span title="Há itens não respondidos" className="w-2.5 h-2.5 bg-[#F97316] rounded-full shrink-0" />}
                      {temErro && <span title="Há item não conforme" className="w-2.5 h-2.5 bg-[var(--error)] rounded-full shrink-0" />}
                      <span className={`text-xs shrink-0 ${respondidos === total ? "text-[#059669]" : "text-[var(--text-muted)]"}`}>{respondidos}/{total}</span>
                    </button>
                  );
                })}
                <button onClick={() => { void salvarSilencioso(); setAbaAtual(GRUPOS.length); setVerIndice(false); }}
                  className="flex items-center gap-3 text-left px-4 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] hover:border-[var(--accent)] transition-colors">
                  <span className="text-xs text-[var(--text-muted)] font-mono w-7 shrink-0">📝</span>
                  <span className="flex-1 text-sm text-[var(--text-primary)] font-medium">OBS</span>
                </button>
              </div>
            </div>
          )}
          <div className={`flex flex-wrap gap-2 px-6 pt-4 pb-2 bg-[var(--bg-primary)]${MUITOS_GRUPOS ? " hidden" : ""}`}>
            {GRUPOS.map((grupo, idx) => {
              const total = checklistItens.filter((i) => i.grupo === grupo).length;
              const respondidos = checklistItens.filter((i) => i.grupo === grupo && itens[i.id]).length;
              const temErro = temNaoConformeNaAba(idx);
              return (
                <button key={grupo} onClick={() => { void salvarSilencioso(); setAbaAtual(idx); }}
                  className={`relative px-3 py-1.5 rounded text-sm font-medium transition-colors ${
                    abaAtual === idx ? "bg-[var(--accent)] text-[var(--accent-fg)]" : "bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:bg-[var(--bg-card-hover)]"
                  }`}>
                  {grupo}
                  <span className="ml-1.5 text-xs opacity-60">{respondidos}/{total}</span>
                  {/* Laranja à esquerda = ainda há item sem resposta nesta aba.
                      Não usar azul: azul é "não se aplica" em toda a tela. */}
                  {respondidos < total && <span title="Há itens não respondidos" className="absolute -top-1 -left-1 w-2.5 h-2.5 bg-[#F97316] rounded-full border border-[var(--bg-card)]" />}
                  {temErro && <span title="Há item não conforme" className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-[var(--error)] rounded-full border border-[var(--bg-card)]" />}
                </button>
              );
            })}
            <button onClick={() => { void salvarSilencioso(); setAbaAtual(GRUPOS.length); }}
              className={`relative px-3 py-1.5 rounded text-sm font-medium transition-colors ${abaAtual === GRUPOS.length ? "bg-[var(--accent)] text-[var(--accent-fg)]" : "bg-[var(--bg-secondary)] text-[var(--accent-fg)] hover:bg-[var(--bg-card-hover)]"}`}>
              📝 OBS
            </button>
          </div>

          {confirmandoVoltar && pilhaDesfazerRef.current.length > 0 && (
            <div className="mx-6 mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-[#CA8A04] bg-[#FEFCE8] px-4 py-3 text-sm text-[#713F12]" role="alertdialog">
              <span className="flex-1 min-w-[240px]">
                <b>Voltar para antes de “{pilhaDesfazerRef.current[pilhaDesfazerRef.current.length - 1].rotulo}”?</b>{" "}
                A configuração atual do checklist será perdida (marcações, fontes e aceites da IA).
              </span>
              <button onClick={voltarUltimaAcao} className="bg-[#CA8A04] hover:bg-[#A16207] text-white text-xs font-semibold px-3 py-1.5 rounded-lg">Sim, voltar</button>
              <button onClick={() => setConfirmandoVoltar(false)} className="bg-white border border-[#CA8A04] text-[#713F12] text-xs font-semibold px-3 py-1.5 rounded-lg">Cancelar</button>
            </div>
          )}

          <div className={`flex-1 overflow-y-auto px-6 pb-6${abaAtual === GRUPOS.length || (MUITOS_GRUPOS && verIndice) ? " hidden" : ""}`}>
            <div className="flex flex-wrap gap-2 pt-3 pb-1">
              <button onClick={() => setConfirmandoVoltar(true)} disabled={qtdDesfazer === 0}
                title={qtdDesfazer === 0 ? "Nenhuma ação em lote para desfazer" : "Desfaz a última ação em lote (guarda as 3 últimas)"}
                className="flex items-center gap-1.5 bg-[#FEFCE8] hover:bg-[#CA8A04] hover:text-white border border-[#CA8A04] text-[#CA8A04] text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-[#FEFCE8] disabled:hover:text-[#CA8A04]">
                ↩️ Voltar{qtdDesfazer > 0 ? ` (${qtdDesfazer})` : ""}
              </button>
              <button onClick={() => marcarGrupo(grupoAtual, "conforme")}
                className="flex items-center gap-1.5 bg-[#ECFDF5] hover:bg-[#059669] hover:text-white border border-[#059669] text-[#059669] text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors">
                ✅ Todos Conformes
              </button>
              <button onClick={() => marcarGrupo(grupoAtual, "nao_conforme")}
                className="flex items-center gap-1.5 bg-[#FEF2F2] hover:bg-[#DC2626] hover:text-white border border-[#DC2626] text-[#DC2626] text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors">
                ❌ Todos Não Conformes
              </button>
              <button onClick={() => marcarGrupo(grupoAtual, "nao_aplica")}
                className="flex items-center gap-1.5 bg-[#EFF6FF] hover:bg-[#2563EB] hover:text-white border border-[#2563EB] text-[#2563EB] text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors">
                ⬜ Todos N/A
              </button>
              <button onClick={() => limparGrupo(grupoAtual)}
                className="flex items-center gap-1.5 bg-[#F1F5F9] hover:bg-[#334155] hover:text-white border border-[#334155] text-[#334155] text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors">
                🔄 Limpar Aba
              </button>
              <button onClick={() => limparTodasAbas()}
                className="flex items-center gap-1.5 bg-[#F1F5F9] hover:bg-[#334155] hover:text-white border border-[#334155] text-[#334155] text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors">
                🧹 Limpar Todas as Abas
              </button>
              <button onClick={() => aceitarTodasIA(grupoAtual)}
                className="flex items-center gap-1.5 bg-[#F0FDF4] hover:bg-[#16A34A] hover:text-white border border-[#16A34A] text-[#16A34A] text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors">
                🤖 Aceitar todas IA
              </button>
              <button onClick={() => recusarTodasIA(grupoAtual)}
                className="flex items-center gap-1.5 bg-[#FFF7ED] hover:bg-[#EA580C] hover:text-white border border-[#EA580C] text-[#EA580C] text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors">
                🚫 Recusar todas IA
              </button>

              <input
                ref={inputP2Ref}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const _inicioLeitura = Date.now();
                  const _dataLeitura = new Date().toLocaleString("pt-BR");
                  try {
                    setAnalisandoP2(true);
                    setOrigemLeituraP3("processo");
                    setProgressoP2(0);
                    setTimerP2(0);
                    timerP2Ref.current = setInterval(() => { setTimerP2((t) => t + 1); }, 1000);
                    let p = 0;
                    progressoP2Ref.current = setInterval(() => {
                      p += Math.random() * 8 + 2;
                      if (p >= 80) { p = 80; if (progressoP2Ref.current) clearInterval(progressoP2Ref.current); }
                      setProgressoP2(Math.round(p));
                    }, 400);
                    const fd = new FormData();
                    fd.append("file", f);
                    fd.append("codigo", codigo);
                    fd.append("checklistItens", JSON.stringify(
                      checklistItens.map((i) => ({ id: i.id, texto: i.texto, grupo: i.grupo }))
                    ));
                    if (analiseAtual?.id) fd.append("analiseId", analiseAtual.id);
                    if (assuntoId) fd.append("assunto_id", assuntoId);
                    const res = await fetch("/api/regularizacao-sei/mac/p3", { method: "POST", body: fd, signal: novoAbortP2() });
                    const json = await res.json().catch(() => null);
                    if (!res.ok || !json?.ok) {
                      /* Railway serve por HTTP/2 — `res.statusText` vem SEMPRE vazio nesse
                       * protocolo (achado real, 08/09/2026: um erro de verdade aparecia como
                       * "Falha na leitura P3" genérico, escondendo se foi timeout de proxy
                       * (502/504) ou falha da própria rota). `res.status` é o único número
                       * confiável que sobra quando o servidor não manda um `erro` no corpo. */
                      throw new Error(json?.erro || `Falha na leitura P3 (HTTP ${res.status})`);
                    }
                    // Só preenche itens que ainda são null (analista não tocou)
                    setItens((prev) => {
                      const novo = { ...prev };
                      Object.entries(json.itens || {}).forEach(([id, status]) => {
                        if (prev[id] == null) novo[id] = status as StatusItem;
                      });
                      return novo;
                    });
                    setFontes((prev) => ({ ...prev, ...(json.fontes || {}) }));
                    setAceites((prev) => {
                      const novo = { ...prev };
                      Object.keys(json.fontes || {}).forEach((id) => { novo[id] = false; });
                      return novo;
                    });
                    const total = Object.keys(json.itens || {}).length;
                    const _tempoLeitura = Math.round((Date.now() - _inicioLeitura) / 1000);
                    const _min = String(Math.floor(_tempoLeitura / 60)).padStart(2, "0");
                    const _seg = String(_tempoLeitura % 60).padStart(2, "0");
                    const _fmtDoc = (d: any): string => {
                      if (!d) return "";
                      if (typeof d === "string") return d;
                      const nome = d.nome || d.tipo || d.documento || d.descricao || "Documento";
                      const sei = d.sei || d.numero_sei || d.numeroSei || d.numero || null;
                      const pag = d.pagina || d.paginas || d.pag || null;
                      const partes: string[] = [];
                      if (sei) partes.push(`SEI ${sei}`);
                      if (pag) partes.push(`pág. ${pag}`);
                      return partes.length ? `${nome} (${partes.join(", ")})` : String(nome);
                    };
                    const _docs: any[] = Array.isArray(json.documentos) ? json.documentos : [];
                    const _incompat: string[] = Array.from(new Set((Array.isArray(json.incompatibilidades) ? json.incompatibilidades : []).filter(Boolean).map(String)));
                    const _linhasDoc = _docs.length ? _docs.map((d) => `  • ${_fmtDoc(d)}`).join("\n") : "  • (mapa de documentos não retornado pela IA)";
                    const _linhasInc = _incompat.length ? _incompat.map((p) => `  ⚠ ${p}`).join("\n") : "  • Nenhuma incompatibilidade apontada pela IA.";
                    const _obsLeitura =
                      `━━━ LEITURA DO PROCESSO (MAC) ━━━\n` +
                      `✅ Status: LEITURA CONCLUÍDA | ${_dataLeitura} | Duração: ${_min}:${_seg} | ${total} item(ns) sugerido(s)\n` +
                      `📄 Documentos analisados (${_docs.length}):\n${_linhasDoc}\n` +
                      `🔎 Incompatibilidades:\n${_linhasInc}`;
                    setObservacoes((prev: string) => prev ? prev + "\n\n" + _obsLeitura : _obsLeitura);
                    macCarregadoRef.current = true;
                    registrar({ modulo: "MAC", acao: "MAC_ANALISE_IA_CONCLUIDA", processo_codigo: codigo, origem: "IA", detalhe: { itens_sugeridos: total } });
                    mostrarToast(`🤖 P3 sugeriu ${total} item(ns) — revise e aceite.`);
                  } catch (err: any) {
      if (pararP2Ref.current) err = new Error("Leitura interrompida pelo analista (botão Parar leitura).");
                    const _tempoLeitura = Math.round((Date.now() - _inicioLeitura) / 1000);
                    const _min = String(Math.floor(_tempoLeitura / 60)).padStart(2, "0");
                    const _seg = String(_tempoLeitura % 60).padStart(2, "0");
                    const _obsErro =
                      `━━━ LEITURA DO PROCESSO (MAC) ━━━\n` +
                      `❌ Status: ERRO NA LEITURA | ${_dataLeitura} | Duração até o erro: ${_min}:${_seg} | Progresso: ${progressoP2}%\n` +
                      `⚠ Motivo: ${err?.message || "falha desconhecida"}`;
                    setObservacoes((prev: string) => prev ? prev + "\n\n" + _obsErro : _obsErro);
                    mostrarToast(pararP2Ref.current ? "⏹ Leitura interrompida." : `Erro P3: ${err?.message || "falha"}`);
                  } finally {
                    if (progressoP2Ref.current) clearInterval(progressoP2Ref.current);
                    if (timerP2Ref.current) clearInterval(timerP2Ref.current);
                    setProgressoP2(0);
                    setTimerP2(0);
                    setAnalisandoP2(false);
                    setOrigemLeituraP3(null);
                    if (inputP2Ref.current) inputP2Ref.current.value = "";
                  }
                }}
              />
            </div>
            {/* Legenda de status (movida do cabeçalho) — STEP 1g */}
            <div className="flex flex-wrap gap-4 text-xs px-1 py-2 border-b border-[var(--border)] mb-2">
              <span className="text-[#059669]">✅ {conformes.length} conformes</span>
              <span className="text-[#DC2626]">❌ {naoConformes.length} não conformes</span>
              <span className="text-[var(--text-muted)]">⬜ {naoAplica.length} não se aplica</span>
              <span className="text-yellow-400">⏳ {naoRespondidos.length} não respondidos</span>
            </div>

            <div className="flex flex-col gap-3 pt-2">
              {itensGrupo.map((item) => {
                const status = itens[item.id];
                const fonte = fontes[item.id] ?? null;
                const aceito = !!aceites[item.id];
                return (
                  <div key={item.id}
                    id={`mac-item-${item.id}`}
                    /* Destaque do item apontado pelo URBI (?item=<id>) — 08/09/2026: concordar
                     * com a intervenção tem que levar AO LUGAR e chamar atenção, não largar o
                     * analista procurando na lista. O anel some ao primeiro clique na tela. */
                    className={`rounded-xl border p-4 transition-all ${
                      itemDestacado === item.id ? "ring-4 ring-[var(--accent)] ring-offset-2 animate-pulse" : ""
                    } ${
                      status === "conforme" ? "bg-[#ECFDF5] border-[#059669]" :
                      status === "nao_conforme" ? "bg-[#FEF2F2] border-[#DC2626]" :
                      status === "nao_aplica" ? "bg-[#EFF6FF] border-[#2563EB]" :
                      "bg-[var(--surface)] border-[var(--border)]"
                    }`}>
                    <div className="flex items-start gap-3">
                      <div className="flex-1">
                        {item.gera_indeferimento && (
                          <span className="inline-block mb-1 text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-[#FEF2F2] text-[#DC2626] border border-[#DC2626]"
                            title="Não conformidade neste item leva a indeferimento, não a exigência.">
                            ⚠ Indefere
                          </span>
                        )}
                        <p className="text-sm text-[var(--text-primary)] leading-relaxed"><TextoItem texto={item.texto} /></p>
                        {item.ref && <p className="text-xs text-[var(--text-muted)] mt-1">{item.ref}</p>}
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        {fonte === "p2" && !aceito && (
                          <button
                            onClick={() => setAceites((prev) => ({ ...prev, [item.id]: true }))}
                            title="Sugestão da IA — clique para aceitar"
                            className="px-2 py-0.5 rounded text-[10px] font-bold border border-[var(--border-strong)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:bg-[var(--border)] transition-colors">
                            🤖 IA — Aceitar
                          </button>
                        )}
                        {fonte === "p2" && aceito && (
                          <span
                            title="Sugestão da IA aceita"
                            className="px-2 py-0.5 rounded text-[10px] font-bold border border-[var(--border)] bg-[var(--success-bg)]/40 text-[var(--accent-fg)]">
                            🤖 IA ✓
                          </span>
                        )}
                        {fonte === "manual" && (
                          <span
                            title="Preenchido manualmente"
                            className="px-2 py-0.5 rounded text-[10px] font-bold border border-[var(--border)] bg-[var(--bg-secondary)]/40 text-[var(--text-muted)]">
                            ✏️
                          </span>
                        )}
                        <div className="flex gap-1">
                          {(["conforme", "nao_conforme", "nao_aplica"] as StatusItem[]).map((s) => (
                            <button key={s!}
                              onClick={() => setItem(item.id, status === s ? null : s)}
                              className={`px-2 py-1 rounded text-xs font-bold border transition-all ${
                                status === s
                                  ? s === "conforme" ? "bg-[#ECFDF5] border-[#059669] text-[#059669]" :
                                    s === "nao_conforme" ? "bg-[#FEF2F2] border-[#DC2626] text-[#DC2626]" :
                                    "bg-[#EFF6FF] border-[#2563EB] text-[#2563EB]"
                                  : "bg-[var(--bg-card)] border-[var(--border)] text-[var(--text-muted)] hover:border-[#2563EB]"
                              }`}>
                              {s === "conforme" ? "✅" : s === "nao_conforme" ? "❌" : "⬜"}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}

              <div className="mt-4">
                <label className="text-xs text-[var(--text-muted)] font-semibold uppercase tracking-wide block mb-2">
                  📝 Observações — {grupoAtual}
                </label>
                <textarea
                  value={observacoesPorAba[grupoAtual] || ""}
                  onChange={(e) => setObservacoesPorAba((prev) => ({ ...prev, [grupoAtual]: e.target.value }))}
                  placeholder={`Observações específicas de ${grupoAtual}...`}
                  rows={3}
                  className="w-full bg-[var(--bg-card)] border border-[var(--border)] rounded-xl px-4 py-3 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] resize-none"
                />
              </div>

              {abaAtual === GRUPOS.length - 1 && (
                <div className="mt-2">
                  <label className="text-xs text-[var(--text-muted)] font-semibold uppercase tracking-wide block mb-2">
                    📋 Observações Gerais do Despacho
                  </label>
                  <textarea value={observacoes} onChange={(e) => setObservacoes(e.target.value)}
                    placeholder="Observações gerais para o despacho final..."
                    rows={4}
                    className="w-full bg-[var(--bg-card)] border border-[var(--border)] rounded-xl px-4 py-3 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] resize-none" />
                </div>
              )}
            </div>

            <div className="flex justify-between mt-6">
              <button onClick={() => { void salvarSilencioso(); setAbaAtual((a) => Math.max(0, a - 1)); }} disabled={abaAtual === 0}
                className="bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] disabled:opacity-40 text-[var(--text-primary)] px-4 py-2 rounded text-sm transition-colors">
                ← Anterior
              </button>
              <button onClick={() => { void salvarSilencioso(); setAbaAtual((a) => Math.min(GRUPOS.length - 1, a + 1)); }} disabled={abaAtual === GRUPOS.length - 1}
                className="bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] disabled:opacity-40 text-[var(--text-primary)] px-4 py-2 rounded text-sm transition-colors">
                Próxima →
              </button>
            </div>
          {/* HISTÓRICO MAC */}
          <div className="mt-8 px-2 pb-6">
            <h3 className="text-sm font-bold text-[var(--text-secondary)] mb-4 uppercase tracking-wide">🕐 Histórico de Alterações</h3>
            {historicoMac.length === 0 ? (
              <p className="text-[var(--text-muted)] text-sm">Nenhuma alteração registrada ainda.</p>
            ) : (
              <div className="relative">
                <div className="absolute left-4 top-0 bottom-0 w-0.5 bg-[var(--bg-secondary)]" />
                <div className="flex flex-col gap-4">
                  {historicoMac.map((ev, hidx) => {
                    const aberto = historicoAberto === hidx;
                    const diasUnicosMac = [...new Set(historicoMac.map(e => { const d = new Date(e.momento); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; }))];
                    const diaEvMac = (() => { const d = new Date(ev.momento); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; })();
                    const indiceDiaMac = diasUnicosMac.indexOf(diaEvMac);
                    const coresMac = indiceDiaMac === 0 ? { border: "border-[#0F172A]", bg: "bg-[#0F172A]", text: "text-[#000000] font-bold" }
                      : indiceDiaMac === 1 ? { border: "border-[#1E3A8A]", bg: "bg-[#1E3A8A]", text: "text-[#1E3A8A] font-semibold" }
                      : indiceDiaMac === 2 ? { border: "border-[#334155]", bg: "bg-[#334155]", text: "text-[#334155] font-medium" }
                      : indiceDiaMac === 3 ? { border: "border-[#065F46]", bg: "bg-[#065F46]", text: "text-[#065F46]" }
                      : { border: "border-[#94A3B8]", bg: "bg-[#94A3B8]", text: "text-[#94A3B8]" };
                    return (
                      <div key={hidx} className="relative flex items-start gap-4 pl-10">
                        <div className={`absolute left-2 w-5 h-5 rounded-full border-2 ${coresMac.border} cursor-pointer transition-transform hover:scale-125 flex items-center justify-center`}
                          onClick={() => setHistoricoAberto(aberto ? null : hidx)}>
                          <div className={`w-2.5 h-2.5 rounded-full ${coresMac.bg}`} />
                        </div>
                        <div className="flex-1">
                          <button onClick={() => setHistoricoAberto(aberto ? null : hidx)}
                            className={`text-xs font-mono ${coresMac.text} hover:underline text-left`}>
                            {new Date(ev.momento).toLocaleString("pt-BR")} — {ev.total} campo(s) alterado(s)
                          </button>
                          {aberto && (
                            <div className="mt-2 bg-[var(--bg-card)] border border-[var(--border)] rounded-lg p-3 text-xs text-[var(--text-secondary)] space-y-2">
                              <p><span className="text-[var(--text-muted)]">Data:</span> {new Date(ev.momento).toLocaleString("pt-BR")}</p>
                              <p><span className="text-[var(--text-muted)]">Analista:</span> {ev.analista || "—"}</p>
                              <p><span className="text-[var(--text-muted)]">Itens alterados:</span> {ev.total}</p>
                              {ev.itens.length > 0 && (
                                <table className="w-full mt-2 border-collapse">
                                  <thead>
                                    <tr className="text-[var(--text-muted)] text-[10px] uppercase">
                                      <th className="text-left pb-1 pr-2">Aba</th>
                                      <th className="text-left pb-1 pr-2">Item</th>
                                      <th className="text-left pb-1 pr-2">De</th>
                                      <th className="text-left pb-1">Para</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {ev.itens.map((it, ii) => (
                                      <tr key={ii} className="border-t border-[var(--border)]">
                                        <td className="py-1 pr-2 text-[var(--text-muted)] whitespace-nowrap">{it.aba}</td>
                                        <td className="py-1 pr-2 text-[var(--text-primary)] max-w-[200px]">{it.texto}{it.ref && <span className="text-[var(--text-muted)] ml-1">({it.ref})</span>}</td>
                                        <td className="py-1 pr-2 text-[var(--text-muted)] whitespace-nowrap">{it.de || "—"}</td>
                                        <td className="py-1 whitespace-nowrap font-bold text-[var(--text-primary)]">{it.para}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          </div>
        </div>


        {/* PAINEL LATERAL */}
        <div className="w-72 bg-[var(--bg-card)] border-l border-[var(--border)] p-4 flex flex-col gap-4 overflow-y-auto">
          <h3 className="text-sm font-bold text-[var(--text-secondary)] uppercase tracking-wider">Ações</h3>

          {/* Botões de análise 1-5 — compactos + Limpar individual */}
          {puladas.some((x) => !x.fixada) && <p className="text-[11px] text-amber-600">⏭️ Análise pulada: ao sair do MAC a marca fica fixa, sem volta.</p>}
          {erroPulo && <p className="text-[11px] text-red-500">{erroPulo}</p>}
          {modalPulo !== null && (
            <ModalPularAnalise numero={modalPulo} atual={puladas.find((x) => x.numero === modalPulo)} salvando={salvandoPulo}
              onSalvar={(d) => pularAnalise(modalPulo, d)} onDesfazer={() => desfazerPulo(modalPulo)} onFechar={() => setModalPulo(null)}
              onExpirar={() => { const p = puladas.find((x) => x.numero === modalPulo); if (p && !p.data && !p.fixada) void desfazerPulo(modalPulo); setModalPulo(null); }} />
          )}
          <div className="flex flex-col gap-1.5 mb-1">
            {Array.from({ length: Math.max(limiteAnalises, ...analises.map((a) => Number(a.numero_analise) || 0)) }, (_, i) => i + 1).map((n) => {
              const existente = analises.find((a) => a.numero_analise === n);
              // "Emitida" é o que destrava a próxima análise — não a mera
              // existência da linha em analises_mac. Uma análise pode ter
              // sido criada sem nenhum item respondido (clique errado no
              // botão, como aconteceu em 26/08/2026: clicou querendo abrir
              // a 2, abriu a 3 em branco também). O sinal confiável é
              // numero_despacho/numero_parecer, gravado atomicamente pela
              // rota de numeração no COMMIT do despacho — `status` não
              // serve: fica em "em_andamento" pra sempre num despacho
              // normal, só muda em indeferimento.
              const jaEmitida = !!existente && !!(existente.numero_despacho || existente.numero_parecer);
              const anterior = analises.find((a) => a.numero_analise === n - 1);
              const anteriorEmitida = !!anterior && !!(anterior.numero_despacho || anterior.numero_parecer);
              const pulada = puladas.some((x) => x.numero === n);
              const fixa = puladas.some((x) => x.numero === n && x.fixada && !!x.data);
              const anteriorPulada = puladas.some((x) => x.numero === n - 1);
              const liberada = n === 1 || anteriorEmitida || anteriorPulada;
              const ativa = numeroAnaliseEmAndamento === n;
              return (
                <div key={n} className="flex gap-1 items-stretch">
                  <div className="relative group flex-1 flex">
                  <button
                    disabled={(!liberada && !existente) || (pulada && !existente)}
                    onClick={() => selecionarOuCriarAnalise(n)}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                      ativa
                        ? "bg-[var(--accent)] border-[var(--accent-hover)] text-[var(--accent-fg)]"
                        : jaEmitida
                          ? "bg-[var(--success-bg)] border-[var(--border)] text-[var(--accent-fg)]"
                          : existente || liberada
                            ? "bg-[var(--bg-secondary)] border-[var(--border-strong)] text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)]"
                            : "bg-[var(--bg-primary)] border-[var(--border)] text-slate-600 cursor-not-allowed opacity-50"
                    }`}
                  >
                    {pulada ? `⏭️ Análise ${n} (pulada${fixa ? " · fixa" : ""})` : jaEmitida ? `✅ Análise ${n}` : `📋 Análise ${n}`}
                  </button>
                  {/* Pular análise (feita por outro analista ou em outro ambiente): só aparece com o cursor sobre a análise. */}
                  {!jaEmitida && (liberada || pulada) && !fixa && (
                    <button
                      onClick={() => setModalPulo(n)}
                      title={pulada ? `Análise ${n} pulada: editar dados ou desfazer (só enquanto estiver neste MAC)` : `Pular a Análise ${n} (feita por outro analista ou em outro ambiente). Ao sair do MAC a marca fica fixa.`}
                      className={`absolute right-1 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded text-xs border opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity ${pulada ? "border-amber-500 bg-amber-500 text-white" : "border-[var(--border-strong)] bg-[var(--bg-card)] text-[var(--text-secondary)]"}`}
                    >
                      ⏭️
                    </button>
                  )}
                  </div>
                  {/* Copiar a análise anterior — só a partir da 2ª, e só se a
                      anterior existir. A Análise 1 não tem de onde copiar. */}
                  {existente && n >= 2 && analises.some((a) => a.numero_analise === n - 1) && (
                    <button
                      onClick={() => setModalCopiarAnalise(n)}
                      title={`Copiar Análise ${n - 1} para a Análise ${n}`}
                      className="px-2 py-1 rounded-lg text-xs border border-[var(--border-strong)] text-[var(--text-secondary)] hover:bg-[var(--bg-card-hover)] transition-colors"
                    >
                      📄
                    </button>
                  )}
                  {existente && (
                    <button
                      onClick={() => setModalLimparAnalise(n)}
                      title={`Zerar Análise ${n}`}
                      className="px-2 py-1 rounded-lg text-xs border border-red-400 text-red-400 hover:bg-red-600 hover:text-white transition-colors"
                    >
                      🗑️
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Marco Temporal atendido? — Sim desliga o aviso do URBI (18/11/2026) */}
          <CaixaMarcoTemporal codigo={codigo} compacto />
          {/* Botão Via / Logradouro */}
          <button
            onClick={() => { void salvarSilencioso(); router.push(`/logradouro/${encodeURIComponent(codigo)}?voltar=${encodeURIComponent(`/analise-regularizacao/${codigo}`)}&rotulo=${encodeURIComponent("Voltar ao MAC")}`); }}
            className="w-full py-2 rounded-lg text-sm font-bold border transition-all bg-[var(--bg-secondary)] border-[var(--border-strong)] text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] mt-1"
          >
            🗺️ Via / Logradouro
          </button>

          <button onClick={() => {
  carregarModelos(tipoProcesso).then(() => setModalModelo(true));
}}
  className="w-full bg-[var(--bg-secondary)] hover:bg-[var(--border)] text-[var(--text-secondary)] font-bold py-2 rounded-lg text-sm transition-colors">
  🔄 Trocar Checklist
</button>
<button onClick={() => router.push("/admin/checklists")}
  className="w-full bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] font-bold py-2 rounded-lg text-sm transition-colors">
  📋 Gerenciar MAC
</button>

          <button
            type="button"
            onClick={() => inputP2Ref.current?.click()}
            disabled={analisandoP2 || checklistItens.length === 0}
            title="Envia o PDF do processo para o Gemini analisar o checklist automaticamente"
            className="w-full bg-[#EFF6FF] hover:bg-[#2563EB] hover:text-white disabled:opacity-50 border border-[#2563EB] text-[#2563EB] font-bold py-2.5 rounded-lg text-sm transition-colors">
            {analisandoP2 && origemLeituraP3 === "processo" ? "⏳ Analisando..." : `📎 LER PROCESSO ${(assuntoNome || "").toUpperCase()}`.trim()}
          </button>

          <button
            type="button"
            onClick={() => { setArquivosP3Individual([]); setModoP3Individual(null); setModalP3Individual(true); }}
            disabled={analisandoP2 || checklistItens.length === 0}
            title="Escolhe vários PDFs já separados (documentos individuais) em vez de um processo inteiro"
            className="w-full bg-[#EFF6FF] hover:bg-[#2563EB] hover:text-white disabled:opacity-50 border border-[#2563EB] text-[#2563EB] font-bold py-2.5 rounded-lg text-sm transition-colors">
            {analisandoP2 && origemLeituraP3 === "individual" ? "⏳ Lendo..." : "📎 LER ARQUIVOS INDIVIDUAIS"}
          </button>
          <input
            ref={inputP3IndividualRef}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            className="hidden"
            onChange={(e) => {
              const fs = Array.from(e.target.files || []);
              if (fs.length) setArquivosP3Individual((prev) => [...prev, ...fs]);
              e.target.value = "";
            }}
          />

          <button onClick={() => salvar("em_andamento")} disabled={salvando}
            className="w-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[var(--accent-fg)] font-bold py-2.5 rounded-lg text-sm transition-colors">
            {salvando ? "Salvando..." : "💾 Salvar"}
          </button>

          {contraGptVisivel && (
          <button onClick={() => setContraGptAberta(true)} disabled={!analiseAtual?.id || novaAnalise || checklistItens.length === 0}
            title={!analiseAtual?.id || novaAnalise ? "Salve a análise antes" : "Confere a análise com o seu ChatGPT, passo a passo"}
            className="w-full bg-[#F5F3FF] hover:bg-[#7C3AED] hover:text-white disabled:opacity-40 disabled:cursor-not-allowed border border-[#7C3AED] text-[#6D28D9] font-bold py-2.5 rounded-lg text-sm transition-colors">
            🤖 Contra-análise com o ChatGPT
          </button>
          )}

          <button onClick={() => deferirTudo()} disabled={salvando}
            className="w-full bg-[#ECFDF5] hover:bg-[#059669] hover:text-white disabled:opacity-40 disabled:cursor-not-allowed border border-[#059669] text-[#059669] font-bold py-2.5 rounded-lg text-sm transition-colors">
            ✅ Deferir
          </button>


          <button onClick={() => abrirModalDespacho("despacho")} disabled={gerandoDespacho}
            className="w-full bg-[var(--ia-bg)] hover:bg-[var(--ia)] hover:text-white disabled:opacity-50 border border-[var(--ia)] text-[var(--ia)] font-bold py-2.5 rounded-lg text-sm transition-colors flex items-center justify-center gap-2">
            {gerandoDespacho ? "⏳ Gerando..." : analiseAtual?.numero_despacho ? `🔄 Reemitir Despacho nº ${analiseAtual.numero_despacho}` : "📄 Gerar Despacho"}
          </button>


          <button onClick={() => void gerarPreviaDespacho()} disabled={gerandoPrevia}
            title="Baixa o despacho como está na tela. Não consome número, não salva, não confere pendências e não registra nada."
            className="w-full bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] disabled:opacity-50 border border-dashed border-[var(--border-strong)] text-[var(--text-secondary)] font-bold py-2 rounded-lg text-sm transition-colors">
            {gerandoPrevia ? "⏳ Gerando prévia..." : "📝 PRÉVIA DO DESPACHO"}
          </button>

          {indeferimentoPendente && (
            <button onClick={async () => {
              const { motivos, obs, fotos } = indeferimentoPendente;
              setGerandoDespacho(true);
              try {
                // Verifica numeração de parecer ANTES de salvar o status
                // indeferido — sem número disponível, não salva nem emite.
                const _peekParecer = await fetch(`/api/numeracao/proximo?tipo=parecer&processo=${encodeURIComponent(codigo)}&modo=peek`, { credentials: "include" });
                const _jPeekParecer = await _peekParecer.json();
                if (!_jPeekParecer.ok) {
                  mostrarToast(_jPeekParecer.esgotado
                    ? "❌ Faixa de pareceres esgotada. Acesse Configurações → Numeração para cadastrar nova faixa."
                    : "❌ Nenhuma faixa de parecer cadastrada. Acesse Configurações → Numeração.");
                  return;
                }
                const numeroParecer = String(_jPeekParecer.numero).padStart(3, "0");

                await salvarSilencioso("indeferido");
                const res = await fetch("/api/despacho-regularizacao", { credentials: "include",
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    processo: codigo, tipo: "indeferimento", numeroDespacho: numeroParecer,
                    naoConformes: motivos, observacoes: obs,
                    fotos: fotos.map((f) => ({ base64: f.dataUrl.split(",")[1], tipo: f.tipo, legenda: f.legenda })),
                    analises: comPuladas(analises.slice().sort((a,b) => a.numero_analise - b.numero_analise).filter((a) => a.numero_analise <= (analiseAtual?.numero_analise ?? 1)).map((a) => ({ numero: a.numero_analise, data: dataDaAnalise(a), ultima: a.numero_analise === limiteAnalises })), analiseAtual?.numero_analise ?? 1), assunto_id: assuntoId,
                    data: dataEmissao,
                  }),
                });
                if (res.ok) {
                  // Gravação automática de MDP/MRP no servidor (rede de segurança, ver
                  // despacho-regularizacao/route.ts) — mesma rota deste botão.
                  const mdpFalhouServidor = res.headers.get("X-MDP-Falhou");
                  const mrpFalhouServidor = res.headers.get("X-MRP-Falhou");
                  const blob = await res.blob();
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement("a");
                  link.href = url; link.download = `indeferimento_${codigo}.docx`;
                  document.body.appendChild(link); link.click();
                  document.body.removeChild(link); URL.revokeObjectURL(url);
                  setIndeferimentoPendente(null);
                  setIndeferimentoParaReimprimir({ motivos, obs, numeroParecer, data: dataEmissao, fotos });
                  mostrarToast("✅ Documento de indeferimento gerado!");

                  // MDP: registra o indeferimento. Este botão gera documento fora
                  // do fluxo principal de despacho (que já registra no MDP) — sem
                  // isso, todo indeferimento deste slot ficava de fora do MDP, não
                  // só quando a chamada falhava (ver lib/lipDocumentosEmitidos.ts).
                  fetch("/api/mdp", {
                    method: "POST", credentials: "include",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      processo_codigo: codigo,
                      assunto_id: assuntoId || null,
                      tipo: "indeferimento",
                      numero: numeroParecer,
                      destinatario: null,
                      data_despacho: dataEmissao,
                      conteudo: { motivos, observacoes: obs || "" },
                    }),
                  })
                    .then((r) => { if (!r.ok) mostrarToast("⚠️ Indeferimento gerado, mas não foi registrado no MDP. Avise o suporte."); })
                    .catch(() => mostrarToast("⚠️ Indeferimento gerado, mas não foi registrado no MDP. Avise o suporte."));

                  await gravarTag({
                    tipo: "indeferimento",
                    numero_analise: analiseAtual?.numero_analise,
                    numero_despacho: numeroParecer,
                    data: dataEmissao,
                  });
                  setAnaliseAtual((prev: any) => prev ? { ...prev, numero_parecer: numeroParecer } : prev);

                  // Falha no registro automático de MDP/MRP no servidor — nunca some
                  // em silêncio (CLAUDE.md).
                  if (mdpFalhouServidor) mostrarToast(`⚠️ Indeferimento gerado, mas o registro automático de MDP falhou: ${decodeURIComponent(mdpFalhouServidor)}`);
                  else if (mrpFalhouServidor) mostrarToast(`⚠️ Indeferimento gerado, mas o registro automático de MRP falhou: ${decodeURIComponent(mrpFalhouServidor)}`);

                  // Consome o número SOMENTE após a geração bem-sucedida.
                  const _numCommitParecer = parseInt(numeroParecer, 10);
                  let _commitOkParecer = false;
                  for (let _t = 1; _t <= 3 && !_commitOkParecer; _t++) {
                    try {
                      const _rc = await fetch(`/api/numeracao/proximo?tipo=parecer&processo=${encodeURIComponent(codigo)}&modo=commit&numero=${encodeURIComponent(_numCommitParecer)}&data=${encodeURIComponent(dataEmissao)}${analiseAtual?.id ? `&analise_id=${encodeURIComponent(analiseAtual.id)}&analise_numero=${analiseAtual.numero_analise}` : ""}`, { credentials: "include" });
                      if (_rc.ok || _rc.status === 409) { _commitOkParecer = true; break; }
                    } catch { /* rede — tenta de novo */ }
                    if (_t < 3) await new Promise((r) => setTimeout(r, _t * 800));
                  }
                  if (!_commitOkParecer) mostrarToast("⚠️ Indeferimento gerado, mas a numeração de parecer não foi confirmada. Confira antes de gerar o próximo.");
                }
              } finally { setGerandoDespacho(false); }
            }}
            className="w-full bg-[#EA580C] hover:bg-[#C2410C] border border-[#EA580C] text-white font-bold py-2.5 rounded-lg text-sm">
              📄 Baixar Indeferimento
            </button>
          )}
          {!indeferimentoPendente && indeferimentoParaReimprimir && (
            <button onClick={async () => {
              setGerandoDespacho(true);
              try {
                const { motivos: _m, obs: _o, numeroParecer: _np, fotos: _f } = indeferimentoParaReimprimir;
                const res = await fetch("/api/despacho-regularizacao", { credentials: "include",
                  method: "POST", headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    processo: codigo, tipo: "indeferimento", numeroDespacho: _np,
                    naoConformes: _m, observacoes: _o,
                    fotos: (_f ?? []).map((f) => ({ base64: f.dataUrl.split(",")[1], tipo: f.tipo, legenda: f.legenda })),
                    analises: comPuladas(analises.slice().sort((a,b) => a.numero_analise - b.numero_analise).filter((a) => a.numero_analise <= (analiseAtual?.numero_analise ?? 1)).map((a) => ({ numero: a.numero_analise, data: dataDaAnalise(a), ultima: a.numero_analise === limiteAnalises })), analiseAtual?.numero_analise ?? 1), assunto_id: assuntoId,
                    data: indeferimentoParaReimprimir.data || dataEmissao,
                  }),
                });
                if (res.ok) {
                  const blob = await res.blob();
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement("a");
                  link.href = url; link.download = `indeferimento_${codigo}.docx`;
                  document.body.appendChild(link); link.click();
                  document.body.removeChild(link); URL.revokeObjectURL(url);
                  mostrarToast("✅ Parecer re-impresso com sucesso.");
                } else { mostrarToast("❌ Falha ao re-imprimir o parecer."); }
              } finally { setGerandoDespacho(false); }
            }} disabled={gerandoDespacho}
            className="w-full bg-[var(--bg-secondary)] hover:bg-[#FFF7ED] border border-[#EA580C] text-[#EA580C] font-medium py-2 rounded-lg text-sm transition-colors">
              🖨️ Re-imprimir Parecer {indeferimentoParaReimprimir.numeroParecer}
            </button>
          )}
          <button onClick={async () => { setDataEmissao(new Date().toLocaleDateString("pt-BR")); await salvarSilencioso(); if (!(await confirmarSePendente("o indeferimento"))) return; setModalIndeferimento(true); }} disabled={salvando}
            className="w-full bg-[#FEF2F2] hover:bg-[#DC2626] hover:text-white disabled:opacity-50 border border-[#DC2626] text-[#DC2626] font-bold py-2.5 rounded-lg text-sm transition-colors">
            ❌ Indeferir
          </button>

          <div className="border-t border-[var(--border)] pt-2">
            <h3 className="text-sm font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-3">Documentos</h3>

            <button
              onClick={() => window.open(`/mdp/${encodeURIComponent(codigo)}`, "_blank")}
              className="w-full mt-1.5 bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] border border-[var(--border)] text-[var(--text-secondary)] font-medium py-2 rounded-lg text-sm transition-colors flex items-center justify-center gap-2">
              📋 Ver Despachos (MDP)
            </button>
            <button onClick={() => abrirModalDespacho("arquivamento")} disabled={gerandoDespacho}
              className="w-full mt-1.5 bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] border border-[var(--border)] text-[var(--text-secondary)] font-medium py-2 rounded-lg text-sm transition-colors flex items-center justify-center gap-2">
              🗂️ Arquivamento
            </button>
            <div className="mt-2">
              <BotaoGerarLaudo
                processoId={codigo}
                onAntesDeGerar={() => confirmarSePendente("o laudo")}
                mrpData={{ assuntoNome, interessado: dadosLip?.proprietario?.valor ?? null, areaConstruida: Number((dadosLip?.areaTotal?.valor ?? "0").toString().replace(",", ".")) || 0, bairro: dadosLip?.bairro?.valor ?? null, numeroSei: dadosLip?.processo?.valor ?? codigo, numeroFisico: dadosLip?.processoFisico?.valor ?? null }}
                laudoJaEmitidoEm={laudoEmitido?.data}
                onSuccess={() => {
                  setTagsProcesso((prev: any) => [...(prev ?? []), { tipo: "laudo", data: new Date().toLocaleDateString("pt-BR"), numero_analise: analiseAtual?.numero_analise }]);
                  void gravarTag({
                    tipo: "laudo",
                    numero_analise: analiseAtual?.numero_analise,
                  });
                }}
              />
            </div>

          </div>
        </div>
      </div>

      {modalDespachoInterno && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl p-6 w-full max-w-lg shadow-2xl">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-[var(--text-primary)] font-bold text-lg">
                {reemitindoDI ? `🔄 Reemitir Despacho Interno nº ${numDI}` : "📨 Despacho Interno"}
              </h2>
              <button onClick={() => setModalDespachoInterno(false)} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] text-xl">✕</button>
            </div>
            {reemitindoDI && (
              <div className="mb-4 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-xs text-amber-800 font-medium">
                ⚠ Reemitindo dentro dos 15 min da emissão original — mesmo número, não consome novo da série.
              </div>
            )}
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-[var(--text-muted)] font-semibold uppercase tracking-wide">Nº Despacho</label>
                  {numDIBloqueio ? (
                    <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-xs text-red-700 font-medium">⚠ {numDIBloqueio}</div>
                  ) : (
                    <div className="bg-[var(--bg-secondary)] border border-[var(--accent)] rounded-lg px-3 py-2 text-sm font-bold text-[var(--text-primary)]">{numDI || "—"}</div>
                  )}
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-[var(--text-muted)] font-semibold uppercase tracking-wide">Data</label>
                  <input value={dataDI} onChange={e => setDataDI(e.target.value)} className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs text-[var(--text-muted)] font-semibold uppercase tracking-wide">Destinatário</label>
                <select value={destinoDI} onChange={e => setDestinoDI(e.target.value)} className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-indigo-500">
                  <option value="">Selecione...</option>
                  <option value="GERECCO">GERECCO</option>
                  <option value="GERAED">GERAED</option>
                  <option value="GERAGP">GERAGP</option>
                  <option value="DIRAAP">DIRAAP</option>
                  <option value="outro">Outro...</option>
                </select>
                {destinoDI === "outro" && (
                  <input value={destinoCustomDI} onChange={e => setDestinoCustomDI(e.target.value)} placeholder="Informe o destinatário" className="mt-2 bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                )}
              </div>
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-[var(--text-muted)] font-semibold uppercase tracking-wide">Conteúdo</label>
                  {padroesDI.length > 0 && (
                    <select value={padraoSelecionadoDI} onChange={e => {
                      const id = e.target.value;
                      setPadraoSelecionadoDI(id);
                      const p = padroesDI.find(x => x.id === id);
                      if (p) {
                        setCorpoDI(p.corpo);
                        if (p.destinatario_padrao) {
                          const fixo = ["GERECCO", "GERAED", "GERAGP", "DIRAAP"].includes(p.destinatario_padrao);
                          setDestinoDI(fixo ? p.destinatario_padrao : "outro");
                          if (!fixo) setDestinoCustomDI(p.destinatario_padrao);
                        }
                      }
                    }} className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded px-2 py-1 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-indigo-500">
                      <option value="">Usar um padrão...</option>
                      {padroesDI.map(p => <option key={p.id} value={p.id}>{p.titulo}</option>)}
                    </select>
                  )}
                </div>
                <textarea value={corpoDI} onChange={e => setCorpoDI(e.target.value)} rows={5} placeholder="Redija o conteúdo do despacho interno..." className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none" />
              </div>
            </div>
            <div className="flex gap-3 mt-6">
              <button onClick={handleDespachoInterno} disabled={gerandoDI || !numDI || !!numDIBloqueio || !destinoDI || !corpoDI}
                className="flex-1 bg-[#EFF6FF] hover:bg-[#2563EB] hover:text-white disabled:opacity-50 border border-[#2563EB] text-[#2563EB] font-bold py-2.5 rounded-lg text-sm transition-colors">
                {gerandoDI ? "⏳ Gerando..." : reemitindoDI ? "🔄 Reemitir e Baixar" : "📨 Gerar e Baixar"}
              </button>
              <button onClick={() => setModalDespachoInterno(false)}
                className="bg-[var(--bg-secondary)] hover:bg-[var(--border)] text-[var(--text-secondary)] font-bold py-2.5 px-4 rounded-lg text-sm transition-colors">
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
      {modalPendenciasLip && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--bg-card)] border border-orange-600 rounded-xl p-6 w-full max-w-lg">
            <h2 className="text-lg font-bold text-orange-400 mb-2">⚠️ Pendências no LIP</h2>
            <p className="text-[var(--text-secondary)] text-sm mb-3">Os seguintes campos estão vazios ou marcados com X. Deseja emitir o despacho mesmo assim?</p>
            <ul className="text-sm text-red-300 mb-4 max-h-48 overflow-y-auto list-disc pl-5">
              {pendenciasLip.map((p, i) => <li key={i}>{p}</li>)}
            </ul>
            <div className="flex gap-3">
              <button onClick={async () => { setModalPendenciasLip(false); setNumeracaoCarregando(true); try { const _r = await fetch(`/api/numeracao/proximo?tipo=despacho&processo=${encodeURIComponent(codigo)}&modo=peek`, { credentials: "include" }); const _j = await _r.json(); if (_j.ok) { setNumeroDespacho(String(_j.numero).padStart(3, "0")); setNumeracaoBloqueio(null); } else { setNumeroDespacho(""); setNumeracaoBloqueio(_j.esgotado ? "Faixa esgotada. Acesse Configurações → Numeração." : "Nenhuma faixa cadastrada. Acesse Configurações → Numeração."); } } catch { setNumeroDespacho(""); setNumeracaoBloqueio("Erro ao buscar número."); } finally { setNumeracaoCarregando(false); } setModalDespacho(true); }}
                className="flex-1 bg-orange-700 hover:bg-orange-600 text-[var(--text-primary)] font-bold py-2 rounded-lg text-sm">
                Emitir mesmo assim
              </button>
              <button onClick={() => setModalPendenciasLip(false)}
                className="flex-1 bg-[var(--bg-secondary)] hover:bg-slate-500 text-[var(--text-primary)] font-bold py-2 rounded-lg text-sm">
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal Limpar Análise individual */}
      {modalP3Individual && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={() => setModalP3Individual(false)}>
          <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-xl p-6 w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-bold text-[var(--text-primary)] mb-1">📎 Ler Arquivos Individuais</h2>

            <button
              type="button"
              onClick={() => inputP3IndividualRef.current?.click()}
              className="w-full mb-3 border border-dashed border-[var(--border-strong)] rounded-lg py-3 text-sm text-[var(--text-secondary)] hover:border-[#2563EB] hover:text-[#2563EB] transition-colors"
            >
              + Escolher PDFs
            </button>

            {arquivosP3Individual.length > 0 && (
              <div className="max-h-48 overflow-y-auto mb-4 flex flex-col gap-1">
                {arquivosP3Individual.map((f, i) => {
                  const n = f.name.toUpperCase();
                  const tipo = n.includes("VISTORIA")||n.includes("FISCAL") ? "VISTORIA" : n.includes("USO") ? "USO_SOLO" : n.includes("CHEADV") ? "CHEADV" : n.includes("PROJETO")||n.includes("LEVANTAMENTO") ? "PROJETO" : n.includes("CERTIDAO")||n.includes("CERTIDÃO") ? "CERTIDAO" : n.includes("ART")||n.includes("RRT") ? "ART" : n.includes("LAUDO") ? "LAUDO" : n.includes("BUSCA") ? "BUSCA" : n.includes("EMBARGO") ? "EMBARGO" : n.includes("ONEROSA") ? "ONEROSA" : "OUTRO";
                  const sei = f.name.match(/\b(\d{7,})\b/)?.[1] ?? null;
                  return (
                    <div key={`${f.name}-${i}`} className="flex items-center justify-between bg-[var(--bg-secondary)] rounded px-3 py-1.5 text-xs">
                      <span className="text-[var(--text-primary)] truncate max-w-[45%]">{f.name}</span>
                      <span className="text-[#2563EB] font-mono ml-2">{tipo}{sei ? ` · ${sei}` : " · sem SEI"}</span>
                      <div className="flex items-center gap-2 shrink-0 ml-2">
                        <span className="text-[var(--text-muted)]">{(f.size / 1024 / 1024).toFixed(1)}MB</span>
                        <button
                          type="button"
                          onClick={() => setArquivosP3Individual((prev) => prev.filter((_, idx) => idx !== i))}
                          className="text-red-400 hover:text-red-300"
                          aria-label={`Remover ${f.name}`}
                        >✕</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="mb-4 bg-[var(--bg-secondary)] rounded-xl p-3">
              <p className="text-xs text-[var(--text-secondary)] font-semibold mb-2">O que fazer com os itens do checklist que a leitura sugerir?</p>
              <div className="flex gap-2">
                <button onClick={() => setModoP3Individual("substituir")} className={`flex-1 py-2 rounded text-xs font-bold border transition-colors ${modoP3Individual === "substituir" ? "bg-[#2563EB] text-white border-[#2563EB]" : "border-[var(--border)] text-[var(--text-secondary)] hover:border-[#2563EB]"}`}>
                  🔄 Substituir as marcações do checklist
                </button>
                <button onClick={() => setModoP3Individual("sugerir")} className={`flex-1 py-2 rounded text-xs font-bold border transition-colors ${modoP3Individual === "sugerir" ? "bg-[#2563EB] text-white border-[#2563EB]" : "border-[var(--border)] text-[var(--text-secondary)] hover:border-[#2563EB]"}`}>
                  💡 Sugerir mudança do checklist
                </button>
              </div>
              {modoP3Individual === "substituir" && <p className="text-xs text-orange-400 mt-1">⚠️ Itens já marcados serão sobrescritos pela leitura.</p>}
              {modoP3Individual === "sugerir" && <p className="text-xs text-green-400 mt-1">✅ Só item em branco é preenchido — o resto fica como está, pra você revisar.</p>}
            </div>

            <div className="flex justify-end gap-2">
              <button onClick={() => setModalP3Individual(false)} className="px-4 py-2 rounded text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                Cancelar
              </button>
              <button
                disabled={arquivosP3Individual.length === 0 || !modoP3Individual}
                onClick={processarArquivosIndividuaisP3}
                className={`px-4 py-2 rounded font-bold text-sm ${(arquivosP3Individual.length === 0 || !modoP3Individual) ? "bg-[var(--bg-secondary)] text-[var(--text-muted)] cursor-not-allowed" : "bg-[#2563EB] hover:bg-[#1d4fd8] text-white"}`}
              >
                🔍 Processar ({arquivosP3Individual.length} arquivo{arquivosP3Individual.length !== 1 ? "s" : ""})
              </button>
            </div>
          </div>
        </div>
      )}

      {modalLimparAnalise !== null && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--bg-card)] border-2 border-red-600 rounded-xl p-6 w-full max-w-md">
            <h2 className="text-lg font-bold text-red-400 mb-2">⚠️ Excluir Análise {modalLimparAnalise}</h2>
            <p className="text-sm text-[var(--text-primary)] mb-4">
              A <strong>Análise {modalLimparAnalise}</strong> sai da lista por completo — itens, observações, fontes,
              aceites e revisão. Ela volta a aparecer como nunca iniciada. Esta ação não pode ser desfeita.
            </p>
            <p className="text-xs text-[var(--text-muted)] mb-4">
              As outras análises não são afetadas. Se esta análise já emitiu despacho ou parecer, a exclusão é
              recusada — o número já saiu da faixa e o registro da emissão ficaria sem origem.
            </p>
            <div className="flex gap-3">
              <button onClick={() => setModalLimparAnalise(null)}
                className="flex-1 bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] font-bold py-2 rounded-lg text-sm">
                Cancelar
              </button>
              <button onClick={() => limparAnalise(modalLimparAnalise)}
                className="flex-1 bg-red-700 hover:bg-red-600 text-white font-bold py-2 rounded-lg text-sm">
                Excluir Análise {modalLimparAnalise}
              </button>
            </div>
          </div>
        </div>
      )}

      {modalCopiarAnalise !== null && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--bg-card)] border-2 border-[var(--border-strong)] rounded-xl p-6 w-full max-w-md">
            <h2 className="text-lg font-bold text-[var(--text-primary)] mb-2">
              📄 Copiar Análise {modalCopiarAnalise - 1} → Análise {modalCopiarAnalise}
            </h2>
            <p className="text-sm text-[var(--text-primary)] mb-4">
              Todo o checklist da <strong>Análise {modalCopiarAnalise}</strong> será substituído pelas
              respostas da <strong>Análise {modalCopiarAnalise - 1}</strong>, incluindo observações.
              O que estiver marcado hoje na Análise {modalCopiarAnalise} será perdido.
            </p>
            <p className="text-xs text-[var(--text-muted)] mb-4">
              Lembre-se: os &ldquo;conforme&rdquo; copiados foram dados sobre a prancha da análise
              anterior — confira item a item contra o projeto corrigido antes de emitir.
            </p>
            <div className="flex gap-3">
              <button onClick={() => setModalCopiarAnalise(null)}
                className="flex-1 bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] font-bold py-2 rounded-lg text-sm">
                Cancelar
              </button>
              <button onClick={() => copiarAnaliseAnterior(modalCopiarAnalise)}
                className="flex-1 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] font-bold py-2 rounded-lg text-sm">
                Copiar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Exportar Excel */}
      {modalExportar && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-xl p-6 w-full max-w-sm">
            <h2 className="text-base font-bold text-[var(--text-primary)] mb-4">📊 Exportar Excel</h2>
            <p className="text-xs text-[var(--text-muted)] mb-4">Escolha o que deseja exportar:</p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  if (!analiseAtual?.id) return;
                  /**
                   * "MAC só finaliza com a exportação de documento — primeiro exporta o
                   * documento, depois o Excel" (08/09/2026, pedido do Fábio). Aviso, não trava:
                   * exportar rascunho pra revisão é uso legítimo, e travar aqui mexeria perto
                   * demais da emissão em produção do Slot 1 sem tempo de testar a fundo.
                   */
                  const tagDesta = (tagsProcesso ?? []).find((t: any) =>
                    t && typeof t === "object" && Number(t.numero_analise) === Number(analiseAtual.numero_analise));
                  const jaEmitiuDocumento = !!analiseAtual.numero_despacho || !!analiseAtual.numero_parecer || !!tagDesta;
                  if (!jaEmitiuDocumento && !window.confirm(
                    "Esta análise ainda não emitiu documento (despacho/parecer/laudo). O Excel do MAC costuma vir DEPOIS do documento — exportar mesmo assim?"
                  )) return;
                  window.open(`/api/regularizacao-sei/mac/exportar-mac?analiseId=${analiseAtual.id}&codigo=${encodeURIComponent(codigo)}`, "_blank");
                  setModalExportar(false);
                }}
                disabled={!analiseAtual?.id}
                className="w-full bg-[var(--primary)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white font-bold py-2.5 rounded-lg text-sm transition-colors">
                📋 Análise {analiseAtual?.numero_analise ?? "—"} (atual)
              </button>
              <button
                onClick={() => {
                  window.open(`/api/regularizacao-sei/mac/exportar-mac?todas=true&codigo=${encodeURIComponent(codigo)}`, "_blank");
                  setModalExportar(false);
                }}
                className="w-full bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-strong)] text-[var(--text-primary)] font-bold py-2.5 rounded-lg text-sm transition-colors">
                📚 Todas as análises ({analises.length} planilha{analises.length !== 1 ? "s" : ""})
              </button>
            </div>
            <button onClick={() => setModalExportar(false)} className="w-full mt-3 text-[var(--text-muted)] text-xs hover:underline">Cancelar</button>
          </div>
        </div>
      )}

      {contraGptVisivel && contraGptAberta && analiseAtual?.id && (
        <ContraAnaliseRegularizacaoSei key={analiseAtual.id} codigo={codigo} rotaFicha="/api/regularizacao-sei/processo/carregar" rotulos={rotulosLip}
          analise={{ id: String(analiseAtual.id), numero: Number(analiseAtual.numero_analise), documento: documentoDaAnalise() }}
          itens={checklistItens} marcas={itens} salvarAntes={() => (documentoDaAnalise() ? Promise.resolve(true) : gravarContraAnalise({ itens, fontes, aceites }))}
          aoAceitar={aceitarContraAnalise} aoFechar={() => setContraGptAberta(false)} />
      )}

      {/* Modal Importar Excel */}
      {modalImportar && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-xl p-6 w-full max-w-sm">
            <h2 className="text-base font-bold text-[var(--text-primary)] mb-4">📥 Importar Excel</h2>
            <p className="text-xs text-[var(--text-muted)] mb-4">Escolha o que deseja importar:</p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => { setImportScope("atual"); setModalImportar(false); inputImportRef.current?.click(); }}
                disabled={!analiseAtual?.id}
                className="w-full bg-[var(--primary)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white font-bold py-2.5 rounded-lg text-sm transition-colors">
                📋 Análise {analiseAtual?.numero_analise ?? "—"} (atual)
                <span className="block text-xs font-normal opacity-80">Arquivo com 1 planilha</span>
              </button>
              <button
                onClick={() => { setImportScope("todas"); setModalImportar(false); inputImportRef.current?.click(); }}
                className="w-full bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-strong)] text-[var(--text-primary)] font-bold py-2.5 rounded-lg text-sm transition-colors">
                📚 Todas as análises
                <span className="block text-xs font-normal text-[var(--text-muted)]">Arquivo com múltiplas planilhas (Analise 1, Analise 2…)</span>
              </button>
            </div>
            <button onClick={() => setModalImportar(false)} className="w-full mt-3 text-[var(--text-muted)] text-xs hover:underline">Cancelar</button>
          </div>
        </div>
      )}
      {modalIndeferimento && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--bg-card)] border border-red-700 rounded-xl p-6 w-full max-w-lg">
            <h2 className="text-lg font-bold text-red-400 mb-4">❌ Indeferimento por Impossibilidade de Análise</h2>
            <p className="text-xs text-[var(--text-muted)] mb-3">Selecione o(s) motivo(s):</p>
            {[
              "Uso do solo não definido — atividade sem classificação permitida para regularização",
              "Edificação com mais de 7 pavimentos — vedada pela LC 314/2018",
              "Reforma ou construção após 04/03/2022 — não elegível para regularização",
              "Edificação em APP/APM — vedada pela legislação ambiental",
              "Processo sem documentação mínima para análise",
              MOTIVO_IMOVEL_DUPLICADO,
            ].map((motivo) => (
              <label key={motivo} className="flex items-start gap-2 mb-2 cursor-pointer">
                <input type="checkbox" className="mt-1" checked={motivosIndeferimento.includes(motivo)}
                  onChange={(e) => {
                    if (e.target.checked) setMotivosIndeferimento((p) => [...p, motivo]);
                    else setMotivosIndeferimento((p) => p.filter((m) => m !== motivo));
                  }} />
                <span className="text-sm text-[var(--text-secondary)]">{motivo}</span>
              </label>
            ))}
            <textarea value={obsIndeferimento} onChange={(e) => setObsIndeferimento(e.target.value)}
              placeholder="Observações adicionais (opcional)..."
              className="w-full mt-3 bg-[var(--bg-secondary)] border border-[var(--border-strong)] rounded p-2 text-sm text-[var(--text-primary)] placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500 resize-none h-20" />

            <div className="mt-3">
              <label className="text-xs text-[var(--text-muted)] font-semibold uppercase tracking-wide">
                Fotos anexas (opcional) — prints de imagem histórica, sistemas externos, etc.
              </label>
              <label className="mt-1 flex items-center justify-center gap-2 border border-dashed border-[var(--border-strong)] rounded p-2 text-xs text-[var(--text-muted)] cursor-pointer hover:bg-[var(--bg-secondary)]">
                📷 Clique para anexar foto(s)
                <input type="file" accept="image/*" multiple className="hidden"
                  onChange={(e) => { adicionarFotosIndeferimento(e.target.files); e.target.value = ""; }} />
              </label>
              {fotosIndeferimento.map((foto) => (
                <div key={foto.id} className="flex gap-2 items-start mt-2 bg-[var(--bg-secondary)] rounded p-2">
                  <img src={foto.dataUrl} alt="" className="w-20 h-20 object-cover rounded shrink-0" />
                  <div className="flex-1 min-w-0">
                    <textarea value={foto.gerandoLegenda ? "Gerando legenda com o URBIS..." : foto.legenda}
                      disabled={foto.gerandoLegenda}
                      onChange={(e) => setFotosIndeferimento((prev) => prev.map((f) => f.id === foto.id ? { ...f, legenda: e.target.value } : f))}
                      placeholder="Legenda da foto..."
                      className="w-full bg-[var(--bg-primary)] border border-[var(--border-strong)] rounded p-1.5 text-xs text-[var(--text-primary)] resize-none h-14 disabled:opacity-60" />
                  </div>
                  <button onClick={() => setFotosIndeferimento((prev) => prev.filter((f) => f.id !== foto.id))}
                    className="text-[var(--text-muted)] hover:text-red-400 text-xs shrink-0">✕</button>
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-1 mt-3">
              <label className="text-xs text-[var(--text-muted)] font-semibold uppercase tracking-wide">Data de emissão do parecer</label>
              <input
                type="text"
                inputMode="numeric"
                value={dataEmissao}
                onChange={(e) => setDataEmissao(mascararDataBR(e.target.value))}
                placeholder="dd/mm/aaaa"
                className="bg-[var(--bg-secondary)] border border-[var(--border-strong)] rounded px-3 py-2 text-sm font-bold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-red-500" />
            </div>
            <div className="flex gap-3 mt-4">
              <button onClick={() => setModalIndeferimento(false)}
                className="flex-1 bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] font-bold py-2 rounded-lg text-sm">
                Cancelar
              </button>
              <button
                disabled={salvando}
                onClick={async () => {
                  const motivosCopy = [...motivosIndeferimento];
                  const obsCopy = obsIndeferimento;
                  const fotosCopy = [...fotosIndeferimento];
                  setIndeferimentoPendente({ motivos: motivosCopy, obs: obsCopy, fotos: fotosCopy });
                  setModalIndeferimento(false);
                  setMotivosIndeferimento([]);
                  setObsIndeferimento("");
                  setFotosIndeferimento([]);
                  await salvar("indeferido");
                }}
                className="flex-1 bg-red-700 hover:bg-red-600 disabled:opacity-50 text-[var(--text-primary)] font-bold py-2 rounded-lg text-sm">
                Confirmar Indeferimento
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL — Itens IA pendentes de confirmação */}
      {modalItensPendentesIA && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--bg-card)] border border-yellow-500/40 rounded-2xl p-6 w-full max-w-3xl shadow-2xl">
            <div className="flex items-center gap-3 mb-3">
              <span className="text-2xl">🤖</span>
              <h2 className="text-[var(--text-primary)] font-bold text-xl">Itens sugeridos pela IA aguardam aprovação</h2>
            </div>
            <p className="text-[var(--text-muted)] text-sm mb-4">
              Há pendências antes de emitir {rotuloEmissao}: campos do LIP marcados com "X" (você afirmou que o documento não traz) e/ou itens do checklist do MAC que a IA sugeriu e você ainda não confirmou ou rejeitou. Você pode emitir assim mesmo — a decisão é sua.
            </p>
            <div className="max-h-[60vh] overflow-y-auto mb-5 pr-1 space-y-5">
              {itensPendentesIA.some((i: any) => i.origem === "lip") && (
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-[var(--accent)] mb-2">📋 Campos do LIP marcados como rascunho (X)</p>
                  <ul className="space-y-2">
                    {itensPendentesIA.filter((i: any) => i.origem === "lip").map((item) => (
                      <li key={item.id} className="flex items-start gap-3 bg-[var(--bg-secondary)]/60 border border-[var(--accent)]/30 rounded-xl px-4 py-3 text-sm">
                        <span className="text-[var(--accent)] mt-0.5 text-lg shrink-0">📋</span>
                        <div className="flex flex-col gap-1 min-w-0">
                          <span className="text-xs text-[var(--accent)] font-semibold uppercase tracking-wide">Aba do LIP — {item.grupo || "LIP"}</span>
                          <span className="text-[var(--text-primary)] leading-relaxed">{item.texto || item.id}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {itensPendentesIA.some((i: any) => i.origem === "mac") && (
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-[var(--warning)] mb-2">☑ Itens do MAC sugeridos pela IA (não confirmados)</p>
                  <ul className="space-y-2">
                    {itensPendentesIA.filter((i: any) => i.origem === "mac").map((item) => (
                      <li key={item.id} className="flex items-start gap-3 bg-[var(--bg-secondary)]/60 border border-yellow-500/20 rounded-xl px-4 py-3 text-sm">
                        <span className="text-yellow-400 mt-0.5 text-lg shrink-0">⚠</span>
                        <div className="flex flex-col gap-1 min-w-0">
                          <span className="text-xs text-[var(--warning)] font-semibold uppercase tracking-wide">Grupo do MAC — {item.grupo || "Checklist"}</span>
                          <span className="text-[var(--text-primary)] leading-relaxed">{item.texto || item.id}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => { setModalItensPendentesIA(false); const r = resolverPendencias.current; resolverPendencias.current = null; r?.(true); }}
                className="flex-1 bg-[var(--ia)] hover:bg-[var(--accent-hover)] text-[var(--text-primary)] font-bold py-2.5 rounded-lg text-sm transition-colors">
                Emitir mesmo assim
              </button>
              <button
                onClick={() => { setModalItensPendentesIA(false); const r = resolverPendencias.current; resolverPendencias.current = null; r?.(false); }}
                className="flex-1 bg-[var(--bg-secondary)] hover:bg-slate-500 text-[var(--text-primary)] font-bold py-2.5 rounded-lg text-sm transition-colors">
                Voltar e revisar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}