"use client";

/**
 * Tela do MAC do Slot 5 — Aprovação de Projeto.
 *
 * Isolada do Slot 1: nenhum import de app/analise-regularizacao ou app/analise-aceite-sei; toda
 * a persistência passa por /api/mac/slot-05/analise, que só enxerga tipo_processo = slot_05.
 * A estrutura visual (cabeçalho, legenda, coluna de ações, índice, atalhos por grupo, aba OBS)
 * segue o padrão da tela do Slot 1 por decisão do usuário — replicada por leitura, nunca
 * importada, para que uma mudança aqui não possa atingir a Regularização/Aceite.
 *
 * O que ela faz de diferente: "PREENCHER DO LIP" lê o que a leitura da PASTA já congelou (campos
 * do LIP + texto dos PDFs guardado no MHD) e marca sozinho os grupos que não se aplicam.
 */

import ContraAnaliseGpt, { type DecisaoContraAnalise } from "@/components/aprovacaoProjeto/ContraAnaliseGpt";
import { observacaoDeLargura, textoLarguras, type ViaSalva } from "@/lib/mac-motor/slot5/larguraDeVias";
import { viasForamVerificadas, type ViasVerificadas } from "@/lib/mac-motor/slot5/viasVerificadas";
import { FILTROS_TEMA, type FiltroTema } from "@/lib/mac-motor/slot5/temas";
import {
  avaliarAcessoVertical, FONTE_ACESSO_VERTICAL, ITEM_ACESSO_VERTICAL, podeMarcarAcesso, type DadosAcesso,
} from "@/lib/mac-motor/slot5/acessoVertical";
import { LIMITE_ANALISES_PADRAO } from "@/lib/macLimiteAnalisesSlots";
import { usePularAnalise } from "@/components/mac/usePularAnalise";
import ModalPularAnalise from "@/components/mac/ModalPularAnalise";
import SeloOffline from "@/components/offline/SeloOffline";
import LiberarCelular from "@/components/mobile/LiberarCelular";
import { apagarCopiasDoUsuario, guardarCopia, lerCopia } from "@/lib/offline/armazem";
import { apagarTudo as apagarKitsContraAnalise } from "@/lib/mac-motor/slot5/cofreContraAnalise";
import { contarDeFora, mesclarAnalise, normalizarEstado, type EstadoAnalise } from "@/lib/mac-motor/slot5/mesclarAnalise";
import { ehQueda, enfileirar, identificarUsuario, pendenciaDoProcesso } from "@/lib/offline/fila";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useParams, useRouter } from "next/navigation";
import AvisoEnviadoSei from "@/components/mdp/AvisoEnviadoSei";
import { marcarAviso, podeAvisar } from "@/lib/avisoIntervalo";
import type {
  RelatorioImportado as RelatorioContraConferencia,
  AchadoImportado,
} from "@/lib/mac-motor/slot5/contraConferencia";
import { useAuditoria } from "@/hooks/useAuditoria";
import { ASSUNTO_ID_SLOT5, TIPO_PROCESSO_SLOT5 } from "@/lib/mac-motor/slot5/constantes";
import { MOTIVOS_INDEFERIMENTO_SLOT5 } from "@/lib/mac-motor/slot5/motivosIndeferimento";
import {
  avaliarCargaDescarga, avaliarEstudos, comoNumero, fmt, vereditoDoEstudo,
  type DadosEstudos,
} from "@/lib/mac-motor/slot5/estudosExigencias";

/** Foto anexa ao parecer de indeferimento — legenda sugerida pela IA, sempre editável. */
type FotoAnexo = { id: string; dataUrl: string; tipo: "png" | "jpg"; legenda: string; gerandoLegenda: boolean };

type Status = "conforme" | "nao_conforme" | "nao_aplica";
type Item = { id: string; texto: string; grupo: string; ordem: number; ref?: string | null };
type Analise = {
  id: string; numero_analise: number; status: string;
  itens: Record<string, Status>; fontes: Record<string, string>; observacoes: string;
  observacoes_por_item?: Record<string, string>;
  // Números emitidos. Séries distintas: a mesma análise pode sair com despacho E parecer.
  // A fonte de numeração é a MESMA dos Slots 1 e 2 (/api/numeracao/proximo) — decisão do Fábio:
  // todos os slots consomem a mesma série, com as mesmas regras.
  numero_despacho?: string | null;
  numero_despacho_interno?: string | null;
  numero_parecer?: string | null;
  data_despacho?: string | null;
  /* Tudo que o analista decide e NÃO é resposta de item. Vive na análise, não no navegador:
   *   · `filtros`  — quais ele já aceitou/recusou. Sem isto, a aplicação automática da abertura
   *                  remarcava, a cada visita, exatamente o que ele tinha desfeito;
   *   · `unidadeTerritorial` e `estudos` — a sigla da UT e os números que o LIP não tem
   *                  (depósito/produção, pátio desenhado, capacidade, alunos). Ficavam só no
   *                  localStorage: trocar de computador, ou limpar o navegador, apagava tudo. */
  aceites?: Aceites | null;
};
type FiltroProposto = {
  id: string; nome: string; recomendado: boolean; justificativa: string;
  statusAlvo: Status; qtd: number; itensIds: string[];
  grupos: { grupo: string; qtd: number }[];
};
type Proposta = {
  total: number; camposPreenchidos: number;
  /** "banco" = filtros cadastrados em Gerenciar Filtros · "codigo" = regras fixas de fallback. */
  origem?: "banco" | "codigo";
  filtros: FiltroProposto[];
  indecisas: { regraId: string; nome: string; camposFaltando: string[] }[];
};

const ABA_OBS = "__OBS__";
/** Avisos dos filtros e do SEI: no máximo um a cada 15 min por processo (Fábio, 22/12/2026). */
const AVISO_MINUTOS = 15;

/** Decisões da análise que não são resposta de item. Gravadas em `analises_mac.aceites`. */
type Aceites = {
  filtros?: Record<string, "aceito" | "recusado">;
  unidadeTerritorial?: string;
  estudos?: Partial<ManuaisEstudos>;
  /** Larguras de rua e calçada conferidas no Cadastro Imobiliário — sem isto o documento não sai. */
  vias?: ViasVerificadas;
};

/** Números que o LIP não tem e o analista informa — EIT/EIV e carga e descarga dependem deles. */
type ManuaisEstudos = {
  areaDepositoProducao: string; areaPatioProjetada: string; atividadeAnexoI: boolean;
  areaAdministrativa: string;
  capacidadeReuniao: string; alunosPorTurno: string;
};

const ESTILO: Record<Status, { bg: string; borda: string; texto: string; icone: string; rotulo: string }> = {
  conforme: { bg: "#ECFDF5", borda: "#059669", texto: "#059669", icone: "✅", rotulo: "Conforme" },
  nao_conforme: { bg: "#FEF2F2", borda: "#DC2626", texto: "#DC2626", icone: "❌", rotulo: "Não Conforme" },
  nao_aplica: { bg: "#EFF6FF", borda: "#2563EB", texto: "#2563EB", icone: "⬜", rotulo: "Não se Aplica" },
};
const STATUS: Status[] = ["conforme", "nao_conforme", "nao_aplica"];

/** Cor do box de cada grupo no índice — resume, sem precisar abrir, o que está marcado lá dentro.
 * Vermelho ganha de todos (um item não conforme já reprova o grupo); azul só quando o grupo inteiro
 * é "não se aplica"; verde quando está todo respondido e sem erro; branco enquanto faltar resposta.
 * Tons claros, para o texto continuar legível por cima. */
const ESTADO_GRUPO: Record<EstadoGrupo, { bg: string; borda: string; rotulo: string }> = {
  vermelho: { bg: "#FEF2F2", borda: "#FCA5A5", rotulo: "tem item não conforme" },
  verde: { bg: "#ECFDF5", borda: "#6EE7B7", rotulo: "tudo conforme" },
  azul: { bg: "#EFF6FF", borda: "#93C5FD", rotulo: "não se aplica" },
  neutro: { bg: "var(--bg-card)", borda: "var(--border)", rotulo: "" },
};
type EstadoGrupo = "vermelho" | "verde" | "azul" | "neutro";


function semAcento(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/* --- Filtro de UNIDADE TERRITORIAL ---------------------------------------------------------------
 * Boa parte do checklist do Slot 5 fala de uma unidade territorial específica ("AA e ADD admite-se
 * ...", "AAB = 90,00 m² ..."). Sabendo em qual UT o terreno está, tudo que trata SÓ de outras UTs
 * sai da análise. As siglas abaixo foram levantadas item a item no modelo do Slot 5 (21/08/2026);
 * a que o analista digitar também conta, mesmo fora desta lista. */
const UNIDADES_TERRITORIAIS = ["AA", "AAB", "AAD", "ADD", "AOS", "ARAU", "APA", "APAC", "AEIS", "AEBT"];

/** Sigla isolada: "AAB" casa em "AAB e AOS", mas não dentro de "ACRÉSCIMO" nem de "APAC". */
function reUnidade(sigla: string) {
  return new RegExp(`(?<![\\p{L}\\p{N}])${sigla}(?![\\p{L}\\p{N}])`, "u");
}

/* Nome por extenso → sigla. Nem todo Uso do Solo escreve a sigla entre parênteses: o do 50724
 * termina em "- AAB", mas o do 48535 escreve só "ÁREA DE ADENSAMENTO BÁSICO" e o do 48533 só
 * "ÁREA ADENSÁVEL". A tabela abaixo é a MESMA que o prompt do Slot 5 já declara em
 * `lib/mac-motor/slot5/promptP3.ts` — não é dedução minha sobre a lei. */
const NOME_DA_UNIDADE: { termo: string; sigla: string }[] = [
  { termo: "ADENSAMENTO BASICO", sigla: "AAB" },
  { termo: "DESACELERACAO DA DENSIDADE", sigla: "ADD" },
  { termo: "DESACELERACAO DE DENSIDADE", sigla: "ADD" },
  { termo: "OCUPACAO SUSTENTAVEL", sigla: "AOS" },
  { termo: "AREA ADENSAVEL", sigla: "AA" },
];

/** Extrai a sigla do que vier: "ÁREA DE ADENSAMENTO BÁSICO - AAB" → "AAB"; "aos" → "AOS";
 * "ÁREA DE ADENSAMENTO BÁSICO" (sem a sigla escrita) → "AAB", pela tabela acima.
 *
 * O que NÃO faz mais: inventar sigla. A versão anterior devolvia "a última palavra curta", então
 * "ÁREA DE ADENSAMENTO BÁSICO" virava "BASICO" e "ÁREA DE OCUPAÇÃO SUSTENTÁVEL" virava "DE" —
 * lixo que ia parar no campo da tela como se fosse unidade territorial. Sem reconhecer, devolve
 * vazio e o analista digita: melhor em branco do que errado (regra do Slot 5, nunca chutar). */
function siglaDaUnidade(bruto: string) {
  const limpo = semAcento(String(bruto ?? "")).toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  if (!limpo) return "";
  const tokens = limpo.split(" ").filter((t) => /^[A-Z]{2,6}$/.test(t));
  const conhecida = tokens.find((t) => UNIDADES_TERRITORIAIS.includes(t));
  if (conhecida) return conhecida;
  const porNome = NOME_DA_UNIDADE.find((n) => limpo.includes(n.termo));
  if (porNome) return porNome.sigla;
  // Sigla curta digitada à mão pelo analista (inclusive uma nova, fora da lista): só quando o
  // texto inteiro É a sigla — não quando é uma frase da qual se pescaria uma palavra qualquer.
  if (/^[A-Z]{2,6}$/.test(limpo)) return limpo;
  return "";
}

/** Siglas de UT citadas por um item. */
function unidadesCitadas(texto: string, minha: string) {
  const lista = [...new Set([...UNIDADES_TERRITORIAIS, ...(minha ? [minha] : [])])];
  return lista.filter((sigla) => reUnidade(sigla).test(texto ?? ""));
}

/** "exceto AOS e ARAU" inverte a regra do item — aí o filtro não decide, é do analista.
 * "EXCETO SETOR SUL E JAÓ" não é exceção de UT e não bloqueia nada. */
function excecaoDeUnidade(texto: string, minha: string) {
  const t = semAcento(texto ?? "");
  const lista = [...new Set([...UNIDADES_TERRITORIAIS, ...(minha ? [minha] : [])])];
  for (const m of t.matchAll(/exceto|excecao|salvo/g)) {
    const janela = t.slice(m.index ?? 0, (m.index ?? 0) + 60);
    if (lista.some((sigla) => reUnidade(sigla.toLowerCase()).test(janela))) return true;
  }
  return false;
}

/** Veredito do item para a UT informada:
 * "outra" = fala só de outras UTs (sai da análise) · "minha" = cita a minha (fica) ·
 * "excecao" = regra invertida, fica para o analista · null = não fala de UT nenhuma. */
function vereditoDeUnidade(texto: string, minha: string): "outra" | "minha" | "excecao" | null {
  if (!minha) return null;
  const citadas = unidadesCitadas(texto, minha);
  if (!citadas.length) return null;
  if (excecaoDeUnidade(texto, minha)) return "excecao";
  return citadas.includes(minha) ? "minha" : "outra";
}


/** A fonte de uma marca é de FILTRO DO LIP (`mac_slot5_filtros`, calculado dos campos do LIP) quando
 *  vem como `Filtro "RÓTULO"` e o rótulo NÃO é um filtro de tema decidido na tela. É a mesma regra
 *  que o monitor "do LIP" usa para contar — o botão "Do LIP" e o anel mostram os mesmos itens. */
const ROTULOS_TEMA = new Set<string>([...FILTROS_TEMA.map((f) => f.rotulo), "UNIDADE TERRITORIAL"]);
function fonteEhDoLip(f: string): boolean {
  const nome = f.match(/^Filtro "([^"]+)"/)?.[1];
  return !!nome && !ROTULOS_TEMA.has(nome);
}

/** Destaca no texto do item onde a busca bateu — compara sem acento/caixa (igual ao filtro dos
 * grupos), mas devolve o texto ORIGINAL com só o trecho achado em fundo amarelo. */
function destacarBusca(texto: string, queryBruta: string): ReactNode {
  const q = semAcento(queryBruta.trim());
  if (!q) return texto;
  const alvo = semAcento(texto);
  if (alvo.length !== texto.length) return texto; // normalização mudou o tamanho — não arrisca destacar errado
  const partes: ReactNode[] = [];
  let cursor = 0;
  let pos = alvo.indexOf(q, cursor);
  if (pos === -1) return texto;
  while (pos !== -1) {
    if (pos > cursor) partes.push(texto.slice(cursor, pos));
    partes.push(
      <mark key={pos} style={{ background: "#FDE047", color: "#1a1a1a" }}>{texto.slice(pos, pos + q.length)}</mark>
    );
    cursor = pos + q.length;
    pos = alvo.indexOf(q, cursor);
  }
  if (cursor < texto.length) partes.push(texto.slice(cursor));
  return partes;
}

/** Termo casado por palavra inteira, sem acento — aceita termo de mais de uma palavra. */
function itemCitaTermo(texto: string, termo: string) {
  const t = semAcento(texto ?? "");
  const alvo = semAcento(termo);
  return new RegExp(`(?<![\\p{L}\\p{N}])${alvo.replace(/\s+/g, "\\s+")}(?![\\p{L}\\p{N}])`, "u").test(t);
}

/** Embute o que o item tinha ANTES de um filtro marcar por cima, pra "Desfazer" devolver
 * exatamente aquilo (inclusive uma marcação manual) em vez de só limpar. */
function embutirRestauracao(fonteNova: string, statusAnterior?: Status, fonteAnterior?: string) {
  if (!statusAnterior) return fonteNova;
  const payload = encodeURIComponent(JSON.stringify({ s: statusAnterior, f: fonteAnterior ?? "" }));
  return `${fonteNova} §R:${payload}`;
}
function extrairRestauracao(fonte: string | undefined): { status: Status; fonte: string } | null {
  const m = (fonte ?? "").match(/ §R:(.+)$/);
  if (!m) return null;
  try {
    const obj = JSON.parse(decodeURIComponent(m[1]));
    return { status: obj.s as Status, fonte: String(obj.f ?? "") };
  } catch { return null; }
}

/** `manual` = classificação item → filtro feita pelo administrador (botão 🏷️). VENCE a regra: o item
 *  classificado em outro filtro (ou em "nenhum") sai deste tema; o classificado neste entra mesmo sem casar. */
function itensDoTema(itens: Item[], f: FiltroTema, manual: Record<string, string> = {}) {
  const meu = `tema:${f.id}`;
  const base = (() => {
    if (f.idsExplicitos) {
      const alvo = new Set(f.idsExplicitos);
      return (it: Item) => alvo.has(it.id);
    }
    const extras = new Set(f.idsExtras ?? []);
    const fora = new Set(f.idsFora ?? []);
    return (it: Item) => !fora.has(it.id)
      && (extras.has(it.id) || f.termos.some((termo) => itemCitaTermo(it.texto, termo)));
  })();
  return itens.filter((it) => (manual[it.id] ? manual[it.id] === meu : base(it)));
}

/** Funil do filtro do Excel — o ícone do botão que classifica o item em um filtro. */
function IconeFunil({ tamanho = 13 }: { tamanho?: number }) {
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 16 16" aria-hidden="true" className="inline-block">
      <path d="M1.5 2h13a.5.5 0 0 1 .38.82L10 8.6V14a.5.5 0 0 1-.76.43l-2.5-1.5A.5.5 0 0 1 6.5 12.5V8.6L1.12 2.82A.5.5 0 0 1 1.5 2z"
        fill="currentColor" />
    </svg>
  );
}

/** Ícone de origem da resposta — mesma ideia do 🤖/✏️ do MAC do Slot 1, com um a mais (🎛️ filtro). */
function origemDoItem(fonte: string | undefined): { icone: string; rotulo: string } | null {
  if (!fonte) return null;
  // "§R:..." é o que "Desfazer" precisa pra devolver a marcação de antes — nunca aparece pro
  // analista, só o texto legível na frente dele.
  const legivel = fonte.replace(/ §R:.+$/, "");
  if (legivel.startsWith("Filtro")) return { icone: "🎛️", rotulo: legivel };
  if (legivel.startsWith("IA")) return { icone: "🤖", rotulo: legivel };
  if (legivel.startsWith("Celular")) return { icone: "📱", rotulo: `Marcado pelo celular (${legivel.replace(/^Celular — /, "")})` };
  return { icone: "✍️", rotulo: legivel === "manual" ? "Marcado manualmente" : legivel };
}

export default function AnaliseAprovacaoProjeto() {
  const router = useRouter();
  // Quantas análises este slot permite — configurável no admin (coluna "Análises" em Assuntos). A última
  // indefere, a penúltima avisa. Padrão 5 até a resposta chegar (comportamento de antes).
  const [limiteAnalises, setLimiteAnalises] = useState<number>(LIMITE_ANALISES_PADRAO);
  useEffect(() => {
    fetch("/api/mac/limite-analises", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => { const n = Number(j?.data?.["slot_05"]); if (j?.ok && n >= 1) setLimiteAnalises(n); })
      .catch(() => {});
  }, []);
  const codigo = decodeURIComponent(String(useParams()?.codigo ?? ""));
  // Auditoria alimenta o MAP. O Slot 5 não registrava nada — o módulo enxergava
  // Regularização/Aceite e um buraco no lugar da Aprovação de Projeto.
  const { registrar } = useAuditoria();

  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [processo, setProcesso] = useState<{
    proprietario: string | null; bairro: string | null; logradouro: string | null;
    areaTotal: string | null; numeroSei: string | null;
  } | null>(null);
  const [pendenciasLip, setPendenciasLip] = useState<string[]>([]);
  const [bannerAberto, setBannerAberto] = useState(false);
  const [historico, setHistorico] = useState<any[]>([]);
  const [itensChecklist, setItensChecklist] = useState<Item[]>([]);
  const [analises, setAnalises] = useState<Analise[]>([]);
  // Número da análise iniciada mas ainda não gravada (a linha só nasce no primeiro salvamento).
  const [numeroAnaliseNova, setNumeroAnaliseNova] = useState(1);
  const [modalZerarAnalise, setModalZerarAnalise] = useState<number | null>(null);
  const [modalCopiarAnalise, setModalCopiarAnalise] = useState<number | null>(null);
  const { puladas, salvando: salvandoPulo, erro: erroPulo, pular: pularAnalise, desfazer: desfazerPulo, comPuladas, confirmarSaida: confirmarSaidaMac } = usePularAnalise(codigo);
  const [modalPulo, setModalPulo] = useState<number | null>(null);
  const abriuPuloSemDados = useRef(false);
  useEffect(() => {
    // Marca feita antes da regra (sem nº/data): pede os dados agora; sem resposta em 1 min, o pulo é desfeito.
    const p = puladas.find((x) => !x.data);
    if (p && !abriuPuloSemDados.current) { abriuPuloSemDados.current = true; setModalPulo(p.numero); }
  }, [puladas]);
  /* Emissão do despacho. O número vem da MESMA série dos Slots 1 e 2 (/api/numeracao/proximo):
   * `peek` só espia, `commit` consome — o commit só acontece depois do documento ficar pronto,
   * pra um erro na geração não queimar um número da faixa. */
  const [modalDespacho, setModalDespacho] = useState(false);
  /* Aviso "configurar os filtros" (pedido do Fábio, 22/12/2026): ao chegar ao MAC, no máximo uma
   * vez a cada 15 min por processo, e só sai no botão — sem fechar por clique fora nem Esc. */
  const [avisoFiltrosDe, setAvisoFiltrosDe] = useState<string | null>(null);
  const avisoFiltros = avisoFiltrosDe === codigo;
  /* O aviso do SEI nunca fica em cima deste: só vem 10 s depois de fechar (Fábio, 22/12/2026). */
  const [respiroSei, setRespiroSei] = useState(false);
  useEffect(() => {
    if (!respiroSei) return;
    const t = setTimeout(() => setRespiroSei(false), 10_000);
    return () => clearTimeout(t);
  }, [respiroSei]);
  useEffect(() => {
    if (!podeAvisar(`filtros|${codigo}`, AVISO_MINUTOS)) return;
    marcarAviso(`filtros|${codigo}`);
    setAvisoFiltrosDe(codigo);
  }, [codigo]);
  const barraFiltrosRef = useRef<HTMLDivElement | null>(null);
  const [numeroDespacho, setNumeroDespacho] = useState("");
  const [dataDespacho, setDataDespacho] = useState(() => new Date().toLocaleDateString("pt-BR"));
  const [numeracaoBloqueio, setNumeracaoBloqueio] = useState<string | null>(null);
  const [emitindoDespacho, setEmitindoDespacho] = useState(false);

  /* Indeferimento — mesma mecânica do Slot 1: modal (motivos, observações, fotos, data) → análise vai a
     "indeferido" → botão "Baixar Indeferimento" (aí sim consome o nº de PARECER, série única) → "Re-imprimir". */
  const [modalIndef, setModalIndef] = useState(false);
  const [motivosIndef, setMotivosIndef] = useState<string[]>([]);
  const [obsIndef, setObsIndef] = useState("");
  const [fotosIndef, setFotosIndef] = useState<FotoAnexo[]>([]);
  const [dataIndef, setDataIndef] = useState(() => new Date().toLocaleDateString("pt-BR"));
  const [indefPendente, setIndefPendente] = useState<{ motivos: string[]; obs: string; fotos: FotoAnexo[]; data: string } | null>(null);
  const [indefReimprimir, setIndefReimprimir] = useState<{ motivos: string[]; obs: string; fotos: FotoAnexo[]; data: string; numeroParecer: string } | null>(null);
  const [emitindoIndef, setEmitindoIndef] = useState(false);
  /* Reemissão: mesma regra do Slot 1 — reaproveita o número já gravado na análise, sem consultar a
   * série nem consumir número novo. `analise.numero_despacho` já é a fonte de verdade disso. */
  const [reemitindo, setReemitindo] = useState(false);
  /* Despacho Interno — idêntico ao Slot 1: mesma rota (/api/despacho-interno, que já é agnóstica
   * de slot), mesmo gerador, mesma SÉRIE de numeração (tipo=despacho, documento=despacho_interno,
   * que ocupa coluna própria na análise), mesmos destinatários e mesmo e-mail ao responsável. */
  const [modalDI, setModalDI] = useState(false);
  const [numDI, setNumDI] = useState("");
  const [dataDI, setDataDI] = useState(() => new Date().toLocaleDateString("pt-BR"));
  const [destinoDI, setDestinoDI] = useState("");
  const [destinoCustomDI, setDestinoCustomDI] = useState("");
  const [corpoDI, setCorpoDI] = useState("");
  const [numDIBloqueio, setNumDIBloqueio] = useState<string | null>(null);
  const [gerandoDI, setGerandoDI] = useState(false);
  const [gerandoLaudo, setGerandoLaudo] = useState(false);
  // Data do laudo já emitido (tag "laudo" em processos.tags): o botão vira "Reemitir" e pergunta antes.
  const [laudoEmitidoEm, setLaudoEmitidoEm] = useState<string | null>(null);
  useEffect(() => {
    if (!codigo) return;
    let vivo = true;
    fetch(`/api/processo/tag?codigo=${encodeURIComponent(codigo)}`, { credentials: "include" })
      .then((r) => r.json())
      .then((j) => {
        const t = (j?.tags ?? []).filter((x: any) => x && typeof x === "object" && x.tipo === "laudo").pop();
        if (vivo && t) setLaudoEmitidoEm(String(t.data || new Date(t.criado_em).toLocaleDateString("pt-BR")));
      })
      .catch(() => { /* sem tag = botão segue como "Gerar" */ });
    return () => { vivo = false; };
  }, [codigo]);
  // Reemissão do Despacho Interno: só dentro de 15 min da emissão original
  // (checado em abrirModalDI contra o mdp_registros.criado_em), senão pede
  // número novo. Mesma ideia do "reemitindo" do despacho ao interessado.
  const [reemitindoDI, setReemitindoDI] = useState(false);
  const [padroesDI, setPadroesDI] = useState<{ id: string; titulo: string; corpo: string; destinatario_padrao: string | null }[]>([]);
  const [padraoSelecionadoDI, setPadraoSelecionadoDI] = useState("");
  const [padroesExterno, setPadroesExterno] = useState<{ id: string; titulo: string; corpo: string }[]>([]);
  const [padraoSelecionadoExterno, setPadraoSelecionadoExterno] = useState("");
  const [analise, setAnalise] = useState<Analise | null>(null);
  const [marcas, setMarcas] = useState<Record<string, Status>>({});
  const [fontes, setFontes] = useState<Record<string, string>>({});
  const [observacoes, setObservacoes] = useState("");
  const [observacoesPorItem, setObservacoesPorItem] = useState<Record<string, string>>({});

  /* ── Estado autoritativo da análise ────────────────────────────────────────────────────────
   * O state do React só chega na PRÓXIMA renderização. Várias ações do MAC encadeiam gravações
   * dentro de um mesmo clique — LER PASTA aplica os itens da IA e, logo em seguida, cada filtro
   * de tema que a leitura confirmou; o mesmo vale para EIT/EIV. Cada uma dessas funções nasceu
   * na MESMA renderização, então todas enxergariam o `marcas` de ANTES: a segunda gravação salva
   * por cima da primeira e apaga o que ela acabou de marcar (bug real: as sugestões da IA sumiam
   * do banco assim que um filtro de tema era aplicado na sequência).
   *
   * Este ref é a versão que vale AGORA. Toda mutação passa por `aplicarEstado`, que atualiza o
   * ref na hora (síncrono) e o state para a tela. Quem for MUTAR lê de `estadoRef.current`;
   * quem for só EXIBIR continua lendo o state. */
  /** Análise aberta AGORA (síncrono; o state `analise` só chega na próxima renderização). */
  const analiseRef = useRef<Analise | null>(null);
  const estadoRef = useRef<{
    marcas: Record<string, Status>; fontes: Record<string, string>;
    observacoes: string; observacoesPorItem: Record<string, string>;
  }>({ marcas: {}, fontes: {}, observacoes: "", observacoesPorItem: {} });

  const aplicarEstado = useCallback((p: {
    marcas?: Record<string, Status>; fontes?: Record<string, string>;
    observacoes?: string; observacoesPorItem?: Record<string, string>;
  }) => {
    estadoRef.current = { ...estadoRef.current, ...p };
    if (p.marcas) setMarcas(p.marcas);
    if (p.fontes) setFontes(p.fontes);
    if (p.observacoes !== undefined) setObservacoes(p.observacoes);
    if (p.observacoesPorItem) setObservacoesPorItem(p.observacoesPorItem);
  }, []);
  /* Vínculo de cada subitem com lei/artigo do BIP — é do ITEM DO CHECKLIST (modelo), não do
   * processo: a lei que um item cita não muda de processo pra processo, então carrega uma vez só
   * e vale pra qualquer analista que abrir esse mesmo checklist. */
  const [vinculosBip, setVinculosBip] = useState<Record<string, { id: string; fragmentoId: string; referencia: string; lei: string }[]>>({});
  const [buscaBipAberta, setBuscaBipAberta] = useState<string | null>(null); // itemId com a busca aberta
  const [buscaBipQuery, setBuscaBipQuery] = useState("");
  const [buscaBipResultados, setBuscaBipResultados] = useState<{ id: string; referencia: string; lei: string; trecho: string }[]>([]);
  const [buscaBipCarregando, setBuscaBipCarregando] = useState(false);
  const [abaAtual, setAbaAtual] = useState<string | null>(null); // null = índice
  const [busca, setBusca] = useState("");
  const [ocultarResolvidos, setOcultarResolvidos] = useState(false);
  // Unidade territorial do terreno: sugestão vem do Uso do Solo (LIP) e o analista pode trocar.
  // Guardada por processo no próprio navegador — não existe coluna para ela e o valor do LIP
  // continua sendo a origem oficial.
  const [unidadeTerritorial, setUnidadeTerritorial] = useState("");
  const unidadeCarregada = useRef(false);
  const unidadeTerritorialRef = useRef(unidadeTerritorial);
  unidadeTerritorialRef.current = unidadeTerritorial;
  /* EIT · EIV · carga e descarga: números do LIP + os que só o analista tem (depósito/produção,
   * pátio desenhado, capacidade de reunião, alunos por turno). Os manuais ficam por processo no
   * navegador, como a unidade territorial. */
  const [lipEstudos, setLipEstudos] = useState<DadosEstudos | null>(null);
  const [lipAcesso, setLipAcesso] = useState<DadosAcesso | null>(null);
  const [manuais, setManuais] = useState<ManuaisEstudos>(
    { areaDepositoProducao: "", areaPatioProjetada: "", atividadeAnexoI: false, areaAdministrativa: "", capacidadeReuniao: "", alunosPorTurno: "" });
  // Lista aberta a partir de um número clicável do painel (ex.: "Pendentes"). Clicar num item
  // dela manda pro grupo dele e destaca — não é uma aba nova, some ao navegar pra outro lugar.
  const [listaFiltrada, setListaFiltrada] = useState<{ titulo: string; itens: Item[] } | null>(null);
  const [itemFoco, setItemFoco] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  /* URBIS OFFLINE (Etapa 1, MAC do Slot 5): usuário deste computador + fila de salvamento do checklist.
   * Só cobre marcar/observar numa análise que JÁ existe no banco; criar análise, emitir e filtros
   * automáticos continuam exigindo servidor. */
  const [uidOffline, setUidOffline] = useState<string | null>(null);
  const uidOfflineRef = useRef<string | null>(null);
  useEffect(() => { void identificarUsuario().then((u) => { uidOfflineRef.current = u; setUidOffline(u); }); }, []);
  const ROTA_ANALISE = "/api/mac/slot-05/analise";
  /** Última versão que o servidor CONFIRMOU, por id de análise. É a "base": o que difere dela foi mudado
   *  NESTA tela; o resto é do banco e a gravação não pode apagar (ver lib/mac-motor/slot5/mesclarAnalise.ts). */
  const sincRef = useRef<Record<string, EstadoAnalise>>({});
  /** Uma gravação por vez: a seguinte só sai com a base que a anterior confirmou. */
  const filaSalvarRef = useRef<Promise<unknown>>(Promise.resolve());
  const guardarNaFila = async (corpo: Record<string, unknown>, baseItens: Record<string, unknown>): Promise<boolean> => {
    const uid = uidOfflineRef.current ?? (await identificarUsuario());
    if (!uid || !corpo.id) return false;
    try {
      await enfileirar({
        uid, rota: ROTA_ANALISE, metodo: "PUT", conferir: "mac", id: String(corpo.id), tipo: "mac",
        rotaConferir: `${ROTA_ANALISE}?codigo=${encodeURIComponent(codigo)}`,
        rotulo: `Checklist do processo ${codigo}`,
        corpo, base: baseItens,
      });
      return true;
    } catch { return false; }
  };
  const [toast, setToast] = useState("");
  /* Contra-conferência: o analista gera um prompt, leva numa IA de fora junto com os PDFs, e traz
   * o relatório de volta. O que volta é PROPOSTA — nenhum achado marca nada sozinho. */
  const [ccGerando, setCcGerando] = useState(false);
  const [ccPrompt, setCcPrompt] = useState<{ texto: string; caracteres: number; itens: number } | null>(null);
  const [ccInstrucoesAberto, setCcInstrucoesAberto] = useState(false);
  const [ccColarAberto, setCcColarAberto] = useState(false);
  const [ccTexto, setCcTexto] = useState("");
  const [ccImportando, setCcImportando] = useState(false);
  const [ccRelatorio, setCcRelatorio] = useState<RelatorioContraConferencia | null>(null);
  const [ccPainel, setCcPainel] = useState(false);
  const [avisoVias, setAvisoVias] = useState<{ seguir: () => void; vias: ViaSalva[] } | null>(null);
  const [gravandoVias, setGravandoVias] = useState(false);
  const [contraGptAberta, setContraGptAberta] = useState(false);
  const [ccDecisoes, setCcDecisoes] = useState<Record<string, "aceito" | "recusado">>({});

  const [proposta, setProposta] = useState<Proposta | null>(null);

  /* Classificação manual item → filtro (botão 🏷️, só administrador). Vale para as PRÓXIMAS aplicações de
     filtro; análises já marcadas não mudam. Ver migration 2026_10_02_mac_slot5_item_filtro.sql. */
  const [manualFiltro, setManualFiltro] = useState<Record<string, string>>({});
  const [filtrosBanco, setFiltrosBanco] = useState<{ id: string; nome: string }[]>([]);
  const [podeClassificar, setPodeClassificar] = useState(false);
  const [itemClassificando, setItemClassificando] = useState<Item | null>(null);
  const [buscaClassificar, setBuscaClassificar] = useState("");
  const [salvandoClassif, setSalvandoClassif] = useState(false);
  // "fechar" apenas ESCONDE o painel — a proposta continua em memória e volta pelo botão
  // "Ver filtros". Descartar de vez obrigaria a reavaliar tudo de novo.
  // Começa recolhido: abrir a tela não deve empurrar a lista de itens pra baixo.
  const [painelFiltros, setPainelFiltros] = useState(false);
  const [decisoes, setDecisoes] = useState<Record<string, "aceito" | "recusado">>({});
  /* Espelho síncrono de `decisoes`: decidir dois filtros seguidos (aceitar um, desfazer o outro)
   * acontece antes do React re-renderizar, e a segunda decisão precisa enxergar a primeira. */
  const decisoesRef = useRef<Record<string, "aceito" | "recusado">>({});
  const [lendoLip, setLendoLip] = useState(false);
  const [importando, setImportando] = useState(false);
  const [macIncompleto, setMacIncompleto] = useState(false);
  const [salvandoIncompleto, setSalvandoIncompleto] = useState(false);
  const [confirmarLimpar, setConfirmarLimpar] = useState(false);
  const inputImportRef = useRef<HTMLInputElement>(null);
  const inputPastaRef = useRef<HTMLInputElement>(null);
  const [lendoPasta, setLendoPasta] = useState(false);
  // Progresso do LER PASTA (IA) — mesmo padrão do LIP: % + tempo decorrido + o que está lendo agora.
  const [progressoPasta, setProgressoPasta] = useState(0);
  const [tempoPasta, setTempoPasta] = useState(0);
  const [docPasta, setDocPasta] = useState<string | null>(null);
  const tempoPastaRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const rampaPastaRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* Autosave da observação digitada: 1,5s depois da última tecla. Complementa o `onBlur` — quem
   * escreve e fecha a aba sem tirar o foco do campo não perde o texto. */
  const obsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const salvarObsRef = useRef<() => void>(() => {});
  const agendarSalvarObs = useCallback(() => {
    if (obsTimer.current) clearTimeout(obsTimer.current);
    obsTimer.current = setTimeout(() => {
      obsTimer.current = null; // zera ANTES de gravar: senão o flush abaixo acha que ainda há pendência
      salvarObsRef.current();
    }, 1500);
  }, []);
  useEffect(() => () => { if (obsTimer.current) clearTimeout(obsTimer.current); }, []);

  useEffect(() => {
    fetch("/api/mac/slot-05/item-filtro", { credentials: "include" })
      .then((r) => r.json())
      .then((d) => {
        if (!d?.ok) return;
        setManualFiltro(d.overrides ?? {});
        setFiltrosBanco(d.filtrosBanco ?? []);
        setPodeClassificar(!!d.podeEditar);
      })
      .catch(() => { /* sem o botão, a tela segue como antes */ });
  }, []);

  useEffect(() => {
    if (!modalDI) return;
    fetch(`/api/despacho-padroes?assunto_id=${ASSUNTO_ID_SLOT5}&modulo=MAC&tipo_despacho=interno`)
      .then(r => r.json()).then(json => { if (json.ok) setPadroesDI(json.data); }).catch(() => {});
  }, [modalDI]);

  useEffect(() => {
    if (!modalDespacho) { setPadraoSelecionadoExterno(""); return; }
    fetch(`/api/despacho-padroes?assunto_id=${ASSUNTO_ID_SLOT5}&modulo=MAC&tipo_despacho=externo`)
      .then(r => r.json()).then(json => { if (json.ok) setPadroesExterno(json.data); }).catch(() => {});
  }, [modalDespacho]);

  /* QUALQUER CLIQUE NA TELA GRAVA (pedido do Fábio, 26/08/2026).
   *
   * Não é um salvamento por clique: é o ADIANTAMENTO do salvamento que já estava agendado. Se não
   * há nada pendente (`obsTimer` nulo), o clique não faz absolutamente nada — nenhuma requisição
   * extra sai. Se há texto digitado esperando os 1,5s, o clique descarrega na hora.
   *
   * Fecha a última janela de perda que restava: digitar na observação e fechar a aba/trocar de
   * janela dentro do 1,5s, sem tirar o foco do campo (o `onBlur` não chega a disparar).
   * `visibilitychange` cobre o fechar/trocar de aba; a fase de captura garante que a gravação seja
   * disparada mesmo que o clique seja num elemento que chama `stopPropagation`. */
  useEffect(() => {
    const descarregar = () => {
      if (!obsTimer.current) return;
      clearTimeout(obsTimer.current);
      obsTimer.current = null;
      salvarObsRef.current();
    };
    const aoEsconder = () => { if (document.visibilityState === "hidden") descarregar(); };
    document.addEventListener("click", descarregar, true);
    document.addEventListener("visibilitychange", aoEsconder);
    return () => {
      document.removeEventListener("click", descarregar, true);
      document.removeEventListener("visibilitychange", aoEsconder);
    };
  }, []);

  const notificar = useCallback((m: string) => {
    setToast(m);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 4000);
  }, []);

  /**
   * Grava sem depender do state — usado na aplicação automática dos filtros, que roda dentro do
   * carregamento, quando `analise`/`marcas` ainda não subiram para o React.
   */
  const paraEnvio = (): EstadoAnalise => ({
    itens: { ...estadoRef.current.marcas }, fontes: { ...estadoRef.current.fontes },
    observacoes: estadoRef.current.observacoes, observacoes_por_item: { ...estadoRef.current.observacoesPorItem },
  });
  const paraTela = (e: EstadoAnalise) => aplicarEstado({
    marcas: e.itens as Record<string, Status>, fontes: e.fontes,
    observacoes: e.observacoes, observacoesPorItem: e.observacoes_por_item,
  });

  /**
   * ÚNICO caminho de gravação de itens/fontes/observações. Manda o estado da tela MAIS a base; o
   * servidor junta com o banco e devolve o resultado, que passa a ser a memória desta tela.
   *
   * Lança se a rede cair — quem chama decide se guarda na fila offline.
   */
  const enviarAnalise = useCallback((id: string) => {
    // Fotografia do momento da chamada: só é usada se o analista trocar de análise antes de o envio sair.
    const foto = { estado: paraEnvio(), base: sincRef.current[id] };
    const tarefa = filaSalvarRef.current.then(async () => {
      const aberta = String(analiseRef.current?.id ?? "") === id;
      const enviado = aberta ? paraEnvio() : foto.estado;
      const base = aberta ? sincRef.current[id] : foto.base;
      const r = await fetch("/api/mac/slot-05/analise", {
        method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...enviado, base }),
      });
      const d = await r.json().catch(() => null);
      if (d?.ok && d.analise) {
        const doServidor = normalizarEstado(d.analise);
        sincRef.current[id] = doServidor;
        if (String(analiseRef.current?.id ?? "") === id) {
          // O que foi clicado/digitado enquanto a gravação viajava continua na tela.
          paraTela(mesclarAnalise(doServidor, paraEnvio(), enviado));
          const deFora = contarDeFora(doServidor, enviado);
          if (deFora) notificar(`🔄 ${deFora} item(ns) tinham sido alterados fora desta tela. Nada foi apagado: a tela foi atualizada.`);
        }
      }
      return { r, d };
    });
    filaSalvarRef.current = tarefa.catch(() => null);
    return tarefa;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aplicarEstado, notificar]);

  /** Traz para a tela o que está no banco agora, sem perder o que ainda não foi gravado aqui. */
  const puxarDoServidor = useCallback((id: string) => {
    const tarefa = filaSalvarRef.current.then(async () => {
      const r = await fetch(`/api/mac/slot-05/analise?codigo=${encodeURIComponent(codigo)}`, { credentials: "include" });
      const d = await r.json();
      const fresca = d?.ok ? ((d.analises ?? []) as Analise[]).find((a) => String(a.id) === id) : null;
      if (!fresca || String(analiseRef.current?.id ?? "") !== id) return;
      const doServidor = normalizarEstado(fresca);
      paraTela(mesclarAnalise(doServidor, paraEnvio(), sincRef.current[id] ?? doServidor));
      sincRef.current[id] = doServidor;
    });
    filaSalvarRef.current = tarefa.catch(() => null);
    return tarefa;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aplicarEstado, codigo]);

  const salvarDireto = useCallback(async (
    novasMarcas: Record<string, Status>, novasFontes: Record<string, string>,
    novasObs: string, analiseAtual: Analise | null,
  ) => {
    try {
      const alvo = analiseAtual;
      if (!alvo) {
        const r = await fetch("/api/mac/slot-05/analise", {
          method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ codigo, itens: novasMarcas, fontes: novasFontes, observacoes: novasObs }),
        });
        const d = await r.json();
        if (!d.ok) throw new Error(d.erro ?? "falha ao criar análise");
        sincRef.current[String(d.analise.id)] = normalizarEstado(d.analise);
        analiseRef.current = d.analise;
        setAnalise(d.analise);
        setAnalises((prev) => [d.analise, ...prev]);
        return;
      }
      const { d } = await enviarAnalise(String(alvo.id));
      if (!d?.ok) throw new Error(d?.erro ?? "falha ao salvar");
    } catch (e: any) {
      notificar(`Erro ao gravar os filtros: ${e?.message ?? e}`);
    }
  }, [codigo, notificar, enviarAnalise]);

  useEffect(() => {
    if (!codigo) return;
    let cancelado = false;
    setCarregando(true);

    // Ordem pedida pelo usuário: ao ENTRAR, primeiro descobrir quais filtros ativar (o que o
    // processo não tem), só depois olhar o que o LIP consegue marcar. As duas coisas saem da
    // mesma chamada — ela não grava nada, só propõe.
    (async () => {
      try {
        let r: Response | null = null;
        try { r = await fetch(`/api/mac/slot-05/analise?codigo=${encodeURIComponent(codigo)}`, { credentials: "include" }); } catch { r = null; }
        const uid = uidOfflineRef.current ?? (await identificarUsuario());
        let d: any = null;
        let offline = false;
        if (!r || ehQueda(r.status)) {
          // URBIS OFFLINE: servidor/banco/internet fora → cópia guardada deste computador
          const copia = uid ? await lerCopia(uid, "mac_slot_05", codigo) : null;
          if (!copia) { if (!cancelado) setErro("Sem conexão com o servidor e este checklist não tem cópia guardada neste computador."); return; }
          d = copia.dados;
          offline = true;
        } else {
          d = await r.json();
          if (d?.ok && uid) void guardarCopia(uid, "mac_slot_05", codigo, d);
        }
        if (cancelado) return;
        if (!d.ok) { setErro(d.erro); return; }
        for (const a of (d.analises ?? []) as Analise[]) sincRef.current[String(a.id)] = normalizarEstado(a);
        // o que o analista marcou e ainda está na fila vale mais que o servidor/cópia
        if (uid) {
          for (const a of (d.analises ?? []) as Analise[]) {
            const doServidor = normalizarEstado(a);
            sincRef.current[String(a.id)] = doServidor;
            const pend = await pendenciaDoProcesso(uid, ROTA_ANALISE, String(a.id), "mac");
            const c = pend?.corpo as any;
            if (pend && pend.estado !== "conflito" && c) {
              const meu = normalizarEstado({ ...doServidor, ...c });
              Object.assign(a, c.base ? mesclarAnalise(doServidor, meu, normalizarEstado(c.base)) : meu);
            }
          }
        }

        setItensChecklist(d.itens ?? []);
        setProcesso(d.processo ?? null);
        setPendenciasLip(d.pendenciasLip ?? []);
        setMacIncompleto(d.macIncompleto === true);
        setAnalises(d.analises ?? []);
        const atual: Analise | undefined = (d.analises ?? [])[0];
        // Pedido do Fábio (23/10/2026): ao entrar, abre já na análise SEGUINTE quando a última foi
        // emitida (despacho/parecer), não está indeferida/arquivada e ainda há vaga no limite.
        // Mesmo caminho do botão da próxima análise (iniciarNovaAnalise, que grava a linha).
        let abrirProxima: number | null = null;
        let limiteAbertura = limiteAnalises;
        if (atual && (atual.numero_despacho || atual.numero_parecer)
            && !["indeferido", "arquivado"].includes(String(atual.status ?? ""))) {
          let limite = limiteAnalises;
          try {
            const rl = await fetch("/api/mac/limite-analises", { cache: "no-store" });
            const jl = await rl.json();
            const n = Number(jl?.data?.["slot_05"]);
            if (jl?.ok && n >= 1) limite = n;
          } catch { /* mantém o limite padrão */ }
          if (cancelado) return;
          limiteAbertura = limite;
          const maior = Math.max(...(d.analises as Analise[]).map((x) => Number(x.numero_analise) || 0));
          if (atual.numero_analise === maior && (d.analises as Analise[]).length < limite) abrirProxima = maior + 1;
        }
        const marcasAtuais = atual?.itens ?? {};
        aceitesRef.current = (atual?.aceites ?? {}) as Aceites;
        const decisoesSalvas: Record<string, "aceito" | "recusado"> =
          (aceitesRef.current.filtros ?? {}) as Record<string, "aceito" | "recusado">;
        if (atual) {
          setAnalise(atual);
          analiseRef.current = atual;
          aplicarEstado({
            marcas: marcasAtuais,
            fontes: atual.fontes ?? {},
            observacoes: atual.observacoes ?? "",
            observacoesPorItem: atual.observacoes_por_item ?? {},
          });
          decisoesRef.current = decisoesSalvas;
          setDecisoes(decisoesSalvas);
          fetch(`/api/mac/slot-05/historico?codigo=${encodeURIComponent(codigo)}&analiseId=${atual.id}`,
            { credentials: "include" })
            .then((r) => r.json())
            .then((h) => { if (!cancelado && h.ok) setHistorico(h.historico ?? []); })
            .catch(() => null);
        }
        setCarregando(false);
        if (offline) {
          notificar("🟡 Sem conexão: mostrando a cópia deste computador. Filtros automáticos e emissão voltam com a conexão.");
          return;
        }

        // Roda os filtros e JÁ MARCA os recomendados como "Não se Aplica" nos itens deles.
        // O analista não precisa aceitar um a um: chega com o checklist enxuto e desfaz o que
        // discordar. Nunca sobrescreve item já respondido, e o que muda é gravado na hora.
        setLendoLip(true);
        const rp = await fetch("/api/mac/slot-05/preencher-automatico", {
          method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ codigo }),
        });
        const dp = await rp.json();
        if (cancelado) return;
        if (dp.ok && dp.filtros?.length) {
          setProposta(dp);
          // Filtro que o analista já desfez NÃO volta sozinho. Sem esta linha, cada abertura da
          // tela remarcava exatamente o que ele tinha acabado de devolver para a análise.
          const recomendados = (dp.filtros as FiltroProposto[])
            .filter((f) => f.recomendado && decisoesSalvas[f.id] !== "recusado");

          const novasMarcas: Record<string, Status> = { ...estadoRef.current.marcas };
          const novasFontes: Record<string, string> = { ...estadoRef.current.fontes };
          const aplicadosPorFiltro: Record<string, "aceito"> = {};
          const quantosPorFiltro = new Map<string, number>();
          let aplicados = 0;

          for (const f of recomendados) {
            let n = 0;
            for (const id of f.itensIds) {
              if (novasMarcas[id]) continue;
              novasMarcas[id] = f.statusAlvo;
              novasFontes[id] = `Filtro "${f.nome}" — ${f.justificativa}`;
              n++;
            }
            aplicadosPorFiltro[f.id] = "aceito";
            quantosPorFiltro.set(f.id, n);
            aplicados += n;
          }

          decisoesRef.current = { ...decisoesSalvas, ...aplicadosPorFiltro };
          setDecisoes(decisoesRef.current);

          if (aplicados > 0) {
            const bloco =
              `━━━ FILTROS APLICADOS AUTOMATICAMENTE ━━━\n` +
              `${new Date().toLocaleString("pt-BR")} — ${aplicados} item(ns) → Não se Aplica\n` +
              // Só quem realmente marcou algo agora entra no registro — antes a lista mostrava o
              // alcance total do filtro, mesmo quando ele não tinha nada novo a retirar.
              recomendados
                .filter((f) => (quantosPorFiltro.get(f.id) ?? 0) > 0)
                .map((f) => `  • ${f.nome}: ${quantosPorFiltro.get(f.id)} item(ns)\n    ↳ ${f.justificativa}`)
                .join("\n");
            const obsAtual = estadoRef.current.observacoes;
            const novasObs = obsAtual ? `${bloco}\n\n${obsAtual}` : bloco;

            aplicarEstado({ marcas: novasMarcas, fontes: novasFontes, observacoes: novasObs });
            await salvarDireto(novasMarcas, novasFontes, novasObs, analiseRef.current);
            // A gravação acabou de criar os registros da trilha — recarrega.
            if (atual) {
              fetch(`/api/mac/slot-05/historico?codigo=${encodeURIComponent(codigo)}&analiseId=${atual.id}`,
                { credentials: "include" })
                .then((rh) => rh.json())
                .then((h) => { if (!cancelado && h.ok) setHistorico(h.historico ?? []); })
                .catch(() => null);
            }
            notificar(`${aplicados} item(ns) já marcados como Não se Aplica por ${recomendados.length} filtro(s). Desfaça o que discordar.`);
          }
          // Sem aviso quando nada mudou: abrir a tela não pode gerar um toast toda vez. O painel
          // "🎛️ Ver filtros" continua mostrando o que foi avaliado.
        }

        // Só depois dos filtros: eles gravam na análise `atual`, não na nova.
        if (abrirProxima !== null && !cancelado) iniciarNovaAnalise(abrirProxima, d.analises ?? [], limiteAbertura);
        if (!cancelado) setAplicarSugestao(true);
      } catch (e) {
        if (!cancelado) setErro(String(e));
      } finally {
        if (!cancelado) { setCarregando(false); setLendoLip(false); }
      }
    })();

    return () => { cancelado = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codigo]);

  const grupos = useMemo(() => {
    const ordem = new Map<string, number>();
    for (const i of itensChecklist) {
      if (!ordem.has(i.grupo) || i.ordem < ordem.get(i.grupo)!) ordem.set(i.grupo, i.ordem);
    }
    return [...ordem.entries()].sort((a, b) => a[1] - b[1]).map(([g]) => g);
  }, [itensChecklist]);

  const porGrupo = useMemo(() => {
    const m = new Map<string, Item[]>();
    for (const i of itensChecklist) {
      if (!m.has(i.grupo)) m.set(i.grupo, []);
      m.get(i.grupo)!.push(i);
    }
    for (const lista of m.values()) lista.sort((a, b) => a.ordem - b.ordem);
    return m;
  }, [itensChecklist]);

  const stats = useMemo(() => {
    const m: Record<string, {
      total: number; respondidos: number; temErro: boolean; busca: string;
      conformes: number; naoAplicas: number; estado: EstadoGrupo;
    }> = {};
    for (const g of grupos) {
      const lista = porGrupo.get(g) ?? [];
      const total = lista.length;
      const respondidos = lista.filter((i) => marcas[i.id]).length;
      const temErro = lista.some((i) => marcas[i.id] === "nao_conforme");
      const conformes = lista.filter((i) => marcas[i.id] === "conforme").length;
      const naoAplicas = lista.filter((i) => marcas[i.id] === "nao_aplica").length;
      const completo = total > 0 && respondidos === total;
      const estado: EstadoGrupo =
        temErro ? "vermelho"
        : !completo ? "neutro"
        : naoAplicas === total ? "azul"
        : "verde";
      m[g] = {
        total, respondidos, temErro, conformes, naoAplicas, estado,
        busca: semAcento(g + " " + lista.map((i) => i.texto).join(" ")),
      };
    }
    return m;
  }, [grupos, porGrupo, marcas]);

  /** Numeração que o analista usa pra citar uma linha: ÍTEM = posição do grupo no índice,
   * O rótulo na tela é "N.M" (ex.: 19.5), igual à numeração do Excel do Fábio — sem a palavra
   * "SUB ITEM". */
  const numeroDoItem = useMemo(() => {
    const m = new Map<string, { item: number; sub: number }>();
    grupos.forEach((g, iG) => {
      (porGrupo.get(g) ?? []).forEach((it, iS) => m.set(it.id, { item: iG + 1, sub: iS + 1 }));
    });
    return m;
  }, [grupos, porGrupo]);

  const totais = useMemo(() => {
    const acc = { conforme: 0, nao_conforme: 0, nao_aplica: 0, pendente: 0 };
    for (const i of itensChecklist) {
      const s = marcas[i.id];
      if (s) acc[s]++; else acc.pendente++;
    }
    return acc;
  }, [itensChecklist, marcas]);

  /** Quanto do checklist saiu por filtro automático, quanto a IA (LER PASTA) sugeriu e quanto o
   * analista marcou à mão. */
  const origemDasRespostas = useMemo(() => {
    /* Dois tipos de filtro, e o Fábio quer os dois separados (26/08/2026):
     *   · FILTRO DE TEMA — `FILTROS_TEMA`, aqui na tela. Marcado por ele ou pela leitura da
     *     pasta ("🚦 Sem EIT", "🛫 Sem zona aeroportuária"). Depende de olhar o processo.
     *   · DO LIP — `mac_slot5_filtros`, calculados a partir dos CAMPOS DO LIP ("COMERCIAL",
     *     "APRO DE PROJ", "S/ SUBSOLO"). Saem sozinhos ao abrir a tela, sem ninguém decidir.
     * A separação diz quanto do checklist o LIP resolve sem intervenção — que é o que mostra se
     * a leitura está rendendo. Reconhecidos pelo RÓTULO gravado na fonte, não por emoji. */
    let porFiltro = 0, porLip = 0, porIA = 0, porAnalista = 0;
    for (const i of itensChecklist) {
      if (!marcas[i.id]) continue;
      const f = fontes[i.id] ?? "";
      if (/^Filtro "[^"]+"/.test(f)) { if (fonteEhDoLip(f)) porLip++; else porFiltro++; }
      else if (f.startsWith("IA")) porIA++;
      else porAnalista++;
    }
    return { porFiltro, porLip, porIA, porAnalista };
  }, [itensChecklist, marcas, fontes]);

  /** Constrói a lista de itens por trás de um número clicável do painel. */
  function abrirLista(titulo: string, filtro: (i: Item) => boolean) {
    setListaFiltrada({ titulo, itens: itensChecklist.filter(filtro) });
  }

  function irParaItem(item: Item) {
    setListaFiltrada(null);
    setAbaAtual(item.grupo);
    setItemFoco(item.id);
  }

  // Rola até o item focado (aberto por um número clicável) e destaca por 2s.
  useEffect(() => {
    if (!itemFoco || abaAtual === null || abaAtual === ABA_OBS) return;
    const t = setTimeout(() => {
      const el = document.getElementById(`item-${itemFoco}`);
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.add("ring-2", "ring-offset-1");
      (el.style as any).setProperty("--tw-ring-color", "var(--accent)");
      const limpa = setTimeout(() => { el.classList.remove("ring-2", "ring-offset-1"); setItemFoco(null); }, 2200);
      return () => clearTimeout(limpa);
    }, 50); // dá tempo do grupo renderizar antes de procurar o id
    return () => clearTimeout(t);
  }, [itemFoco, abaAtual]);

  /* MAC novo: a linha da análise só nasce no primeiro salvamento. Como QUALQUER marcação de item
   * grava na hora, dois cliques rápidos entravam aqui ao mesmo tempo (o `analise` do state ainda
   * era null nos dois) e criavam DUAS análises no banco. O ref guarda a criação em voo para o
   * segundo clique esperar a mesma promessa em vez de abrir outra. */
  const criandoAnalise = useRef<Promise<Analise> | null>(null);

  async function garantirAnalise(
    itensIniciais?: Record<string, Status>, fontesIniciais?: Record<string, string>,
    opts?: { forcarNova?: boolean },
  ) {
    // `forcarNova` pula a checagem de "já tem" — existe só para iniciarNovaAnalise, que chama
    // isto NO MESMO evento que zera analiseRef.current. Nesse instante `analise` (state) ainda é
    // a análise ANTERIOR (React só atualiza no próximo render); `??` cai pro state velho e devolve
    // a análise errada em silêncio, sem nunca chamar o servidor — foi medido em produção: zero
    // POST chegando na rota, banco ficou só com a Análise 1 mesmo depois do clique na 2.
    if (!opts?.forcarNova) {
      // Só o ref: logo após abrir a próxima análise o state ainda aponta para a ANTERIOR.
      if (analiseRef.current) return analiseRef.current;
    }
    if (criandoAnalise.current) return criandoAnalise.current;

    criandoAnalise.current = (async () => {
      const r = await fetch("/api/mac/slot-05/analise", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codigo, itens: itensIniciais ?? {}, fontes: fontesIniciais ?? {} }),
      });
      const d = await r.json();
      if (!d.ok) throw new Error(d.erro ?? "falha ao criar análise");
      sincRef.current[String(d.analise.id)] = normalizarEstado(d.analise);
      analiseRef.current = d.analise as Analise;
      setAnalise(d.analise);
      setAnalises((prev) => [d.analise, ...prev]);
      // A UT e os números informados antes de a análise existir só moravam no navegador —
      // agora que existe uma linha, vão para o banco junto.
      if (Object.keys(aceitesRef.current).length) salvarAceites({});
      registrar({
        modulo: "MAC", acao: "MAC_ANALISE_CRIADA", processo_codigo: codigo,
        detalhe: { numero_analise: d.analise?.numero_analise },
      });
      return d.analise as Analise;
    })();
    try {
      return await criandoAnalise.current;
    } catch (e) {
      criandoAnalise.current = null; // deixa tentar de novo no próximo salvamento
      throw e;
    }
  }

  /** Recarrega a trilha da análise informada — a tela mostra o histórico DELA, não o da última. */
  const carregarHistorico = useCallback((analiseId: string | null) => {
    if (!analiseId) { setHistorico([]); return; }
    fetch(`/api/mac/slot-05/historico?codigo=${encodeURIComponent(codigo)}&analiseId=${analiseId}`,
      { credentials: "include" })
      .then((r) => r.json())
      .then((h) => { if (h.ok) setHistorico(h.historico ?? []); })
      .catch(() => null);
  }, [codigo]);

  /* Saco de decisões da análise (ver o tipo `Aceites`). O ref é a versão que vale agora; a
   * gravação é adiada 800ms para digitar a sigla da UT não virar uma requisição por tecla. */
  const aceitesRef = useRef<Aceites>({});
  const aceitesTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const salvarAceites = useCallback((patch: Aceites) => {
    aceitesRef.current = { ...aceitesRef.current, ...patch };
    if (aceitesTimer.current) clearTimeout(aceitesTimer.current);
    const gravar = async () => {
      const alvo = analiseRef.current;
      if (!alvo) return;   // MAC ainda não gravado: o primeiro salvamento leva junto
      try {
        await fetch("/api/mac/slot-05/analise", {
          method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: alvo.id, aceites: aceitesRef.current }),
        });
      } catch { /* conveniência: falhar aqui não pode derrubar a análise */ }
    };
    aceitesTimer.current = setTimeout(() => { void gravar(); }, 800);
  }, []);

  useEffect(() => () => { if (aceitesTimer.current) clearTimeout(aceitesTimer.current); }, []);

  /** Grava na hora (sem os 800ms): logo depois vem a troca de tela ou a emissão. */
  async function gravarViasVerificadas(como: ViasVerificadas["como"]): Promise<boolean> {
    if (como === "cadastro" && aceitesRef.current.vias?.como === "confirmado") return true;
    aceitesRef.current = { ...aceitesRef.current, vias: { como, em: new Date().toISOString() } };
    const alvo = analiseRef.current;
    if (!alvo) return true; // sem análise gravada: o primeiro salvamento leva junto
    if (aceitesTimer.current) clearTimeout(aceitesTimer.current);
    try {
      const r = await fetch("/api/mac/slot-05/analise", {
        method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: alvo.id, aceites: aceitesRef.current }),
      });
      return r.ok;
    } catch { return false; }
  }

  /** Trava de emissão (pedido do Fábio, 22/12/2026). `true` = pode emitir; `false` = abriu o aviso, e
   * "Já verifiquei" continua de onde parou. O servidor confere de novo. */
  async function viasLiberadas(seguir: () => void): Promise<boolean> {
    let vias: ViaSalva[] = [];
    try {
      const j = await (await fetch(`/api/processo/logradouro?codigo=${encodeURIComponent(codigo)}`, { credentials: "include" })).json();
      vias = j?.data ?? [];
    } catch { /* sem resposta: o aviso aparece e o analista confirma */ }
    if (viasForamVerificadas(aceitesRef.current, vias)) return true;
    setAvisoVias({ seguir, vias });
    return false;
  }

  async function confirmarVias() {
    if (!avisoVias) return;
    setGravandoVias(true);
    const ok = await gravarViasVerificadas("confirmado");
    setGravandoVias(false);
    if (!ok) { notificar("Não consegui gravar a verificação. Tente de novo."); return; }
    registrar({ modulo: "MAC", acao: "MAC_VIAS_VERIFICADAS", processo_codigo: codigo, detalhe: { numero_analise: analise?.numero_analise ?? null } });
    const { seguir } = avisoVias;
    setAvisoVias(null);
    seguir();
  }

  async function abrirViaLogradouro() {
    void salvar(true);
    await gravarViasVerificadas("cadastro");
    router.push(`/logradouro/${encodeURIComponent(codigo)}?voltar=${encodeURIComponent(`/analise-aprovacao-projeto/${codigo}`)}&rotulo=${encodeURIComponent("Voltar ao MAC")}`);
  }

  /* ── Gerenciamento das 5 análises — mesmas regras do Slot 1/2 ──────────────
   * Liberação sequencial (a análise N só abre depois que a N-1 existe), no máximo 5, e a nova
   * NASCE EM BRANCO, herdando só os "não se aplica": reanálise é reexaminar a prancha corrigida,
   * e herdar "conforme" da prancha anterior faz o analista carimbar desenho que não olhou. Para
   * repetir a análise anterior inteira existe o botão 📄. A criação no banco é preguiçosa
   * (garantirAnalise no primeiro salvamento) — igual ao resto da tela. */

  async function selecionarAnalise(a: Analise) {
    // Relê a análise do servidor em vez de confiar no objeto da lista em memória, que não
    // acompanha gravações feitas por outra aba, outro dispositivo ou correção direta no banco.
    let alvo = a;
    try {
      const r = await fetch(`/api/mac/slot-05/analise?codigo=${encodeURIComponent(codigo)}`, { credentials: "include" });
      const d = await r.json();
      if (d.ok && Array.isArray(d.analises)) {
        setAnalises(d.analises);
        const fresca = d.analises.find((x: Analise) => x.id === a.id);
        if (fresca) alvo = fresca;
      }
    } catch { /* rede fora — segue com o que há em memória */ }

    sincRef.current[String(alvo.id)] = normalizarEstado(alvo);
    setAnalise(alvo);
    analiseRef.current = alvo;
    aplicarEstado({
      marcas: alvo.itens ?? {}, fontes: alvo.fontes ?? {},
      observacoes: alvo.observacoes ?? "", observacoesPorItem: alvo.observacoes_por_item ?? {},
    });
    aceitesRef.current = (alvo.aceites ?? {}) as Aceites;
    decisoesRef.current = (aceitesRef.current.filtros ?? {}) as Record<string, "aceito" | "recusado">;
    setDecisoes(decisoesRef.current);
    if (aceitesRef.current.unidadeTerritorial !== undefined) setUnidadeTerritorial(aceitesRef.current.unidadeTerritorial);
    if (aceitesRef.current.estudos) setManuais((p) => ({ ...p, ...aceitesRef.current.estudos }));
    setAbaAtual(null);
    setListaFiltrada(null);
    // A trilha é POR ANÁLISE: sem recarregar, a tela seguia mostrando o histórico da anterior.
    carregarHistorico(alvo.id);
  }

  // `listaBase` só vem da abertura da tela, onde o state `analises` da closure ainda é o inicial.
  function iniciarNovaAnalise(n: number, listaBase: Analise[] = analises, limite: number = limiteAnalises) {
    if (listaBase.length >= limite) { notificar(`Limite de ${limite} análises atingido.`); return; }
    // `analises` chega ordenada por numero_analise DESC; pegar pelo maior número deixa a herança
    // independente da ordenação da API.
    const ultima = [...listaBase].sort((a, b) => b.numero_analise - a.numero_analise)[0];
    setAnalise(null);
    analiseRef.current = null;
    criandoAnalise.current = null;
    // Herda APENAS os "não se aplica" — eles descrevem o lote e o tipo de edificação, que não
    // mudam entre análises. Conforme/não conforme é juízo sobre a prancha atual e nasce em branco.
    const herdados: Record<string, Status> = {};
    Object.entries((ultima?.itens ?? {}) as Record<string, Status>).forEach(([id, st]) => {
      if (st === "nao_aplica") herdados[id] = "nao_aplica";
    });
    aplicarEstado({ marcas: herdados, fontes: {}, observacoes: "", observacoesPorItem: {} });
    aceitesRef.current = {} as Aceites;
    decisoesRef.current = {};
    setDecisoes(decisoesRef.current);
    setHistorico([]);
    setNumeroAnaliseNova(n);
    setAbaAtual(null);
    setListaFiltrada(null);
    notificar(`Análise ${n} iniciada em branco (só os "não se aplica" foram herdados).`);
    // Cria a linha no banco já aqui, sem esperar a primeira marcação de item — igual ao
    // Slot 1, onde o autosave (dispara a qualquer troca de `itens`) grava a análise nova em
    // segundos. Sem isso o botão "copiar a anterior" (📄) só aparecia depois do primeiro
    // salvamento manual, diferente do que o analista já espera vindo do Slot 1.
    void garantirAnalise(herdados, {}, { forcarNova: true }).catch((e) =>
      notificar(`Erro ao criar a Análise ${n}: ${e?.message ?? e}`));
  }

  /**
   * Copia a análise anterior (N-1) por cima da análise N, a pedido explícito.
   *
   * Substitui a cópia automática que `iniciarNovaAnalise` fazia: o atalho continua disponível,
   * mas agora é ato deliberado, com confirmação.
   */
  async function copiarAnaliseAnterior(n: number) {
    const anterior = analises.find((a) => a.numero_analise === n - 1);
    const alvo = analises.find((a) => a.numero_analise === n);
    setModalCopiarAnalise(null);
    if (!anterior || !alvo) return;
    try {
      const r = await fetch("/api/mac/slot-05/analise", {
        method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: alvo.id, substituir: true, // cópia pedida pelo analista: troca a análise inteira
          itens: anterior.itens ?? {},
          fontes: anterior.fontes ?? {},
          aceites: anterior.aceites ?? {},
          observacoes: anterior.observacoes ?? "",
          observacoes_por_item: anterior.observacoes_por_item ?? {},
          status: alvo.status ?? "em_andamento",
        }),
      });
      const d = await r.json();
      if (!d.ok) throw new Error(d.erro ?? "falha ao copiar");

      const copiada: Analise = {
        ...alvo,
        itens: anterior.itens ?? {},
        fontes: anterior.fontes ?? {},
        aceites: anterior.aceites ?? {},
        observacoes: anterior.observacoes ?? "",
        observacoes_por_item: anterior.observacoes_por_item ?? {},
      };
      setAnalises((prev) => prev.map((a) => (a.id === alvo.id ? copiada : a)));
      await selecionarAnalise(copiada);
      notificar(`Análise ${n - 1} copiada para a Análise ${n}.`);
    } catch (e: any) {
      notificar(`Erro ao copiar: ${e?.message ?? e}`);
    }
  }

  function selecionarOuCriarAnalise(n: number) {
    const existente = analises.find((a) => a.numero_analise === n);
    if (existente) { selecionarAnalise(existente); return; }
    // Defesa em profundidade: o botão já vem `disabled` quando a análise
    // anterior não foi emitida, mas a checagem se repete aqui — nunca criar
    // a próxima análise sem despacho/parecer da anterior.
    const anterior = analises.find((a) => a.numero_analise === n - 1);
    if (n !== 1 && !(anterior?.numero_despacho || anterior?.numero_parecer) && !puladas.some((x) => x.numero === n - 1)) {
      notificar(`Emita o despacho da Análise ${n - 1} antes de abrir a Análise ${n}.`);
      return;
    }
    iniciarNovaAnalise(n);
  }

  /** Zera a análise sem excluí-la: os itens voltam a pendente e o número da análise é preservado
   * (o histórico em `mac_historico` guarda o que existia). */
  async function zerarAnalise(n: number) {
    const alvo = analises.find((a) => a.numero_analise === n);
    if (!alvo) return;
    setModalZerarAnalise(null);
    try {
      const r = await fetch("/api/mac/slot-05/analise", {
        method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: alvo.id, substituir: true, itens: {}, fontes: {}, observacoes: "", observacoes_por_item: {},
          status: "em_andamento",
        }),
      });
      const d = await r.json();
      if (!d.ok) throw new Error(d.erro ?? "falha ao zerar");

      const zerada: Analise = { ...alvo, itens: {}, fontes: {}, observacoes: "", observacoes_por_item: {}, status: "em_andamento" };
      setAnalises((prev) => prev.map((a) => (a.id === alvo.id ? zerada : a)));
      if (analise?.id === alvo.id) selecionarAnalise(zerada);
      notificar(`Análise ${n} zerada.`);
    } catch (e: any) {
      notificar(`Erro ao zerar: ${e?.message ?? e}`);
    }
  }

  /** Número mostrado no cabeçalho: a análise gravada ou a que acabou de ser iniciada. */
  const numeroAnaliseEmAndamento = analise?.numero_analise ?? numeroAnaliseNova;

  /* ── Despacho Interno ─────────────────────────────────────────────────────── */

  async function abrirModalDI() {
    setNumDIBloqueio(null);
    setNumDI("");
    setDataDI(new Date().toLocaleDateString("pt-BR"));
    setModalDI(true);
    // Reemissão: só dentro de 15 min da emissão original — depois disso pede
    // número novo. O criado_em vem do MDP porque é o único timestamp real
    // do despacho interno já emitido.
    let reaproveitar = false;
    if (analise?.numero_despacho_interno) {
      try {
        const rm = await fetch(`/api/mdp?processo=${encodeURIComponent(codigo)}`, { credentials: "include" });
        const jm = await rm.json();
        const regDI = (jm?.data || []).find((r: any) => r.tipo === "interno" && String(r.numero) === String(analise.numero_despacho_interno));
        if (regDI?.criado_em && (Date.now() - new Date(regDI.criado_em).getTime()) / 60000 <= 15) {
          reaproveitar = true;
        }
      } catch { /* falha na checagem — segue pro caminho de número novo */ }
    }
    if (reaproveitar) {
      setReemitindoDI(true);
      setNumDI(String(analise!.numero_despacho_interno));
      setNumDIBloqueio(null);
      return;
    }
    setReemitindoDI(false);
    try {
      const r = await fetch(`/api/numeracao/proximo?tipo=despacho&processo=${encodeURIComponent(codigo)}&modo=peek`,
        { credentials: "include" });
      const d = await r.json();
      if (d.ok) setNumDI(String(d.numero).padStart(3, "0"));
      else setNumDIBloqueio(d.esgotado
        ? "Faixa esgotada. Acesse Configurações → Numeração."
        : "Nenhuma faixa cadastrada. Acesse Configurações → Numeração.");
    } catch {
      setNumDIBloqueio("Erro ao buscar número de despacho.");
    }
  }

  async function gerarDespachoInterno() {
    setGerandoDI(true);
    try {
      const r = await fetch("/api/mac/slot-05/despacho-interno", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          codigo, numeroDespacho: numDI, data: dataDI,
          destino: destinoDI === "outro" ? destinoCustomDI : destinoDI,
          corpo: corpoDI, numero_analise: analise?.numero_analise,
          padrao_id: padraoSelecionadoDI || null,
          padrao_titulo: padroesDI.find((p) => p.id === padraoSelecionadoDI)?.titulo || null,
        }),
      });
      if (!r.ok) {
        const erro = await r.json().catch(() => ({}));
        throw new Error(erro?.erro ?? `falha ao gerar (HTTP ${r.status})`);
      }

      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `DespachoInterno_${codigo}_${numDI}.docx`;
      a.click();
      URL.revokeObjectURL(url);
      setModalDI(false);
      window.dispatchEvent(new Event("urbis:documento-emitido"));

      registrar({
        modulo: "DESPACHO", acao: "DESPACHO_INTERNO_GERADO", processo_codigo: codigo,
        detalhe: { numero: numDI, destino: destinoDI === "outro" ? destinoCustomDI : destinoDI },
      });

      // Consome o número só depois do download. `documento=despacho_interno` faz o número cair na
      // coluna própria da análise — despacho ao interessado e interno saem da MESMA série, e sem
      // esse discriminante um sobrescreveria o número do outro.
      const numero = parseInt(numDI, 10);
      if (numero > 0) {
        // Nunca comita na reemissão — o número já foi consumido na primeira vez.
        if (!reemitindoDI) {
          let commitOk = false;
          for (let t = 1; t <= 3 && !commitOk; t++) {
            try {
              const rc = await fetch(
                `/api/numeracao/proximo?tipo=despacho&processo=${encodeURIComponent(codigo)}&modo=commit`
                + `&numero=${encodeURIComponent(numero)}&documento=despacho_interno`
                + (analise ? `&analise_id=${encodeURIComponent(analise.id)}&analise_numero=${analise.numero_analise}` : ""),
                { credentials: "include" },
              );
              if (rc.ok || rc.status === 409) { commitOk = true; break; }
            } catch { /* rede — tenta de novo */ }
            if (t < 3) await new Promise((res) => setTimeout(res, t * 800));
          }
          if (!commitOk) {
            notificar("⚠ Despacho interno gerado, mas a numeração não foi confirmada. Confira antes de gerar o próximo.");
          }
        }
        if (analise) {
          const atualizada: Analise = { ...analise, numero_despacho_interno: numDI };
          setAnalise(atualizada);
          setAnalises((prev) => prev.map((x) => (x.id === atualizada.id ? atualizada : x)));
        }
      }

      // MRP — o despacho interno também conta como produção, igual ao Slot 1.
      fetch("/api/mrp/registros", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          processo_codigo: codigo,
          tipo_despacho: "DESPACHO_INTERNO",
          numero_despacho: numDI,
          numero_analise: analise?.numero_analise ?? null,
          area_construida: areaParaNumero(processo?.areaTotal),
          interessado: processo?.proprietario ?? null,
          bairro: processo?.bairro ?? null,
          numero_sei: processo?.numeroSei ?? codigo,
          assunto_id: ASSUNTO_ID_SLOT5,
          tipo_processo: TIPO_PROCESSO_SLOT5,
          auto_gerado: true,
        }),
      }).catch(() => null);

      // Tag "Com despacho interno" no card da Pilha — igual aos Slots 1-4, com a análise aberta.
      fetch("/api/processo/tag", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          codigo,
          tag: { tipo: "despacho_interno", numero_analise: analise?.numero_analise, numero_despacho: numDI, data: dataDI },
        }),
      }).catch(() => null);

      notificar(`Despacho interno nº ${numDI} baixado.`);
    } catch (e: any) {
      notificar(`Erro ao gerar despacho interno: ${e?.message ?? e}`);
    } finally {
      setGerandoDI(false);
    }
  }

  /* ── Emissão do Despacho ao Interessado ───────────────────────────────────── */

  /** "dd/mm/aaaa" → "aaaa-mm-dd" (o MRP guarda data ISO). */
  function dataBRparaISO(d: string): string | null {
    const m = String(d ?? "").match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
  }

  /** "3.572,10" → 3572.1 */
  function areaParaNumero(v: unknown): number | null {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(String(v).replace(/\./g, "").replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }

  /**
   * Depois de emitir, os módulos satélites precisam saber — mesmas regras do Slot 1:
   *   · auditoria  → alimenta o MAP (produtividade e auditoria);
   *   · MRP        → pontuação e produção do analista;
   *   · MDP        → registro do que SAIU; é dele que os 16 campos de documento emitido do LIP
   *                  se preenchem sozinhos (ver lib/lipDocumentosEmitidos.ts), o que fecha a
   *                  rastreabilidade desses campos;
   *   · tag        → aparece na pilha de processos.
   *
   * Tudo best-effort: o despacho já está na mão do analista, e satélite fora do ar não pode
   * desfazer isso. O que falhar é reportado, nunca engolido em silêncio.
   */
  async function registrarNosSatelites(numero: string, data: string, alvo: Analise) {
    const falhas: string[] = [];

    registrar({
      modulo: "DESPACHO", acao: "DESPACHO_GERADO", processo_codigo: codigo,
      detalhe: { tipo: "despacho", numero, numero_analise: alvo.numero_analise },
    });

    const naoConformes = itensChecklist.filter((i) => marcas[i.id] === "nao_conforme");

    const resultados = await Promise.allSettled([
      fetch("/api/mrp/registros", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          processo_codigo: codigo,
          tipo_despacho: "despacho",
          numero_despacho: numero,
          numero_analise: alvo.numero_analise,
          area_construida: areaParaNumero(processo?.areaTotal),
          interessado: processo?.proprietario ?? null,
          bairro: processo?.bairro ?? null,
          numero_sei: processo?.numeroSei ?? codigo,
          assunto_id: ASSUNTO_ID_SLOT5,
          tipo_processo: TIPO_PROCESSO_SLOT5,
          data_despacho: dataBRparaISO(data),
          auto_gerado: true,
        }),
      }),
      fetch("/api/mdp", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          processo_codigo: codigo,
          assunto_id: ASSUNTO_ID_SLOT5,
          tipo: "despacho",
          numero,
          destinatario: null,
          data_despacho: data,
          conteudo: {
            pendencias_mac: naoConformes.map((i) => ({ grupo: i.grupo, texto: i.texto })),
            pendencias_lip: pendenciasLip,
            observacoes: observacoes || "",
            observacoes_por_item: observacoesPorItem || {},
            padrao_id: padraoSelecionadoExterno || null,
            padrao_titulo: padroesExterno.find((p) => p.id === padraoSelecionadoExterno)?.titulo || null,
          },
        }),
      }),
      fetch("/api/processo/tag", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          codigo,
          tag: { tipo: "despacho", numero_analise: alvo.numero_analise, numero_despacho: numero, data },
        }),
      }),
    ]);

    const nomes = ["MRP", "MDP", "tag do processo"];
    resultados.forEach((r, i) => {
      if (r.status === "rejected" || !r.value.ok) falhas.push(nomes[i]);
    });
    window.dispatchEvent(new Event("urbis:documento-emitido"));
    if (falhas.length) notificar(`⚠ Despacho emitido, mas falhou registrar em: ${falhas.join(", ")}.`);
  }

  /**
   * Laudo do Slot 5 (.xlsx). Não consome número de faixa — o laudo não é despacho nem parecer.
   * O arquivo sai do LIP (rota própria /api/mac/slot-05/laudo); depois de baixado, registra nos
   * satélites como o Slot 1 faz: MRP, MAP e a tag "laudo" (é ela que a Pilha lê como Encerrado).
   */
  async function gerarLaudoSlot5Tela() {
    if (gerandoLaudo) return;
    if (!(await viasLiberadas(() => void gerarLaudoSlot5Tela()))) return;
    if (laudoEmitidoEm && !window.confirm(`O laudo deste processo já foi emitido em ${laudoEmitidoEm}.\n\nReemitir?`)) return;
    setGerandoLaudo(true);
    try {
      const r = await fetch("/api/mac/slot-05/laudo", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codigo, analiseId: analise?.id ?? null }),
      });
      if (!r.ok) {
        const erro = await r.json().catch(() => ({}));
        throw new Error(erro?.erro ?? `falha ao gerar (HTTP ${r.status})`);
      }
      let avisos: string[] = [];
      try { avisos = JSON.parse(decodeURIComponent(r.headers.get("X-Avisos") ?? "[]")); } catch { /* sem avisos */ }

      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `LAUDO_${codigo}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);

      registrar({
        modulo: "DESPACHO", acao: "LAUDO_EXCEL_GERADO", processo_codigo: codigo,
        detalhe: { numero_analise: analise?.numero_analise ?? null, avisos: avisos.length },
      });
      const resultados = await Promise.allSettled([
        fetch("/api/mrp/registros", {
          method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            processo_codigo: codigo, tipo_despacho: "laudo",
            numero_analise: analise?.numero_analise ?? null,
            area_construida: areaParaNumero(processo?.areaTotal),
            interessado: processo?.proprietario ?? null, bairro: processo?.bairro ?? null,
            numero_sei: processo?.numeroSei ?? codigo,
            assunto_id: ASSUNTO_ID_SLOT5, tipo_processo: TIPO_PROCESSO_SLOT5,
            data_despacho: new Date().toISOString(), auto_gerado: true,
          }),
        }),
        fetch("/api/processo/tag", {
          method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            codigo,
            tag: { tipo: "laudo", numero_analise: analise?.numero_analise, data: new Date().toLocaleDateString("pt-BR") },
          }),
        }),
      ]);
      setLaudoEmitidoEm(new Date().toLocaleDateString("pt-BR"));
      const nomes = ["MRP", "tag do processo"];
      const falhas = resultados.flatMap((x, i) => (x.status === "rejected" || !x.value.ok ? [nomes[i]] : []));
      if (falhas.length) notificar(`⚠ Laudo gerado, mas falhou registrar em: ${falhas.join(", ")}.`);
      else if (avisos.length) notificar(`📑 Laudo gerado — ${avisos.length} ponto(s) para completar/conferir na planilha:\n• ${avisos.join("\n• ")}`);
      else notificar("📑 Laudo gerado.");
    } catch (e: any) {
      notificar(`Erro ao gerar o laudo: ${e?.message ?? e}`);
    } finally {
      setGerandoLaudo(false);
    }
  }

  /** Espia o próximo número da faixa sem consumir, e abre o modal. */
  /* ─────────────── Indeferimento (parecer) ───────────────
   * Mesma mecânica do Slot 1, reproduzida por leitura. O nº de PARECER vem da mesma série única
   * (/api/numeracao/proximo?tipo=parecer): espiado antes, consumido SÓ depois do documento pronto. */
  const mascararDataBR = (v: string) => {
    const d = v.replace(/\D/g, "").slice(0, 8);
    return d.length > 4 ? `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}` : d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
  };

  async function abrirModalIndeferimento() {
    if (!analise) { notificar("Salve a análise antes de indeferir."); return; }
    await salvar(true);
    setDataIndef(new Date().toLocaleDateString("pt-BR"));
    setModalIndef(true);
  }

  /** Adiciona fotos e pede ao URBIS a legenda de cada uma — o analista sempre pode editar antes de gerar. */
  async function adicionarFotosIndef(arquivos: FileList | null) {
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
      setFotosIndef((prev) => [...prev, { id, dataUrl, tipo, legenda: "", gerandoLegenda: true }]);
      try {
        const r = await fetch("/api/aprovacao-projeto/lip/legenda-foto", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imagemBase64: dataUrl.split(",")[1], mimeType: arquivo.type, processo: codigo }),
        });
        const d = await r.json();
        setFotosIndef((prev) => prev.map((f) => f.id === id ? { ...f, legenda: d.ok ? d.legenda : "", gerandoLegenda: false } : f));
      } catch {
        setFotosIndef((prev) => prev.map((f) => f.id === id ? { ...f, gerandoLegenda: false } : f));
      }
    }
  }

  /** "Confirmar Indeferimento" do modal: guarda o que foi escolhido e marca a análise como indeferida. */
  async function confirmarIndeferimento() {
    if (!analise) return;
    setIndefPendente({ motivos: [...motivosIndef], obs: obsIndef, fotos: [...fotosIndef], data: dataIndef });
    setModalIndef(false);
    setMotivosIndef([]); setObsIndef(""); setFotosIndef([]);
    try {
      const r = await fetch("/api/mac/slot-05/analise", {
        method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: analise.id, status: "indeferido" }),
      });
      const d = await r.json();
      if (!d.ok) throw new Error(d.erro ?? "falha ao salvar");
      setAnalise({ ...analise, status: "indeferido" });
      setAnalises((prev) => prev.map((x) => (x.id === analise.id ? { ...x, status: "indeferido" } : x)));
    } catch (e: any) {
      notificar(`Erro ao marcar a análise como indeferida: ${e?.message ?? e}`);
    }
  }

  const corpoIndeferimento = (d: { motivos: string[]; obs: string; fotos: FotoAnexo[]; data: string }, numeroParecer: string) => JSON.stringify({
    codigo, numeroParecer, dataEmissao: d.data, motivos: d.motivos, observacoes: d.obs, analiseId: analise?.id,
    fotos: d.fotos.map((f) => ({ base64: f.dataUrl.split(",")[1], tipo: f.tipo, legenda: f.legenda })),
  });
  const baixarDocx = async (res: Response, nome: string) => {
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url; a.download = nome; a.click();
    URL.revokeObjectURL(url);
  };

  /** Gera o .docx PRIMEIRO; só depois consome o nº de parecer e avisa os satélites. */
  async function emitirIndeferimento() {
    if (!analise || !indefPendente || emitindoIndef) return;
    if (!(await viasLiberadas(() => void emitirIndeferimento()))) return;
    const pend = indefPendente;
    setEmitindoIndef(true);
    try {
      const rp = await fetch(`/api/numeracao/proximo?tipo=parecer&processo=${encodeURIComponent(codigo)}&modo=peek`, { credentials: "include" });
      const jp = await rp.json();
      if (!jp.ok) {
        notificar(jp.esgotado
          ? "❌ Faixa de pareceres esgotada. Acesse Configurações → Numeração para cadastrar nova faixa."
          : "❌ Nenhuma faixa de parecer cadastrada. Acesse Configurações → Numeração.");
        return;
      }
      const numeroParecer = String(jp.numero).padStart(3, "0");

      const res = await fetch("/api/mac/slot-05/indeferimento", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: corpoIndeferimento(pend, numeroParecer),
      });
      if (!res.ok) {
        const erro = await res.json().catch(() => ({}));
        throw new Error(erro?.erro ?? `falha ao gerar (HTTP ${res.status})`);
      }
      await baixarDocx(res, `indeferimento_${codigo}_${numeroParecer}.docx`);
      setIndefPendente(null);
      setIndefReimprimir({ ...pend, numeroParecer });

      // Documento na mão: agora sim consome o número (3 tentativas — um buraco na faixa não se desfaz).
      let commitOk = false;
      for (let t = 1; t <= 3 && !commitOk; t++) {
        try {
          const rc = await fetch(
            `/api/numeracao/proximo?tipo=parecer&processo=${encodeURIComponent(codigo)}&modo=commit`
            + `&numero=${encodeURIComponent(parseInt(numeroParecer, 10))}&data=${encodeURIComponent(pend.data)}`
            + `&analise_id=${encodeURIComponent(analise.id)}&analise_numero=${analise.numero_analise}`,
            { credentials: "include" },
          );
          if (rc.ok || rc.status === 409) commitOk = true;
        } catch { /* rede — tenta de novo */ }
        if (!commitOk && t < 3) await new Promise((r) => setTimeout(r, t * 800));
      }
      if (commitOk) {
        setAnalise((prev) => (prev ? { ...prev, numero_parecer: numeroParecer } as Analise : prev));
        // Conclusão da passagem — a rota relê o parecer commitado no banco antes de gravar.
        try {
          const rc = await fetch("/api/mac/slot-05/concluir-analise", {
            method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ codigo, numero_analise: analise.numero_analise, tipo: "indeferimento" }),
          });
          if (!rc.ok) notificar("⚠ Indeferimento emitido, mas não consegui registrar a conclusão da análise.");
        } catch { notificar("⚠ Indeferimento emitido, mas não consegui registrar a conclusão da análise."); }
      }

      // Satélites (best-effort, falha nunca em silêncio): MAP, MRP, MDP e a tag que a Pilha lê.
      registrar({
        modulo: "DESPACHO", acao: "DESPACHO_GERADO", processo_codigo: codigo,
        detalhe: { tipo: "indeferimento", numero: numeroParecer, numero_analise: analise.numero_analise },
      });
      const post = (url: string, body: unknown) => fetch(url, {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const resultados = await Promise.allSettled([
        post("/api/mrp/registros", {
          processo_codigo: codigo, tipo_despacho: "indeferimento", numero_despacho: numeroParecer,
          numero_analise: analise.numero_analise, area_construida: areaParaNumero(processo?.areaTotal),
          interessado: processo?.proprietario ?? null, bairro: processo?.bairro ?? null,
          numero_sei: processo?.numeroSei ?? codigo, assunto_id: ASSUNTO_ID_SLOT5, tipo_processo: TIPO_PROCESSO_SLOT5,
          data_despacho: dataBRparaISO(pend.data), auto_gerado: true,
        }),
        post("/api/mdp", {
          processo_codigo: codigo, assunto_id: ASSUNTO_ID_SLOT5, tipo: "indeferimento", numero: numeroParecer,
          destinatario: null, data_despacho: pend.data, conteudo: { motivos: pend.motivos, observacoes: pend.obs || "" },
        }),
        post("/api/processo/tag", {
          codigo, tag: { tipo: "indeferimento", numero_analise: analise.numero_analise, numero_despacho: numeroParecer, data: pend.data },
        }),
      ]);
      const nomes = ["MRP", "MDP", "tag do processo"];
      const falhas = resultados.flatMap((x, i) => (x.status === "rejected" || !x.value.ok ? [nomes[i]] : []));
      window.dispatchEvent(new Event("urbis:documento-emitido"));
      notificar(
        `Indeferimento (parecer nº ${numeroParecer}) baixado.`
        + (falhas.length ? ` ⚠ Falhou registrar em: ${falhas.join(", ")}.` : "")
        + (!commitOk ? " ⚠ A numeração de parecer NÃO foi confirmada — confira antes de gerar o próximo." : ""),
      );
    } catch (e: any) {
      notificar(`Erro ao emitir o indeferimento: ${e?.message ?? e}`);
    } finally {
      setEmitindoIndef(false);
    }
  }

  /** Re-imprime o parecer já emitido: mesmo número, nada é consumido nem registrado de novo. */
  async function reimprimirIndeferimento() {
    if (!indefReimprimir || emitindoIndef) return;
    setEmitindoIndef(true);
    try {
      const res = await fetch("/api/mac/slot-05/indeferimento", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: corpoIndeferimento(indefReimprimir, indefReimprimir.numeroParecer),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await baixarDocx(res, `indeferimento_${codigo}_${indefReimprimir.numeroParecer}.docx`);
      notificar("Parecer re-impresso.");
    } catch (e: any) {
      notificar(`Falha ao re-imprimir o parecer: ${e?.message ?? e}`);
    } finally {
      setEmitindoIndef(false);
    }
  }

  async function abrirModalDespacho() {
    if (!analise) { notificar("Salve a análise antes de emitir o despacho."); return; }
    if (!(await viasLiberadas(() => void abrirModalDespacho()))) return;
    setNumeracaoBloqueio(null);
    setDataDespacho(new Date().toLocaleDateString("pt-BR"));

    // Reemissão: reaproveita o número já gravado na análise, não consulta a série nem consome
    // número novo — mesma regra do Slot 1 (prepararNumeracao).
    if (analise.numero_despacho) {
      setReemitindo(true);
      setNumeroDespacho(String(analise.numero_despacho));
      setModalDespacho(true);
      return;
    }

    setReemitindo(false);
    setNumeroDespacho("");
    setModalDespacho(true);
    try {
      const r = await fetch(`/api/numeracao/proximo?tipo=despacho&processo=${encodeURIComponent(codigo)}&modo=peek`,
        { credentials: "include" });
      const d = await r.json();
      if (d.ok) setNumeroDespacho(String(d.numero).padStart(3, "0"));
      else setNumeracaoBloqueio(d.esgotado
        ? "Faixa de numeração esgotada. Acesse Configurações → Numeração."
        : "Nenhuma faixa de numeração cadastrada. Acesse Configurações → Numeração.");
    } catch {
      setNumeracaoBloqueio("Erro ao buscar o próximo número.");
    }
  }

  /** PRÉVIA DO DESPACHO (pedido do Fábio, 22/12/2026): baixa o despacho como sairia agora, com "PRÉVIA"
   * no lugar do número. Não consulta nem consome a numeração, não grava a análise e não registra nada. */
  const [gerandoPrevia, setGerandoPrevia] = useState(false);
  async function gerarPreviaDespacho() {
    if (!analise) return;
    setGerandoPrevia(true);
    try {
      const r = await fetch("/api/mac/slot-05/despacho", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          previa: true, codigo, analiseId: analise.id,
          tela: paraEnvio(), base: sincRef.current[String(analise.id)],
        }),
      });
      if (!r.ok) {
        const erro = await r.json().catch(() => ({}));
        throw new Error(erro?.erro ?? `falha ao gerar (HTTP ${r.status})`);
      }
      const exigencias = r.headers.get("X-Exigencias") ?? "?";
      const perdidas = Number(r.headers.get("X-Exigencias-Perdidas") ?? 0);
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `PREVIA_despacho_${codigo}.docx`;
      a.click();
      URL.revokeObjectURL(url);
      notificar(`📝 Prévia baixada com ${exigencias} exigência(s). Nenhum número foi usado.`
        + (perdidas ? ` ⚠ ${perdidas} não conforme ficou de fora (item desativado no checklist).` : ""));
    } catch (e: any) {
      notificar(`Erro ao gerar a prévia: ${e?.message ?? e}`);
    } finally {
      setGerandoPrevia(false);
    }
  }

  /**
   * Gera o .docx PRIMEIRO e só depois consome o número da faixa. Se a geração falhar, nenhum
   * número é queimado — a faixa é finita e um buraco nela não tem como ser recuperado.
   */
  async function emitirDespacho() {
    if (!analise || !numeroDespacho.trim()) return;
    setEmitindoDespacho(true);
    try {
      // O documento sai do que está NO SERVIDOR: sem gravação confirmada, faltariam as últimas marcações.
      if (!(await salvar(true))) {
        throw new Error("não consegui gravar suas últimas marcações no servidor. O despacho não foi gerado e nenhum número foi usado. Tente de novo.");
      }

      const r = await fetch("/api/mac/slot-05/despacho", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          codigo, numeroDespacho: numeroDespacho.trim(), dataEmissao: dataDespacho, analiseId: analise.id,
          padrao_id: padraoSelecionadoExterno || null,
        }),
      });
      if (!r.ok) {
        const erro = await r.json().catch(() => ({}));
        throw new Error(erro?.erro ?? `falha ao gerar (HTTP ${r.status})`);
      }
      const exigencias = r.headers.get("X-Exigencias") ?? "?";
      const perdidas = Number(r.headers.get("X-Exigencias-Perdidas") ?? 0);
      const padraoAplicadoHeader = r.headers.get("X-Padrao-Aplicado");
      const padraoAplicado = padraoAplicadoHeader ? decodeURIComponent(padraoAplicadoHeader) : null;

      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `despacho_${codigo}_${numeroDespacho.trim()}.docx`;
      a.click();
      URL.revokeObjectURL(url);

      // "MAC só finaliza com a exportação de documento": depois do despacho, baixa também o
      // Excel do MAC (mesma regra do Slot 1, pedido do Fábio em 25/09/2026). Só a análise
      // aberta, igual ao botão "Exportar Excel". Respiro de 800ms porque o navegador costuma
      // engolir um segundo download disparado no mesmo instante do primeiro.
      const numAnaliseExport = analise.numero_analise;
      setTimeout(() => {
        const ax = document.createElement("a");
        ax.href = `/api/mac/slot-05/exportar?codigo=${encodeURIComponent(codigo)}&analise=${numAnaliseExport}`;
        ax.download = "";
        document.body.appendChild(ax);
        ax.click();
        ax.remove();
      }, 800);
      // Despacho exporta também o Excel do LIP (pedido do Fábio, 17/11/2026), depois do Excel do MAC.
      setTimeout(() => {
        const al = document.createElement("a");
        al.href = `/api/aprovacao-projeto/processo/exportar-lip?codigo=${encodeURIComponent(codigo)}&tipo=slot_05`;
        al.download = "";
        document.body.appendChild(al);
        al.click();
        al.remove();
      }, 1600);

      // Documento na mão: agora sim consome o número e grava data/número na análise — MAS NUNCA na
      // reemissão, onde o número já foi consumido na primeira vez (mesma regra do Slot 1).
      let dc: { ok: boolean; numero?: number; detalhe?: string; motivo?: string } | null = null;
      if (!reemitindo) {
        const rc = await fetch(
          `/api/numeracao/proximo?tipo=despacho&processo=${encodeURIComponent(codigo)}&modo=commit`
          + `&numero=${encodeURIComponent(numeroDespacho.trim())}&data=${encodeURIComponent(dataDespacho)}`
          + `&analise_id=${encodeURIComponent(analise.id)}&analise_numero=${analise.numero_analise}`,
          { credentials: "include" },
        );
        dc = await rc.json();

        if (dc && dc.ok) {
          const atualizada: Analise = {
            ...analise, numero_despacho: String(dc.numero), data_despacho: dataDespacho,
          };
          setAnalise(atualizada);
          setAnalises((prev) => prev.map((x) => (x.id === atualizada.id ? atualizada : x)));

          // Conclusão da PASSAGEM atual — só depois do número já commitado de verdade, nunca em
          // reemissão. Diferente de registrarNosSatelites (best-effort, Promise.allSettled): esta
          // chamada é aguardada e o erro aparece pro analista, porque o objetivo aqui é exatamente
          // não repetir o padrão "falha engolida em silêncio" que a auditoria achou nos outros
          // satélites. Só manda `numero_analise` — a rota releva número e tipo de documento
          // direto do banco, não confia no que o navegador mandaria aqui.
          try {
            const rConcluir = await fetch("/api/mac/slot-05/concluir-analise", {
              method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ codigo, numero_analise: analise.numero_analise }),
            });
            if (!rConcluir.ok) notificar("⚠ Despacho emitido, mas não consegui registrar a conclusão da análise.");
          } catch {
            notificar("⚠ Despacho emitido, mas não consegui registrar a conclusão da análise.");
          }
        }
      }

      await registrarNosSatelites(numeroDespacho.trim(), dataDespacho, analise);
      setModalDespacho(false);
      notificar(
        // Os parênteses importam: sem eles, com padrão aplicado o aviso de número NÃO registrado sumia.
        (padraoAplicado
          ? `Despacho nº ${numeroDespacho.trim()} baixado com o padrão "${padraoAplicado}" — itens do checklist não entraram no documento.`
          : `Despacho nº ${numeroDespacho.trim()} baixado com ${exigencias} exigência(s).`)
        + (perdidas ? ` ⚠ ${perdidas} não conforme ficou de fora (item desativado no checklist).` : "")
        + (dc && !dc.ok ? ` ⚠ O número NÃO foi registrado: ${dc.detalhe ?? dc.motivo ?? "falha na numeração"}.` : ""),
      );
    } catch (e: any) {
      notificar(`Erro ao emitir despacho: ${e?.message ?? e}`);
    } finally {
      setEmitindoDespacho(false);
    }
  }

  /** Grava o que está em `estadoRef` — quem muda algo chama `aplicarEstado` ANTES. */
  /** Devolve `true` só quando o SERVIDOR confirmou. Guardado na fila offline é `false`: quem emite
   * documento lê do servidor e não pode seguir com a versão antiga. */
  const salvar = useCallback(async (silencioso = false): Promise<boolean> => {
    setSalvando(true);
    let alvoId: string | null = analiseRef.current?.id ? String(analiseRef.current.id) : null;
    const corpoPut = () => ({ id: alvoId, ...paraEnvio(), base: sincRef.current[String(alvoId)] });
    const baseItens = () => ({ ...(sincRef.current[String(alvoId)]?.itens ?? {}) });
    try {
      const a = await garantirAnalise(estadoRef.current.marcas, estadoRef.current.fontes);
      alvoId = String(a.id);
      const { r, d } = await enviarAnalise(alvoId);
      if (!d?.ok && ehQueda(r.status) && await guardarNaFila(corpoPut(), baseItens())) {
        if (!silencioso) notificar("🟡 Servidor sem resposta: guardei neste computador e envio sozinho quando voltar.");
        return false;
      }
      if (!d?.ok) throw new Error(d?.erro ?? "falha ao salvar");
      // Só o salvamento explícito vira evento: o silencioso dispara a cada clique de item e
      // encheria a auditoria de ruído (o item em si já é registrado em MAC_ITEM_MARCADO).
      if (!silencioso) {
        registrar({
          modulo: "MAC", acao: "MAC_ANALISE_SALVA", processo_codigo: codigo,
          detalhe: { analise_id: a.id, respondidos: Object.keys(estadoRef.current.marcas).length },
        });
      }
      // Recarrega a trilha: o PUT acabou de registrar as mudanças de status.
      carregarHistorico(a.id);
      if (!silencioso) notificar("✅ Salvo.");
      return true;
    } catch (e: any) {
      // sem conexão (fetch lançou): só dá para guardar se a análise já existe no banco
      if (alvoId && await guardarNaFila(corpoPut(), baseItens())) {
        if (!silencioso) notificar("🟡 Sem conexão: guardei neste computador e envio sozinho quando voltar.");
      } else {
        notificar(`Erro ao salvar: ${e?.message ?? e}`);
      }
      return false;
    } finally {
      setSalvando(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marcas, fontes, observacoes, observacoesPorItem, analise, codigo, notificar]);

  // Liga o autosave da observação ao `salvar` desta renderização.
  salvarObsRef.current = () => { void salvar(true); };

  /* Volta de "Via / Logradouros": as vias salvas viram a observação do item da largura de rua e o
   * MAC é gravado na hora — o analista não precisa nem digitar nem lembrar de salvar. Roda depois
   * do carregamento (senão salvaria por cima do que o carregamento ainda vai trazer) e uma única
   * vez por abertura da tela. */
  const viasAplicadas = useRef(false);
  useEffect(() => {
    if (carregando || viasAplicadas.current || itensChecklist.length === 0) return;
    viasAplicadas.current = true;
    let cancelado = false;
    (async () => {
      try {
        const r = await fetch(`/api/processo/logradouro?codigo=${encodeURIComponent(codigo)}`,
          { credentials: "include" });
        const j = await r.json();
        if (cancelado || !j?.ok) return;
        const vias = j.data ?? [];
        if (!vias.length) return;
        const novas = { ...estadoRef.current.observacoesPorItem };
        let mudou = false;
        for (const it of itensChecklist) {
          const nova = observacaoDeLargura(it.texto, novas[it.id] ?? "", vias);
          if (nova === null) continue;
          if (nova) novas[it.id] = nova; else delete novas[it.id];
          mudou = true;
        }
        if (!mudou || cancelado) return;
        aplicarEstado({ observacoesPorItem: novas });
        await salvar(true);
        notificar("📏 Larguras de rua e calçada preenchidas pela consulta ao Cadastro de Logradouros — MAC salvo.");
      } catch {
        /* conveniência: se a consulta falhar, o analista digita como sempre fez */
      }
    })();
    return () => { cancelado = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carregando, itensChecklist]);

  /** Clique direto num botão de status — sempre tag "manual", mesmo se estava marcado por filtro/IA
   * antes (o analista está assumindo a decisão daquele item agora).
   * GRAVA NA HORA (pedido do Fábio): qualquer marcação de item salva o MAC, para ninguém perder
   * trabalho por sair da tela sem clicar em Salvar. */
  function marcar(itemId: string, status: Status) {
    const { marcas: base, fontes: baseFontes } = estadoRef.current;
    const desmarcando = base[itemId] === status;
    const novasMarcas = { ...base };
    const novasFontes = { ...baseFontes };
    if (desmarcando) { delete novasMarcas[itemId]; delete novasFontes[itemId]; }
    else { novasMarcas[itemId] = status; novasFontes[itemId] = "manual"; }
    aplicarEstado({ marcas: novasMarcas, fontes: novasFontes });
    registrar({
      modulo: "MAC", acao: "MAC_ITEM_MARCADO", processo_codigo: codigo,
      detalhe: { item_id: itemId, status: desmarcando ? null : status },
    });
    void salvar(true);
  }

  /* A análise (banco) e o navegador mandam primeiro — o que o analista já leu/digitou neste
   * processo nunca é sobrescrito. Só quando os dois estão vazios é que o valor lido no Uso do
   * Solo do LIP entra como sugestão (mudança de 26/08/2026, pedido do Fábio: o campo ficava em
   * branco até uma leitura de documento *dentro do MAC* enxergar a sigla — mas o LIP já tinha lido
   * corretamente ("ÁREA ADENSÁVEL" → AA) e essa leitura não chegava aqui. Roda uma vez, para nunca
   * apagar o que o analista está digitando. */
  useEffect(() => {
    if (carregando || unidadeCarregada.current) return;
    unidadeCarregada.current = true;
    // A análise manda; o navegador é só o fallback de quem informou a sigla antes desta mudança.
    const guardada = aceitesRef.current.unidadeTerritorial
      ?? (typeof window !== "undefined" ? window.localStorage.getItem(`mac5-ut-${codigo}`) : null);
    const sigla = siglaDaUnidade(guardada || "");
    if (sigla) setUnidadeTerritorial(sigla);
  }, [carregando, codigo]);

  useEffect(() => {
    if (carregando) return;
    try {
      // A análise manda; o navegador é só o fallback de quem digitou antes desta mudança.
      const doBanco = aceitesRef.current.estudos;
      const bruto = window.localStorage.getItem(`mac5-estudos-${codigo}`);
      if (doBanco) setManuais((p) => ({ ...p, ...doBanco }));
      else if (bruto) setManuais((p) => ({ ...p, ...JSON.parse(bruto) }));
    } catch { /* preferência local corrompida não pode derrubar a tela */ }
    fetch(`/api/mac/slot-05/estudos?codigo=${encodeURIComponent(codigo)}`, { credentials: "include" })
      .then((r) => r.json())
      .then((d) => {
        if (!d?.ok) return;
        setLipEstudos(d.lip as DadosEstudos);
        setLipAcesso((d.acesso as DadosAcesso) ?? null);
        // Fallback do fallback: só entra se o analista/aceite/navegador não já tiverem preenchido.
        if (!unidadeTerritorialRef.current) {
          const doLip = d?.campos?.unidadeTerritorialDoUsoDoSolo?.valor;
          const sigla = siglaDaUnidade(String(doLip ?? ""));
          if (sigla) {
            trocarUnidade(sigla);
            notificar(`Unidade territorial preenchida a partir do LIP (Uso do Solo): ${sigla}.`);
          }
        }
      })
      .catch(() => null);
  }, [carregando, codigo]);

  const manuaisRef = useRef<ManuaisEstudos>(manuais);
  manuaisRef.current = manuais;

  function trocarManual(patch: Partial<ManuaisEstudos>) {
    const novo = { ...manuaisRef.current, ...patch };
    manuaisRef.current = novo;
    setManuais(novo);
    salvarAceites({ estudos: novo });
    try { window.localStorage.setItem(`mac5-estudos-${codigo}`, JSON.stringify(novo)); } catch { /* ok */ }
  }

  /* Vínculo com lei/artigo do BIP — carrega uma vez, quando o checklist termina de carregar. */
  useEffect(() => {
    if (carregando || itensChecklist.length === 0) return;
    fetch("/api/mac/slot-05/bip-vinculos", { credentials: "include" })
      .then((r) => r.json())
      .then((d) => {
        if (!d?.ok) return;
        const porItem: typeof vinculosBip = {};
        for (const v of d.vinculos as { id: string; itemId: string; fragmentoId: string; referencia: string; lei: string }[]) {
          (porItem[v.itemId] ??= []).push({ id: v.id, fragmentoId: v.fragmentoId, referencia: v.referencia, lei: v.lei });
        }
        setVinculosBip(porItem);
      })
      .catch(() => null);
  }, [carregando, itensChecklist.length]);

  function abrirBuscaBip(itemId: string) {
    setBuscaBipAberta((atual) => (atual === itemId ? null : itemId));
    setBuscaBipQuery("");
    setBuscaBipResultados([]);
  }

  useEffect(() => {
    if (!buscaBipAberta) return;
    const q = buscaBipQuery.trim();
    if (q.length < 2) { setBuscaBipResultados([]); return; }
    setBuscaBipCarregando(true);
    const t = setTimeout(() => {
      fetch(`/api/mac/slot-05/bip-busca?q=${encodeURIComponent(q)}`, { credentials: "include" })
        .then((r) => r.json())
        .then((d) => setBuscaBipResultados(d?.ok ? d.resultados : []))
        .catch(() => setBuscaBipResultados([]))
        .finally(() => setBuscaBipCarregando(false));
    }, 350);
    return () => clearTimeout(t);
  }, [buscaBipQuery, buscaBipAberta]);

  async function vincularBip(itemId: string, fragmentoId: string, referencia: string, lei: string) {
    const r = await fetch("/api/mac/slot-05/bip-vinculos", {
      method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemId, fragmentoId }),
    });
    const d = await r.json();
    if (!d.ok) { notificar(`Erro ao vincular: ${d.erro ?? "falha"}`); return; }
    setVinculosBip((prev) => {
      const lista = prev[itemId] ?? [];
      if (lista.some((v) => v.fragmentoId === fragmentoId)) return prev;
      return { ...prev, [itemId]: [...lista, { id: d.id, fragmentoId, referencia, lei }] };
    });
    setBuscaBipAberta(null);
    notificar(`Vinculado: ${referencia}`);
  }

  async function desvincularBip(itemId: string, vinculoId: string) {
    const r = await fetch(`/api/mac/slot-05/bip-vinculos?id=${encodeURIComponent(vinculoId)}`, {
      method: "DELETE", credentials: "include",
    });
    const d = await r.json();
    if (!d.ok) { notificar(`Erro ao desvincular: ${d.erro ?? "falha"}`); return; }
    setVinculosBip((prev) => ({ ...prev, [itemId]: (prev[itemId] ?? []).filter((v) => v.id !== vinculoId) }));
  }

  /* ── Contra-conferência ────────────────────────────────────────────────────
   * Gera o prompt, o analista leva numa IA de fora com os PDFs, e cola o relatório de volta. */

  /** Gera o prompt e abre o painel com as instruções — copiar e baixar ficam lá. */
  async function gerarContraConferencia() {
    setCcGerando(true);
    try {
      const r = await fetch(`/api/mac/slot-05/contra-conferencia?codigo=${encodeURIComponent(codigo)}`,
        { credentials: "include" });
      const d = await r.json();
      if (!d.ok) throw new Error(d.erro ?? "falha ao gerar");
      setCcPrompt({ texto: d.prompt, caracteres: d.caracteres, itens: d.itens });
      setCcInstrucoesAberto(true);
    } catch (e: any) {
      notificar(`Erro ao gerar contra-conferência: ${e?.message ?? e}`);
    } finally {
      setCcGerando(false);
    }
  }

  async function copiarPrompt() {
    if (!ccPrompt) return;
    try {
      await navigator.clipboard.writeText(ccPrompt.texto);
      notificar("Prompt copiado — cole na IA junto com os documentos.");
    } catch {
      notificar("O navegador bloqueou a cópia. Use “Baixar .txt” e copie de lá.");
    }
  }

  function baixarPrompt() {
    if (!ccPrompt) return;
    const blob = new Blob([ccPrompt.texto], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `contra-conferencia-${codigo}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function importarContraConferencia() {
    if (ccTexto.trim().length < 20) { notificar("Cole a resposta da IA."); return; }
    setCcImportando(true);
    try {
      const r = await fetch("/api/mac/slot-05/contra-conferencia", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codigo, relatorio: ccTexto }),
      });
      const d = await r.json();
      if (!d.ok) throw new Error(d.erro ?? "falha ao importar");

      setCcRelatorio(d.relatorio);
      setCcDecisoes({});
      setCcColarAberto(false);
      setCcPainel(true);
      setAbaAtual(null);
      setCcTexto("");

      const n = d.relatorio.achados.length;
      const graves = d.relatorio.achados.filter((a: AchadoImportado) => a.gravidade === "GRAVE").length;
      notificar(
        n
          ? `${n} achado(s) importado(s) — ${graves} grave(s). Nada foi marcado ainda: decida um a um.`
          : "Relatório importado: a IA não contestou nenhum item.",
      );
    } catch (e: any) {
      notificar(`Erro ao importar: ${e?.message ?? e}`);
    } finally {
      setCcImportando(false);
    }
  }

  /** Aceitar = marcar o item com o que a IA propôs, guardando a evidência na fonte. */
  async function aceitarAchado(a: AchadoImportado) {
    if (!a.itemId || !a.aplicavel) return;
    const novasMarcas = { ...estadoRef.current.marcas, [a.itemId]: a.euDigo as Status };
    const novasFontes = {
      ...estadoRef.current.fontes,
      [a.itemId]: `Contra-conferência · ${ccRelatorio?.ia ?? "IA externa"} · ${a.evidencia}`.slice(0, 400),
    };
    aplicarEstado({ marcas: novasMarcas, fontes: novasFontes });
    setCcDecisoes((p) => ({ ...p, [a.item]: "aceito" }));
    await salvar(true);
    notificar(`Item ${a.item} → ${ESTILO[a.euDigo as Status].rotulo}.`);
  }

  /** Decisão do analista na contra-análise guiada: grava a marca e, na exigência, o texto dele. */
  async function aceitarContraAnalise(d: DecisaoContraAnalise): Promise<boolean> {
    if (analise?.numero_despacho || analise?.numero_parecer) return false;
    const est = estadoRef.current;
    aplicarEstado({
      marcas: { ...est.marcas, [d.itemId]: d.status },
      fontes: { ...est.fontes, [d.itemId]: d.fonte },
      ...(d.observacao ? { observacoesPorItem: { ...est.observacoesPorItem, [d.itemId]: d.observacao } } : {}),
    });
    const gravou = await salvar(true);
    if (gravou) notificar(`Item ${d.ref} → ${ESTILO[d.status].rotulo}.`); // se não gravou, `salvar` já avisou
    return gravou;
  }

  function recusarAchado(a: AchadoImportado) {
    setCcDecisoes((p) => ({ ...p, [a.item]: "recusado" }));
  }

  /** Tudo que os três motores precisam: o que o LIP trouxe + o que o analista digitou. */
  const dadosEstudos: DadosEstudos = useMemo(() => ({
    ...(lipEstudos ?? {}),
    areaDepositoProducao: comoNumero(manuais.areaDepositoProducao),
    areaPatioProjetada: comoNumero(manuais.areaPatioProjetada),
    atividadeAnexoI: manuais.atividadeAnexoI,
    areaAdministrativa: comoNumero(manuais.areaAdministrativa),
    capacidadeReuniao: comoNumero(manuais.capacidadeReuniao),
    alunosPorTurno: comoNumero(manuais.alunosPorTurno),
  }), [lipEstudos, manuais]);

  const gatilhos = useMemo(() => avaliarEstudos(dadosEstudos), [dadosEstudos]);
  const eit = useMemo(() => vereditoDoEstudo(gatilhos, "EIT"), [gatilhos]);
  const eiv = useMemo(() => vereditoDoEstudo(gatilhos, "EIV"), [gatilhos]);
  const carga = useMemo(() => avaliarCargaDescarga(dadosEstudos), [dadosEstudos]);

  /* EIT e EIV se resolvem sozinhos com o que o LIP já tem: atividade (CNAE), área ocupada pela
   * atividade e vagas. Dispensado pela conta → o filtro correspondente se aplica sozinho, com os
   * dois números na fonte. Exigido → nada é marcado; a conta vai para a observação de cada item e
   * a decisão continua sendo do analista (regra 7 do Slot 5).
   * O item que cita OS DOIS estudos ("apresentar EIV/RIV e EIT/RIT aprovados") só sai quando os
   * dois estiverem dispensados. */
  const estudosAplicados = useRef(false);
  useEffect(() => {
    if (carregando || !lipEstudos || estudosAplicados.current || itensChecklist.length === 0) return;
    estudosAplicados.current = true;
    (async () => {
      for (const [id, v] of [["eit", eit], ["eiv", eiv]] as const) {
        const f = FILTROS_TEMA.find((x) => x.id === id);
        if (!f) continue;
        const outro = id === "eit" ? FILTROS_TEMA.find((x) => x.id === "eiv") : FILTROS_TEMA.find((x) => x.id === "eit");
        const doOutro = new Set((outro ? itensDoTema(itensChecklist, outro, manualFiltro) : []).map((i) => i.id));
        const vOutro = id === "eit" ? eiv : eit;
        const todos = itensDoTema(itensChecklist, f, manualFiltro);
        const meus = todos
          .filter((it) => !doOutro.has(it.id) || vOutro.veredito === "dispensado");
        if (!meus.length) continue;

        if (v.veredito === "dispensado") {
          await aplicarFiltroTema(f, `LIP: ${v.porQue}`, meus);
        } else if (v.veredito === "exigido") {
          await devolverDispensaDoLip(todos);
          await escreverNosItens(`${f.rotulo.replace(/^\S+\s/, "")} EXIGIDO`, meus, v.porQue);
        }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carregando, lipEstudos, itensChecklist]);

  /* Comercial com 2+ pavimentos e uma única forma de subir: vai direto para NÃO CONFORME, com a
   * observação pronta (pedido do Fábio, 22/12/2026). Nunca troca marca manual nem mexe em análise
   * que já tem despacho ou parecer. */
  const acessoAplicado = useRef(false);
  useEffect(() => {
    if (carregando || !lipAcesso || acessoAplicado.current) return;
    const item = itensChecklist.find((i) => i.id === ITEM_ACESSO_VERTICAL);
    if (!item) return;
    acessoAplicado.current = true;
    const v = avaliarAcessoVertical(lipAcesso);
    const est = estadoRef.current;
    const encerrada = !!(analise?.numero_despacho || (analise as any)?.numero_parecer);
    if (!podeMarcarAcesso(est.fontes[item.id], est.observacoesPorItem[item.id], encerrada)) return;
    if (v.veredito === "sem_dado" && (lipAcesso.pavimentos ?? 0) > 1) {
      notificar(`⚠ Acesso vertical: ${v.porQue}. Confira se há elevador ou plataforma.`);
      return;
    }
    if (v.veredito !== "exigido") return;
    aplicarEstado({
      marcas: { ...est.marcas, [item.id]: "nao_conforme" },
      fontes: { ...est.fontes, [item.id]: `${FONTE_ACESSO_VERTICAL} — ${v.porQue}` },
      observacoesPorItem: { ...est.observacoesPorItem, [item.id]: v.observacao ?? "" },
    });
    void salvar(true);
    notificar(`⚠ Acesso vertical: ${v.porQue}. Marquei NÃO CONFORME no item da NBR 9050 (6.3) — confira.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carregando, lipAcesso, itensChecklist]);

  /** O estudo passou a ser exigido: tira o "Não se aplica" que a própria conta do LIP tinha posto (até
   * 22/12/2026 ela só olhava o primeiro CNAE). Marca do analista e análise já emitida não são tocadas. */
  async function devolverDispensaDoLip(itens: Item[]) {
    if (analise?.numero_despacho || (analise as any)?.numero_parecer) return;
    const marcas = { ...estadoRef.current.marcas };
    const fontes = { ...estadoRef.current.fontes };
    let n = 0;
    for (const it of itens) {
      const fonte = fontes[it.id] ?? "";
      if (marcas[it.id] !== "nao_aplica" || !/^Filtro "[^"]*Sem EI[TV]"/.test(fonte) || !fonte.includes("(LIP: ")) continue;
      const antes = extrairRestauracao(fonte);
      if (antes) { marcas[it.id] = antes.status; fontes[it.id] = antes.fonte; }
      else { delete marcas[it.id]; delete fontes[it.id]; }
      n++;
    }
    if (!n) return;
    aplicarEstado({ marcas, fontes });
    await salvar(true);
    notificar(`⚠ ${n} item(ns) de EIT/EIV voltaram para a análise: o estudo é exigido por um dos CNAEs.`);
  }

  /** Escreve a conta na observação de cada item, sem marcar status nenhum. */
  async function escreverNosItens(titulo: string, itens: Item[], porQue: string) {
    const texto = `${titulo} — ${porQue}`;
    const novas = { ...estadoRef.current.observacoesPorItem };
    let n = 0;
    for (const it of itens) {
      const atual = (novas[it.id] ?? "").trim();
      if (atual.startsWith(titulo)) continue;         // já escrito numa rodada anterior
      novas[it.id] = atual ? `${texto}\n${atual}` : texto;
      n++;
    }
    if (!n) return;
    aplicarEstado({ observacoesPorItem: novas });
    await salvar(true);
    notificar(`${titulo}: conta escrita em ${n} item(ns) — a decisão é sua.`);
  }

  /* Itens do checklist que tratam de carga e descarga — o mesmo alcance do botão "🚚 Sem carga e
   * descarga", reaproveitado pelo painel da conta. */
  const itensCarga = useMemo(() => {
    const f = FILTROS_TEMA.find((x) => x.id === "carga");
    return f ? itensDoTema(itensChecklist, f, manualFiltro) : [];
  }, [itensChecklist]);

  /** Leva o veredito de carga e descarga para o checklist: dispensado retira os itens (com a
   * conta na fonte); exigido escreve a conta na observação de cada um e deixa a decisão com o
   * analista — a mesma regra do EIT/EIV. */
  async function aplicarCargaNoChecklist() {
    if (!itensCarga.length) { notificar("O checklist não tem item sobre carga e descarga."); return; }
    if (carga.veredito === "sem_dado") {
      notificar(`Carga e descarga: ${carga.porQue}.`);
      return;
    }
    const f = FILTROS_TEMA.find((x) => x.id === "carga")!;
    if (carga.veredito === "dispensado") {
      await aplicarFiltroTema(f, `Lei 10.845/2022 e IN 2/2025: ${carga.porQue}`, itensCarga);
      return;
    }
    const detalhe = carga.porQue
      + (carga.atende === false ? " — o pátio desenhado NÃO atende o mínimo" : "")
      + (carga.atende === true ? " — o pátio desenhado atende o mínimo" : "")
      + (carga.estudoEspecifico ? " · exige estudo específico de dimensionamento" : "");
    await escreverNosItens("CARGA E DESCARGA EXIGIDA", itensCarga, detalhe);
  }

  function trocarUnidade(valor: string) {
    const sigla = valor.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
    setUnidadeTerritorial(sigla);
    salvarAceites({ unidadeTerritorial: sigla });
    if (typeof window !== "undefined") window.localStorage.setItem(`mac5-ut-${codigo}`, sigla);
  }

  /** O que o filtro de UT alcança com a sigla informada. */
  const alcanceUnidade = useMemo(() => {
    const minha = siglaDaUnidade(unidadeTerritorial);
    const outras: Item[] = [];
    let daMinha = 0, excecoes = 0;
    if (minha) {
      for (const it of itensChecklist) {
        const v = vereditoDeUnidade(it.texto, minha);
        if (v === "outra") outras.push(it);
        else if (v === "minha") daMinha++;
        else if (v === "excecao") excecoes++;
      }
    }
    const pendentes = outras.filter((it) => !marcas[it.id]).length;
    return { minha, outras, daMinha, excecoes, pendentes };
  }, [unidadeTerritorial, itensChecklist, marcas]);

  const ASSINATURA_UT = 'Filtro "UNIDADE TERRITORIAL"';

  /** Aplica o filtro: tudo que trata só de outras UTs vira Não se Aplica. Mesma regra dos demais
   * filtros — nunca por cima de item já respondido. */
  async function aplicarFiltroUnidade() {
    const { minha, outras, excecoes } = alcanceUnidade;
    if (!minha) { notificar("Digite a sigla da unidade territorial (ex.: AAB, AOS, AA, ADD)."); return; }
    const novasMarcas = { ...estadoRef.current.marcas };
    const novasFontes = { ...estadoRef.current.fontes };
    let aplicados = 0;
    for (const it of outras) {
      if (novasMarcas[it.id]) continue;
      novasMarcas[it.id] = "nao_aplica";
      novasFontes[it.id] = `${ASSINATURA_UT} — o terreno é ${minha} e este item trata só de outra(s) unidade(s)`;
      aplicados++;
    }
    if (!aplicados) { notificar(`Unidade ${minha}: nada novo a retirar.`); return; }

    const porGrupoAlvo = new Map<string, number>();
    for (const it of outras) porGrupoAlvo.set(it.grupo, (porGrupoAlvo.get(it.grupo) ?? 0) + 1);
    const bloco =
      `━━━ FILTRO APLICADO: UNIDADE TERRITORIAL (${minha}) ━━━\n` +
      `${new Date().toLocaleString("pt-BR")} — ${aplicados} item(ns) → Não se Aplica\n` +
      `↳ itens que tratam exclusivamente de unidades territoriais diferentes de ${minha}` +
      (excecoes ? `\n↳ ${excecoes} item(ns) com exceção de UT ("exceto ...") ficaram para conferência manual` : "") +
      "\n" + [...porGrupoAlvo.entries()].map(([g, q]) => `  • ${q}× ${g}`).join("\n");
    const anterior = estadoRef.current.observacoes;
    const novasObs = anterior ? `${bloco}\n\n${anterior}` : bloco;

    aplicarEstado({ marcas: novasMarcas, fontes: novasFontes, observacoes: novasObs });
    await salvar();
    notificar(`Unidade ${minha}: ${aplicados} item(ns) saíram da análise.`);
  }

  /** Devolve só o que este filtro marcou (reconhecido pela fonte), como os outros filtros fazem. */
  async function desfazerFiltroUnidade() {
    const novasMarcas = { ...estadoRef.current.marcas };
    const novasFontes = { ...estadoRef.current.fontes };
    let devolvidos = 0;
    for (const id of Object.keys(novasFontes)) {
      if (!(novasFontes[id] ?? "").startsWith(ASSINATURA_UT)) continue;
      delete novasMarcas[id];
      delete novasFontes[id];
      devolvidos++;
    }
    if (!devolvidos) { notificar("Filtro de unidade territorial: nada a desfazer."); return; }
    const bloco =
      `━━━ FILTRO DESFEITO: UNIDADE TERRITORIAL ━━━\n` +
      `${new Date().toLocaleString("pt-BR")} — ${devolvidos} item(ns) voltaram para a análise`;
    const anterior = estadoRef.current.observacoes;
    const novasObs = anterior ? `${bloco}\n\n${anterior}` : bloco;
    aplicarEstado({ marcas: novasMarcas, fontes: novasFontes, observacoes: novasObs });
    await salvar(true);
    notificar(`Unidade territorial desfeita — ${devolvidos} item(ns) voltaram.`);
  }

  /** Itens que cada filtro de tema alcança, contados uma vez só. */
  const alcanceTemas = useMemo(() => {
    const m: Record<string, { itens: Item[]; pendentes: number; aplicado: boolean }> = {};
    for (const f of FILTROS_TEMA) {
      const itens = itensDoTema(itensChecklist, f, manualFiltro);
      m[f.id] = {
        itens,
        pendentes: itens.filter((it) => !marcas[it.id]).length,
        aplicado: itens.some((it) => (fontes[it.id] ?? "").startsWith(`Filtro "${f.rotulo}"`)),
      };
    }
    return m;
  }, [itensChecklist, marcas, fontes, manualFiltro]);

  /** Nome legível do valor guardado em `manualFiltro` ("banco:<uuid>" | "tema:<id>" | "nenhum"). */
  function nomeDoFiltroManual(valor: string): string {
    if (valor === "nenhum") return "Nenhum filtro";
    if (valor.startsWith("tema:")) return FILTROS_TEMA.find((f) => f.id === valor.slice(5))?.rotulo ?? valor;
    if (valor.startsWith("banco:")) return filtrosBanco.find((f) => f.id === valor.slice(6))?.nome ?? "filtro removido";
    return valor;
  }

  /** A qual filtro o item pertence HOJE: a classificação manual se houver; senão o que a regra automática
   *  alcança (filtros de tema daqui + filtros do banco que a última leitura propôs). */
  function filtroDoItem(it: Item): { rotulo: string; manual: boolean } | null {
    const m = manualFiltro[it.id];
    if (m) return m === "nenhum" ? { rotulo: "sem filtro", manual: true } : { rotulo: nomeDoFiltroManual(m), manual: true };
    const tema = FILTROS_TEMA.find((f) => alcanceTemas[f.id]?.itens.some((x) => x.id === it.id));
    if (tema) return { rotulo: tema.rotulo, manual: false };
    const banco = proposta?.filtros.find((f) => f.itensIds.includes(it.id));
    return banco ? { rotulo: banco.nome, manual: false } : null;
  }

  async function classificarItem(it: Item, filtro: string) {
    if (salvandoClassif) return;
    setSalvandoClassif(true);
    try {
      const r = await fetch("/api/mac/slot-05/item-filtro", {
        method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ item_id: it.id, filtro }),
      });
      const d = await r.json();
      if (!d.ok) throw new Error(d.erro ?? "falha ao salvar");
      setManualFiltro((prev) => {
        const novo = { ...prev };
        if (filtro === "auto") delete novo[it.id]; else novo[it.id] = filtro;
        return novo;
      });
      setItemClassificando(null);
      notificar(
        filtro === "auto" ? "Item voltou à regra automática."
          : `Item classificado: ${nomeDoFiltroManual(filtro)}. Vale para as próximas aplicações de filtro.`);
    } catch (e: any) {
      notificar(`Não consegui classificar o item: ${e?.message ?? e}`);
    } finally {
      setSalvandoClassif(false);
    }
  }

  /** Marca como Não se Aplica tudo que fala do tema. Mesma regra dos outros filtros: não passa por
   * cima de item já respondido e a fonte fica gravada para o "Desfazer" reconhecer. */
  async function aplicarFiltroTema(f: FiltroTema, motivo = "marcado por você", itensAlvo?: Item[]) {
    const alvos = itensAlvo ?? alcanceTemas[f.id]?.itens ?? [];
    if (!alvos.length) { notificar(`${f.rotulo}: o checklist não tem item sobre isso.`); return; }
    const novasMarcas = { ...estadoRef.current.marcas };
    const novasFontes = { ...estadoRef.current.fontes };
    let aplicados = 0, substituidos = 0;
    for (const it of alvos) {
      const statusAnterior = novasMarcas[it.id];
      if (statusAnterior === "nao_aplica" && (novasFontes[it.id] ?? "").startsWith(`Filtro "${f.rotulo}"`)) continue; // já é deste filtro
      if (statusAnterior) substituidos++;
      novasMarcas[it.id] = "nao_aplica";
      novasFontes[it.id] = embutirRestauracao(`Filtro "${f.rotulo}" — ${f.explica} (${motivo})`, statusAnterior, novasFontes[it.id]);
      aplicados++;
    }
    if (!aplicados) { notificar(`${f.rotulo}: todos os itens já estavam marcados por este filtro.`); return; }
    const bloco =
      `━━━ FILTRO APLICADO: ${f.rotulo} ━━━\n` +
      `${new Date().toLocaleString("pt-BR")} — ${aplicados} item(ns) → Não se Aplica (${motivo})\n` +
      `↳ ${f.explica}`;
    const anterior = estadoRef.current.observacoes;
    const novasObs = anterior ? `${bloco}\n\n${anterior}` : bloco;
    aplicarEstado({ marcas: novasMarcas, fontes: novasFontes, observacoes: novasObs });
    await salvar(true);
    notificar(`${f.rotulo}: ${aplicados} item(ns) marcados` + (substituidos ? ` (${substituidos} substituindo marcação anterior — "Desfazer" devolve).` : "."));
  }

  /** Desfaz um filtro: item que não tinha nada antes volta a ficar em branco; item que tinha uma
   * marcação (manual ou de outro filtro) recebe exatamente aquela marcação de volta. */
  async function desfazerFiltroTema(f: FiltroTema) {
    const assinatura = `Filtro "${f.rotulo}"`;
    const novasMarcas = { ...estadoRef.current.marcas };
    const novasFontes = { ...estadoRef.current.fontes };
    let devolvidos = 0, restaurados = 0;
    for (const id of Object.keys(novasFontes)) {
      if (!(novasFontes[id] ?? "").startsWith(assinatura)) continue;
      const restauro = extrairRestauracao(novasFontes[id]);
      if (restauro) {
        novasMarcas[id] = restauro.status;
        novasFontes[id] = restauro.fonte;
        restaurados++;
      } else {
        delete novasMarcas[id];
        delete novasFontes[id];
      }
      devolvidos++;
    }
    if (!devolvidos) { notificar(`${f.rotulo}: nada a desfazer.`); return; }
    const bloco =
      `━━━ FILTRO DESFEITO: ${f.rotulo} ━━━\n` +
      `${new Date().toLocaleString("pt-BR")} — ${devolvidos} item(ns) voltaram para a análise` +
      (restaurados ? ` (${restaurados} com a marcação de antes restaurada)` : "");
    const anterior = estadoRef.current.observacoes;
    const novasObs = anterior ? `${bloco}\n\n${anterior}` : bloco;
    aplicarEstado({ marcas: novasMarcas, fontes: novasFontes, observacoes: novasObs });
    await salvar(true);
    notificar(`${f.rotulo} desfeito — ${devolvidos} item(ns) voltaram${restaurados ? `, ${restaurados} com a marcação de antes` : ""}.`);
  }

  /** Marca (ou limpa) o grupo inteiro de uma vez — grava sempre, como qualquer marcação de item. */
  function marcarGrupo(grupo: string, status: Status | null, salvarAgora = true) {
    const lista = porGrupo.get(grupo) ?? [];
    const novasMarcas = { ...estadoRef.current.marcas };
    const novasFontes = { ...estadoRef.current.fontes };
    for (const i of lista) {
      if (status) { novasMarcas[i.id] = status; novasFontes[i.id] = "manual"; }
      else { delete novasMarcas[i.id]; delete novasFontes[i.id]; }
    }
    aplicarEstado({ marcas: novasMarcas, fontes: novasFontes });
    notificar(status
      ? `${grupo}: ${lista.length} item(ns) → ${ESTILO[status].rotulo}.`
      : `${grupo}: ${lista.length} item(ns) limpos.`);
    if (salvarAgora) void salvar(true);
  }

  /** "Limpar Todas as Abas" (18/11/2026, pedido do Fábio) — o mesmo que o "Limpar Aba" faz,
   *  em todos os grupos de uma vez, com confirmação. Observações não são apagadas. */
  function limparTodasAbas() {
    const ids = [...porGrupo.values()].flat().map((i) => i.id);
    const marcadas = ids.filter((id) => estadoRef.current.marcas[id] !== undefined).length;
    if (marcadas === 0) { window.alert("Nenhum item marcado em nenhuma aba. Nada para limpar."); return; }
    if (!window.confirm(
      `Limpar TODAS as abas desta análise?\n\nSerão apagadas as marcações de ${marcadas} item(ns) em ${porGrupo.size} aba(s).\n\nAs observações escritas não são apagadas. Continuar?`
    )) return;
    const novasMarcas = { ...estadoRef.current.marcas };
    const novasFontes = { ...estadoRef.current.fontes };
    for (const id of ids) { delete novasMarcas[id]; delete novasFontes[id]; }
    aplicarEstado({ marcas: novasMarcas, fontes: novasFontes });
    notificar(`Todas as abas limpas: ${marcadas} item(ns).`);
    void salvar(true);
  }

  async function preencherDoLip() {
    setLendoLip(true);
    setProposta(null);
    try {
      const r = await fetch("/api/mac/slot-05/preencher-automatico", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codigo }),
      });
      const d = await r.json();
      if (!d.ok) throw new Error(d.erro ?? "falha ao ler o LIP");
      setProposta(d);
      setPainelFiltros(true);
      setAbaAtual(null);
      if (d.total === 0) notificar("O LIP não permitiu decidir nenhum grupo sozinho.");
    } catch (e: any) {
      notificar(`Erro: ${e?.message ?? e}`);
    } finally {
      setLendoLip(false);
    }
  }

  /** Aplica UM filtro. Nunca sobrescreve item que o analista já respondeu. */
  async function aceitarFiltro(f: FiltroProposto) {
    const novasMarcas = { ...estadoRef.current.marcas };
    const novasFontes = { ...estadoRef.current.fontes };
    let aplicados = 0;
    for (const id of f.itensIds) {
      if (novasMarcas[id]) continue;
      novasMarcas[id] = f.statusAlvo;
      novasFontes[id] = `Filtro "${f.nome}" — ${f.justificativa}`;
      aplicados++;
    }
    if (!aplicados) { notificar(`"${f.nome}": todos os itens já estavam respondidos.`); marcarDecidido(f, "aceito"); return; }

    const bloco =
      `━━━ FILTRO APLICADO: ${f.nome} ━━━\n` +
      `${new Date().toLocaleString("pt-BR")} — ${aplicados} item(ns) → ${ESTILO[f.statusAlvo].rotulo}` +
      `${f.recomendado ? "" : " (aceito contra a recomendação do sistema)"}\n` +
      `↳ ${f.justificativa}\n` +
      f.grupos.map((g) => `  • ${g.qtd}× ${g.grupo}`).join("\n");
    const anterior = estadoRef.current.observacoes;
    const novasObs = anterior ? `${bloco}\n\n${anterior}` : bloco;

    aplicarEstado({ marcas: novasMarcas, fontes: novasFontes, observacoes: novasObs });
    marcarDecidido(f, "aceito");
    await salvar();
    notificar(`"${f.nome}": ${aplicados} item(ns) saíram da análise.`);
  }

  /* A decisão fica GRAVADA na análise (`aceites.filtros`). É o que impede a aplicação automática
   * da próxima abertura de remarcar exatamente o que o analista acabou de desfazer. */
  function marcarDecidido(f: FiltroProposto, decisao: "aceito" | "recusado") {
    const novas = { ...decisoesRef.current, [f.id]: decisao };
    decisoesRef.current = novas;
    setDecisoes(novas);
    salvarAceites({ filtros: novas });
  }

  /**
   * LER PASTA (IA): manda a pasta inteira; o servidor acha o último de cada documento e o Gemini
   * avalia os itens pendentes. Nada é gravado sem o analista aceitar — a resposta vira proposta.
   *
   * A rota responde NDJSON (mesmo formato do /api/lip/ler-pasta): uma linha "progresso" por
   * evento (catalogando → enviando cada PDF → analisando), última linha "resultado" ou "erro".
   * A fase "analisando" é a chamada única ao Gemini (1-3min) — sem progresso real possível ali,
   * então uma rampa por tempo (até 92%) preenche a espera, igual à barra do LIP.
   */
  // Botão "Parar leitura" (igual ao do LIP): cancela a chamada em voo; nada é aplicado nos itens.
  const abortPastaRef = useRef<AbortController | null>(null);
  const pararPastaRef = useRef(false);
  function pararLeituraPasta() {
    pararPastaRef.current = true;
    abortPastaRef.current?.abort();
  }

  /* LEITURA ÚNICA: a sugestão que o LIP deixou entra DEPOIS dos filtros, só no que ficou em branco,
   * e nunca numa análise já emitida ou encerrada (ela espera a próxima). */
  const [aplicarSugestao, setAplicarSugestao] = useState(false);
  useEffect(() => {
    if (!aplicarSugestao) return;
    setAplicarSugestao(false);
    (async () => {
      try {
        const aberta = analiseRef.current;
        if (aberta && (aberta.numero_despacho || aberta.numero_parecer
            || ["indeferido", "arquivado"].includes(String(aberta.status ?? "")))) return;
        const r = await fetch(`/api/mac/slot-05/sugestao?codigo=${encodeURIComponent(codigo)}`, { credentials: "include" });
        const j = await r.json();
        if (!j?.ok || !j.sugestao) return;
        await aplicarLeituraIA(j.sugestao, "SUGESTÃO DA LEITURA DO LIP");
        await fetch("/api/mac/slot-05/sugestao", {
          method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ codigo }),
        });
      } catch (e: any) {
        notificar(`Não consegui aplicar a sugestão da leitura do LIP: ${e?.message ?? e}`);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aplicarSugestao]);

  /** Aplica o que a IA devolveu: só preenche item em branco, na análise aberta na tela. */
  async function aplicarLeituraIA(d: any, titulo = "LEITURA DA PASTA COM IA") {
    /* Traz o que está no banco antes de aplicar: a leitura leva 1-3min. A gravação também junta com o
     * banco (lib/mac-motor/slot5/mesclarAnalise.ts), então nada feito por fora é apagado. */
    if (analiseRef.current?.id) {
      try { await puxarDoServidor(String(analiseRef.current.id)); }
      catch { /* rede fora — segue com o que há em memória; a gravação junta com o banco */ }
    }
    const { marcas: baseMarcas, fontes: baseFontes, observacoes: baseObs } = estadoRef.current;

    const novasMarcas = { ...baseMarcas };
    const novasFontes = { ...baseFontes };
    let aplicados = 0;
    for (const [id, st] of Object.entries(d.itens ?? {})) {
      if (novasMarcas[id]) continue;           // nunca sobrescreve resposta existente
      novasMarcas[id] = st as Status;
      novasFontes[id] = d.fontes?.[id] ?? "IA";
      aplicados++;
    }
    const bloco =
      `━━━ ${titulo} ━━━\n` +
      `${new Date().toLocaleString("pt-BR")} — ${aplicados} item(ns) sugeridos de ${d.avaliados} pendentes\n` +
      `Documentos lidos (últimos de cada): ${(d.documentosLidos ?? []).map((x: any) => `${x.papel} (${x.arquivo})`).join(" · ")}\n` +
      `Arquivos na pasta: ${d.arquivosNaPasta} · modelo ${d.modelo} · prompt v${d.versaoPrompt}` +
      ((d.incompatibilidades ?? []).length
        ? `\nIncompatibilidades apontadas:\n${d.incompatibilidades.map((s: string) => `  ⚠ ${s}`).join("\n")}` : "")
      + (d.rodadaAmbigua ? `\n⚠ Não deu para ordenar as subpastas com segurança: confira os documentos acima.` : "");
    const anterior = baseObs;
    const novasObs = anterior ? `${bloco}\n\n${anterior}` : bloco;

    aplicarEstado({ marcas: novasMarcas, fontes: novasFontes, observacoes: novasObs });
    registrar({
      modulo: "MAC", acao: "MAC_ANALISE_IA_CONCLUIDA", processo_codigo: codigo,
      detalhe: {
        origem: "ler_pasta", aplicados, avaliados: d.avaliados,
        modelo: d.modelo, versao_prompt: d.versaoPrompt, arquivos: d.arquivosNaPasta,
      },
    });
    await salvar(true);

    /* Temas: "existe: nao" = o tema não está neste processo, então o que fala dele sai da análise.
     * "sim" mantém tudo, "incerto" não decide nada — o analista marca o botão se quiser. */
    for (const f of FILTROS_TEMA) {
      const resposta = (d.temas ?? {})[f.tema];
      if (!resposta || String(resposta.existe ?? "").toLowerCase() !== "nao") continue;
      if (!(alcanceTemas[f.id]?.itens ?? []).length) continue;
      await aplicarFiltroTema(f, `leitura da pasta: ${String(resposta.evidencia ?? "sem detalhe").slice(0, 120)}`);
    }

    // Unidade territorial lida no Uso DO SOLO desta pasta — é assim, e só assim, que o campo do
    // filtro se preenche sozinho.
    const utLida = siglaDaUnidade(String(d.unidadeTerritorial ?? ""));
    const notaNbr = d.nbrAcessibilidadeUsada ? " · ÍTEM 48 avaliado com o texto oficial da NBR 9050." : "";
    if (utLida) {
      trocarUnidade(utLida);
      notificar(`IA sugeriu ${aplicados} item(ns) · unidade territorial lida no Uso do Solo: ${utLida}.${notaNbr}`);
    } else {
      notificar(
        `IA sugeriu ${aplicados} item(ns) — confira: a fonte de cada um está no item.${notaNbr}` +
        (d.usoDoSoloLido === false ? " O Uso do Solo não estava na pasta: informe a unidade territorial à mão." : ""),
      );
    }
  }

  async function lerPastaIA(arquivos: File[]) {
    pararPastaRef.current = false;
    abortPastaRef.current = new AbortController();
    setLendoPasta(true);
    setProgressoPasta(0);
    setTempoPasta(0);
    setDocPasta(null);
    if (tempoPastaRef.current) clearInterval(tempoPastaRef.current);
    tempoPastaRef.current = setInterval(() => setTempoPasta((t) => t + 1), 1000);

    const pararRampa = () => {
      if (rampaPastaRef.current) { clearInterval(rampaPastaRef.current); rampaPastaRef.current = null; }
    };

    try {
      const fd = new FormData();
      fd.append("codigo", codigo);
      // Os "itens pendentes" são os da análise ABERTA — a rota, sem isto, olhava a de maior número.
      if (analise) fd.append("analiseId", analise.id);
      // Pergunta ao Gemini, junto com o checklist, se cada tema existe neste processo — é assim que
      // zona aeroportuária / militar / área de lazer se resolvem sozinhas em outros processos.
      fd.append("temas", JSON.stringify(FILTROS_TEMA.map((f) => f.tema)));
      arquivos.forEach((f, i) => {
        fd.append(`arquivo_${i}`, f);
        fd.append(`caminho_${i}`, (f as any).webkitRelativePath || f.name);
        fd.append(`modificado_${i}`, String(f.lastModified || 0));
      });
      const r = await fetch("/api/mac/slot-05/ler-pasta", { method: "POST", credentials: "include", body: fd, signal: abortPastaRef.current.signal });
      if (!r.body) throw new Error(`o servidor respondeu HTTP ${r.status} sem corpo`);

      const leitor = r.body.getReader();
      const decodificador = new TextDecoder();
      let resto = "";
      let d: any = null;
      let erroFluxo: string | null = null;

      const processarLinha = (bruta: string) => {
        const l = bruta.trim();
        if (!l) return;
        let ev: any;
        try { ev = JSON.parse(l); } catch { return; }
        if (ev.tipo === "progresso") {
          if (ev.fase === "catalogando") {
            setProgressoPasta(3);
            setDocPasta(ev.documento ?? null);
          } else if (ev.fase === "enviando") {
            const frac = ev.total > 0 ? ev.atual / ev.total : 0;
            setProgressoPasta(Math.min(45, Math.round(5 + frac * 40)));
            setDocPasta(ev.documento ?? null);
          } else if (ev.fase === "analisando") {
            setDocPasta(ev.documento ?? "Gemini analisando...");
            pararRampa();
            let p = 45;
            rampaPastaRef.current = setInterval(() => {
              p += Math.random() * 2;
              if (p >= 92) { p = 92; pararRampa(); }
              setProgressoPasta(Math.round(p));
            }, 800);
          }
        } else if (ev.tipo === "erro") {
          erroFluxo = ev.erro || "Falha na leitura";
        } else if (ev.tipo === "resultado") {
          d = ev;
        }
      };

      while (true) {
        const { done, value } = await leitor.read();
        if (done) break;
        resto += decodificador.decode(value, { stream: true });
        const linhas = resto.split("\n");
        resto = linhas.pop() ?? "";
        for (const linhaBruta of linhas) processarLinha(linhaBruta);
      }
      if (resto.trim()) processarLinha(resto);

      pararRampa();
      if (erroFluxo) throw new Error(erroFluxo);
      if (!d || !d.ok) throw new Error(d?.erro ?? "falha na leitura");
      setProgressoPasta(100);

      await aplicarLeituraIA(d);
    } catch (e: any) {
      notificar(pararPastaRef.current ? "⏹ Leitura interrompida — nada foi aplicado." : `Erro na leitura: ${e?.message ?? e}`);
    } finally {
      pararRampa();
      if (tempoPastaRef.current) { clearInterval(tempoPastaRef.current); tempoPastaRef.current = null; }
      setLendoPasta(false);
      setTimeout(() => { setProgressoPasta(0); setDocPasta(null); }, 1500);
    }
  }

  /** Restaura a análise a partir do Excel exportado desta tela. */
  async function importarExcel(arquivo: File) {
    setImportando(true);
    try {
      const fd = new FormData();
      fd.append("codigo", codigo);
      fd.append("arquivo", arquivo);
      // Restaura NA ANÁLISE ABERTA. Sem isto a rota escrevia sempre na de maior número.
      if (analise) fd.append("analiseId", analise.id);
      const r = await fetch("/api/mac/slot-05/importar", { method: "POST", credentials: "include", body: fd });
      const d = await r.json();
      if (!d.ok) throw new Error(d.erro ?? "falha ao importar");
      registrar({
        modulo: "MAC", acao: "MAC_EXCEL_IMPORTADO", processo_codigo: codigo,
        detalhe: { restaurados: d.restaurados, analise: d.analise, fora_do_modelo: d.foraDoModelo ?? 0 },
      });
      notificar(
        `${d.restaurados} item(ns) restaurados na análise ${d.analise}` +
        (d.observacoesItem ? ` · ${d.observacoesItem} observação(ões) de item` : "") +
        (d.foraDoModelo ? ` · ${d.foraDoModelo} ignorados (fora do checklist do Slot 5)` : ""),
      );
      window.location.reload();
    } catch (e: any) {
      notificar(`Erro ao importar: ${e?.message ?? e}`);
    } finally {
      setImportando(false);
    }
  }

  /** Zera as respostas da análise em aberto. O histórico guarda o que existia. */
  async function limparMac() {
    setConfirmarLimpar(false);
    try {
      const r = await fetch("/api/mac/slot-05/manutencao", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        // A análise ABERTA. Antes a rota limpava sempre a de maior número, enquanto a tela
        // zerava a que estava na frente do analista — as duas ficavam erradas de uma vez.
        body: JSON.stringify({ codigo, acao: "limpar", analiseId: (analise ?? analiseRef.current)?.id ?? null }),
      });
      const d = await r.json();
      if (!d.ok) throw new Error(d.erro ?? "falha ao limpar");
      /* Zerou TUDO no banco (todas as análises em exclusão lógica). A tela tem que voltar ao
       * estado de quem nunca abriu o MAC — senão o analista continua vendo, e podendo salvar,
       * uma análise que não existe mais. */
      notificar(`MAC zerado — ${d.limpos} marcação(ões), filtros e análises apagados.`);
      setTimeout(() => window.location.reload(), 900);
    } catch (e: any) {
      notificar(`Erro ao limpar: ${e?.message ?? e}`);
    }
  }

  async function toggleMacIncompleto() {
    const novo = !macIncompleto;
    setMacIncompleto(novo); // otimista — a pilha de processos é quem mais se beneficia
    setSalvandoIncompleto(true);
    try {
      const r = await fetch("/api/mac/slot-05/manutencao", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codigo, acao: "mac_incompleto", valor: novo }),
      });
      const d = await r.json();
      if (!d.ok) { setMacIncompleto(!novo); notificar(`Erro: ${d.erro}`); }
    } catch (e: any) {
      setMacIncompleto(!novo);
      notificar(`Erro: ${e?.message ?? e}`);
    } finally {
      setSalvandoIncompleto(false);
    }
  }

  /**
   * Desfaz um filtro já aplicado: devolve à análise só os itens que VIERAM DELE — reconhecidos
   * pela fonte gravada. Item que o analista respondeu à mão nunca é limpo.
   */
  async function desfazerFiltro(f: FiltroProposto) {
    const assinatura = `Filtro "${f.nome}"`;
    const novasMarcas = { ...estadoRef.current.marcas };
    const novasFontes = { ...estadoRef.current.fontes };
    let devolvidos = 0;
    for (const id of f.itensIds) {
      if (!(novasFontes[id] ?? "").startsWith(assinatura)) continue;
      delete novasMarcas[id];
      delete novasFontes[id];
      devolvidos++;
    }
    if (!devolvidos) { notificar(`"${f.nome}": nada a desfazer.`); marcarDecidido(f, "recusado"); return; }

    const bloco =
      `━━━ FILTRO DESFEITO: ${f.nome} ━━━\n` +
      `${new Date().toLocaleString("pt-BR")} — ${devolvidos} item(ns) voltaram para a análise\n` +
      `↳ ${f.justificativa}`;
    const anterior = estadoRef.current.observacoes;
    const novasObs = anterior ? `${bloco}\n\n${anterior}` : bloco;

    aplicarEstado({ marcas: novasMarcas, fontes: novasFontes, observacoes: novasObs });
    marcarDecidido(f, "recusado");
    await salvar(true);
    notificar(`"${f.nome}" desfeito — ${devolvidos} item(ns) voltaram para a análise.`);
  }

  const gruposFiltrados = useMemo(() => {
    const q = semAcento(busca.trim());
    let lista = q ? grupos.filter((g) => (stats[g]?.busca ?? "").includes(q)) : grupos;
    // "Resolvido" = grupo fechado e sem erro: tudo conforme (verde) ou tudo não se aplica (azul).
    // Some da lista pra sobrar na tela só o que ainda pede atenção.
    if (ocultarResolvidos) {
      lista = lista.filter((g) => {
        const e = stats[g]?.estado;
        return e !== "verde" && e !== "azul";
      });
    }
    return lista;
  }, [grupos, busca, stats, ocultarResolvidos]);

  /** Quantos grupos o botão "ocultar resolvidos" tira da tela. */
  const gruposResolvidos = useMemo(
    () => grupos.filter((g) => stats[g]?.estado === "verde" || stats[g]?.estado === "azul").length,
    [grupos, stats],
  );

  if (carregando) return <p className="p-6 text-sm text-[var(--text-muted)]">carregando…</p>;
  if (erro) return (
    <div className="p-6">
      <p className="text-sm text-[var(--error)] mb-3">{erro}</p>
      <button onClick={() => router.push("/processos")} className="text-sm underline">← Pilha de Processo</button>
    </div>
  );

  const itensDaAba = abaAtual && abaAtual !== ABA_OBS ? (porGrupo.get(abaAtual) ?? []) : [];

  const naoRespondidos = itensChecklist.filter((i) => !marcas[i.id]);

  return (
    <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <AvisoEnviadoSei codigo={codigo} modo="popup" sistema="ATENDIMENTO" intervaloMin={AVISO_MINUTOS} segurar={avisoFiltros || respiroSei} />
      {avisoFiltros && (
        <div role="alertdialog" aria-modal="true" aria-labelledby="aviso-filtros-titulo"
          className="fixed inset-0 bg-black/60 flex items-center justify-center p-4" style={{ zIndex: 5000 }}>
          <div className="bg-[var(--bg-card)] border-2 border-[#2563EB] rounded-2xl p-8 w-full max-w-lg shadow-2xl text-center">
            <p className="text-4xl mb-3" aria-hidden="true">🎛️</p>
            <h2 id="aviso-filtros-titulo" className="text-[var(--text-primary)] font-bold text-2xl mb-6">
              Agora devemos configurar os filtros
            </h2>
            <button autoFocus
              onClick={() => {
                setAvisoFiltrosDe(null);
                setRespiroSei(true);
                barraFiltrosRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
              }}
              className="w-full bg-[#2563EB] hover:opacity-90 text-white font-bold py-3 rounded-lg text-base">
              Fechar e ir para os filtros
            </button>
          </div>
        </div>
      )}
      {/* ─── Barra de pendências LIP/MAC — mesmo padrão do Slot 1 ─────── */}
      {(pendenciasLip.length > 0 || naoRespondidos.length > 0) && (
        <div style={{ position: "sticky", top: 0, zIndex: 100 }}>
          <div onClick={() => setBannerAberto((v) => !v)}
            style={{ cursor: "pointer", background: "var(--error)", color: "var(--accent-fg)",
              padding: "10px 16px", fontSize: 13, fontWeight: 600,
              borderBottom: "2px solid var(--border-strong)",
              display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>
              {pendenciasLip.length > 0 && `⚠ LIP: ${pendenciasLip.join(", ")}. `}
              {naoRespondidos.length > 0 && `⬜ ${naoRespondidos.length} não verificado(s) no MAC. `}
            </span>
            <span style={{ marginLeft: 12, whiteSpace: "nowrap" }}>
              {bannerAberto ? "▲ Fechar" : "▼ Ver itens"}
            </span>
          </div>
          {bannerAberto && (
            <div style={{ background: "#7f1d1d", borderBottom: "2px solid var(--border-strong)",
              padding: "8px 16px 12px", maxHeight: "40vh", overflowY: "auto" }}>
              {pendenciasLip.length > 0 && (
                <div style={{ marginBottom: 10 }}>
                  <p style={{ fontSize: 11, color: "#fca5a5", fontWeight: 700, marginBottom: 4, textTransform: "uppercase" }}>
                    Campos LIP em rascunho
                  </p>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {pendenciasLip.map((p) => (
                      <a key={p} href={`/lip-aprovacao-projeto/${encodeURIComponent(codigo)}`}
                        style={{ fontSize: 12, color: "white", background: "rgba(255,255,255,0.2)",
                          borderRadius: 4, padding: "3px 10px", textDecoration: "none", fontWeight: 600 }}>
                        {p} →
                      </a>
                    ))}
                  </div>
                </div>
              )}
              {naoRespondidos.length > 0 && (
                <div>
                  <p style={{ fontSize: 11, color: "#fca5a5", fontWeight: 700, marginBottom: 4, textTransform: "uppercase" }}>
                    Não verificados no MAC — {naoRespondidos.length}
                  </p>
                  <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                    {naoRespondidos.slice(0, 60).map((item) => (
                      <button key={item.id}
                        onClick={() => { setAbaAtual(item.grupo); setBannerAberto(false); }}
                        style={{ fontSize: 11, color: "white", textAlign: "left",
                          background: "rgba(255,255,255,0.15)", borderRadius: 4, padding: "4px 10px",
                          cursor: "pointer", border: "none", width: "100%" }}>
                        ❌ <strong>[{item.grupo}]</strong>{" "}
                        {item.texto.length > 100 ? item.texto.slice(0, 100) + "…" : item.texto}
                      </button>
                    ))}
                    {naoRespondidos.length > 60 && (
                      <p style={{ fontSize: 11, color: "#fca5a5" }}>
                        …e mais {naoRespondidos.length - 60} item(ns).
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="bg-[var(--bg-card)] border-b border-[var(--border)] px-6 py-4">
        {/* ─── Cabeçalho ─────────────────────────────────────────────── */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => { if (!confirmarSaidaMac()) return; void salvar(true); router.push("/"); }}
              className="bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] px-3 py-1.5 rounded text-sm font-medium transition-colors">
              🏠 Home
            </button>
            <button onClick={async () => { if (!confirmarSaidaMac()) return; if (uidOffline) await apagarCopiasDoUsuario(uidOffline); apagarKitsContraAnalise(); await fetch("/api/auth/logout", { method: "POST" }); router.push("/login"); }}
              className="bg-red-800 hover:bg-red-700 text-red-200 px-3 py-1.5 rounded text-sm font-medium transition-colors">
              🚪 Sair
            </button>
            <SeloOffline uid={uidOffline} />
            <button onClick={() => { if (!confirmarSaidaMac()) return; void salvar(true); router.push("/processos"); }}
              className="bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] px-3 py-1.5 rounded text-sm font-medium transition-colors">
              ← Pilha de Processo
            </button>
            <button onClick={() => { if (!confirmarSaidaMac()) return; void salvar(true); router.push(`/lip-aprovacao-projeto/${encodeURIComponent(codigo)}`); }}
              className="bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] px-3 py-1.5 rounded text-sm font-medium transition-colors">
              ← LIP
            </button>
            <button onClick={() => window.open(`/lip-aprovacao-projeto/${encodeURIComponent(codigo)}`, "_blank")}
              className="bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] px-3 py-1.5 rounded text-sm font-medium transition-colors border border-[var(--border)]">
              🔍 Ver LIP ↗
            </button>
            <button onClick={() => router.push(`/admin/checklists?tipo=slot_05&voltar=${encodeURIComponent(`/analise-aprovacao-projeto/${codigo}`)}&rotulo=${encodeURIComponent("Voltar ao MAC")}`)}
              className="bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] px-3 py-1.5 rounded text-sm font-medium transition-colors">
              📋 Gerenciar MAC
            </button>
            {/* Sempre a análise ABERTA. Sem o parâmetro, a rota exportava a de maior número —
                quem estivesse conferindo a Análise 1 baixava a planilha da 3. */}
            <a href={`/api/mac/slot-05/exportar?codigo=${encodeURIComponent(codigo)}`
              + (analise ? `&analise=${analise.numero_analise}` : "")} download
              className="bg-[var(--primary)] hover:bg-[var(--accent-hover)] text-white font-bold px-3 py-1.5 rounded text-sm transition-colors"
              title="Baixa todos os itens com status, filtro que marcou e observações — dá para restaurar tudo">
              📊 Exportar Excel
            </a>
            <button type="button" onClick={() => inputImportRef.current?.click()} disabled={importando}
              className="bg-[var(--primary)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white font-bold px-3 py-1.5 rounded text-sm transition-colors"
              title="Restaura a análise a partir de um Excel exportado desta tela">
              {importando ? "⏳ Importando…" : "📥 Importar Excel"}
            </button>
            <input ref={inputImportRef} type="file" accept=".xlsx" className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void importarExcel(f); e.target.value = ""; }} />
          </div>

          <div>
            <h1 className="text-xl font-bold">🔍 MAC — Módulo de Análises e Conformidades</h1>
            <p className="text-xs text-[var(--text-muted)]">Aprovação de Projeto</p>
            {salvando
              ? <p className="text-xs text-[var(--warning)] animate-pulse">⏳ Salvando…</p>
              : <p className="text-xs text-[var(--success)]">✓ Salvo automaticamente</p>}
            <p className="text-sm">
              <span className="text-[var(--text-muted)]">Nº do Alvará (Projeto): </span>
              <span className="font-mono text-[var(--accent)]">{codigo}</span>
            </p>
            {processo?.proprietario && (
              <p className="text-xs text-[var(--text-muted)]">{processo.proprietario}</p>
            )}
            {(processo?.logradouro || processo?.bairro) && (
              <p className="text-xs text-[var(--text-muted)]">
                {[processo.logradouro, processo.bairro].filter(Boolean).join(" · ")}
              </p>
            )}
            {processo?.areaTotal && (
              <p className="text-xs text-[var(--text-muted)]">Área total: {processo.areaTotal} m²</p>
            )}
            {/* Uma análise pode ter emitido despacho E parecer — são séries distintas. */}
            {(() => {
              const emitidos = [
                analise?.numero_despacho ? `Despacho nº ${analise.numero_despacho}` : null,
                analise?.numero_despacho_interno ? `Despacho Interno nº ${analise.numero_despacho_interno}` : null,
                analise?.numero_parecer ? `Parecer nº ${analise.numero_parecer}` : null,
              ].filter(Boolean);
              return emitidos.length ? (
                <p className="text-[var(--success)] text-xs font-bold mt-0.5">
                  Análise {numeroAnaliseEmAndamento} concluída — {emitidos.join(" e ")}
                </p>
              ) : (
                <p className="text-[var(--accent)] text-xs font-bold mt-0.5">
                  Análise {numeroAnaliseEmAndamento} em andamento{analise ? "" : " (não salva)"}
                </p>
              );
            })()}
          </div>

          {/* Monitor de preenchimento do MAC — dentro do fluxo, nunca sobre o texto */}
          {(() => {
            const total = itensChecklist.length;
            const respondidos = total - totais.pendente;
            const pct = total ? Math.round((respondidos / total) * 100) : 0;
            const pctFiltro = total ? Math.round((origemDasRespostas.porFiltro / total) * 100) : 0;
            const pctLip = total ? Math.round((origemDasRespostas.porLip / total) * 100) : 0;
            const cor = pct >= 100 ? "#059669" : pct >= 60 ? "#84cc16" : pct >= 30 ? "#eab308" : "#ef4444";
            /* Dois anéis LADO A LADO, mesmo tamanho — igual ao Monitor IA do LIP (pedido do
             * Fábio, 26/08/2026). Anéis concêntricos escondiam qual número era qual. */
            return (
              <div className="shrink-0 flex flex-col items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2">
                <div className="flex items-center gap-3">
                  {([
                    { pct, cor, rotulo: "marcado" },
                    { pct: pctFiltro, cor: "#2563EB", rotulo: "filtros" },
                    { pct: pctLip, cor: "#7C3AED", rotulo: "do LIP" },
                  ] as const).map((a) => (
                    <div key={a.rotulo} className="flex flex-col items-center gap-0.5">
                      <svg width="72" height="72" viewBox="0 0 72 72">
                        <circle cx="36" cy="36" r="30" fill="none" stroke="var(--border)" strokeWidth="7" />
                        <circle cx="36" cy="36" r="30" fill="none" stroke={a.cor} strokeWidth="7"
                          strokeDasharray={`${(a.pct / 100) * 2 * Math.PI * 30} ${2 * Math.PI * 30}`}
                          strokeLinecap="round" transform="rotate(-90 36 36)" />
                        <text x="36" y="41" textAnchor="middle" fontSize="17" fontWeight="700" fill={a.cor}>
                          {a.pct}%
                        </text>
                      </svg>
                      <span className="text-[9px] font-semibold" style={{ color: a.cor }}>{a.rotulo}</span>
                    </div>
                  ))}
                </div>
                <span className="text-[9px] font-bold uppercase tracking-tight text-[var(--text-muted)] text-center leading-tight">
                  Monitor de preenchimento do MAC
                </span>
                <span className="text-[10px] text-[var(--text-secondary)] font-semibold">
                  {respondidos}/{total} itens
                </span>
                {/* Uma legenda por linha: em linha única o card esticava e empurrava o cabeçalho.
                    Empilhado, o monitor mantém a largura que tinha com um anel só. */}
                <span className="text-[9px] text-[var(--text-muted)] leading-tight opacity-80 flex flex-col gap-0.5 max-w-[190px]">
                  <span><b style={{ color: cor }}>marcado</b> = respondidos ÷ itens</span>
                  <span><b className="text-[#2563EB]">filtros</b> = temas marcados na tela</span>
                  <span><b className="text-[#7C3AED]">do LIP</b> = saíram sozinhos pelos campos do LIP</span>
                </span>
              </div>
            );
          })()}
        </div>

        {/* ─── Painel de números: contagem por status e origem ──────────── */}
        <div className="mt-3 mb-3 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-4 py-3">
          <div className="flex flex-wrap items-stretch gap-x-6 gap-y-3">
            {STATUS.map((s) => (
              <button key={s} type="button"
                onClick={() => abrirLista(ESTILO[s].rotulo, (i) => marcas[i.id] === s)}
                className="flex items-center gap-2 rounded-lg -m-1 p-1 hover:bg-[var(--bg-card-hover)] transition-colors">
                <span className="w-7 h-7 rounded-lg border flex items-center justify-center text-sm shrink-0"
                  style={{ background: ESTILO[s].bg, borderColor: ESTILO[s].borda }}>
                  {ESTILO[s].icone}
                </span>
                <div className="leading-tight text-left">
                  <p className="text-base font-bold" style={{ color: ESTILO[s].texto }}>{totais[s]}</p>
                  <p className="text-[10px] text-[var(--text-muted)]">{ESTILO[s].rotulo}</p>
                </div>
              </button>
            ))}

            <button type="button"
              onClick={() => abrirLista("Pendentes", (i) => !marcas[i.id])}
              className="flex items-center gap-2 rounded-lg -m-1 p-1 hover:bg-[var(--bg-card-hover)] transition-colors">
              <span className="w-7 h-7 rounded-lg border border-[#EA580C] bg-[#FFF7ED] flex items-center justify-center text-sm shrink-0">
                ⏳
              </span>
              <div className="leading-tight text-left">
                <p className="text-base font-bold text-[#EA580C]">{totais.pendente}</p>
                <p className="text-[10px] text-[var(--text-muted)]">Pendentes</p>
              </div>
            </button>

            <div className="w-px self-stretch bg-[var(--border)]" />

            <button type="button"
              onClick={() => abrirLista("Retirados por filtro", (i) => !!marcas[i.id] && (fontes[i.id] ?? "").startsWith("Filtro"))}
              className="flex items-center gap-2 rounded-lg -m-1 p-1 hover:bg-[var(--bg-card-hover)] transition-colors">
              <span className="w-7 h-7 rounded-lg border border-[#2563EB] bg-[#EFF6FF] flex items-center justify-center text-sm shrink-0">
                🎛️
              </span>
              <div className="leading-tight text-left">
                <p className="text-base font-bold text-[#2563EB]">{origemDasRespostas.porFiltro}</p>
                <p className="text-[10px] text-[var(--text-muted)]">Retirados por filtro</p>
              </div>
            </button>

            <button type="button"
              onClick={() => abrirLista("Sugeridos pela IA (LER PASTA)", (i) => !!marcas[i.id] && (fontes[i.id] ?? "").startsWith("IA"))}
              className="flex items-center gap-2 rounded-lg -m-1 p-1 hover:bg-[var(--bg-card-hover)] transition-colors">
              <span className="w-7 h-7 rounded-lg border border-[#059669] bg-[#ECFDF5] flex items-center justify-center text-sm shrink-0">
                🤖
              </span>
              <div className="leading-tight text-left">
                <p className="text-base font-bold text-[#059669]">{origemDasRespostas.porIA}</p>
                <p className="text-[10px] text-[var(--text-muted)]">Sugerido por IA</p>
              </div>
            </button>

            <button type="button"
              onClick={() => abrirLista("Marcados por você", (i) => {
                const f = fontes[i.id] ?? "";
                return !!marcas[i.id] && !f.startsWith("Filtro") && !f.startsWith("IA");
              })}
              className="flex items-center gap-2 rounded-lg -m-1 p-1 hover:bg-[var(--bg-card-hover)] transition-colors">
              <span className="w-7 h-7 rounded-lg border border-[#7C3AED] bg-[#F5F3FF] flex items-center justify-center text-sm shrink-0">
                ✍️
              </span>
              <div className="leading-tight text-left">
                <p className="text-base font-bold text-[#7C3AED]">{origemDasRespostas.porAnalista}</p>
                <p className="text-[10px] text-[var(--text-muted)]">Marcados por você</p>
              </div>
            </button>

            <button type="button"
              onClick={() => abrirLista("Marcados pelo LIP", (i) => !!marcas[i.id] && fonteEhDoLip(fontes[i.id] ?? ""))}
              title="Itens que saíram sozinhos pelos campos do LIP (filtros calculados), sem ninguém decidir"
              className="flex items-center gap-2 rounded-lg -m-1 p-1 hover:bg-[var(--bg-card-hover)] transition-colors">
              <span className="w-7 h-7 rounded-lg border border-[#0EA5E9] bg-[#F0F9FF] flex items-center justify-center text-sm shrink-0">
                📋
              </span>
              <div className="leading-tight text-left">
                <p className="text-base font-bold text-[#0EA5E9]">{origemDasRespostas.porLip}</p>
                <p className="text-[10px] text-[var(--text-muted)]">Marcados pelo LIP</p>
              </div>
            </button>

            <div className="flex items-center gap-2 ml-auto">
              <div className="leading-tight text-right">
                <p className="text-[11px] text-[var(--text-secondary)] font-semibold">
                  {itensChecklist.length} itens · {grupos.length} grupos
                </p>
                <a href="https://www.ilovepdf.com/pt/comprimir_pdf" target="_blank" rel="noopener noreferrer"
                  className="text-[10px] text-[var(--text-muted)] hover:text-[var(--accent)] transition-colors">
                  🗜️ Comprimir PDF
                </a>
              </div>
            </div>
          </div>

          {/* barra de progresso: azul = filtro · verde = IA · roxo = você */}
          <div className="mt-3 h-2 w-full rounded-full bg-[var(--bg-secondary)] overflow-hidden flex">
            <div style={{ width: `${itensChecklist.length ? (origemDasRespostas.porFiltro / itensChecklist.length) * 100 : 0}%`, background: "#2563EB" }} />
            <div style={{ width: `${itensChecklist.length ? (origemDasRespostas.porIA / itensChecklist.length) * 100 : 0}%`, background: "#059669" }} />
            <div style={{ width: `${itensChecklist.length ? (origemDasRespostas.porAnalista / itensChecklist.length) * 100 : 0}%`, background: "#7C3AED" }} />
          </div>
        </div>

        {/* Progresso do LER PASTA (IA) — mesmo padrão do LIP: doc lido + tempo + % */}
        {progressoPasta > 0 && (
          <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-xl p-3 mb-2">
            <div className="flex justify-between text-xs text-[var(--text-secondary)] mb-1">
              <span className="truncate pr-2">📁 {docPasta ?? "Lendo a pasta..."}</span>
              <span className="flex gap-2 shrink-0">
                <span className="text-[var(--text-muted)]">
                  {String(Math.floor(tempoPasta / 60)).padStart(2, "0")}:{String(tempoPasta % 60).padStart(2, "0")}
                </span>
                <span>{progressoPasta}%</span>
                {lendoPasta && (
                  <button type="button" onClick={pararLeituraPasta} className="px-2 py-0.5 rounded text-xs font-bold bg-red-600 hover:bg-red-700 text-white" title="Interrompe a leitura em andamento; nada é aplicado nos itens">⏹ Parar leitura</button>
                )}
              </span>
            </div>
            <div className="w-full bg-[var(--bg-secondary)] rounded-full h-2">
              <div className="bg-[#2563EB] h-2 rounded-full transition-all duration-300" style={{ width: `${progressoPasta}%` }} />
            </div>
          </div>
        )}

        {toast && <p className="text-xs text-[var(--accent)] mb-2">{toast}</p>}
      </div>

      {/* ─── Corpo: conteúdo + coluna de ações ──────────────────────── */}
      <div className="flex gap-4 px-6 pb-8">
        <div className="flex-1 min-w-0">
          {/* Barra para reabrir o painel quando ele está escondido */}
          {proposta && !painelFiltros && (
            <button onClick={() => setPainelFiltros(true)}
              className="w-full mb-4 flex items-center justify-between gap-3 rounded-lg border border-[#2563EB] bg-[#EFF6FF] px-4 py-2 text-left hover:bg-[#DBEAFE] transition-colors">
              <span className="text-sm font-bold text-[#2563EB]">
                🎛️ Filtros de aplicabilidade — {proposta.filtros.filter((f) => f.recomendado).length} aplicados ·{" "}
                {proposta.filtros.filter((f) => !f.recomendado).length} disponíveis
              </span>
              <span className="text-xs font-semibold text-[#2563EB]">▼ Ver filtros</span>
            </button>
          )}

          {/* Filtros — recomendados e não recomendados, decididos um a um */}
          {proposta && painelFiltros && (
            <div className="border border-[#2563EB] rounded-lg p-4 mb-4 bg-[var(--bg-card)]">
              <div className="flex items-start justify-between gap-3 flex-wrap mb-1">
                <p className="text-sm font-bold">🎛️ Filtros de aplicabilidade</p>
                <button onClick={() => setPainelFiltros(false)}
                  className="text-[11px] font-semibold text-[#2563EB] hover:underline">▲ esconder</button>
              </div>
              <p className="text-[11px] text-[var(--text-muted)] mb-3">
                {proposta.origem === "codigo"
                  ? "⚠ Rodando pelas REGRAS FIXAS DO CÓDIGO — nenhum filtro ativo cadastrado. Edite em 🎛️ Gerenciar Filtros para valer aqui. "
                  : "Regras vindas de 🎛️ Gerenciar Filtros. "}
                Lido de {proposta.camposPreenchidos} campos do LIP e do texto dos documentos da pasta.
                Os <b>recomendados já marcaram Não se Aplica</b> nos itens deles — use
                <b> Desfazer</b> no que discordar. Item que você respondeu à mão nunca é tocado.
              </p>

              {(["recomendados", "naoRecomendados"] as const).map((faixa) => {
                const lista = proposta.filtros.filter((f) =>
                  faixa === "recomendados" ? f.recomendado : !f.recomendado);
                if (!lista.length) return null;
                const recomendado = faixa === "recomendados";
                return (
                  <div key={faixa} className="mb-4">
                    <p className="text-[10px] uppercase font-bold mb-1"
                      style={{ color: recomendado ? "#16A34A" : "#EA580C" }}>
                      {recomendado
                        ? `✔ Aplicados — o processo não tem estes temas (${lista.length})`
                        : `✖ Não recomendados — o tema aparece no processo (${lista.length}) · aplique se discordar`}
                    </p>
                    <div className="flex flex-col gap-1.5">
                      {lista.map((f) => {
                        const decisao = decisoes[f.id];
                        return (
                          <div key={f.id}
                            className="border rounded-lg px-3 py-2 flex items-start gap-3"
                            style={{
                              borderColor: decisao === "aceito" ? "#16A34A"
                                : decisao === "recusado" ? "#94A3B8" : "var(--border)",
                              opacity: decisao ? 0.65 : 1,
                            }}>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide text-white"
                                  style={{ background: recomendado ? "var(--primary)" : "#94A3B8" }}>
                                  {f.nome}
                                </span>
                                <span className="text-[11px] text-[var(--text-secondary)]">
                                  {f.qtd} item(ns) → {ESTILO[f.statusAlvo].rotulo}
                                </span>
                                {decisao === "aceito" && (
                                  <span className="text-[10px] font-bold" style={{ color: "#16A34A" }}>
                                    ✓ aplicado — itens marcados Não se Aplica
                                  </span>
                                )}
                                {decisao === "recusado" && (
                                  <span className="text-[10px] font-bold" style={{ color: "#64748B" }}>
                                    ✗ fora — itens seguem na análise
                                  </span>
                                )}
                              </div>
                              <p className="text-[10px] text-[var(--text-muted)] mt-0.5">↳ {f.justificativa}</p>
                              {!!f.grupos.length && (
                                <p className="text-[10px] text-[var(--text-muted)]">
                                  {f.grupos.map((g) => `${g.qtd}× ${g.grupo}`).join(" · ")}
                                </p>
                              )}
                              {f.grupos.length > 1 && (
                                <p className="text-[10px] text-[var(--text-muted)] italic">
                                  alcança {f.grupos.length} grupo(s) — inclui itens achados pelo texto
                                </p>
                              )}
                            </div>
                            <div className="flex gap-1 shrink-0">
                              {decisao === "aceito" ? (
                                <button onClick={() => desfazerFiltro(f)}
                                  className="px-2 py-1 rounded text-[11px] font-bold border transition-colors"
                                  style={{ background: "#FEF2F2", borderColor: "#DC2626", color: "#DC2626" }}>
                                  ↩ Desfazer
                                </button>
                              ) : (
                                <button onClick={() => aceitarFiltro(f)} disabled={f.qtd === 0}
                                  className="px-2 py-1 rounded text-[11px] font-bold border transition-colors disabled:opacity-40"
                                  style={{ background: "#ECFDF5", borderColor: "#059669", color: "#059669" }}>
                                  ⬜ Aplicar N/A
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {!!proposta.indecisas.length && (
                <div>
                  <p className="text-[10px] uppercase font-bold text-[var(--text-muted)]">
                    Sem dado para decidir ({proposta.indecisas.length})
                  </p>
                  {proposta.indecisas.map((i) => (
                    <p key={i.regraId} className="text-[10px] text-[var(--text-secondary)]">
                      • {i.nome} — {i.camposFaltando.join(", ") || "—"}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Contra-conferência recolhida */}
          {ccRelatorio && !ccPainel && (
            <button onClick={() => { setCcPainel(true); setAbaAtual(null); }}
              className="w-full mb-4 flex items-center justify-between gap-3 rounded-lg border border-[#7C3AED] bg-[#F5F3FF] px-4 py-2 text-left hover:bg-[#EDE9FE] transition-colors">
              <span className="text-sm font-bold text-[#6D28D9]">
                🔍 Contra-conferência ({ccRelatorio.ia}) — {ccRelatorio.achados.length} achado(s) ·{" "}
                {ccRelatorio.achados.filter((a) => !ccDecisoes[a.item]).length} sem decisão
              </span>
              <span className="text-xs font-semibold text-[#6D28D9]">▼ Ver achados</span>
            </button>
          )}

          {/* Contra-conferência — achados de uma IA de fora, decididos um a um */}
          {ccRelatorio && ccPainel && (
            <div className="border border-[#7C3AED] rounded-lg p-4 mb-4 bg-[var(--bg-card)]">
              <div className="flex items-start justify-between gap-3 flex-wrap mb-1">
                <p className="text-sm font-bold">🔍 Contra-conferência — {ccRelatorio.ia}</p>
                <div className="flex gap-3">
                  <button onClick={() => { setCcRelatorio(null); setCcDecisoes({}); }}
                    className="text-[11px] font-semibold text-[var(--text-muted)] hover:underline">descartar</button>
                  <button onClick={() => setCcPainel(false)}
                    className="text-[11px] font-semibold text-[#6D28D9] hover:underline">▲ esconder</button>
                </div>
              </div>
              <p className="text-[11px] text-[var(--text-muted)] mb-3">
                Auditoria feita por uma IA <b>de fora</b>, com os documentos da pasta na mão.
                É opinião, não veredito — <b>nada foi marcado</b>. Aceite só o que a evidência convencer.
              </p>

              {!ccRelatorio.achados.length && (
                <p className="text-xs text-[var(--text-secondary)] mb-3">
                  A IA não contestou nenhum item do checklist.
                </p>
              )}

              <div className="flex flex-col gap-1.5">
                {ccRelatorio.achados.map((a) => {
                  const decisao = ccDecisoes[a.item];
                  const cor = a.gravidade === "GRAVE" ? "#DC2626"
                    : a.gravidade === "MEDIO" ? "#EA580C" : "#64748B";
                  return (
                    <div key={a.item}
                      className="border rounded-lg px-3 py-2"
                      style={{
                        borderColor: decisao === "aceito" ? "#16A34A"
                          : decisao === "recusado" ? "#94A3B8" : "var(--border)",
                        opacity: decisao ? 0.65 : 1,
                      }}>
                      <div className="flex items-start gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide text-white"
                              style={{ background: cor }}>
                              {a.gravidade}
                            </span>
                            <span className="font-mono text-[11px] font-bold">{a.item}</span>
                            <span className="text-[11px] text-[var(--text-secondary)]">
                              {ESTILO[a.statusAtual as Status]?.rotulo ?? "Em branco"}
                              {" → "}
                              {a.aplicavel ? ESTILO[a.euDigo as Status].rotulo : "não verificável"}
                            </span>
                            {decisao === "aceito" && (
                              <span className="text-[10px] font-bold" style={{ color: "#16A34A" }}>✓ aceito</span>
                            )}
                            {decisao === "recusado" && (
                              <span className="text-[10px] font-bold" style={{ color: "#64748B" }}>✗ recusado</span>
                            )}
                          </div>
                          <p className="text-[11px] mt-1">{a.textoItem}</p>
                          <p className="text-[10px] text-[var(--text-muted)] mt-0.5">↳ {a.evidencia}</p>
                          {a.problema && (
                            <p className="text-[10px] font-semibold mt-0.5" style={{ color: "#EA580C" }}>
                              ⚠ {a.problema}
                            </p>
                          )}
                        </div>
                        {!decisao && (
                          <div className="flex gap-1 shrink-0">
                            {a.aplicavel && !a.problema?.startsWith("a resposta proposta") && (
                              <button onClick={() => void aceitarAchado(a)}
                                className="px-2 py-1 rounded text-[10px] font-bold border"
                                style={{ borderColor: "#16A34A", color: "#16A34A" }}>
                                Aceitar
                              </button>
                            )}
                            <button onClick={() => recusarAchado(a)}
                              className="px-2 py-1 rounded text-[10px] font-bold border border-[var(--border)] text-[var(--text-muted)]">
                              {a.aplicavel ? "Recusar" : "Ciente"}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {!!ccRelatorio.errosFicha.length && (
                <div className="mt-3">
                  <p className="text-[10px] uppercase font-bold text-[var(--text-muted)] mb-1">
                    Erros apontados na ficha do LIP ({ccRelatorio.errosFicha.length}) — corrija no LIP, não aqui
                  </p>
                  {ccRelatorio.errosFicha.map((e, i) => (
                    <p key={i} className="text-[10px] text-[var(--text-secondary)]">
                      • <b>{e.campo}</b>: consta &quot;{e.sistemaAnotou}&quot; · correto seria &quot;{e.correto}&quot; — {e.evidencia}
                    </p>
                  ))}
                </div>
              )}

              {!!ccRelatorio.faltaNaPasta.length && (
                <div className="mt-3">
                  <p className="text-[10px] uppercase font-bold text-[var(--text-muted)] mb-1">
                    Falta na pasta ({ccRelatorio.faltaNaPasta.length})
                  </p>
                  {ccRelatorio.faltaNaPasta.map((f, i) => (
                    <p key={i} className="text-[10px] text-[var(--text-secondary)]">• {f}</p>
                  ))}
                </div>
              )}

              {!!ccRelatorio.descartados.length && (
                <div className="mt-3">
                  <p className="text-[10px] uppercase font-bold mb-1" style={{ color: "#EA580C" }}>
                    Descartados na importação ({ccRelatorio.descartados.length})
                  </p>
                  {ccRelatorio.descartados.map((d, i) => (
                    <p key={i} className="text-[10px] text-[var(--text-secondary)]">• {d.item}: {d.motivo}</p>
                  ))}
                </div>
              )}

              {!!ccRelatorio.confianca && (
                <p className="text-[10px] text-[var(--text-muted)] italic mt-3">
                  Grau de confiança declarado pela IA: {ccRelatorio.confianca}
                </p>
              )}
            </div>
          )}

          {/* LISTA aberta por um número clicável do painel — some ao entrar num grupo ou fechar */}
          {abaAtual === null && listaFiltrada && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <button onClick={() => setListaFiltrada(null)}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-bold bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] shadow-sm transition-colors">
                  <span aria-hidden>←</span> Índice
                </button>
                <span className="font-bold">{listaFiltrada.titulo} — {listaFiltrada.itens.length} item(ns)</span>
              </div>
              {!listaFiltrada.itens.length ? (
                <p className="text-sm text-[var(--text-muted)]">Nenhum item aqui.</p>
              ) : (
                <div className="border border-[var(--border)] rounded-lg overflow-hidden bg-[var(--bg-card)]">
                  {listaFiltrada.itens.map((it) => {
                    const origem = origemDoItem(fontes[it.id]);
                    return (
                      <button key={it.id} onClick={() => irParaItem(it)}
                        className="w-full text-left border-t border-[var(--border)] first:border-t-0 px-3 py-2 flex items-start gap-3 hover:bg-[var(--bg-card-hover)] transition-colors">
                        <div className="flex-1 min-w-0">
                          <p className="text-[10px] text-[var(--text-muted)] font-semibold uppercase tracking-wide">
                            <span className="font-mono">
                              {numeroDoItem.get(it.id)?.item ?? "?"}.{numeroDoItem.get(it.id)?.sub ?? "?"}
                            </span>
                            {" — "}{it.grupo}
                          </p>
                          <p className="text-xs whitespace-pre-wrap">{it.texto}</p>
                        </div>
                        {origem && (
                          <span title={origem.rotulo} className="text-sm shrink-0">{origem.icone}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ÍNDICE */}
          {abaAtual === null && !listaFiltrada && (
            <>
              {/* FILTRO DE UNIDADE TERRITORIAL — a sigla vai na frente do filtro */}
              <div className="mb-3 rounded-lg border px-3 py-2 flex flex-wrap items-center gap-2"
                style={{ background: "#EFF6FF", borderColor: "#93C5FD" }}>
                <span className="text-xs font-bold uppercase tracking-wide">🗺️ Unidade territorial</span>
                <input value={unidadeTerritorial} onChange={(e) => trocarUnidade(e.target.value)}
                  placeholder="AAB, AOS, AA, ADD, APA..."
                  title="Sigla da unidade territorial do terreno — preenchida sozinha quando a leitura da pasta enxerga o Uso do Solo"
                  className="w-40 bg-white border border-[var(--border)] rounded-md px-2 py-1 text-sm font-bold uppercase tracking-wide focus:outline-none focus:ring-2 focus:ring-[var(--accent)]" />
                <button onClick={() => void aplicarFiltroUnidade()}
                  disabled={!alcanceUnidade.minha || alcanceUnidade.pendentes === 0}
                  className="px-2.5 py-1.5 rounded-md text-[11px] font-bold border transition-colors disabled:opacity-40"
                  style={{ background: "#FFFFFF", borderColor: "#2563EB", color: "#2563EB" }}>
                  ⬜ Aplicar N/A ({alcanceUnidade.pendentes})
                </button>
                <button onClick={() => void desfazerFiltroUnidade()}
                  className="px-2.5 py-1.5 rounded-md text-[11px] font-bold border transition-colors"
                  style={{ background: "#FFFFFF", borderColor: "#DC2626", color: "#DC2626" }}>
                  ↩ Desfazer
                </button>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  {alcanceUnidade.minha
                    ? `${alcanceUnidade.outras.length} item(ns) falam só de outra(s) unidade(s) · ` +
                      `${alcanceUnidade.daMinha} citam ${alcanceUnidade.minha} e ficam` +
                      (alcanceUnidade.excecoes
                        ? ` · ${alcanceUnidade.excecoes} com "exceto ..." ficam para você conferir`
                        : "")
                    : "vazio até a leitura da pasta ler o Uso do Solo — ou digite a sigla à mão"}
                </span>
              </div>
              {/* FILTROS DE TEMA — marcar = o tema não existe neste processo, e o que fala dele sai */}
              <div ref={barraFiltrosRef} className="mb-3 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2 flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wide">🚫 Não se aplica a este processo</span>
                {FILTROS_TEMA.map((f) => {
                  const a = alcanceTemas[f.id] ?? { itens: [], pendentes: 0, aplicado: false };
                  return (
                    <button key={f.id}
                      onClick={() => void (a.aplicado ? desfazerFiltroTema(f) : aplicarFiltroTema(f))}
                      disabled={!a.itens.length}
                      title={a.itens.length
                        ? `${f.explica} — ${a.itens.length} item(ns) do checklist`
                        : "o checklist não tem item sobre este tema"}
                      className="px-2.5 py-1.5 rounded-md text-[11px] font-bold border transition-colors disabled:opacity-40"
                      style={a.aplicado
                        ? { background: "#EFF6FF", borderColor: "#2563EB", color: "#2563EB" }
                        : { background: "#FFFFFF", borderColor: "var(--border)", color: "var(--text-secondary)" }}>
                      {a.aplicado ? "✓ " : "☐ "}{f.rotulo} ({a.itens.length})
                    </button>
                  );
                })}
                <span className="text-[11px] text-[var(--text-muted)]">
                  marcado = azul (Não se Aplica) · a leitura da pasta marca sozinha o que enxergar
                </span>
              </div>

              {/* ── EIT · EIV · CARGA E DESCARGA ────────────────────────────────────────────
                  Os três se decidem por CONTA, não por desenho. O LIP dá CNAE, área da atividade
                  e vagas; depósito/produção, pátio desenhado, capacidade de reunião e alunos por
                  turno o LIP não tem — entram aqui e ficam guardados por processo no navegador.
                  Sem estes campos na tela o motor rodava só com metade dos números e todo gatilho
                  que dependesse deles ficava "sem dado" para sempre. Recolhido por padrão. */}
              <details className="mb-3 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2">
                <summary className="cursor-pointer text-xs font-bold uppercase tracking-wide flex flex-wrap items-center gap-2">
                  🧮 EIT · EIV · Carga e descarga
                  {([["EIT", eit.veredito], ["EIV", eiv.veredito], ["CARGA", carga.veredito]] as const).map(([r, v]) => (
                    <span key={r} className="px-2 py-0.5 rounded text-[10px] font-bold border"
                      style={v === "exigido"
                        ? { background: "#FEF2F2", borderColor: "#DC2626", color: "#DC2626" }
                        : v === "dispensado"
                          ? { background: "#EFF6FF", borderColor: "#2563EB", color: "#2563EB" }
                          : { background: "var(--bg-secondary)", borderColor: "var(--border)", color: "var(--text-muted)" }}>
                      {r}: {v === "sem_dado" ? "sem dado" : v}
                    </span>
                  ))}
                  <span className="text-[10px] font-normal normal-case text-[var(--text-muted)]">
                    (clique para abrir e informar o que o LIP não tem)
                  </span>
                </summary>

                <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {([
                    ["areaDepositoProducao", "Área de depósito/produção (m²)", "somatória — Lei 10.845, art. 16"],
                    ["areaAdministrativa", "Área administrativa (m²)", "0 se não houver"],
                    ["areaPatioProjetada", "Pátio de carga desenhado (m²)", "o que está na prancha"],
                    ["capacidadeReuniao", "Capacidade de reunião (pessoas)", "templo, salão, auditório"],
                    ["alunosPorTurno", "Alunos por turno", "ensino"],
                  ] as const).map(([chave, rotulo, dica]) => (
                    <label key={chave} className="flex flex-col gap-0.5">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">{rotulo}</span>
                      <input value={manuais[chave]} inputMode="decimal"
                        onChange={(e) => trocarManual({ [chave]: e.target.value } as Partial<typeof manuais>)}
                        placeholder={dica}
                        className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-md px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-[var(--accent)]" />
                    </label>
                  ))}
                  <label className="flex items-center gap-2 self-end pb-1">
                    <input type="checkbox" checked={manuais.atividadeAnexoI}
                      onChange={(e) => trocarManual({ atividadeAnexoI: e.target.checked })} />
                    <span className="text-[11px] text-[var(--text-secondary)]">
                      Atividade <b>exige carga e descarga</b> na tabela da IN Conjunta 3/2026 (Anexo I da Lei 10.845): conta pela área ocupada menos a administrativa
                    </span>
                  </label>
                </div>

                <div className="mt-2 flex flex-col gap-1 text-[11px] text-[var(--text-secondary)]">
                  <p><b>EIT</b> — {eit.porQue || "sem gatilho avaliado"}</p>
                  <p><b>EIV</b> — {eiv.porQue || "sem gatilho avaliado"}</p>
                  <p>
                    <b>Carga e descarga</b> — {carga.porQue}
                    {carga.minimo !== null && carga.atende !== null && (
                      <span style={{ color: carga.atende ? "#059669" : "#DC2626", fontWeight: 700 }}>
                        {" "}· pátio desenhado {carga.atende ? "ATENDE" : "NÃO ATENDE"} o mínimo de {fmt(carga.minimo)} m²
                      </span>
                    )}
                  </p>
                  {!lipEstudos && (
                    <p className="text-[var(--text-muted)] italic">
                      Os números do LIP ainda não chegaram — CNAE, área da atividade e vagas saem de lá.
                    </p>
                  )}
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button onClick={() => void aplicarCargaNoChecklist()}
                    disabled={!itensCarga.length || carga.veredito === "sem_dado"}
                    title="Dispensado retira os itens de carga e descarga da análise; exigido escreve a conta na observação de cada um"
                    className="px-2.5 py-1.5 rounded-md text-[11px] font-bold border transition-colors disabled:opacity-40"
                    style={{ background: "#FFFFFF", borderColor: "#2563EB", color: "#2563EB" }}>
                    📝 Levar a conta de carga e descarga para os {itensCarga.length} item(ns)
                  </button>
                  <span className="text-[10px] text-[var(--text-muted)]">
                    EIT e EIV já se aplicam sozinhos ao abrir a tela — nada aqui marca item sem você mandar.
                  </span>
                </div>
              </details>

              <div className="flex gap-2 flex-wrap mb-3">
                <input value={busca} onChange={(e) => setBusca(e.target.value)}
                  placeholder="Procurar no checklist — ex.: recuo, acessibilidade, calçada"
                  className="flex-1 min-w-[260px] bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]" />
                {busca && (
                  <button onClick={() => setBusca("")}
                    className="bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] px-3 py-2 rounded-lg text-sm">
                    Limpar
                  </button>
                )}
                <button onClick={() => setOcultarResolvidos((v) => !v)} disabled={!gruposResolvidos}
                  title="Some com os grupos fechados sem erro — tudo conforme ou tudo não se aplica"
                  className="px-3 py-2 rounded-lg text-sm font-semibold border transition-colors disabled:opacity-40"
                  style={{
                    background: ocultarResolvidos ? "#16A34A" : "var(--bg-secondary)",
                    borderColor: ocultarResolvidos ? "#16A34A" : "var(--border)",
                    color: ocultarResolvidos ? "#fff" : "var(--text-secondary)",
                  }}>
                  {ocultarResolvidos ? `👁️ Mostrar todos (${gruposResolvidos} ocultos)` : `🙈 Ocultar resolvidos (${gruposResolvidos})`}
                </button>
              </div>
              <p className="text-xs text-[var(--text-muted)] font-semibold uppercase tracking-wide mb-1.5">
                Itens do checklist — {gruposFiltrados.length} de {grupos.length} grupos
                {" · "}{itensChecklist.length - totais.pendente} de {itensChecklist.length} subitens marcados
              </p>
              {/* Legenda das cores do box: o que está marcado dentro do grupo, sem precisar abrir. */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-muted)] mb-3">
                {([
                  ["verde", "tudo conforme"],
                  ["vermelho", "algum item não conforme"],
                  ["azul", "tudo não se aplica"],
                  ["neutro", "falta responder"],
                ] as [EstadoGrupo, string][]).map(([e, txt]) => (
                  <span key={e} className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-sm border inline-block"
                      style={{ background: ESTADO_GRUPO[e].bg, borderColor: ESTADO_GRUPO[e].borda }} />
                    {txt}
                  </span>
                ))}
              </div>
              <div className="flex flex-col gap-1.5">
                {gruposFiltrados.map((grupo) => {
                  const st = stats[grupo];
                  const estado: EstadoGrupo = st?.estado ?? "neutro";
                  const cor = ESTADO_GRUPO[estado];
                  const completo = !!st && st.total > 0 && st.respondidos === st.total;
                  return (
                    <div key={grupo}
                      title={cor.rotulo ? `${grupo} — ${cor.rotulo}` : grupo}
                      className="flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-lg border transition-colors"
                      style={{ background: cor.bg, borderColor: cor.borda }}>
                      <button onClick={() => { void salvar(true); setAbaAtual(grupo); }}
                        className="flex items-center gap-3 flex-1 min-w-0 text-left px-2 py-1 rounded-md hover:bg-black/5 transition-colors">
                        <span className="text-[10px] text-[var(--text-muted)] font-mono w-[62px] shrink-0 uppercase tracking-wide">
                          ÍTEM {grupos.indexOf(grupo) + 1}
                        </span>
                        <span className="flex-1 text-sm font-medium truncate">{grupo}</span>
                      </button>
                      {/* Marcação do grupo inteiro sem abrir — os mesmos três status de dentro. */}
                      <div className="flex items-center gap-1 shrink-0">
                        {STATUS.map((sg) => {
                          const ativo =
                            (sg === "conforme" && estado === "verde") ||
                            (sg === "nao_conforme" && estado === "vermelho") ||
                            (sg === "nao_aplica" && estado === "azul");
                          return (
                            <button key={sg} onClick={() => marcarGrupo(grupo, sg, true)}
                              title={`${grupo}: todos ${ESTILO[sg].rotulo}`}
                              aria-label={`${grupo}: marcar todos como ${ESTILO[sg].rotulo}`}
                              className="w-7 h-7 rounded-md border text-xs flex items-center justify-center transition-colors hover:brightness-95"
                              style={{
                                background: ativo ? ESTILO[sg].bg : "#FFFFFF",
                                borderColor: ativo ? ESTILO[sg].texto : "var(--border)",
                                opacity: ativo ? 1 : 0.75,
                              }}>
                              {ESTILO[sg].icone}
                            </button>
                          );
                        })}
                        <button onClick={() => marcarGrupo(grupo, null, true)}
                          title={`${grupo}: limpar todas as marcações`}
                          aria-label={`${grupo}: limpar todas as marcações`}
                          className="w-7 h-7 rounded-md border border-[var(--border)] bg-white text-xs flex items-center justify-center opacity-75 transition-colors hover:brightness-95">
                          🧹
                        </button>
                      </div>
                      <span className={`text-xs shrink-0 w-12 text-right ${completo ? "text-[#059669]" : "text-[var(--text-muted)]"}`}>
                        {st?.respondidos ?? 0}/{st?.total ?? 0}
                      </span>
                    </div>
                  );
                })}
                <button onClick={() => setAbaAtual(ABA_OBS)}
                  className="flex items-center gap-3 text-left px-4 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] hover:border-[var(--accent)] transition-colors">
                  <span className="text-[10px] text-[var(--text-muted)] font-mono w-[62px] shrink-0 uppercase tracking-wide">ÍTEM {grupos.length + 1}</span>
                  <span className="flex-1 text-sm font-medium">📝 OBS</span>
                </button>
              </div>
            </>
          )}

          {/* ABA OBS */}
          {abaAtual === ABA_OBS && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <button onClick={() => setAbaAtual(null)}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-bold bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] shadow-sm transition-colors">
                  <span aria-hidden>←</span> Índice
                </button>
                <span className="font-bold">📝 OBS</span>
              </div>
              <textarea value={observacoes}
                onChange={(e) => { aplicarEstado({ observacoes: e.target.value }); agendarSalvarObs(); }}
                onBlur={() => { void salvar(true); }}
                rows={22}
                placeholder="Observações do MAC — o pré-preenchimento pelo LIP registra aqui o que marcou e por quê."
                className="w-full bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent)] resize-vertical" />
              <button onClick={() => salvar()}
                className="bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] px-4 py-2 rounded text-sm font-medium w-fit">
                💾 Salvar Observações
              </button>

              {/* Histórico completo da análise */}
              <div className="mt-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)] mb-2">
                  🕐 Histórico de alterações — {historico.length} registro(s)
                </p>
                {!historico.length ? (
                  <p className="text-xs text-[var(--text-muted)]">Nenhuma alteração registrada ainda.</p>
                ) : (
                  <div className="border border-[var(--border)] rounded-lg overflow-hidden max-h-[420px] overflow-y-auto">
                    {historico.map((h: any, i: number) => (
                      <div key={h.id ?? i}
                        className="border-t border-[var(--border)] first:border-t-0 px-3 py-1.5 text-[11px] flex items-start gap-2">
                        <span className="text-[var(--text-muted)] shrink-0 w-[110px]">
                          {h.criado_em ? new Date(h.criado_em).toLocaleString("pt-BR") : "—"}
                        </span>
                        <span className="shrink-0 w-[150px] truncate text-[var(--text-secondary)]" title={h.aba ?? ""}>
                          {h.aba ?? "—"}
                        </span>
                        <span className="flex-1 min-w-0 truncate text-[var(--text-secondary)]" title={h.item_texto ?? ""}>
                          {h.item_texto ?? "—"}
                        </span>
                        <span className="shrink-0 font-semibold"
                          style={{ color: ESTILO[h.status_novo as Status]?.texto ?? "var(--text-muted)" }}>
                          {h.status_anterior ? `${h.status_anterior} → ` : ""}
                          {ESTILO[h.status_novo as Status]?.rotulo ?? h.status_novo}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ITENS DE UM GRUPO */}
          {abaAtual !== null && abaAtual !== ABA_OBS && (
            <>
              <div className="flex items-center gap-3 mb-2 flex-wrap">
                <button onClick={() => { void salvar(true); setAbaAtual(null); }}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-bold bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] shadow-sm transition-colors">
                  <span aria-hidden>←</span> Índice
                </button>
                <span className="font-bold truncate">
                  <span className="text-[var(--text-muted)] font-mono text-xs mr-2">
                    ÍTEM {grupos.indexOf(abaAtual) + 1}
                  </span>
                  {abaAtual}
                </span>
              </div>
              <div className="flex flex-wrap gap-2 pb-2">
                {STATUS.map((s) => (
                  <button key={s} onClick={() => marcarGrupo(abaAtual, s)}
                    className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border transition-colors hover:text-white"
                    style={{ background: ESTILO[s].bg, borderColor: ESTILO[s].borda, color: ESTILO[s].texto }}>
                    {ESTILO[s].icone} Todos {ESTILO[s].rotulo}
                  </button>
                ))}
                <button onClick={() => marcarGrupo(abaAtual, null)}
                  className="flex items-center gap-1.5 bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] border border-[var(--border)] text-[var(--text-secondary)] text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors">
                  🧹 Limpar Aba
                </button>
                <button onClick={limparTodasAbas}
                  className="flex items-center gap-1.5 bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] border border-[var(--border)] text-[var(--text-secondary)] text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors">
                  🧹 Limpar Todas as Abas
                </button>
                <span className="text-base font-bold text-[#DC2626] self-center">
                  {stats[abaAtual]?.respondidos ?? 0}/{stats[abaAtual]?.total ?? 0} respondidos
                </span>
              </div>

              <div className="border border-[var(--border)] rounded-lg overflow-hidden bg-[var(--bg-card)]">
                {itensDaAba.map((it, iSub) => {
                  const origem = origemDoItem(fontes[it.id]);
                  return (
                  <div key={it.id} id={`item-${it.id}`}
                    className="border-t border-[var(--border)] first:border-t-0 px-3 py-2 flex flex-col gap-1.5 scroll-mt-4">
                    <div className="flex items-start gap-3">
                      <div className="flex-1 min-w-0">
                        {/* Numeração do sub item dentro do ÍTEM aberto — o analista cita o item pelo
                          * número na hora de conversar sobre o processo. */}
                        <p className="text-[10px] text-[var(--text-muted)] font-mono uppercase tracking-wide mb-0.5 flex items-center gap-1.5">
                          <span>{grupos.indexOf(abaAtual) + 1}.{iSub + 1}</span>
                          {podeClassificar && (
                            <button type="button" onClick={() => { setBuscaClassificar(""); setItemClassificando(it); }}
                              title="A qual filtro este item pertence? (só administrador)"
                              className="w-5 h-5 rounded border border-[var(--border-strong)] bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[#0369A1] flex items-center justify-center normal-case">
                              <IconeFunil tamanho={11} />
                            </button>
                          )}
                          {(() => {
                            const fi = filtroDoItem(it);
                            return fi ? (
                              <span title={fi.manual ? "Classificado por você" : "Pela regra automática do filtro"}
                                className={`normal-case font-sans text-[10px] rounded px-1.5 py-px border ${fi.manual ? "border-[#0EA5E9] text-[#0369A1] bg-[#F0F9FF] font-bold" : "border-[var(--border)] text-[var(--text-muted)]"}`}>
                                {fi.rotulo}{fi.manual ? " ✓" : ""}
                              </span>
                            ) : null;
                          })()}
                        </p>
                        <p className="text-xs whitespace-pre-wrap">{destacarBusca(it.texto, busca)}</p>
                        {origem && (
                          <p title={origem.rotulo} className="text-[10px] text-[var(--text-muted)] mt-0.5">
                            {origem.icone} {origem.rotulo}
                          </p>
                        )}
                      </div>
                      <div className="flex gap-1 shrink-0">
                        {STATUS.map((s) => (
                          <button key={s} onClick={() => marcar(it.id, s)} title={ESTILO[s].rotulo}
                            className="w-8 h-8 rounded border text-sm font-bold transition-colors"
                            style={marcas[it.id] === s
                              ? { background: ESTILO[s].borda, borderColor: ESTILO[s].borda, color: "white" }
                              : { background: ESTILO[s].bg, borderColor: ESTILO[s].borda, color: ESTILO[s].texto, opacity: 0.45 }}>
                            {ESTILO[s].icone}
                          </button>
                        ))}
                      </div>
                    </div>
                    <textarea
                      value={observacoesPorItem[it.id] ?? ""}
                      onChange={(e) => {
                        aplicarEstado({
                          observacoesPorItem: { ...estadoRef.current.observacoesPorItem, [it.id]: e.target.value },
                        });
                        agendarSalvarObs();
                      }}
                      /* Sair do campo grava na hora: a observação do item era a ÚNICA coisa da
                       * tela que só ia para o banco se o analista lembrasse de clicar em Salvar
                       * ou navegasse por dentro do MAC — fechar a aba perdia o que ele escreveu. */
                      onBlur={() => { void salvar(true); }}
                      placeholder="📝 Observação deste item — ex.: valores a informar, ressalvas..."
                      rows={1}
                      className="w-full bg-[var(--bg-secondary)] border border-[var(--border)] rounded-md px-2 py-1 text-[11px] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)] resize-y"
                    />

                    {/* Vínculo com lei/artigo do BIP — do item do checklist (modelo), vale pra
                      * qualquer processo que use este mesmo checklist. */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(vinculosBip[it.id] ?? []).map((v) => (
                        <span key={v.id}
                          className="flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded border"
                          style={{ background: "#EFF6FF", borderColor: "#93C5FD", color: "#1D4ED8" }}
                          title={v.lei || undefined}>
                          ⚖️ {v.referencia || "sem referência"}{v.lei ? ` — ${v.lei}` : ""}
                          <button onClick={() => desvincularBip(it.id, v.id)} title="Desvincular"
                            className="text-[#1D4ED8] hover:text-red-600 font-bold leading-none">×</button>
                        </span>
                      ))}
                      <button onClick={() => abrirBuscaBip(it.id)}
                        className="text-[10px] px-1.5 py-0.5 rounded border border-dashed border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--accent)]">
                        + vincular lei/artigo
                      </button>
                    </div>

                    {buscaBipAberta === it.id && (
                      <div className="border border-[var(--border)] rounded-md bg-[var(--bg-card)] p-2 flex flex-col gap-1.5">
                        <input autoFocus value={buscaBipQuery} onChange={(e) => setBuscaBipQuery(e.target.value)}
                          placeholder="Buscar por número de artigo, lei ou palavra (ex.: Art. 90, NBR 9050)..."
                          className="w-full bg-[var(--bg-secondary)] border border-[var(--border)] rounded px-2 py-1 text-[11px] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]" />
                        {buscaBipCarregando && <p className="text-[10px] text-[var(--text-muted)]">Buscando…</p>}
                        {!buscaBipCarregando && buscaBipQuery.trim().length >= 2 && buscaBipResultados.length === 0 && (
                          <p className="text-[10px] text-[var(--text-muted)]">Nada encontrado no BIP.</p>
                        )}
                        {buscaBipResultados.map((r) => (
                          <button key={r.id} onClick={() => vincularBip(it.id, r.id, r.referencia, r.lei)}
                            className="text-left px-2 py-1 rounded hover:bg-[var(--bg-card-hover)] border border-transparent hover:border-[var(--border)]">
                            <p className="text-[10px] font-mono font-semibold text-[#1D4ED8]">{r.referencia}</p>
                            {r.lei && <p className="text-[10px] text-[var(--text-muted)]">{r.lei}</p>}
                            <p className="text-[10px] text-[var(--text-secondary)]">{r.trecho}</p>
                          </button>
                        ))}
                        <button onClick={() => setBuscaBipAberta(null)}
                          className="self-start text-[10px] text-[var(--text-muted)] hover:text-[var(--text-primary)]">
                          Fechar
                        </button>
                      </div>
                    )}
                  </div>
                  );
                })}
              </div>

              {/* Navegação entre grupos */}
              <div className="flex justify-between mt-3">
                <button
                  onClick={() => { const i = grupos.indexOf(abaAtual); if (i > 0) { void salvar(true); setAbaAtual(grupos[i - 1]); } }}
                  disabled={grupos.indexOf(abaAtual) === 0}
                  className="px-3 py-1.5 rounded text-sm bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:bg-[var(--bg-card-hover)] disabled:opacity-40">
                  ← Anterior
                </button>
                <button
                  onClick={() => { const i = grupos.indexOf(abaAtual); if (i < grupos.length - 1) { void salvar(true); setAbaAtual(grupos[i + 1]); } }}
                  disabled={grupos.indexOf(abaAtual) === grupos.length - 1}
                  className="px-3 py-1.5 rounded text-sm bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:bg-[var(--bg-card-hover)] disabled:opacity-40">
                  Próximo →
                </button>
              </div>

              {/* Histórico de alterações — mesma tabela mac_historico do Slot 1 */}
              <div className="mt-6">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)] mb-2">
                  🕐 Histórico de alterações
                </p>
                {(() => {
                  const idsDaAba = new Set(itensDaAba.map((i) => i.id));
                  const doGrupo = historico.filter((h: any) => idsDaAba.has(h.checklist_item_id));
                  if (!doGrupo.length) {
                    return <p className="text-xs text-[var(--text-muted)]">Nenhuma alteração registrada ainda.</p>;
                  }
                  return (
                    <div className="flex flex-col gap-1">
                      {doGrupo.slice(0, 40).map((h: any, i: number) => (
                        <div key={h.id ?? i} className="text-[11px] text-[var(--text-secondary)] border-l-2 border-[var(--border)] pl-2">
                          <span className="text-[var(--text-muted)]">
                            {h.criado_em ? new Date(h.criado_em).toLocaleString("pt-BR") : ""}
                          </span>{" "}
                          {h.analista_nome && <span className="font-semibold">{h.analista_nome}</span>}{" "}
                          <span>{h.status_anterior ?? "sem resposta"} → <b>{h.status_novo}</b></span>
                          {h.item_texto && (
                            <p className="text-[10px] text-[var(--text-muted)] truncate">{h.item_texto}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            </>
          )}
        </div>

        {/* ─── Coluna de AÇÕES ─────────────────────────────────────── */}
        <aside className="w-56 shrink-0 flex flex-col gap-2">
          <p className="text-xs text-[var(--text-muted)] font-semibold uppercase tracking-wide">Ações</p>

          {/* Análises 1-5 — mesma regra do Slot 1/2 (reproduzida por leitura, não
              compartilhada): a N só libera quando a N-1 tem despacho/parecer
              emitido, não pela mera existência da linha. Uma análise pode
              existir em branco (clique errado no botão, como aconteceu no
              Slot 1 em 26/08/2026) sem que nada tenha sido de fato emitido. */}
          {puladas.some((x) => !x.fixada) && <p className="text-[11px] text-amber-600">⏭️ Análise pulada: ao sair do MAC a marca fica fixa, sem volta.</p>}
          {erroPulo && <p className="text-[11px] text-red-500">{erroPulo}</p>}
          {modalPulo !== null && (
            <ModalPularAnalise numero={modalPulo} atual={puladas.find((x) => x.numero === modalPulo)} salvando={salvandoPulo}
              onSalvar={(d) => pularAnalise(modalPulo, d)} onDesfazer={() => desfazerPulo(modalPulo)} onFechar={() => setModalPulo(null)}
              onExpirar={() => { const p = puladas.find((x) => x.numero === modalPulo); if (p && !p.data && !p.fixada) void desfazerPulo(modalPulo); setModalPulo(null); }} />
          )}
          {Array.from({ length: Math.max(limiteAnalises, ...analises.map((a) => Number(a.numero_analise) || 0)) }, (_, i) => i + 1).map((n) => {
            const existente = analises.find((a) => a.numero_analise === n);
            const jaEmitida = !!(existente?.numero_despacho || existente?.numero_parecer);
            const anterior = analises.find((a) => a.numero_analise === n - 1);
            const anteriorEmitida = !!(anterior?.numero_despacho || anterior?.numero_parecer);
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
                  title={existente ? `Abrir Análise ${n}` : liberada ? `Iniciar Análise ${n} (copia a anterior)` : `Conclua a Análise ${n - 1} primeiro`}
                  className={`flex-1 py-2 rounded-lg text-sm font-bold border transition-colors ${
                    ativa ? "bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]"
                      : jaEmitida ? "bg-[var(--success-bg)] text-[var(--text-primary)] border-[var(--border-strong)]"
                        : existente || liberada ? "bg-[var(--bg-secondary)] text-[var(--text-primary)] border-[var(--border-strong)] hover:bg-[var(--bg-card-hover)]"
                          : "bg-[var(--bg-secondary)] text-[var(--text-muted)] border-dashed border-[var(--border)] cursor-not-allowed opacity-50"}`}>
                  {pulada ? "⏭️" : jaEmitida ? "✅" : "📋"} Análise {n}{pulada ? ` (pulada${fixa ? " · fixa" : ""})` : ""}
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
                {/* Copiar a anterior — só a partir da 2ª. A Análise 1 não tem de onde copiar. */}
                {existente && n >= 2 && analises.some((a) => a.numero_analise === n - 1) && (
                  <button onClick={() => setModalCopiarAnalise(n)} title={`Copiar Análise ${n - 1} para a Análise ${n}`}
                    className="px-2 rounded-lg text-xs border border-[var(--border-strong)] text-[var(--text-secondary)] hover:bg-[var(--bg-card-hover)] transition-colors">
                    📄
                  </button>
                )}
                {existente && (
                  <button onClick={() => setModalZerarAnalise(n)} title={`Zerar Análise ${n}`}
                    className="px-2 rounded-lg text-xs border border-[var(--error)] text-[var(--error)] hover:bg-[var(--error)] hover:text-white transition-colors">
                    🗑️
                  </button>
                )}
              </div>
            );
          })}

          <button onClick={() => void abrirViaLogradouro()}
            className="w-full py-2 rounded-lg text-sm font-bold border bg-[var(--bg-secondary)] border-[var(--border-strong)] text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] mt-1">
            🗺️ Via / Logradouro
          </button>
          <button onClick={() => router.push("/admin/filtros-slot5")}
            className="w-full bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] font-bold py-2 rounded-lg text-sm transition-colors"
            title="Criar e editar os filtros que tiram itens da análise">
            🎛️ Gerenciar Filtros
          </button>
          <button onClick={() => router.push(`/manuais/slot5?doc=mac&voltar=${encodeURIComponent(`/analise-aprovacao-projeto/${codigo}`)}&rotulo=${encodeURIComponent("Voltar ao MAC")}`)}
            className="w-full bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] font-bold py-2 rounded-lg text-sm transition-colors"
            title="Manual de referência do MAC — Slot 5 (leitura na tela)">
            📗 Manual do MAC
          </button>

          <button
            onClick={() => {
              if (proposta) { setPainelFiltros(true); setAbaAtual(null); notificar("Filtros abertos."); }
              else void preencherDoLip();
            }}
            disabled={lendoLip}
            className="w-full bg-[#EFF6FF] hover:bg-[#2563EB] hover:text-white disabled:opacity-50 border border-[#2563EB] text-[#2563EB] font-bold py-2.5 rounded-lg text-sm transition-colors"
            title="Mostra os filtros de aplicabilidade lidos do LIP e dos documentos da pasta">
            {lendoLip ? "⏳ Lendo…" : proposta ? "🎛️ Ver filtros" : "📁 PREENCHER DO LIP"}
          </button>
          {proposta && (
            <button onClick={preencherDoLip} disabled={lendoLip}
              className="w-full bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] py-1.5 rounded-lg text-xs transition-colors"
              title="Reavalia as condições contra o LIP e os documentos">
              🔄 Reavaliar filtros
            </button>
          )}

          <button type="button" onClick={() => inputPastaRef.current?.click()} disabled={lendoPasta}
            className="w-full bg-[#EFF6FF] hover:bg-[#2563EB] hover:text-white disabled:opacity-50 border border-[#2563EB] text-[#2563EB] font-bold py-2.5 rounded-lg text-sm transition-colors"
            title="Lê a pasta inteira, acha o último projeto/ART/uso/certidão e manda pro Gemini avaliar os itens pendentes">
            {lendoPasta ? "⏳ Lendo pasta…" : "📁 LER PASTA (IA)"}
          </button>
          <input ref={inputPastaRef} type="file" multiple className="hidden"
            /* @ts-expect-error atributos de seleção de pasta não estão no tipo do React */
            webkitdirectory="" directory=""
            onChange={(e) => { const fs = Array.from(e.target.files ?? []); if (fs.length) void lerPastaIA(fs); e.target.value = ""; }} />

          <button onClick={() => setContraGptAberta(true)} disabled={!analise}
            className="w-full bg-[#7C3AED] hover:opacity-90 disabled:opacity-50 text-white font-bold py-2.5 rounded-lg text-sm transition-colors"
            title="Passo a passo: o URBIS prepara o kit, dá cada mensagem pronta e confere as respostas do ChatGPT">
            🤖 Contra-análise com o ChatGPT
          </button>

          {/* Contra-conferência: sai daqui pra uma IA de fora e volta pelo botão de importar. */}
          <button onClick={() => { if (ccPrompt) setCcInstrucoesAberto(true); else void gerarContraConferencia(); }}
            disabled={ccGerando}
            className="w-full bg-[#F5F3FF] hover:bg-[#7C3AED] hover:text-white disabled:opacity-50 border border-[#7C3AED] text-[#6D28D9] font-bold py-2.5 rounded-lg text-sm transition-colors"
            title="Gera o prompt de auditoria para colar no Gemini/ChatGPT junto com os PDFs da pasta">
            {ccGerando ? "⏳ Gerando…" : ccPrompt ? "🔍 Ver contra-conferência" : "🔍 Gerar contra-conferência"}
          </button>
          {ccPrompt && (
            <button onClick={gerarContraConferencia} disabled={ccGerando}
              className="w-full bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] py-1.5 rounded-lg text-xs transition-colors"
              title="Regera o prompt com as marcações mais recentes">
              🔄 Regerar com o estado atual
            </button>
          )}
          <button onClick={() => setCcColarAberto(true)}
            className="w-full bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] py-1.5 rounded-lg text-xs transition-colors"
            title="Cole aqui a resposta da IA para virar proposta de correção">
            📥 Importar relatório da IA
          </button>

          <button onClick={() => salvar()} disabled={salvando}
            className="w-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[var(--accent-fg)] font-bold py-2.5 rounded-lg text-sm transition-colors">
            {salvando ? "Salvando…" : "💾 Salvar"}
          </button>

          <button
            onClick={() => { setBannerAberto(true); window.scrollTo({ top: 0, behavior: "smooth" }); }}
            disabled={naoRespondidos.length === 0}
            className="w-full bg-[#ECFDF5] hover:bg-[#059669] hover:text-white disabled:opacity-50 disabled:cursor-default disabled:hover:bg-[#ECFDF5] disabled:hover:text-[#059669] border border-[#059669] text-[#059669] font-bold py-2.5 rounded-lg text-sm transition-colors"
            title={naoRespondidos.length === 0 ? "Não há itens pendentes" : "Mostra a pilha de itens ainda sem marcação"}>
            {naoRespondidos.length === 0 ? "TODOS ITENS MARCADOS" : `✅ Concluir pendentes (${naoRespondidos.length})`}
          </button>

          {/* ── Documentos do Slot 5 ────────────────────────────────────
              Os botões existem no lugar certo, mas a GERAÇÃO ainda não foi
              construída. Cada slot é independente: quando forem feitos, serão
              rotas próprias do Slot 5 — nunca reuso das do Slot 1. */}
          <p className="text-xs text-[var(--text-muted)] font-semibold uppercase tracking-wide mt-3">
            Documentos
          </p>

          <button onClick={abrirModalDespacho} disabled={emitindoDespacho || !analise}
            title={analise
              ? (analise.numero_despacho
                ? "Gera de novo o mesmo Despacho, com o texto atual da análise"
                : "Gera o Despacho ao Interessado com as não conformidades desta análise")
              : "Salve a análise antes de emitir o despacho"}
            className="w-full bg-[var(--ia-bg)] hover:bg-[var(--ia)] hover:text-white disabled:opacity-50 border border-[var(--ia)] text-[var(--ia)] font-bold py-2.5 rounded-lg text-sm transition-colors flex items-center justify-center gap-2">
            {emitindoDespacho
              ? "⏳ Gerando..."
              : analise?.numero_despacho ? `🔄 Reemitir Despacho nº ${analise.numero_despacho}` : "📄 Gerar Despacho"}
          </button>

          <button onClick={() => void gerarPreviaDespacho()} disabled={gerandoPrevia || !analise}
            title="Baixa o despacho como está na tela. Não consome número, não salva, não confere pendências e não registra nada."
            className="w-full bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] disabled:opacity-50 border border-dashed border-[var(--border-strong)] text-[var(--text-secondary)] font-bold py-2 rounded-lg text-sm transition-colors">
            {gerandoPrevia ? "⏳ Gerando prévia..." : "📝 PRÉVIA DO DESPACHO"}
          </button>

          <button onClick={abrirModalDI} disabled={gerandoDI}
            title="Comunicação interna a outra gerência, com o número da mesma série de despachos"
            className="w-full bg-[#EFF6FF] hover:bg-[#2563EB] hover:text-white disabled:opacity-50 border border-[#2563EB] text-[#2563EB] font-bold py-2.5 rounded-lg text-sm transition-colors">
            {gerandoDI
              ? "⏳ Gerando…"
              : analise?.numero_despacho_interno ? `🔄 Despacho Interno nº ${analise.numero_despacho_interno}` : "📨 Despacho Interno"}
          </button>

          <button onClick={gerarLaudoSlot5Tela} disabled={gerandoLaudo}
            title="Gera o Laudo (Excel) a partir do LIP — não consome número de faixa"
            className="w-full bg-[#ECFDF5] hover:bg-[#059669] hover:text-white disabled:opacity-50 border border-[#059669] text-[#059669] font-bold py-2.5 rounded-lg text-sm transition-colors">
            {gerandoLaudo ? "⏳ Gerando…" : laudoEmitidoEm ? "🔄 Reemitir Laudo (Excel)" : "📑 Gerar Laudo (Excel)"}
          </button>

          {indefPendente && (
            <button onClick={emitirIndeferimento} disabled={emitindoIndef}
              className="w-full bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 border border-[#EA580C] text-white font-bold py-2.5 rounded-lg text-sm">
              {emitindoIndef ? "⏳ Gerando…" : "📄 Baixar Indeferimento"}
            </button>
          )}
          {!indefPendente && indefReimprimir && (
            <button onClick={reimprimirIndeferimento} disabled={emitindoIndef}
              className="w-full bg-[var(--bg-secondary)] hover:bg-[#FFF7ED] disabled:opacity-50 border border-[#EA580C] text-[#EA580C] font-medium py-2 rounded-lg text-sm transition-colors">
              🖨️ Re-imprimir Parecer {indefReimprimir.numeroParecer}
            </button>
          )}
          <button onClick={abrirModalIndeferimento} disabled={salvando}
            title="Indeferimento do processo — consome um número da série de pareceres, só depois do documento pronto"
            className="w-full bg-[#FEF2F2] hover:bg-[#DC2626] hover:text-white disabled:opacity-50 border border-[#DC2626] text-[#DC2626] font-bold py-2.5 rounded-lg text-sm transition-colors">
            ❌ Indeferir
          </button>

          <p className="text-[10px] text-[var(--text-muted)] leading-snug mt-1">
            Tracejado = prévia, não usa número nem registra nada. Cada um é rota própria do Slot 5,
            independente do Slot 1.
          </p>

          {/* URBIS Mobile, Fase E (23/12/2026): só aparece para quem tem a análise pelo celular. */}
          <LiberarCelular key={`${analise?.id}-${analise?.numero_despacho ?? ""}-${analise?.numero_parecer ?? ""}`} codigo={codigo} rota="/api/mac/slot-05/celular" />

          {/* ── Manutenção ─────────────────────────────────────────────
              Exportar/Importar Excel e Gerenciar MAC subiram pro topo,
              junto com Home/Sair/LIP — mesmo padrão do Slot 1. */}
          <p className="text-xs text-[var(--text-muted)] font-semibold uppercase tracking-wide mt-3">
            Manutenção
          </p>
          <button type="button" onClick={() => setConfirmarLimpar(true)}
            className="w-full bg-[var(--error-bg)] hover:bg-[var(--error)] hover:text-white text-[var(--error)] px-3 py-2 rounded-lg text-sm font-medium transition-colors">
            🗑️ Limpar MAC
          </button>
          <button type="button" onClick={toggleMacIncompleto} disabled={salvandoIncompleto}
            className={`w-full px-3 py-2 rounded-lg text-sm font-medium border transition-colors disabled:opacity-50 ${
              macIncompleto
                ? "bg-[#FEF2F2] border-[#DC2626] text-[#DC2626]"
                : "bg-[var(--bg-secondary)] border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--bg-card-hover)]"}`}>
            {macIncompleto ? "🔴 MAC não concluído" : "⚪ Marcar MAC não concluído"}
          </button>
        </aside>
      </div>

      {confirmarLimpar && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--bg-card)] border border-[var(--error)] rounded-xl p-6 w-full max-w-md shadow-2xl">
            <h2 className="text-[var(--error)] font-bold text-lg mb-3">🗑️ Limpar o MAC?</h2>
            <p className="text-[var(--text-secondary)] text-sm mb-2">
              Zera o MAC <b>inteiro</b>: as {itensChecklist.length - totais.pendente} resposta(s), os
              filtros aplicados, as observações e <b>todas as {analises.length} análise(s)</b>. O
              processo volta ao estado de quem nunca abriu o MAC.
            </p>
            <p className="text-[var(--text-muted)] text-xs mb-5">
              As análises saem por exclusão lógica — a linha continua no banco e o histórico guarda
              o que existia, então dá para recuperar. Ainda assim, <b>exporte o Excel antes</b> se
              quiser poder restaurar sem depender disso.
            </p>
            <div className="flex gap-3">
              <button onClick={limparMac}
                className="flex-1 bg-[var(--error)] hover:opacity-90 text-white font-bold py-2 rounded-lg text-sm">
                Limpar mesmo assim
              </button>
              <button onClick={() => setConfirmarLimpar(false)}
                className="flex-1 bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] font-bold py-2 rounded-lg text-sm">
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {modalDI && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl p-6 w-full max-w-lg shadow-2xl">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-[var(--text-primary)] font-bold text-lg">
                {reemitindoDI ? `🔄 Reemitir Despacho Interno nº ${numDI}` : "📨 Despacho Interno"}
              </h2>
              <button onClick={() => setModalDI(false)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] text-xl">✕</button>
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
                  <input value={dataDI} onChange={(e) => setDataDI(e.target.value)}
                    className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs text-[var(--text-muted)] font-semibold uppercase tracking-wide">Destinatário</label>
                <select value={destinoDI} onChange={(e) => setDestinoDI(e.target.value)}
                  className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-indigo-500">
                  <option value="">Selecione...</option>
                  <option value="GERECCO">GERECCO</option>
                  <option value="GERAED">GERAED</option>
                  <option value="GERAGP">GERAGP</option>
                  <option value="DIRAAP">DIRAAP</option>
                  <option value="outro">Outro...</option>
                </select>
                {destinoDI === "outro" && (
                  <input value={destinoCustomDI} onChange={(e) => setDestinoCustomDI(e.target.value)}
                    placeholder="Informe o destinatário"
                    className="mt-2 bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                )}
              </div>
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-[var(--text-muted)] font-semibold uppercase tracking-wide">Conteúdo</label>
                  {padroesDI.length > 0 && (
                    <select value={padraoSelecionadoDI} onChange={(e) => {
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
                <textarea value={corpoDI} onChange={(e) => setCorpoDI(e.target.value)} rows={5}
                  placeholder="Redija o conteúdo do despacho interno..."
                  className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none" />
              </div>
            </div>
            <div className="flex gap-3 mt-6">
              <button onClick={gerarDespachoInterno}
                disabled={gerandoDI || !numDI || !!numDIBloqueio || !destinoDI || !corpoDI}
                className="flex-1 bg-[#EFF6FF] hover:bg-[#2563EB] hover:text-white disabled:opacity-50 border border-[#2563EB] text-[#2563EB] font-bold py-2.5 rounded-lg text-sm transition-colors">
                {gerandoDI ? "⏳ Gerando..." : reemitindoDI ? "🔄 Reemitir e Baixar" : "📨 Gerar e Baixar"}
              </button>
              <button onClick={() => setModalDI(false)}
                className="bg-[var(--bg-secondary)] hover:bg-[var(--border)] text-[var(--text-secondary)] font-bold py-2.5 px-4 rounded-lg text-sm transition-colors">
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {modalDespacho && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--bg-card)] border border-[#2563EB] rounded-xl p-6 w-full max-w-md shadow-2xl">
            <h2 className="text-[#2563EB] font-bold text-lg mb-1">
              {reemitindo ? "🔄 Reemitir Despacho" : "📄 Emitir Despacho"}
            </h2>
            <p className="text-[var(--text-muted)] text-xs mb-4">
              Análise {analise?.numero_analise} · {totais.nao_conforme} não conformidade(s) vão
              para o documento, agrupadas por ítem do checklist.
            </p>

            {reemitindo && (
              <div className="rounded-lg border border-[#2563EB] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-secondary)] mb-4">
                Reemissão da <strong className="text-[var(--text-primary)]">Análise {analise?.numero_analise}</strong>: o
                número não muda e a numeração não avança. O documento sai com o
                checklist <strong className="text-[var(--text-primary)]">como está agora</strong>.
              </div>
            )}

            {numeracaoBloqueio ? (
              <p className="text-[var(--error)] text-sm mb-4">{numeracaoBloqueio}</p>
            ) : (
              <>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  Número do despacho
                </label>
                <input value={numeroDespacho} onChange={(e) => setNumeroDespacho(e.target.value)}
                  placeholder="buscando o próximo da faixa…"
                  className="w-full bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm font-mono mb-1 focus:outline-none focus:ring-2 focus:ring-[#2563EB]" />
                <p className="text-[10px] text-[var(--text-muted)] mb-3">
                  {reemitindo
                    ? "Reaproveitado da 1ª emissão desta análise — não consome número novo."
                    : "Mesma série de numeração dos outros slots. O número só é consumido depois que o documento é gerado."}
                </p>

                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  Data de emissão
                </label>
                <input value={dataDespacho} onChange={(e) => setDataDespacho(e.target.value)}
                  placeholder="dd/mm/aaaa"
                  className="w-full bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm font-mono mb-4 focus:outline-none focus:ring-2 focus:ring-[#2563EB]" />

                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">Usar um padrão (opcional)</label>
                <select value={padraoSelecionadoExterno} onChange={(e) => setPadraoSelecionadoExterno(e.target.value)}
                  className="w-full bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm mb-1 focus:outline-none focus:ring-2 focus:ring-[#2563EB]">
                  <option value="">Nenhum — usar itens do checklist</option>
                  {padroesExterno.map(p => <option key={p.id} value={p.id}>{p.titulo}</option>)}
                </select>
                {padraoSelecionadoExterno && (
                  <p className="text-[10px] text-amber-500 mb-3">⚠ Com um padrão selecionado, os itens não-conformes do checklist NÃO entram no documento — só o texto do padrão.</p>
                )}
              </>
            )}

            <div className="flex gap-3">
              <button onClick={emitirDespacho}
                disabled={emitindoDespacho || !!numeracaoBloqueio || !numeroDespacho.trim()
                  || !/^\d{2}\/\d{2}\/\d{4}$/.test(dataDespacho)}
                className="flex-1 bg-[#2563EB] hover:opacity-90 disabled:opacity-40 text-white font-bold py-2 rounded-lg text-sm">
                {emitindoDespacho ? "Gerando…" : "Gerar e baixar"}
              </button>
              <button onClick={() => setModalDespacho(false)} disabled={emitindoDespacho}
                className="flex-1 bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] font-bold py-2 rounded-lg text-sm">
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {modalIndef && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--bg-card)] border border-red-700 rounded-xl p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <h2 className="text-lg font-bold text-red-400 mb-4">❌ Indeferimento — Aprovação de Projeto</h2>
            <p className="text-xs text-[var(--text-muted)] mb-3">Selecione o(s) motivo(s):</p>
            {MOTIVOS_INDEFERIMENTO_SLOT5.map((motivo) => (
              <label key={motivo} className="flex items-start gap-2 mb-2 cursor-pointer">
                <input type="checkbox" className="mt-1" checked={motivosIndef.includes(motivo)}
                  onChange={(e) => setMotivosIndef((p) => (e.target.checked ? [...p, motivo] : p.filter((m) => m !== motivo)))} />
                <span className="text-sm text-[var(--text-secondary)]">{motivo}</span>
              </label>
            ))}
            <textarea value={obsIndef} onChange={(e) => setObsIndef(e.target.value)}
              placeholder="Observações adicionais (opcional)..."
              className="w-full mt-3 bg-[var(--bg-secondary)] border border-[var(--border-strong)] rounded p-2 text-sm text-[var(--text-primary)] placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500 resize-none h-20" />

            <div className="mt-3">
              <label className="text-xs text-[var(--text-muted)] font-semibold uppercase tracking-wide">
                Fotos anexas (opcional) — prints de imagem histórica, sistemas externos, etc.
              </label>
              <label className="mt-1 flex items-center justify-center gap-2 border border-dashed border-[var(--border-strong)] rounded p-2 text-xs text-[var(--text-muted)] cursor-pointer hover:bg-[var(--bg-secondary)]">
                📷 Clique para anexar foto(s)
                <input type="file" accept="image/*" multiple className="hidden"
                  onChange={(e) => { void adicionarFotosIndef(e.target.files); e.target.value = ""; }} />
              </label>
              {fotosIndef.map((foto) => (
                <div key={foto.id} className="flex gap-2 items-start mt-2 bg-[var(--bg-secondary)] rounded p-2">
                  <img src={foto.dataUrl} alt="" className="w-20 h-20 object-cover rounded shrink-0" />
                  <div className="flex-1 min-w-0">
                    <textarea value={foto.gerandoLegenda ? "Gerando legenda com o URBIS..." : foto.legenda}
                      disabled={foto.gerandoLegenda}
                      onChange={(e) => setFotosIndef((prev) => prev.map((f) => (f.id === foto.id ? { ...f, legenda: e.target.value } : f)))}
                      placeholder="Legenda da foto..."
                      className="w-full bg-[var(--bg-primary)] border border-[var(--border-strong)] rounded p-1.5 text-xs text-[var(--text-primary)] resize-none h-14 disabled:opacity-60" />
                  </div>
                  <button onClick={() => setFotosIndef((prev) => prev.filter((f) => f.id !== foto.id))}
                    className="text-[var(--text-muted)] hover:text-red-400 text-xs shrink-0">✕</button>
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-1 mt-3">
              <label className="text-xs text-[var(--text-muted)] font-semibold uppercase tracking-wide">Data de emissão do parecer</label>
              <input type="text" inputMode="numeric" value={dataIndef}
                onChange={(e) => setDataIndef(mascararDataBR(e.target.value))} placeholder="dd/mm/aaaa"
                className="bg-[var(--bg-secondary)] border border-[var(--border-strong)] rounded px-3 py-2 text-sm font-bold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-red-500" />
            </div>
            <div className="flex gap-3 mt-4">
              <button onClick={() => setModalIndef(false)}
                className="flex-1 bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] font-bold py-2 rounded-lg text-sm">
                Cancelar
              </button>
              <button disabled={salvando || !/^\d{2}\/\d{2}\/\d{4}$/.test(dataIndef)} onClick={() => void confirmarIndeferimento()}
                className="flex-1 bg-red-700 hover:bg-red-600 disabled:opacity-50 text-white font-bold py-2 rounded-lg text-sm">
                Confirmar Indeferimento
              </button>
            </div>
          </div>
        </div>
      )}

      {itemClassificando && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={() => setItemClassificando(null)}>
          <div className="bg-[var(--bg-card)] border border-[#0EA5E9] rounded-xl p-5 w-full max-w-md max-h-[85vh] flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}>
            <h2 className="text-[#0369A1] font-bold text-base mb-1 flex items-center gap-1.5"><IconeFunil tamanho={15} /> A qual filtro este item pertence?</h2>
            <p className="text-xs text-[var(--text-secondary)] mb-1 whitespace-pre-wrap line-clamp-4">{itemClassificando.texto}</p>
            <p className="text-[10px] text-[var(--text-muted)] mb-3">
              Hoje: <b>{filtroDoItem(itemClassificando)?.rotulo ?? "nenhum filtro"}</b>
              {manualFiltro[itemClassificando.id] ? " (classificação manual)" : " (regra automática)"} ·
              vale para as próximas aplicações de filtro.
            </p>
            <input value={buscaClassificar} onChange={(e) => setBuscaClassificar(e.target.value)} autoFocus
              placeholder="Buscar filtro…"
              className="w-full mb-2 bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0EA5E9]" />
            <div className="overflow-y-auto flex-1 -mx-1 px-1">
              {(() => {
                const atual = manualFiltro[itemClassificando.id];
                const q = buscaClassificar.trim().toLowerCase();
                const casa = (n: string) => !q || n.toLowerCase().includes(q);
                const opcoes: { valor: string; nome: string; grupo: string }[] = [
                  { valor: "nenhum", nome: "Nenhum filtro", grupo: "" },
                  ...FILTROS_TEMA.map((f) => ({ valor: `tema:${f.id}`, nome: f.rotulo, grupo: "Filtros de tema" })),
                  ...filtrosBanco.map((f) => ({ valor: `banco:${f.id}`, nome: f.nome, grupo: "Filtros do LIP / documentos" })),
                ].filter((o) => casa(o.nome));
                let ultimoGrupo = "";
                return (
                  <>
                    {atual && (
                      <button type="button" disabled={salvandoClassif} onClick={() => void classificarItem(itemClassificando, "auto")}
                        className="w-full text-left text-sm px-3 py-2 rounded-lg border border-dashed border-[var(--border-strong)] hover:bg-[var(--bg-card-hover)] mb-2">
                        ↩ Voltar à regra automática
                      </button>
                    )}
                    {opcoes.map((o) => {
                      const cab = o.grupo && o.grupo !== ultimoGrupo ? o.grupo : "";
                      if (o.grupo) ultimoGrupo = o.grupo;
                      return (
                        <div key={o.valor}>
                          {cab && <p className="text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)] mt-2 mb-1">{cab}</p>}
                          <button type="button" disabled={salvandoClassif} onClick={() => void classificarItem(itemClassificando, o.valor)}
                            className={`w-full text-left text-sm px-3 py-1.5 rounded-lg border mb-1 transition-colors ${atual === o.valor ? "border-[#0EA5E9] bg-[#F0F9FF] font-bold text-[#0369A1]" : "border-[var(--border)] hover:bg-[var(--bg-card-hover)]"}`}>
                            {atual === o.valor ? "✓ " : ""}{o.nome}
                          </button>
                        </div>
                      );
                    })}
                    {!opcoes.length && <p className="text-xs text-[var(--text-muted)] py-3">Nenhum filtro com esse nome.</p>}
                  </>
                );
              })()}
            </div>
            <button type="button" onClick={() => setItemClassificando(null)}
              className="mt-3 w-full bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] font-bold py-2 rounded-lg text-sm">
              Fechar
            </button>
          </div>
        </div>
      )}

      {modalCopiarAnalise !== null && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-xl p-6 w-full max-w-md shadow-2xl">
            <h2 className="text-[var(--text-primary)] font-bold text-lg mb-3">
              📄 Copiar Análise {modalCopiarAnalise - 1} → Análise {modalCopiarAnalise}
            </h2>
            <p className="text-[var(--text-secondary)] text-sm mb-2">
              Todo o checklist da <b>Análise {modalCopiarAnalise}</b> será substituído pelas respostas
              da <b>Análise {modalCopiarAnalise - 1}</b>, incluindo observações por item. O que estiver
              marcado hoje na Análise {modalCopiarAnalise} será perdido.
            </p>
            <p className="text-[var(--text-muted)] text-xs mb-5">
              Lembre-se: os &ldquo;conforme&rdquo; copiados foram dados sobre a prancha da análise
              anterior — confira item a item contra o projeto corrigido antes de emitir.
            </p>
            <div className="flex gap-3">
              <button onClick={() => void copiarAnaliseAnterior(modalCopiarAnalise)}
                className="flex-1 bg-[var(--accent)] hover:opacity-90 text-[var(--accent-fg)] font-bold py-2 rounded-lg text-sm">
                Copiar
              </button>
              <button onClick={() => setModalCopiarAnalise(null)}
                className="flex-1 bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] font-bold py-2 rounded-lg text-sm">
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {modalZerarAnalise !== null && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--bg-card)] border border-[var(--error)] rounded-xl p-6 w-full max-w-md shadow-2xl">
            <h2 className="text-[var(--error)] font-bold text-lg mb-3">⚠️ Zerar Análise {modalZerarAnalise}?</h2>
            <p className="text-[var(--text-secondary)] text-sm mb-2">
              Apaga os itens, fontes e observações da <b>Análise {modalZerarAnalise}</b> — inclusive
              o que os filtros marcaram. Os itens voltam todos para pendente.
            </p>
            <p className="text-[var(--text-muted)] text-xs mb-5">
              A análise não é excluída e continua sendo a nº {modalZerarAnalise}; o histórico guarda
              o que existia. Exporte o Excel antes se quiser poder restaurar.
            </p>
            <div className="flex gap-3">
              <button onClick={() => void zerarAnalise(modalZerarAnalise)}
                className="flex-1 bg-[var(--error)] hover:opacity-90 text-white font-bold py-2 rounded-lg text-sm">
                Zerar Análise {modalZerarAnalise}
              </button>
              <button onClick={() => setModalZerarAnalise(null)}
                className="flex-1 bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] font-bold py-2 rounded-lg text-sm">
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {avisoVias && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" role="alertdialog" aria-modal="true" aria-labelledby="aviso-vias-titulo">
          <div className="bg-[var(--bg-card)] border border-[#B45309] rounded-xl p-6 w-full max-w-lg shadow-2xl text-[var(--text-primary)]">
            <h2 id="aviso-vias-titulo" className="font-bold text-lg mb-3">🗺️ Verifique as larguras antes de emitir</h2>
            <p className="text-sm mb-3">Confira no projeto, conforme o Cadastro Imobiliário:</p>
            <ul className="text-sm flex flex-col gap-2 mb-4 list-disc pl-5">
              <li>a <b>largura das vias</b>, na planta de situação
                {textoLarguras(avisoVias.vias, "via") && <span className="block text-[var(--text-muted)]">{textoLarguras(avisoVias.vias, "via")}</span>}</li>
              <li>a <b>largura das calçadas</b>, na planta do térreo
                {textoLarguras(avisoVias.vias, "calcada") && <span className="block text-[var(--text-muted)]">{textoLarguras(avisoVias.vias, "calcada")}</span>}</li>
            </ul>
            {avisoVias.vias.length === 0 && <p className="text-sm mb-4 text-[#B45309]">Nenhuma via foi consultada neste processo.</p>}
            <div className="flex flex-col gap-2">
              <button onClick={() => { setAvisoVias(null); void abrirViaLogradouro(); }}
                className="w-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] font-bold py-2.5 rounded-lg text-sm">
                🗺️ Abrir Via / Logradouro
              </button>
              <button onClick={() => void confirmarVias()} disabled={gravandoVias}
                className="w-full border border-[#059669] text-[#059669] bg-[#ECFDF5] disabled:opacity-50 font-bold py-2.5 rounded-lg text-sm">
                {gravandoVias ? "Gravando…" : "✅ Já verifiquei, continuar"}
              </button>
              <button onClick={() => setAvisoVias(null)} className="w-full py-2 text-sm text-[var(--text-secondary)]">Cancelar</button>
            </div>
          </div>
        </div>
      )}
      {contraGptAberta && analise && (
        <ContraAnaliseGpt
          uid={uidOffline} codigo={codigo} itens={itensChecklist} marcas={marcas} fontes={fontes} observacoesPorItem={observacoesPorItem}
          analise={{ id: analise.id, numero: analise.numero_analise, documento: analise.numero_despacho || analise.numero_parecer || null }}
          salvarAntes={() => salvar(true)} aoAceitar={aceitarContraAnalise} aoFechar={() => setContraGptAberta(false)} />
      )}
      {ccInstrucoesAberto && ccPrompt && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--bg-card)] border border-[#7C3AED] rounded-xl p-6 w-full max-w-2xl shadow-2xl max-h-[90vh] overflow-y-auto">
            <h2 className="text-[#6D28D9] font-bold text-lg mb-1">🔍 Contra-conferência pronta</h2>
            <p className="text-[var(--text-muted)] text-xs mb-4">
              {Math.round(ccPrompt.caracteres / 1000)} mil caracteres · {ccPrompt.itens} itens do checklist ·
              cabe no Gemini e no ChatGPT.
            </p>

            <div className="flex gap-2 mb-4">
              <button onClick={copiarPrompt}
                className="flex-1 bg-[#7C3AED] hover:opacity-90 text-white font-bold py-2 rounded-lg text-sm">
                📋 Copiar prompt
              </button>
              <button onClick={baixarPrompt}
                className="flex-1 bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] font-bold py-2 rounded-lg text-sm">
                ⬇️ Baixar .txt
              </button>
            </div>

            <p className="text-xs font-bold uppercase tracking-wide text-[var(--text-muted)] mb-2">
              Como usar
            </p>
            <ol className="text-xs text-[var(--text-secondary)] flex flex-col gap-2 mb-4 list-decimal pl-4">
              <li>
                Abra uma <b>conversa nova</b> no Gemini ou no ChatGPT. Conversa nova importa: o
                histórico de outro processo contamina a análise.
              </li>
              <li>
                <b>Anexe os documentos</b> da pasta na mesma mensagem: prancha do projeto,
                <b> print da tela do ATENDIMENTO</b>, Uso do Solo, Certidão de Matrícula, ARTs,
                certidão de corredor viário, despachos, declarações e o que mais existir.
                Arquivos <code>.rar</code> não são lidos — extraia antes.
              </li>
              <li><b>Cole o prompt</b> junto com os anexos e envie.</li>
              <li>
                A IA responde com um <b>inventário</b> do que recebeu e <b>pede o que faltar</b>.
                Anexe o que ela pedir, ou diga que não existe — aí ela segue e marca aqueles itens
                como não verificáveis.
              </li>
              <li>
                Ela trabalha em <b>lotes de 40 itens</b>. A cada lote, responda apenas
                <b> CONTINUA</b>. São 15 rodadas.
              </li>
              <li>Ao terminar o último lote, digite <b>RELATÓRIO FINAL</b>.</li>
              <li>
                <b>Copie a resposta inteira</b> (incluindo o bloco <code>json</code> do final) e volte
                aqui em <b>“Importar relatório da IA”</b>.
              </li>
            </ol>

            <p className="text-[11px] text-[var(--text-muted)] mb-4">
              O Gemini enxerga o desenho da prancha (cota, corte). O ChatGPT às vezes só lê o texto de
              PDF pesado de CAD — se ele nunca citar uma cota, é isso. Vale rodar nos dois: onde os
              dois apontarem a mesma coisa, é forte indício de erro real.
            </p>

            <button onClick={() => setCcInstrucoesAberto(false)}
              className="w-full bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] font-bold py-2 rounded-lg text-sm">
              Fechar
            </button>
          </div>
        </div>
      )}

      {ccColarAberto && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--bg-card)] border border-[#7C3AED] rounded-xl p-6 w-full max-w-2xl shadow-2xl">
            <h2 className="text-[#6D28D9] font-bold text-lg mb-2">📥 Importar contra-conferência</h2>
            <p className="text-[var(--text-secondary)] text-sm mb-1">
              Cole a resposta <b>inteira</b> da IA, incluindo o bloco <code>json</code> do final —
              é dele que saem os achados.
            </p>
            <p className="text-[var(--text-muted)] text-xs mb-3">
              Nada é marcado na importação: cada achado vira uma proposta que você aceita ou recusa.
            </p>
            <textarea value={ccTexto} onChange={(e) => setCcTexto(e.target.value)} autoFocus rows={12}
              placeholder="Cole aqui o RELATÓRIO FINAL que a IA devolveu…"
              className="w-full bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#7C3AED] mb-4" />
            <div className="flex gap-3">
              <button onClick={importarContraConferencia} disabled={ccImportando || ccTexto.trim().length < 20}
                className="flex-1 bg-[#7C3AED] hover:opacity-90 disabled:opacity-40 text-white font-bold py-2 rounded-lg text-sm">
                {ccImportando ? "Lendo…" : "Importar achados"}
              </button>
              <button onClick={() => { setCcColarAberto(false); setCcTexto(""); }}
                className="flex-1 bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] font-bold py-2 rounded-lg text-sm">
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
