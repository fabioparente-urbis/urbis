import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { exigirAdmin, tabelaAusente } from "@/lib/custos/servidor";
import { mesesPendentes } from "@/lib/custos/regras";

export const runtime = "nodejs";

async function pendentes(): Promise<string[]> {
  const { data, error } = await supabaseAdmin.from("custos_conferencias").select("mes");
  if (tabelaAusente(error)) return [];
  if (error) throw new Error(error.message);
  return mesesPendentes((data ?? []).map((c: any) => c.mes));
}

/** GET — meses esperando resposta (a pergunta do dia 30). */
export async function GET(req: NextRequest) {
  const u = await exigirAdmin(req);
  if (u instanceof NextResponse) return u;
  try { return NextResponse.json({ ok: true, pendentes: await pendentes() }); }
  catch { return NextResponse.json({ ok: false, erro: "Falha ao consultar." }, { status: 500 }); }
}

/** POST { mes, houve } — fecha a conferência do mês. */
export async function POST(req: NextRequest) {
  const u = await exigirAdmin(req);
  if (u instanceof NextResponse) return u;
  const b = await req.json().catch(() => null);
  try {
    if (typeof b?.houve !== "boolean" || !(await pendentes()).includes(b?.mes)) {
      return NextResponse.json({ ok: false, erro: "Este mês não está pendente." }, { status: 400 });
    }
    const { error } = await supabaseAdmin.from("custos_conferencias")
      .upsert({ mes: b.mes, houve_pagamento: b.houve, usuario_id: u.id, respondido_em: new Date().toISOString() });
    if (error) throw new Error(error.message);
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    console.error("[admin/custos/conferencia]", e?.message);
    return NextResponse.json({ ok: false, erro: "Não foi possível gravar a resposta." }, { status: 500 });
  }
}
