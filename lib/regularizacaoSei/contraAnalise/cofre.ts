/**
 * lib/regularizacaoSei/contraAnalise/cofre.ts — guarda o kit NESTE computador (IndexedDB), para o analista poder
 * fechar a janela no meio da revisão sem perder as tarjas. EXCLUSIVO da Regularização SEI (Slot 1).
 * Uma gravação por folha: regravar tudo a cada tarja seria lento. Nada vai ao servidor.
 * As folhas têm dado pessoal: somem ao encerrar, em 7 dias, ou quando outro usuário abre a tela.
 */
import type { Imagem, Kit } from "./kit";

const BANCO = "urbis_contra_kit_regularizacao";
const LOJA = "kit";
const VALIDADE = 7 * 24 * 60 * 60 * 1000;

export type Andamento = { pacote: string; revisadas: string[]; revisado: boolean; baixou: boolean };
type Meta = Andamento & { kit: Omit<Kit, "imagens">; folhas: string[] };
type Registro = { chave: string; uid: string; em: number; dados: unknown };

export const chaveFolha = (x: { doc: string; folha: number }) => `${x.doc}|${x.folha}`;

async function usar<T>(modo: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void): Promise<T | undefined> {
  const db = await new Promise<IDBDatabase>((ok, erro) => {
    const q = indexedDB.open(BANCO, 1);
    q.onupgradeneeded = () => q.result.createObjectStore(LOJA, { keyPath: "chave" });
    q.onsuccess = () => ok(q.result); q.onerror = () => erro(q.error);
  });
  try {
    return await new Promise<T | undefined>((ok, erro) => {
      const t = db.transaction(LOJA, modo);
      const r = fn(t.objectStore(LOJA));
      t.oncomplete = () => ok(r ? (r.result as T) : undefined);
      t.onerror = () => erro(t.error); t.onabort = () => erro(t.error);
    });
  } finally { db.close(); }
}

const prefixo = (uid: string, id: string) => `${uid}|${id}|`;
const faixa = (p: string) => IDBKeyRange.bound(p, `${p}\uffff`);

/** Grava o andamento e, se vierem, as imagens das folhas citadas. `false` = não coube ou foi bloqueado. */
export async function guardarKit(uid: string, id: string, kit: Kit, a: Andamento, folhas: string[]): Promise<boolean> {
  const { imagens, ...resto } = kit, p = prefixo(uid, id), em = Date.now();
  const todas = [...new Set(imagens.map(chaveFolha))];
  try {
    await usar("readwrite", (s) => {
      for (const f of folhas) {
        const dela = imagens.filter((im) => chaveFolha(im) === f);
        if (dela.length) s.put({ chave: `${p}f|${f}`, uid, em, dados: dela } satisfies Registro); else s.delete(`${p}f|${f}`);
      }
      s.put({ chave: `${p}meta`, uid, em, dados: { ...a, kit: resto, folhas: todas } satisfies Meta } satisfies Registro);
    });
    return true;
  } catch { return false; }
}

/** `null` quando não há kit deste pacote ou se faltar alguma folha: kit pela metade não serve. */
export async function lerKit(uid: string, id: string, pacote: string): Promise<{ kit: Kit; andamento: Andamento } | null> {
  try {
    const p = prefixo(uid, id);
    const regs = (await usar<Registro[]>("readonly", (s) => s.getAll(faixa(p)))) ?? [];
    const m = regs.find((r) => r.chave === `${p}meta`)?.dados as Meta | undefined;
    if (!m || m.pacote !== pacote) return null;
    const imagens: Imagem[] = [];
    for (const f of m.folhas) {
      const r = regs.find((x) => x.chave === `${p}f|${f}`);
      if (!r) return null;
      imagens.push(...(r.dados as Imagem[]));
    }
    return { kit: { ...m.kit, imagens }, andamento: { pacote, revisadas: m.revisadas, revisado: m.revisado, baixou: m.baixou } };
  } catch { return null; }
}

export async function apagarKit(uid: string, id: string): Promise<void> {
  try { await usar("readwrite", (s) => { s.delete(faixa(prefixo(uid, id))); }); } catch { /* não havia nada */ }
}

/** Ao abrir a tela: some o que venceu e o que é de outro usuário deste computador. */
export async function limparVencidos(uid: string): Promise<void> {
  try {
    await usar("readwrite", (s) => {
      const c = s.openCursor();
      c.onsuccess = () => {
        const x = c.result;
        if (!x) return;
        const r = x.value as Registro;
        if (r.uid !== uid || Date.now() - r.em > VALIDADE) x.delete();
        x.continue();
      };
    });
  } catch { /* melhor esforço */ }
}

/** Ao sair do URBIS. */
export function apagarTudo(): void { try { indexedDB.deleteDatabase(BANCO); } catch { /* nada guardado */ } }
