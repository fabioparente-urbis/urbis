/**
 * Prova de que uma tela desatualizada do MAC do Slot 5 não apaga o que foi gravado por fora
 * (caso real: 48618, 22/12/2026). Roda a ROTA de verdade contra um banco SIMULADO em memória:
 * não lê nem grava produção.
 *
 *   npx esbuild scripts/testar_mac_slot5_tela_desatualizada.mts --bundle --platform=node --format=esm \
 *     --packages=external --alias:@/lib/supabaseAdmin=./scripts/apoio/supabaseFalso.mts \
 *     --alias:@/lib/mac-motor/slot5/autorizacao=./scripts/apoio/autorizacaoFalsa.mts \
 *     --alias:@/lib/mac-motor/slot5/modeloChecklist=./scripts/apoio/modeloFalso.mts --alias:next/server=next/server.js --outfile=.tmp_teste.mjs \
 *     && node .tmp_teste.mjs; rm -f .tmp_teste.mjs
 */
import assert from "node:assert/strict";
import { GET, PUT } from "@/app/api/mac/slot-05/analise/route";
import { mesclarAnalise, mesclarTexto, normalizarEstado } from "@/lib/mac-motor/slot5/mesclarAnalise";
// @ts-ignore — no teste, "@/lib/supabaseAdmin" é apelidado para este mesmo arquivo (ver o comando acima)
import { banco } from "./apoio/supabaseFalso.mts";

const linha = () => banco.analises_mac[0];
function zerar(itens: any = {}, fontes: any = {}, porItem: any = {}, obs = "") {
  banco.analises_mac = [{ id: "a1", processo_codigo: "T", tipo_processo: "slot_05", numero_analise: 1, excluido_em: null,
    itens, fontes, observacoes: obs, observacoes_por_item: porItem, aceites: {}, atualizado_em: "2026-01-01T00:00:00+00:00" }];
  banco.mac_historico = []; banco.aoLer = null;
}
const put = async (corpo: any) => {
  const r = await PUT({ json: async () => ({ id: "a1", ...corpo }) } as any);
  return { status: r.status, ...(await r.json()) };
};
let n = 0;
const caso = async (nome: string, f: () => Promise<void>) => { await f(); n++; console.log("✅", nome); };

await caso("48618: aba velha clica e as 12 marcas + 12 observações continuam", async () => {
  const filtros = Object.fromEntries(Array.from({ length: 165 }, (_, i) => [`f${i}`, "nao_aplica"]));
  zerar({ ...filtros });
  const base = normalizarEstado(linha());
  for (let i = 0; i < 12; i++) { linha().itens[`p${i}`] = "nao_conforme"; linha().observacoes_por_item[`p${i}`] = `obs ${i}`; }
  const r = await put({ ...base, itens: { ...base.itens, novo: "conforme" }, fontes: { novo: "manual" }, base });
  assert.equal(r.ok, true);
  assert.equal(Object.values(linha().itens).filter((x) => x === "nao_conforme").length, 12);
  assert.equal(Object.keys(linha().observacoes_por_item).length, 12);
  assert.equal(linha().itens.novo, "conforme");
  assert.equal(r.analise.itens.p0, "nao_conforme"); // volta para a tela
  assert.deepEqual(banco.mac_historico.map((h: any) => h.checklist_item_id), ["novo"]);
});

await caso("desmarcar e apagar observação de verdade continua funcionando", async () => {
  zerar({ a: "conforme", b: "conforme" }, { a: "manual" }, { a: "x", b: "y" });
  const base = normalizarEstado(linha());
  await put({ itens: { b: "conforme" }, fontes: {}, observacoes: "", observacoes_por_item: { a: "", b: "y" }, base });
  assert.deepEqual(linha().itens, { b: "conforme" });
  assert.equal(linha().observacoes_por_item.a, "");
  assert.equal(banco.mac_historico[0].status_novo, "limpo");
});

await caso("IA/filtro não passa por cima de resposta gravada por fora; clique manual passa", async () => {
  zerar({ a: "nao_conforme", b: "nao_conforme" }, { a: "manual", b: "manual" });
  const base = normalizarEstado({});
  await put({ itens: { a: "conforme", b: "conforme" }, fontes: { a: "IA", b: "manual" }, base });
  assert.deepEqual(linha().itens, { a: "nao_conforme", b: "conforme" });
  assert.equal(linha().fontes.a, "manual");
});

await caso("duas telas gravando no mesmo instante: as duas ficam", async () => {
  zerar();
  const base = normalizarEstado(linha());
  let vez = 0;
  banco.aoLer = () => { if (vez++ === 1) { linha().itens = { ...linha().itens, outra: "conforme" }; linha().atualizado_em = "2026-02-02T00:00:00+00:00"; } };
  const r = await put({ itens: { minha: "conforme" }, fontes: { minha: "manual" }, base });
  assert.equal(r.ok, true);
  assert.deepEqual(linha().itens, { outra: "conforme", minha: "conforme" });
});

await caso("aba da versão antiga do programa (sem base) só acrescenta", async () => {
  zerar({ a: "nao_conforme" }, {}, { a: "obs" });
  await put({ itens: { b: "conforme" }, fontes: {}, observacoes: "", observacoes_por_item: {} });
  assert.deepEqual(linha().itens, { a: "nao_conforme", b: "conforme" });
  assert.equal(linha().observacoes_por_item.a, "obs");
});

await caso("zerar/copiar análise (substituir) ainda troca tudo", async () => {
  zerar({ a: "conforme" }, {}, { a: "obs" }, "geral");
  await put({ substituir: true, itens: {}, fontes: {}, observacoes: "", observacoes_por_item: {}, status: "em_andamento" });
  assert.deepEqual([linha().itens, linha().observacoes_por_item, linha().observacoes], [{}, {}, ""]);
});

await caso("gravar só status ou decisões não mexe nas marcas", async () => {
  zerar({ a: "conforme" }); linha().aceites = { filtros: { f1: "recusado" } };
  await put({ status: "indeferido" });
  await put({ aceites: { filtros: { f2: "aceito" } } });
  assert.deepEqual(linha().itens, { a: "conforme" });
  assert.equal(linha().status, "indeferido");
  assert.deepEqual(linha().aceites, { filtros: { f1: "recusado", f2: "aceito" } });
});

await caso("análise apagada em outra tela: avisa em vez de gravar no vazio", async () => {
  zerar(); linha().excluido_em = "2026-01-01";
  assert.equal((await put({ itens: { a: "conforme" } })).status, 409);
  assert.deepEqual(linha().itens, {});
});

await caso("textos: digitação normal, mudança dos dois lados e reenvio sem duplicar", async () => {
  assert.equal(mesclarTexto("abc", "abcd", "abc"), "abcd");
  assert.equal(mesclarTexto("abc", "ab", "abc"), "ab");
  assert.equal(mesclarTexto("deles", "meu", ""), "meu\n\ndeles");
  assert.equal(mesclarTexto("meu\n\ndeles", "meu", ""), "meu\n\ndeles");
  assert.equal(mesclarTexto("NOVO\nbase", "base mais", "base"), "NOVO\nbase mais");
});

await caso("clicar enquanto a gravação viaja não perde o clique", async () => {
  const enviado = normalizarEstado({ itens: { a: "conforme" }, fontes: { a: "manual" } });
  const servidor = normalizarEstado({ itens: { a: "conforme", x: "nao_conforme" }, fontes: { a: "manual" } });
  const tela = normalizarEstado({ itens: { b: "conforme" }, fontes: { b: "manual" } }); // marcou b, desmarcou a
  assert.deepEqual(mesclarAnalise(servidor, tela, enviado).itens, { x: "nao_conforme", b: "conforme" });
});

await caso("a leitura devolve as análises também em `data` (aviso de conflito da fila offline)", async () => {
  zerar({ a: "conforme" });
  const r = await (await GET({ nextUrl: new URL("http://x/?codigo=T") } as any)).json();
  assert.equal(r.data[0].id, "a1"); assert.equal(r.analises[0].id, "a1");
});
console.log(`\n${n} casos OK`);
