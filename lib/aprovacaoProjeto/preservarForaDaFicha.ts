/**
 * lib/aprovacaoProjeto/preservarForaDaFicha.ts — EXCLUSIVO do Slot 5. Puro.
 *
 * `processos.dados` guarda os campos da ficha ({ valor, origem }) e também o que a ficha não conhece:
 * `vias` (tela Via / Logradouro) e os campos internos da leitura da pasta que os filtros do MAC leem.
 * A ficha manda o mapa inteiro a cada gravação: até 22/12/2026, reabrir a ficha e mudar um campo apagava
 * tudo isso, e a trava de emissão (viasVerificadas.ts) voltava a bloquear despacho, laudo e indeferimento.
 *
 * Campo da ficha que não veio na gravação continua saindo ("Limpar LIP" manda o mapa vazio de propósito).
 */
type Dados = Record<string, any>;

/** Campo interno → campo da ficha de que ele foi calculado (`null` = nenhum). Se o analista mudou a
 * origem, o interno antigo cai: melhor o filtro ficar sem dado do que decidir com valor velho. */
const INTERNOS: Record<string, string | null> = {
  ehTerreo: "pav",
  temVagasExigidas: "totalDeVagasExigidasParaEssas",
  divergenciasChaves: null,
  declaradoMasNaoEntregueChaves: null,
};

/** Refeitas a cada leitura da pasta, que só as manda quando há divergência. Ao aceitar uma leitura sem
 * elas, a ficha as manda VAZIAS: vazio aqui quer dizer "resolvido, apague", não "não conheço". */
export const REFEITOS_NA_LEITURA = ["divergenciasChaves", "declaradoMasNaoEntregueChaves"];

const ehCampo = (v: unknown) => !!v && typeof v === "object" && !Array.isArray(v) && "valor" in v;
const valor = (d: Dados, k: string) => String(d[k]?.valor ?? "").trim();

export function preservarForaDaFicha(noBanco: Dados | null | undefined, recebido: Dados): Dados {
  const banco = noBanco ?? {};
  const r = { ...recebido };
  const resolvidos = new Set<string>();
  for (const chave of Object.keys(INTERNOS)) if (chave in r && !valor(r, chave)) { delete r[chave]; resolvidos.add(chave); }
  const limpando = Object.keys(recebido).length === 0;
  for (const [chave, v] of Object.entries(banco)) {
    if (chave in r || resolvidos.has(chave) || v === null || v === undefined) continue;
    if (!ehCampo(v)) { r[chave] = v; continue; }
    if (limpando || !(chave in INTERNOS)) continue;
    const origem = INTERNOS[chave];
    if (origem === null || valor(banco, origem) === valor(recebido, origem)) r[chave] = v;
  }
  return r;
}
