import { NextRequest, NextResponse } from "next/server";
import { generateRegistrationOptions } from "@simplewebauthn/server";
import { RP_ID, criarDesafio, lerCorpo, mobileAtivo, recusar, responder } from "@/lib/mobile/nucleo";
import { conviteValido } from "@/lib/mobile/convite";

/** Celular leu o QR: devolve as opções para criar a passkey. EXCEÇÃO SEM LOGIN: quem autoriza é o código do QR. */
export async function POST(req: NextRequest) {
  const c = await lerCorpo(req);
  if (c instanceof NextResponse) return c;
  if (!(await mobileAtivo())) return recusar(403, "MOBILE_DESLIGADO");
  const convite = await conviteValido(c.codigo);
  if (!convite) return recusar(403, "QR_INVALIDO");
  const opcoes = await generateRegistrationOptions({
    rpName: "URBIS Mobile",
    rpID: RP_ID,
    userID: new TextEncoder().encode(convite.pessoa.id),
    userName: convite.pessoa.nome,
    userDisplayName: convite.pessoa.nome,
    attestationType: "none",
    authenticatorSelection: { residentKey: "required", userVerification: "required", authenticatorAttachment: "platform" },
  });
  const desafioId = await criarDesafio(req, "cadastro", opcoes.challenge, convite.id);
  if (!desafioId) return recusar(429, "MUITOS_PEDIDOS");
  return responder({ ok: true, desafioId, opcoes });
}
