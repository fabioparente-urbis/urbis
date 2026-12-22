/**
 * lib/avisoIntervalo.ts — "este aviso já apareceu há pouco?". Utilitário puro de tela, sem regra de
 * slot: guarda no navegador a hora da última vez. Sem localStorage, o aviso aparece sempre.
 */
export function passouIntervalo(ultima: string | null, minutos: number, agora: number): boolean {
  const t = Number(ultima);
  // Hora no futuro = relógio do computador mexido: não pode calar o aviso para sempre.
  return !ultima || !Number.isFinite(t) || t > agora || agora - t >= minutos * 60_000;
}
const chaveDe = (nome: string) => `urbis_aviso|${nome}`;

export function podeAvisar(nome: string, minutos: number): boolean {
  try { return passouIntervalo(localStorage.getItem(chaveDe(nome)), minutos, Date.now()); } catch { return true; }
}
export function marcarAviso(nome: string): void {
  try { localStorage.setItem(chaveDe(nome), String(Date.now())); } catch { /* aparece de novo */ }
}
