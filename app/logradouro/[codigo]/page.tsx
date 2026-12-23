"use client";
import { useEffect, useState, useRef } from "react";
import { useRouter, useParams, useSearchParams } from "next/navigation";

type DadosVia = {
  bairro?: string; nome_logradouro?: string; hierarquia_viaria?: string;
  largura_via?: number | null; larg_calcada?: number | null;
  largura_pista?: number | null; largura_ilha?: number | null; area?: number | null;
};
type Slot = {
  bairroBusca: string; bairroOpcoes: string[];
  logradouroBusca: string; logradouroOpcoes: string[];
  dados: DadosVia | null;
};
const vazio = (): Slot => ({ bairroBusca: "", bairroOpcoes: [], logradouroBusca: "", logradouroOpcoes: [], dados: null });

export default function LogradouroPage() {
  const router = useRouter();
  const params = useParams();
  const searchParams = useSearchParams();
  const codigo = decodeURIComponent(params.codigo as string); // número PED pode ter espaço ou barra
  /* Página compartilhada por LIP e pelas 3 telas de MAC (aceite-sei, regularização,
   * aprovação de projeto) — sem `voltar` explícito não há como saber quem chamou, e o padrão
   * antigo (sempre `/analise-regularizacao`) mandava até quem veio do Slot 5 de volta pro
   * Slot 1. Cada chamador agora manda seu próprio caminho de volta. */
  const voltarPara = searchParams?.get("voltar") || `/analise-regularizacao/${encodeURIComponent(codigo)}`;
  const rotuloVoltar = searchParams?.get("rotulo") || "Voltar ao MAC";
  const [slots, setSlots] = useState<Slot[]>([vazio(), vazio(), vazio(), vazio()]);
  const [salvando, setSalvando] = useState(false);
  const [salvo, setSalvo] = useState(false);
  const tB = useRef<any[]>([null, null, null, null]);
  const tL = useRef<any[]>([null, null, null, null]);

  useEffect(() => {
    async function carregar() {
      // 1. Tenta carregar vias já salvas
      const r = await fetch(`/api/processo/logradouro?codigo=${encodeURIComponent(codigo)}`);
      const j = await r.json();
      let bairroSlot0 = "";
      let logSlot0 = "";
      let jaTinhaValorSalvo = false;
      if (j.ok && Array.isArray(j.data) && j.data.length > 0) {
        jaTinhaValorSalvo = true;
        const novosSlots = j.data.map((v: DadosVia) =>
          v ? { ...vazio(), bairroBusca: v.bairro || "", logradouroBusca: v.nome_logradouro || "", dados: v, logradouroOpcoes: [] } : vazio());
        setSlots(prev => prev.map((s, i) => novosSlots[i] || s));
        bairroSlot0 = j.data[0]?.bairro || "";
      } else {
        // 2. Sem vias salvas — pré-preenche slot 0 com bairro+logradouro do LIP
        const rp = await fetch(`/api/processo/dados-lip?codigo=${encodeURIComponent(codigo)}`);
        const jp = await rp.json();
        bairroSlot0 = jp?.bairro || "";
        logSlot0 = jp?.logradouro || "";
        if (bairroSlot0) {
          setSlots(prev => prev.map((s, i) => i === 0
            ? { ...s, bairroBusca: bairroSlot0, logradouroBusca: logSlot0, logradouroOpcoes: [] }
            : s
          ));
        }
      }
      /* 3. Pré-carrega a lista de ruas do slot 0 SÓ quando ele veio vazio do LIP (precisa que o
       * analista escolha). Quando já existe valor salvo (`dados` preenchido), abrir a caixa de
       * sugestões por cima do card com os dados é o bug que o Fábio reportou — o campo já tem
       * resposta, não precisa de sugestão nenhuma. */
      if (bairroSlot0 && !jaTinhaValorSalvo) {
        try {
          const rl = await fetch(`/api/logradouros?bairro=${encodeURIComponent(bairroSlot0)}&q=`);
          const jl = await rl.json();
          setSlots(prev => prev.map((s, i) => i === 0
            ? { ...s, logradouroOpcoes: jl.data || [] }
            : s
          ));
        } catch { /* silencioso */ }
      }
    }
    carregar();
  }, [codigo]);

  function up(i: number, patch: Partial<Slot>) {
    setSlots(prev => prev.map((s, idx) => idx === i ? { ...s, ...patch } : s));
  }
  async function buscarBairros(i: number, q: string) {
    up(i, { bairroBusca: q, dados: null, logradouroBusca: "", logradouroOpcoes: [] });
    clearTimeout(tB.current[i]);
    if (q.length < 2) { up(i, { bairroOpcoes: [] }); return; }
    tB.current[i] = setTimeout(async () => {
      const r = await fetch(`/api/logradouros?tipo=bairros&q=${encodeURIComponent(q)}`);
      const j = await r.json();
      up(i, { bairroOpcoes: j.data || [] });
    }, 300);
  }
  async function selBairro(i: number, b: string) {
    up(i, { bairroBusca: b, bairroOpcoes: [], logradouroBusca: "", logradouroOpcoes: [], dados: null });
    // Carrega todas as ruas do bairro imediatamente
    try {
      const r = await fetch(`/api/logradouros?bairro=${encodeURIComponent(b)}&q=`);
      const j = await r.json();
      up(i, { logradouroOpcoes: j.data || [] });
    } catch { /* silencioso */ }
  }
  async function buscarLogradouros(i: number, q: string) {
    up(i, { logradouroBusca: q, dados: null });
    clearTimeout(tL.current[i]);
    const bairro = slots[i].bairroBusca;
    if (!bairro) { up(i, { logradouroOpcoes: [] }); return; }
    tL.current[i] = setTimeout(async () => {
      const r = await fetch(`/api/logradouros?bairro=${encodeURIComponent(bairro)}&q=${encodeURIComponent(q)}`);
      const j = await r.json();
      up(i, { logradouroOpcoes: j.data || [] });
    }, 300);
  }
  async function selLog(i: number, l: string) {
    const bairro = slots[i].bairroBusca;
    up(i, { logradouroBusca: l, logradouroOpcoes: [], bairroOpcoes: [] });
    const r = await fetch(`/api/logradouros?bairro=${encodeURIComponent(bairro)}&logradouro=${encodeURIComponent(l)}`);
    const j = await r.json();
    if (j.ok && j.data) up(i, { dados: j.data });
  }
  function limpar(i: number) { setSlots(prev => prev.map((s, idx) => idx === i ? vazio() : s)); }
  async function salvar() {
    setSalvando(true);
    await fetch("/api/processo/logradouro", { credentials: "include",
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ codigo, vias: slots.filter(s => s.dados).map(s => s.dados!) }),
    });
    setSalvando(false); setSalvo(true);
    setTimeout(() => router.push(voltarPara), 900);
  }

  const CAMPOS: [string, keyof DadosVia][] = [
    ["Hierarquia","hierarquia_viaria"],["L.Via","largura_via"],["L.Calçada","larg_calcada"],
    ["L.Pista","largura_pista"],["L.Ilha","largura_ilha"],["Área","area"],
  ];
  function fmt(label: string, val: any) {
    if (!val && val !== 0) return "—";
    if (label === "Hierarquia") return String(val);
    if (label === "Área") return `${val}m²`;
    return `${val}m`;
  }

  return (
    <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <header className="bg-[var(--bg-primary)] border-b border-[var(--border)] px-6 py-4 flex items-center gap-4">
        <button onClick={() => router.push(voltarPara)}
          className="text-[var(--text-muted)] hover:text-[var(--primary-text)] text-sm">← {rotuloVoltar}</button>
        <h1 className="text-lg font-bold">🗺️ Via no Cadastro Imobiliário</h1>
        <span className="ml-2 text-[var(--text-muted)] text-sm font-mono">{codigo}</span>
      </header>
      <main className="p-6 max-w-5xl mx-auto">
        <p className="text-[var(--text-muted)] text-sm mb-6">Informe até 4 logradouros para este processo.</p>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {slots.map((slot, i) => (
            <div key={i} className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wide">Logradouro {i + 1}</span>
                {(slot.dados || slot.bairroBusca) && (
                  <button onClick={() => limpar(i)} className="text-xs text-[var(--text-muted)] hover:text-red-400 transition-colors">✕ Limpar</button>
                )}
              </div>
              <div className="relative mb-2">
                <label className="text-xs text-[var(--text-muted)] mb-1 block">Setor / Bairro</label>
                <input value={slot.bairroBusca} onChange={e => buscarBairros(i, e.target.value)}
                  placeholder="Digite para buscar..."
                  className="w-full bg-[var(--bg-secondary)] border border-[var(--border)] rounded px-3 py-1.5 text-sm text-[#2563EB] font-medium placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]" />
                {slot.bairroOpcoes.length > 0 && (
                  <ul className="absolute z-20 bg-[var(--surface)] border border-[var(--border)] rounded shadow-xl w-full max-h-40 overflow-y-auto mt-1">
                    {slot.bairroOpcoes.map(b => <li key={b} onClick={() => selBairro(i, b)} className="px-3 py-2 text-sm hover:bg-[var(--bg-secondary)] cursor-pointer">{b}</li>)}
                  </ul>
                )}
              </div>
              <div className="relative mb-3">
                <label className="text-xs text-[var(--text-muted)] mb-1 block">Logradouro</label>
                <input value={slot.logradouroBusca} onChange={e => buscarLogradouros(i, e.target.value)}
                  placeholder="Digite para buscar..." disabled={!slot.bairroBusca}
                  className="w-full bg-[var(--bg-secondary)] border border-[var(--border)] rounded px-3 py-1.5 text-sm text-[#2563EB] font-medium placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] disabled:opacity-40" />
                {slot.logradouroOpcoes.length > 0 && (
                  <ul className="absolute z-20 bg-[var(--surface)] border border-[var(--border)] rounded shadow-xl w-full max-h-40 overflow-y-auto mt-1">
                    {slot.logradouroOpcoes.map(l => <li key={l} onClick={() => selLog(i, l)} className="px-3 py-2 text-sm hover:bg-[var(--bg-secondary)] cursor-pointer">{l}</li>)}
                  </ul>
                )}
              </div>
              {slot.dados ? (
                <div className="grid grid-cols-3 gap-2">
                  {CAMPOS.map(([label, key]) => (
                    <div key={label} className="bg-[var(--bg-primary)] border border-[var(--border)] rounded p-2 text-center">
                      <div className="text-xs text-[var(--text-muted)]">{label}</div>
                      <div className="text-sm font-bold text-[var(--text-primary)]">{fmt(label, slot.dados![key])}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-[var(--text-muted)] text-center py-4">Selecione bairro e logradouro</div>
              )}
            </div>
          ))}
        </div>
        <div className="mt-8 flex gap-3">
          <button onClick={salvar} disabled={salvando || salvo}
            className="bg-[var(--primary)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white font-bold px-8 py-3 rounded-xl text-sm transition-colors">
            {salvo ? "✓ Salvo!" : salvando ? "Salvando..." : "💾 Salvar"}
          </button>
          <button onClick={() => router.push(voltarPara)}
            className="bg-[var(--bg-secondary)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] font-bold px-6 py-3 rounded-xl text-sm transition-colors">
            {rotuloVoltar}
          </button>
        </div>
      </main>
    </div>
  );
}
