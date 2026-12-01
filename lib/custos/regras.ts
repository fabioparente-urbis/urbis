/**
 * Regras puras de Admin → Custos (sem banco, para valer no servidor e na tela).
 *
 * As fichas dos serviços são o que se SABIA em 01/12/2026. `confirmado: false` quer dizer que
 * ninguém conferiu o valor no painel do fornecedor — a tela mostra "a conferir", nunca R$ 0.
 */
export type Servico = {
  id: string; nome: string; paraQue: string; cobranca: string; confirmado: boolean; link: string;
};

export const SERVICOS: Servico[] = [
  { id: "railway", nome: "Railway", paraQue: "Deixa o site no ar", cobranca: "Hobby: mínimo US$ 5/mês + uso acima disso", confirmado: true, link: "https://railway.com/workspace/billing" },
  { id: "supabase", nome: "Supabase", paraQue: "Banco de dados", cobranca: "Plano grátis (conferido em 01/12/2026)", confirmado: true, link: "https://supabase.com/dashboard/org/_/billing" },
  { id: "gemini", nome: "Google Gemini", paraQue: "Leitura dos processos", cobranca: "Pré-pago (recargas) — conta urbis-gemini", confirmado: true, link: "https://aistudio.google.com/usage" },
  { id: "cloudflare", nome: "Cloudflare R2", paraQue: "Guarda arquivos", cobranca: "A conferir no painel", confirmado: false, link: "https://dash.cloudflare.com/" },
  { id: "groq", nome: "Groq", paraQue: "Voz em texto no URBI", cobranca: "A conferir no painel", confirmado: false, link: "https://console.groq.com/" },
  { id: "anthropic", nome: "Anthropic (API)", paraQue: "Só 2 rotas antigas do LIP", cobranca: "A conferir no painel", confirmado: false, link: "https://console.anthropic.com/" },
  { id: "vercel", nome: "Vercel", paraQue: "Prévias a cada PR", cobranca: "Plano a conferir", confirmado: false, link: "https://vercel.com/dashboard" },
  { id: "outro", nome: "Outro", paraQue: "Qualquer outro gasto do URBIS", cobranca: "—", confirmado: true, link: "" },
];

export const nomeServico = (id: string) => SERVICOS.find((s) => s.id === id)?.nome ?? id;

/** Primeiro mês que o sistema pergunta. */
export const PRIMEIRO_MES = "2026-12";

/** Data de hoje (AAAA-MM-DD) no fuso de Goiânia. */
export function hojeBR(agora: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
}

/** Dia da pergunta: dia 30; em fevereiro, o último dia do mês. */
export function diaDaConferencia(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${mes}-${String(Math.min(30, ultimo)).padStart(2, "0")}`;
}

function proximoMes(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
}

/** Meses cujo dia de conferência já chegou e ninguém respondeu, do mais antigo ao mais novo. */
export function mesesPendentes(respondidos: string[], hoje: string = hojeBR()): string[] {
  const ja = new Set(respondidos);
  const out: string[] = [];
  for (let mes = PRIMEIRO_MES; diaDaConferencia(mes) <= hoje; mes = proximoMes(mes)) {
    if (!ja.has(mes)) out.push(mes);
  }
  return out;
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const nomeMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]}/${mes.slice(0, 4)}`;

/** "1.234,56", "1234,56" ou "1234.56" → número positivo; senão null. */
export function lerValor(v: unknown): number | null {
  let s = String(v ?? "").replace(/[R$US\s]/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) && n > 0 && n < 1e9 ? Math.round(n * 100) / 100 : null;
}
