"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import FormPagamento from "@/components/custos/FormPagamento";
import Medidores from "@/components/custos/Medidores";
import BarrasPorFonte from "@/components/custos/BarrasPorFonte";
import { SERVICOS, nomeServico, nomeMes, diaDaConferencia } from "@/lib/custos/regras";

type Pagamento = { id: string; servico: string; descricao: string; data: string; valor: number; moeda: "BRL" | "USD"; valorBrl: number | null; apagavel: boolean };
type Dados = {
  aviso: string | null; semTabela: boolean; hoje: string; pagamentos: Pagamento[];
  conferencias: { mes: string; houve_pagamento: boolean }[]; pendentes: string[];
  consumo: Record<string, { chamadas: number; erros: number; usd: number }>; ultimoSemSaldo: string | null;
};

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const usd = (v: number) => `US$ ${v.toFixed(2).replace(".", ",")}`;
const dataBR = (d: string) => d.slice(0, 10).split("-").reverse().join("/");
const diasEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

/** Reais pagos (inclui o convertido no cartão) e dólares ainda sem valor em reais — sem inventar câmbio. */
function somar(lista: Pagamento[]) {
  let reais = 0, dolares = 0;
  for (const p of lista) {
    if (p.moeda === "BRL") reais += p.valor;
    else if (p.valorBrl) reais += p.valorBrl;
    else dolares += p.valor;
  }
  return { reais, dolares };
}
const textoSoma = (l: Pagamento[]) => {
  const { reais, dolares } = somar(l);
  if (!reais && !dolares) return "—";
  return [reais ? brl(reais) : "", dolares ? usd(dolares) : ""].filter(Boolean).join(" + ");
};

function diagnostico(d: Dados) {
  const itens: { nivel: "alerta" | "atencao" | "ok"; texto: string }[] = [];
  for (const m of d.pendentes) itens.push({ nivel: "atencao", texto: `Conferência de ${nomeMes(m)} sem resposta.` });
  if (!d.semTabela) {
    const ult = d.pagamentos.find((p) => p.servico === "railway");
    if (!ult) itens.push({ nivel: "atencao", texto: "Nenhum pagamento do Railway registrado." });
    else if (diasEntre(ult.data, d.hoje) > 35) itens.push({ nivel: "alerta", texto: `Último pagamento do Railway registrado em ${dataBR(ult.data)}, há mais de 35 dias. Confira a cobrança: sem pagamento o site para de publicar.` });
    else itens.push({ nivel: "ok", texto: `Railway: pagamento registrado em ${dataBR(ult.data)}.` });
  }
  if (d.ultimoSemSaldo && diasEntre(d.ultimoSemSaldo.slice(0, 10), d.hoje) <= 7) {
    itens.push({ nivel: "alerta", texto: `O Gemini recusou leitura por limite ou saldo em ${dataBR(d.ultimoSemSaldo)}. Confira o saldo no Google AI Studio.` });
  }
  const mesAtual = d.consumo[d.hoje.slice(0, 7)];
  if (mesAtual?.erros) itens.push({ nivel: "atencao", texto: `${mesAtual.erros} chamada(s) de IA com erro neste mês.` });
  itens.push({ nivel: "atencao", texto: "O consumo do Gemini está subestimado: as leituras do MAC (entre outras rotas) não registram uso. O valor real é o do Google AI Studio." });
  const conferir = SERVICOS.filter((s) => !s.confirmado).map((s) => s.nome);
  if (conferir.length) itens.push({ nivel: "atencao", texto: `Valor ainda não conferido: ${conferir.join(", ")}.` });
  return itens;
}

export default function CustosPage() {
  const router = useRouter();
  const [d, setD] = useState<Dados | null>(null);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    try {
      const r = await fetch("/api/admin/custos", { credentials: "include" });
      const j = await r.json();
      if (!j.ok) { setErro(j.erro || "Falha ao carregar."); return; }
      setErro(""); setD(j);
    } catch { setErro("Sem resposta do servidor."); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  async function apagar(p: Pagamento) {
    if (!confirm(`Apagar o lançamento "${p.descricao}" de ${dataBR(p.data)}? Não há como desfazer.`)) return;
    const r = await fetch(`/api/admin/custos?id=${p.id}`, { method: "DELETE", credentials: "include" });
    if (!(await r.json()).ok) { alert("Não foi possível apagar."); return; }
    void carregar();
  }

  if (erro) return <p className="p-6 text-sm text-[#B91C1C]">{erro}</p>;
  if (!d) return <p className="p-6 text-sm text-[var(--text-muted)]">Carregando…</p>;

  const mes = d.hoje.slice(0, 7), ano = d.hoje.slice(0, 4);
  const doMes = d.pagamentos.filter((p) => p.data.startsWith(mes));
  const meses = [...new Set([mes, ...d.pagamentos.map((p) => p.data.slice(0, 7)), ...Object.keys(d.consumo)])].sort().reverse();
  const proxima = d.conferencias.some((c) => c.mes === mes) ? null : diaDaConferencia(mes);
  const cartao = "rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4";
  const cor = { alerta: "bg-[#FEF2F2] text-[#B91C1C] border-[#FCA5A5]", atencao: "bg-[#FEFCE8] text-[#854D0E] border-[#FDE047]", ok: "bg-[#ECFDF5] text-[#047857] border-[#6EE7B7]" };
  const th = "py-1.5 pr-3 text-left text-xs font-semibold text-[var(--text-muted)]";
  const td = "py-1.5 pr-3 align-top";

  return (
    <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)] p-6">
      <div className="md:hidden text-sm">Esta tela é para computador.</div>
      <div className="hidden md:flex flex-col gap-5 max-w-5xl mx-auto">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push("/")} className="rounded-lg bg-[var(--bg-secondary)] px-3 py-1.5 text-sm">← Home</button>
          <h1 className="text-xl font-bold">💰 Custos do URBIS</h1>
        </div>
        {d.aviso && <div className={`rounded-lg border px-3 py-2 text-sm ${cor.alerta}`}>{d.aviso}</div>}

        <div className="grid grid-cols-3 gap-3">
          <div className={cartao}><p className="text-xs text-[var(--text-muted)]">Pago em {nomeMes(mes)}</p><p className="text-xl font-bold">{textoSoma(doMes)}</p></div>
          <div className={cartao}><p className="text-xs text-[var(--text-muted)]">Pago em {ano}</p><p className="text-xl font-bold">{textoSoma(d.pagamentos.filter((p) => p.data.startsWith(ano)))}</p></div>
          <div className={cartao}><p className="text-xs text-[var(--text-muted)]">Próxima pergunta</p><p className="text-xl font-bold">{proxima ? dataBR(proxima) : "mês respondido"}</p></div>
        </div>
        <p className="text-xs text-[var(--text-muted)] -mt-3">Só entra o que foi lançado. Valores em dólar sem o valor do cartão aparecem separados, sem conversão.</p>

        <section className={cartao}>
          <h2 className="font-bold mb-2">Diagnóstico</h2>
          <div className="flex flex-col gap-1.5">
            {diagnostico(d).map((i, k) => <div key={k} className={`rounded-lg border px-3 py-1.5 text-sm ${cor[i.nivel]}`}>{i.texto}</div>)}
          </div>
        </section>

        <BarrasPorFonte pagamentos={d.pagamentos} hoje={d.hoje} />

        <Medidores />

        <section className={cartao}>
          <h2 className="font-bold mb-3">Informar pagamento</h2>
          <FormPagamento onSalvo={carregar} />
        </section>

        <section className={cartao}>
          <h2 className="font-bold mb-2">Serviços</h2>
          <table className="w-full text-sm">
            <thead><tr><th className={th}>Serviço</th><th className={th}>Para que serve</th><th className={th}>Como cobra</th><th className={th}>Último pagamento</th><th className={th}>Painel</th></tr></thead>
            <tbody>
              {SERVICOS.filter((s) => s.id !== "outro").map((s) => {
                const u = d.pagamentos.find((p) => p.servico === s.id);
                return (
                  <tr key={s.id} className="border-t border-[var(--border)]">
                    <td className={`${td} font-semibold`}>{s.nome}</td><td className={td}>{s.paraQue}</td>
                    <td className={td}>{s.cobranca}</td>
                    <td className={td}>{u ? `${dataBR(u.data)} · ${u.moeda === "BRL" ? brl(u.valor) : usd(u.valor)}` : "nenhum registrado"}</td>
                    <td className={td}><a href={s.link} target="_blank" rel="noreferrer" className="text-[var(--accent)] underline">abrir</a></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        <section className={cartao}>
          <h2 className="font-bold mb-2">Mês a mês</h2>
          <table className="w-full text-sm">
            <thead><tr><th className={th}>Mês</th><th className={th}>Pago</th><th className={th}>Leituras de IA registradas</th><th className={th}>Consumo estimado (parcial)</th><th className={th}>Conferência</th></tr></thead>
            <tbody>
              {meses.map((m) => {
                const c = d.consumo[m], conf = d.conferencias.find((x) => x.mes === m);
                return (
                  <tr key={m} className="border-t border-[var(--border)]">
                    <td className={td}>{nomeMes(m)}</td><td className={td}>{textoSoma(d.pagamentos.filter((p) => p.data.startsWith(m)))}</td>
                    <td className={td}>{c ? c.chamadas : "—"}</td><td className={td}>{c ? usd(c.usd) : "—"}</td>
                    <td className={td}>{conf ? (conf.houve_pagamento ? "houve pagamento" : "sem pagamento") : d.pendentes.includes(m) ? "pendente" : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        <section className={cartao}>
          <h2 className="font-bold mb-2">Pagamentos ({d.pagamentos.length})</h2>
          <table className="w-full text-sm">
            <thead><tr><th className={th}>Data</th><th className={th}>Serviço</th><th className={th}>O que foi</th><th className={th}>Valor</th><th className={th}></th></tr></thead>
            <tbody>
              {d.pagamentos.map((p) => (
                <tr key={p.id} className="border-t border-[var(--border)]">
                  <td className={td}>{dataBR(p.data)}</td><td className={td}>{nomeServico(p.servico)}</td><td className={td}>{p.descricao}</td>
                  <td className={`${td} whitespace-nowrap`}>{p.moeda === "BRL" ? brl(p.valor) : usd(p.valor)}{p.valorBrl ? ` (${brl(p.valorBrl)})` : ""}</td>
                  <td className={td}>{p.apagavel
                    ? <button onClick={() => apagar(p)} className="text-[#B91C1C] text-xs underline">apagar</button>
                    : <span className="text-xs text-[var(--text-muted)]">da Rastreabilidade</span>}</td>
                </tr>
              ))}
              {!d.pagamentos.length && <tr><td className={td} colSpan={5}>Nenhum pagamento registrado.</td></tr>}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}
