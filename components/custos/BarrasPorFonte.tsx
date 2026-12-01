"use client";
import { useState } from "react";
import { SERVICOS, nomeMes } from "@/lib/custos/regras";
import { gastoPorFonte, type PagamentoSomavel } from "@/lib/custos/porFonte";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const usd = (v: number) => `US$ ${v.toFixed(2).replace(".", ",")}`;

/** Uma barra por fonte de pagamento (Fábio, 01/12/2026). Real e dólar têm escalas separadas: sem câmbio inventado. */
export default function BarrasPorFonte({ pagamentos, hoje }: { pagamentos: PagamentoSomavel[]; hoje: string }) {
  const [periodo, setPeriodo] = useState<"mes" | "ano" | "tudo">("ano");
  const prefixo = periodo === "mes" ? hoje.slice(0, 7) : periodo === "ano" ? hoje.slice(0, 4) : "";
  const { linhas, maiorReais, maiorDolares } = gastoPorFonte(pagamentos.filter((p) => p.data.startsWith(prefixo)), SERVICOS.map((s) => s.id));
  const opcoes = [["mes", nomeMes(hoje.slice(0, 7))], ["ano", hoje.slice(0, 4)], ["tudo", "tudo"]] as const;

  const barra = (valor: number, maior: number, cor: string, texto: string) => (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-3 rounded-full bg-[var(--bg-secondary)] overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${Math.max((valor / maior) * 100, 2)}%`, background: cor }} />
      </div>
      <span className="w-32 text-right text-sm font-bold whitespace-nowrap">{texto}</span>
    </div>
  );

  return (
    <section className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <div className="flex items-center gap-2 mb-3">
        <h2 className="font-bold mr-auto">Gasto por fonte de pagamento</h2>
        {opcoes.map(([id, rotulo]) => (
          <button key={id} onClick={() => setPeriodo(id)}
            className={`rounded-lg px-3 py-1 text-xs font-bold ${periodo === id ? "bg-[var(--accent)] text-[var(--accent-fg)]" : "bg-[var(--bg-secondary)] text-[var(--text-secondary)]"}`}>
            {rotulo}
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-2.5">
        {linhas.map((l) => {
          const s = SERVICOS.find((x) => x.id === l.servico)!;
          return (
            <div key={l.servico} className="grid grid-cols-[10rem_1fr] items-center gap-3">
              <span className="text-sm font-semibold">{s.nome}</span>
              <div className="flex flex-col gap-1">
                {l.reais > 0 && barra(l.reais, maiorReais, "#2563EB", brl(l.reais))}
                {l.dolares > 0 && barra(l.dolares, maiorDolares, "#7C3AED", usd(l.dolares))}
                {!l.reais && !l.dolares && (
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-3 rounded-full bg-[var(--bg-secondary)]" />
                    <span className="w-32 text-right text-xs text-[var(--text-muted)] whitespace-nowrap">nada lançado</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-[var(--text-muted)]">
        Azul: reais. Roxo: dólar ainda sem o valor do cartão. Cada cor tem a sua escala. “Nada lançado” não quer dizer que o serviço é grátis.
      </p>
    </section>
  );
}
