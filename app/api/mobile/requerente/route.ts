import { NextRequest, NextResponse } from "next/server";
import { autenticarMobile, lerCorpo, recusar, registrarConsulta, responder } from "@/lib/mobile/nucleo";
import { nomeDoRequerente } from "@/lib/mobile/consulta";

/** "Toque para ver": nome do requerente, com registro próprio no MAP. Não altera nada. */
export async function POST(req: NextRequest) {
  const c = await lerCorpo(req);
  if (c instanceof NextResponse) return c;
  const s = await autenticarMobile(req);
  if (s instanceof NextResponse) return s;
  let r;
  try {
    r = await nomeDoRequerente(s.usuario, c.numero);
  } catch (e) {
    console.error("[mobile] requerente falhou:", e instanceof Error ? e.message : e);
    return recusar(503, "INDISPONIVEL");
  }
  const barrado = await registrarConsulta(s, req, "MOBILE_NOME_VISTO", r?.numero ?? null, { encontrado: !!r });
  if (barrado) return barrado;
  return r ? responder({ ok: true, nome: r.nome }) : recusar(404, "NAO_ENCONTRADO");
}
