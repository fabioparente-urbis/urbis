/** Banco em memória com o mínimo que salvar/restaurar/despacho do Slot 5 usam. Só para teste. */
export const banco: Record<string, any[]> & { falhar?: any } = {} as any;
const cp = (x: any) => (x === undefined ? null : JSON.parse(JSON.stringify(x)));
function from(t: string) {
  const f: ((x: any) => boolean)[] = []; let up: any = null, ins: any = null, lim = 0;
  const run = () => {
    if (ins) { (banco[t] ??= []).push(...[].concat(ins)); return { data: null, error: null }; }
    if ((banco as any).falhar === t) return { data: null, error: { message: "queda simulada" } };
    let l = (banco[t] ?? []).filter((x: any) => f.every((g) => g(x)));
    if (up) l.forEach((x: any) => Object.assign(x, cp(up)));
    if (lim) l = l.slice(0, lim);
    return { data: cp(l), error: null };
  };
  const q: any = {
    select: () => q, order: () => q, limit: (n: number) => { lim = n; return q; },
    eq: (c: string, v: any) => { f.push((x) => x[c] === v); return q; },
    is: (c: string, v: any) => { f.push((x) => (x[c] ?? null) === v); return q; },
    in: (c: string, v: any[]) => { f.push((x) => v.includes(x[c])); return q; },
    update: (v: any) => { up = v; return q; }, insert: (v: any) => { ins = v; return q; },
    maybeSingle: async () => { const r: any = run(); return { ...r, data: r.data?.[0] ?? null }; },
    then: (a: any, b: any) => Promise.resolve().then(run).then(a, b),
  };
  return q;
}
export const supabaseAdmin: any = { from };
export const createClient = () => supabaseAdmin;
// login e dono do processo: sempre liberados no teste
export const autenticar = async () => ({ userId: "u1", perfis: ["Administrador"] });
export const renovarCookieAuth = (r: any) => r;
export const verificarOwnership = (_: any, dono: string) =>
  dono === "outro" ? new Response(JSON.stringify({ ok: false }), { status: 403 }) : null;
export const usuarioDaRequisicao = async () => ({ id: "u1" });
export const resolverProcessoSlot5 = async () => ({ ok: true, processo: banco.processos[0] });
export const modeloDoSlot5 = async () => "m";
export const puladasComDados = async () => [];
export const limiteAnalisesDoSlot = async () => 5;
