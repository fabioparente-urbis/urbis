/**
 * Prova dos seis defeitos médios/menores do Slot 5 corrigidos em 22/12/2026. Rotas de verdade contra
 * banco SIMULADO: não lê nem grava produção. Mesmo comando de testar_slot5_tres_graves.mts, trocando o nome.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import * as XLSX from "xlsx";
import ExcelJS from "exceljs";
// @ts-ignore — o mesmo arquivo apelidado nas rotas
import { banco } from "./apoio/bancoFalsoLipSlot5.mts";
import { GET as carregar } from "@/app/api/aprovacao-projeto/processo/carregar/route";
import { POST as salvar } from "@/app/api/aprovacao-projeto/processo/salvar/route";
import { POST as importar } from "@/app/api/aprovacao-projeto/processo/importar-lip/route";
import { avaliarCondicao } from "@/lib/mac-motor/slot5/aplicabilidade";
import { ASSUNTO_ID_SLOT5 } from "@/lib/mac-motor/slot5/constantes";
import { dataBR, dataISO } from "@/lib/mac-motor/slot5/dataGoiania";
import { gerarLaudoSlot5 } from "@/lib/geradores/gerarLaudoSlot5";

let n = 0;
const caso = async (nome: string, f: () => unknown) => { await f(); n++; console.log(`✅ ${nome}`); };
const c = (valor: string) => ({ valor, origem: "manual" });
const analise = (id: string, numero: number, extra = {}) => ({ id, processo_codigo: "1", tipo_processo: "slot_05", numero_analise: numero, status: "em_andamento", itens: {}, fontes: {}, atualizado_em: "t0", ...extra });
const zerar = (analises: any[] = [analise("viva", 1)]) => Object.assign(banco, {
  falhar: null, assuntos: [], mac_historico: [], processo_historico: [],
  processos: [{ id: "p1", codigo: "1", tipo_processo: "slot_05", analista_id: "u1", lip_finalizado: true, lip_incompleto: true, tags: [{ tipo: "laudo" }], laudo_campos_ocultos: ["quadra"], dados: { quadra: c("10") } }],
  mac_checklist_itens: [{ id: "i1", modelo_id: "m", ativo: true, chave_lip: "lote", texto: "Conferir lote" }, { id: "i2", modelo_id: "m", ativo: true, chave_lip: "bairro", texto: "Conferir bairro" }],
  analises_mac: analises,
  lip_abas: [
    { nome: "INICIO", ordem: 1, assunto_id: ASSUNTO_ID_SLOT5, lip_campos: [{ chave: "quadra", label: "QUADRA" }] },
    { nome: "INICIO", ordem: 2, assunto_id: "outro", lip_campos: [{ chave: "quadraDoSlot1", label: "QUADRA" }] },
  ],
});
const gravar = (dados: any) => salvar({ json: async () => ({ id: "1", dados }) } as any);

await caso("4 · reabrir a ficha traz finalizado, não concluído, laudo e campos ocultos", async () => {
  zerar(); const d = (await (await carregar({ url: "http://x/?id=1" } as any)).json()).data;
  assert.equal(d.lip_finalizado, true); assert.equal(d.lip_incompleto, true);
  assert.equal(d.tags.length, 1); assert.deepEqual(d.laudo_campos_ocultos, ["quadra"]);
});
await caso("5 · filtro só decide com todos os campos preenchidos", () => {
  const ver = (lip: any) => avaliarCondicao({ tipo: "CAMPO_LIP_AUSENTE", camposLip: ["a", "b"], valorEsperado: null, termos: [], papeis: [] }, lip, {});
  assert.equal(ver({ a: c("NP") }).veredicto, null); assert.match(ver({ a: c("NP") }).justificativa, /: b$/);
  assert.equal(ver({ a: c("NP"), b: c("NÃO") }).veredicto, true);
  assert.equal(ver({ a: c("SIM") }).veredicto, false); assert.equal(ver({ b: c("SIM") }).veredicto, false);
  assert.equal(ver({}).veredicto, null);
});
await caso("6 · aviso de número não registrado vale também com padrão aplicado", () => {
  const tela = fs.readFileSync("app/analise-aprovacao-projeto/[codigo]/page.tsx", "utf8");
  assert.match(tela, /\(padraoAplicado\s+\?[^\n]+\n\s+: [^\n]+exigência\(s\\?\)\.`\)\n\s+\+ \(perdidas/);
});
await caso("8 · X vira Não Conforme na análise viva, com fonte e histórico; em branco não marca", async () => {
  zerar([analise("viva", 1), analise("apagada", 2, { excluido_em: "x" })]);
  await gravar({ lote: c("x"), bairro: { valor: "", origem: "padrao" } });
  assert.deepEqual(banco.analises_mac[0].itens, { i1: "nao_conforme" });
  assert.deepEqual(banco.analises_mac[0].fontes, { i1: "X no LIP (lote)" });
  assert.deepEqual(banco.analises_mac[1].itens, {}); assert.equal(banco.mac_historico.length, 1);
});
await caso("8 · não troca resposta existente nem mexe em análise emitida ou indeferida", async () => {
  for (const extra of [{ itens: { i1: "conforme" } }, { numero_despacho: "7" }, { numero_parecer: "7" }, { status: "indeferido" }]) {
    zerar([analise("viva", 1, extra)]); const antes = JSON.stringify(banco.analises_mac);
    await gravar({ lote: c("X") }); assert.equal(JSON.stringify(banco.analises_mac), antes);
  }
});
await caso("9 · laudo às 21h30 sai com a data de Goiânia", async () => {
  const noite = new Date("2026-12-22T21:30:00-03:00");
  assert.equal(dataBR(noite), "22/12/2026"); assert.equal(dataISO(noite), "2026-12-22");
  const { buffer } = await gerarLaudoSlot5({ dados: { quadra: { valor: "1" } }, dataEmissao: noite });
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buffer as any);
  assert.equal((wb.getWorksheet("Laudo5")!.getCell("M144").value as Date).toISOString().slice(0, 10), "2026-12-22");
});
const planilha = () => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([{ Aba: "INICIO", Campo: "QUADRA", Valor: "77" }]), "LIP");
  const f = new FormData(); f.append("file", new Blob([XLSX.write(wb, { type: "buffer", bookType: "xlsx" })])); f.append("codigo", "1");
  return importar({ formData: async () => f } as any);
};
await caso("10 · importar usa o campo do Slot 5, não o de mesmo nome de outro slot", async () => {
  zerar(); assert.equal((await planilha()).status, 200);
  assert.equal(banco.processos[0].dados.quadra.valor, "77"); assert.equal("quadraDoSlot1" in banco.processos[0].dados, false);
});
await caso("10 · importar em processo de outro analista é recusado", async () => {
  zerar(); banco.processos[0].analista_id = "outro";
  assert.equal((await planilha()).status, 403); assert.equal(banco.processos[0].dados.quadra.valor, "10");
});
console.log(`\n${n} casos OK`);
