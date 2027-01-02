/** Laudo do Slot 5: taxa, vagas exigidas e ruas do quadro de recuos. Uso: npx tsx scripts/testar_laudo_slot5.mts */
import ExcelJS from "exceljs";
import { calcularLaudo } from "../lib/mac-motor/slot5/laudoSlot5";
import { gerarLaudoSlot5 } from "../lib/geradores/gerarLaudoSlot5";
let falhas = 0;
const t = (nome: string, real: unknown, esperado: unknown) => {
  const ok = JSON.stringify(real) === JSON.stringify(esperado);
  console.log((ok ? "✅ " : "❌ ") + nome + (ok ? "" : ` → ${JSON.stringify(real)}`)); if (!ok) falhas++;
};
const lip = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).map(([k, valor]) => [k, { valor }]));
const base = { logradouro: "R 2", via2: "NP", via3: "NP", via4: "NP", areaTerreno: "600", areaTotal: "358,40", areaTotalPrivativa: "NP",
  habitacional: "NÃO", cnae: "432150000", totalASerDescontadoNoCalculo: "235,09", areaOcupadaPelaAtividade: "123,31",
  totalDeVagasExigidasParaEssas: "1", vagasPcdExigido: "1", vagasIdosoExigido: "0" };
const calc = (o = {}) => calcularLaudo(lip({ ...base, ...o }), { dataEmissao: new Date("2026-12-29T15:00:00Z") });
const taxa = (r: ReturnType<typeof calc>) => ["J142", "D147", "D148", "D149"].map((k) => r.celulas[k]);

t("comercial (44556): taxa sobre a área total", taxa(calc()), [358.4, 358.4, 358.4, 358.4]);
t("comercial com privativa preenchida (50724): taxa sobre a total", taxa(calc({ areaTotal: "3572,10", areaTotalPrivativa: "3.167,10" }))[0], 3572.1);
t("habitacional: taxa sobre a privativa, com aviso", [taxa(calc({ habitacional: "SIM", areaTotalPrivativa: "300,00" }))[0], calc({ habitacional: "SIM", areaTotalPrivativa: "300,00" }).avisos.some((a) => a.startsWith("J142"))], [300, true]);
t("sem área: vazio e avisado, nunca 0", [taxa(calc({ areaTotal: "" })), calc({ areaTotal: "" }).avisos.some((a) => a.startsWith("J142"))], [["", "", "", ""], true]);
t("vagas exigidas: 1, não 2,74", [calc().celulas.K128, calc().celulas.D151, calc().celulas.H128, calc().celulas.L127], [1, 1, 90, 123.31]);
t("sem vagas no LIP: calcula pela tabela", calc({ totalDeVagasExigidasParaEssas: "" }).celulas.K128, 1);
t("LIP divergente da tabela: avisa", calc({ totalDeVagasExigidasParaEssas: "5" }).avisos.some((a) => a.startsWith("K128")), true);
t("1 vaga exigida com idoso 1: avisa", calc({ vagasIdosoExigido: "1" }).avisos.some((a) => a.startsWith("M131")), true);
const d = calc({ via2: "AV T-1" }).celulas;
t("frentes são as vias do processo", [d.I56, d.J56, d.K56, d.L56], ["FRENTE - R 2", "FRENTE - AV T-1", "", ""]);

const wb = new ExcelJS.Workbook();
await wb.xlsx.load((await gerarLaudoSlot5({ dados: lip(base), assinatura: "Teste" })).buffer as any);
const ws = wb.getWorksheet("Laudo5")!;
const texto: string[] = []; ws.eachRow((r) => r.eachCell((c) => { if (c.value != null) texto.push(JSON.stringify(c.value)); }));
t("nenhuma rua do processo-modelo no arquivo", texto.filter((x) => /RSL|ANAPOLIS|AGROPECU|50724/i.test(x)), []);
t("arquivo: célula da taxa preenchida", ws.getCell("J142").value, 358.4);
t("impressão: uma folha de largura, altura livre", [ws.pageSetup.fitToPage, ws.pageSetup.fitToWidth, ws.pageSetup.fitToHeight], [true, 1, 0]);
t("impressão: área B2:N152", String(ws.pageSetup.printArea).replace(/\$/g, ""), "B2:N152");
process.exit(falhas ? 1 : 0);
