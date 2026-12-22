/**
 * app/api/mac/slot-05/contra-analise/route.ts — valores da ficha do LIP para a rotina guiada de
 * contra-análise com o ChatGPT. EXCLUSIVA do Slot 5. Só LÊ. Nenhum documento passa por aqui: o kit é
 * montado no navegador. Só computador: nunca expor em /api/mobile/*.
 */
import { NextRequest, NextResponse } from "next/server";
import { resolverProcessoSlot5, usuarioDaRequisicao } from "@/lib/mac-motor/slot5/autorizacao";
import { campoVaiParaIA } from "@/lib/mac-motor/slot5/contraAnaliseGpt";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const usuario = await usuarioDaRequisicao(req);
    if (!usuario) return NextResponse.json({ ok: false, erro: "Sessão não encontrada" }, { status: 401 });
    const codigo = req.nextUrl.searchParams.get("codigo")?.trim();
    if (!codigo) return NextResponse.json({ ok: false, erro: "codigo obrigatório" }, { status: 400 });
    const r = await resolverProcessoSlot5(usuario, codigo);
    if (!r.ok) return NextResponse.json({ ok: false, erro: r.erro }, { status: r.status });

    const dados = (r.processo.dados ?? {}) as Record<string, any>;
    const ficha: Record<string, { valor: string }> = {};
    for (const [k, v] of Object.entries(dados)) {
      // O nome do proprietário vai só para a tela saber o que COBRIR; nunca entra na mensagem.
      if ((campoVaiParaIA(k) || k === "proprietario") && v?.valor) ficha[k] = { valor: String(v.valor) };
    }
    return NextResponse.json({ ok: true, ficha }, { headers: { "Cache-Control": "no-store" } });
  } catch (e: any) {
    console.error("[MAC/slot-05/contra-analise]", e?.message);
    return NextResponse.json({ ok: false, erro: "erro interno" }, { status: 500 });
  }
}
