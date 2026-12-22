/**
 * lib/mac-motor/slot5/mesclarAnalise.ts — junta o que a TELA mudou com o que está NO BANCO.
 *
 * Por que existe (22/12/2026, processo 48618): a tela do MAC mandava o mapa inteiro da memória a
 * cada gravação. Aberta desde antes de uma mudança feita por fora (outra aba, outro computador,
 * correção no banco), ela gravava a versão velha por cima: 12 itens e 12 observações sumiram 39s
 * depois de salvos.
 *
 * A tela manda também a `base` (o que ela recebeu do servidor por último). O que difere da base foi
 * mudado nela; o resto não é dela, e vale o que está no banco.
 *
 * Puro e sem dependência: usado pela rota e pela tela. Exclusivo do Slot 5.
 */

export type EstadoAnalise = {
  itens: Record<string, string>;
  fontes: Record<string, string>;
  observacoes: string;
  observacoes_por_item: Record<string, string>;
};

export function normalizarEstado(a: any): EstadoAnalise {
  return {
    itens: { ...(a?.itens ?? {}) },
    fontes: { ...(a?.fontes ?? {}) },
    observacoes: a?.observacoes ?? "",
    observacoes_por_item: { ...(a?.observacoes_por_item ?? {}) },
  };
}

/** Texto mudado dos dois lados nunca é descartado: na dúvida, ficam os dois. */
export function mesclarTexto(servidor: string, cliente: string, base: string): string {
  if (cliente === base || cliente === servidor) return servidor;
  if (servidor === base) return cliente;
  if (servidor.includes(cliente)) return servidor;
  if (cliente.includes(servidor)) return cliente;
  if (base && cliente.endsWith(base)) return cliente.slice(0, cliente.length - base.length) + servidor;
  if (base && cliente.startsWith(base)) return servidor + cliente.slice(base.length);
  return `${cliente}\n\n${servidor}`;
}

/**
 * Item mudado dos dois lados: vence a tela só quando o analista clicou nele à mão ("manual").
 * Filtro, IA e "desfazer" nunca passam por cima de uma resposta que a tela ainda não tinha visto.
 */
export function mesclarAnalise(servidor: EstadoAnalise, cliente: EstadoAnalise, base: EstadoAnalise): EstadoAnalise {
  const r = normalizarEstado(servidor);

  const ids = new Set([
    ...Object.keys(cliente.itens), ...Object.keys(base.itens),
    ...Object.keys(cliente.fontes), ...Object.keys(base.fontes),
  ]);
  for (const id of ids) {
    const c = cliente.itens[id], b = base.itens[id], s = servidor.itens[id];
    const mudouItem = c !== b;
    if (!mudouItem && cliente.fontes[id] === base.fontes[id]) continue;
    if (!mudouItem && s !== c) continue; // só a fonte mudou, e o status no banco já é outro
    if (mudouItem && s !== b && s !== c && !(c !== undefined && cliente.fontes[id] === "manual")) continue;
    if (c === undefined) delete r.itens[id]; else r.itens[id] = c;
    if (cliente.fontes[id] === undefined) delete r.fontes[id]; else r.fontes[id] = cliente.fontes[id];
  }

  r.observacoes = mesclarTexto(servidor.observacoes, cliente.observacoes, base.observacoes);
  for (const id of new Set([...Object.keys(cliente.observacoes_por_item), ...Object.keys(base.observacoes_por_item)])) {
    r.observacoes_por_item[id] = mesclarTexto(
      servidor.observacoes_por_item[id] ?? "", cliente.observacoes_por_item[id] ?? "",
      base.observacoes_por_item[id] ?? "");
  }
  return r;
}

/**
 * Aba aberta com a versão ANTERIOR do programa não manda a base. Sem ela não dá para saber se o que
 * falta foi apagado ou nunca visto: ela só acrescenta/troca, nunca apaga.
 */
export function mesclarSemBase(servidor: EstadoAnalise, cliente: Partial<EstadoAnalise>): EstadoAnalise {
  const r = normalizarEstado(servidor);
  Object.assign(r.itens, cliente.itens ?? {});
  Object.assign(r.fontes, cliente.fontes ?? {});
  if (cliente.observacoes) r.observacoes = cliente.observacoes;
  for (const [id, t] of Object.entries(cliente.observacoes_por_item ?? {})) if (t) r.observacoes_por_item[id] = t;
  return r;
}

/** Quantos itens/observações do resultado a tela não tinha. */
export function contarDeFora(resultado: EstadoAnalise, enviado: EstadoAnalise): number {
  const ids = new Set<string>();
  for (const [a, b] of [[resultado.itens, enviado.itens], [resultado.observacoes_por_item, enviado.observacoes_por_item]]) {
    for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) if ((a[id] ?? "") !== (b[id] ?? "")) ids.add(id);
  }
  return ids.size;
}
