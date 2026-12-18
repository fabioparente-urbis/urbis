import { NextRequest, NextResponse } from "next/server";
import { generateAuthenticationOptions } from "@simplewebauthn/server";
import { RP_ID, criarDesafio, lerCorpo, mobileAtivo, recusar, responder } from "@/lib/mobile/nucleo";

/** Início do Face ID. EXCEÇÃO SEM LOGIN: é o próprio login; não diz quem tem cadastro. */
export async function POST(req: NextRequest) {
  const c = await lerCorpo(req);
  if (c instanceof NextResponse) return c;
  if (!(await mobileAtivo())) return recusar(403, "MOBILE_DESLIGADO");
  const opcoes = await generateAuthenticationOptions({ rpID: RP_ID, userVerification: "required" });
  const desafioId = await criarDesafio(req, "entrada", opcoes.challenge, null);
  if (!desafioId) return recusar(429, "MUITOS_PEDIDOS");
  return responder({ ok: true, desafioId, opcoes });
}
