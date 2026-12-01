import { NextRequest, NextResponse } from "next/server";
import { AwsClient } from "aws4fetch";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { exigirAdmin } from "@/lib/custos/servidor";
import { LIMITE_ARQUIVOS_SUPABASE, LIMITE_BANCO, LIMITE_R2, somarPaginaS3, tamanho, type Medidor } from "@/lib/custos/medidas";

export const runtime = "nodejs";

// Medir custa consulta no banco e chamadas ao R2: guarda por 6 h para não pesar no URBIS.
const VALIDADE_MS = 6 * 3600 * 1000;
let guardado: { medidoEm: string; medidores: Medidor[] } | null = null;

async function medirSupabase(): Promise<Medidor[]> {
  const base = [
    { id: "banco", nome: "Supabase — banco de dados", limite: LIMITE_BANCO },
    { id: "arquivos", nome: "Supabase — arquivos", limite: LIMITE_ARQUIVOS_SUPABASE },
  ];
  const { data, error } = await supabaseAdmin.rpc("custos_tamanho_banco");
  const r: any = Array.isArray(data) ? data[0] : data;
  if (error || !r) {
    console.error("[custos/monitor] supabase:", error?.message);
    return base.map((b) => ({ ...b, usado: null, erro: "Não consegui medir (a função custos_tamanho_banco existe no banco?).", detalhe: null }));
  }
  const maiores = (r.maiores ?? []).slice(0, 3).map((m: any) => `${m.tabela} ${tamanho(Number(m.bytes))}`).join(" · ");
  return [
    { ...base[0], usado: Number(r.banco_bytes), erro: null, detalhe: maiores ? `Maiores tabelas: ${maiores}` : null },
    { ...base[1], usado: Number(r.arquivos_bytes), erro: null, detalhe: null },
  ];
}

async function medirR2(): Promise<Medidor> {
  const base = { id: "r2", nome: "Cloudflare R2 — arquivos", limite: LIMITE_R2 };
  const falha = (erro: string): Medidor => ({ ...base, usado: null, erro, detalhe: null });
  const { CLOUDFLARE_ACCOUNT_ID: conta, CLOUDFLARE_R2_BUCKET_NAME: balde, CLOUDFLARE_R2_ACCESS_KEY_ID: id, CLOUDFLARE_R2_SECRET_ACCESS_KEY: segredo } = process.env;
  if (!conta || !balde || !id || !segredo) return falha("Chaves do R2 não configuradas no servidor.");
  const aws = new AwsClient({ accessKeyId: id, secretAccessKey: segredo, region: "auto", service: "s3" });
  let bytes = 0, arquivos = 0, token: string | null = null;
  try {
    for (let pagina = 0; pagina < 50; pagina++) {
      const url = `https://${conta}.r2.cloudflarestorage.com/${balde}?list-type=2${token ? `&continuation-token=${encodeURIComponent(token)}` : ""}`;
      const res: Response = await aws.fetch(url, { signal: AbortSignal.timeout(15000) });
      if (res.status === 403) return falha("A chave atual do R2 não tem permissão para listar os arquivos.");
      if (!res.ok) return falha(`O R2 respondeu ${res.status}.`);
      const p = somarPaginaS3(await res.text());
      bytes += p.bytes; arquivos += p.arquivos; token = p.proximo;
      if (!token) return { ...base, usado: bytes, erro: null, detalhe: `${arquivos} arquivo(s)` };
    }
    return falha("Há arquivos demais para somar de uma vez (mais de 50 mil).");
  } catch (e: any) {
    console.error("[custos/monitor] r2:", e?.message);
    return falha("Sem resposta do R2.");
  }
}

/** GET — uso de espaço. `?agora=1` ignora o valor guardado. Só leitura. */
export async function GET(req: NextRequest) {
  const u = await exigirAdmin(req);
  if (u instanceof NextResponse) return u;
  const agora = new URL(req.url).searchParams.get("agora") === "1";
  if (agora || !guardado || Date.now() - Date.parse(guardado.medidoEm) > VALIDADE_MS) {
    const [supa, r2] = await Promise.all([medirSupabase(), medirR2()]);
    const novo = { medidoEm: new Date().toISOString(), medidores: [...supa, r2] };
    // Medição com falha não fica guardada: a próxima abertura tenta de novo.
    guardado = supa.every((m) => !m.erro) ? novo : null;
    return NextResponse.json({ ok: true, ...novo });
  }
  return NextResponse.json({ ok: true, ...guardado });
}
