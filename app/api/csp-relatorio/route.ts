import { NextRequest, NextResponse } from "next/server";

/**
 * Recebe os relatos da política de conteúdo em modo só aviso (next.config.ts, Fase S 17/12/2026).
 *
 * EXCEÇÃO PÚBLICA DE PROPÓSITO: o navegador manda o relato sem login, então esta rota não pode
 * exigir sessão. Para não virar porta: não lê nem grava no banco, não devolve nada, aceita no
 * máximo 8 KB e só escreve uma linha curta no log do servidor.
 */
const MAX_BYTES = 8 * 1024;

export async function POST(req: NextRequest) {
  try {
    const texto = (await req.text()).slice(0, MAX_BYTES);
    const corpo = JSON.parse(texto);
    const r = corpo?.["csp-report"] ?? corpo?.[0]?.body ?? corpo;
    const diretiva = String(r?.["violated-directive"] ?? r?.effectiveDirective ?? "?").slice(0, 80);
    const bloqueado = String(r?.["blocked-uri"] ?? r?.blockedURL ?? "?").slice(0, 200);
    const pagina = String(r?.["document-uri"] ?? r?.documentURL ?? "?").replace(/\?.*$/, "").slice(0, 200);
    console.warn(`[csp-aviso] ${diretiva} bloquearia ${bloqueado} em ${pagina}`);
  } catch {
    /* relato malformado: ignora */
  }
  return new NextResponse(null, { status: 204 });
}
