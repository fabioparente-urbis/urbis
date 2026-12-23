"use client";
/**
 * Contra-análise guiada com o ChatGPT — EXCLUSIVA da Regularização SEI (Slot 1). Só computador.
 * O analista usa o ChatGPT dele, no site; aqui o URBIS prepara o kit, dá cada mensagem pronta, confere
 * cada resposta e mostra as divergências. Nada é aplicado sozinho e nenhum documento vai ao servidor.
 * Regras do slot: lib/regularizacaoSei/contraAnalise/regras.ts.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { guardarCopia, lerCopia } from "@/lib/offline/armazem";
import {
  camposNaoPerguntados, codigoAleatorio, comparar, lerResposta, mensagemDaRodada, montarDesempate, montarNovaTentativa, montarRodadas, semSegundaChance, nomesParaOcultar,
  ocultarPessoais, ondeEsta, resumoEmTexto, VERSAO_ROTINA, type Achado, type Cruzamento, type ItemChecklist as Item, type Leitura, type Prova, type Resposta,
  type Rodada, type Sessao, type TextoDasFolhas, type Tira,
} from "@/lib/regularizacaoSei/contraAnalise/rotina";
import { documentosQueFaltam, ehProjeto, SLOT } from "@/lib/regularizacaoSei/contraAnalise/regras";
import {
  arquivosNaoLidos, cobrirFolha, escolherArquivos, kitEmImagens, kitEmPdf, prepararKit, relerTextos, tirarFolha, type Candidato, type Corte, type Kit,
} from "@/lib/regularizacaoSei/contraAnalise/kit";
import { apagarKit, chaveFolha, guardarKit, lerKit, limparVencidos, type Andamento } from "@/lib/regularizacaoSei/contraAnalise/cofre";

type StatusMac = "conforme" | "nao_conforme" | "nao_aplica";

/** `prova` vai para o registro do MAC; não leva nome nem CPF. */
export type DecisaoContraAnalise = { itemId: string; ref: string; status: StatusMac; prova: string };
type Marcas = Record<string, StatusMac | null>;

type Props = {
  codigo: string; rotaFicha: string; rotulos: Record<string, string>;
  analise: { id: string; numero: number; documento: string | null };
  itens: Item[]; marcas: Marcas;
  /** Grava o que estiver pendente na tela. `true` só quando o servidor confirmou. */
  salvarAntes: () => Promise<boolean>;
  aoAceitar: (d: DecisaoContraAnalise) => Promise<boolean>;
  aoFechar: () => void;
};

const VALIDADE = 7 * 24 * 60 * 60 * 1000;
const TIPO_COPIA = SLOT.copia;
const ROTULO: Record<string, string> = {
  conforme: "✅ Conforme", nao_conforme: "❌ Não Conforme", nao_aplica: "⬜ Não se Aplica", em_branco: "sem resposta",
};
const PROVA: Record<Prova, { texto: string; cor: string }> = {
  encontrado: { texto: "✔ Trecho encontrado no PDF, na folha que ele citou", cor: "#059669" },
  fraco: { texto: "⚠ Só achei palavras soltas ou um trecho curto demais. Confira", cor: "#B45309" },
  so_motivo: { texto: "⚠ Ele só explicou, sem citar folha. Confira", cor: "#B45309" },
  outra_folha: { texto: "⚠ O trecho existe, mas em outra folha", cor: "#B45309" },
  nao_encontrado: { texto: "✖ Não achei esse trecho no PDF. Desconfie", cor: "#DC2626" },
  olho: { texto: "👁 Ele viu no desenho. Só você consegue conferir", cor: "#B45309" },
  folha_nao_vista: { texto: "✖ Ele não provou que viu essa folha. Desconfie", cor: "#DC2626" },
  sem_pasta: { texto: "… Reabra a pasta para eu conferir o trecho", cor: "#64748B" },
};
const PASSOS = ["Preparar", "Abrir o ChatGPT", "Perguntar", "Decidir"];

const btn = "rounded-lg px-4 py-2 text-sm font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed";
const btnForte = `${btn} bg-[#7C3AED] text-white hover:opacity-90`;
const btnLeve = `${btn} border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)]`;
const caixa = "rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] p-4";
const campo = "w-full rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-2 text-sm text-[var(--text-primary)]";

function baixar(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

const TIRA: Record<Exclude<Tira, null>, string> = {
  confirmou: "🔁 Repetiu a mesma resposta em conversa nova, e provou onde viu",
  sem_prova: "🔁 Repetiu a resposta, mas sem provar que olhou a folha. Não conte com isso",
  mudou: "🔁 Mudou de resposta em conversa nova. Desconfie",
  nao_viu: "🔁 Em conversa nova, não conseguiu ver",
};
const LinhaTira = ({ t }: { t: Tira }) => (t ? <p className="mt-1 text-xs font-bold">{TIRA[t]}</p> : null);

/** Pausa longa (almoço, telefone) não é tempo de trabalho: conta no máximo 20 minutos. */
function somarTempo(s: Sessao, nome: string, ms: number): Sessao {
  const soma = Math.min(Math.max(0, ms), 20 * 60000), tempos = s.tempos ?? [];
  return { ...s, tempos: tempos.some((x) => x.nome === nome) ? tempos.map((x) => (x.nome === nome ? { nome, ms: x.ms + soma } : x)) : [...tempos, { nome, ms: soma }] };
}
const ORDEM = ["revisar", "baixar", "abrir", "perguntar"] as const;
/** Sessão guardada antes desta versão não tem a etapa: vale o que já foi respondido. */
const etapaDe = (s: Sessao) => (s.codigosVistos ? "perguntar" : s.etapa ?? "abrir");
const NADA: Omit<Andamento, "pacote"> = { revisadas: [], revisado: false, baixou: false };

/** Uma instrução por vez, sempre no mesmo lugar e do mesmo jeito. */
function Agora({ n, de, titulo, children }: { n?: number; de?: number; titulo: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-lg border-2 border-[#7C3AED] bg-[var(--bg-card)] p-4">
      <p className="text-xs font-bold uppercase tracking-wide text-[#6D28D9]">Agora faça isto{n ? ` · ${n} de ${de}` : ""}</p>
      <p className="mb-1 text-lg font-bold">{titulo}</p>
      {children}
    </div>
  );
}

function Marcar({ valor, trocar, children }: { valor: boolean; trocar: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-2 text-sm">
      <input type="checkbox" checked={valor} onChange={(e) => trocar(e.target.checked)} className="mt-1" />
      <span>{children}</span>
    </label>
  );
}

export default function ContraAnaliseGpt(p: Props) {
  const { codigo, analise, itens, marcas, rotaFicha, rotulos } = p;
  const [uid, setUid] = useState<string | null>(null);
  const [ficha, setFicha] = useState<Record<string, any> | null>(null);
  const [passo, setPasso] = useState(0);
  const [sessao, setSessao] = useState<Sessao | null>(null);
  const [kit, setKit] = useState<Kit | null>(null);
  const [textos, setTextos] = useState<TextoDasFolhas | null>(null);
  const [termos, setTermos] = useState<string[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [erro, setErro] = useState("");
  const [andamento, setAndamento] = useState(NADA);
  /** Rodada em que a etapa 3 deve abrir (o tira-teima abre direto nela). */
  const [abrirEm, setAbrirEm] = useState<number | undefined>();
  const idCopia = `${codigo}|${analise.id}`;
  const encerrada = !!analise.documento;
  // Nome a cobrir nas mensagens: fica junto da sessão, só neste computador.
  type Guardado = { sessao: Sessao; termos: string[] };

  useEffect(() => {
    let vivo = true;
    void (async () => {
      const [eu, proc] = await Promise.all([
        fetch("/api/auth/me", { credentials: "include" }).then((r) => r.json()).catch(() => null),
        fetch(`${rotaFicha}?id=${encodeURIComponent(codigo)}`, { credentials: "include" }).then((r) => r.json()).catch(() => null),
      ]);
      const id: string | null = eu?.ok ? eu.data?.id ?? null : null;
      if (id) await limparVencidos(id);
      const g = (id ? await lerCopia(id, TIPO_COPIA, idCopia) : null)?.dados as Guardado | null | undefined;
      if (!vivo) return;
      setUid(id);
      if (proc?.ok) setFicha(proc.data?.dados ?? {});
      else setErro(`Não consegui ler a ficha do LIP: ${proc?.erro ?? "sem conexão"}.`);
      if (g?.sessao?.versao === VERSAO_ROTINA && Date.now() - g.sessao.criadoEm < VALIDADE) {
        const dono = id;
        const guardado = dono ? await lerKit(dono, idCopia, g.sessao.pacote) : null;
        if (!vivo) return;
        if (guardado) { setKit(guardado.kit); setTextos(guardado.kit.textos); setAndamento(guardado.andamento); }
        setSessao(g.sessao); setTermos(g.termos ?? []);
        setPasso(Math.max(0, ORDEM.indexOf(etapaDe(g.sessao)) - 1));
      }
      setCarregado(true);
    })();
    return () => { vivo = false; };
  }, [codigo, rotaFicha, idCopia]);

  const guardar = useCallback((s: Sessao, t: string[]) => {
    setSessao(s); setTermos(t);
    if (uid) void guardarCopia(uid, TIPO_COPIA, idCopia, { sessao: s, termos: t } satisfies Guardado);
  }, [uid, idCopia]);
  const mudar = useCallback((s: Sessao) => guardar(s, termos), [guardar, termos]);

  /** Guarda o kit e o ponto da revisão neste computador. Sem isso, fechar a janela perderia as tarjas. */
  async function guardarAndamento(k: Kit, a: Omit<Andamento, "pacote">, folhas: string[], pacote: string) {
    setAndamento(a);
    if (!uid || !(await guardarKit(uid, idCopia, k, { ...a, pacote }, folhas))) {
      setErro("Não consegui guardar o kit neste computador. Não feche esta janela antes de baixar o kit, senão a revisão se perde.");
    }
  }

  function recomecar(pergunta: string) {
    if (!window.confirm(pergunta)) return false;
    if (uid) { void guardarCopia(uid, TIPO_COPIA, idCopia, null); void apagarKit(uid, idCopia); }
    setSessao(null); setKit(null); setTextos(null); setTermos([]); setPasso(0); setAndamento(NADA); setErro("");
    return true;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Contra-análise com o ChatGPT">
      <div className="flex max-h-[94vh] w-full max-w-5xl flex-col rounded-xl border border-[#7C3AED] bg-[var(--bg-card)] text-[var(--text-primary)] shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] p-5">
          <div>
            <h2 className="text-lg font-bold text-[#6D28D9]">🤖 Contra-análise com o ChatGPT</h2>
            <p className="text-xs text-[var(--text-muted)]">
              {SLOT.nome} · Processo {codigo} · Análise {analise.numero}{sessao ? ` · pacote ${sessao.pacote}` : ""}{uid ? " · fica guardada 7 dias neste computador" : " · não será guardada: entre de novo no URBIS"}
            </p>
          </div>
          <button className={btnLeve} onClick={p.aoFechar}>Fechar</button>
        </div>
        <ol className="flex flex-wrap gap-2 px-5 pt-4 text-sm">
          {PASSOS.map((n, i) => {
            // Em ordem: não dá para perguntar sem ter revisado, baixado o kit e visto os avisos.
            const pode = i === 0 || (!!sessao && (i === 3 ? Object.keys(sessao.respostas).length > 0 : ORDEM.indexOf(etapaDe(sessao)) >= i + 1));
            return (
              <li key={n}>
                <button disabled={!pode} onClick={() => setPasso(i)} aria-current={passo === i ? "step" : undefined}
                  className={`rounded-full px-3 py-1 font-bold disabled:opacity-40 ${passo === i ? "bg-[#7C3AED] text-white" : "bg-[var(--bg-secondary)] text-[var(--text-secondary)]"}`}>
                  {i + 1}. {n}
                </button>
              </li>
            );
          })}
        </ol>
        {encerrada && (
          <p className="mx-5 mt-3 rounded-lg bg-[#FEF3C7] p-3 text-sm text-[#92400E]">
            Esta análise já teve documento emitido (nº {analise.documento}). Dá para conferir tudo, mas nenhuma marca será alterada por aqui.
          </p>
        )}
        {erro && <p role="alert" className="mx-5 mt-3 rounded-lg bg-[#FEF2F2] p-3 text-sm text-[#B91C1C]">{erro}</p>}
        <div className="overflow-y-auto p-5">
          {!carregado ? <p className="text-sm">Abrindo…</p>
            : passo === 0 ? (
              <Preparar {...p} ficha={ficha} sessao={sessao} kit={kit} setErro={setErro} andamento={andamento}
                aoMontar={(s, k, t) => { guardar({ ...s, etapa: "revisar" }, t); setKit(k); setTextos(k.textos); void guardarAndamento(k, NADA, k.imagens.map(chaveFolha), s.pacote); }}
                aoRevisar={(k, folha, ms, fim) => {
                  if (!sessao) return;
                  setKit(k);
                  mudar({ ...somarTempo(sessao, "revisão das folhas", ms), docs: k.docs, paginas: k.paginas, tiradas: k.tiradas, etapa: fim ? "baixar" : "revisar" });
                  void guardarAndamento(k, { ...andamento, revisadas: [...andamento.revisadas, folha], revisado: fim }, k === kit ? [] : [folha], sessao.pacote);
                }}
                aoBaixar={() => { if (kit && sessao) void guardarAndamento(kit, { ...andamento, baixou: true }, [], sessao.pacote); }}
                aoRecomecar={() => recomecar("Apagar esta contra-análise e começar outra?")} aoSeguir={() => { if (sessao && etapaDe(sessao) !== "perguntar") mudar({ ...sessao, etapa: "abrir" }); setPasso(1); }} />
            ) : passo === 1 && sessao ? <Abrir arquivo={`kit_${codigo}_${sessao.pacote}.pdf`} kit={kit} setErro={setErro} aoSeguir={() => { mudar({ ...sessao, etapa: "perguntar" }); setPasso(2); }} />
            : passo === 2 && sessao ? (
              <Perguntar sessao={sessao} inicio={abrirEm} mudar={mudar} kit={kit} aoDecidir={() => setPasso(3)} />
            ) : sessao ? (
              <Decidir sessao={sessao} mudar={mudar} textos={textos} setTextos={setTextos} termos={termos} itens={itens} marcas={marcas} ficha={ficha ?? {}}
                encerrada={encerrada} aoAceitar={p.aoAceitar} setErro={setErro}
                aoPerguntar={(n) => { setAbrirEm(n); setPasso(2); }}
                aoEncerrar={() => { if (recomecar("Encerrar e apagar deste computador as respostas do ChatGPT? Se quiser guardar, baixe o resumo antes. As marcas que você aceitou ficam no MAC.")) p.aoFechar(); }} />
            ) : null}
        </div>
      </div>
    </div>
  );
}

// ── 1. Preparar ──────────────────────────────────────────────────────────────

function Preparar(p: Props & {
  ficha: Record<string, any> | null; sessao: Sessao | null; kit: Kit | null; andamento: Omit<Andamento, "pacote">; setErro: (e: string) => void;
  aoMontar: (s: Sessao, k: Kit, termos: string[]) => void; aoRevisar: (k: Kit, folha: string, ms: number, fim: boolean) => void; aoBaixar: () => void;
  aoRecomecar: () => void; aoSeguir: () => void;
}) {
  const [lista, setLista] = useState<Candidato[]>([]);
  const [naoLidos, setNaoLidos] = useState<string[]>([]);
  const [medidas, setMedidas] = useState("");
  const [nomes, setNomes] = useState("");
  const [andamento, setAndamento] = useState("");
  const baixou = p.andamento.baixou;
  /** 0 pasta · 1 arquivos · 2 matrícula · 3 nomes */
  const [sub, setSub] = useState(0);
  const pasta = useRef<HTMLInputElement>(null);
  const pendentes = p.itens.filter((i) => !p.marcas[i.id]).length;
  const { codigo, setErro, ficha } = p;

  useEffect(() => { if (ficha) setNomes((n) => n || nomesParaOcultar(ficha).join("\n")); }, [ficha]);
  useEffect(() => { pasta.current?.setAttribute("webkitdirectory", ""); });

  const escolhidos = lista.filter((c) => c.marcado);
  const faltam = ficha && lista.length ? documentosQueFaltam(ficha, escolhidos.map((c) => c.classe.tipo)) : [];
  const fora = ficha ? camposNaoPerguntados(ficha) : { x: [], np: [] };
  const temProjeto = escolhidos.some((c) => ehProjeto(c.classe.tipo));

  async function montar() {
    if (!ficha) return;
    setErro(""); setAndamento("Salvando o MAC…");
    try {
      if (!(await p.salvarAntes())) throw new Error("o servidor não confirmou a gravação do MAC. Tente de novo");
      const termos = nomes.split("\n").map((x) => x.trim()).filter((x) => x.length >= 5);
      const kit = await prepararKit(escolhidos.map((c) => ({ arquivo: c.arquivo, tipo: c.classe.tipo })), termos, setAndamento);
      const comRotulo = Object.fromEntries(Object.entries(ficha).map(([k, v]) => [k, v && typeof v === "object" ? { ...v, rotulo: p.rotulos[k] } : v]));
      const { rodadas, comVoce } = montarRodadas({ itens: p.itens, marcas: p.marcas, dados: comRotulo, termos });
      const sessao: Sessao = {
        versao: VERSAO_ROTINA, pacote: codigoAleatorio(6), codigo, analiseId: p.analise.id, numeroAnalise: p.analise.numero,
        criadoEm: Date.now(), docs: kit.docs, paginas: kit.paginas, medidasLote: medidas, codigosVistos: null, respostas: {}, decisoes: {},
        foraDoKit: [...lista.filter((c) => !c.marcado).map((c) => ({ nome: c.arquivo.name, porque: c.classe.situacao === "bloqueado" ? "bloqueado: dado pessoal" : "não marcado" })),
          ...naoLidos.map((nome) => ({ nome, porque: "não é PDF, JPG nem PNG" }))], rodadas, comVoce,
      };
      p.aoMontar(sessao, kit, termos);
    } catch (e: any) {
      setErro(`Não consegui montar o kit: ${e?.message ?? e}`);
    } finally { setAndamento(""); }
  }

  if (p.sessao && !p.kit) {
    return (
      <div className="flex flex-col gap-3 text-sm">
        {ORDEM.indexOf(etapaDe(p.sessao)) >= 2
          ? <p>O kit já foi montado e baixado, mas não está mais guardado aqui. Se você ainda tem o arquivo, continue. Se perdeu, comece outra: os códigos mudam a cada montagem.</p>
          : <p>A revisão das folhas não ficou guardada neste computador. É preciso começar outra.</p>}
        <div className="flex gap-2">
          {ORDEM.indexOf(etapaDe(p.sessao)) >= 2 && <button className={btnForte} onClick={p.aoSeguir}>Continuar</button>}
          <button className={btnLeve} onClick={p.aoRecomecar}>Começar outra</button>
        </div>
      </div>
    );
  }

  if (p.kit && p.sessao) {
    const kit = p.kit;
    if (!p.andamento.revisado) return <Revisar kit={kit} revisadas={p.andamento.revisadas} aoPassar={p.aoRevisar} aoRecomecar={p.aoRecomecar} setErro={setErro} />;
    return (
      <div className="flex flex-col gap-4 text-sm">
        <Agora titulo={baixou ? "Kit baixado. Siga para o ChatGPT" : "Baixe o kit"}><p>{baixou ? "Ele está na sua pasta de downloads." : "É o único arquivo que vai para o ChatGPT."}</p></Agora>
        <div className={caixa}>
          <p className="font-bold">Kit pronto: {kit.docs.length} documento(s), {kit.imagens.length} imagens, {kit.tarjas} tarja(s).</p>
          <ul className="mt-2 text-[var(--text-secondary)]">
            {kit.docs.map((d) => <li key={d.id}>{d.id} · {d.tipo} · {new Set(kit.paginas.filter((x) => x.doc === d.id).map((x) => x.folha)).size} folha(s)</li>)}
          </ul>
        </div>
        <NaoForam sessao={p.sessao} />
        {!kit.docs.some((d) => ehProjeto(d.tipo)) && <p className="text-[#B45309]">Você tirou todas as folhas do levantamento. Sem ele quase nada pode ser conferido.</p>}
        <div className="flex flex-wrap gap-2">
          <button className={baixou ? btnLeve : btnForte} disabled={!kit.imagens.length} onClick={async () => {
            try { baixar(await kitEmPdf(kit), `kit_${codigo}_${p.sessao!.pacote}.pdf`); p.aoBaixar(); } catch (e: any) { setErro(`Não consegui gerar o PDF: ${e?.message ?? e}`); }
          }}>⬇️ Baixar o kit</button>
          <button className={btnForte} disabled={!baixou} onClick={p.aoSeguir}>Continuar</button>
          <button className={btnLeve} onClick={p.aoRecomecar}>Refazer o kit</button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 text-sm">
      <Agora n={sub + 1} de={4} titulo={["Escolha a pasta do processo", "Confira os arquivos marcados", "Digite os dados da matrícula", "Diga que nomes cobrir"][sub]}>
        <p>{["Os arquivos não saem do seu computador nesta etapa.", "Veja se são as últimas versões. Só os marcados entram no kit.",
          "A matrícula não vai para o ChatGPT. Se não tiver em mãos, pode seguir em branco.", "O URBIS cobre estes nomes onde conseguir ler. Depois você confere folha por folha."][sub]}</p>
      </Agora>
      {sub === 0 && pendentes > 0 && <p className="rounded-lg bg-[#FEF3C7] p-3 text-[#92400E]">Ainda há {pendentes} item(ns) sem resposta no MAC. Funciona melhor com o checklist todo respondido, mas pode seguir.</p>}
      {sub === 0 && <div>
        <input ref={pasta} type="file" multiple aria-label="Pasta do processo" className="text-sm"
          onChange={(e) => { const fs = Array.from(e.target.files ?? []); setLista(escolherArquivos(fs)); setNaoLidos(arquivosNaoLidos(fs)); if (fs.length) setSub(1); }} />
      </div>}
      {sub === 1 && lista.length === 0 && <p className="text-[#B45309]">Não achei PDF nem imagem nesta pasta. Volte e escolha outra.</p>}
      {sub === 1 && lista.length > 0 && (
        <div className={`${caixa} max-h-72 overflow-y-auto`}>
          <p className="mb-2 font-bold">Confira se são as últimas versões ({escolhidos.length} marcado(s))</p>
          <ul className="flex flex-col gap-2">
            {lista.map((c, i) => (
              <li key={c.caminho} className={c.classe.situacao === "bloqueado" ? "opacity-60" : ""}>
                <label className="flex items-start gap-2">
                  <input type="checkbox" className="mt-1" checked={c.marcado} disabled={c.classe.situacao === "bloqueado"}
                    onChange={(e) => setLista((l) => l.map((x, j) => (j === i ? { ...x, marcado: e.target.checked } : x)))} />
                  <span>
                    <b>{c.classe.situacao === "bloqueado" ? "🔒 " : ""}{c.classe.tipo}</b> · {new Date(c.arquivo.lastModified).toLocaleDateString("pt-BR")}
                    <span className="block break-all text-xs text-[var(--text-muted)]">{c.caminho}{c.classe.porque ? ` — ${c.classe.porque}` : ""}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
      {sub === 1 && naoLidos.length > 0 && (
        <div className="rounded-lg bg-[#FEF3C7] p-3 text-[#92400E]">
          <p><b>{naoLidos.length} arquivo(s) da pasta não podem ir</b>, porque não são PDF, JPG nem PNG. Se algum importar, salve como PDF e escolha a pasta de novo.</p>
          <p className="mt-1 max-h-24 overflow-y-auto break-all text-xs">{naoLidos.join(" · ")}</p>
        </div>
      )}
      {sub === 1 && faltam.length > 0 && (
        <div className="rounded-lg bg-[#FEF3C7] p-3 text-[#92400E]">
          <p className="font-bold">Não estão marcados, e esta ficha pede:</p>
          <ul className="mt-1 list-disc pl-5">{faltam.map((d) => <li key={d.nome}><b>{d.nome}</b>: {d.porque}</li>)}</ul>
          <p className="mt-1 text-xs">Se não existir no processo, siga assim mesmo: ele vai dizer que não conseguiu verificar.</p>
        </div>
      )}
      {sub === 3 && (fora.x.length > 0 || fora.np.length > 0) && (
        <details className={caixa}>
          <summary className="cursor-pointer">Da ficha, não serão perguntados: {fora.x.length} campo(s) com X (pendência sua) e {fora.np.length} com NP</summary>
          {fora.x.length > 0 && <p className="mt-2 text-xs"><b>X:</b> {fora.x.join(", ")}</p>}
          {fora.np.length > 0 && <p className="mt-1 text-xs"><b>NP:</b> {fora.np.join(", ")}</p>}
        </details>
      )}
      {sub === 2 && <label className="block">
        <span className="font-bold">Dados da matrícula</span>
        <span className="block text-xs text-[var(--text-muted)]">A matrícula não vai para o ChatGPT. Digite área, medidas e, se houver, data e área da averbação. Sem nomes.</span>
        <textarea rows={2} className={`${campo} mt-1`} value={medidas} onChange={(e) => setMedidas(e.target.value)} placeholder="Terreno 533,00 m²; frente 25,00 m; averbação de 10/03/1988 com 120,00 m²" />
      </label>}
      {sub === 3 && <label className="block">
        <span className="font-bold">Nomes de pessoas para cobrir</span>
        <span className="block text-xs text-[var(--text-muted)]">Um por linha: proprietário, parentes, vizinhos, quem recebeu o fiscal. Não coloque o autor nem o responsável técnico: o ChatGPT precisa comparar esses nomes entre ART, RRT, laudo e carimbo.</span>
        <textarea rows={2} className={`${campo} mt-1`} value={nomes} onChange={(e) => setNomes(e.target.value)} />
      </label>}
      {sub === 1 && lista.length > 0 && !temProjeto && <p className="text-[#B45309]">Marque o levantamento arquitetônico: sem ele não há o que conferir.</p>}
      <div className="flex items-center gap-3">
        {sub === 3
          ? <button className={btnForte} disabled={!temProjeto || !ficha || !!andamento} onClick={montar}>{andamento ? "⏳ Montando…" : "Montar o kit"}</button>
          : sub > 0 && <button className={btnForte} disabled={!temProjeto} onClick={() => setSub(sub + 1)}>Continuar</button>}
        {sub > 0 && <button className={btnLeve} disabled={!!andamento} onClick={() => setSub(sub - 1)}>Voltar</button>}
        {andamento && <span aria-live="polite" className="text-xs text-[var(--text-muted)]">{andamento}</span>}
      </div>
    </div>
  );
}

/** O ChatGPT só responde sobre o que recebeu: o que ficou de fora tem de estar à vista. */
function NaoForam({ sessao }: { sessao: Sessao }) {
  const fora = sessao.foraDoKit ?? [], tiradas = sessao.tiradas ?? [];
  if (!fora.length && !tiradas.length) return null;
  return (
    <div className="rounded-lg bg-[#FEF3C7] p-3 text-[#92400E]">
      <p className="font-bold">Não foram para o ChatGPT: {fora.length} arquivo(s) e {tiradas.length} folha(s)</p>
      <ul className="mt-1 max-h-40 list-disc overflow-y-auto pl-5 text-xs">
        {fora.map((x, i) => <li key={`a${i}`} className="break-all">{x.nome} ({x.porque})</li>)}
        {tiradas.map((x, i) => <li key={`f${i}`}>{x.tipo}, folha {x.folha} (tirada na revisão)</li>)}
      </ul>
      <p className="mt-1 text-xs">Se algum deles muda a análise, refaça o kit com ele ou confira você.</p>
    </div>
  );
}

/** Folha por folha: o analista arrasta para cobrir. É o único jeito seguro em folha escaneada. */
function Revisar({ kit, revisadas, aoPassar, aoRecomecar, setErro }: {
  kit: Kit; revisadas: string[]; aoPassar: (k: Kit, folha: string, ms: number, fim: boolean) => void; aoRecomecar: () => void; setErro: (e: string) => void;
}) {
  // A lista nasce com o kit e não muda quando uma folha sai: senão a posição pularia uma folha.
  const [folhas] = useState(() => kit.imagens.filter((im) => im.corte.w === 1 && im.corte.h === 1).map((im) => ({ doc: im.doc, folha: im.folha })));
  // Reabriu no meio: continua na primeira folha que ainda não passou.
  const [i, setI] = useState(() => Math.max(0, folhas.findIndex((f) => !revisadas.includes(chaveFolha(f)))));
  const desde = useRef(Date.now());
  const [tarjas, setTarjas] = useState<Corte[]>([]);
  const [riscando, setRiscando] = useState<Corte | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const inicio = useRef<{ x: number; y: number } | null>(null);
  const area = useRef<HTMLDivElement>(null);
  const alvo = folhas[i];
  const im = alvo && kit.imagens.find((x) => x.doc === alvo.doc && x.folha === alvo.folha && x.corte.w === 1);
  const blob = im?.blob;
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!blob) { setUrl(""); return; }
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  if (!alvo) return null;
  const doc = kit.docs.find((d) => d.id === alvo.doc);
  const sei = kit.paginas.find((x) => x.doc === alvo.doc && x.folha === alvo.folha)?.sei;
  const imagem = kit.semTexto.some((x) => x.doc === alvo.doc && x.folhas.includes(alvo.folha));

  /** Posição do mouse em fração da FOLHA: a faixa preta do alto (90 px da imagem) não conta. */
  function ponto(e: React.PointerEvent) {
    const b = area.current!.getBoundingClientRect(), faixa = (90 / im!.altura) * b.height;
    const entre = (v: number) => Math.min(1, Math.max(0, v));
    return { x: entre((e.clientX - b.left) / b.width), y: entre((e.clientY - b.top - faixa) / (b.height - faixa)) };
  }
  const caixaDe = (a: { x: number; y: number }, b: { x: number; y: number }): Corte => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
  function passar(k: Kit) {
    const fim = i + 1 >= folhas.length, agora = Date.now();
    aoPassar(k, chaveFolha(alvo), agora - desde.current, fim);
    desde.current = agora;
    setTarjas([]); setRiscando(null);
    if (!fim) { setI(i + 1); area.current?.parentElement?.scrollTo(0, 0); }
  }
  async function seguir() {
    setOcupado(true); setErro("");
    try { passar(await cobrirFolha(kit, alvo.doc, alvo.folha, tarjas)); } catch (e: any) { setErro(`Não consegui cobrir: ${e?.message ?? e}. A folha continua como estava.`); } finally { setOcupado(false); }
  }
  const pct = (v: number) => `${v * 100}%`;
  const topo = im ? 90 / im.altura : 0;

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p><b>Folha {i + 1} de {folhas.length}</b> · {doc?.tipo ?? alvo.doc}{sei ? `, SEI ${sei.numero}, pág. ${sei.pagina}` : `, folha ${alvo.folha}`}</p>
        <button className="text-xs underline" onClick={aoRecomecar}>Recomeçar do zero</button>
      </div>
      <Agora n={i + 1} de={folhas.length} titulo="Cubra o que for dado pessoal nesta folha">
      <p>Arraste o mouse sobre nome, CPF, RG, endereço de morador, telefone, assinatura, rosto ou placa para cobrir. O nome dos profissionais e do fiscal pode ficar.</p>
      <p className="mt-1 text-xs text-[var(--text-muted)]">Pode fechar e voltar depois: o URBIS continua na folha em que parou.</p>
      </Agora>
      {imagem && <p className="rounded-lg bg-[#FEF3C7] p-3 text-[#92400E]"><b>Esta folha é uma imagem.</b> O URBIS não conseguiu ler nem cobrir nada nela. Olhe com atenção.</p>}
      <div className="flex flex-wrap gap-2">
        <button className={btnForte} disabled={ocupado || !im} onClick={seguir}>
          {ocupado ? "⏳ Cobrindo…" : tarjas.length ? `Cobrir ${tarjas.length} e ir para a próxima` : "Está segura, próxima"}
        </button>
        <button className={btnLeve} disabled={ocupado || !tarjas.length} onClick={() => setTarjas((t) => t.slice(0, -1))}>Desfazer a última tarja</button>
        <button className={btnLeve} disabled={ocupado} onClick={() => passar(tirarFolha(kit, alvo.doc, alvo.folha))}>Tirar esta folha do kit</button>
      </div>
      <div className="max-h-[58vh] overflow-auto rounded-lg border border-[var(--border)]">
        <div ref={area} className="relative cursor-crosshair select-none" style={{ touchAction: "none" }}
          onPointerDown={(e) => { if (ocupado || !im) return; e.currentTarget.setPointerCapture(e.pointerId); inicio.current = ponto(e); }}
          onPointerMove={(e) => { if (inicio.current) setRiscando(caixaDe(inicio.current, ponto(e))); }}
          onPointerUp={(e) => {
            if (!inicio.current) return;
            const t = caixaDe(inicio.current, ponto(e));
            inicio.current = null; setRiscando(null);
            if (t.w > 0.004 && t.h > 0.002) setTarjas((l) => [...l, t]);
          }}>
          {url && <img src={url} alt={`Folha ${i + 1} do kit`} draggable={false} className="block w-full" />}
          {[...tarjas, ...(riscando ? [riscando] : [])].map((t, k) => (
            <div key={k} className="pointer-events-none absolute bg-black/80 outline outline-2 outline-[#7C3AED]"
              style={{ left: pct(t.x), width: pct(t.w), top: pct(topo + t.y * (1 - topo)), height: pct(t.h * (1 - topo)) }} />
          ))}
        </div>
      </div>
    </div>
  );
}

// ── 2. Abrir o ChatGPT ───────────────────────────────────────────────────────

function Abrir({ arquivo, kit, aoSeguir, setErro }: { arquivo: string; kit: Kit | null; aoSeguir: () => void; setErro: (e: string) => void }) {
  const [i, setI] = useState(0);
  const passos = [
    { titulo: "Desligue o uso dos seus dados", corpo: "No ChatGPT: Configurações → Controles de dados → “Melhorar o modelo para todos” (em inglês, “Improve the model for everyone”). Basta fazer uma vez. Se já desligou antes, siga." },
    { titulo: "Abra uma conversa nova", corpo: "Fora de qualquer Projeto. Conversa antiga mistura um processo com outro. Escolha o modelo mais capaz do seu plano: demora mais e erra menos." },
    { titulo: "Anexe só o kit, e ainda não envie", corpo: `Arraste para a conversa o arquivo ${arquivo}, que está na sua pasta de downloads. Não anexe os PDFs originais: eles têm dado pessoal sem tarja.` },
  ];
  return (
    <div className="flex flex-col gap-4 text-sm">
      <Agora n={i + 1} de={passos.length} titulo={passos[i].titulo}><p>{passos[i].corpo}</p></Agora>
      <div className="flex flex-wrap gap-2">
        <button className={btnForte} onClick={() => (i < passos.length - 1 ? setI(i + 1) : aoSeguir())}>✔ Já fiz, seguir</button>
        <a className={btnLeve} href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">Abrir o ChatGPT ↗</a>
        {i === 2 && kit && <button className={btnLeve} onClick={async () => { try { baixar(await kitEmPdf(kit), arquivo); } catch (e: any) { setErro(`Não consegui gerar o PDF: ${e?.message ?? e}`); } }}>⬇️ Baixar o kit de novo</button>}
        {i > 0 && <button className={btnLeve} onClick={() => setI(i - 1)}>Voltar</button>}
      </div>
    </div>
  );
}

// ── 3. Perguntar ─────────────────────────────────────────────────────────────

function faltamNa(s: Sessao, r: Rodada): string[] {
  const resp = s.respostas[r.n] ?? {};
  return r.refs.map((x) => x.ref).filter((x) => !resp[x]);
}
const terminou = (s: Sessao, r: Rodada) => (r.tipo === "inventario" ? !!s.codigosVistos : faltamNa(s, r).length === 0);
const seguinte = (s: Sessao, r: Rodada) => s.rodadas.find((x) => x.n > r.n && !terminou(s, x)) ?? s.rodadas.find((x) => x.n !== r.n && !terminou(s, x));
const folhasDe = (s: Sessao) => [...new Map(s.paginas.map((x) => [`${x.doc}|${x.folha}`, x])).values()];
function folhasNaoVistas(s: Sessao) {
  const vistos = new Set(s.codigosVistos ?? []);
  return folhasDe(s).filter((f) => !s.paginas.some((x) => x.doc === f.doc && x.folha === f.folha && vistos.has(x.codigo)));
}
const mesmoTexto = (a: string, b: string) => a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim();

/** Janelinha que fica por cima do ChatGPT. Só alguns navegadores têm (Chrome e Edge no computador). */
async function abrirJanelinha(): Promise<Window> {
  const w: Window = await (window as any).documentPictureInPicture.requestWindow({ width: 440, height: 560 });
  document.head.querySelectorAll('style, link[rel="stylesheet"]').forEach((x) => w.document.head.appendChild(x.cloneNode(true)));
  for (const a of Array.from(document.documentElement.attributes)) w.document.documentElement.setAttribute(a.name, a.value);
  w.document.body.className = document.body.className;
  w.document.title = "URBIS · contra-análise";
  return w;
}

function Perguntar({ sessao, inicio, mudar, kit, aoDecidir }: { sessao: Sessao; inicio?: number; mudar: (s: Sessao) => void; kit: Kit | null; aoDecidir: () => void }) {
  const [n, setN] = useState(() => inicio ?? sessao.rodadas.find((r) => !terminou(sessao, r))?.n ?? 0);
  const [copiadoEm, setCopiadoEm] = useState<number | null>(null);
  const [recado, setRecado] = useState<{ bom: boolean; texto: string } | null>(null);
  const [avisos, setAvisos] = useState<{ titulo: string; leitura: Extract<Leitura, { ok: true }> } | null>(null);
  const [caixaAberta, setCaixaAberta] = useState(false);
  const [texto, setTexto] = useState("");
  /** O navegador não deixou copiar: o texto aparece para copiar à mão. */
  const [aMao, setAMao] = useState("");
  const [janela, setJanela] = useState<Window | null>(null);
  const [temJanelinha, setTemJanelinha] = useState(false);
  const ultima = useRef("");
  useEffect(() => { setTemJanelinha("documentPictureInPicture" in window); }, []);
  useEffect(() => () => janela?.close(), [janela]);

  const r = sessao.rodadas.find((x) => x.n === n) ?? sessao.rodadas[0];
  const inventario = r.tipo === "inventario";
  const pendentes = inventario ? [] : faltamNa(sessao, r);
  const comecou = !inventario && pendentes.length < r.refs.length;
  const feitas = sessao.rodadas.filter((x) => terminou(sessao, x)).length, restam = sessao.rodadas.length - feitas;
  const completa = terminou(sessao, r);
  const naoVistas = sessao.codigosVistos ? folhasNaoVistas(sessao) : [];
  const vistos = new Set(sessao.codigosVistos ?? []);
  const proxima = seguinte(sessao, r);
  const gasto = sessao.tempos?.find((x) => x.nome === "perguntas")?.ms ?? 0;
  const minutos = feitas >= 2 && gasto ? Math.max(1, Math.round((gasto / feitas) * restam / 60000)) : 0;

  function ir(novo: number) { setN(novo); setTexto(""); setCopiadoEm(null); setCaixaAberta(false); setAMao(""); }

  async function copiar(w: Window, msg: string): Promise<boolean> {
    ultima.current = msg;
    try { await w.navigator.clipboard.writeText(msg); setAMao(""); setCopiadoEm(Date.now()); return true; }
    catch { setAMao(msg); setCopiadoEm(Date.now()); return false; }
  }

  /** Um clique só: lê o que foi copiado, confere, avança e já deixa a próxima pergunta copiada. */
  async function lerCopiado(w: Window) {
    let t = "";
    try { t = await w.navigator.clipboard.readText(); } catch {
      setCaixaAberta(true); setRecado({ bom: false, texto: "O navegador não deixou eu ler o que você copiou. Cole a resposta na caixa." }); return;
    }
    if (!t.trim()) { setRecado({ bom: false, texto: "Não há nada copiado. No ChatGPT, use o botão de copiar do quadro de código." }); return; }
    if (mesmoTexto(t, ultima.current)) { setRecado({ bom: false, texto: "O que está copiado ainda é a minha pergunta. Cole no ChatGPT, espere a resposta e copie a resposta dele." }); return; }
    await conferir(t, w);
  }

  async function conferir(t: string, w: Window) {
    const l = lerResposta(sessao, r, t);
    if (!l.ok) {
      const foi = l.pedido ? await copiar(w, l.pedido) : false;
      setRecado({ bom: false, texto: l.pedido ? `${l.erro} ${foi ? "Já copiei" : "Copie abaixo"} o pedido de correção: cole no ChatGPT, envie e copie a nova resposta.` : l.erro });
      setTexto(""); return;
    }
    const agora = Date.now(), base = copiadoEm ? somarTempo(sessao, "perguntas", agora - copiadoEm) : sessao;
    const s: Sessao = l.codigos
      ? { ...base, codigosVistos: l.codigos.length || sessao.codigosVistos ? [...new Set([...(sessao.codigosVistos ?? []), ...l.codigos])] : null }
      : { ...base, respostas: { ...sessao.respostas, [r.n]: { ...(sessao.respostas[r.n] ?? {}), ...l.respostas } } };
    mudar(s); setTexto("");
    setAvisos(l.avisos.length || l.recusadas.length ? { titulo: r.titulo, leitura: l } : null);
    if (inventario && !s.codigosVistos) {
      setCopiadoEm(null); setRecado({ bom: false, texto: "Ele não enxergou nenhuma imagem do kit. Confira se o kit está anexado nesta conversa e envie a pergunta de novo. Se repetir, use o plano B." }); return;
    }
    if (inventario && folhasNaoVistas(s).length) { setCopiadoEm(null); setRecado(null); return; } // decide se segue ou usa o plano B
    const faltam = inventario ? [] : faltamNa(s, r);
    if (faltam.length) {
      const foi = await copiar(w, mensagemDaRodada(s, r, faltam));
      setRecado({ bom: false, texto: `Faltaram ${faltam.length} de ${r.refs.length}. ${foi ? "Já copiei" : "Copie abaixo"} a pergunta só deles: cole no ChatGPT, na mesma conversa.` }); return;
    }
    const p = seguinte(s, r);
    if (!p) { setCopiadoEm(null); setRecado({ bom: true, texto: "Todas as rodadas foram respondidas." }); return; }
    await avancar(w, s, p, "Conferido.");
  }

  async function avancar(w: Window, s: Sessao, p: Rodada, abre: string) {
    ir(p.n);
    const foi = await copiar(w, mensagemDaRodada(s, p, faltamNa(s, p)));
    setRecado({ bom: true, texto: `${abre} ${foi ? "A próxima pergunta já está copiada" : "Copie abaixo a próxima pergunta"}: ${p.titulo}.` });
  }

  const onde = inventario ? "na conversa em que você anexou o kit"
    : r.tipo === "desempate" ? "em uma conversa NOVA, com o kit anexado de novo (se já abriu para a parte anterior do tira-teima, continue nela)" : "na mesma conversa";
  const janelaDe = (e: React.MouseEvent) => (e.currentTarget as HTMLElement).ownerDocument.defaultView ?? window;

  const guia = (
    <div className="flex flex-col gap-3 text-sm text-[var(--text-primary)]">
      {recado && <p aria-live="polite" className={`rounded-lg p-3 font-bold ${recado.bom ? "bg-[#ECFDF5] text-[#047857]" : "bg-[#FEF3C7] text-[#92400E]"}`}>{recado.texto}</p>}
      {completa && !(inventario && naoVistas.length) ? (
        <Agora titulo={proxima ? "Rodada pronta. Siga para a próxima" : "Acabou. Veja as divergências"}>
          {proxima
            ? <button className={`${btnForte} mt-2`} onClick={(e) => void avancar(janelaDe(e), sessao, proxima, "Vamos lá.")}>Copiar a próxima pergunta</button>
            : <button className={`${btnForte} mt-2`} onClick={aoDecidir}>Ver as divergências</button>}
        </Agora>
      ) : inventario && sessao.codigosVistos && naoVistas.length ? (
        <Agora titulo={`Ele não viu ${naoVistas.length} de ${folhasDe(sessao).length} folha(s)`}>
          <p>Não viu: {naoVistas.map((f) => `${f.doc} folha ${f.folha}`).join(", ")}. O que ele disser dessas folhas virá marcado para você desconfiar.</p>
          <p className="mt-2"><b>Melhor:</b> baixe as imagens soltas, anexe uma pasta “envio” por vez na mesma conversa e pergunte de novo.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {kit && <button className={btnForte} onClick={async () => baixar(await kitEmImagens(kit), `imagens_${sessao.codigo}_${sessao.pacote}.zip`)}>⬇️ Baixar imagens soltas</button>}
            <button className={btnLeve} onClick={(e) => { void copiar(janelaDe(e), mensagemDaRodada(sessao, r)); setRecado({ bom: true, texto: "Pergunta copiada. Envie junto com as imagens e copie a resposta." }); }}>Perguntar de novo</button>
            {copiadoEm && <button className={btnForte} onClick={(e) => void lerCopiado(janelaDe(e))}>✔ Copiei a resposta: conferir</button>}
            {proxima && <button className={btnLeve} onClick={(e) => void avancar(janelaDe(e), sessao, proxima, "Seguindo sem essas folhas.")}>Seguir assim</button>}
          </div>
        </Agora>
      ) : !copiadoEm ? (
        <Agora titulo="Copie a pergunta">
          <p>Depois você cola no ChatGPT, {onde}.</p>
          <button className={`${btnForte} mt-2`} onClick={(e) => { setRecado(null); void copiar(janelaDe(e), mensagemDaRodada(sessao, r, comecou ? pendentes : undefined)); }}>
            {comecou ? `📋 Copiar só os ${pendentes.length} que faltaram` : "📋 Copiar a pergunta"}
          </button>
        </Agora>
      ) : (
        <Agora titulo="Cole no ChatGPT e traga a resposta">
          <ol className="list-decimal space-y-1 pl-5">
            <li>Vá ao ChatGPT, {onde}.</li>
            <li>Cole (⌘V no Mac, Ctrl+V no Windows) e envie.</li>
            <li>Espere terminar e clique em <b>copiar</b> no quadro de código da resposta.</li>
            <li>Volte aqui e aperte o botão.</li>
          </ol>
          <button className={`${btnForte} mt-3 w-full py-3 text-base`} onClick={(e) => void lerCopiado(janelaDe(e))}>✔ Copiei a resposta: conferir e seguir</button>
          <div className="mt-2 flex flex-wrap gap-3 text-xs">
            <button className="underline" onClick={(e) => { setRecado({ bom: true, texto: "Copiado de novo." }); void copiar(janelaDe(e), ultima.current); }}>Copiar a pergunta de novo</button>
            <button className="underline" onClick={() => setCaixaAberta((v) => !v)}>{caixaAberta ? "Esconder a caixa" : "Prefiro colar numa caixa"}</button>
          </div>
        </Agora>
      )}
      {aMao && (
        <label className="block text-xs">O navegador não deixou copiar. Selecione este texto e copie.
          <textarea readOnly rows={5} value={aMao} onFocus={(e) => e.target.select()} className={`${campo} mt-1`} />
        </label>
      )}
      {caixaAberta && (
        <div className={caixa}>
          <label className="mb-2 block" htmlFor="resposta-gpt">Cole aqui a resposta do ChatGPT.</label>
          <textarea id="resposta-gpt" rows={6} className={`${campo} font-mono text-xs`} value={texto} onChange={(e) => setTexto(e.target.value)} />
          <button className={`${btnForte} mt-2`} disabled={texto.trim().length < 5} onClick={(e) => void conferir(texto, janelaDe(e))}>Conferir e seguir</button>
        </div>
      )}
      {comecou && !completa && proxima && <button className="self-start text-xs underline" onClick={() => { ir(proxima.n); setRecado(null); }}>Seguir sem os {pendentes.length} que faltaram</button>}
    </div>
  );

  return (
    <div className="grid gap-5 text-sm md:grid-cols-[240px_1fr]">
      <div>
        <p className="font-bold">{feitas} de {sessao.rodadas.length} rodadas</p>
        <div className="my-2 h-2 rounded-full bg-[var(--bg-secondary)]"><div className="h-2 rounded-full bg-[#7C3AED]" style={{ width: `${(feitas / sessao.rodadas.length) * 100}%` }} /></div>
        {minutos > 0 && <p className="mb-2 text-xs text-[var(--text-muted)]">No seu ritmo, faltam uns {minutos} min.</p>}
        <ul className="flex flex-col gap-1">
          {sessao.rodadas.map((x) => (
            <li key={x.n}>
              <button onClick={() => { ir(x.n); setRecado(null); }} disabled={x.n > 0 && !sessao.codigosVistos?.length} aria-current={x.n === r.n ? "true" : undefined}
                className={`w-full rounded-lg px-2 py-1.5 text-left text-xs disabled:opacity-40 ${x.n === r.n ? "bg-[#F5F3FF] font-bold text-[#6D28D9]" : "hover:bg-[var(--bg-secondary)]"}`}>
                {terminou(sessao, x) ? "✔" : "○"} {x.titulo}
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-[var(--text-muted)]">As primeiras são as que mais importam. Pode parar quando quiser e decidir com o que já tem.</p>
      </div>
      <div className="flex flex-col gap-4">
        <div>
          <h3 className="text-base font-bold">{r.titulo}</h3>
          <p className="text-[var(--text-secondary)]">{r.porque}{r.refs.length ? ` São ${r.refs.length}.` : ""}</p>
        </div>
        {janela ? (
          <>
            <p className={caixa}>As instruções estão na janelinha. Feche a janelinha para voltar a usar por aqui.</p>
            {createPortal(<div className="min-h-screen bg-[var(--bg-card)] p-4"><p className="mb-2 text-xs font-bold text-[#6D28D9]">{feitas} de {sessao.rodadas.length} · {r.titulo}</p>{guia}</div>, janela.document.body)}
          </>
        ) : guia}
        {temJanelinha && !janela && (
          <button className="self-start text-xs underline" onClick={async () => {
            try { const w = await abrirJanelinha(); w.addEventListener("pagehide", () => setJanela(null)); setJanela(w); }
            catch { setRecado({ bom: false, texto: "O navegador não deixou abrir a janelinha. Continue por aqui." }); }
          }}>📌 Deixar as instruções por cima do ChatGPT</button>
        )}
        {avisos && (
          <div className="rounded-lg bg-[#FEF3C7] p-3 text-[#92400E]">
            <p className="text-xs font-bold">Sobre a resposta de “{avisos.titulo}”</p>
            {avisos.leitura.avisos.map((a, i) => <p key={i}>⚠ {a}</p>)}
            {avisos.leitura.recusadas.length > 0 && (
              <details>
                <summary>{avisos.leitura.recusadas.length} resposta(s) sem valor</summary>
                <ul className="mt-1 text-xs">{avisos.leitura.recusadas.map((x, i) => <li key={i}>{x.ref}: {x.porque}</li>)}</ul>
              </details>
            )}
          </div>
        )}
        {sessao.codigosVistos && inventario && !naoVistas.length && <p className="text-xs text-[#047857]">Ele provou que viu todas as {folhasDe(sessao).length} folhas e {vistos.size} de {sessao.paginas.length} imagens.</p>}
        {Object.keys(sessao.respostas).length > 0 && proxima && <button className={`${btnLeve} self-start`} onClick={aoDecidir}>Parar e ver as divergências</button>}
      </div>
    </div>
  );
}

// ── 4. Decidir ───────────────────────────────────────────────────────────────

function LinhaProva({ prova, r, sessao }: { prova: Prova; r: Resposta; sessao: Sessao }) {
  return (
    <div className="text-xs">
      <p style={{ color: PROVA[prova].cor }} className="font-bold">{PROVA[prova].texto}</p>
      {(r.doc || r.trecho) && <p className="text-[var(--text-muted)]">{ondeEsta(sessao, r)}{r.trecho ? `: “${r.trecho}”` : ""}</p>}
    </div>
  );
}

function LinhaCruzamento({ x, sessao, visto }: { x: Cruzamento; sessao: Sessao; visto?: () => void }) {
  return (
    <li className={caixa}>
      <p className="font-bold">{x.titulo}</p>
      {x.alertas.map((a) => <p key={a} className="mt-1 text-[#B91C1C]">⚠ {a}</p>)}
      <ul className="mt-2 flex flex-col gap-1">
        {x.valores.map((v) => (
          <li key={v.rotulo}>
            {v.rotulo}: <b>{v.valor ?? "não leu"}</b>{!v.valor && v.motivo ? <span className="text-xs text-[var(--text-muted)]"> ({v.motivo})</span> : null}
            {v.prova && v.resposta && <LinhaProva prova={v.prova} r={v.resposta} sessao={sessao} />}
          </li>
        ))}
      </ul>
      {visto && <button className="mt-1 text-xs underline" onClick={visto}>Já vi, tirar da lista</button>}
    </li>
  );
}

function CartaoAchado({ a, sessao, encerrada, ocupado, aceitar, recusar }: {
  a: Achado; sessao: Sessao; encerrada: boolean; ocupado: boolean; aceitar: () => Promise<void>; recusar: () => void;
}) {
  const [conferi, setConferi] = useState(false);
  const seguro = a.prova === "encontrado";
  return (
    <li className={`rounded-lg border p-4 ${a.gravidade === "GRAVE" ? "border-[#DC2626]" : "border-[var(--border)]"}`}>
      <p className="text-xs text-[var(--text-muted)]">{a.gravidade === "GRAVE" ? `${a.indefere ? "⛔ Item que leva a indeferimento · " : "🔴 Pode ser irregularidade que passou · "}` : ""}{a.ref} · {a.grupo}</p>
      <p className="mt-1 whitespace-pre-line">{a.texto}</p>
      <p className="mt-2">Você: <b>{ROTULO[a.atual] ?? a.atual}</b> · ChatGPT: <b>{ROTULO[a.proposta]}</b></p>
      <p className="mt-1">{a.resposta.motivo}</p>
      <div className="mt-2"><LinhaProva prova={a.prova} r={a.resposta} sessao={sessao} /></div>
      <LinhaTira t={a.desempate} />
      {a.mudouDepois && <p className="mt-1 text-xs text-[#B45309]">Você mudou esta marca depois de montar o kit.</p>}
      {!encerrada && (
        <div className="mt-3 flex flex-col gap-2">
          {a.proposta === "nao_conforme" && <p className="text-xs text-[var(--text-secondary)]">No despacho sai o texto do próprio checklist. Para completar, escreva depois na observação da aba.</p>}
          {!seguro && <Marcar valor={conferi} trocar={setConferi}>Conferi no documento e é isso mesmo.</Marcar>}
          <div className="flex gap-2">
            <button className={btnForte} disabled={ocupado || (!seguro && !conferi)} onClick={() => void aceitar()}>
              Mudar para {ROTULO[a.proposta]}
            </button>
            <button className={btnLeve} disabled={ocupado} onClick={recusar}>Manter como está</button>
          </div>
        </div>
      )}
    </li>
  );
}

function Decidir({ sessao, mudar, textos, setTextos, termos, itens, marcas, ficha: dados, encerrada, aoAceitar, aoPerguntar, aoEncerrar, setErro }: {
  sessao: Sessao; mudar: (s: Sessao) => void; textos: TextoDasFolhas | null; setTextos: (t: TextoDasFolhas) => void; termos: string[];
  itens: Item[]; marcas: Marcas; ficha: Record<string, any>; encerrada: boolean;
  aoAceitar: Props["aoAceitar"]; aoPerguntar: (rodada?: number) => void; aoEncerrar: () => void; setErro: (e: string) => void;
}) {
  const pasta = useRef<HTMLInputElement>(null);
  const [lendo, setLendo] = useState(false);
  const [gravando, setGravando] = useState(false);
  const c = useMemo(() => comparar(sessao, marcas, dados, textos), [sessao, marcas, dados, textos]);
  // Item que saiu do checklist depois do kit: não há onde marcar, mas não pode sumir calado.
  const saiu = c.achados.filter((a) => !itens.some((i) => i.id === a.itemId));
  const abertos = c.achados.filter((a) => !sessao.decisoes[a.ref] && !saiu.includes(a));
  const [pos, setPos] = useState(0);
  const [todas, setTodas] = useState(false);
  const [semTeima, setSemTeima] = useState(false);
  const vez = Math.min(pos, Math.max(0, abertos.length - 1));
  const cruzamentos = c.cruzamentos.filter((x) => !sessao.decisoes[x.id]);
  const comAlerta = cruzamentos.filter((x) => x.alertas.length), semAlerta = cruzamentos.filter((x) => !x.alertas.length);
  const ficha = c.ficha.filter((x) => !sessao.decisoes[x.campo]);
  // Duas gravações ao mesmo tempo: a segunda não pode partir da sessão de antes da primeira.
  const atual = useRef(sessao);
  useEffect(() => { atual.current = sessao; }, [sessao]);
  const trocar = (f: (s: Sessao) => Sessao) => { atual.current = f(atual.current); mudar(atual.current); };
  const decidir = (ref: string, d: Sessao["decisoes"][string]) => trocar((s) => ({ ...s, decisoes: { ...s.decisoes, [ref]: d } }));
  const semProva = c.semProva.filter((x) => !sessao.decisoes[`prova:${x.ref}`]);
  const semTira = [...abertos.filter((a) => !a.desempate).map((a) => a.ref), ...ficha.filter((x) => !x.desempate).map((x) => x.campo)];
  const deNovo = semSegundaChance(sessao, c.naoVerificou.map((x) => x.ref));
  useEffect(() => { pasta.current?.setAttribute("webkitdirectory", ""); });

  function perguntarMais(novas: Rodada[]) {
    if (!novas.length) return;
    mudar({ ...sessao, rodadas: [...sessao.rodadas, ...novas] });
    aoPerguntar(novas[0].n);
  }
  const outras = comAlerta.length + ficha.length + semProva.length;
  const agora = semTira.length && !semTeima && !encerrada
    ? { titulo: `Faça o tira-teima (${semTira.length})`, corpo: "Pergunto de novo só estas divergências, em uma conversa nova. Se ele repetir a resposta e provar onde viu, dá para confiar mais. Evita você conferir à toa." }
    : abertos.length ? { titulo: `Decida ${abertos.length === 1 ? "a divergência" : `as ${abertos.length} divergências, uma por vez`}`, corpo: "Olhe a folha que ele citou antes de mudar qualquer coisa." }
    : outras ? { titulo: `Olhe os ${outras} ponto(s) das listas abaixo`, corpo: "Nada disso muda sozinho. Tire da lista o que já conferiu." }
    : deNovo.length && !encerrada ? { titulo: `Peça que ele olhe de novo (${deNovo.length})`, corpo: "São os que ele não conseguiu verificar. Volte à conversa principal do ChatGPT, onde estão o kit e as primeiras rodadas." }
    : { titulo: "Baixe o resumo e encerre", corpo: "O resumo fica no seu computador, com as respostas, as provas, as suas decisões e o tempo gasto." };

  return (
    <div className="flex flex-col gap-4 text-sm">
      <Agora titulo={agora.titulo}>
        <p>{agora.corpo}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {agora.titulo.startsWith("Faça") && <><button className={btnForte} onClick={() => perguntarMais(montarDesempate(sessao, semTira))}>Fazer o tira-teima</button><button className={btnLeve} onClick={() => setSemTeima(true)}>Decidir sem ele</button></>}
          {agora.titulo.startsWith("Peça") && <button className={btnForte} onClick={() => perguntarMais(montarNovaTentativa(sessao, deNovo))}>Preparar a pergunta</button>}
        </div>
      </Agora>
      <div className={caixa}>
        <p className="font-bold">{abertos.length} divergência(s) para decidir</p>
        <p className="text-[var(--text-secondary)]">
          Ele respondeu {c.respondidos} de {c.total}: concordou com você em {c.concorda} ({c.concorda - c.soPalavra} com trecho que achei no PDF e {c.soPalavra} só pela palavra dele), concordou sem prova em {c.semProva.length} e não conseguiu verificar {c.naoVerificou.length}.
        </p>
      </div>
      {saiu.length > 0 && <p className="rounded-lg bg-[#FEF3C7] p-3 text-[#92400E]">{saiu.length} divergência(s) são de itens que saíram do checklist depois do kit: {saiu.map((a) => `${a.ref} ${a.texto.slice(0, 80)}`).join(" · ")}. Não há o que marcar.</p>}
      {!textos && (
        <div className={caixa}>
          <p className="mb-2">O texto dos PDFs não está mais guardado aqui. Escolha a pasta de novo para eu procurar os trechos.</p>
          <input ref={pasta} type="file" multiple disabled={lendo} aria-label="Pasta do processo" onChange={async (e) => {
            const fs = Array.from(e.target.files ?? []).filter((f) => !f.name.startsWith("._"));
            if (!fs.length) return;
            setLendo(true); setErro("");
            try {
              const r = await relerTextos(fs, sessao.docs);
              if (r.faltaram.length) setErro(`Não achei na pasta: ${r.faltaram.join(", ")}.`);
              if (Object.keys(r.textos).length) setTextos(r.textos);
            } catch (x: any) { setErro(`Não consegui ler a pasta: ${x?.message ?? x}`); } finally { setLendo(false); }
          }} />
          {lendo && <p aria-live="polite" className="mt-1 text-xs">Lendo os arquivos…</p>}
        </div>
      )}
      {comAlerta.length > 0 && (
        <div>
          <h3 className="mb-1 font-bold">Áreas, datas e números que não batem</h3>
          <p className="mb-2 text-xs text-[var(--text-muted)]">Ele leu cada valor e o URBIS comparou. Confira na folha antes de corrigir o LIP ou o checklist.</p>
          <ul className="flex flex-col gap-2">{comAlerta.map((x) => <LinhaCruzamento key={x.id} x={x} sessao={sessao} visto={() => decidir(x.id, "visto")} />)}</ul>
        </div>
      )}
      {semAlerta.length > 0 && (
        <details className={caixa}>
          <summary className="cursor-pointer font-bold">{semAlerta.length} valor(es) sem divergência ou que ele não leu</summary>
          <ul className="mt-2 flex flex-col gap-2">{semAlerta.map((x) => <LinhaCruzamento key={x.id} x={x} sessao={sessao} />)}</ul>
        </details>
      )}
      {abertos.length > 0 && (
        <div>
        <div className="mb-2 flex flex-wrap items-center gap-3">
          <b>{todas ? "Todas as divergências" : `Divergência ${vez + 1} de ${abertos.length}`}</b>
          {!todas && abertos.length > 1 && <>
            <button className="text-xs underline disabled:opacity-40" disabled={vez === 0} onClick={() => setPos(vez - 1)}>Anterior</button>
            <button className="text-xs underline disabled:opacity-40" disabled={vez >= abertos.length - 1} onClick={() => setPos(vez + 1)}>Deixar para depois</button>
          </>}
          <button className="text-xs underline" onClick={() => setTodas((v) => !v)}>{todas ? "Ver uma por vez" : "Ver todas"}</button>
        </div>
        <ul className="flex flex-col gap-3">
          {(todas ? abertos : abertos.slice(vez, vez + 1)).map((a) => (
            <CartaoAchado key={`${a.ref}-${a.proposta}`} a={a} sessao={sessao} ocupado={gravando} encerrada={encerrada}
              recusar={() => decidir(a.ref, "recusado")}
              aceitar={async () => {
                // Uma gravação por vez: a seguinte precisa partir do que esta deixou.
                setErro(""); setGravando(true);
                try {
                const gravou = await aoAceitar({
                  itemId: a.itemId, ref: a.ref, status: a.proposta,
                  prova: ocultarPessoais(`${a.resposta.motivo} (${ondeEsta(sessao, a.resposta)})`, termos).slice(0, 300),
                });
                if (gravou) decidir(a.ref, "aceito");
                else setErro(`O item ${a.ref} não foi gravado: o servidor não confirmou. A marca continua como estava. Tente de novo.`);
                } finally { setGravando(false); }
              }} />
          ))}
        </ul>
        </div>
      )}
      {ficha.length > 0 && (
        <div>
          <h3 className="mb-1 font-bold">Valores da ficha que ele leu diferente</h3>
          <p className="mb-2 text-xs text-[var(--text-muted)]">Se ele tiver razão, corrija no LIP. Nada muda por aqui.</p>
          <ul className="flex flex-col gap-2">{ficha.map((x) => (
            <li key={x.campo} className={caixa}><p><b>{x.rotulo}</b>: no LIP “{x.anotado}”, ele leu “{x.resposta.correto}”</p><LinhaProva prova={x.prova} r={x.resposta} sessao={sessao} /><LinhaTira t={x.desempate} /><button className="mt-1 text-xs underline" onClick={() => decidir(x.campo, "visto")}>Já vi, tirar da lista</button></li>
          ))}</ul>
        </div>
      )}
      {semProva.length > 0 && (
        <div>
          <h3 className="mb-1 font-bold">Concordou, mas a prova não existe ({semProva.length})</h3>
          <p className="mb-2 text-xs text-[var(--text-muted)]">Ele disse o mesmo que você, só que citou algo que não achei. Não conte como conferido: olhe você.</p>
          <ul className="flex flex-col gap-2">{semProva.map((x) => (
            <li key={x.ref} className={caixa}><p><b>{x.ref}</b> {x.texto.slice(0, 200)}{ROTULO[x.marca] ? ` · ${ROTULO[x.marca]}` : ""}</p><LinhaProva prova={x.prova} r={x.resposta} sessao={sessao} /><button className="mt-1 text-xs underline" onClick={() => decidir(`prova:${x.ref}`, "visto")}>Já conferi, tirar da lista</button></li>
          ))}</ul>
        </div>
      )}
      {c.naoVerificou.length > 0 && (
        <details className={caixa}>
          <summary className="cursor-pointer font-bold">{c.naoVerificou.length} que ele não conseguiu verificar</summary>
          <ul className="mt-2 flex flex-col gap-1 text-xs">{c.naoVerificou.map((x) => <li key={x.ref}><b>{x.ref}</b> {x.texto.slice(0, 160)}{x.motivo ? ` — ${x.motivo}` : ""}</li>)}</ul>
        </details>
      )}
      {sessao.comVoce.length > 0 && (
        <details className={caixa}>
          <summary className="cursor-pointer font-bold">{sessao.comVoce.length} item(ns) que ficaram só com você</summary>
          <p className="mt-1 text-xs text-[var(--text-muted)]">Pedem para anexar documento. O ChatGPT não recebe o processo inteiro, então não foi perguntado.</p>
          <ul className="mt-2 flex flex-col gap-1 text-xs">{sessao.comVoce.map((x) => <li key={x.ref}><b>{x.ref}</b> {x.texto.slice(0, 200)} · {ROTULO[x.sistema]}</li>)}</ul>
        </details>
      )}
      <div className="flex flex-wrap gap-2 border-t border-[var(--border)] pt-4">
        <button className={btnLeve} onClick={() => aoPerguntar()}>Voltar às perguntas</button>
        <button className={btnLeve} onClick={() => baixar(new Blob(["\ufeff", resumoEmTexto(sessao, dados, textos, termos)], { type: "text/plain;charset=utf-8" }), `contra-analise_${sessao.codigo}_${sessao.pacote}.txt`)}>⬇️ Baixar o resumo</button>
        <button className={btnLeve} onClick={aoEncerrar}>Encerrar e apagar deste computador</button>
      </div>
      <p className="text-xs text-[var(--text-muted)]">Ao encerrar, o kit e as respostas saem deste computador. Apague também a conversa no ChatGPT e o arquivo do kit na pasta de downloads.</p>
    </div>
  );
}
