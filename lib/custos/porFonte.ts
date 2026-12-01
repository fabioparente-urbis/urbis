export type PagamentoSomavel = { servico: string; data: string; valor: number; moeda: "BRL" | "USD"; valorBrl: number | null };

/** Soma por serviço. Dólar com valor do cartão entra em reais; sem ele fica em dólar. */
export function gastoPorFonte(pagamentos: PagamentoSomavel[], servicos: string[]) {
  const linhas = servicos.map((servico) => {
    let reais = 0, dolares = 0;
    for (const p of pagamentos) {
      if (p.servico !== servico) continue;
      if (p.moeda === "BRL") reais += p.valor;
      else if (p.valorBrl) reais += p.valorBrl;
      else dolares += p.valor;
    }
    return { servico, reais, dolares };
  });
  linhas.sort((a, b) => b.reais - a.reais || b.dolares - a.dolares);
  return {
    linhas,
    maiorReais: Math.max(0, ...linhas.map((l) => l.reais)),
    maiorDolares: Math.max(0, ...linhas.map((l) => l.dolares)),
  };
}
