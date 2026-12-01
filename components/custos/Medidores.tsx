"use client";
import { useCallback, useEffect, useState } from "react";
import { nivelUso, tamanho, type Medidor } from "@/lib/custos/medidas";

const COR = { alerta: "#DC2626", atencao: "#CA8A04", ok: "#059669" };

/** Barras de uso do Supabase e do R2 contra o limite grátis. */
export default function Medidores() {
  const [d, setD] = useState<{ medidoEm: string; medidores: Medidor[] } | null>(null);
  const [erro, setErro] = useState("");
  const [medindo, setMedindo] = useState(false);

  const medir = useCallback(async (agora: boolean) => {
    setMedindo(true);
    try {
      const r = await fetch(`/api/admin/custos/monitor${agora ? "?agora=1" : ""}`, { credentials: "include" });
      const j = await r.json();
      if (!j.ok) { setErro(j.erro || "Falha ao medir."); return; }
      setErro(""); setD(j);
    } catch { setErro("Sem resposta do servidor."); }
    finally { setMedindo(false); }
  }, []);
  useEffect(() => { void medir(false); }, [medir]);

  return (
    <section className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <div className="flex items-center gap-3 mb-3">
        <h2 className="font-bold">Monitoramento de espaço</h2>
        <span className="text-xs text-[var(--text-muted)]">{d ? `medido em ${new Date(d.medidoEm).toLocaleString("pt-BR")}` : medindo ? "medindo…" : ""}</span>
        <button onClick={() => medir(true)} disabled={medindo} className="ml-auto rounded-lg border border-[var(--border)] px-3 py-1 text-xs font-bold disabled:opacity-50">
          {medindo ? "Medindo…" : "Medir agora"}
        </button>
      </div>
      {erro && <p className="text-sm text-[#B91C1C]">{erro}</p>}
      <div className="flex flex-col gap-3">
        {d?.medidores.map((m) => {
          const nivel = m.usado === null ? null : nivelUso(m.usado, m.limite);
          const pct = m.usado === null ? 0 : Math.min(100, (m.usado / m.limite) * 100);
          return (
            <div key={m.id}>
              <div className="flex justify-between text-sm">
                <span className="font-semibold">{m.nome}</span>
                {m.usado === null
                  ? <span className="text-[#854D0E]">sem medida</span>
                  : <span style={{ color: COR[nivel!] }} className="font-bold">{tamanho(m.usado)} de {tamanho(m.limite)} grátis ({pct.toFixed(0)}%)</span>}
              </div>
              <div className="h-2 rounded-full bg-[var(--bg-secondary)] overflow-hidden mt-1">
                {nivel && <div className="h-full rounded-full" style={{ width: `${Math.max(pct, 1)}%`, background: COR[nivel] }} />}
              </div>
              {(m.erro || m.detalhe) && <p className="text-xs text-[var(--text-muted)] mt-1">{m.erro ?? m.detalhe}</p>}
              {nivel && nivel !== "ok" && <p className="text-xs mt-1" style={{ color: COR[nivel] }}>⚠️ Perto do limite grátis. Passando dele, pode ser preciso pagar plano.</p>}
            </div>
          );
        })}
      </div>
    </section>
  );
}
