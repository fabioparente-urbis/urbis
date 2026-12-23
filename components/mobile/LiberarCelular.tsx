"use client";
// "Liberar para análise no celular" (URBIS Mobile, Fase E, etapa E2, 23/12/2026). Só aparece para o
// analista dono do processo (ou Administrador) quando o dono tem o nível "Consulta e análise"; para
// todos os outros não ocupa espaço nem muda nada na tela. Rota própria do Slot 5.
import { useCallback, useEffect, useState } from "react";

type Alteracao = { id: string; itemTexto: string; campo: "status" | "obs"; antes: string | null; depois: string | null; quem: string; em: string };
type Situacao = {
  disponivel: boolean; alteracoes?: Alteracao[]; analistaNome?: string; analise?: { id: string; numero: number } | null;
  motivos?: string[]; liberacao?: { venceEm: string; numeroAnalise: number } | null;
};
const ROTULO: Record<string, string> = { conforme: "Conforme", nao_conforme: "Não conforme", nao_aplica: "Não se aplica" };
const valorLegivel = (m: Alteracao, v: string | null) => (m.campo === "status" ? (v ? ROTULO[v] ?? v : "sem marca") : v ? `"${v.length > 60 ? v.slice(0, 60) + "…" : v}"` : "sem observação");
const hora = (d: string) => new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const dia = (d: string) => new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

export default function LiberarCelular({ codigo, rota }: { codigo: string; rota: string }) {
  const [s, setS] = useState<Situacao | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [desfeitas, setDesfeitas] = useState(0);
  const carregar = useCallback(async () => {
    const j = await fetch(`${rota}?codigo=${encodeURIComponent(codigo)}`, { cache: "no-store" }).then((r) => r.json()).catch(() => null);
    setS(j?.ok ? j : null);
  }, [codigo, rota]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
  useEffect(() => { carregar(); }, [carregar]);
  const alteracoes = s?.alteracoes ?? [];
  if (!s?.disponivel && !alteracoes.length && !desfeitas) return null;

  async function desfazer(lista: Alteracao[]) {
    if (!confirm(lista.length === 1 ? "Desfazer esta mudança feita pelo celular?" : `Desfazer as ${lista.length} mudanças feitas pelo celular?`)) return;
    setOcupado(true); setErro("");
    let falhas = 0, feitas = 0;
    // Da mais nova para a mais antiga: várias mudanças no mesmo item voltam em ordem.
    for (const m of lista) {
      const j = await fetch(rota, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codigo, acao: "desfazer", alteracaoId: m.id }) })
        .then((r) => r.json()).catch(() => ({}));
      if (j.ok) feitas++; else falhas++;
    }
    setDesfeitas((n) => n + feitas);
    if (falhas) setErro(`${falhas} não foram desfeitas: o item mudou depois (no computador ou no celular) ou a análise já tem documento.`);
    await carregar();
    setOcupado(false);
  }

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
  const listaAlteracoes = (alteracoes.length > 0 || desfeitas > 0) && (
    <details className="text-xs">
      <summary className="cursor-pointer font-semibold text-[var(--text-primary)]">📱 Ver o que veio do celular ({alteracoes.length})</summary>
      <ul className="mt-1 space-y-1">
        {alteracoes.map((m) => (
          <li key={m.id} className="text-[10px] leading-snug text-[var(--text-secondary)]">
            <span className="text-[var(--text-primary)]">{m.itemTexto}</span>: {m.campo === "obs" ? "observação " : ""}{valorLegivel(m, m.antes)} → {valorLegivel(m, m.depois)}
            <span className="text-[var(--text-muted)]"> · {m.quem}, {hora(m.em)}</span>
            <button type="button" disabled={ocupado} onClick={() => desfazer([m])} className="ml-1 underline disabled:opacity-50">Desfazer</button>
          </li>
        ))}
      </ul>
      {alteracoes.length > 1 && (
        <button type="button" disabled={ocupado} onClick={() => desfazer(alteracoes)}
          className="mt-1 w-full px-2 py-1 rounded border border-[var(--border)] text-[var(--text-secondary)] disabled:opacity-50">Desfazer tudo o que veio do celular</button>
      )}
      {desfeitas > 0 && (
        <button type="button" onClick={() => location.reload()} className="mt-1 w-full px-2 py-1 rounded border border-[var(--border)] text-[var(--text-primary)]">
          {desfeitas} desfeita(s). Recarregar a página para ver
        </button>
      )}
    </details>
  );
  if (!s?.disponivel) return <div className="space-y-1">{listaAlteracoes}{erro && <p role="alert" className="text-[10px] text-[var(--error)]">{erro}</p>}</div>;

  return (
    <div className="space-y-1">
      {s.liberacao ? (
        <>
          <p className="text-xs font-semibold text-[var(--text-primary)]">📱 No celular: análise {s.liberacao.numeroAnalise}, até {dia(s.liberacao.venceEm)}</p>
          <button type="button" disabled={ocupado} onClick={() => enviar("retirar")}
            className={`${base} bg-[var(--bg-secondary)] border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--bg-card-hover)]`}>
            Retirar do celular
          </button>
          <p className="text-[10px] text-[var(--text-muted)] leading-snug">Marcações feitas no celular aparecem aqui ao recarregar a página. Se você mudar o mesmo item, vale a sua.</p>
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
      {listaAlteracoes}
      {erro && <p role="alert" className="text-[10px] text-[var(--error)]">{erro}</p>}
    </div>
  );
}
