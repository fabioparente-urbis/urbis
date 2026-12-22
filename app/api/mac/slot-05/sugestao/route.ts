// SLOT 5 — sugestão do MAC deixada pela leitura única no LIP.
// GET: diz se o interruptor está ligado e, com `codigo`, devolve a sugestão ainda não aplicada.
// POST: marca como aplicada. A rota nunca mexe na análise: quem aplica é a tela do MAC.
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { resolverProcessoSlot5, usuarioDaRequisicao } from "@/lib/mac-motor/slot5/autorizacao";
import { leituraUnicaSlot5Ativa, TABELA_SUGESTAO_SLOT5 } from "@/lib/mac-motor/slot5/leituraUnica";

export const runtime = "nodejs";

async function autorizar(req: NextRequest, codigo: string) {
  const usuario = await usuarioDaRequisicao(req);
  if (!usuario) return NextResponse.json({ ok: false, erro: "Sessão não encontrada" }, { status: 401 });
  if (!codigo) return null;
  const resolucao = await resolverProcessoSlot5(usuario, codigo);
  return resolucao.ok ? null : NextResponse.json({ ok: false, erro: resolucao.erro }, { status: resolucao.status });
}

export async function GET(req: NextRequest) {
  const codigo = req.nextUrl.searchParams.get("codigo")?.trim() ?? "";
  const negado = await autorizar(req, codigo);
  if (negado) return negado;
  const ativo = await leituraUnicaSlot5Ativa();
  if (!ativo || !codigo) return NextResponse.json({ ok: true, ativo, sugestao: null });
  const { data } = await supabaseAdmin.from(TABELA_SUGESTAO_SLOT5)
    .select("sugestao").eq("processo_codigo", codigo).eq("aplicado", false).maybeSingle();
  return NextResponse.json({ ok: true, ativo, sugestao: (data as any)?.sugestao ?? null });
}

export async function POST(req: NextRequest) {
  const codigo = String((await req.json().catch(() => ({})))?.codigo ?? "").trim();
  if (!codigo) return NextResponse.json({ ok: false, erro: "codigo obrigatório" }, { status: 400 });
  const negado = await autorizar(req, codigo);
  if (negado) return negado;
  const { error } = await supabaseAdmin.from(TABELA_SUGESTAO_SLOT5)
    .update({ aplicado: true }).eq("processo_codigo", codigo);
  return NextResponse.json({ ok: !error, erro: error?.message });
}
