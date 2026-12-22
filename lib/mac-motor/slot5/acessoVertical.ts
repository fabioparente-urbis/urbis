/**
 * Acesso vertical em edificação comercial — EXCLUSIVO do Slot 5. Puro: não toca banco nem IA.
 *
 * Nasceu do 48618 (22/12/2026): 5 lojas com mezanino e só escada. A leitura da pasta marcou o item
 * como conforme e o filtro "Sem rampa" o tirou da análise. Pedido do Fábio: "quando for comercial
 * com dois pavimentos deve ir de cara".
 *
 * NBR 9050/2020, 6.3: a circulação vertical só é acessível com no mínimo DUAS formas de deslocamento.
 */

/** Item do checklist "no mínimo duas formas de deslocamento vertical (item 6.3)". */
export const ITEM_ACESSO_VERTICAL = "65ba861c-aac2-4a24-8d5a-504d0604fa17";
/** Início da fonte gravada pela regra — é por ela que a tela sabe que já marcou. */
export const FONTE_ACESSO_VERTICAL = "Regra do LIP · acesso vertical";

export type DadosAcesso = { comercial: boolean; pavimentos: number | null; acesso: string | null };
export type VereditoAcesso = {
  veredito: "exigido" | "atende" | "nao_se_aplica" | "sem_dado";
  porQue: string; observacao?: string;
};

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();

export function dadosDeAcesso(dados: Record<string, any> | null | undefined): DadosAcesso {
  const v = (k: string) => semAcento(String(dados?.[k]?.valor ?? ""));
  const n = v("pav").match(/^\d+/);
  const acesso = v("acessoVertical");
  return {
    comercial: v("atividadeEconomica") === "SIM" || v("comercio") === "SIM" || v("tipoUso").includes("COMERCIAL"),
    pavimentos: n ? Number(n[0]) : null,
    acesso: acesso && acesso !== "NP" && acesso !== "X" ? acesso : null,
  };
}

export function avaliarAcessoVertical(d: DadosAcesso): VereditoAcesso {
  if (!d.comercial) return { veredito: "nao_se_aplica", porQue: "sem uso comercial no LIP" };
  if (d.pavimentos === null) return { veredito: "sem_dado", porQue: "nº de pavimentos em branco no LIP" };
  if (d.pavimentos < 2) return { veredito: "nao_se_aplica", porQue: "edificação térrea" };
  if (!d.acesso) return { veredito: "sem_dado", porQue: `comercial com ${d.pavimentos} pavimentos e acesso vertical em branco no LIP` };

  const formas = [
    /\bESCADAS?\b(?!\s+ROLANTES?)/.test(d.acesso) && "escada",
    /\bRAMPAS?\b/.test(d.acesso) && "rampa",
    /\b(ELEVADOR(ES)?|PLATAFORMAS?|ESCADAS?\s+ROLANTES?|ESTEIRAS?)\b/.test(d.acesso) && "equipamento eletromecânico",
  ].filter(Boolean) as string[];
  if (!formas.length) return { veredito: "sem_dado", porQue: `não reconheci o acesso vertical do LIP ("${d.acesso}")` };
  if (formas.length > 1) return { veredito: "atende", porQue: `duas formas de acesso: ${formas.join(" e ")}` };

  return {
    veredito: "exigido",
    porQue: `comercial com ${d.pavimentos} pavimentos e só ${formas[0]}`,
    observacao:
      `Prever segunda forma de deslocamento vertical entre os pavimentos, indicada nas plantas e nos cortes. ` +
      `O projeto apresenta somente ${formas[0]}, e a circulação vertical só é considerada acessível com, no mínimo, ` +
      `duas formas de deslocamento (NBR 9050/2020, itens 6.1.1.1 e 6.3; Decreto Federal nº 5.296/2004, art. 18; ` +
      `Lei Federal nº 13.146/2015, art. 56). A dispensa cabe somente para área de uso restrito a pessoas autorizadas ` +
      `(NBR 9050/2020, item 3.1.38); se for esse o caso, identificar na planta o uso da área como depósito de uso ` +
      `restrito e atender à exigência de carga e descarga, quando a área de depósito for igual ou superior a 180,00 m².`,
  };
}

/** A regra só fala onde o analista ainda não falou: marca manual nunca é trocada. */
export function podeMarcarAcesso(fonte: string | undefined, observacao: string | undefined, encerrada: boolean): boolean {
  if (encerrada || (observacao ?? "").trim()) return false;
  const f = fonte ?? "";
  return f === "" || f.startsWith("IA") || f.startsWith("Filtro ");
}
