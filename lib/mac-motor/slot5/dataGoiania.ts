/**
 * lib/mac-motor/slot5/dataGoiania.ts — "hoje" em Goiânia. EXCLUSIVO do Slot 5. Puro.
 * O servidor roda em UTC: depois das 21h ele já está no dia seguinte, e o laudo saía com a data de amanhã.
 */
const FUSO = "America/Sao_Paulo"; // Goiânia segue o horário de Brasília

/** dd/mm/aaaa */
export const dataBR = (d: Date = new Date()) =>
  d.toLocaleDateString("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit", year: "numeric" });

/** aaaa-mm-dd */
export const dataISO = (d: Date = new Date()) => dataBR(d).split("/").reverse().join("-");
