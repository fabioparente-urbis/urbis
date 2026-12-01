"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import FormPagamento from "./FormPagamento";
import { hojeBR, nomeMes } from "@/lib/custos/regras";

const ADIADO = "urbis_custos_adiado";

/**
 * Pergunta do dia 30 (Fábio, 01/12/2026): "houve pagamentos? quando e o que foi?". Só o
 * Administrador recebe. Aparece ao abrir o URBIS no computador, a partir do dia 30, até ser
 * respondida; "Perguntar amanhã" esconde só até o fim do dia.
 */
export default function PerguntaMensal() {
  const pathname = usePathname();
  const consultado = useRef(false);
  const [mes, setMes] = useState<string | null>(null);
  const [informando, setInformando] = useState(false);
  const [lancados, setLancados] = useState(0);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function consultar() {
    try {
      const r = await fetch("/api/admin/custos/conferencia", { credentials: "include" });
      if (r.status === 401) return; // ainda sem login: tenta de novo na próxima tela
      consultado.current = true;
      const j = await r.json();
      setMes(j.ok ? (j.pendentes?.[0] ?? null) : null);
    } catch { /* sem rede: tenta na próxima tela */ }
  }

  useEffect(() => {
    if (consultado.current || pathname === "/login" || pathname.startsWith("/m/")) return;
    let adiado: string | null = null;
    try { adiado = localStorage.getItem(ADIADO); } catch {}
    if (adiado === hojeBR()) return;
    void consultar();
  }, [pathname]);

  async function responder(houve: boolean) {
    setEnviando(true); setErro("");
    try {
      const r = await fetch("/api/admin/custos/conferencia", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mes, houve }),
      });
      const j = await r.json();
      if (!j.ok) { setErro(j.erro || "Falha ao gravar."); return; }
      setInformando(false); setLancados(0);
      await consultar();
    } catch { setErro("Sem resposta do servidor."); }
    finally { setEnviando(false); }
  }

  function adiar() {
    try { localStorage.setItem(ADIADO, hojeBR()); } catch {}
    setMes(null);
  }

  if (!mes || pathname === "/login" || pathname.startsWith("/m/")) return null;
  const botao = "rounded-lg border px-4 py-2 text-sm font-bold disabled:opacity-50";
  return (
    <div className="fixed inset-0 z-[10000] hidden md:flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-6 shadow-2xl">
        <h2 className="text-lg font-bold text-[var(--text-primary)]">💰 Custos do URBIS — {nomeMes(mes)}</h2>
        <p className="mt-1 mb-4 text-sm text-[var(--text-secondary)]">
          Houve pagamentos neste mês? Se houve, informe quando e o que foi.
        </p>
        {!informando ? (
          <div className="flex flex-wrap gap-2">
            <button disabled={enviando} onClick={() => setInformando(true)} className={`${botao} border-[#059669] bg-[#059669] text-white`}>Sim, houve</button>
            <button disabled={enviando} onClick={() => responder(false)} className={`${botao} border-[var(--border-strong)] text-[var(--text-primary)]`}>Não houve</button>
            <button disabled={enviando} onClick={adiar} className={`${botao} border-transparent text-[var(--text-muted)] ml-auto`}>Perguntar amanhã</button>
          </div>
        ) : (
          <>
            <FormPagamento onSalvo={() => setLancados((n) => n + 1)} />
            <div className="mt-4 flex items-center gap-2 border-t border-[var(--border)] pt-4">
              <span className="text-sm text-[var(--text-secondary)]">{lancados} lançado(s) agora</span>
              <button disabled={enviando} onClick={() => responder(true)} className={`${botao} ml-auto border-[#059669] text-[#059669]`}>Concluir o mês</button>
              <button disabled={enviando} onClick={adiar} className={`${botao} border-transparent text-[var(--text-muted)]`}>Perguntar amanhã</button>
            </div>
            <p className="mt-2 text-xs text-[var(--text-muted)]">Se os pagamentos já estavam lançados, é só concluir.</p>
          </>
        )}
        {erro && <p className="mt-3 text-sm text-[#B91C1C]">{erro}</p>}
      </div>
    </div>
  );
}
