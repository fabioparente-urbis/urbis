// ============================================================
// SLOT 5 — APROVAÇÃO DE PROJETO · rota PRÓPRIA do slot. CÓPIA POR LEITURA de app/api/lip/s3/status/route.ts,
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

export async function GET(req: NextRequest) {
  // Fase S (17/12/2026): sem sessão válida a rota não responde — a auditoria achou a leitura do
  // LIP aberta a anônimo (Gemini cobrado sem login).
  const ctxAut = await autenticar(req);
  if (ctxAut instanceof NextResponse) return ctxAut;
  const jobId = req.nextUrl.searchParams.get("jobId");
  if (!jobId)
    return NextResponse.json({ ok: false, erro: "jobId obrigatório" }, { status: 400 });

  const { data: job } = await supabaseAdmin
    .from("lip_jobs")
    .select("id, status, resultado, erro, criado_em, atualizado_em")
    .eq("id", jobId)
    .maybeSingle();

  if (!job)
    return NextResponse.json({ ok: false, erro: "Job não encontrado" }, { status: 404 });

  return NextResponse.json({ ok: true, ...(job as any) });
}
