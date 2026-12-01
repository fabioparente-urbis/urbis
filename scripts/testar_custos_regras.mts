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
