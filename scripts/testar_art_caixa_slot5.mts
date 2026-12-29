/**
 * ART/RRT da caixa de recarga separada em projeto e execução (Slot 5).
 *   npx tsx scripts/testar_art_caixa_slot5.mts                      → casos montados
 *   npx tsx scripts/testar_art_caixa_slot5.mts "<pasta com ARTs>"   → também lê PDFs reais
 * Não usa IA nem banco.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { artsDaCaixa, conferirVolumeDaCaixa, preencherLip, lerPastaSlot5 } from "../lib/lerPastaSlot5";

let falhas = 0;
const t = (nome: string, real: unknown, esperado: unknown) => {
  const ok = JSON.stringify(real) === JSON.stringify(esperado);
  console.log(`${ok ? "  ok    " : "  FALHA "}${nome}${ok ? "" : ` → ${JSON.stringify(real)}`}`);
  if (!ok) falhas++;
};
const m2 = "METROS QUADRADOS", m3 = "METROS CUBICOS";
const art = (numero: string, rodada: number, papeis: string[], linhas: [string, string, string][]) => {
  const atividades = linhas.map(([descricao, quantidade, unidade]) => ({ descricao, quantidade, unidade }));
  return { nome: numero, hash: numero, rodada, papeis, atividades, dados: { numero, atividades }, temCamadaTexto: true, charsTexto: 900, paginas: 1, confianca: "alta" } as any;
};
const v = (vig: any, cat: any[], k: string) => (preencherLip(vig, artsDaCaixa(cat, vig)) as any)[k];

const rrt = art("RRT-P", 1, ["art_projeto", "art_caixa"], [["Projeto arquitetônico", "533,00", "metro quadrado"], ["Projeto de instalações prediais de águas pluviais", "2,46", "metro cúbico"]]);
const exe = art("ART-E", 1, ["art_execucao", "art_caixa"], [["EXECUCAO EDIFICIO", "533,00", m2], ["EXECUCAO REDE HIDRO-SANITARIA", "9,99", m3], ["EXECUCAO REDE DE AGUAS PLUVIAIS", "2,40", m3]]);
const vig = { art_projeto: rrt, art_execucao: exe, art_caixa: exe };
t("nº do projeto", v(vig, [rrt, exe], "numeroDeArtCaixaProjeto").valor, "RRT-P");
t("volume do projeto", v(vig, [rrt, exe], "volumeNaArtDeCaixaProjeto").valor, "2,46");
t("nº da execução", v(vig, [rrt, exe], "numeroDeArtCaixaExecucao").valor, "ART-E");
t("volume da execução é o de águas pluviais, não o da rede hidrossanitária", v(vig, [rrt, exe], "volumeNaArtDeCaixaExecucao").valor, "2,40");
t("campo antigo do número continua", v(vig, [rrt, exe], "numeroDeArtCaixa").valor, "ART-E");

const trocada = art("RRT-X", 1, ["art_caixa"], [["Execução de obra", "358,40", "metro cúbico"], ["Execução de instalações prediais de águas pluviais", "2,93", "metro cúbico"]]);
t("obra lançada em m³ não vira volume da caixa (44556)", artsDaCaixa([trocada]).execucao?.volume, "2,93");
t("sem ART de projeto da caixa, fica nulo", artsDaCaixa([trocada]).projeto, null);

const nova = art("RRT-P2", 2, ["art_projeto", "art_caixa"], [["Projeto de águas pluviais", "3,00", m3], ["Projeto arquitetônico", "533,00", m2]]);
t("rodada mais nova vence", artsDaCaixa([rrt, nova]).projeto?.item.nome, "RRT-P2");
const velha = { ...rrt, dataDocumento: "01/03/2026" }, retif = { ...rrt, nome: "RRT-P-R03", dataDocumento: "05/06/2026" };
t("na mesma rodada, vale a emitida por último", artsDaCaixa([velha, retif]).projeto?.item.nome, "RRT-P-R03");
const dedicada = art("ART-C", 1, ["art_caixa"], [["EXECUCAO REDE DE AGUAS PLUVIAIS", "2,46", m3]]);
t("na mesma rodada, a dedicada à caixa vence", artsDaCaixa([exe, dedicada], vig).execucao?.item.nome, "ART-C");
const mista = art("ART-M", 1, ["art_projeto", "art_execucao", "art_caixa"], [["EXECUCAO E PROJETO REDE DE AGUAS PLUVIAIS", "2,26", m3]]);
t("uma ART só para as duas coisas preenche os dois lados", [artsDaCaixa([mista]).projeto?.volume, artsDaCaixa([mista]).execucao?.volume], ["2,26", "2,26"]);

const sanea = art("ART-N", 1, ["art_execucao"], [["EXECUCAO E PROJETO SERVICOS AFINS E CORRELATOS EM SANEAMENTO", "2,26", m3]]);
t("caixa registrada como saneamento (48533, 47737)", [artsDaCaixa([sanea]).projeto?.volume, artsDaCaixa([sanea]).execucao?.volume], ["2,26", "2,26"]);
const semCaixa = art("ART-S", 1, ["art_execucao"], [["EXECUCAO EDIFICIO", "533,00", m2]]);
t("ART sem a caixa: vazio e justificado", [v({ art_execucao: semCaixa }, [semCaixa], "volumeNaArtDeCaixaExecucao").valor ?? null, v({ art_execucao: semCaixa }, [semCaixa], "volumeNaArtDeCaixaExecucao").resultado], [null, "NAO_ENCONTRADO"]);
t("sem ART na pasta: documento ausente", v({}, [], "numeroDeArtCaixaProjeto").resultado, "DOCUMENTO_AUSENTE");

const arts = artsDaCaixa([rrt, exe], vig); // projeto 2,46 · execução 2,40
t("projeto confere e execução não: NÃO", conferirVolumeDaCaixa(arts, 2.46).veredito, "NÃO");
t("as duas conferem: SIM", conferirVolumeDaCaixa(artsDaCaixa([mista]), 2.26).veredito, "SIM");
t("carimbo sem volume: sem resposta", conferirVolumeDaCaixa(arts, null).veredito, null);
const soExec = conferirVolumeDaCaixa(artsDaCaixa([trocada]), 2.93);
t("falta a do projeto: compara a que há e diz qual falta", [soExec.veredito, /projeto: volume da caixa não encontrado/.test(soExec.detalhe)], ["SIM", true]);
t("nenhuma com linha da caixa: vale o volume único, como antes", conferirVolumeDaCaixa({ projeto: null, execucao: null }, 2, 2).veredito, "SIM");
t("obra em m³ não entra no volume antigo (44556)", v({ art_execucao: trocada, art_caixa: trocada }, [trocada], "volumeNaArtDeCaixa").valor, "2,93");

for (const pasta of process.argv.slice(2)) {
  const entradas = fs.readdirSync(pasta).filter((n) => /^[^.]/.test(n) && /(ART|RRT).*\.pdf$/i.test(n)).map((nome) => {
    const buffer = new Uint8Array(fs.readFileSync(path.join(pasta, nome)));
    return { nome, rodada: 1, hash: crypto.createHash("sha256").update(buffer).digest("hex"), buffer };
  });
  const { campos } = await lerPastaSlot5(entradas as any) as any;
  console.log(`\n── ${path.basename(pasta)}: ${entradas.map((e) => e.nome).join(" · ")}`);
  for (const k of ["numeroDeArtCaixa", "volumeNaArtDeCaixa", "numeroDeArtCaixaProjeto", "volumeNaArtDeCaixaProjeto", "numeroDeArtCaixaExecucao", "volumeNaArtDeCaixaExecucao"])
    console.log(`  ${k.padEnd(30)} ${campos[k]?.valor ?? "— " + campos[k]?.resultado}`);
}
console.log(falhas ? `\n${falhas} falha(s)` : "\ntudo certo");
process.exit(falhas ? 1 : 0);
