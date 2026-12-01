import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { exigirAdmin, tabelaAusente, AVISO_SEM_TABELA } from "@/lib/custos/servidor";
import { SERVICOS, hojeBR, lerValor, mesesPendentes } from "@/lib/custos/regras";

export const runtime = "nodejs";

/** GET — pagamentos, conferências, consumo de IA registrado e dados do diagnóstico. Só leitura. */
export async function GET(req: NextRequest) {
  const u = await exigirAdmin(req);
  if (u instanceof NextResponse) return u;

  const desde = new Date(Date.now() - 180 * 86400000).toISOString();
  const chamadas: any[] = [];
  let consumoFalhou = false;
  for (let i = 0; i < 20000; i += 1000) {
    const { data, error } = await supabaseAdmin
      .from("urbis_api_calls")
      .select("criado_em,status,custo_estimado_usd,motivo_erro")
      .gte("criado_em", desde)
      .order("criado_em", { ascending: false })
      .range(i, i + 999);
    if (error) { consumoFalhou = true; break; }
    chamadas.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }

  const [pag, conf, aportes] = await Promise.all([
    supabaseAdmin.from("custos_pagamentos").select("*").order("data_pagamento", { ascending: false }).limit(1000),
    supabaseAdmin.from("custos_conferencias").select("mes,houve_pagamento,respondido_em").order("mes", { ascending: false }),
    supabaseAdmin.from("urbis_aportes").select("id,data_hora,valor_reais,observacao").order("data_hora", { ascending: false }),
  ]);
  const semTabela = tabelaAusente(pag.error) || tabelaAusente(conf.error);
  const falha = [pag.error, conf.error, aportes.error].find((e) => e && !tabelaAusente(e));
  if (falha) {
    console.error("[admin/custos GET]", falha.message);
    return NextResponse.json({ ok: false, erro: "Falha ao consultar os custos." }, { status: 500 });
  }

  const pagamentos = [
    ...(pag.data ?? []).map((p: any) => ({
      id: p.id, servico: p.servico, descricao: p.descricao, data: p.data_pagamento,
      valor: Number(p.valor), moeda: p.moeda, valorBrl: p.valor_brl == null ? null : Number(p.valor_brl), apagavel: true,
    })),
    // Recargas do Gemini lançadas na Rastreabilidade: só leitura aqui.
    ...(aportes.data ?? []).map((a: any) => ({
      id: a.id, servico: "gemini", descricao: a.observacao || "Recarga do Gemini", data: hojeBR(new Date(a.data_hora)),
      valor: Number(a.valor_reais), moeda: "BRL", valorBrl: null, apagavel: false,
    })),
  ].sort((a, b) => b.data.localeCompare(a.data));

  const consumo: Record<string, { chamadas: number; erros: number; usd: number }> = {};
  let ultimoSemSaldo: string | null = null;
  for (const c of chamadas) {
    const mes = hojeBR(new Date(c.criado_em)).slice(0, 7);
    const m = (consumo[mes] ??= { chamadas: 0, erros: 0, usd: 0 });
    m.chamadas++;
    if (c.status === "erro") m.erros++;
    m.usd += Number(c.custo_estimado_usd ?? 0);
    if (!ultimoSemSaldo && c.status === "erro" && /RESOURCE_EXHAUSTED|\b429\b/i.test(c.motivo_erro ?? "")) ultimoSemSaldo = c.criado_em;
  }

  return NextResponse.json({
    ok: true,
    aviso: semTabela ? AVISO_SEM_TABELA : consumoFalhou ? "Não consegui ler o consumo de IA — os números dele estão incompletos." : null,
    semTabela,
    hoje: hojeBR(),
    pagamentos,
    conferencias: conf.data ?? [],
    pendentes: semTabela ? [] : mesesPendentes((conf.data ?? []).map((c: any) => c.mes)),
    consumo,
    ultimoSemSaldo,
  });
}

/** POST — registra um pagamento. */
export async function POST(req: NextRequest) {
  const u = await exigirAdmin(req);
  if (u instanceof NextResponse) return u;
  const b = await req.json().catch(() => null);
  const servico = String(b?.servico ?? "");
  const descricao = String(b?.descricao ?? "").trim().slice(0, 300);
  const data = String(b?.data ?? "");
  const moeda = b?.moeda === "USD" ? "USD" : b?.moeda === "BRL" ? "BRL" : null;
  const valor = lerValor(b?.valor);
  const valorBrl = moeda === "USD" && String(b?.valorBrl ?? "").trim() ? lerValor(b.valorBrl) : null;
  const recusa = (erro: string) => NextResponse.json({ ok: false, erro }, { status: 400 });
  if (!SERVICOS.some((s) => s.id === servico)) return recusa("Escolha o serviço.");
  if (!descricao) return recusa("Diga o que foi o pagamento.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || Number.isNaN(Date.parse(data))) return recusa("Informe a data.");
  if (data > hojeBR()) return recusa("A data do pagamento não pode ser no futuro.");
  if (!moeda || valor === null) return recusa("Informe o valor e a moeda.");
  if (moeda === "USD" && String(b?.valorBrl ?? "").trim() && valorBrl === null) return recusa("Valor em reais inválido.");

  const { error } = await supabaseAdmin.from("custos_pagamentos").insert({
    servico, descricao, data_pagamento: data, valor, moeda, valor_brl: valorBrl, usuario_id: u.id,
  });
  if (error) {
    console.error("[admin/custos POST]", error.message);
    return NextResponse.json({ ok: false, erro: tabelaAusente(error) ? AVISO_SEM_TABELA : "Não foi possível gravar o pagamento." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

/** DELETE ?id= — apaga um lançamento errado (só os desta tela). */
export async function DELETE(req: NextRequest) {
  const u = await exigirAdmin(req);
  if (u instanceof NextResponse) return u;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ ok: false, erro: "Lançamento inválido." }, { status: 400 });
  const { error } = await supabaseAdmin.from("custos_pagamentos").delete().eq("id", id);
  if (error) return NextResponse.json({ ok: false, erro: "Não foi possível apagar." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
