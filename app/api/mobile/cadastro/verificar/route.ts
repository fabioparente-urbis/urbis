import { NextRequest, NextResponse } from "next/server";
import { verifyRegistrationResponse, type RegistrationResponseJSON } from "@simplewebauthn/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { enviarEmail } from "@/lib/email";
import { avisarPorEmail } from "@/lib/mobile/avisos";
import { MAX_APARELHOS, ORIGEM, RP_ID, gastarDesafio, ipDe, lerCorpo, mobileAtivo, navegadorDe, recusar, registrarMap, responder } from "@/lib/mobile/nucleo";
import { conviteValido } from "@/lib/mobile/convite";

/**
 * Confere a passkey criada e grava o aparelho como PENDENTE — não abre sessão nenhuma: só depois
 * que o Administrador aprovar é que o Face ID passa a abrir. EXCEÇÃO SEM LOGIN (código do QR).
 */
export async function POST(req: NextRequest) {
  const c = await lerCorpo(req);
  if (c instanceof NextResponse) return c;
  if (!(await mobileAtivo())) return recusar(403, "MOBILE_DESLIGADO");
  const convite = await conviteValido(c.codigo);
  if (!convite) return recusar(403, "QR_INVALIDO");
  const d = await gastarDesafio(c.desafioId, "cadastro");
  if (!d || d.convite_id !== convite.id) return recusar(400, "DESAFIO_INVALIDO");

  let info;
  try {
    const v = await verifyRegistrationResponse({
      response: c.resposta as RegistrationResponseJSON,
      expectedChallenge: d.desafio, expectedOrigin: ORIGEM, expectedRPID: RP_ID, requireUserVerification: true,
    });
    if (!v.verified) return recusar(400, "NAO_CONFERIDO");
    info = v.registrationInfo;
  } catch {
    return recusar(400, "NAO_CONFERIDO");
  }

  const { count, error: eConta } = await supabaseAdmin
    .from("mobile_aparelhos").select("id", { count: "exact", head: true })
    .eq("usuario_id", convite.pessoa.id).in("situacao", ["pendente", "aprovado"]);
  if (eConta) return recusar(503, "INDISPONIVEL");
  if ((count ?? 0) >= MAX_APARELHOS) return recusar(409, "LIMITE_APARELHOS");

  // Gasta o QR numa operação só: dois celulares não entram com o mesmo código.
  const { data: gasto, error: eGasto } = await supabaseAdmin
    .from("mobile_convites").update({ usado_em: new Date().toISOString() })
    .eq("id", convite.id).is("usado_em", null).select("id").maybeSingle();
  if (eGasto || !gasto) return recusar(403, "QR_INVALIDO");

  const nav = navegadorDe(req);
  const modelo = /iPhone/.test(nav ?? "") ? "iPhone" : /iPad/.test(nav ?? "") ? "iPad" : /Android/.test(nav ?? "") ? "Android" : "Aparelho";
  const nome = `${modelo} de ${convite.pessoa.nome.split(" ")[0]}`;
  const { data: ap, error } = await supabaseAdmin.from("mobile_aparelhos").insert({
    usuario_id: convite.pessoa.id,
    convite_id: convite.id,
    nome,
    credencial_id: info.credential.id,
    chave_publica: Buffer.from(info.credential.publicKey).toString("base64url"),
    contador: info.credential.counter,
    transportes: info.credential.transports ?? [],
    sincronizavel: info.credentialDeviceType === "multiDevice",
    navegador: nav,
  }).select("id").single();
  if (error) return recusar(503, "INDISPONIVEL");

  await registrarMap(convite.pessoa, "MOBILE_APARELHO_CADASTRADO", { aparelho_id: ap.id, nome, ip: ipDe(req) });
  await enviarEmail({
    to: convite.pessoa.email,
    subject: "URBIS: um celular pediu acesso à sua conta",
    html: "<p>Um celular foi cadastrado na sua conta do URBIS e aguarda aprovação do Administrador.</p><p>Se não foi você, avise o Administrador agora e troque a sua senha.</p>",
  });
  void avisarPorEmail("pendente").catch(() => {});
  return responder({ ok: true, nome });
}
