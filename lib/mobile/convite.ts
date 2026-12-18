import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { hash, pessoaLiberada } from "@/lib/mobile/nucleo";

/** Convite do QR ainda válido (não usado, dentro dos 5 min) de pessoa liberada. */
export async function conviteValido(codigo: unknown) {
  if (typeof codigo !== "string" || codigo.length < 40 || codigo.length > 60) return null;
  const { data, error } = await supabaseAdmin
    .from("mobile_convites").select("id, usuario_id, origem_ip")
    .eq("token_hash", hash(codigo)).is("usado_em", null).gt("expira_em", new Date().toISOString()).maybeSingle();
  if (error || !data) return null;
  const pessoa = await pessoaLiberada(data.usuario_id);
  return pessoa ? { id: data.id as string, pessoa } : null;
}
