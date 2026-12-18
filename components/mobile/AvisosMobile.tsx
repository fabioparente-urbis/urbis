"use client";
// Avisos de segurança do Mobile (18/12/2026). Só para Administrador; sem aviso, não ocupa espaço.
// Pergunta uma vez ao abrir a tela, nunca em intervalos.
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Aviso = { tipo: string; texto: string; quando: string };

export default function AvisosMobile({ resumo = false }: { resumo?: boolean }) {
  const router = useRouter();
  const [dados, setDados] = useState<{ avisos: Aviso[]; ate: string } | null>(null);
  const [falhou, setFalhou] = useState(false);
  const carregar = useCallback(async () => {
    const j = await fetch("/api/mobile-painel/avisos", { cache: "no-store" }).then((r) => r.json()).catch(() => ({}));
    setFalhou(!j.ok);
    if (j.ok) setDados(j);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
  useEffect(() => { carregar(); }, [carregar]);

  if (falhou && !resumo) return <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">Não foi possível ler os avisos de segurança. Recarregue a página.</p>;
  if (!dados?.avisos.length) return null;
  const n = dados.avisos.length;
  const caixa = "bg-red-50 border border-red-200 text-red-800 rounded-lg p-4";
  const botao = "px-4 py-2 rounded-lg text-sm font-semibold border border-red-300 hover:bg-red-100 whitespace-nowrap";

  if (resumo) {
    return (
      <section className={`${caixa} flex items-center justify-between gap-3`}>
        <p className="text-sm"><strong>Mobile:</strong> {n === 1 ? dados.avisos[0].texto : `${n} avisos de segurança.`}</p>
        <button className={botao} onClick={() => router.push("/mobile")}>Ver</button>
      </section>
    );
  }
  async function marcar() {
    await fetch("/api/mobile-painel/avisos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ate: dados?.ate }) }).catch(() => null);
    await carregar();
  }
  return (
    <section className={`${caixa} space-y-3`}>
      <h2 className="font-bold">Avisos de segurança</h2>
      <ul className="space-y-2 text-sm">
        {dados.avisos.map((a) => (
          <li key={a.tipo + a.quando + a.texto}>{a.texto} <span className="opacity-80">{new Date(a.quando).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span></li>
        ))}
      </ul>
      {dados.avisos.some((a) => a.tipo !== "pendente") && <button className={botao} onClick={marcar}>Marcar como visto</button>}
    </section>
  );
}
