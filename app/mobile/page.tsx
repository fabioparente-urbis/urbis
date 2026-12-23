"use client";
// Página MOBILE do computador (Fase 1, 18/12/2026): cadastrar e desconectar celular; para o
// Administrador, também ligar/desligar, autorizar pessoas e aprovar aparelhos.
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, Smartphone } from "lucide-react";
import AvisosMobile from "@/components/mobile/AvisosMobile";

type Meu = { id: string; nome: string; situacao: "pendente" | "aprovado"; criado_em: string; ultimo_uso: string | null };
type Convite = { origem_ip: string | null; origem_navegador: string | null; criado_em: string };
type Todo = Meu & { usuario_id: string; mobile_convites: Convite | Convite[] | null };
type Pessoa = { id: string; nome: string; autorizado: boolean; analiseVence?: string | null };
type Estado = { ativo: boolean; autorizado: boolean; admin: boolean; meus: Meu[]; todos?: Todo[]; pessoas?: Pessoa[]; analise?: { ativo: boolean; teto: number } | null };

const ERROS: Record<string, string> = {
  SESSAO_EXPIRADA: "Sua sessão expirou. Entre de novo no URBIS.",
  MOBILE_DESLIGADO: "O acesso pelo celular está desligado.",
  SEM_ACESSO: "O acesso pelo celular ainda não foi liberado para você.",
  NAO_PENDENTE: "Este celular não está mais aguardando aprovação.",
  INDISPONIVEL: "O módulo Mobile ainda não está pronto no banco de dados.",
  TETO_ATINGIDO: "Já há o máximo de pessoas com análise pelo celular. Tire de alguém antes de dar a outra pessoa.",
  SEM_CONSULTA: "Marque primeiro a pessoa em \"Quem pode usar\".",
  PESSOA_INVALIDA: "Esta pessoa não está ativa no URBIS.",
};
const quando = (d: string | null) => (d ? new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "nunca");
const caixa = "bg-[var(--bg-primary)] border border-[var(--border)] rounded-lg shadow-sm p-5 space-y-3";
const botao = "px-4 py-2 rounded-lg text-sm font-semibold border border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] disabled:opacity-50";
const perigo = "px-4 py-2 rounded-lg text-sm font-semibold border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-50";

export default function MobilePage() {
  const router = useRouter();
  const [e, setE] = useState<Estado | null>(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [qr, setQr] = useState<{ img: string; ate: string } | null>(null);
  const [endereco, setEndereco] = useState("");
  const [noCelular, setNoCelular] = useState(false);
  const [agora] = useState(() => Date.now());

  const carregar = useCallback(async () => {
    const j = await fetch("/api/mobile-painel/estado", { cache: "no-store" }).then((r) => r.json()).catch(() => ({}));
    if (j.ok) setE(j); else setErro(ERROS[j.erro] ?? "Não foi possível carregar. Tente de novo.");
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial da tela
  useEffect(() => { setEndereco(window.location.host + "/m"); setNoCelular(/iPhone|iPad|iPod|Android/.test(navigator.userAgent)); carregar(); }, [carregar]);
  useEffect(() => {
    if (!qr) return;
    const t = setTimeout(() => setQr(null), Math.max(0, Date.parse(qr.ate) - Date.now()));
    return () => clearTimeout(t);
  }, [qr]);

  async function enviar(rota: string, corpo: object) {
    setOcupado(true); setErro("");
    const j = await fetch(`/api/mobile-painel/${rota}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) })
      .then((r) => r.json()).catch(() => ({}));
    if (!j.ok) setErro(ERROS[j.erro] ?? "Não foi possível concluir. Tente de novo.");
    await carregar();
    setOcupado(false);
    return j;
  }
  async function cadastrar() {
    const j = await enviar("convite", {});
    if (j.ok) setQr({ img: j.qr, ate: j.expiraEm });
  }
  const derrubar = (a: Meu) => { if (confirm(`Desconectar "${a.nome}"? Ele para de abrir na hora e só volta com novo cadastro.`)) enviar("aparelho", { id: a.id, acao: "derrubar" }); };
  const valida = (p: Pessoa) => !!p.analiseVence && Date.parse(p.analiseVence) > agora;
  const dia = (d: string) => new Date(d).toLocaleDateString("pt-BR");
  function analise(p: Pessoa, conceder: boolean) {
    const texto = !conceder ? `Tirar de ${p.nome} a análise pelo celular? A consulta continua.`
      : valida(p) ? `Renovar por mais 90 dias a análise pelo celular de ${p.nome}?`
      : `Dar a ${p.nome} a análise pelo celular por 90 dias? Os outros Administradores serão avisados.`;
    if (confirm(texto)) enviar("analise", { usuarioId: p.id, conceder });
  }
  const nomeDe = (id: string) => e?.pessoas?.find((p) => p.id === id)?.nome ?? "pessoa inativa";

  return (
    <div className="min-h-screen bg-[var(--bg-secondary)] px-6 py-8 text-[var(--text-primary)]">
      <div className="max-w-3xl mx-auto space-y-5">
        <button onClick={() => router.push("/")} className="inline-flex items-center gap-1 text-sm text-[var(--text-secondary)]"><ChevronLeft size={16} /> Início</button>
        <h1 className="text-2xl font-bold flex items-center gap-2"><Smartphone size={24} aria-hidden /> Mobile</h1>
        {noCelular && (
          <p className={caixa + " text-sm"}>
            Esta tela é para o computador. No celular, abra o URBIS pelo ícone da tela de início ou por <a className="underline font-semibold" href="/m">{endereco}</a>.
          </p>
        )}
        {erro && !noCelular && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">{erro}</p>}
        {!e && !erro && <p className="text-sm text-[var(--text-muted)]">Carregando…</p>}

        {e?.admin && <AvisosMobile key={[e.todos?.map((a) => a.id + a.situacao).join(), e.analise?.ativo, e.pessoas?.map((p) => p.analiseVence).join()].join("|")} />}

        {e && (
          <section className={caixa}>
            <h2 className="font-bold">Meus celulares</h2>
            {!e.ativo || !e.autorizado ? (
              <p className="text-sm text-[var(--text-secondary)]">
                {!e.ativo ? "O acesso pelo celular está desligado." : "O acesso pelo celular ainda não foi liberado para você. Fale com o Administrador."}
              </p>
            ) : (
              <>
                <p className="text-sm text-[var(--text-secondary)]">
                  Aponte a câmera do celular para o QR Code. O acesso só é liberado por ele. Nunca digite a senha do URBIS em página aberta por link recebido.
                  Endereço oficial: <strong>{endereco}</strong>
                </p>
                {qr ? (
                  <div className="space-y-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={qr.img} alt="QR Code para cadastrar o celular" width={240} height={240} className="rounded-lg border border-[var(--border)]" />
                    <p className="text-sm">Vale uma vez, até {new Date(qr.ate).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}.</p>
                    <button className={botao} onClick={() => { setQr(null); carregar(); }}>Já li o código</button>
                  </div>
                ) : <button className={botao} disabled={ocupado} onClick={cadastrar}>Cadastrar meu celular</button>}
              </>
            )}
            {e.meus.map((a) => (
              <div key={a.id} className="flex items-center justify-between gap-3 border-t border-[var(--border)] pt-3 text-sm">
                <span><strong>{a.nome}</strong> · {a.situacao === "pendente" ? "aguardando aprovação" : `último uso: ${quando(a.ultimo_uso)}`}</span>
                <button className={perigo} disabled={ocupado} onClick={() => derrubar(a)}>Desconectar</button>
              </div>
            ))}
          </section>
        )}

        {e?.admin && (
          <>
            <section className={caixa}>
              <h2 className="font-bold">Acesso pelo celular: {e.ativo ? "ligado" : "desligado"}</h2>
              <p className="text-sm text-[var(--text-secondary)]">Desligar encerra na hora todas as sessões de celular. O URBIS do computador não é afetado.</p>
              <button className={e.ativo ? perigo : botao} disabled={ocupado} onClick={() => enviar("config", { ativo: !e.ativo })}>{e.ativo ? "Desligar" : "Ligar"}</button>
            </section>

            <section className={caixa}>
              <h2 className="font-bold">Todos os celulares</h2>
              <p className="text-sm text-[var(--text-secondary)]">Antes de aprovar, confirme com a pessoa de viva voz ou por telefone.</p>
              {!e.todos?.length && <p className="text-sm text-[var(--text-muted)]">Nenhum celular cadastrado.</p>}
              {e.todos?.map((a) => {
                const c = Array.isArray(a.mobile_convites) ? a.mobile_convites[0] : a.mobile_convites;
                return (
                  <div key={a.id} className="border-t border-[var(--border)] pt-3 text-sm flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p><strong>{a.nome}</strong> · {nomeDe(a.usuario_id)}</p>
                      <p className="text-[var(--text-secondary)]">{a.situacao === "pendente" ? `Pedido em ${quando(a.criado_em)}` : `Último uso: ${quando(a.ultimo_uso)}`}</p>
                      {a.situacao === "pendente" && <p className="text-[var(--text-muted)] break-words">QR gerado em {quando(c?.criado_em ?? null)}, rede {c?.origem_ip ?? "não informada"}, {c?.origem_navegador ?? "navegador não informado"}</p>}
                    </div>
                    <div className="flex gap-2 shrink-0">
                      {a.situacao === "pendente" && <button className={botao} disabled={ocupado} onClick={() => enviar("aparelho", { id: a.id, acao: "aprovar" })}>Aprovar</button>}
                      <button className={perigo} disabled={ocupado} onClick={() => derrubar(a)}>{a.situacao === "pendente" ? "Recusar" : "Desconectar"}</button>
                    </div>
                  </div>
                );
              })}
            </section>

            <section className={caixa}>
              <h2 className="font-bold">Quem pode usar</h2>
              <p className="text-sm text-[var(--text-secondary)]">
                Marcada, a pessoa pode consultar pelo celular. Desmarcar desconecta os celulares dela.
                {e.analise && " A análise pelo celular é para pouquíssimas pessoas."}
              </p>
              {e.pessoas?.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-3 text-sm min-h-9">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={p.autorizado} disabled={ocupado} onChange={() => enviar("autorizar", { usuarioId: p.id, autorizado: !p.autorizado })} /> {p.nome}
                    {e.analise && p.autorizado && (
                      <span className="text-[var(--text-secondary)]">
                        · {valida(p) ? `consulta e análise até ${dia(p.analiseVence!)}` : p.analiseVence ? `análise vencida em ${dia(p.analiseVence)}` : "só consulta"}
                      </span>
                    )}
                  </label>
                  {e.analise && p.autorizado && (
                    <div className="flex gap-2 shrink-0">
                      {valida(p) && <button className={perigo} disabled={ocupado} onClick={() => analise(p, false)}>Tirar análise</button>}
                      <button className={botao} disabled={ocupado} onClick={() => analise(p, true)}>{valida(p) ? "Renovar" : "Dar análise"}</button>
                    </div>
                  )}
                </div>
              ))}
            </section>

            {e.analise && (
              <section className={caixa}>
                <h2 className="font-bold">Análise pelo celular: {e.analise.ativo ? "ligada" : "desligada"}</h2>
                <p className="text-sm text-[var(--text-secondary)]">
                  {e.pessoas?.filter(valida).length ?? 0} de {e.analise.teto} pessoas com a permissão.
                  A permissão vale 90 dias. Desligar tira a análise de todos na hora e mantém a consulta.
                  O celular nunca emite documento nem usa número.
                </p>
                <button className={e.analise.ativo ? perigo : botao} disabled={ocupado} onClick={() => enviar("config", { analise: !e.analise!.ativo })}>{e.analise.ativo ? "Desligar" : "Ligar"}</button>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
