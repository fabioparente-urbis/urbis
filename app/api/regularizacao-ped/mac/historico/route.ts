// ============================================================
// SLOT 3 — REGULARIZAÇÃO PED · rota PRÓPRIA do slot. CÓPIA POR LEITURA de app/api/mac/historico/route.ts,
// 16/10/2026 (Etapa 2 do plano docs/URBIS_PLANO_SLOTS_3_4_PED.md — "5 programas
// independentes"). Código idêntico ao original na data da cópia.
// ============================================================
import { NextRequest, NextResponse } from "next/server";
import { autenticar } from "@/lib/auth";
import { createClient } from "@supabase/supabase-js";
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

const ROTULO: Record<string, string> = {
  conforme: "✅ Conforme",
  nao_conforme: "❌ Não Conforme",
  nao_aplica: "⬜ N/A",
};

export async function GET(req: NextRequest) {
  // Fase S (17/12/2026): sem sessão válida a rota não responde — a auditoria achou esta rota
  // (MAC/logradouros) aberta a anônimo.
  const ctxAut = await autenticar(req);
  if (ctxAut instanceof NextResponse) return ctxAut;
  const analiseId = req.nextUrl.searchParams.get("analiseId");
  if (!analiseId) return NextResponse.json({ ok: false, erro: "analiseId obrigatorio" }, { status: 400 });

  const { data, error } = await supabase
    .from("mac_historico")
    .select("criado_em, aba, item_texto, referencia_legal, status_anterior, status_novo, analista_nome")
    .eq("analise_id", analiseId)
    .order("criado_em", { ascending: false });

  if (error) return NextResponse.json({ ok: false, erro: error.message }, { status: 500 });

  const grupos: Record<string, {
    momento: string; abas: Set<string>; analista: string;
    itens: { aba: string; texto: string; ref: string | null; de: string | null; para: string }[];
  }> = {};

  for (const row of data || []) {
    const chave = row.criado_em.slice(0, 16);
    if (!grupos[chave]) grupos[chave] = {
      momento: row.criado_em, abas: new Set(), analista: row.analista_nome || "",
      itens: [],
    };
    if (row.aba) grupos[chave].abas.add(row.aba);
    grupos[chave].itens.push({
      aba: row.aba || "—",
      texto: row.item_texto || "—",
      ref: row.referencia_legal || null,
      de: row.status_anterior ? (ROTULO[row.status_anterior] ?? row.status_anterior) : null,
      para: ROTULO[row.status_novo] ?? row.status_novo,
    });
  }

  const eventos = Object.values(grupos).map(g => ({
    momento: g.momento,
    total: g.itens.length,
    abas: Array.from(g.abas),
    analista: g.analista,
    itens: g.itens,
  }));

  return NextResponse.json({ ok: true, eventos });
}
