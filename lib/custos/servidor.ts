import { NextRequest, NextResponse } from "next/server";
import { usuarioDaRequisicao } from "@/lib/autorizacao";

/** Só Administrador. Devolve o usuário ou a resposta de recusa. */
export async function exigirAdmin(req: NextRequest) {
  const u = await usuarioDaRequisicao(req);
  if (!u) return NextResponse.json({ ok: false, erro: "Sessão não encontrada" }, { status: 401 });
  if (!u.perfis.includes("Administrador")) {
    return NextResponse.json({ ok: false, erro: "Acesso restrito ao Administrador." }, { status: 403 });
  }
  return u;
}

/** Erro do banco quando a migration de custos ainda não foi aplicada. */
export const tabelaAusente = (e: { code?: string } | null | undefined) => e?.code === "42P01" || e?.code === "PGRST205";
export const AVISO_SEM_TABELA = "As tabelas de custos ainda não existem no banco (aplicar supabase/migrations/2026_12_01_custos.sql).";
