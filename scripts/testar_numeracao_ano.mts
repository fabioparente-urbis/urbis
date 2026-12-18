// SÓ LEITURA. Prova de lib/numeracaoAno.ts contra o banco real (17/12/2026).
// O ano do número decide se o MDP/estorno está falando do 53 de 2026 ou do 53 de 2027.
//
// Rodar (precisa de NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no ambiente):
//   npx tsx scripts/testar_numeracao_ano.mts
import { createClient } from "@supabase/supabase-js";
import { anoDoNumero, serieDoTipoDocumento } from "../lib/numeracaoAno";

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
let falhas = 0;
function confere(nome: string, obtido: unknown, esperado: unknown) {
  const ok = obtido === esperado;
  if (!ok) falhas++;
  console.log(`${ok ? "✅" : "❌"} ${nome}: ${obtido}${ok ? "" : ` (esperado ${esperado})`}`);
}

confere("série de indeferimento", serieDoTipoDocumento("indeferimento"), "parecer");
confere("série de arquivamento", serieDoTipoDocumento("arquivamento"), "parecer");
confere("série de despacho interno", serieDoTipoDocumento("interno"), "despacho");

// Um número realmente usado num processo, por uma faixa de 2026.
const { data: usos } = await sb.from("urbis_numeracao_uso")
  .select("processo_codigo, tipo_documento, numero, usuario_id, faixa_id, urbis_numeracao_faixas!inner(ano)")
  .eq("urbis_numeracao_faixas.ano", 2026).order("emitido_em", { ascending: false }).limit(1);
const u: any = usos?.[0];
if (!u) throw new Error("nenhum uso de 2026 para testar");
const base = { usuarioId: u.usuario_id, processoCodigo: u.processo_codigo, serie: u.tipo_documento, numero: u.numero };

confere("número usado em 2026, consultado em 2026", await anoDoNumero({ ...base, anoAtual: 2026 }), 2026);
confere("reemissão em 2027 de um número de 2026 (sem uso nem faixa de 2027)", await anoDoNumero({ ...base, anoAtual: 2027 }), 2026);
confere("mesmo número com zeros à esquerda", await anoDoNumero({ ...base, numero: String(u.numero).padStart(4, "0"), anoAtual: 2027 }), 2026);
confere("mesmo número em OUTRO processo, em 2027 (documento novo)",
  await anoDoNumero({ ...base, processoCodigo: "PROCESSO-QUE-NAO-EXISTE", anoAtual: 2027 }), 2027);
confere("sem número", await anoDoNumero({ ...base, numero: null, anoAtual: 2027 }), 2027);

// Número ainda não gravado: é o PRÓXIMO da faixa do analista (o MDP do servidor grava antes do commit).
const { data: faixas } = await sb.from("urbis_numeracao_faixas")
  .select("usuario_id, tipo, proximo, numero_final").eq("ano", 2026);
const f: any = (faixas ?? []).find((x: any) => x.proximo <= x.numero_final);
if (f) {
  confere("próximo da faixa de 2026, antes do commit",
    await anoDoNumero({ usuarioId: f.usuario_id, processoCodigo: "PROCESSO-QUE-NAO-EXISTE", serie: f.tipo, numero: f.proximo, anoAtual: 2026 }), 2026);
}

console.log(falhas ? `\n${falhas} falha(s)` : "\nTudo certo.");
process.exit(falhas ? 1 : 0);
