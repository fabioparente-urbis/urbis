/** Rotina guiada com o ChatGPT (Slot 5). Puro, dados inventados.  npx tsx scripts/testar_contra_analise_gpt_slot5.mts */
import {
  campoVaiParaIA, camposNaoPerguntados, comparar, montarNovaTentativa, semSegundaChance, documentosQueFaltam, letrasUteis, resumoEmTexto, conferirProva, lerResposta, mensagemDaRodada, montarDesempate, montarRodadas, nomesParaOcultar,
  ocultarPessoais, type Sessao,
} from "../lib/mac-motor/slot5/contraAnaliseGpt";
import { arquivosNaoLidos, classificarArquivo, escolherArquivos, parteCobertaPorImagem, tarjaNaImagem, tirarFolha } from "../lib/mac-motor/slot5/kitContraAnalise";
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
t("ordem: enxergar, filtros, não se aplica, exigências, em branco…", rodadas.map((r) => r.tipo).join() === "inventario,premissas,itens,exigencias,itens,ficha,itens" && rodadas[2].refs[0].sistema === "nao_aplica", rodadas.map((r) => r.tipo));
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
const d = montarDesempate(s, [ult.refs[0].ref])[0];
t("tira-teima não conta a resposta anterior", !/não conforme antes|respondeu/i.test(mensagemDaRodada({ ...s, rodadas: [...rodadas, d] }, d)));
s.rodadas = [...rodadas, d]; s.respostas[d.n] = { [ult.refs[0].ref]: { ref: ult.refs[0].ref, resposta: "conforme", doc: "D1", folha: 1, origem: "texto", trecho: "frente 25,00 m", motivo: "" } };
t("mudou de ideia no tira-teima é avisado", comparar(s, marcas, textos).achados[0].desempate === "mudou");
t("aceito some da lista", comparar(s, { ...marcas, [ult.refs[0].itemIds[0]]: "nao_conforme" }, textos).achados.length === 1);


// Auditoria de 23/12/2026
const fraca = (trecho: string, pagina = "AREA TOTAL 1.410,13 m2 VAGAS 25 de um lote com frente e fundo sim ART 1020250123456") => conferirProva(s, { ref: "x", resposta: "conforme", doc: "D1", folha: 1, origem: "texto", trecho, motivo: "" }, { D1: [pagina, ""] });
t("trecho curto ou palavras soltas não ganham o verde", ["25", "sim", "fundo frente com lote", "410,13"].every((x) => fraca(x) === "fraco"), ["25", "sim", "fundo frente com lote", "410,13"].map((x) => fraca(x)));
t("trecho que diz alguma coisa ganha o verde", ["vagas 25", "area total 1.410,13", "1020250123456", "1410,13 m2"].every((x) => fraca(x) === "encontrado"), ["vagas 25", "area total 1.410,13", "1020250123456", "1410,13 m2"].map((x) => fraca(x)));
const alvoT = ult.refs[0], antesT = s.respostas[ult.n][alvoT.ref];
const tira = (o: any) => comparar({ ...s, respostas: { ...s.respostas, [d.n]: { [alvoT.ref]: { ...antesT, ...o } } } }, marcas, textos).achados.find((a) => a.ref === alvoT.ref)!.desempate;
t("tira-teima só confirma com o código da folha", tira({ codigo: "AAAA" }) === "confirmou" && tira({}) === "sem_prova" && tira({ codigo: "CCCC" }) === "sem_prova", [tira({ codigo: "AAAA" }), tira({})]);
t("tira-teima com folha ou trecho inventado não confirma", tira({ codigo: "AAAA", folha: 99 }) === "sem_prova" && tira({ codigo: "AAAA", trecho: "inventado totalmente aqui" }) === "sem_prova");
t("tira-teima pede o código e não leva a afirmação do analista", (() => { const m = mensagemDaRodada(s, montarDesempate(s, [R])[0]); return /"codigo"/.test(m) && !/AFIRMAÇÃO/.test(m) && !/"codigo"/.test(mensagemDaRodada(s, ex)); })());
t("tira-teima pergunta o mesmo item, mesmo que o checklist mude", d.refs[0].itemIds[0] === alvoT.itemIds[0] && d.refs[0].texto === alvoT.texto);
t("tira-teima vale para filtro e ficha, cada um com a sua pergunta", (() => { const x = montarDesempate(s, ["P1", "areaTotal", R]); return x.map((q) => q.base).sort().join() === "ficha,itens,premissas" && /PREMISSAS/.test(mensagemDaRodada(s, x.find((q) => q.base === "premissas")!)); })());
const nv: any = { ...s, rodadas, respostas: { [ult.n]: { [alvoT.ref]: { ...antesT, resposta: "nao_verificavel" } } } };
const dn = montarNovaTentativa(nv, [alvoT.ref])[0], nv2 = { ...nv, rodadas: [...rodadas, dn] };
t("quem não verificou ganha uma segunda chance, e só uma", dn.tipo === "repete" && semSegundaChance(nv2, [alvoT.ref]).length === 0 && /Olhe de novo/.test(mensagemDaRodada(nv2, dn)));
t("a resposta da segunda chance passa a valer", comparar(nv2, marcas, textos).naoVerificou.length === 1 && comparar({ ...nv2, respostas: { ...nv.respostas, [dn.n]: { [alvoT.ref]: antesT } } }, marcas, textos).achados.length === 1);
t("resposta cortada já vem com o pedido de conserto", /INTEIRA da rodada/.test(ler(resp(boa).slice(0, 80)).pedido) && !ler("Claro!").pedido);

for (const [n, sit] of [["24-CERTIDÃO DE MATRICULA.pdf", "bloqueado"], ["CNH fulano.pdf", "bloqueado"], ["3-ALTERAÇÃO CONTRATUAL.pdf", "bloqueado"], ["Procuração projeto.pdf", "bloqueado"],
  ["2-RRT - R02.pdf", "enviar"], ["1-ART R01.pdf", "enviar"], ["16-001-MAC_ARQ_PAP-LEG_R01.pdf", "enviar"], ["18-USO DE SOLO.pdf", "enviar"], ["qualquer.pdf", "opcional"],
  ["CERTIDAO 4167740.pdf", "bloqueado"], ["24-CERTIDÃO.pdf", "bloqueado"], ["CERTIDAO DE ONUS.pdf", "bloqueado"], ["CERTIDAO DE CORREDOR 1.pdf", "enviar"], ["CERTIDAO DE LIMITES.pdf", "opcional"], ["USO 4167740.pdf", "enviar"]]) {
  t(`arquivo ${n}: ${sit}`, classificarArquivo(n).situacao === sit, classificarArquivo(n));
}
const f = (webkitRelativePath: string, lastModified: number) => ({ name: webkitRelativePath.split("/").pop()!, webkitRelativePath, lastModified }) as any;
const esc = escolherArquivos([f("p/antigo/projeto R00.pdf", 9), f("p/LER NO URBIS/projeto R01.pdf", 1), f("p/._x.pdf", 1), f("p/ART a.pdf", 1), f("p/ART b.pdf", 5), f("p/CNH.pdf", 5)]);
t("pré-escolha: LER NO URBIS manda; senão o mais novo", esc.filter((x) => x.marcado).map((x) => x.arquivo.name).sort().join() === "ART b.pdf,projeto R01.pdf", esc.map((x) => [x.arquivo.name, x.marcado]));

// Folha escaneada: o rodapé do SEI e a assinatura digital não a tornam legível.
const rod = "Vistoria Simples (8898330)   SEI 25.28.000001552-8 / pg. 99";
const pr = (texto: string, trecho: string, digitalizada = false) => conferirProva(
  { ...s, paginas: s.paginas.map((x) => ({ ...x, digitalizada })) },
  { ref: R, resposta: "conforme", doc: "D1", folha: 1, origem: "texto", trecho, motivo: "" }, { D1: [texto, ""] });
t("rodapé do SEI não conta como texto", letrasUteis(rod) === 0, letrasUteis(rod));
t("texto de verdade antes do rodapé continua contando", letrasUteis("palavra ".repeat(60) + rod) > 300);
t("escaneada com rodapé pede o olho", pr(rod, "a calçada está regular") === "olho");
t("citar só o rodapé não é prova", pr("texto da folha com bastante conteúdo escrito aqui ".repeat(5) + rod, "8898330 SEI 25.28.000001552-8") === "nao_encontrado");
t("imagem com assinatura digital: não acusa trecho que pode estar na imagem", pr("Documento assinado digitalmente, verifique em validar", "área 509,41 m²", true) === "olho");

const { PDFDocument, StandardFonts, degrees } = await import("pdf-lib");
const pdfjs: any = await import("pdfjs-dist/legacy/build/pdf.mjs");
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const novo = await PDFDocument.create(), fonte = await novo.embedFont(StandardFonts.Helvetica), img = await novo.embedPng(PNG);
const assinatura = "Documento assinado digitalmente. Verifique a autenticidade no validador oficial do governo.";
const p1 = novo.addPage([600, 800]); p1.drawImage(img, { x: 0, y: 0, width: 600, height: 800 }); p1.drawText(assinatura, { x: 20, y: 20, size: 9, font: fonte });
const p2 = novo.addPage([600, 800]); p2.drawText("Texto normal do documento ".repeat(4), { x: 20, y: 700, size: 9, font: fonte }); p2.drawImage(img, { x: 20, y: 20, width: 100, height: 60 });
const p3 = novo.addPage([600, 800]); p3.setRotation(degrees(90)); for (let i = 0; i < 8; i++) p3.drawImage(img, { x: 0, y: i * 100, width: 600, height: 100 });
// Escaneada embrulhada em formulário, como saem os PDFs juntados por outros programas.
const junto = await PDFDocument.create(), emb = await junto.embedPdf(await novo.save(), [0]);
junto.addPage([600, 800]).drawPage(emb[0]);
const cobre = async (bytes: Uint8Array, n: number) => {
  const d = await pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise, pg = await d.getPage(n), v = pg.getViewport({ scale: 1 });
  const r = parteCobertaPorImagem(await pg.getOperatorList(), pdfjs.OPS, v.width * v.height); await d.loadingTask.destroy(); return r;
};
const b1 = await novo.save(), b2 = await junto.save();
const cob = [await cobre(b1, 1), await cobre(b1, 2), await cobre(b1, 3), await cobre(b2, 1)];
t("PDF real: folha toda em imagem é reconhecida, mesmo com assinatura digital", cob[0] > 0.9, cob);
t("PDF real: logotipo pequeno não vira folha escaneada", cob[1] < 0.1, cob);
t("PDF real: escaneada em faixas e girada é reconhecida", cob[2] > 0.9, cob);
t("PDF real: escaneada dentro de PDF juntado é reconhecida", cob[3] > 0.9, cob);

const tudoMarcado = [{ tipo: "Tela do Atendimento", nome: "a.png" }, { tipo: "Uso do Solo", nome: "u.pdf" }, { tipo: "ART", nome: "art.pdf" }];
t("nada falta quando a ficha não pede mais", documentosQueFaltam({ cheadvN: { valor: "NÃO" } }, tudoMarcado).length === 0);
t("corredor, COMAER e CHEADV são cobrados pela ficha", documentosQueFaltam({ alertasDoUsoDoSolo: { valor: "Corredor viário" }, docEmitidoPeloComandoDaAeronautica: { valor: "SIM" }, cheadvN: { valor: "123" } }, tudoMarcado).length === 3);
t("X no LIP não vira documento faltando", documentosQueFaltam({ cheadvN: { valor: "X" } }, tudoMarcado).length === 0);
const np = camposNaoPerguntados({ ...dados, areaArt: { valor: "x" } });
t("X e NP são contados, sem campo pessoal", np.x.join() === "areaArt" && np.np.join() === "cnae", np);
t("imagem do Atendimento entra na lista", escolherArquivos([f("p/print ATENDIMENTO.png", 1), f("p/x.docx", 1)]).map((x) => x.marcado).join() === "true");

const res = (dec: any) => resumoEmTexto({ ...s, respostas: { ...s.respostas, [ex.n]: { [R]: { ...boa, ref: R, origem: "texto", motivo: "Fulano Teste da Silva assinou" } as any } }, decisoes: dec }, textos, ["Fulano Teste da Silva"]);
t("resumo mostra as decisões e as folhas vistas", /ACEITO/.test(res({ [R]: "aceito" })) && /sem decisão/.test(res({})) && /visto: 1 de 2/.test(res({})), res({}));
const u0 = ult.refs[0].ref, conc = (o: any) => comparar({ ...s, respostas: { [ult.n]: { [u0]: { ref: u0, resposta: "conforme", doc: "D1", folha: 1, origem: "texto", trecho: "frente 25,00 m", motivo: "", ...o } as any } } }, marcas, textos);
t("concordar com prova boa conta como concordância", conc({}).concorda === 1 && conc({}).semProva.length === 0, conc({}));
t("viu no desenho concorda, mas fica marcado como só palavra dele", conc({ origem: "desenho" }).soPalavra === 1 && conc({}).soPalavra === 0 && comparar({ ...s, respostas: { [ult.n]: { [u0]: antesT } } }, { ...marcas, [alvoT.itemIds[0]]: "nao_conforme" }, null).soPalavra === 1);
t("concordar com trecho inventado ou folha não vista não conta", [{ trecho: "recuo de 9,99 m" }, { folha: 2 }].every((o) => conc(o).concorda === 0 && conc(o).semProva.length === 1));
t("a pergunta não conta a intenção do analista", !/COBRAR|pretende|EXIGÊNCIA PROPOSTA/.test(tudo) && /AFIRMAÇÃO A CONFERIR/.test(mensagemDaRodada(s, ex)) && !/AFIRMAÇÃO/.test(mensagemDaRodada(s, ult)));
t("ampliação citada precisa ter sido vista", conferirProva({ ...s, paginas: [...s.paginas, { doc: "D1", folha: 1, parte: 3, partes: 6, codigo: "EEEE" }] }, { ref: "x", resposta: "conforme", doc: "D1", folha: 1, parte: 3, origem: "texto", trecho: "frente 25,00 m", motivo: "" }, textos) === "folha_nao_vista");
t("a mensagem lista só as folhas que foram", /folha 2\)/.test(mensagemDaRodada({ ...s, paginas: s.paginas.slice(1) }, rodadas[0])));
t("resumo lista o que não foi ao ChatGPT", (() => { const x = resumoEmTexto({ ...s, foraDoKit: [{ nome: "memorial.docx", porque: "não é PDF" }], tiradas: [{ tipo: "ART", folha: 2 }] }, textos); return /memorial\.docx/.test(x) && /ART, folha 2 \(tirada/.test(x); })());
t("arquivo que não dá para ler é avisado", arquivosNaoLidos([f("p/a.docx", 1), f("p/b.pdf", 1), f("p/.DS_Store", 1)]).length === 1);
t("tarja cai no lugar certo da ampliação", JSON.stringify(tarjaNaImagem({ x: 0.75, y: 0.5, w: 0.5, h: 0.25 }, { x: 0.5, y: 0.5, w: 0.5, h: 0.5 }, 1000, 1090)) === '{"x":500,"y":90,"w":500,"h":500}');
const kt = tirarFolha({ docs: [{ id: "D1", tipo: "ART" }], paginas: [{ doc: "D1", folha: 1 }, { doc: "D1", folha: 2 }], imagens: [{ doc: "D1", folha: 2 }], semTexto: [], textos: {}, tarjas: 0 } as any, "D1", 2);
t("folha tirada sai do kit e fica anotada", kt.imagens.length === 0 && kt.paginas.length === 1 && kt.tiradas?.[0].folha === 2);
t("resumo não leva nome de pessoa", !/Fulano|Beltrana/.test(res({})));
console.log(falhas ? `\n${falhas} falha(s)` : "\nTudo certo"); process.exit(falhas ? 1 : 0);
