// Slots 3 e 4 (PED) aceitam qualquer formato de número; Slots 1, 2 e 5 seguem com a regra deles.
// Rodar: npx tsx scripts/testar_numeracao_ped_livre.mts  (não lê nem grava no banco)
import { numeracaoDoAssunto, validarNumero } from "../lib/numeracao";

let ok = 0, falhas = 0;
function confere(slug: string, numeracao: string, numero: string, esperado: boolean) {
  const r = validarNumero(numeracaoDoAssunto({ slug, numeracao }), numero).ok;
  if (r === esperado) ok++;
  else { falhas++; console.log(`FALHA ${slug} "${numero}": veio ${r}, esperado ${esperado}`); }
}
for (const slug of ["slot_03", "slot_04"]) {
  for (const n of ["25.5.000082553-3", "91944504", "1", "12345", "PED 123/2026", "PED-2026.0001", "2026/000123", "A_1", " 77 "])
    confere(slug, "sei", n, true);
  for (const n of ["", "   ", "PED", "12~3", "12%3", "12?3", "12#3", "12,3", "12\\3", "/12", "..", "1".repeat(41)])
    confere(slug, "sei", n, false);
}
for (const slug of ["regularizacao", "aceite_sei"]) {
  for (const n of ["25.5.000082553-3", "91944504"]) confere(slug, "sei", n, true);
  for (const n of ["12345", "PED 123/2026", "2026/000123"]) confere(slug, "sei", n, false);
}
for (const n of ["12345", "1234567"]) confere("slot_05", "alvara", n, true);
for (const n of ["25.5.000082553-3", "PED 12"]) confere("slot_05", "alvara", n, false);
console.log(`${ok}/${ok + falhas} ok`);
process.exit(falhas ? 1 : 0);
