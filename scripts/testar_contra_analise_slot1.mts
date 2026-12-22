/** Contra-análise com o ChatGPT da Regularização SEI (Slot 1). Puro, dados inventados.  npx tsx scripts/testar_contra_analise_slot1.mts */
import { readFileSync } from "node:fs";
import {
  comparar, conferirProva, cruzar, lerResposta, mensagemDaRodada, montarDesempate, montarRodadas, ocultarPessoais, ondeEsta, resumoEmTexto, type Sessao,
} from "../lib/regularizacaoSei/contraAnalise/rotina";
import { classificarArquivo, documentosQueFaltam, FATOS, numero } from "../lib/regularizacaoSei/contraAnalise/regras";
import { escolherArquivos, rodapeSei, tarjaNaImagem, tirarFolha } from "../lib/regularizacaoSei/contraAnalise/kit";
let falhas = 0;
const t = (n: string, ok: boolean, x?: unknown) => { console.log(`${ok ? "✅" : "❌"} ${n}${ok ? "" : ` → ${JSON.stringify(x)}`}`); if (!ok) falhas++; };

const itens = [
  { id: "a", grupo: "DOCUMENTAÇÃO", ordem: 1, texto: "Anexar comprovação de existência;" },
  { id: "b", grupo: "DOCUMENTAÇÃO", ordem: 2, texto: "Rever ART de Fulana Teste da Silva;" },
  { id: "c", grupo: "PROJETO", ordem: 3, texto: "Informar o número de pavimentos;" },
  { id: "d", grupo: "PROJETO", ordem: 4, texto: "Representar os cortes cotados;" },
  { id: "e", grupo: "PROJETO", ordem: 5, texto: "Atenção: marco temporal", gera_indeferimento: true },
];
const marcas: Record<string, any> = { a: "conforme", b: "nao_conforme", c: "conforme", d: "nao_aplica", e: null };
const dados: Record<string, any> = {
  proprietario: { valor: "Fulana Teste da Silva" }, nome_responsavel_arq: { valor: "Arquiteto X" }, areaTotal: { valor: "1.410,13" }, laudo: { valor: "7654321" }, vistoriaEstruturaConcluida: { valor: "SIM" }, areaVistoria: { valor: "1.416,70" },
  areaTerreno: { valor: "533,00", rotulo: "Área do terreno" }, bairro: { valor: "Centro", origem: "padrao" }, seiComprovacao: { valor: "7103712" }, tombado: { valor: "NP" }, embargo: { valor: "NÃO" },
};
const { rodadas, comVoce } = montarRodadas({ itens, marcas, dados });
const s: Sessao = {
  versao: 1, pacote: "ABC123", codigo: "25.28.000001552-8", analiseId: "x", numeroAnalise: 1, criadoEm: 0, rodadas, comVoce, medidasLote: "Averbação de 10/03/1988 com 120,00 m²",
  docs: [{ id: "D1", tipo: "Vistoria fiscal", folhas: 3 }],
  paginas: [{ doc: "D1", folha: 1, parte: 0, partes: 0, codigo: "AAAA", sei: { numero: "8898330", pagina: 99 } }, { doc: "D1", folha: 3, parte: 0, partes: 0, codigo: "CCCC", digitalizada: true }],
  codigosVistos: ["AAAA", "CCCC"], respostas: {}, decisoes: {},
};
t("ordem: enxergar, cruzamentos, exigências, conformes, em branco, não se aplica, ficha", rodadas.map((r) => r.tipo).join() === "inventario,fatos,exigencias,itens,itens,itens,ficha", rodadas.map((r) => r.tipo));
t("nenhum item some: ou é perguntado ou fica com o analista", new Set([...rodadas.flatMap((r) => r.refs.flatMap((x) => x.itemIds)), ...(comVoce.length ? ["a"] : [])]).size === itens.length && comVoce.length === 1);
const tudo = rodadas.map((r) => mensagemDaRodada(s, r)).join("\n");
t("nome do proprietário e do profissional não saem", !/Fulana|Arquiteto X/.test(tudo));
t("a resposta do MAC não vai", !/não conforme no|sistema marcou|✅/i.test(tudo));
t("valor de fábrica, NP, número de SEI e nomes ficam fora da ficha", rodadas.at(-1)!.refs.map((r) => r.ref).join() === "areaTerreno", rodadas.at(-1)!.refs);
t("a mensagem fala de Regularização, e não de Aceite nem projeto novo", /04\/03\/2022/.test(tudo) && /LC 314\/2018, Título I,/.test(tudo) && !/não aplique a LC 314|1995|1992|Título II|LC 349/.test(tudo));
t("quem calcula a caixa é o URBIS", /quem calcula é o URBIS/.test(tudo));
t("folha tirada do kit não é anunciada", /folha 1, 3\)/.test(tudo));
t("códigos não vazam", !/AAAA|CCCC/.test(tudo));
t("RG, CPF e telefone somem", !/\d{5}/.test(ocultarPessoais("RG nº 1234567 SSP CPF 111.222.333-44 (62) 98218-3732")), ocultarPessoais("RG nº 1234567 SSP CPF 111.222.333-44 (62) 98218-3732"));

const cr = rodadas[1], base = { doc: "D1", folha: 1, origem: "texto", trecho: "area construida 1.416,70", motivo: "" };
const env = (n: number, respostas: any[]) => JSON.stringify({ pacote: "ABC123", rodada: n, avisos: [], respostas });
const l = lerResposta(s, cr, env(1, [
  { ...base, item: "area_prancha", resposta: "lido", valor: "1410,13 m²" }, { ...base, item: "area_vistoria", resposta: "lido", valor: "1.416,70" }, { ...base, item: "area_art", resposta: "lido" },
  { ...base, item: "embargo", resposta: "lido", valor: "SIM" }, { ...base, item: "estrutura_concluida", resposta: "lido", valor: "NÃO" }, { ...base, item: "pav_vistoria", resposta: "lido", valor: "8" },
  { ...base, item: "art_documento", resposta: "lido", valor: "ART nº 1020260230308" }, { ...base, item: "art_carimbo", resposta: "lido", valor: "1020260230308" },
])) as any;
t("lido sem valor vira não verificado", l.respostas.area_art.resposta === "nao_verificavel", l);
s.respostas = { 1: l.respostas };
const textos = { D1: ["Vistoria area construida 1.416,70 metros", "", ""] };
const cz = cruzar(s, dados, textos), de = (id: string) => cz.find((x) => x.id === id)!;
t("áreas diferentes entre prancha e vistoria são acusadas", de("Área total (a da vistoria prevalece)").alertas.join() === "Os documentos não batem entre si.", de("Área total (a da vistoria prevalece)"));
t("valor igual ao do LIP não gera alerta, mesmo escrito de outro jeito", !de("Área total (a da vistoria prevalece)").alertas.some((a) => a.includes("No LIP")));
t("embargo lido contra ficha NÃO: dois alertas", de("embargo").alertas.length === 2, de("embargo"));
t("estrutura não concluída: diverge da ficha e fura o marco", de("estrutura_concluida").alertas.length === 2, de("estrutura_concluida"));
t("8 pavimentos passa do limite", de("Pavimentos").alertas.join() === "Passa de 7 pavimentos.", de("Pavimentos"));
t("ficha com nº do SEI ou data no lugar de sim/não não vira divergência", ["7654321", "10/02/2020"].every((v) => cruzar(s, { ...dados, embargo: { valor: v } }, textos).find((x) => x.id === "embargo")!.alertas.length === 1));
t("mesmo número de ART com texto em volta é igual", de("Número da ART/RRT do levantamento").alertas.length === 0);
t("os que têm alerta vêm primeiro", cz[0].alertas.length > 0 && cz.at(-1)!.alertas.length === 0);
t("todo cruzamento aparece, mesmo sem leitura", cz.flatMap((x) => x.valores).length === FATOS.length);
t("número brasileiro", numero("1.410,13 m²") === 1410.13 && numero("1.410") === 1410 && numero("1410.13") === 1410.13 && numero("NP") === null);

const ex = rodadas[2], conf = rodadas[3], branco = rodadas[4];
const ler = (r: any, o: any) => (lerResposta(s, r, env(r.n, [{ ...base, item: r.refs[0].ref, ...o }])) as any).respostas;
s.respostas = { ...s.respostas, [ex.n]: ler(ex, { resposta: "conforme" }), [conf.n]: ler(conf, { resposta: "nao_conforme" }), [branco.n]: ler(branco, { resposta: "nao_conforme" }) };
const c = comparar(s, marcas, dados, textos);
t("três divergências; as graves primeiro", c.achados.length === 3 && c.achados[2].gravidade === "MEDIO", c.achados);
t("item que leva a indeferimento é grave", c.achados.some((a) => a.indefere && a.gravidade === "GRAVE"));
t("cruzamento não vira marca de item", !c.achados.some((a) => FATOS.some((f) => f.id === a.ref)));
t("prova diz documento, SEI e página", ondeEsta(s, { doc: "D1", folha: 1 }) === "Vistoria fiscal, SEI 8898330, pág. 99");
t("folha escaneada pede o olho", conferirProva(s, { ref: "x", resposta: "conforme", doc: "D1", folha: 3, origem: "texto", trecho: "qualquer coisa", motivo: "" }, textos) === "olho");
t("tira-teima não conta a resposta anterior", !/respondeu|antes/i.test(mensagemDaRodada(s, montarDesempate(s, itens, [ex.refs[0].ref])!).split("EXIG")[0].replace(/antes de (19|responder)[^.]*/g, "")));
const res = resumoEmTexto({ ...s, decisoes: { [ex.refs[0].ref]: "aceito" } }, dados, textos, ["Fulana Teste da Silva"]);
t("resumo tem cruzamentos, decisões e o que ficou com o analista, sem nome", /ATENÇÃO: Os documentos/.test(res) && /ACEITO/.test(res) && /FICARAM COM VOCÊ/.test(res) && /25\.28\.000001552-8/.test(res) && !/Fulana/.test(res), res);

for (const [n, sit, tipo] of [
  ["CERTIDAO 4167740.pdf", "bloqueado"], ["PROCURACAO 1.pdf", "bloqueado"], ["FISICO 3941406.pdf", "bloqueado"], ["BUSCA 1.pdf", "bloqueado"], ["CNH.pdf", "bloqueado"], ["REQUERIMENTO.pdf", "bloqueado"], ["AVERBACAO.pdf", "bloqueado"], ["DECLARACAO DE RESIDENCIA.pdf", "bloqueado"],
  ["DECLARACAO DE ENERGIZACAO 7103712.pdf", "bloqueado"], ["TALAO IPTU 1985.pdf", "bloqueado"], ["GOOGLE EARTH 2022.jpg", "enviar", "Imagem"],
  ["VISTORIA 8898330.pdf", "enviar", "Vistoria"], ["Laudo de Vistoria.pdf", "enviar", "Vistoria"], ["LAUDO 1.pdf", "enviar", "Laudo"], ["ART_2.pdf", "enviar", "ART"], ["LEVANTAMENTO 1.pdf", "enviar", "Levantamento"], ["PROJETO 1.pdf", "enviar", "Levantamento"], ["Foto aerea 1992.jpg", "enviar", "Imagem"],
  ["USO 1.pdf", "enviar", "Uso"], ["Uso do Solo 1.pdf", "enviar", "Uso"], ["CHEADV 6635217.pdf", "opcional"], ["EMBARGO 1.pdf", "opcional"], ["FOTOS 1.pdf", "opcional"], ["Documentacao (7103712).pdf", "opcional"]] as const) {
  const x = classificarArquivo(n); t(`arquivo ${n}: ${sit}`, x.situacao === sit && (!tipo || x.tipo.startsWith(tipo)), x);
}
const f = (name: string, lastModified = 1) => ({ name, lastModified }) as any;
const esc = escolherArquivos([f("VISTORIA 7000001.pdf", 9), f("VISTORIA 8898330.pdf", 1), f("ART 1000001.pdf"), f("ART 1000002.pdf"), f("CERTIDAO 9999999.pdf"), f("x.docx")]).filter((x) => x.marcado).map((x) => x.arquivo.name).sort().join();
t("vem marcada a última vistoria (maior nº SEI) e todas as ARTs", esc === "ART 1000001.pdf,ART 1000002.pdf,VISTORIA 8898330.pdf", esc);
t("faltando: avisa os cinco, e nenhum quando estão todos", documentosQueFaltam(dados, []).length === 5 && documentosQueFaltam(dados, ["Vistoria fiscal", "ART", "Laudo técnico", "Uso do Solo", "Imagem aérea"]).length === 0);

t("rodapé do SEI é lido", JSON.stringify(rodapeSei("texto (1) Vistoria Simples (8898330)   SEI 25.28.000001552-8 / pg. 99")) === '{"numero":"8898330","pagina":99}');
const int = { x: 0, y: 0, w: 1, h: 1 }, amp = { x: 0.5, y: 0.5, w: 0.5, h: 0.5 };
t("tarja na folha inteira respeita a faixa do código", JSON.stringify(tarjaNaImagem({ x: 0.1, y: 0, w: 0.2, h: 0.1 }, int, 1000, 1090)) === '{"x":100,"y":90,"w":201,"h":100}', tarjaNaImagem({ x: 0.1, y: 0, w: 0.2, h: 0.1 }, int, 1000, 1090));
t("a mesma tarja cobre a ampliação, no lugar certo", JSON.stringify(tarjaNaImagem({ x: 0.75, y: 0.5, w: 0.5, h: 0.25 }, amp, 1000, 1090)) === '{"x":500,"y":90,"w":500,"h":500}', tarjaNaImagem({ x: 0.75, y: 0.5, w: 0.5, h: 0.25 }, amp, 1000, 1090));
t("ampliação de outro canto não é tocada", tarjaNaImagem({ x: 0, y: 0, w: 0.4, h: 0.4 }, amp, 1000, 1090) === null);
const k: any = { docs: [{ id: "D1" }, { id: "D2" }], paginas: [{ doc: "D1", folha: 1 }, { doc: "D2", folha: 1 }, { doc: "D2", folha: 2 }], imagens: [{ doc: "D1", folha: 1 }, { doc: "D2", folha: 1 }], semTexto: [{ doc: "D1", folhas: [1] }], textos: {}, tarjas: 0 };
const k2 = tirarFolha(k, "D1", 1);
t("tirar a única folha tira o documento", k2.docs.length === 1 && k2.imagens.length === 1 && k2.paginas.length === 2 && k2.semTexto.length === 0, k2);

for (const arq of ["lib/regularizacaoSei/contraAnalise/rotina.ts", "lib/regularizacaoSei/contraAnalise/kit.ts", "lib/regularizacaoSei/contraAnalise/regras.ts", "components/regularizacao/ContraAnaliseRegularizacaoSei.tsx"]) {
  const imp = [...readFileSync(arq, "utf8").matchAll(/from "([^"]+)"/g)].map((m) => m[1]).filter((m) => /slot5|slot-05|aceite|Ped\b|aprovacao/i.test(m));
  t(`${arq.split("/").pop()} não importa de outro slot`, imp.length === 0, imp);
}
t("no Slot 1 o botão está desligado", /const CONTRA_GPT_LIBERADA = false;/.test(readFileSync("app/analise-regularizacao/[codigo]/page.tsx", "utf8")));
console.log(falhas ? `\n${falhas} falha(s)` : "\nTudo certo"); process.exit(falhas ? 1 : 0);
