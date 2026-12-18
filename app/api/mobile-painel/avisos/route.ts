import { NextRequest } from "next/server";
import { exigirAdministradorAtivo } from "@/lib/autorizacao";
import { lerAvisos } from "@/lib/mobile/avisos";
import { recusar, registrarMap, responder } from "@/lib/mobile/nucleo";

export async function GET(req: NextRequest) {
  const b = await exigirAdministradorAtivo(req, { acao: "ver avisos do Mobile" });
  if (!b.ok) return b.resposta;
  try {
    return responder({ ok: true, ...(await lerAvisos(b.usuario.id)) });
  } catch (e) {
    console.error("[mobile] avisos falharam:", e instanceof Error ? e.message : e);
    return recusar(503, "INDISPONIVEL");
  }
}

/** Marca como vistos até a hora em que a lista foi lida: o que chegou depois continua aparecendo. */
export async function POST(req: NextRequest) {
  const b = await exigirAdministradorAtivo(req, { mutacao: true, acao: "marcar avisos do Mobile" });
  if (!b.ok) return b.resposta;
  const { ate } = await req.json().catch(() => ({}));
  const t = typeof ate === "string" ? Date.parse(ate) : NaN;
  if (!Number.isFinite(t) || t > Date.now()) return recusar(400, "PEDIDO_INVALIDO");
  const gravou = await registrarMap(b.usuario, "MOBILE_AVISOS_VISTOS", { ate: new Date(t).toISOString() });
  return gravou ? responder({ ok: true }) : recusar(503, "INDISPONIVEL");
}
