import { NextRequest, NextResponse } from "next/server";
import { verifyAuthenticationResponse, type AuthenticationResponseJSON, type AuthenticatorTransportFuture } from "@simplewebauthn/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { avisarPorEmail } from "@/lib/mobile/avisos";
import { ORIGEM, RP_ID, SESSAO_HORAS, daqui, encerrarSessoes, gastarDesafio, hash, ipDe, lerCorpo, mobileAtivo, novoSegredo, pessoaLiberada, porCookie, recusar, registrarMap, responder } from "@/lib/mobile/nucleo";

/** Credencial desconhecida ou prova inválida: fica no MAP sem apontar ninguém, pois a pessoa não foi provada. */
async function naoReconhecido(req: NextRequest) {
  await registrarMap({ id: null, nome: "Celular não reconhecido" }, "MOBILE_ENTRADA_RECUSADA", { motivo: "NAO_CONFERIDO", ip: ipDe(req) });
  return recusar(401, "NAO_CONFERIDO");
}

/** Confere a prova do Face ID e, só com aparelho APROVADO e pessoa liberada, abre a sessão de 12h. */
export async function POST(req: NextRequest) {
  const c = await lerCorpo(req);
  if (c instanceof NextResponse) return c;
  if (!(await mobileAtivo())) return recusar(403, "MOBILE_DESLIGADO");
  const d = await gastarDesafio(c.desafioId, "entrada");
  if (!d) return recusar(400, "DESAFIO_INVALIDO");
  const resposta = c.resposta as AuthenticationResponseJSON | undefined;
  if (typeof resposta?.id !== "string") return recusar(400, "NAO_CONFERIDO");

  const { data: ap, error } = await supabaseAdmin
    .from("mobile_aparelhos").select("id, usuario_id, nome, credencial_id, chave_publica, contador, transportes, situacao")
    .eq("credencial_id", resposta.id).maybeSingle();
  if (error) return recusar(503, "INDISPONIVEL");
  if (!ap) return naoReconhecido(req);

  let contador: number;
  try {
    const v = await verifyAuthenticationResponse({
      response: resposta, expectedChallenge: d.desafio, expectedOrigin: ORIGEM, expectedRPID: RP_ID, requireUserVerification: true,
      credential: {
        id: ap.credencial_id, publicKey: new Uint8Array(Buffer.from(ap.chave_publica, "base64url")),
        counter: Number(ap.contador), transports: ap.transportes as AuthenticatorTransportFuture[],
      },
    });
    if (!v.verified) return naoReconhecido(req);
    contador = v.authenticationInfo.newCounter;
  } catch {
    return naoReconhecido(req);
  }

  // Daqui para baixo a pessoa já provou que tem a credencial: pode saber o motivo da recusa.
  const pessoa = await pessoaLiberada(ap.usuario_id);
  const motivo = !pessoa ? "SEM_ACESSO" : ap.situacao === "pendente" ? "AGUARDANDO_APROVACAO" : ap.situacao !== "aprovado" ? "APARELHO_DERRUBADO" : null;
  if (motivo || !pessoa) {
    await registrarMap(pessoa ?? { id: ap.usuario_id, nome: "" }, "MOBILE_ENTRADA_RECUSADA", { aparelho_id: ap.id, motivo, ip: ipDe(req) });
    if (motivo === "APARELHO_DERRUBADO") void avisarPorEmail("derrubado").catch(() => {});
    return recusar(403, motivo ?? "SEM_ACESSO");
  }

  // Uma sessão por aparelho: passkey copiada para outro celular derruba a sessão do primeiro.
  if (!(await encerrarSessoes({ aparelhoId: ap.id }, "nova_entrada"))) return recusar(503, "INDISPONIVEL");
  const token = novoSegredo();
  const agora = new Date().toISOString();
  const { error: e2 } = await supabaseAdmin.from("mobile_sessoes").insert({
    aparelho_id: ap.id, usuario_id: pessoa.id, token_hash: hash(token), expira_em: daqui(SESSAO_HORAS * 60),
  });
  if (e2) return recusar(503, "INDISPONIVEL");
  await supabaseAdmin.from("mobile_aparelhos").update({ contador, ultimo_uso: agora }).eq("id", ap.id);
  await registrarMap(pessoa, "MOBILE_ENTROU", { aparelho_id: ap.id, nome: ap.nome, ip: ipDe(req) });
  return porCookie(responder({ ok: true }), token);
}
