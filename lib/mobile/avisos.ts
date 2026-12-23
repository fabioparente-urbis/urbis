import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { enviarEmail } from "@/lib/email";

/**
 * URBIS Mobile — avisos ao Administrador (camada 9 do plano, 18/12/2026).
 * Só lê o que o Mobile já grava no MAP: nenhuma tabela nova, nenhuma consulta em intervalo (lição do
 * Radar). É calculado quando o Administrador abre a Home ou a página MOBILE.
 */
export type EventoMobile = { criado_em: string; acao: string; analista_id: string | null; analista_nome: string | null; detalhe: Record<string, unknown> | null };
export type Pendente = { nome: string; criado_em: string; dono: string };
export type Aviso = { tipo: string; texto: string; quando: string };

export const REGRAS = { naoEncontrados: 10, naoReconhecidos: 5, janelaMin: 60, noiteDe: 22, noiteAte: 6 } as const;

/** Houve `n` eventos dentro de uma mesma janela de 60 minutos? Espera a lista em ordem de data. */
function concentrados(lista: EventoMobile[], n: number): boolean {
  return lista.some((e, i) => i + n <= lista.length && Date.parse(lista[i + n - 1].criado_em) - Date.parse(e.criado_em) <= REGRAS.janelaMin * 60_000);
}
const horaGoiania = (iso: string) => Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "America/Sao_Paulo" }).format(new Date(iso)));
const vezes = (n: number) => (n === 1 ? "1 vez" : `${n} vezes`);

/** Regra pura: eventos + celulares pendentes → avisos, do mais recente para o mais antigo. */
export function montarAvisos(eventos: EventoMobile[], pendentes: Pendente[]): Aviso[] {
  const ordem = [...eventos].sort((a, b) => Date.parse(a.criado_em) - Date.parse(b.criado_em));
  const avisos: Aviso[] = pendentes.map((p) => ({ tipo: "pendente", texto: `${p.nome}, de ${p.dono}, aguarda a sua aprovação.`, quando: p.criado_em }));
  const porPessoa = new Map<string, EventoMobile[]>();
  for (const e of ordem) porPessoa.set(e.analista_id ?? "", [...(porPessoa.get(e.analista_id ?? "") ?? []), e]);

  for (const lista of porPessoa.values()) {
    const quem = lista.find((e) => e.analista_nome)?.analista_nome || "Pessoa sem acesso ao Mobile";
    const por = (f: (e: EventoMobile) => boolean, tipo: string, minimo: number, texto: (n: number) => string) => {
      const l = lista.filter(f);
      if (l.length && concentrados(l, minimo)) avisos.push({ tipo, texto: texto(l.length), quando: l[l.length - 1].criado_em });
    };
    const recusa = (motivo: string) => (e: EventoMobile) => e.acao === "MOBILE_ENTRADA_RECUSADA" && e.detalhe?.motivo === motivo;
    por((e) => e.acao === "MOBILE_LIMITE_CONSULTAS", "limite", 1, (n) => `${quem} passou do limite de consultas (${vezes(n)}).`);
    por(recusa("APARELHO_DERRUBADO"), "derrubado", 1, (n) => `Um celular desconectado de ${quem} tentou entrar (${vezes(n)}).`);
    por(recusa("SEM_ACESSO"), "sem_acesso", 1, (n) => `${quem} tentou entrar sem ter acesso (${vezes(n)}).`);
    por(recusa("NAO_CONFERIDO"), "nao_reconhecido", REGRAS.naoReconhecidos, (n) => `Celular não reconhecido tentou entrar (${vezes(n)}).`);
    por((e) => e.acao === "MOBILE_CONSULTA" && e.detalhe?.encontrado === false, "nao_encontrados", REGRAS.naoEncontrados, (n) => `${quem} consultou ${n} números que não existem ou não pode ver.`);
    por((e) => e.acao === "MOBILE_ENTROU" && (horaGoiania(e.criado_em) >= REGRAS.noiteDe || horaGoiania(e.criado_em) < REGRAS.noiteAte), "noite", 1, (n) => `${quem} entrou pelo celular entre 22h e 6h (${vezes(n)}).`);
  }
  // Fase E: toda concessão do nível de análise avisa os Administradores, inclusive quem concedeu.
  for (const e of ordem.filter((x) => ["MOBILE_ANALISE_CONCEDIDA", "MOBILE_ANALISE_RENOVADA", "MOBILE_ANALISE_LIGADA"].includes(x.acao))) {
    const por = e.analista_nome || "Um Administrador";
    const texto = e.acao === "MOBILE_ANALISE_LIGADA" ? `${por} ligou a análise pelo celular.`
      : `${por} ${e.acao === "MOBILE_ANALISE_RENOVADA" ? "renovou" : "deu"} a permissão de análise pelo celular a ${String(e.detalhe?.pessoa_nome ?? "uma pessoa")}.`;
    avisos.push({ tipo: "analise", texto, quando: e.criado_em });
  }
  return avisos.sort((a, b) => Date.parse(b.quando) - Date.parse(a.quando));
}

/** Avisos dos últimos 7 dias que este Administrador ainda não marcou como vistos. */
export async function lerAvisos(adminId: string): Promise<{ avisos: Aviso[]; ate: string }> {
  const ate = new Date().toISOString();
  const { data: vistos, error: e1 } = await supabaseAdmin.from("auditoria_eventos").select("detalhe")
    .eq("modulo", "MOBILE").eq("acao", "MOBILE_AVISOS_VISTOS").eq("analista_id", adminId).order("criado_em", { ascending: false }).limit(1);
  if (e1) throw new Error(e1.message);
  const semana = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const visto = String((vistos?.[0]?.detalhe as { ate?: string } | null)?.ate ?? "");
  const desde = visto > semana ? visto : semana;
  const campos = "criado_em, acao, analista_id, analista_nome, detalhe";
  const [ev, perdidas, pend] = await Promise.all([
    supabaseAdmin.from("auditoria_eventos").select(campos).eq("modulo", "MOBILE")
      .in("acao", ["MOBILE_LIMITE_CONSULTAS", "MOBILE_ENTRADA_RECUSADA", "MOBILE_ENTROU", "MOBILE_ANALISE_CONCEDIDA", "MOBILE_ANALISE_RENOVADA", "MOBILE_ANALISE_LIGADA"]).gt("criado_em", desde).lte("criado_em", ate).order("criado_em", { ascending: false }).limit(500),
    supabaseAdmin.from("auditoria_eventos").select(campos).eq("modulo", "MOBILE").eq("acao", "MOBILE_CONSULTA")
      .eq("detalhe->>encontrado", "false").gt("criado_em", desde).lte("criado_em", ate).order("criado_em", { ascending: false }).limit(500),
    // Pendente não some ao marcar como visto: some quando for aprovado ou recusado.
    supabaseAdmin.from("mobile_aparelhos").select("nome, criado_em, usuario_id").eq("situacao", "pendente"),
  ]);
  for (const r of [ev, perdidas, pend]) if (r.error) throw new Error(r.error.message);
  const donos = [...new Set((pend.data ?? []).map((p) => p.usuario_id))];
  const { data: nomes } = donos.length ? await supabaseAdmin.from("usuarios").select("id, nome").in("id", donos) : { data: [] };
  return {
    ate,
    avisos: montarAvisos([...(ev.data ?? []), ...(perdidas.data ?? [])] as EventoMobile[],
      (pend.data ?? []).map((p) => ({ nome: p.nome, criado_em: p.criado_em, dono: nomes?.find((n) => n.id === p.usuario_id)?.nome ?? "pessoa não identificada" }))),
  };
}

const ultimoEmail = new Map<string, number>();
/**
 * Reforço por e-mail aos Administradores, no máximo um por hora para cada tipo. Sem dado pessoal nem
 * de processo. Sem RESEND_API_KEY configurada não faz nada: o aviso da Home é o canal principal.
 */
export async function avisarPorEmail(tipo: "limite" | "derrubado" | "pendente"): Promise<void> {
  if (!process.env.RESEND_API_KEY || Date.now() - (ultimoEmail.get(tipo) ?? 0) < 3_600_000) return;
  ultimoEmail.set(tipo, Date.now());
  const { data } = await supabaseAdmin.from("usuarios").select("email, perfis").eq("status", "Ativo");
  const texto = { limite: "O limite de consultas pelo celular foi ultrapassado.", derrubado: "Um celular desconectado tentou entrar.", pendente: "Um celular novo aguarda aprovação." }[tipo];
  for (const u of (data ?? []).filter((x) => (x.perfis ?? []).includes("Administrador")))
    await enviarEmail({ to: u.email, subject: "URBIS Mobile: aviso de segurança", html: `<p>${texto}</p><p>Abra o URBIS no computador e entre em MOBILE para ver os detalhes.</p>` });
}
