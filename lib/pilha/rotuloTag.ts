/**
 * Texto da tag de documento no card da Pilha.
 *
 * O número da tag mora no campo `numero_despacho` em TODOS os tipos (nome herdado). Ele não diz a
 * série: indeferimento e arquivamento são PARECER (série "parecer" de /api/numeracao/proximo).
 * Nunca escrever "Despacho" a partir do nome do campo — quem manda é o `tipo`.
 */
export type TagDocumento = {
  tipo: "despacho" | "despacho_interno" | "indeferimento" | "arquivamento" | "laudo";
  numero_analise?: number;
  numero_despacho?: string;
};

export function rotuloTag(t: TagDocumento): string {
  switch (t.tipo) {
    case "despacho":
      return t.numero_analise && t.numero_despacho
        ? `Análise ${t.numero_analise} — Despacho Nº ${t.numero_despacho}`
        : t.numero_analise
          ? `Análise ${t.numero_analise} — Despacho`
          : "Despacho";
    case "indeferimento":
      return t.numero_despacho
        ? `Indeferimento — Parecer Nº ${t.numero_despacho}`
        : "Indeferimento";
    case "despacho_interno":
      return t.numero_despacho
        ? `Despacho Interno Nº ${t.numero_despacho}`
        : "Despacho Interno";
    case "arquivamento":
      return t.numero_despacho
        ? `Arquivamento — Parecer Nº ${t.numero_despacho}`
        : "Arquivamento";
    case "laudo":
      return "Laudo emitido";
  }
}
