/**
 * lib/aceiteSei/contraAnalise/regras.ts — o que é PRÓPRIO do Aceite SEI (Slot 2) na contra-análise
 * com o ChatGPT: documentos, regras da conversa e cruzamentos. Puro. Outro slot não importa daqui.
 */
export const SLOT = { id: "aceite_sei", nome: "Aceite SEI", copia: "contra-analise-aceite-sei" };

export const PAPEL = "conferente independente de processos de Alvará de Aceite de edificações antigas em Goiânia";

export const REGRAS_DO_SLOT = `É Alvará de Aceite (LC 314/2018, Título II, e IN 7/2024): edificação ANTIGA, que já existia antes de 19/10/1995. Não aplique regra de projeto novo nem de Regularização.
   · O tempo se prova pela Vistoria Fiscal E por mais um documento: ligação de energia, IPTU antigo, averbação ou foto aérea de 1992.
   · Não são exigidos: Uso do Solo, Bombeiros, licença ambiental, ligação de esgoto, Habite-se.
   · Caixa de recarga não é exigida. Se o desenho mostrar uma, confira se está certa.
   · ART/RRT só é exigida acima de 200,00 m² de área construída.`;

// ── Documentos ───────────────────────────────────────────────────────────────

export type Classe = { tipo: string; situacao: "enviar" | "opcional" | "bloqueado"; porque: string };

/** Pela regra mais cautelosa primeiro. Os nomes seguem o jeito "TIPO nºSEI.pdf". */
export function classificarArquivo(nome: string): Classe {
  const n = nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/_/g, " ");
  const so = n.replace(/\.[a-z]+$/, "").replace(/[^a-z]+/g, " ").trim();
  // Antes de "declaração" e de "comprovante": é a prova do tempo, a que mais importa no Aceite.
  if (/energi[sz]|\bcelg\b|equatorial|\benel\b/.test(n)) return { tipo: "Comprovação do tempo: energia", situacao: "enviar", porque: "tem nome e endereço: cubra na revisão" };
  if (/iptu|\btalao\b/.test(n)) return { tipo: "Comprovação do tempo: IPTU antigo", situacao: "enviar", porque: "tem nome e endereço: cubra na revisão" };
  if (/\bcnh\b|identidade|\brg\b|\bcpf\b|cnpj|contrato|estatuto|procura|requerimento|declaracao|casamento|obito|comprovante|\btaxa\b|duam|boleto|e-?mail/.test(n)) {
    return { tipo: "Documento pessoal ou administrativo", situacao: "bloqueado", porque: "tem dado pessoal e o checklist não precisa dele" };
  }
  if (/matricula|averba|certidao.*(imovel|registro|inteiro teor|onus|vintenaria)/.test(n) || so === "certidao") {
    return { tipo: "Certidão de matrícula", situacao: "bloqueado", porque: "traz CPF e nome de antigos donos. Digite os dados dela no campo abaixo" };
  }
  if (/fisico|\bbusca\b/.test(n)) return { tipo: "Processo físico ou busca", situacao: "bloqueado", porque: "costuma ter documento pessoal de várias pessoas" };
  if (/vistoria/.test(n)) return { tipo: "Vistoria fiscal", situacao: "enviar", porque: "" };
  if (/\brrt\b/.test(n)) return { tipo: "RRT", situacao: "enviar", porque: "" };
  if (/\bart\b/.test(n)) return { tipo: "ART", situacao: "enviar", porque: "" };
  if (/\blaudo\b/.test(n)) return { tipo: "Laudo técnico", situacao: "enviar", porque: "" };
  if (/aerofoto|aerea|aereo|ortofoto|google|\bearth\b/.test(n)) return { tipo: "Imagem aérea", situacao: "enviar", porque: "" };
  if (/projeto|levantamento|prancha|planta|croqui/.test(n)) return { tipo: "Levantamento arquitetônico (pranchas)", situacao: "enviar", porque: "" };
  if (/cheadv|despacho|parecer/.test(n)) return { tipo: "Despacho ou parecer", situacao: "opcional", porque: "só se fizer diferença; tem nomes" };
  if (/embargo/.test(n)) return { tipo: "Embargo", situacao: "opcional", porque: "só se fizer diferença; tem nomes" };
  if (/\bfotos?\b/.test(n)) return { tipo: "Fotos", situacao: "opcional", porque: "só se algum item depender delas; cubra rosto e placa" };
  if (/uso.{0,4}(do|de).{0,2}solo/.test(n) || so === "uso") return { tipo: "Uso do Solo", situacao: "opcional", porque: "não é exigido no Aceite" };
  if (/certidao/.test(n)) return { tipo: "Outra certidão", situacao: "opcional", porque: "pode ser a matrícula: abra e veja antes de incluir" };
  return { tipo: "Outro documento", situacao: "opcional", porque: "veja se tem dado pessoal antes de incluir" };
}

/** Tipos em que vários arquivos valem ao mesmo tempo; nos outros, só o mais novo vem marcado. */
export const VARIOS_DO_TIPO = /^(ART|RRT|Comprovação)/;
export const ehProjeto = (tipo: string) => tipo.startsWith("Levantamento");

/** Documentos que o Aceite pede e que não estão entre os marcados. Só avisa. */
export function documentosQueFaltam(dados: Record<string, any>, tipos: string[]): { nome: string; porque: string }[] {
  const tem = (re: RegExp) => tipos.some((t) => re.test(t));
  const falta: { nome: string; porque: string }[] = [];
  if (!tem(/^Vistoria/)) falta.push({ nome: "Vistoria fiscal", porque: "é ela que atesta que a edificação é anterior a 19/10/1995" });
  if (!tem(/^(Comprovação|Imagem aérea)/)) falta.push({ nome: "Comprovação do tempo", porque: "energia, IPTU antigo ou foto aérea de 1992. Se for averbação, digite os dados da matrícula" });
  const area = numero(dados?.areaAceite?.valor) ?? 0, existente = numero(dados?.areaExistente?.valor) ?? 0;
  if (area + existente > 200 && !tem(/^(ART|RRT)/)) falta.push({ nome: "ART ou RRT", porque: "a área passa de 200 m²" });
  return falta;
}

// ── Cruzamentos ──────────────────────────────────────────────────────────────

/** O ChatGPT só LÊ cada valor e mostra onde; quem compara é o URBIS. */
export type Fato = {
  id: string; rotulo: string; pergunta: string; tipo: "numero" | "data" | "sim_nao" | "texto";
  /** Fatos do mesmo grupo têm de ter o mesmo valor. */
  grupo?: string;
  /** Campo do LIP com que se compara. */
  campo?: string;
};

export const FATOS: Fato[] = [
  { id: "area_prancha", grupo: "Área do Aceite", rotulo: "na prancha", tipo: "numero", campo: "areaAceite", pergunta: "Área total do Aceite, no quadro de áreas da prancha (m²)" },
  { id: "area_carimbo", grupo: "Área do Aceite", rotulo: "no carimbo", tipo: "numero", campo: "areaAceite", pergunta: "Área total do Aceite, no carimbo da prancha (m²)" },
  { id: "area_art", grupo: "Área do Aceite", rotulo: "na ART/RRT do levantamento", tipo: "numero", campo: "areaArt", pergunta: "Área escrita na ART ou RRT do LEVANTAMENTO, não a da caixa (m²)" },
  { id: "area_vistoria", grupo: "Área do Aceite", rotulo: "na vistoria", tipo: "numero", campo: "areaVistoria", pergunta: "Área construída escrita pelo fiscal na Vistoria (m²)" },
  { id: "pav_prancha", grupo: "Pavimentos", rotulo: "na prancha", tipo: "numero", campo: "pav", pergunta: "Número de pavimentos na prancha (só o número)" },
  { id: "pav_vistoria", grupo: "Pavimentos", rotulo: "na vistoria", tipo: "numero", campo: "pav", pergunta: "Número de pavimentos na Vistoria (só o número)" },
  { id: "unid_prancha", grupo: "Unidades", rotulo: "na prancha", tipo: "numero", campo: "unid", pergunta: "Número de unidades na prancha (só o número)" },
  { id: "art_documento", grupo: "Número da ART/RRT do levantamento", rotulo: "no documento", tipo: "texto", pergunta: "Número da ART ou RRT do levantamento, escrito no próprio documento" },
  { id: "art_carimbo", grupo: "Número da ART/RRT do levantamento", rotulo: "no carimbo", tipo: "texto", pergunta: "Número da ART ou RRT do levantamento, escrito no carimbo da prancha" },
  { id: "vistoria_antes", rotulo: "A vistoria diz que existia antes de 19/10/1995", tipo: "sim_nao", pergunta: "O fiscal afirma na Vistoria que a edificação já existia antes de 19/10/1995?" },
  { id: "data_comprovacao", rotulo: "Data do documento que comprova o tempo", tipo: "data", campo: "dataEnergizacao", pergunta: "Data escrita no documento que comprova o tempo de existência: ligação de energia, IPTU ou foto aérea (dd/mm/aaaa; se só houver ano, 01/01/ano)" },
  { id: "embargo", rotulo: "A vistoria registra embargo", tipo: "sim_nao", campo: "embargo", pergunta: "A Vistoria registra embargo da obra?" },
  { id: "finalidade", rotulo: "Finalidade escrita no carimbo", tipo: "texto", pergunta: "Título ou finalidade do projeto, copiado do carimbo" },
];

export function numero(v: unknown): number | null {
  let s = String(v ?? "").replace(/m²|m2|m³|m3/gi, "").replace(/[^\d.,]/g, "").trim();
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ""); // "1.410" = mil quatrocentos e dez
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function dataBR(v: unknown): number | null {
  const m = String(v ?? "").match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!m || +m[2] < 1 || +m[2] > 12 || +m[1] < 1 || +m[1] > 31) return null;
  return Date.UTC(+m[3], +m[2] - 1, +m[1]);
}

/** Alertas que dependem do valor lido, e não da comparação entre documentos. */
export function alertaDoValor(id: string, valor: string): string | null {
  if (id === "vistoria_antes" && /^n/i.test(valor)) return "A vistoria não atesta o marco de 19/10/1995.";
  if (id === "embargo" && /^s/i.test(valor)) return "Há embargo registrado na vistoria.";
  if (id === "data_comprovacao") {
    const d = dataBR(valor);
    if (d !== null && d >= Date.UTC(1995, 9, 19)) return "A comprovação não é anterior a 19/10/1995.";
  }
  if (id === "finalidade" && !/aceite/i.test(valor)) return "O carimbo não fala em Aceite.";
  return null;
}
