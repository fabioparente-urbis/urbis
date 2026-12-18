import { NextRequest } from "next/server";
import QRCode from "qrcode";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { exigirUsuarioAtivo } from "@/lib/autorizacao";
import { CONVITE_MIN, ORIGEM, daqui, hash, ipDe, mobileAtivo, navegadorDe, novoSegredo, pessoaLiberada, recusar, registrarMap, responder } from "@/lib/mobile/nucleo";

/** Gera o QR do próprio usuário. O código vai depois do # — não chega ao servidor nem aos logs na abertura. */
export async function POST(req: NextRequest) {
  const b = await exigirUsuarioAtivo(req, { mutacao: true });
  if (!b.ok) return b.resposta;
  if (!(await mobileAtivo())) return recusar(403, "MOBILE_DESLIGADO");
  if (!(await pessoaLiberada(b.usuario.id))) return recusar(403, "SEM_ACESSO");
  const agora = new Date().toISOString();
  // QR novo cancela os anteriores ainda abertos da mesma pessoa.
  const { error: e1 } = await supabaseAdmin.from("mobile_convites").update({ usado_em: agora }).eq("usuario_id", b.usuario.id).is("usado_em", null);
  if (e1) return recusar(503, "INDISPONIVEL");
  const codigo = novoSegredo();
  const expiraEm = daqui(CONVITE_MIN);
  const { error } = await supabaseAdmin.from("mobile_convites").insert({
    usuario_id: b.usuario.id, token_hash: hash(codigo), origem_ip: ipDe(req), origem_navegador: navegadorDe(req), expira_em: expiraEm,
  });
  if (error) return recusar(503, "INDISPONIVEL");
  await registrarMap(b.usuario, "MOBILE_QR_GERADO", { ip: ipDe(req) });
  return responder({ ok: true, expiraEm, qr: await QRCode.toDataURL(`${ORIGEM}/m#${codigo}`, { width: 320, margin: 2 }) });
}
