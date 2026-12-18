import { NextRequest, NextResponse } from "next/server";
import { autenticarMobile, responder } from "@/lib/mobile/nucleo";

export async function GET(req: NextRequest) {
  const s = await autenticarMobile(req);
  if (s instanceof NextResponse) return s;
  return responder({ ok: true, nome: s.usuario.nome, aparelho: s.aparelhoNome, expiraEm: s.expiraEm });
}
