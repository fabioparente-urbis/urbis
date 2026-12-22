/**
 * lib/mac-motor/slot5/larguraDeVias.ts — larguras de rua e de calçada do Cadastro de Logradouros
 * viram a observação dos itens que pedem cada uma. EXCLUSIVO do Slot 5. Puro.
 */
export type ViaSalva = { nome_logradouro?: string | null; bairro?: string | null; largura_via?: number | string | null; larg_calcada?: number | string | null };
export type Medida = "via" | "calcada";

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/* --- Largura de via → texto da observação -------------------------------------------------------
 * O item "Rever largura da rua na planta de situação, de acordo com consulta ao Cadastro de
 * Logradouros: ____m;" pede um VALOR digitado, não um status. Quem já consultou as vias em
 * "Via / Logradouros" não precisa redigitar: o texto se monta no padrão que o analista escrevia à
 * mão — "Para a Av Anapolis: 28,5m, para a R RSL3: 13m e para a R RSL12: 16m;". */
const VIA_MASCULINA = new Set([
  "ANEL", "BECO", "CAMINHO", "CONDOMINIO", "CONTORNO", "CORREDOR", "EIXO", "JARDIM", "LARGO",
  "PARQUE", "SETOR", "TERMINAL", "TRECHO", "VIADUTO", "VD",
]);
const VIA_MINUSCULAS = new Set(["DE", "DA", "DO", "DAS", "DOS", "E"]);

/** "AV  ANAPOLIS" → "Av Anapolis". Token com número fica intacto ("R RSL13").
 * Acento não volta: o Cadastro de Logradouros guarda os nomes sem acento. */
function nomeDaVia(bruto: string) {
  return String(bruto ?? "").trim().split(/\s+/).filter(Boolean).map((t) => {
    if (/\d/.test(t)) return t;
    if (VIA_MINUSCULAS.has(t.toUpperCase())) return t.toLowerCase();
    return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
  }).join(" ");
}

/** Artigo do primeiro token — Rua/Avenida/Alameda são femininas (padrão), Anel/Viaduto masculinos. */
function artigoDaVia(nome: string) {
  const primeiro = semAcento(nome).trim().split(/\s+/)[0]?.toUpperCase() ?? "";
  return VIA_MASCULINA.has(primeiro) ? "o" : "a";
}

/** 28.5 → "28,5m"; 13 → "13m". Zero ou vazio não vira medida. */
function medidaDaVia(v: number | string | null | undefined) {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return null;
  return `${String(n).replace(".", ",")}m`;
}

/** Monta o texto com as vias salvas, na ordem dos cards da tela de logradouros. */
export function textoLarguras(vias: ViaSalva[], medida: Medida): string | null {
  const partes: string[] = [];
  for (const v of vias ?? []) {
    const nome = nomeDaVia(String(v?.nome_logradouro ?? ""));
    const larg = medidaDaVia(medida === "calcada" ? v?.larg_calcada : v?.largura_via);
    if (!nome || !larg) continue;
    const trecho = `${artigoDaVia(nome)} ${nome}: ${larg}`;
    if (!partes.includes(trecho)) partes.push(trecho);
  }
  if (!partes.length) return null;
  const cabeca = `Para ${partes[0]}`;
  if (partes.length === 1) return `${cabeca};`;
  const resto = partes.slice(1);
  const ultimo = resto.pop()!;
  return `${[cabeca, ...resto.map((t) => `para ${t}`)].join(", ")} e para ${ultimo};`;
}

/** Qual medida do Cadastro de Logradouros o item pede. O texto precisa pedir a medida ("largura da
 * rua", "cotar largura da calçada"): só citar o cadastro não basta. Até 22/12/2026 a largura da RUA
 * caía também no item da calçada, no do carimbo e no do levantamento in loco. */
export function medidaPedida(textoItem: string): Medida | null {
  const t = semAcento(textoItem);
  if (!t.includes("cadastro de logradouros")) return null;
  if (/^\s*(rever|cotar|informar|indicar)( a)? largura da(s)? (rua|via)/.test(t)) return "via";
  if (/^\s*(rever|cotar|informar|indicar)( a)? largura da(s)? calcada/.test(t)) return "calcada";
  return null;
}

/** Observação que o item deve passar a ter; `null` = não mexer. Texto do analista nunca é trocado. */
export function observacaoDeLargura(textoItem: string, atual: string, vias: ViaSalva[]): string | null {
  const a = (atual ?? "").trim();
  if (a && !textoDeViaGeradoAqui(a)) return null;
  const medida = medidaPedida(textoItem);
  if (medida) {
    const novo = textoLarguras(vias, medida);
    return novo && novo !== a ? novo : null;
  }
  // Sobra do defeito antigo: a frase da rua gravada num item que não pede medida.
  return a && semAcento(textoItem).includes("cadastro de logradouros") ? "" : null;
}

/** Reconhece um texto escrito por este mesmo gerador — só ele pode ser atualizado numa consulta
 * nova. Texto do analista nunca é sobrescrito (regra 6 do Slot 5). */
export function textoDeViaGeradoAqui(texto: string) {
  return /^Para [ao] .+:\s*[\d.,]+m.*;$/.test(texto.trim());
}
