/** Rotina guiada com o ChatGPT (Slot 5). Puro, dados inventados.  npx tsx scripts/testar_contra_analise_gpt_slot5.mts */
import {
  campoVaiParaIA, comparar, conferirProva, lerResposta, mensagemDaRodada, montarDesempate, montarRodadas, nomesParaOcultar,
  ocultarPessoais, type Sessao,
} from "../lib/mac-motor/slot5/contraAnaliseGpt";
import { classificarArquivo, escolherArquivos } from "../lib/mac-motor/slot5/kitContraAnalise";
let falhas = 0;
const t = (n: string, ok: boolean, x?: unknown) => { console.log(`${ok ? "✅" : "❌"} ${n}${ok ? "" : ` → ${JSON.stringify(x)}`}`); if (!ok) falhas++; };

const itens = Array.from({ length: 12 }, (_, i) => ({ id: `i${i}`, grupo: i < 6 ? "PLANTA" : "VAGAS", ordem: i, texto: `Regra ${i}` })) as any[];
const marcas: Record<string, string> = Object.fromEntries(itens.map((i) => [i.id, "conforme"]));
Object.assign(marcas, { i0: "nao_conforme", i1: "nao_aplica", i2: "nao_aplica" }); delete marcas.i3;
const fontes = { i1: 'Filtro "🪜 Sem rampa" — o projeto não tem rampa (marcado por você) §R:%7B%7D', i2: "manual" };
const dados = { proprietario: { valor: "Fulano Teste da Silva" }, areaTotal: { valor: "509,41" }, pav: { valor: "2" }, cnae: { valor: "NP" }, telefoneContato: { valor: "x" } };
const rodadas = montarRodadas({ itens, marcas, fontes, observacoesPorItem: { i0: "Cotar o lote de Fulano Teste da Silva, CPF 111.222.333-44, com Beltrana Exemplo" }, dados, termos: ["Beltrana Exemplo"] });
const s: Sessao = {
  versao: 1, pacote: "ABC123", codigo: "TESTE", analiseId: "a", numeroAnalise: 1, criadoEm: 0, rodadas, medidasLote: "frente 25,00 m",
  docs: [{ id: "D1", tipo: "Projeto", folhas: 2, nome: "projeto de fulano.pdf" }],
  paginas: [{ doc: "D1", folha: 1, parte: 0, partes: 0, codigo: "AAAA" }, { doc: "D1", folha: 2, parte: 0, partes: 0, codigo: "CCCC" }],
  codigosVistos: ["AAAA"], respostas: {}, decisoes: {},
};
const tipo = (x: string) => rodadas.find((r) => r.tipo === x)!;
t("ordem: enxergar, exigências, filtros, em branco…", rodadas.map((r) => r.tipo).join() === "inventario,exigencias,premissas,itens,itens,ficha,itens", rodadas.map((r) => r.tipo));
t("todo item do checklist entra em alguma rodada", new Set(rodadas.flatMap((r) => r.refs.flatMap((x) => x.itemIds))).size === 12);

const tudo = rodadas.map((r) => mensagemDaRodada(s, r)).join("\n");
t("nomes e CPF não saem na mensagem", !/Fulano|Beltrana|111\.222|projeto de fulano/i.test(tudo));
t("a IA não recebe a resposta do sistema nos itens", !/✅|sistema marcou|conforme no sistema/i.test(tudo));
t("os códigos certos não vazam na mensagem", !/AAAA|CCCC/.test(tudo));
t("a chave de restauração do filtro não vaza", !/§R/.test(tudo));
t("pedir só os que faltaram", (() => { const r = rodadas.at(-1)!; const m = mensagemDaRodada(s, r, [r.refs[0].ref]); return m.includes("São 1 resposta") && !m.includes(`\n${r.refs[1].ref} —`); })());
t("CNPJ, ART e cotas ficam", ocultarPessoais("13.652.998/0001-50 ART 1020250123456 2512 3000") === "13.652.998/0001-50 ART 1020250123456 2512 3000");
t("telefone e e-mail somem", !/98218|@/.test(ocultarPessoais("(62) 98218-3732 a.b@c.com.br 62981234567")));
t("razão social não é coberta", nomesParaOcultar({ proprietario: { valor: "EMPRESA IMÓVEIS S/A" } }).length === 0);
t("nome, telefone e responsável não vão da ficha", !["proprietario", "nome_autor", "telefoneContato", "responsavelTecnico"].some(campoVaiParaIA) && campoVaiParaIA("areaTotal"));

const ex = tipo("exigencias"), R = ex.refs[0].ref;
const resp = (o: any, r = ex, extra: any = {}) => "```json\n" + JSON.stringify({ pacote: "ABC123", rodada: r.n, avisos: [], respostas: [].concat(o), ...extra }) + "\n```";
const boa = { item: R, resposta: "conforme", doc: "D1", folha: 1, origem: "texto", trecho: "frente 25,00 m", motivo: "cotado" };
const ler = (x: string, r = ex) => lerResposta(s, r, x) as any;
t("resposta boa é lida", ler(resp(boa)).ok && ler(resp(boa)).respostas[R].resposta === "conforme");
t("texto solto é recusado", !ler("Claro! Está tudo certo.").ok);
t("resposta cortada é recusada", !ler(resp(boa).slice(0, 80)).ok);
t("pacote de outro processo é recusado", !ler(resp(boa).replace("ABC123", "ZZZ999")).ok);
t("rodada trocada é recusada", !ler(resp(boa, rodadas[2])).ok);
t("sem prova vira não verificado", ler(resp({ ...boa, trecho: "" })).respostas[R].resposta === "nao_verificavel");
t("repetido com respostas opostas não vale", ler(resp([boa, { ...boa, resposta: "nao_conforme" }])).faltando.length === 1);
t("item pulado aparece como faltando", ler(resp([])).faltando.join() === R);
t("item inventado é recusado", ler(resp({ ...boa, item: "99.9" })).recusadas.length === 1);
const inv = lerResposta(s, rodadas[0], '{"pacote":"ABC123","rodada":0,"codigos":["aaaa","XXXX","YYYY","ZZZZ"]}') as any;
t("código inventado não conta e gera aviso", inv.codigos.join() === "AAAA" && inv.avisos.length === 1, inv);

const textos = { D1: ["planta frente 25,00 m do lote e outras cotas", "folha dois com texto bem diferente aqui"] };
const pv = (o: any) => conferirProva(s, { ref: R, resposta: "conforme", doc: "D1", folha: 1, origem: "texto", trecho: "frente 25,00 m", motivo: "", ...o }, textos);
t("trecho verdadeiro é achado", pv({}) === "encontrado", pv({}));
t("trecho inventado é denunciado", pv({ trecho: "recuo de 9,99 m" }) === "nao_encontrado");
t("folha que ele não viu é denunciada", pv({ folha: 2 }) === "folha_nao_vista");
t("folha inexistente é denunciada", pv({ folha: 9 }) === "nao_encontrado");
t("desenho pede o olho do analista", pv({ origem: "desenho" }) === "olho");

const ult = rodadas.at(-1)!;
s.respostas = { [ex.n]: { [R]: { ...ler(resp(boa)).respostas[R] } }, [ult.n]: { [ult.refs[0].ref]: { ref: ult.refs[0].ref, resposta: "nao_conforme", doc: "D1", folha: 1, origem: "texto", trecho: "frente 25,00 m", motivo: "m" } } };
let c = comparar(s, marcas, textos);
t("conforme → não conforme vem primeiro, como grave", c.achados.length === 2 && c.achados[0].gravidade === "GRAVE" && c.achados[0].ref === ult.refs[0].ref, c.achados);
const d = montarDesempate(s, itens, [ult.refs[0].ref])!;
t("tira-teima não conta a resposta anterior", !/não conforme antes|respondeu/i.test(mensagemDaRodada({ ...s, rodadas: [...rodadas, d] }, d)));
s.rodadas = [...rodadas, d]; s.respostas[d.n] = { [ult.refs[0].ref]: { ref: ult.refs[0].ref, resposta: "conforme", doc: "D1", folha: 1, origem: "texto", trecho: "frente 25,00 m", motivo: "" } };
t("mudou de ideia no tira-teima é avisado", comparar(s, marcas, textos).achados[0].desempate === "mudou");
t("aceito some da lista", comparar(s, { ...marcas, [ult.refs[0].itemIds[0]]: "nao_conforme" }, textos).achados.length === 1);

for (const [n, sit] of [["24-CERTIDÃO DE MATRICULA.pdf", "bloqueado"], ["CNH fulano.pdf", "bloqueado"], ["3-ALTERAÇÃO CONTRATUAL.pdf", "bloqueado"], ["Procuração projeto.pdf", "bloqueado"],
  ["2-RRT - R02.pdf", "enviar"], ["1-ART R01.pdf", "enviar"], ["16-001-MAC_ARQ_PAP-LEG_R01.pdf", "enviar"], ["18-USO DE SOLO.pdf", "enviar"], ["qualquer.pdf", "opcional"]]) {
  t(`arquivo ${n}: ${sit}`, classificarArquivo(n).situacao === sit, classificarArquivo(n));
}
const f = (webkitRelativePath: string, lastModified: number) => ({ name: webkitRelativePath.split("/").pop()!, webkitRelativePath, lastModified }) as any;
const esc = escolherArquivos([f("p/antigo/projeto R00.pdf", 9), f("p/LER NO URBIS/projeto R01.pdf", 1), f("p/._x.pdf", 1), f("p/ART a.pdf", 1), f("p/ART b.pdf", 5), f("p/CNH.pdf", 5)]);
t("pré-escolha: LER NO URBIS manda; senão o mais novo", esc.filter((x) => x.marcado).map((x) => x.arquivo.name).sort().join() === "ART b.pdf,projeto R01.pdf", esc.map((x) => [x.arquivo.name, x.marcado]));
console.log(falhas ? `\n${falhas} falha(s)` : "\nTudo certo"); process.exit(falhas ? 1 : 0);
