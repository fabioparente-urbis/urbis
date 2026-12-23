/** Contra-análise com o ChatGPT da Regularização SEI (Slot 1). Puro, dados inventados.  npx tsx scripts/testar_contra_analise_slot1.mts */
import { readFileSync } from "node:fs";
import {
  comparar, conferirProva, montarNovaTentativa, semSegundaChance, cruzar, lerResposta, mensagemDaRodada, montarDesempate, montarRodadas, ocultarPessoais, ondeEsta, resumoEmTexto, type Sessao,
} from "../lib/regularizacaoSei/contraAnalise/rotina";
import { classificarArquivo, documentosQueFaltam, FATOS, numero } from "../lib/regularizacaoSei/contraAnalise/regras";
import { arquivosNaoLidos, escolherArquivos, rodapeSei, tarjaNaImagem, tirarFolha } from "../lib/regularizacaoSei/contraAnalise/kit";
let falhas = 0;
const f0 = (name: string) => ({ name }) as any;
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
t("ordem: enxergar, cruzamentos, não se aplica, exigências, conformes, em branco, ficha", rodadas.map((r) => r.tipo).join() === "inventario,fatos,itens,exigencias,itens,itens,ficha" && rodadas[2].refs[0].sistema === "nao_aplica", rodadas.map((r) => r.tipo));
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

const de2 = (st: string) => rodadas.find((x) => x.refs[0]?.sistema === st)!;
const ex = de2("nao_conforme"), conf = de2("conforme"), branco = de2("em_branco"), na = de2("nao_aplica");
const ler = (r: any, o: any) => (lerResposta(s, r, env(r.n, [{ ...base, item: r.refs[0].ref, ...o }])) as any).respostas;
s.respostas = { ...s.respostas, [ex.n]: ler(ex, { resposta: "conforme" }), [conf.n]: ler(conf, { resposta: "nao_conforme" }), [branco.n]: ler(branco, { resposta: "nao_conforme" }) };
const c = comparar(s, marcas, dados, textos);
t("três divergências; as graves primeiro", c.achados.length === 3 && c.achados[2].gravidade === "MEDIO", c.achados);
t("item que leva a indeferimento é grave", c.achados.some((a) => a.indefere && a.gravidade === "GRAVE"));
t("cruzamento não vira marca de item", !c.achados.some((a) => FATOS.some((f) => f.id === a.ref)));
t("prova diz documento, SEI e página", ondeEsta(s, { doc: "D1", folha: 1 }) === "Vistoria fiscal, SEI 8898330, pág. 99");
t("folha escaneada pede o olho", conferirProva(s, { ref: "x", resposta: "conforme", doc: "D1", folha: 3, origem: "texto", trecho: "qualquer coisa", motivo: "" }, textos) === "olho");
t("tira-teima não conta a resposta anterior", !/respondeu|antes/i.test(mensagemDaRodada(s, montarDesempate(s, [ex.refs[0].ref])[0]).split("EXIG")[0].replace(/antes de (19|responder)[^.]*/g, "")));
t("a pergunta não conta a intenção do analista", !/COBRAR|pretende|cobrança procede/.test(tudo) && mensagemDaRodada(s, ex).split("ITENS")[0].split("Confira cada")[1] === mensagemDaRodada(s, conf).split("ITENS")[0].split("Confira cada")[1].replace(`"rodada":${conf.n}`, `"rodada":${ex.n}`));
const conc = (o: any) => comparar({ ...s, respostas: { [conf.n]: ler(conf, { resposta: "conforme", ...o }) } }, marcas, dados, textos);
t("concordar com prova boa conta como concordância", conc({}).concorda === 1 && conc({}).semProva.length === 0);
t("concordar com trecho inventado não conta", conc({ trecho: "isto nao existe" }).concorda === 0 && conc({ trecho: "isto nao existe" }).semProva.length === 1);
t("concordar citando folha que não existe não conta", conc({ folha: 9 }).semProva.length === 1);
t("não se aplica só com motivo continua valendo", comparar({ ...s, respostas: { [na.n]: ler(na, { resposta: "nao_aplica", doc: "", folha: "", trecho: "", motivo: "não há cortes" }) } }, marcas, dados, textos).concorda === 1);
const comAmp = { ...s, paginas: [...s.paginas, { doc: "D1", folha: 1, parte: 3, partes: 6, codigo: "EEEE" }] };
t("ampliação citada precisa ter sido vista", conferirProva(comAmp, { ref: "x", resposta: "conforme", doc: "D1", folha: 1, parte: 3, origem: "texto", trecho: "area construida", motivo: "" }, textos) === "folha_nao_vista" && /ampliação 3/.test(ondeEsta(comAmp, { doc: "D1", folha: 1, parte: 3 })));
t("resumo lista o que não foi e a concordância sem prova", (() => { const x = resumoEmTexto({ ...s, foraDoKit: [{ nome: "planilha.xlsx", porque: "não é PDF" }], tiradas: [{ tipo: "Vistoria fiscal", folha: 2 }], respostas: { [conf.n]: ler(conf, { resposta: "conforme", trecho: "isto nao existe" }) } }, dados, textos); return /planilha\.xlsx/.test(x) && /folha 2 \(tirada/.test(x) && /concordou sem prova: 1/.test(x); })());
t("arquivo que não dá para ler é avisado", arquivosNaoLidos([f0("a.docx"), f0("b.pdf"), f0(".DS_Store"), f0("c.dwg")]).join() === "a.docx,c.dwg");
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

// Auditoria de 23/12/2026
const fraca = (trecho: string, pagina = "AREA TOTAL 1.410,13 m2 VAGAS 25 de um lote com frente e fundo sim ART 1020250123456") => conferirProva(s, { ref: "x", resposta: "conforme", doc: "D1", folha: 1, origem: "texto", trecho, motivo: "" }, { D1: [pagina, ""] });
t("trecho curto ou palavras soltas não ganham o verde", ["25", "sim", "fundo frente com lote", "410,13"].every((x) => fraca(x) === "fraco"), ["25", "sim", "fundo frente com lote", "410,13"].map((x) => fraca(x)));
t("trecho que diz alguma coisa ganha o verde", ["vagas 25", "area total 1.410,13", "1020250123456", "1410,13 m2"].every((x) => fraca(x) === "encontrado"), ["vagas 25", "area total 1.410,13", "1020250123456", "1410,13 m2"].map((x) => fraca(x)));
const g = conf.refs[0], um: any = { ref: g.ref, resposta: "nao_conforme", doc: "D1", folha: 1, origem: "desenho", trecho: "vi", motivo: "m" };
const sT: any = { ...s, rodadas, respostas: { [conf.n]: { [g.ref]: um } } }, dT = montarDesempate(sT, [g.ref])[0];
const tira = (o: any) => comparar({ ...sT, rodadas: [...rodadas, dT], respostas: { ...sT.respostas, [dT.n]: { [g.ref]: { ...um, ...o } } } }, marcas, dados, textos).achados[0].desempate;
t("tira-teima só confirma com o código da folha", tira({ codigo: "AAAA" }) === "confirmou" && tira({}) === "sem_prova" && tira({ codigo: "AAAA", folha: 99 }) === "sem_prova");
t("tira-teima pergunta o mesmo item, e vale para a ficha", dT.refs[0].itemIds[0] === g.itemIds[0] && /"codigo"/.test(mensagemDaRodada(sT, dT)) && montarDesempate(sT, ["areaTerreno"])[0].base === "ficha");
const sN: any = { ...sT, respostas: { [conf.n]: { [g.ref]: { ...um, resposta: "nao_verificavel" } } } }, dN = montarNovaTentativa(sN, [g.ref])[0], sN2 = { ...sN, rodadas: [...rodadas, dN] };
t("segunda chance: uma só, e a resposta dela vale", semSegundaChance(sN2, [g.ref]).length === 0 && comparar({ ...sN2, respostas: { ...sN.respostas, [dN.n]: { [g.ref]: um } } }, marcas, dados, textos).achados.length === 1);
t("viu no desenho fica marcado como só palavra dele", comparar({ ...sT, respostas: { [conf.n]: { [g.ref]: { ...um, resposta: "conforme" } } } }, marcas, dados, textos).soPalavra === 1);
console.log(falhas ? `\n${falhas} falha(s)` : "\nTudo certo"); process.exit(falhas ? 1 : 0);
