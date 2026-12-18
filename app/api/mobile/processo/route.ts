import { NextRequest, NextResponse } from "next/server";
import { autenticarMobile, lerCorpo, recusar, registrarConsulta, responder } from "@/lib/mobile/nucleo";
import { consultar } from "@/lib/mobile/consulta";

/** Resumo de um processo. POST só para o número não ficar no endereço nem nos logs: não altera nada. */
export async function POST(req: NextRequest) {
  const c = await lerCorpo(req);
  if (c instanceof NextResponse) return c;
  const s = await autenticarMobile(req);
  if (s instanceof NextResponse) return s;
  let r;
  try {
    r = await consultar(s.usuario, c.numero, c.exato === true);
  } catch (e) {
    console.error("[mobile] consulta falhou:", e instanceof Error ? e.message : e);
    return recusar(503, "INDISPONIVEL");
  }
  const opcoes = r && "opcoes" in r ? r.opcoes : null;
  const achou = r && !("opcoes" in r) ? r : null;
  const barrado = await registrarConsulta(s, req, "MOBILE_CONSULTA", achou?.numero ?? null,
    achou ? { encontrado: true } : { encontrado: false, digitado: String(c.numero ?? "").slice(0, 40) });
  if (barrado) return barrado;
  if (opcoes) return responder({ ok: true, opcoes });
  // Mesma resposta para "não existe" e "não é seu": não revela que o processo existe.
  if (!achou) return recusar(404, "NAO_ENCONTRADO");
  return responder({ ok: true, processo: achou });
}
