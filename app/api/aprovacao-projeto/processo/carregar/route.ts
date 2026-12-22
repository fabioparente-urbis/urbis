// ============================================================
// SLOT 5 — APROVAÇÃO DE PROJETO · rota PRÓPRIA do slot. CÓPIA POR LEITURA de app/api/processo/carregar/route.ts,
// 16/10/2026 (separação do Slot 5, molde da Etapa 2 em docs/URBIS_PLANO_SLOTS_3_4_PED.md — "5 programas
// independentes"). Diferença: só carrega processo do Slot 5 (slot_05).
// ============================================================
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { autenticar, verificarOwnership } from '@/lib/auth'

export async function GET(req: NextRequest) {
  const auth = await autenticar(req)
  if (auth instanceof NextResponse) return auth

  const { searchParams } = new URL(req.url)
  const codigo = searchParams.get('id')
  // Rota do Slot 5: carrega SEMPRE o processo do Slot 5.
  const tipo = 'slot_05'

  if (!codigo) {
    return NextResponse.json({ ok: false, erro: 'ID não informado' }, { status: 400 })
  }

  // Com tipo: pega o único processo daquele par (codigo, tipo).
  // Sem tipo: mantém comportamento legado — primeira ocorrência (mais antiga).
  let query = supabaseAdmin
    .from('processos')
    .select('id, dados, analista_id, tipo_processo, assunto_id, tags, lip_incompleto, lip_finalizado, laudo_campos_ocultos')
    .eq('codigo', codigo)

  if (tipo) query = query.eq('tipo_processo', tipo)

  const { data, error } = await query.limit(1).maybeSingle()

  if (error) {
    return NextResponse.json({ ok: false, erro: error.message }, { status: 500 })
  }

  if (!data) {
    return NextResponse.json({ ok: false, erro: 'Processo não encontrado' }, { status: 404 })
  }

  const ownerErr = verificarOwnership(auth, data.analista_id)
  if (ownerErr) return ownerErr

  // Sessão 4: retorna assunto_id para o ProcessoClient saber qual
  // conjunto de abas/campos do LIP carregar.
  return NextResponse.json({
    ok: true,
    data: {
      id: data.id,
      dados: data.dados,
      tipo_processo: data.tipo_processo,
      assunto_id: data.assunto_id,
      // A ficha mostra estes estados; sem eles, sumiam ao reabrir (22/12/2026).
      tags: data.tags,
      lip_incompleto: data.lip_incompleto,
      lip_finalizado: data.lip_finalizado,
      laudo_campos_ocultos: data.laudo_campos_ocultos,
    },
  })
}
