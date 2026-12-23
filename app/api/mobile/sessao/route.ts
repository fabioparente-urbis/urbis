import { NextRequest, NextResponse } from "next/server";
import { autenticarMobile, responder } from "@/lib/mobile/nucleo";
import { nivelDe } from "@/lib/mobile/niveis";

export async function GET(req: NextRequest) {
  const s = await autenticarMobile(req);
  if (s instanceof NextResponse) return s;
  // `nivel` só decide o que a tela oferece; cada rota de análise confere de novo no servidor.
  return responder({ ok: true, nome: s.usuario.nome, aparelho: s.aparelhoNome, expiraEm: s.expiraEm, nivel: await nivelDe(s.usuario.id) });
}
