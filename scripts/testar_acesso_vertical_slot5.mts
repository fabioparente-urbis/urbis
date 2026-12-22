/** Acesso vertical do Slot 5 (NBR 9050, 6.3). Puro.  npx tsx scripts/testar_acesso_vertical_slot5.mts */
import { avaliarAcessoVertical, dadosDeAcesso, ITEM_ACESSO_VERTICAL, podeMarcarAcesso } from "../lib/mac-motor/slot5/acessoVertical";
import { FILTROS_TEMA } from "../lib/mac-motor/slot5/temas";
let falhas = 0;
const t = (n: string, ok: boolean, x?: unknown) => { console.log(`${ok ? "✅" : "❌"} ${n}${ok ? "" : ` → ${JSON.stringify(x)}`}`); if (!ok) falhas++; };
const lip = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).map(([k, valor]) => [k, { valor }]));
const v = (o: Record<string, string>) => avaliarAcessoVertical(dadosDeAcesso(lip({ atividadeEconomica: "SIM", pav: "2", ...o }))).veredito;
for (const [nome, o, esperado] of [
  ["48618: só escada", { acessoVertical: "ESCADA" }, "exigido"],
  ["pavimento escrito 02", { pav: "02", acessoVertical: "Escadas" }, "exigido"],
  ["só elevador", { acessoVertical: "ELEVADOR" }, "exigido"],
  ["escada e elevador", { acessoVertical: "Escada e Elevador" }, "atende"],
  ["escada e plataforma", { acessoVertical: "ESCADA/PLATAFORMA" }, "atende"],
  ["escada e rampa", { acessoVertical: "escada + rampa" }, "atende"],
  ["escada rolante sozinha é uma forma só", { acessoVertical: "ESCADA ROLANTE" }, "exigido"],
  ["térreo", { pav: "1", acessoVertical: "NP" }, "nao_se_aplica"],
  ["acesso em branco", {}, "sem_dado"], ["acesso com X", { acessoVertical: "X" }, "sem_dado"],
  ["pavimento em branco", { pav: "", acessoVertical: "ESCADA" }, "sem_dado"],
  ["residencial", { atividadeEconomica: "NÃO", tipoUso: "HABITACIONAL", acessoVertical: "ESCADA" }, "nao_se_aplica"],
] as [string, Record<string, string>, string][]) t(nome, v(o) === esperado, v(o));
t("LIP vazio não quebra", avaliarAcessoVertical(dadosDeAcesso(null)).veredito === "nao_se_aplica");
t("troca marca da IA", podeMarcarAcesso("IA · prancha 2", undefined, false));
t("troca marca de filtro", podeMarcarAcesso('Filtro "🪜 Sem rampa" — x', "", false));
t("marca item em branco", podeMarcarAcesso(undefined, undefined, false));
t("não troca marca manual", !podeMarcarAcesso("manual", undefined, false));
t("não mexe em item com observação", !podeMarcarAcesso("IA", "texto dele", false));
t("não mexe em análise encerrada", !podeMarcarAcesso("IA", undefined, true));
const rampa = FILTROS_TEMA.find((f) => f.id === "rampa")!;
t("filtro Sem rampa deixa 7 itens de fora", rampa.idsFora?.length === 7 && rampa.idsFora.includes(ITEM_ACESSO_VERTICAL));
console.log(falhas ? `\n${falhas} falha(s)` : "\nTudo certo"); process.exit(falhas ? 1 : 0);
