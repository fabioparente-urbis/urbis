/** Larguras de rua e calçada nos itens certos (Slot 5).  npx tsx scripts/testar_largura_vias_slot5.mts [checklist.json] */
import fs from "node:fs";
import { medidaPedida, observacaoDeLargura as o } from "../lib/mac-motor/slot5/larguraDeVias";
import { viasForamVerificadas as v } from "../lib/mac-motor/slot5/viasVerificadas";
let f = 0; const t = (n: string, ok: boolean, x?: unknown) => { console.log(`${ok ? "✅" : "❌"} ${n}${ok ? "" : ` → ${JSON.stringify(x)}`}`); if (!ok) f++; };
const vias = [{ nome_logradouro: "AV DONA TEREZINHA DE MORAIS", largura_via: 25, larg_calcada: 5 }, { nome_logradouro: "R  MANAUS", largura_via: 18, larg_calcada: 3 }];
const rua = "Rever largura da rua na planta de situação, de acordo com consulta ao Cadastro de Logradouros: _____m;";
const cal = "Cotar largura da calçada de acordo com a consulta ao Cadastro de Logradouros: ___ m;";
const loco = "Quando constatada divergência entre a largura da calçada indicada no cadastro de logradouros do município e a largura da calçada in loco, …";
const errado = "Para a Av Dona Terezinha de Morais: 25m e para a R Manaus: 18m;";
t("rua recebe 25 e 18", o(rua, "", vias) === errado, o(rua, "", vias));
t("calçada recebe 5 e 3", o(cal, "", vias) === "Para a Av Dona Terezinha de Morais: 5m e para a R Manaus: 3m;", o(cal, "", vias));
t("calçada com a medida da rua é corrigida", o(cal, errado, vias)?.includes("5m") === true);
t("item in loco não recebe nada", o(loco, "", vias) === null);
t("item in loco com a sobra antiga é limpo", o(loco, errado, vias) === "");
t("texto do analista fica de pé", o(cal, "Cotar a calçada: 5,00 m.", vias) === null && o(loco, "Conferir no local", vias) === null);
t("já certo não regrava", o(rua, errado, vias) === null);
t("item sem relação fica quieto", o("Apresentar planta de situação", errado, vias) === null);
if (process.argv[2]) {
  const it = JSON.parse(fs.readFileSync(process.argv[2], "utf8")).itens as { texto: string }[];
  const m = it.map((i) => medidaPedida(i.texto)).filter(Boolean);
  t("no checklist real: um item de rua e um de calçada", m.sort().join() === "calcada,via", m);
}
t("trava: sem clique nem confirmação, não emite", !v({}, vias) && !v(null, vias) && !v({ filtros: {} }, []));
t("trava: abriu a tela e salvou as vias, emite", v({ vias: { como: "cadastro", em: "" } }, vias));
t("trava: abriu a tela e não salvou nada, não emite", !v({ vias: { como: "cadastro", em: "" } }, []) && !v({ vias: { como: "cadastro", em: "" } }, undefined));
t("trava: 'Já verifiquei' libera", v({ vias: { como: "confirmado", em: "" } }, []));
process.exit(f ? 1 : 0);
