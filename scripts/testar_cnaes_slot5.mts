/** CNAE 1 a 10 do LIP do Slot 5 (29/12/2026). Uso: npx tsx scripts/testar_cnaes_slot5.mts */
import { camposCnaeSlot5 } from "../lib/lerPastaSlot5";
import { CAMPOS_LIP_SLOT5 } from "../lib/rastreabilidade/lipSlot5";
let falhas = 0;
const t = (nome: string, ok: boolean) => { console.log((ok ? "✅ " : "❌ ") + nome); if (!ok) falhas++; };
const c = (n: number) => Array.from({ length: n }, (_, i) => ({ codigo: String(432150000 + i), denominacao: `Atividade ${i + 1}` }));

const dois = camposCnaeSlot5(c(2));
t("dois CNAEs: código e descrição nos pares 1 e 2", dois.cnae2.valor === "432150001" && dois.descCnae2.valor === "Atividade 2" && !dois.cnae2.np);
t("do 3 ao 10 vira NP", [3, 10].every((n) => !!dois[`cnae${n}`].np && !!dois[`descCnae${n}`].np));
const sem = camposCnaeSlot5([{ codigo: "000000008", denominacao: "Comércio sem uso definido" }]);
t("sem uso definido: tudo NP", Object.values(sem).every((x) => !!x.np));
const vazio = camposCnaeSlot5([]);
t("nenhum CNAE lido: não afirma NP", Object.values(vazio).every((x) => !x.np && x.valor === null));
const doze = camposCnaeSlot5(c(12));
t("12 CNAEs: nenhum some", c(12).every((x) => Object.values(doze).some((v) => v.valor?.includes(x.codigo))));
t("exatos 10: cada um no seu par", camposCnaeSlot5(c(10)).cnae10.valor === "432150009");
const chaves = new Set(CAMPOS_LIP_SLOT5.map((x) => x.chave));
t("os 20 campos estão na matriz", Object.keys(dois).length === 20 && Object.keys(dois).every((k) => chaves.has(k)));
t("o CNAE antigo continua na matriz", chaves.has("cnae"));
process.exit(falhas);
