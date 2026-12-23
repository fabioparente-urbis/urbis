"use client";
/**
 * Contra-análise guiada com o ChatGPT — EXCLUSIVA da Regularização SEI (Slot 1). Só computador.
 * O analista usa o ChatGPT dele, no site; aqui o URBIS prepara o kit, dá cada mensagem pronta, confere
 * cada resposta e mostra as divergências. Nada é aplicado sozinho e nenhum documento vai ao servidor.
 * Regras do slot: lib/regularizacaoSei/contraAnalise/regras.ts.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { guardarCopia, lerCopia } from "@/lib/offline/armazem";
import {
  camposNaoPerguntados, codigoAleatorio, comparar, lerResposta, mensagemDaRodada, montarDesempate, montarRodadas, nomesParaOcultar,
  ocultarPessoais, ondeEsta, resumoEmTexto, VERSAO_ROTINA, type Achado, type Cruzamento, type ItemChecklist as Item, type Leitura, type Prova, type Resposta,
  type Rodada, type Sessao, type TextoDasFolhas,
} from "@/lib/regularizacaoSei/contraAnalise/rotina";
import { documentosQueFaltam, ehProjeto, SLOT } from "@/lib/regularizacaoSei/contraAnalise/regras";
import {
  arquivosNaoLidos, cobrirFolha, escolherArquivos, kitEmImagens, kitEmPdf, prepararKit, relerTextos, tirarFolha, type Candidato, type Corte, type Kit,
} from "@/lib/regularizacaoSei/contraAnalise/kit";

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

function Marcar({ valor, trocar, children }: { valor: boolean; trocar: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-2 text-sm">
      <input type="checkbox" checked={valor} onChange={(e) => trocar(e.target.checked)} className="mt-1" />
      <span>{children}</span>
    </label>
  );
}

function BotaoCopiar({ texto, rotulo, aoCopiar }: { texto: () => string; rotulo: string; aoCopiar?: () => void }) {
  const [estado, setEstado] = useState<"" | "ok" | "erro">("");
  return (
    <>
      <button className={btnForte} onClick={async () => {
        try { await navigator.clipboard.writeText(texto()); setEstado("ok"); aoCopiar?.(); } catch { setEstado("erro"); }
        setTimeout(() => setEstado((s) => (s === "ok" ? "" : s)), 2500);
      }}>{estado === "ok" ? "✔ Copiado" : rotulo}</button>
      {estado === "erro" && (
        <textarea readOnly value={texto()} onFocus={(e) => e.target.select()} rows={5} className={`${campo} mt-2`}
          aria-label="O navegador não deixou copiar. Selecione o texto e copie." />
      )}
    </>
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
  const [revisado, setRevisado] = useState(false);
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
      const g = (id ? await lerCopia(id, TIPO_COPIA, idCopia) : null)?.dados as Guardado | null | undefined;
      if (!vivo) return;
      setUid(id);
      if (proc?.ok) setFicha(proc.data?.dados ?? {});
      else setErro(`Não consegui ler a ficha do LIP: ${proc?.erro ?? "sem conexão"}.`);
      if (g?.sessao?.versao === VERSAO_ROTINA && Date.now() - g.sessao.criadoEm < VALIDADE) {
        setSessao(g.sessao); setTermos(g.termos ?? []);
        setPasso(g.sessao.codigosVistos ? 2 : 1);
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

  function recomecar(pergunta: string) {
    if (!window.confirm(pergunta)) return false;
    if (uid) void guardarCopia(uid, TIPO_COPIA, idCopia, null);
    setSessao(null); setKit(null); setTextos(null); setTermos([]); setPasso(0); setRevisado(false);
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
            // Com o kit aberto, só avança depois de passar por todas as folhas.
            const pode = i === 0 || (!!sessao && (!kit || revisado));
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
              <Preparar {...p} ficha={ficha} sessao={sessao} kit={kit} setErro={setErro} revisado={revisado}
                aoMontar={(s, k, t) => { guardar(s, t); setKit(k); setTextos(k.textos); setRevisado(false); }}
                aoMudarKit={(k) => { setKit(k); if (sessao) mudar({ ...sessao, docs: k.docs, paginas: k.paginas, tiradas: k.tiradas }); }} aoRevisar={() => setRevisado(true)}
                aoRecomecar={() => recomecar("Apagar esta contra-análise e começar outra?")} aoSeguir={() => setPasso(1)} />
            ) : passo === 1 && sessao ? <Abrir aoSeguir={() => setPasso(2)} />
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
  ficha: Record<string, any> | null; sessao: Sessao | null; kit: Kit | null; revisado: boolean; setErro: (e: string) => void;
  aoMontar: (s: Sessao, k: Kit, termos: string[]) => void; aoMudarKit: (k: Kit) => void; aoRevisar: () => void;
  aoRecomecar: () => void; aoSeguir: () => void;
}) {
  const [lista, setLista] = useState<Candidato[]>([]);
  const [naoLidos, setNaoLidos] = useState<string[]>([]);
  const [medidas, setMedidas] = useState("");
  const [nomes, setNomes] = useState("");
  const [andamento, setAndamento] = useState("");
  const [baixou, setBaixou] = useState(false);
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
    setErro(""); setAndamento("Salvando o MAC…"); setBaixou(false);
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
        <p>O kit desta contra-análise já foi montado. Continue de onde parou nos próximos passos.</p>
        <p className="text-[var(--text-muted)]">Se perdeu o arquivo do kit, é preciso começar outra: os códigos mudam a cada montagem.</p>
        <div className="flex gap-2">
          <button className={btnForte} onClick={p.aoSeguir}>Continuar</button>
          <button className={btnLeve} onClick={p.aoRecomecar}>Começar outra</button>
        </div>
      </div>
    );
  }

  if (p.kit && p.sessao) {
    const kit = p.kit;
    if (!p.revisado) return <Revisar kit={kit} mudar={p.aoMudarKit} aoTerminar={p.aoRevisar} aoRecomecar={p.aoRecomecar} setErro={setErro} />;
    return (
      <div className="flex flex-col gap-4 text-sm">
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
            try { baixar(await kitEmPdf(kit), `kit_${codigo}_${p.sessao!.pacote}.pdf`); setBaixou(true); } catch (e: any) { setErro(`Não consegui gerar o PDF: ${e?.message ?? e}`); }
          }}>⬇️ Baixar o kit</button>
          <button className={btnForte} disabled={!baixou} onClick={p.aoSeguir}>Continuar</button>
          <button className={btnLeve} onClick={p.aoRecomecar}>Refazer o kit</button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 text-sm">
      {pendentes > 0 && <p className="rounded-lg bg-[#FEF3C7] p-3 text-[#92400E]">Ainda há {pendentes} item(ns) sem resposta no MAC. Funciona melhor com o checklist todo respondido, mas pode seguir.</p>}
      <div>
        <p className="mb-2 font-bold">Escolha a pasta do processo</p>
        <input ref={pasta} type="file" multiple aria-label="Pasta do processo" className="text-sm"
          onChange={(e) => { const fs = Array.from(e.target.files ?? []); setLista(escolherArquivos(fs)); setNaoLidos(arquivosNaoLidos(fs)); }} />
        <p className="mt-1 text-xs text-[var(--text-muted)]">Os arquivos não saem do seu computador nesta etapa.</p>
      </div>
      {lista.length > 0 && (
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
      {naoLidos.length > 0 && (
        <div className="rounded-lg bg-[#FEF3C7] p-3 text-[#92400E]">
          <p><b>{naoLidos.length} arquivo(s) da pasta não podem ir</b>, porque não são PDF, JPG nem PNG. Se algum importar, salve como PDF e escolha a pasta de novo.</p>
          <p className="mt-1 max-h-24 overflow-y-auto break-all text-xs">{naoLidos.join(" · ")}</p>
        </div>
      )}
      {faltam.length > 0 && (
        <div className="rounded-lg bg-[#FEF3C7] p-3 text-[#92400E]">
          <p className="font-bold">Não estão marcados, e esta ficha pede:</p>
          <ul className="mt-1 list-disc pl-5">{faltam.map((d) => <li key={d.nome}><b>{d.nome}</b>: {d.porque}</li>)}</ul>
          <p className="mt-1 text-xs">Se não existir no processo, siga assim mesmo: ele vai dizer que não conseguiu verificar.</p>
        </div>
      )}
      {(fora.x.length > 0 || fora.np.length > 0) && (
        <details className={caixa}>
          <summary className="cursor-pointer">Da ficha, não serão perguntados: {fora.x.length} campo(s) com X (pendência sua) e {fora.np.length} com NP</summary>
          {fora.x.length > 0 && <p className="mt-2 text-xs"><b>X:</b> {fora.x.join(", ")}</p>}
          {fora.np.length > 0 && <p className="mt-1 text-xs"><b>NP:</b> {fora.np.join(", ")}</p>}
        </details>
      )}
      <label className="block">
        <span className="font-bold">Dados da matrícula</span>
        <span className="block text-xs text-[var(--text-muted)]">A matrícula não vai para o ChatGPT. Digite área, medidas e, se houver, data e área da averbação. Sem nomes.</span>
        <textarea rows={2} className={`${campo} mt-1`} value={medidas} onChange={(e) => setMedidas(e.target.value)} placeholder="Terreno 533,00 m²; frente 25,00 m; averbação de 10/03/1988 com 120,00 m²" />
      </label>
      <label className="block">
        <span className="font-bold">Nomes de pessoas para cobrir</span>
        <span className="block text-xs text-[var(--text-muted)]">Um por linha: proprietário, parentes, vizinhos, quem recebeu o fiscal. Não coloque o autor nem o responsável técnico: o ChatGPT precisa comparar esses nomes entre ART, RRT, laudo e carimbo.</span>
        <textarea rows={2} className={`${campo} mt-1`} value={nomes} onChange={(e) => setNomes(e.target.value)} />
      </label>
      {lista.length > 0 && !temProjeto && <p className="text-[#B45309]">Marque o levantamento arquitetônico: sem ele não há o que conferir.</p>}
      <div className="flex items-center gap-3">
        <button className={btnForte} disabled={!temProjeto || !ficha || !!andamento} onClick={montar}>{andamento ? "⏳ Montando…" : "Montar o kit"}</button>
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
function Revisar({ kit, mudar, aoTerminar, aoRecomecar, setErro }: {
  kit: Kit; mudar: (k: Kit) => void; aoTerminar: () => void; aoRecomecar: () => void; setErro: (e: string) => void;
}) {
  // A lista nasce com o kit e não muda quando uma folha sai: senão a posição pularia uma folha.
  const [folhas] = useState(() => kit.imagens.filter((im) => im.corte.w === 1 && im.corte.h === 1).map((im) => ({ doc: im.doc, folha: im.folha })));
  const [i, setI] = useState(0);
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
    if (k !== kit) mudar(k);
    setTarjas([]); setRiscando(null);
    if (i + 1 < folhas.length) { setI(i + 1); area.current?.parentElement?.scrollTo(0, 0); } else aoTerminar();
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
      <p>Arraste o mouse sobre nome, CPF, RG, endereço de morador, telefone, assinatura, rosto ou placa para cobrir. O nome dos profissionais e do fiscal pode ficar.</p>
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

function Abrir({ aoSeguir }: { aoSeguir: () => void }) {
  const [feito, setFeito] = useState([false, false, false]);
  const trocar = (i: number) => (v: boolean) => setFeito((f) => f.map((x, j) => (j === i ? v : x)));
  return (
    <div className="flex flex-col gap-4 text-sm">
      <p>Faça estes passos no ChatGPT e marque cada um.</p>
      <div className={`${caixa} flex flex-col gap-4`}>
        <Marcar valor={feito[0]} trocar={trocar(0)}>
          <b>Desligue o uso dos seus dados.</b> No ChatGPT: Configurações → Controles de dados → “Melhorar o modelo para todos” (em inglês, “Improve the model for everyone”). Basta fazer uma vez.
        </Marcar>
        <Marcar valor={feito[1]} trocar={trocar(1)}>
          <b>Abra uma conversa nova</b>, fora de qualquer Projeto. Conversa antiga mistura um processo com outro.
        </Marcar>
        <Marcar valor={feito[2]} trocar={trocar(2)}>
          <b>Anexe só o kit</b> que você baixou aqui. Não anexe os PDFs originais: eles têm dado pessoal sem tarja.
        </Marcar>
      </div>
      <p className="text-[var(--text-muted)]">Escolha o modelo mais capaz do seu plano. Ele demora mais e erra menos.</p>
      <div className="flex gap-2">
        <a className={btnLeve} href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">Abrir o ChatGPT ↗</a>
        <button className={btnForte} disabled={feito.includes(false)} onClick={aoSeguir}>Continuar</button>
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

function Perguntar({ sessao, inicio, mudar, kit, aoDecidir }: { sessao: Sessao; inicio?: number; mudar: (s: Sessao) => void; kit: Kit | null; aoDecidir: () => void }) {
  const [n, setN] = useState(() => inicio ?? sessao.rodadas.find((r) => !terminou(sessao, r))?.n ?? 0);
  const [texto, setTexto] = useState("");
  const [leitura, setLeitura] = useState<Leitura | null>(null);
  const r = sessao.rodadas.find((x) => x.n === n) ?? sessao.rodadas[0];
  const pendentes = r.tipo === "inventario" ? [] : faltamNa(sessao, r);
  const comecou = pendentes.length < r.refs.length;
  const feitas = sessao.rodadas.filter((x) => terminou(sessao, x)).length;
  const inventario = r.tipo === "inventario";
  const vistos = new Set(sessao.codigosVistos ?? []);
  const folhas = [...new Map(sessao.paginas.map((x) => [`${x.doc}|${x.folha}`, x])).values()];
  const naoVistas = sessao.codigosVistos
    ? folhas.filter((f) => !sessao.paginas.some((x) => x.doc === f.doc && x.folha === f.folha && vistos.has(x.codigo))) : [];

  function ir(novo: number) { setN(novo); setTexto(""); setLeitura(null); }

  function conferir() {
    const l = lerResposta(sessao, r, texto);
    setLeitura(l);
    if (!l.ok) return;
    if (l.codigos) mudar({ ...sessao, codigosVistos: [...new Set([...(sessao.codigosVistos ?? []), ...l.codigos])] });
    else mudar({ ...sessao, respostas: { ...sessao.respostas, [r.n]: { ...(sessao.respostas[r.n] ?? {}), ...l.respostas } } });
    setTexto("");
  }

  const proxima = sessao.rodadas.find((x) => x.n > r.n && !terminou(sessao, x)) ?? sessao.rodadas.find((x) => x.n !== r.n && !terminou(sessao, x));

  return (
    <div className="grid gap-5 text-sm md:grid-cols-[240px_1fr]">
      <div>
        <p className="mb-2 font-bold">{feitas} de {sessao.rodadas.length} rodadas</p>
        <ul className="flex flex-col gap-1">
          {sessao.rodadas.map((x) => (
            <li key={x.n}>
              <button onClick={() => ir(x.n)} disabled={x.n > 0 && !sessao.codigosVistos?.length} aria-current={x.n === r.n ? "true" : undefined}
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
        {(inventario || pendentes.length > 0) ? (
          <>
            <div className={caixa}>
              <p className="mb-2"><b>1.</b> Copie a mensagem e envie no ChatGPT{r.tipo === "desempate" ? <b>, em uma conversa NOVA, com o kit anexado de novo</b> : inventario ? ", junto com o kit" : ", na mesma conversa"}.</p>
              <BotaoCopiar key={`${r.n}-${pendentes.length}`} rotulo={comecou && !inventario ? `📋 Copiar só os ${pendentes.length} que faltaram` : "📋 Copiar a mensagem"}
                texto={() => mensagemDaRodada(sessao, r, comecou && !inventario ? pendentes : undefined)} />
            </div>
            <div className={caixa}>
              <label className="mb-2 block" htmlFor="resposta-gpt"><b>2.</b> Quando ele terminar, copie a resposta e cole aqui.</label>
              <textarea id="resposta-gpt" rows={6} className={`${campo} font-mono text-xs`} value={texto} onChange={(e) => { setTexto(e.target.value); setLeitura(null); }} />
              <button className={`${btnForte} mt-2`} disabled={texto.trim().length < 5} onClick={conferir}>Conferir a resposta</button>
            </div>
          </>
        ) : <p className="rounded-lg bg-[#ECFDF5] p-3 text-[#047857]">✔ Todas as respostas desta rodada chegaram.</p>}

        <div aria-live="polite" className="flex flex-col gap-2">
          {leitura && !leitura.ok && <p className="rounded-lg bg-[#FEF2F2] p-3 text-[#B91C1C]">{leitura.erro}</p>}
          {leitura?.ok && leitura.avisos.map((a, i) => <p key={i} className="rounded-lg bg-[#FEF3C7] p-3 text-[#92400E]">⚠ {a}</p>)}
          {leitura?.ok && leitura.recusadas.length > 0 && (
            <details className="rounded-lg bg-[#FEF3C7] p-3 text-[#92400E]">
              <summary>{leitura.recusadas.length} resposta(s) sem valor</summary>
              <ul className="mt-1 text-xs">{leitura.recusadas.map((x, i) => <li key={i}>{x.ref}: {x.porque}</li>)}</ul>
            </details>
          )}
          {!inventario && comecou && pendentes.length > 0 && <p>Faltaram {pendentes.length} de {r.refs.length}. Copie de novo, a mensagem já vem só com eles.</p>}
        </div>

        {inventario && sessao.codigosVistos && (
          <div className={`rounded-lg p-3 ${naoVistas.length ? "bg-[#FEF3C7] text-[#92400E]" : "bg-[#ECFDF5] text-[#047857]"}`}>
            <p className="font-bold">Ele provou que viu {folhas.length - naoVistas.length} de {folhas.length} folha(s) e {vistos.size} de {sessao.paginas.length} imagens.</p>
            {naoVistas.length > 0 && (
              <>
                <p className="mt-1">Não viu: {naoVistas.map((f) => `${f.doc} folha ${f.folha}`).join(", ")}. O que ele disser dessas folhas virá marcado para você desconfiar.</p>
                {kit ? (
                  <button className={`${btnLeve} mt-2`} onClick={async () => baixar(await kitEmImagens(kit), `imagens_${sessao.codigo}_${sessao.pacote}.zip`)}>
                    ⬇️ Plano B: baixar as imagens soltas
                  </button>
                ) : <p className="mt-1">Para o plano B (imagens soltas), comece outra contra-análise no passo 1.</p>}
                {kit && <p className="mt-1 text-xs">Abra o arquivo, anexe uma pasta “envio” por vez na mesma conversa e copie a mensagem de novo.</p>}
              </>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {proxima && (terminou(sessao, r) || comecou) && !(inventario && !vistos.size) && (
            <button className={terminou(sessao, r) ? btnForte : btnLeve} onClick={() => ir(proxima.n)}>Próxima rodada</button>
          )}
          {Object.keys(sessao.respostas).length > 0 && <button className={proxima ? btnLeve : btnForte} onClick={aoDecidir}>Ver as divergências</button>}
        </div>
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
      {a.desempate && (
        <p className="mt-1 text-xs font-bold">
          {a.desempate === "confirmou" ? "🔁 Repetiu a mesma resposta em conversa nova" : a.desempate === "mudou" ? "🔁 Mudou de resposta em conversa nova. Desconfie" : "🔁 Em conversa nova, não conseguiu ver"}
        </p>
      )}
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
  const abertos = c.achados.filter((a) => !sessao.decisoes[a.ref]);
  const cruzamentos = c.cruzamentos.filter((x) => !sessao.decisoes[x.id]);
  const comAlerta = cruzamentos.filter((x) => x.alertas.length), semAlerta = cruzamentos.filter((x) => !x.alertas.length);
  const ficha = c.ficha.filter((x) => !sessao.decisoes[x.campo]);
  // Duas gravações ao mesmo tempo: a segunda não pode partir da sessão de antes da primeira.
  const atual = useRef(sessao);
  useEffect(() => { atual.current = sessao; }, [sessao]);
  const trocar = (f: (s: Sessao) => Sessao) => { atual.current = f(atual.current); mudar(atual.current); };
  const decidir = (ref: string, d: Sessao["decisoes"][string]) => trocar((s) => ({ ...s, decisoes: { ...s.decisoes, [ref]: d } }));
  const semProva = c.semProva.filter((x) => !sessao.decisoes[`prova:${x.ref}`]);
  const semTira = abertos.filter((a) => !a.desempate);
  useEffect(() => { pasta.current?.setAttribute("webkitdirectory", ""); });

  function tirarTeima() {
    const r = montarDesempate(sessao, itens, semTira.map((a) => a.ref), termos);
    if (!r) return;
    mudar({ ...sessao, rodadas: [...sessao.rodadas, r] });
    aoPerguntar(r.n);
  }

  return (
    <div className="flex flex-col gap-4 text-sm">
      <div className={caixa}>
        <p className="font-bold">{abertos.length} divergência(s) para decidir</p>
        <p className="text-[var(--text-secondary)]">
          Ele respondeu {c.respondidos} de {c.total}: concordou com você em {c.concorda}, concordou sem prova em {c.semProva.length} e não conseguiu verificar {c.naoVerificou.length}.
        </p>
      </div>
      {!textos && (
        <div className={caixa}>
          <p className="mb-2">Você recarregou a página. Escolha a pasta de novo para eu procurar os trechos no PDF.</p>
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
      {semTira.length > 0 && (
        <div className={caixa}>
          <p className="mb-2"><b>Recomendado: tira-teima.</b> Pergunto de novo só estes itens em uma conversa nova. Se ele repetir a resposta sem ver a anterior, dá para confiar mais.</p>
          <button className={btnLeve} onClick={tirarTeima}>Fazer o tira-teima ({Math.min(semTira.length, 40)})</button>
        </div>
      )}
      {abertos.length > 0 && (
        <ul className="flex flex-col gap-3">
          {abertos.map((a) => (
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
      )}
      {ficha.length > 0 && (
        <div>
          <h3 className="mb-1 font-bold">Valores da ficha que ele leu diferente</h3>
          <p className="mb-2 text-xs text-[var(--text-muted)]">Se ele tiver razão, corrija no LIP. Nada muda por aqui.</p>
          <ul className="flex flex-col gap-2">{ficha.map((x) => (
            <li key={x.campo} className={caixa}><p><b>{x.rotulo}</b>: no LIP “{x.anotado}”, ele leu “{x.resposta.correto}”</p><LinhaProva prova={x.prova} r={x.resposta} sessao={sessao} /><button className="mt-1 text-xs underline" onClick={() => decidir(x.campo, "visto")}>Já vi, tirar da lista</button></li>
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
      <p className="text-xs text-[var(--text-muted)]">Ao encerrar, apague também a conversa no ChatGPT.</p>
    </div>
  );
}
