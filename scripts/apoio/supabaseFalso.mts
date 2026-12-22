/** Banco em memória com o mínimo que a rota da análise do Slot 5 usa. Só para teste. */
export const banco: any = {
  analises_mac: [], mac_historico: [], aoLer: null, auditoria_eventos: [],
  mac_checklist_itens: [], usuarios: [], processos: [],
};
const copia = (x: any) => JSON.parse(JSON.stringify(x));
function consulta(tabela: string) {
  const filtros: ((l: any) => boolean)[] = [];
  let mudanca: any = null; let inserir: any = null;
  const executar = () => {
    if (inserir) { banco[tabela].push(...[].concat(inserir)); return { data: null, error: null }; }
    const linhas = banco[tabela].filter((l: any) => filtros.every((f) => f(l)));
    if (mudanca) for (const l of linhas) Object.assign(l, copia(mudanca));
    const data = copia(linhas);
    if (!mudanca && tabela === "analises_mac") banco.aoLer?.();
    return { data, error: null };
  };
  const q: any = {
    select: () => q, order: () => q, limit: () => q,
    eq: (c: string, v: any) => { filtros.push((l) => l[c] === v); return q; },
    is: (c: string, v: any) => { filtros.push((l) => (l[c] ?? null) === v); return q; },
    update: (v: any) => { mudanca = v; return q; },
    insert: (v: any) => { inserir = v; return q; },
    maybeSingle: async () => { const r = executar(); return { ...r, data: r.data?.[0] ?? null }; },
    then: (ok: any, erro: any) => Promise.resolve().then(executar).then(ok, erro),
  };
  return q;
}
export const supabaseAdmin: any = { from: consulta };
