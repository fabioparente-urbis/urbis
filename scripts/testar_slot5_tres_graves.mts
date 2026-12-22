/**
 * Prova dos três defeitos graves do Slot 5 corrigidos em 22/12/2026. Roda as ROTAS de verdade contra
 * um banco SIMULADO em memória: não lê nem grava produção, não consome número.
 *
 *   A=./scripts/apoio/bancoFalsoLipSlot5.mts; npx esbuild scripts/testar_slot5_tres_graves.mts --bundle \
 *     --platform=node --format=esm --packages=external --alias:@supabase/supabase-js=$A \
 *     --alias:@/lib/supabaseAdmin=$A --alias:@/lib/auth=$A --alias:@/lib/mac-motor/slot5/autorizacao=$A \
 *     --alias:@/lib/mac-motor/slot5/modeloChecklist=$A --alias:@/lib/macAnalisesPuladas=$A \
 *     --alias:@/lib/macLimiteAnalises=$A --alias:next/server=next/server.js --outfile=.tmp_teste.mjs \
 *     && node .tmp_teste.mjs; rm -f .tmp_teste.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
// @ts-ignore — o mesmo arquivo apelidado nas rotas (ver o comando acima)
import { banco } from "./apoio/bancoFalsoLipSlot5.mts";
import { POST as salvar } from "@/app/api/aprovacao-projeto/processo/salvar/route";
import { POST as restaurar } from "@/app/api/aprovacao-projeto/processo/restaurar/route";
import { POST as despacho } from "@/app/api/mac/slot-05/despacho/route";
import { viasForamVerificadas } from "@/lib/mac-motor/slot5/viasVerificadas";
import { avaliarEstudos, listaDeCnaes, vereditoDoEstudo } from "@/lib/mac-motor/slot5/estudosExigencias";

let n = 0;
const caso = async (nome: string, f: () => unknown) => { await f(); n++; console.log(`✅ ${nome}`); };
const post = async (rota: any, corpo: unknown) => rota({ json: async () => corpo, headers: new Headers() });
const c = (valor: string) => ({ valor, origem: "manual" });
const vias = [{ nome_logradouro: "R X", largura_via: 13 }];
const zerar = () => {
  Object.assign(banco, {
    falhar: null, assuntos: [{ id: "a5", slug: "slot_05" }], processo_historico: [], usuarios: [{ id: "u1", nome: "Teste" }],
    auditoria_log: [{ id: "e1", registro_id: "p1", dados_antes: { dados: { quadra: c("9") } } }],
    processos: [{ id: "p1", codigo: "1", tipo_processo: "slot_05", assunto_id: "a5", dados: {
      quadra: c("10"), lote: c("5"), pav: c("1"), vias, ehTerreo: { valor: "SIM" }, divergenciasChaves: { valor: "|iptu|" } } }],
    mac_checklist_itens: [{ id: "i1", modelo_id: "m", ativo: true, texto: "Cotar o recuo", grupo: "RECUOS", ordem: 1 }],
    analises_mac: [{ id: "an", processo_codigo: "1", tipo_processo: "slot_05", numero_analise: 1, itens: { i1: "nao_conforme" }, aceites: { vias: { como: "confirmado" } } }],
  });
};
const dados = () => banco.processos[0].dados;

await caso("1 · salvar a ficha não apaga as vias nem os campos internos", async () => {
  zerar();
  const r = await post(salvar, { id: "1", dados: { quadra: c("11"), pav: c("1") } });
  assert.equal((await r.json()).ok, true);
  assert.equal(dados().quadra.valor, "11");
  assert.deepEqual(dados().vias, vias);
  assert.equal(viasForamVerificadas({ vias: { como: "cadastro" } }, dados().vias), true);
  assert.equal(dados().ehTerreo.valor, "SIM");
  assert.equal(dados().divergenciasChaves.valor, "|iptu|");
  assert.equal("lote" in dados(), false, "campo da ficha que não veio continua saindo");
});
await caso("1 · mudou o nº de pavimentos: o 'é térreo' antigo não fica", async () => {
  zerar(); await post(salvar, { id: "1", dados: { pav: c("2") } });
  assert.equal("ehTerreo" in dados(), false);
});
await caso("1 · leitura nova sem divergência apaga a divergência antiga", async () => {
  zerar(); await post(salvar, { id: "1", dados: { pav: c("1"), divergenciasChaves: { valor: "", origem: "urbis" } } });
  assert.equal("divergenciasChaves" in dados(), false);
  assert.deepEqual(dados().vias, vias);
});
await caso("1 · Limpar LIP zera a ficha e mantém só as vias", async () => {
  zerar(); await post(salvar, { id: "1", dados: {} });
  assert.deepEqual(dados(), { vias });
});
await caso("1 · restaurar versão antiga não apaga as vias", async () => {
  zerar(); const r = await post(restaurar, { auditoria_id: "e1", codigo: "1" });
  assert.equal((await r.json()).ok, true);
  assert.equal(dados().quadra.valor, "9"); assert.deepEqual(dados().vias, vias);
});

const eiv = (cnae: string, areaAtividade = 3000) => vereditoDoEstudo(avaliarEstudos({ cnae, areaAtividade }), "EIV").veredito;
await caso("2 · supermercado exige EIV em qualquer posição da lista", () => {
  for (const x of ["471130200", "478140000 / 471130200", "471130200 / 478140000", "4781-4/00, 4711-3/02",
    "4781400/4711302", "47.81-4/00 47.11-3/02", "4781-4/00 / 4711-3/02", "000000008 / 471130200"]) assert.equal(eiv(x), "exigido", x);
});
await caso("2 · sem atividade da lista segue dispensado; código sem uso segue 'sem dado'", () => {
  assert.equal(eiv("478140000 / 561120100"), "dispensado");
  assert.equal(eiv("4781-4/02"), "dispensado");
  assert.equal(eiv("471130200", 2000), "dispensado");
  assert.equal(eiv("000000008"), "sem_dado"); assert.equal(eiv("478140000 / 000000008"), "sem_dado");
  assert.equal(eiv(""), "sem_dado"); assert.equal(eiv("X"), "sem_dado");
  assert.deepEqual(listaDeCnaes("4711-3/02"), ["4711302"]);
});

await caso("3 · despacho sai normal com a exigência", async () => {
  zerar(); const r = await post(despacho, { codigo: "1", numeroDespacho: "1", analiseId: "an" });
  assert.equal(r.status, 200); assert.equal(r.headers.get("X-Exigencias"), "1");
});
await caso("3 · checklist fora do ar: erro, nunca um despacho sem exigências", async () => {
  zerar(); (banco as any).falhar = "mac_checklist_itens";
  const r = await post(despacho, { codigo: "1", numeroDespacho: "1", analiseId: "an" });
  assert.equal(r.status, 500);
});
await caso("3 · a tela só gera e só consome número com a gravação confirmada", () => {
  const tela = fs.readFileSync("app/analise-aprovacao-projeto/[codigo]/page.tsx", "utf8");
  const emitir = tela.slice(tela.indexOf("async function emitirDespacho()"), tela.indexOf("const salvar = useCallback"));
  const trava = emitir.indexOf("if (!(await salvar(true)))");
  assert.ok(trava > 0 && trava < emitir.indexOf('fetch("/api/mac/slot-05/despacho"') && trava < emitir.indexOf("modo=commit"));
  const corpo = tela.slice(tela.indexOf("const salvar = useCallback"), tela.indexOf("salvarObsRef.current = ()"));
  assert.equal(corpo.match(/return true;/g)?.length, 1); assert.equal(corpo.match(/return false;/g)?.length, 2);
});
console.log(`\n${n} casos OK`);
