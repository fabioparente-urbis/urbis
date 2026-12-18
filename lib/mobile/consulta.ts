import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { gerenciaDoPerfil, isPerfilIrrestrito } from "@/lib/perfis";
import { descontarCampoFantasmaSlot5, diasDesdeFinalizacao, situacaoGeral, situacaoMac, type ResumoCamposLip, type TagProcesso, type UltimaPassadaMac } from "@/lib/bdi/situacao";

/**
 * URBIS Mobile, Fase 2 (18/12/2026) — consulta de UM processo, por número exato. Só leitura.
 *
 * Situação e visibilidade são as da Pilha do computador (app/api/processos/route.ts): mesmas fontes,
 * mesmas funções de lib/bdi/situacao.ts. `scripts/conferir_mobile_x_pilha.mts` compara as duas em
 * todos os processos; se a regra da Pilha mudar, rode-o.
 *
 * CAMPOS PROIBIDOS: CPF, endereço, IPTU e o `dados` inteiro nunca são devolvidos. O nome do
 * requerente só sai por `nomeDoRequerente()`, num pedido próprio e registrado.
 */
export type PessoaMobile = { id: string; perfis: string[]; gerencia: string | null };

export type Resumo = {
  numero: string;
  assunto: string;
  situacao: string;
  analista: string;
  tempo: { dias: number; rotulo: string } | null;
  ultimoDocumento: { tipo: string; numero: string | null; data: string | null } | null;
};

/**
 * Só os dígitos do que foi digitado, ou null. A busca compara DÍGITOS, todos e na ordem, e ignora a
 * pontuação e as letras do cadastro. Não supõe formato: serve a assunto novo (PED) e a SEI que mude.
 */
export function digitosDe(digitado: unknown): string | null {
  if (typeof digitado !== "string" || !/^[\d.,\-\/\s]{3,40}$/.test(digitado)) return null;
  const d = digitado.replace(/\D/g, "");
  return d.length >= 3 && d.length <= 25 ? d : null;
}

/** Ids de analista cujos processos a pessoa vê. Null = vê todos. Regra da Pilha. */
async function analistasVisiveis(p: PessoaMobile): Promise<string[] | null> {
  if (isPerfilIrrestrito(p.perfis)) return null;
  const gerencia = gerenciaDoPerfil(p.perfis) ?? p.gerencia;
  if (p.perfis.some((x) => x?.startsWith("Gerência ")) && gerencia) {
    const { data, error } = await supabaseAdmin.from("usuarios").select("id").eq("gerencia", gerencia);
    if (error) throw new Error(error.message);
    return data.map((u) => u.id);
  }
  return [p.id];
}

type Linha = { id: string; codigo: string; tipo_processo: string | null; criado_em: string; tags: unknown; lip_incompleto: boolean | null; pag: unknown; assuntos: unknown; analista_id: string | null };

export type Ambiguo = { opcoes: { numero: string; assunto: string }[] };

/** O assunto vem SEMPRE do cadastro do processo, nunca do formato do número (decisão do Fábio, 18/12/2026). */
function nomeDoAssunto(l: Linha): string {
  const a = (Array.isArray(l.assuntos) ? l.assuntos[0] : l.assuntos) as { nome?: string } | null;
  return a?.nome ?? "Assunto não informado";
}

/**
 * Processo exato que a pessoa pode ver. `exato`: o número veio escrito pelo próprio URBIS (resumo ou
 * lista de opções), então vale a igualdade completa. Se os dígitos servem a mais de um, devolve as opções.
 */
async function localizar(p: PessoaMobile, digitado: unknown, exato: boolean): Promise<Linha | Ambiguo | null> {
  const digitos = digitosDe(digitado);
  if (!digitos) return null;
  const visiveis = await analistasVisiveis(p);
  if (visiveis && !visiveis.length) return null;
  let q = supabaseAdmin
    .from("processos")
    .select("id, codigo, tipo_processo, criado_em, tags, lip_incompleto, analista_id, pag:dados->pag, assuntos(nome)")
    .is("excluido_em", null);
  // A expressão só recebe dígitos (conferidos acima): não há como injetar nada nela.
  q = exato ? q.eq("codigo", String(digitado)) : q.filter("codigo", "match", `^[^0-9]*${digitos.split("").join("[^0-9]*")}[^0-9]*$`);
  if (visiveis) q = q.in("analista_id", visiveis);
  const { data, error } = await q.limit(5);
  if (error) throw new Error(error.message);
  const linhas = data as unknown as Linha[];
  return linhas.length > 1 ? { opcoes: linhas.map((l) => ({ numero: l.codigo, assunto: nomeDoAssunto(l) })) } : linhas[0] ?? null;
}

const DOCUMENTO: Record<string, string> = { despacho: "Despacho", interno: "Despacho interno", indeferimento: "Parecer de indeferimento", arquivamento: "Parecer de arquivamento", laudo: "Laudo" };

/** O MDP guarda a data como texto, dd/mm/aaaa ou aaaa-mm-dd. */
function dataIso(t: string | null): string | null {
  const br = t?.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return t?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? null;
}
const diasDesde = (iso: string | null | undefined): number | null => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? Math.max(0, Math.floor((Date.now() - t) / 86_400_000)) : null;
};

export async function consultar(p: PessoaMobile, digitado: unknown, exato = false): Promise<Resumo | Ambiguo | null> {
  const proc = await localizar(p, digitado, exato);
  if (!proc || "opcoes" in proc) return proc;
  const cod = proc.codigo;
  const [campos, analises, retorno, docs, analista] = await Promise.all([
    supabaseAdmin.from("vw_bdi_campos_criticos").select("campos_vazios, campos_em_x, campos_totais").eq("codigo", cod).limit(1),
    supabaseAdmin.from("analises_mac").select("numero_analise, status, numero_despacho, numero_parecer, mac_carregado, criado_em").eq("processo_codigo", cod).is("excluido_em", null),
    supabaseAdmin.from("vw_bdi_aguardando_retorno").select("dias_aguardando_retorno").eq("processo_codigo", cod).eq("situacao", "ainda aguardando"),
    supabaseAdmin.from("mdp_registros").select("tipo, numero, data_despacho, criado_em").eq("processo_codigo", cod),
    supabaseAdmin.from("usuarios").select("nome").eq("id", proc.analista_id ?? "00000000-0000-0000-0000-000000000000").maybeSingle(),
  ]);
  // Falha de leitura nunca vira situação inventada.
  for (const r of [campos, analises, retorno, docs, analista]) if (r.error) throw new Error(r.error.message);

  const c = campos.data![0];
  const resumoCampos: ResumoCamposLip | null = c
    ? { campos_vazios: Number(c.campos_vazios) || 0, campos_em_x: Number(c.campos_em_x) || 0, campos_totais: Number(c.campos_totais) || 0 }
    : null;
  // Análise sem MAC carregado nem documento é casca vazia e não conta (mesma regra da Pilha).
  const atual = (analises.data ?? [])
    .filter((a) => a.mac_carregado === true || a.numero_despacho || a.numero_parecer)
    .sort((a, b) => Number(b.numero_analise) - Number(a.numero_analise))[0];
  const passada: UltimaPassadaMac = atual
    ? { numero_analise: Number(atual.numero_analise) || 0, status: atual.status, numero_despacho: atual.numero_despacho ?? null, numero_parecer: atual.numero_parecer ?? null }
    : null;
  const tags = (Array.isArray(proc.tags) ? proc.tags.filter((t) => t && typeof t === "object") : []) as TagProcesso[];
  const situacao = situacaoGeral(descontarCampoFantasmaSlot5(resumoCampos, proc.tipo_processo, { pag: proc.pag }), passada, tags, proc.lip_incompleto === true).classe;

  // Só conta dias a partir de um fato gravado; sem ele, não mostra nada.
  let dias: number | null, rotulo: string;
  if (situacao === "Aguardando retorno do interessado") {
    const lista = (retorno.data ?? []).map((r) => Number(r.dias_aguardando_retorno)).filter(Number.isFinite);
    dias = lista.length ? Math.floor(Math.max(...lista)) : null; rotulo = "Aguardando há";
  } else if (situacao === "Encerrado" || situacao === "Arquivado/indeferido") {
    dias = diasDesdeFinalizacao(situacaoMac(passada, tags), tags); rotulo = situacao === "Encerrado" ? "Encerrado há" : "Arquivado/indeferido há";
  } else if (situacao === "MAC em análise") {
    dias = diasDesde(atual?.criado_em); rotulo = "Em análise há";
  } else {
    dias = diasDesde(proc.criado_em); rotulo = "Cadastrado há";
  }

  const doc = (docs.data ?? [])
    .map((d) => ({ ...d, iso: dataIso(d.data_despacho) }))
    .sort((a, b) => (b.iso ?? "").localeCompare(a.iso ?? "") || String(b.criado_em).localeCompare(String(a.criado_em)))[0];
  return {
    numero: cod,
    assunto: nomeDoAssunto(proc),
    situacao,
    analista: analista.data?.nome ?? "Não atribuído",
    tempo: dias === null ? null : { dias, rotulo },
    ultimoDocumento: doc ? { tipo: DOCUMENTO[doc.tipo] ?? "Documento", numero: doc.numero || null, data: doc.iso } : null,
  };
}

/** Nome do requerente, em pedido separado. Se alguém digitou CPF/CNPJ junto do nome, o número é cortado. */
export async function nomeDoRequerente(p: PessoaMobile, digitado: unknown): Promise<{ numero: string; nome: string | null } | null> {
  const proc = await localizar(p, digitado, true);
  if (!proc || "opcoes" in proc) return null;
  const { data, error } = await supabaseAdmin.from("processos").select("prop:dados->proprietario").eq("id", proc.id).maybeSingle();
  if (error) throw new Error(error.message);
  const bruto = (data?.prop as { valor?: unknown } | null)?.valor;
  return { numero: proc.codigo, nome: typeof bruto === "string" ? limparNome(bruto) : null };
}

export function limparNome(t: string): string | null {
  const limpo = t
    .replace(/\(?\b(?:cpf|cnpj|rg)\b\s*(?:n[ºo°.]*)?\s*[:\-–]?\s*\)?/gi, " ")
    .replace(/\d[\d.\-\/\s]{4,}\d/g, " ")
    .replace(/\(\s*\)/g, " ").replace(/\s+/g, " ").replace(/^[\s,;:\-–]+|[\s,;:\-–]+$/g, "");
  return limpo && limpo.toUpperCase() !== "X" ? limpo.slice(0, 160) : null;
}
