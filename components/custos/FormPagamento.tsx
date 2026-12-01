"use client";
import { useState } from "react";
import { SERVICOS, hojeBR } from "@/lib/custos/regras";

const CAMPO = "w-full rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-sm text-[var(--text-primary)]";

/** "Quando, quanto e o que foi" — usado na tela de Custos e na pergunta do dia 30. */
export default function FormPagamento({ onSalvo }: { onSalvo: () => void }) {
  const vazio = { servico: "", descricao: "", data: hojeBR(), valor: "", moeda: "BRL", valorBrl: "" };
  const [f, setF] = useState(vazio);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const mudar = (k: keyof typeof vazio) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true); setMsg(null);
    try {
      const r = await fetch("/api/admin/custos", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f),
      });
      const j = await r.json();
      if (!j.ok) { setMsg({ ok: false, texto: j.erro || "Falha ao gravar." }); return; }
      setF(vazio); setMsg({ ok: true, texto: "✅ Pagamento registrado." }); onSalvo();
    } catch { setMsg({ ok: false, texto: "Sem resposta do servidor. Nada foi gravado." }); }
    finally { setSalvando(false); }
  }

  const rotulo = "flex flex-col gap-1 text-xs font-semibold text-[var(--text-secondary)]";
  return (
    <form onSubmit={salvar} className="grid grid-cols-2 gap-3">
      <label className={rotulo}>Serviço
        <select className={CAMPO} value={f.servico} onChange={(e) => setF((x) => ({ ...x, servico: e.target.value, moeda: ["gemini", "outro"].includes(e.target.value) ? "BRL" : "USD" }))}>
          <option value="">Escolha…</option>
          {SERVICOS.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
        </select>
      </label>
      <label className={rotulo}>Quando foi
        <input type="date" className={CAMPO} value={f.data} max={hojeBR()} onChange={mudar("data")} />
      </label>
      <label className={rotulo}>Valor
        <input inputMode="decimal" placeholder="0,00" className={CAMPO} value={f.valor} onChange={mudar("valor")} />
      </label>
      <label className={rotulo}>Moeda
        <select className={CAMPO} value={f.moeda} onChange={mudar("moeda")}>
          <option value="BRL">Real (R$)</option><option value="USD">Dólar (US$)</option>
        </select>
      </label>
      {f.moeda === "USD" && (
        <label className={`${rotulo} col-span-2`}>Quanto veio no cartão em reais, com IOF (opcional)
          <input inputMode="decimal" placeholder="0,00" className={CAMPO} value={f.valorBrl} onChange={mudar("valorBrl")} />
        </label>
      )}
      <label className={`${rotulo} col-span-2`}>O que foi
        <input maxLength={300} placeholder="Ex.: mensalidade, recarga de crédito" className={CAMPO} value={f.descricao} onChange={mudar("descricao")} />
      </label>
      {f.servico === "gemini" && (
        <p className="col-span-2 text-xs text-[var(--text-muted)]">Se esta recarga já foi lançada na Rastreabilidade, não lance de novo.</p>
      )}
      <div className="col-span-2 flex items-center gap-3">
        <button disabled={salvando} className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-bold text-[var(--accent-fg)] disabled:opacity-50">
          {salvando ? "Gravando…" : "Registrar pagamento"}
        </button>
        {msg && <span className={`text-sm ${msg.ok ? "text-[#047857]" : "text-[#B91C1C]"}`}>{msg.texto}</span>}
      </div>
    </form>
  );
}
