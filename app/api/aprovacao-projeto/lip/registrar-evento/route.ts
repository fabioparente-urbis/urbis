// ============================================================
// SLOT 5 — APROVAÇÃO DE PROJETO · rota PRÓPRIA do slot. CÓPIA POR LEITURA de app/api/lip/registrar-evento/route.ts,
// 16/10/2026 (separação do Slot 5, molde da Etapa 2 em docs/URBIS_PLANO_SLOTS_3_4_PED.md — "5 programas
// independentes"). Código idêntico ao original na data da cópia.
// ============================================================
import { NextRequest, NextResponse } from "next/server";
import { autenticar } from "@/lib/auth";
import { createClient } from "@supabase/supabase-js";
const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);
export async function POST(req: NextRequest) {
  // Fase S (17/12/2026): sem sessão válida a rota não responde — a auditoria achou esta rota
  // (foto/evento/mapa) aberta a anônimo.
  const ctxAut = await autenticar(req);
  if (ctxAut instanceof NextResponse) return ctxAut;
  try {
    const { codigo, fileName, status } = await req.json();
    if (!codigo) return NextResponse.json({ ok: false }, { status: 400 });
    const { data: proc } = await supabaseAdmin.from("processos").select("id").eq("codigo", codigo).maybeSingle();
    console.log("[REG] proc:", proc?.id, "codigo:", codigo);
    if (!proc?.id) return NextResponse.json({ ok: false });
    await supabaseAdmin.from("auditoria_log").insert({
      tabela: "processos",
      registro_id: proc.id,
      operacao: "LIP_LEITURA",
      dados_antes: null,
      dados_depois: { arquivo: fileName ?? "arquivo.pdf", camposPreenchidos: 0, status },
    });
    console.log("[REG] inserido com sucesso");
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    console.error("[REG] erro:", e?.message);
    return NextResponse.json({ ok: false, erro: e?.message }, { status: 500 });
  }
}
