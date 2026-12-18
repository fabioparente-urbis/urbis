import { NextRequest, NextResponse } from "next/server";
import { autenticarMobile, encerrarSessoes, lerCorpo, porCookie, registrarMap, responder } from "@/lib/mobile/nucleo";

export async function POST(req: NextRequest) {
  const c = await lerCorpo(req);
  if (c instanceof NextResponse) return c;
  const s = await autenticarMobile(req);
  if (!(s instanceof NextResponse)) {
    await encerrarSessoes({ aparelhoId: s.aparelhoId }, "saiu");
    await registrarMap(s.usuario, "MOBILE_SAIU", { aparelho_id: s.aparelhoId });
  }
  const res = porCookie(responder({ ok: true }), "");
  res.headers.set("Clear-Site-Data", '"cache"');
  return res;
}
