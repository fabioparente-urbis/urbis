/**
 * Carga e descarga do Slot 5 — Lei 10.845/2022, art. 16 + IN 2/2025, Anexo III.
 * Puro: não toca banco nem IA.
 *
 *   npx tsx scripts/testar_carga_descarga_slot5.mts
 */
import { avaliarCargaDescarga, type DadosEstudos } from "../lib/mac-motor/slot5/estudosExigencias";

let falhas = 0;
function t(nome: string, ok: boolean, extra?: unknown) {
  console.log(`${ok ? "✅" : "❌"} ${nome}${ok ? "" : ` → ${JSON.stringify(extra)}`}`);
  if (!ok) falhas++;
}
// CNAE de vestuário: fora das listas de EIT/EIV. Capacidade e vagas preenchidas fecham os estudos.
const LOJA: DadosEstudos = { cnae: "478140000", habitacional: false, vagas: 10, capacidadeReuniao: 0, alunosPorTurno: 0 };
function confere(nome: string, d: DadosEstudos, veredito: string, minimo: number | null) {
  const r = avaliarCargaDescarga({ ...LOJA, ...d });
  t(nome, r.veredito === veredito && r.minimo === minimo, r);
  return r;
}

const FAIXAS: [number, string, number | null][] = [
  [0, "dispensado", null], [179.99, "dispensado", null], [180, "exigido", 25], [360, "exigido", 25],
  [360.01, "exigido", 50], [540, "exigido", 50], [540.01, "exigido", 100], [1500, "exigido", 100],
  [1500.01, "exigido", 200], [3000, "exigido", 200], [3000.01, "exigido", 400], [5000, "exigido", 400],
  [5000.01, "exigido", 50],
];
for (const [m2, v, min] of FAIXAS) {
  confere(`I · depósito ${m2} m²`, { areaDepositoProducao: m2 }, v, min);
}
for (const [m2, v, min] of FAIXAS.filter(([m]) => m <= 5000)) {
  confere(`II · área de cálculo ${m2} m²`, { atividadeAnexoI: true, areaAtividade: m2, areaAdministrativa: 0 }, v, min);
}

const ANEXO: DadosEstudos = { atividadeAnexoI: true };
confere("II · 1.000 − 100 adm, sem depósito → 100", { ...ANEXO, areaAtividade: 1000, areaAdministrativa: 100 }, "exigido", 100);
confere("I+II · mesma loja com 200 de depósito → 100", { ...ANEXO, areaAtividade: 1000, areaAdministrativa: 100, areaDepositoProducao: 200 }, "exigido", 100);
confere("II · 150 m² é isento (sem o piso de 25 da IN 8/2023)", { ...ANEXO, areaAtividade: 150 }, "dispensado", null);
confere("II · desconto da administrativa leva à isenção", { ...ANEXO, areaAtividade: 200, areaAdministrativa: 30 }, "dispensado", null);
confere("II · falta a administrativa → sem dado", { ...ANEXO, areaAtividade: 1000 }, "sem_dado", null);
confere("II · falta a área ocupada → sem dado", { ...ANEXO, areaAdministrativa: 10 }, "sem_dado", null);
confere("II · administrativa maior que a ocupada → sem dado", { ...ANEXO, areaAtividade: 200, areaAdministrativa: 300 }, "sem_dado", null);
confere("sem depósito informado e sem exigência → sem dado", {}, "sem_dado", null);

const SUPER: DadosEstudos = { cnae: "471130200", areaAtividade: 2000 };
confere("III · EIT exigido, sem depósito → 50", { ...SUPER, areaDepositoProducao: 0 }, "exigido", 50);
confere("III+II · EIT exigido e tabela pede 200 → 200", { ...SUPER, ...ANEXO, areaAdministrativa: 0 }, "exigido", 200);
confere("III · macroprojeto acima de 5.000 m² → 50", { areaAtividade: 5000.01, areaDepositoProducao: 0 }, "exigido", 50);
confere("III · habitacional acima de 5.000 m² não é macroprojeto", { areaAtividade: 6000, areaDepositoProducao: 0, habitacional: true }, "dispensado", null);

const aberto = avaliarCargaDescarga({ ...ANEXO, cnae: "000000008", areaAtividade: 150 });
t("EIT/EIV em aberto: isento, com aviso dos 50 m²", aberto.veredito === "dispensado" && /ainda sem dado/.test(aberto.porQue), aberto);
t("pátio de 99 não atende 100", avaliarCargaDescarga({ ...LOJA, areaDepositoProducao: 600, areaPatioProjetada: 99 }).atende === false);
t("pátio de 100 atende 100", avaliarCargaDescarga({ ...LOJA, areaDepositoProducao: 600, areaPatioProjetada: 100 }).atende === true);
t("nenhum texto cita a IN 8/2023", !/0?0?8\/2023/.test(aberto.porQue));

console.log(falhas ? `\n${falhas} falha(s)` : "\nTudo certo");
process.exit(falhas ? 1 : 0);
