import assert from "node:assert/strict";
import { diaDaConferencia, mesesPendentes, lerValor, hojeBR } from "../lib/custos/regras";

assert.equal(diaDaConferencia("2026-12"), "2026-12-30");
assert.equal(diaDaConferencia("2027-02"), "2027-02-28");
assert.equal(diaDaConferencia("2028-02"), "2028-02-29");
assert.deepEqual(mesesPendentes([], "2026-12-29"), []);
assert.deepEqual(mesesPendentes([], "2026-12-30"), ["2026-12"]);
assert.deepEqual(mesesPendentes(["2026-12"], "2027-01-15"), []);
assert.deepEqual(mesesPendentes([], "2027-03-02"), ["2026-12", "2027-01", "2027-02"]);
assert.equal(lerValor("1.234,56"), 1234.56);
assert.equal(lerValor("R$ 60"), 60);
assert.equal(lerValor("5.00"), 5);
assert.equal(lerValor("-3"), null);
assert.equal(lerValor("abc"), null);
assert.equal(hojeBR(new Date("2026-12-30T02:00:00Z")), "2026-12-29"); // 23h em Goiânia
console.log("✅ regras de custos ok");

const { somarPaginaS3, nivelUso, tamanho, MB, GB } = await import("../lib/custos/medidas");
assert.deepEqual(somarPaginaS3("<R><Contents><Size>10</Size></Contents><Contents><Size>5</Size></Contents><NextContinuationToken>a&amp;b</NextContinuationToken></R>"), { bytes: 15, arquivos: 2, proximo: "a&b" });
assert.deepEqual(somarPaginaS3("<R></R>"), { bytes: 0, arquivos: 0, proximo: null });
assert.equal(nivelUso(188 * MB, 500 * MB), "ok");
assert.equal(nivelUso(360 * MB, 500 * MB), "atencao");
assert.equal(nivelUso(430 * MB, 500 * MB), "alerta");
assert.equal(tamanho(GB), "1,00 GB");
console.log("✅ medidas ok");

const { gastoPorFonte } = await import("../lib/custos/porFonte");
const g = gastoPorFonte([
  { servico: "gemini", data: "2026-08-27", valor: 200, moeda: "BRL", valorBrl: null },
  { servico: "gemini", data: "2026-06-25", valor: 60, moeda: "BRL", valorBrl: null },
  { servico: "railway", data: "2026-12-01", valor: 5, moeda: "USD", valorBrl: null },
  { servico: "railway", data: "2026-12-02", valor: 5, moeda: "USD", valorBrl: 30 },
], ["railway", "gemini", "groq"]);
assert.deepEqual(g.linhas, [{ servico: "gemini", reais: 260, dolares: 0 }, { servico: "railway", reais: 30, dolares: 5 }, { servico: "groq", reais: 0, dolares: 0 }]);
assert.equal(g.maiorReais, 260);
console.log("✅ por fonte ok");
