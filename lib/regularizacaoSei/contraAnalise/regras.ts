/**
 * lib/regularizacaoSei/contraAnalise/regras.ts — o que é PRÓPRIO da Regularização SEI (Slot 1) na
 * contra-análise com o ChatGPT: documentos, regras da conversa e cruzamentos. Puro. Outro slot não importa daqui.
 */
export const SLOT = { id: "regularizacao", nome: "Regularização SEI", copia: "contra-analise-regularizacao-sei" };

export const PAPEL = "conferente independente de processos de Alvará de Regularização de edificações em Goiânia";

export const REGRAS_DO_SLOT = `É Alvará de Regularização (LC 314/2018, Título I, e IN 7/2024): edificação que já existe. Não aplique regra de projeto novo nem de Aceite.
   · A estrutura tinha de estar concluída até 04/03/2022. Quem atesta é o fiscal, na última Vistoria; a imagem do Google Earth ajuda a provar.
   · A área precisa ser a mesma na prancha, no laudo, na ART/RRT e na Vistoria.
   · Limites: até 7 pavimentos e até 21 m de altura.
   · Se a caixa de recarga é exigida e com que volume, quem calcula é o URBIS. Não calcule: diga só se ela aparece no desenho e o que está escrito.`;

// ── Documentos ───────────────────────────────────────────────────────────────

export type Classe = { tipo: string; situacao: "enviar" | "opcional" | "bloqueado"; porque: string };

/** Pela regra mais cautelosa primeiro. Os nomes seguem o jeito "TIPO nºSEI.pdf". */
export function classificarArquivo(nome: string): Classe {
  const n = nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/_/g, " ");
  const so = n.replace(/\.[a-z]+$/, "").replace(/[^a-z]+/g, " ").trim();
  if (/\bcnh\b|identidade|\brg\b|\bcpf\b|cnpj|contrato|estatuto|procura|requerimento|declaracao|casamento|obito|comprovante|energi[sz]|\bcelg\b|equatorial|\benel\b|iptu|\btalao\b|\btaxa\b|duam|boleto|e-?mail/.test(n)) {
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
  if (/uso.{0,4}(do|de).{0,2}solo/.test(n) || so === "uso") return { tipo: "Uso do Solo", situacao: "enviar", porque: "" };
  if (/certidao/.test(n)) return { tipo: "Outra certidão", situacao: "opcional", porque: "pode ser a matrícula: abra e veja antes de incluir" };
  return { tipo: "Outro documento", situacao: "opcional", porque: "veja se tem dado pessoal antes de incluir" };
}

/** Tipos em que vários arquivos valem ao mesmo tempo; nos outros, só o mais novo vem marcado. */
export const VARIOS_DO_TIPO = /^(ART|RRT)/;
export const ehProjeto = (tipo: string) => tipo.startsWith("Levantamento");

/** Documentos que a Regularização costuma ter e que não estão entre os marcados. Só avisa. */
export function documentosQueFaltam(_dados: Record<string, any>, tipos: string[]): { nome: string; porque: string }[] {
  const tem = (re: RegExp) => tipos.some((t) => re.test(t));
  const falta: { nome: string; porque: string }[] = [];
  if (!tem(/^Vistoria/)) falta.push({ nome: "Vistoria fiscal", porque: "é ela que atesta a estrutura concluída até 04/03/2022, e a área dela prevalece" });
  if (!tem(/^(ART|RRT)/)) falta.push({ nome: "ART ou RRT", porque: "para comparar a área e o número com o carimbo" });
  if (!tem(/^Laudo/)) falta.push({ nome: "Laudo técnico", porque: "para comparar a área e os riscos" });
  if (!tem(/^Uso do Solo/)) falta.push({ nome: "Uso do Solo", porque: "para conferir a atividade e as exigências do local" });
  if (!tem(/^Imagem aérea/)) falta.push({ nome: "Imagem do Google Earth", porque: "ajuda a provar o marco de 04/03/2022" });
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

const AREA = "Área total (a da vistoria prevalece)";

export const FATOS: Fato[] = [
  { id: "area_prancha", grupo: AREA, rotulo: "na prancha", tipo: "numero", campo: "areaTotal", pergunta: "Área total a regularizar, no quadro de áreas da prancha (m²)" },
  { id: "area_carimbo", grupo: AREA, rotulo: "no carimbo", tipo: "numero", campo: "areaTotal", pergunta: "Área total a regularizar, no carimbo da prancha (m²)" },
  { id: "area_laudo", grupo: AREA, rotulo: "no laudo técnico", tipo: "numero", campo: "areaLaudo", pergunta: "Área construída escrita no Laudo Técnico (m²). O laudo não é obrigado a informar" },
  { id: "area_art", grupo: AREA, rotulo: "na ART/RRT do levantamento", tipo: "numero", campo: "areaArt", pergunta: "Área escrita na ART ou RRT do LEVANTAMENTO, não a da caixa (m²)" },
  { id: "area_vistoria", grupo: AREA, rotulo: "na vistoria", tipo: "numero", campo: "areaVistoria", pergunta: "Área construída escrita pelo fiscal na Vistoria (m²)" },
  { id: "pav_prancha", grupo: "Pavimentos", rotulo: "na prancha", tipo: "numero", campo: "pav", pergunta: "Número de pavimentos na prancha (só o número)" },
  { id: "pav_vistoria", grupo: "Pavimentos", rotulo: "na vistoria", tipo: "numero", campo: "pav", pergunta: "Número de pavimentos na Vistoria (só o número)" },
  { id: "unid_prancha", grupo: "Unidades", rotulo: "na prancha", tipo: "numero", campo: "unid", pergunta: "Número de unidades na prancha (só o número)" },
  { id: "art_documento", grupo: "Número da ART/RRT do levantamento", rotulo: "no documento", tipo: "texto", pergunta: "Número da ART ou RRT do levantamento, escrito no próprio documento" },
  { id: "art_carimbo", grupo: "Número da ART/RRT do levantamento", rotulo: "no carimbo", tipo: "texto", pergunta: "Número da ART ou RRT do levantamento, escrito no carimbo da prancha" },
  { id: "estrutura_concluida", rotulo: "A vistoria diz que a estrutura estava concluída até 04/03/2022", tipo: "sim_nao", campo: "vistoriaEstruturaConcluida", pergunta: "O fiscal afirma na Vistoria que a estrutura já estava concluída até 04/03/2022?" },
  { id: "max_7_pav", rotulo: "A vistoria diz que tem até 7 pavimentos", tipo: "sim_nao", campo: "vistoriaMax7Pav", pergunta: "O fiscal afirma na Vistoria que a edificação tem no máximo 7 pavimentos?" },
  { id: "max_21_m", rotulo: "A vistoria diz que tem até 21 m de altura", tipo: "sim_nao", campo: "vistoriaAltMax21m", pergunta: "O fiscal afirma na Vistoria que a edificação tem no máximo 21 m de altura?" },
  { id: "embargo", rotulo: "A vistoria registra embargo", tipo: "sim_nao", campo: "embargo", pergunta: "A Vistoria registra embargo da obra?" },
  { id: "volume_caixa", rotulo: "Volume da caixa de recarga no projeto (m³)", tipo: "numero", campo: "volAt", pergunta: "Volume total das caixas de recarga ou poços de infiltração, escrito na prancha (m³)" },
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
  if (id === "estrutura_concluida" && /^n/i.test(valor)) return "A vistoria não atesta a estrutura concluída até 04/03/2022.";
  if (id === "max_7_pav" && /^n/i.test(valor)) return "Passa de 7 pavimentos.";
  if (id === "max_21_m" && /^n/i.test(valor)) return "Passa de 21 m de altura.";
  if (id.startsWith("pav_") && (numero(valor) ?? 0) > 7) return "Passa de 7 pavimentos.";
  if (id === "embargo" && /^s/i.test(valor)) return "Há embargo registrado na vistoria.";
  if (id === "finalidade" && !/regulariza|levantamento/i.test(valor)) return "O carimbo não fala em Regularização nem em Levantamento.";
  return null;
}
