// Prova: indeferimento e arquivamento aparecem como PARECER na tag da Pilha e na fala do URBI.
// Não lê nem grava no banco. Rodar: npx tsx scripts/testar_tag_indeferimento_parecer.mts
import assert from "node:assert/strict";
import { rotuloTag } from "../lib/pilha/rotuloTag";
import { explicarTag } from "../lib/urbi/explicarTag";

assert.equal(rotuloTag({ tipo: "indeferimento", numero_analise: 1, numero_despacho: "109" }), "Indeferimento — Parecer Nº 109");
assert.equal(rotuloTag({ tipo: "indeferimento" }), "Indeferimento");
assert.equal(rotuloTag({ tipo: "arquivamento", numero_despacho: "110" }), "Arquivamento — Parecer Nº 110");
assert.equal(rotuloTag({ tipo: "arquivamento" }), "Arquivamento");
assert.equal(rotuloTag({ tipo: "despacho", numero_analise: 2, numero_despacho: "2601" }), "Análise 2 — Despacho Nº 2601");
assert.equal(rotuloTag({ tipo: "despacho_interno", numero_despacho: "2600" }), "Despacho Interno Nº 2600");
assert.equal(rotuloTag({ tipo: "laudo" }), "Laudo emitido");

for (const [tipo, inicio] of [
  ["indeferimento", "Indeferimento — Parecer nº 109"],
  ["arquivamento", "Arquivamento — Parecer nº 109"],
  ["despacho", "Despacho nº 109"],
] as const) {
  const fala = explicarTag({ familia: "documento", tipo, numero: "109" });
  assert.ok(fala.startsWith(inicio), fala);
}
console.log("OK — tags de indeferimento/arquivamento identificadas como parecer.");
