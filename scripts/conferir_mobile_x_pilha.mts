// Compara a consulta do celular com a Pilha do computador em TODOS os processos, para cada usuário.
//   npx tsx scripts/conferir_mobile_x_pilha.mts
// SÓ LEITURA no banco real: chama a rota da Pilha e a função do celular dentro deste processo, sem
// servidor, sem login e sem gravar no MAP. Mostra só contagens e números de processo divergentes.
import fs from "node:fs";
for (const l of fs.readFileSync(".env.local", "utf8").split("\n")) {
  const i = l.indexOf("="); if (i > 0 && !l.startsWith("#")) process.env[l.slice(0, i).trim()] ??= l.slice(i + 1).trim().replace(/^["']|["']$/g, "");
}
const { supabaseAdmin } = await import("../lib/supabaseAdmin");
const { consultar } = await import("../lib/mobile/consulta");
const { GET } = await import("../app/api/processos/route");
const { NextRequest } = await import("next/server");

const { data: pessoas } = await supabaseAdmin.from("usuarios").select("id, email, perfis, gerencia").eq("status", "Ativo");
const { data: procs } = await supabaseAdmin.from("processos").select("codigo").is("excluido_em", null);
// A rota pergunta ao Auth de quem é o token; aqui o "token" é o próprio e-mail, só neste processo.
supabaseAdmin.auth.getUser = (async (t: string) => ({ data: { user: { email: decodeURIComponent(t) } }, error: null })) as unknown as typeof supabaseAdmin.auth.getUser;

let divergencias = 0;
const semPontos = new Map<string, number>();
for (const [i, p] of pessoas!.entries()) {
  const r = await GET(new NextRequest("http://localhost/api/processos", { headers: { cookie: `urbis_token=${encodeURIComponent(p.email)}` } }));
  const j = await r.json();
  if (!j.ok) { console.log("Pilha falhou para o usuário", i + 1, j.erro); divergencias++; continue; }
  const pilha = new Map<string, { situacao_geral: string; dias_aguardando_retorno: number | null }>(j.data.map((x: { codigo: string }) => [x.codigo, x]));
  let vistos = 0;
  const fila = [...procs!];
  await Promise.all(Array.from({ length: 10 }, async () => {
    for (let x = fila.pop(); x; x = fila.pop()) {
      const c = await consultar({ id: p.id, perfis: p.perfis ?? [], gerencia: p.gerencia }, x.codigo);
      const l = pilha.get(x.codigo);
      const m = c && !("opcoes" in c) ? c : null;
      if (m) vistos++;
      const dias = l?.dias_aguardando_retorno;
      if (!!m !== !!l || (m && l && m.situacao !== l.situacao_geral) || (m && typeof dias === "number" && m.tempo?.dias !== Math.floor(dias))) {
        divergencias++; console.log("  diverge:", x.codigo, "celular:", m?.situacao ?? "não vê", m?.tempo?.dias, "| pilha:", l?.situacao_geral ?? "não vê", dias);
      }
      if (i === 0) { const s = await consultar({ id: p.id, perfis: ["Administrador"], gerencia: null }, x.codigo.replace(/\D/g, "")); const k = s && "opcoes" in s ? "ambíguo" : s?.numero === x.codigo ? "achou" : "não achou"; semPontos.set(k, (semPontos.get(k) ?? 0) + 1); }
    }
  }));
  console.log(`usuário ${i + 1} (${(p.perfis ?? []).join("+")}): Pilha ${pilha.size}${j.cortado ? " (cortada)" : ""}, celular ${vistos}`);
}
console.log("número digitado sem pontos e traço:", Object.fromEntries(semPontos));
console.log(divergencias ? `${divergencias} DIVERGÊNCIA(S)` : "celular e Pilha iguais em tudo");
process.exit(divergencias ? 1 : 0);
