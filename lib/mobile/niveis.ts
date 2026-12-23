import { supabaseAdmin } from "@/lib/supabaseAdmin";

/**
 * URBIS Mobile, Fase E (23/12/2026): níveis de acesso pelo celular.
 * "consulta" é a Fase 2. "analise" é para pouquíssimas pessoas: concedida só por Administrador,
 * com teto de pessoas (padrão 3) e validade de 90 dias. Plano: docs/URBIS_MOBILE_PLANO.md, seção 6.5.
 */
export type Nivel = "sem_acesso" | "consulta" | "analise";
export const VALIDADE_ANALISE_DIAS = 90;

export async function configAnalise(): Promise<{ ativo: boolean; teto: number } | null> {
  const { data, error } = await supabaseAdmin.from("mobile_config").select("analise_ativo, analise_teto").eq("id", 1).maybeSingle();
  if (error || !data) return null;
  return { ativo: data.analise_ativo === true, teto: Number(data.analise_teto) || 3 };
}

/** Linhas do nível análise ainda válidas (vencida não conta para o teto nem dá acesso). */
export async function analistasValidos(): Promise<{ usuario_id: string; vence_em: string; concedido_em: string }[] | null> {
  const { data, error } = await supabaseAdmin.from("mobile_analistas").select("usuario_id, vence_em, concedido_em").gt("vence_em", new Date().toISOString());
  return error ? null : data;
}

/**
 * Nível de uma pessoa já liberada para consulta. Na dúvida (banco fora), "consulta": o erro nunca
 * concede mais do que a pessoa já tinha.
 */
export async function nivelDe(usuarioId: string): Promise<"consulta" | "analise"> {
  const [cfg, linha] = await Promise.all([
    configAnalise(),
    supabaseAdmin.from("mobile_analistas").select("vence_em").eq("usuario_id", usuarioId).maybeSingle(),
  ]);
  if (!cfg?.ativo || linha.error || !linha.data) return "consulta";
  return Date.parse(linha.data.vence_em) > Date.now() ? "analise" : "consulta";
}
