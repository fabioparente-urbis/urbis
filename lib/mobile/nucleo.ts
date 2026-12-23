import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { avisarPorEmail } from "@/lib/mobile/avisos";

/**
 * URBIS Mobile — núcleo de segurança (Fase 1, 18/12/2026). Plano: docs/URBIS_MOBILE_PLANO.md.
 *
 * SEPARAÇÃO DO COMPUTADOR, por construção:
 * - o celular usa o cookie `urbis_mobile`, com Path=/api/mobile: o navegador nem o envia às rotas
 *   do computador, e `autenticar()` só conhece `urbis_token`;
 * - as rotas /api/mobile/* só aceitam `urbis_mobile`; a sessão do computador não abre nada nelas;
 * - o painel do computador fica em /api/mobile-painel/* e usa a barreira de sempre.
 * Por isso login, sessão e autenticar() do computador não mudaram em nada.
 *
 * TUDO FALHA FECHADO: tabela ausente, banco fora, interruptor desligado, pessoa não autorizada ou
 * aparelho não aprovado = recusa.
 */
export const SESSAO_HORAS = 12;
export const PARADO_MIN = 5;
export const CONVITE_MIN = 5;
export const DESAFIO_MIN = 5;
export const MAX_APARELHOS = 2;
const MAX_DESAFIOS_IP = 30; // por 5 min
const COOKIE = "urbis_mobile";

/**
 * Domínio da passkey: FIXO (decisão 11, 17/12/2026), nunca lido do cabeçalho da requisição.
 * Mudar este valor inutiliza todas as passkeys já cadastradas.
 */
const PRODUCAO = process.env.NODE_ENV === "production";
export const RP_ID = process.env.MOBILE_RP_ID || (PRODUCAO ? "urbis-production.up.railway.app" : "localhost");
export const ORIGEM = process.env.MOBILE_ORIGEM || (PRODUCAO ? `https://${RP_ID}` : `http://localhost:${process.env.PORT || 3000}`);

export const hash = (t: string) => createHash("sha256").update(t).digest("hex");
export const novoSegredo = () => randomBytes(32).toString("base64url");
export const daqui = (min: number) => new Date(Date.now() + min * 60_000).toISOString();

export function ipDe(req: NextRequest): string | null {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim().slice(0, 64) || null;
}
export function navegadorDe(req: NextRequest): string | null {
  return (req.headers.get("user-agent") ?? "").slice(0, 300) || null;
}

export function responder(corpo: Record<string, unknown>, status = 200): NextResponse {
  return NextResponse.json(corpo, { status, headers: { "Cache-Control": "no-store" } });
}
export const recusar = (status: number, erro: string) => responder({ ok: false, erro }, status);

/** POST vindo da própria página, com corpo JSON pequeno. Devolve o corpo ou a recusa pronta. */
export async function lerCorpo(req: NextRequest): Promise<Record<string, unknown> | NextResponse> {
  if (req.headers.get("origin") !== ORIGEM) return recusar(403, "ORIGEM_INVALIDA");
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return recusar(403, "CONTEUDO_INVALIDO");
  const texto = await req.text();
  if (texto.length > 32_000) return recusar(413, "CORPO_GRANDE");
  try {
    const c = JSON.parse(texto || "{}");
    return c && typeof c === "object" && !Array.isArray(c) ? c : recusar(400, "CORPO_INVALIDO");
  } catch {
    return recusar(400, "CORPO_INVALIDO");
  }
}

export async function mobileAtivo(): Promise<boolean> {
  const { data, error } = await supabaseAdmin.from("mobile_config").select("ativo").eq("id", 1).maybeSingle();
  return !error && data?.ativo === true;
}

/** Pessoa com cadastro Ativo E autorizada individualmente a usar o Mobile. */
export async function pessoaLiberada(usuarioId: string): Promise<{ id: string; nome: string; email: string; perfis: string[]; gerencia: string | null } | null> {
  const [u, a] = await Promise.all([
    supabaseAdmin.from("usuarios").select("id, nome, email, status, perfis, gerencia").eq("id", usuarioId).maybeSingle(),
    supabaseAdmin.from("mobile_autorizados").select("usuario_id").eq("usuario_id", usuarioId).maybeSingle(),
  ]);
  if (u.error || a.error || !u.data || !a.data || u.data.status !== "Ativo") return null;
  return { id: u.data.id, nome: u.data.nome, email: u.data.email, perfis: u.data.perfis ?? [], gerencia: u.data.gerencia ?? null };
}

/** Cria o desafio da passkey. Null = muitos pedidos da mesma rede (ou banco fora). */
export async function criarDesafio(req: NextRequest, tipo: "cadastro" | "entrada", desafio: string, conviteId: string | null): Promise<string | null> {
  const ip = ipDe(req);
  let q = supabaseAdmin.from("mobile_desafios").select("id", { count: "exact", head: true }).gte("criado_em", daqui(-5));
  q = ip ? q.eq("ip", ip) : q.is("ip", null);
  const { count, error: e1 } = await q;
  if (e1 || (count ?? 0) >= MAX_DESAFIOS_IP) return null;
  const { data, error } = await supabaseAdmin
    .from("mobile_desafios")
    .insert({ tipo, desafio, convite_id: conviteId, ip, expira_em: daqui(DESAFIO_MIN) })
    .select("id")
    .single();
  if (error) return null;
  // Faxina: desafio velho não serve para nada.
  await supabaseAdmin.from("mobile_desafios").delete().lt("criado_em", daqui(-24 * 60));
  return data.id;
}

/** Gasta o desafio numa operação só: duas chamadas simultâneas nunca usam o mesmo. */
export async function gastarDesafio(id: unknown, tipo: "cadastro" | "entrada"): Promise<{ desafio: string; convite_id: string | null } | null> {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const agora = new Date().toISOString();
  const { data, error } = await supabaseAdmin
    .from("mobile_desafios")
    .update({ usado_em: agora })
    .eq("id", id).eq("tipo", tipo).is("usado_em", null).gt("expira_em", agora)
    .select("desafio, convite_id")
    .maybeSingle();
  return error ? null : data;
}

export function porCookie(res: NextResponse, valor: string): NextResponse {
  res.cookies.set(COOKIE, valor, {
    httpOnly: true, secure: true, sameSite: "strict", path: "/api/mobile", maxAge: valor ? SESSAO_HORAS * 3600 : 0,
  });
  return res;
}

export async function encerrarSessoes(filtro: { aparelhoId?: string; usuarioId?: string; todas?: true }, motivo: string): Promise<boolean> {
  let q = supabaseAdmin.from("mobile_sessoes").update({ encerrada_em: new Date().toISOString(), motivo_fim: motivo }).is("encerrada_em", null);
  if (filtro.aparelhoId) q = q.eq("aparelho_id", filtro.aparelhoId);
  else if (filtro.usuarioId) q = q.eq("usuario_id", filtro.usuarioId);
  else if (!filtro.todas) return false;
  return !(await q).error;
}

export type SessaoMobile = { sessaoId: string; aparelhoId: string; aparelhoNome: string; usuario: { id: string; nome: string; perfis: string[]; gerencia: string | null }; expiraEm: string; criadaEm: string };

/**
 * A barreira de TODA rota de dados do celular. Confere, a cada pedido: interruptor geral, sessão
 * viva (12h), não parada (5 min), aparelho aprovado, pessoa ativa e autorizada.
 */
export async function autenticarMobile(req: NextRequest): Promise<SessaoMobile | NextResponse> {
  const token = req.cookies.get(COOKIE)?.value;
  if (!token) return recusar(401, "SEM_SESSAO");
  if (!(await mobileAtivo())) return recusar(403, "MOBILE_DESLIGADO");

  const { data: s, error } = await supabaseAdmin
    .from("mobile_sessoes")
    .select("id, aparelho_id, usuario_id, criada_em, expira_em, ultimo_uso, encerrada_em, mobile_aparelhos(nome, situacao)")
    .eq("token_hash", hash(token))
    .maybeSingle();
  if (error || !s) return recusar(401, "SEM_SESSAO");
  const ap = (Array.isArray(s.mobile_aparelhos) ? s.mobile_aparelhos[0] : s.mobile_aparelhos) as { nome: string; situacao: string } | null;
  if (ap?.situacao !== "aprovado") return recusar(401, "APARELHO_DERRUBADO");
  if (s.encerrada_em) return recusar(401, "SEM_SESSAO");
  const agora = Date.now();
  if (agora >= Date.parse(s.expira_em)) return recusar(401, "SESSAO_VENCIDA");
  if (agora - Date.parse(s.ultimo_uso) > PARADO_MIN * 60_000) return recusar(401, "PARADO");

  const pessoa = await pessoaLiberada(s.usuario_id);
  if (!pessoa) {
    await encerrarSessoes({ usuarioId: s.usuario_id }, "pessoa_sem_acesso");
    return recusar(403, "SEM_ACESSO");
  }
  // `is encerrada_em null` de novo: derrubada que chegou no meio deste pedido vence.
  const { data: vivo, error: e2 } = await supabaseAdmin
    .from("mobile_sessoes").update({ ultimo_uso: new Date().toISOString() })
    .eq("id", s.id).is("encerrada_em", null).select("id").maybeSingle();
  if (e2 || !vivo) return recusar(401, "SEM_SESSAO");
  return { sessaoId: s.id, aparelhoId: s.aparelho_id, aparelhoNome: ap.nome, usuario: { id: pessoa.id, nome: pessoa.nome, perfis: pessoa.perfis, gerencia: pessoa.gerencia }, expiraEm: s.expira_em, criadaEm: s.criada_em };
}

/** Satélite MAP: rastro de tudo que acontece no Mobile. Não lança; devolve se gravou. */
export async function registrarMap(
  quem: { id: string | null; nome: string },
  acao: import("@/lib/auditoria-tipos").AcaoMOBILE,
  detalhe: Record<string, unknown>,
  processoCodigo: string | null = null,
): Promise<boolean> {
  const { error } = await supabaseAdmin.from("auditoria_eventos").insert({
    analista_id: quem.id, analista_nome: quem.nome, modulo: "MOBILE", acao, origem: "MANUAL", detalhe, processo_codigo: processoCodigo,
  });
  if (error) console.error("[mobile] evento do MAP não gravado:", acao, error.message);
  return !error;
}

/** Limites de consulta por pessoa: uso normal não chega perto; raspagem bate e para. */
export const CONSULTAS_MINUTO = 15;
export const CONSULTAS_HORA = 120;

/**
 * Registra a consulta no MAP e confere os limites — nesta ordem, para pedidos simultâneos se
 * enxergarem. Sem registro gravado não há resposta: nenhum dado sai do URBIS sem rastro.
 */
export async function registrarConsulta(
  s: SessaoMobile, req: NextRequest, acao: "MOBILE_CONSULTA" | "MOBILE_NOME_VISTO" | "MOBILE_FILA_VISTA" | "MOBILE_ANALISE_VISTA", processoCodigo: string | null, detalhe: Record<string, unknown>,
): Promise<NextResponse | null> {
  if (!(await registrarMap(s.usuario, acao, { ...detalhe, aparelho_id: s.aparelhoId, ip: ipDe(req) }, processoCodigo))) return recusar(503, "INDISPONIVEL");
  const contar = (min: number) => supabaseAdmin.from("auditoria_eventos").select("id", { count: "exact", head: true })
    .eq("analista_id", s.usuario.id).in("acao", ["MOBILE_CONSULTA", "MOBILE_NOME_VISTO", "MOBILE_FILA_VISTA", "MOBILE_ANALISE_VISTA"]).gte("criado_em", daqui(-min));
  const [m, h] = await Promise.all([contar(1), contar(60)]);
  if (m.error || h.error) return recusar(503, "INDISPONIVEL");
  if ((m.count ?? 0) <= CONSULTAS_MINUTO && (h.count ?? 0) <= CONSULTAS_HORA) return null;
  await registrarMap(s.usuario, "MOBILE_LIMITE_CONSULTAS", { aparelho_id: s.aparelhoId, no_minuto: m.count, na_hora: h.count });
  void avisarPorEmail("limite").catch(() => {});
  return recusar(429, "MUITAS_CONSULTAS");
}
