"use client";
// "Liberar para análise no celular" (URBIS Mobile, Fase E, etapa E2, 23/12/2026). Só aparece para o
// analista dono do processo (ou Administrador) quando o dono tem o nível "Consulta e análise"; para
// todos os outros não ocupa espaço nem muda nada na tela. Rota própria do Slot 5.
import { useCallback, useEffect, useState } from "react";

type Situacao = {
  disponivel: boolean; analistaNome?: string; analise?: { id: string; numero: number } | null;
  motivos?: string[]; liberacao?: { venceEm: string; numeroAnalise: number } | null;
};
const dia = (d: string) => new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

export default function LiberarCelular({ codigo, rota }: { codigo: string; rota: string }) {
  const [s, setS] = useState<Situacao | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const carregar = useCallback(async () => {
    const j = await fetch(`${rota}?codigo=${encodeURIComponent(codigo)}`, { cache: "no-store" }).then((r) => r.json()).catch(() => null);
    setS(j?.ok ? j : null);
  }, [codigo, rota]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
  useEffect(() => { carregar(); }, [carregar]);
  if (!s?.disponivel) return null;

  async function enviar(acao: "liberar" | "retirar") {
    const texto = acao === "liberar"
      ? `Liberar a análise ${s!.analise?.numero} para ${s!.analistaNome} marcar pelo celular, por 7 dias?\n\nO celular só marca itens e escreve observações. Emitir, usar número e apagar continuam só no computador.`
      : "Retirar do celular? Ele perde o acesso a esta análise na hora.";
    if (!confirm(texto)) return;
    setOcupado(true); setErro("");
    const j = await fetch(rota, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codigo, acao }) })
      .then((r) => r.json()).catch(() => ({}));
    if (!j.ok) setErro("Não foi possível concluir. Recarregue a página e tente de novo.");
    await carregar();
    setOcupado(false);
  }

  const base = "w-full px-3 py-2 rounded-lg text-sm font-medium border transition-colors disabled:opacity-50";
  return (
    <div className="space-y-1">
      {s.liberacao ? (
        <>
          <p className="text-xs font-semibold text-[var(--text-primary)]">📱 No celular: análise {s.liberacao.numeroAnalise}, até {dia(s.liberacao.venceEm)}</p>
          <button type="button" disabled={ocupado} onClick={() => enviar("retirar")}
            className={`${base} bg-[var(--bg-secondary)] border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--bg-card-hover)]`}>
            Retirar do celular
          </button>
        </>
      ) : (
        <>
          <button type="button" disabled={ocupado || !!s.motivos?.length} onClick={() => enviar("liberar")}
            className={`${base} bg-[var(--bg-secondary)] border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)]`}>
            📱 Liberar para análise no celular
          </button>
          {s.motivos?.map((m) => <p key={m} className="text-[10px] text-[var(--text-muted)] leading-snug">{m}</p>)}
        </>
      )}
      {erro && <p role="alert" className="text-[10px] text-[var(--error)]">{erro}</p>}
    </div>
  );
}
