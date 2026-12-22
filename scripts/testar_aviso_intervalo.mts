/** npx tsx scripts/testar_aviso_intervalo.mts */
import { passouIntervalo as p } from "../lib/avisoIntervalo";
const M = 60_000, h = 1_000 * M; let f = 0;
const t = (n: string, ok: boolean) => { console.log(`${ok ? "✅" : "❌"} ${n}`); if (!ok) f++; };
t("nunca apareceu: aparece", p(null, 15, h)); t("há 14 min: não aparece", !p(String(h - 14 * M), 15, h));
t("há 15 min: aparece", p(String(h - 15 * M), 15, h)); t("valor estragado: aparece", p("abc", 15, h));
t("hora no futuro: aparece", p(String(h + M), 15, h)); process.exit(f ? 1 : 0);
