/**
 * Medidores de espaço (Supabase e R2). Os limites são os dos planos grátis conhecidos em
 * 01/12/2026 — conferir no painel se o fornecedor mudar.
 */
export const MB = 1024 * 1024;
export const GB = 1024 * MB;
export const LIMITE_BANCO = 500 * MB;
export const LIMITE_ARQUIVOS_SUPABASE = 1 * GB;
export const LIMITE_R2 = 10 * GB;

export type Medidor = {
  id: string; nome: string; usado: number | null; limite: number; erro: string | null; detalhe: string | null;
};

export const nivelUso = (usado: number, limite: number): "alerta" | "atencao" | "ok" =>
  usado / limite >= 0.85 ? "alerta" : usado / limite >= 0.7 ? "atencao" : "ok";

export const tamanho = (b: number) =>
  b >= GB ? `${(b / GB).toFixed(2).replace(".", ",")} GB` : `${(b / MB).toFixed(1).replace(".", ",")} MB`;

/** Soma uma página da resposta XML do ListObjectsV2. */
export function somarPaginaS3(xml: string): { bytes: number; arquivos: number; proximo: string | null } {
  let bytes = 0, arquivos = 0;
  for (const m of xml.matchAll(/<Size>(\d+)<\/Size>/g)) { bytes += Number(m[1]); arquivos++; }
  const token = xml.match(/<NextContinuationToken>([^<]+)<\/NextContinuationToken>/)?.[1] ?? null;
  return { bytes, arquivos, proximo: token?.replace(/&amp;/g, "&") ?? null };
}
