import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

/**
 * Limite de tentativas de login — Fase S (17/12/2026).
 *
 * REGRA
 * - 5 senhas erradas em 15 min para o mesmo e-mail A PARTIR DO MESMO IP bloqueiam essa dupla
 *   por 15 min. Por dupla, e não só por e-mail, para que alguém em outra rede não consiga trancar
 *   o analista de fora digitando o e-mail dele.
 * - 20 senhas erradas em 15 min de um mesmo IP, somando qualquer e-mail, bloqueiam o IP por
 *   15 min (quem testa várias contas).
 * - Acertar a senha apaga os erros daquele e-mail naquele IP.
 *
 * NUNCA TRANCA POR DEFEITO: se a tabela não existir ou o banco falhar, o login segue como antes.
 * A prioridade é o URBIS no computador (CLAUDE.md, regra do Mobile).
 */
export const JANELA_MIN = 15;
export const LIMITE_EMAIL_IP = 5;
export const LIMITE_IP = 20;

export function ipDaRequisicao(req: NextRequest): string | null {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || null;
}

export function hashEmail(email: string): string {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}

function desde(): string {
  return new Date(Date.now() - JANELA_MIN * 60_000).toISOString();
}

/** Devolve a hora (ISO) em que o bloqueio acaba, ou null se pode tentar. */
export async function bloqueioAtivo(emailHash: string, ip: string | null): Promise<string | null> {
  try {
    const porDupla = supabaseAdmin
      .from("login_tentativas")
      .select("criado_em")
      .eq("email_hash", emailHash)
      .gte("criado_em", desde())
      .order("criado_em", { ascending: true });
    const { data: dupla, error: e1 } = ip ? await porDupla.eq("ip", ip) : await porDupla.is("ip", null);
    if (e1) return null;
    if ((dupla?.length ?? 0) >= LIMITE_EMAIL_IP) {
      const base = dupla![dupla!.length - LIMITE_EMAIL_IP].criado_em;
      return new Date(new Date(base).getTime() + JANELA_MIN * 60_000).toISOString();
    }
    if (ip) {
      const { data: doIp, error: e2 } = await supabaseAdmin
        .from("login_tentativas")
        .select("criado_em")
        .eq("ip", ip)
        .gte("criado_em", desde())
        .order("criado_em", { ascending: true });
      if (e2) return null;
      if ((doIp?.length ?? 0) >= LIMITE_IP) {
        const base = doIp![doIp!.length - LIMITE_IP].criado_em;
        return new Date(new Date(base).getTime() + JANELA_MIN * 60_000).toISOString();
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function registrarErro(emailHash: string, ip: string | null): Promise<void> {
  try {
    await supabaseAdmin.from("login_tentativas").insert({ email_hash: emailHash, ip });
    // Faxina: nada passa de 1 dia guardado.
    await supabaseAdmin
      .from("login_tentativas")
      .delete()
      .lt("criado_em", new Date(Date.now() - 24 * 3600_000).toISOString());
  } catch {
    /* sem tabela ou banco fora: não registra, não trava */
  }
}

export async function limparErros(emailHash: string, ip: string | null): Promise<void> {
  try {
    const q = supabaseAdmin.from("login_tentativas").delete().eq("email_hash", emailHash);
    await (ip ? q.eq("ip", ip) : q.is("ip", null));
  } catch {
    /* idem */
  }
}

export function horaBR(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
}
