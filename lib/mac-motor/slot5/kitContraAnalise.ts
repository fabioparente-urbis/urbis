/**
 * lib/mac-motor/slot5/kitContraAnalise.ts — monta, NO NAVEGADOR, o kit que o analista anexa no
 * ChatGPT. EXCLUSIVO do Slot 5. Nenhum arquivo passa pelo servidor do URBIS.
 *
 * Em folha escaneada o URBIS não acha o que cobrir: o analista passa folha por folha e cobre à mão
 * (`cobrirFolha`) ou tira a folha (`tirarFolha`).
 *
 * O kit é feito de IMAGENS das folhas, não dos PDFs originais, por dois motivos:
 *   · segurança: CPF, e-mail e telefone saem cobertos por tarja pintada na imagem — não sobra texto
 *     por baixo para copiar, nem metadado do arquivo original;
 *   · confiabilidade: prancha A0 num PDF chega à IA encolhida e ilegível. Aqui a folha grande vai
 *     inteira E em 6 partes ampliadas, cada imagem com um código que prova que foi vista.
 */
import { codigoAleatorio, letrasUteis, trechosPessoais, type DocKit, type PaginaKit, type TextoDasFolhas } from "./contraAnaliseGpt";

export type Classe = { tipo: string; situacao: "enviar" | "opcional" | "bloqueado"; porque: string };

/** Pela regra mais cautelosa primeiro: documento pessoal nunca vai, mesmo que o nome cite "projeto". */
export function classificarArquivo(nome: string): Classe {
  const n = nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/\bcnh\b|identidade|\brg\b|\bcpf\b|pessoa fisica|contrato|estatuto|\balt\b|alteracao|procura|relatorio.*ass|requerimento|declaracao|casamento|obito|comprovante|cnpj/.test(n)) {
    return { tipo: "Documento pessoal ou societário", situacao: "bloqueado", porque: "tem dado pessoal e o checklist não precisa dele" };
  }
  // Sem o número e a extensão: "CERTIDAO 4167740.pdf" é como a matrícula costuma vir nomeada.
  const so = n.replace(/\.[a-z]+$/, "").replace(/[^a-z]+/g, " ").trim();
  if (/matricula|certidao.*(imovel|registro|inteiro teor|onus|vintenaria)/.test(n) || so === "certidao") {
    return { tipo: "Certidão de matrícula", situacao: "bloqueado", porque: "traz CPF e nome de antigos donos. Digite só as medidas do lote, no campo abaixo" };
  }
  if (/despacho|cheadv|parecer/.test(n)) return { tipo: "Despacho", situacao: "opcional", porque: "só se fizer diferença" };
  if (/uso.{0,4}(do|de).{0,2}solo|\buds\b/.test(n) || so === "uso") return { tipo: "Uso do Solo", situacao: "enviar", porque: "" };
  if (/atendimento|alvara mais facil/.test(n)) return { tipo: "Tela do Atendimento", situacao: "enviar", porque: "" };
  if (/\brrt\b/.test(n)) return { tipo: "RRT", situacao: "enviar", porque: "" };
  if (/\bart\b/.test(n)) return { tipo: "ART", situacao: "enviar", porque: "" };
  if (/corredor|comaer|aeronaut/.test(n)) return { tipo: "Certidão ou parecer de órgão", situacao: "enviar", porque: "" };
  if (/prancha|projeto|\barq\b|_arq|\bpap\b|pap-|planta/.test(n)) return { tipo: "Projeto arquitetônico (pranchas)", situacao: "enviar", porque: "" };
  if (/certidao/.test(n)) return { tipo: "Outra certidão", situacao: "opcional", porque: "pode ser a matrícula: abra e veja antes de incluir" };
  return { tipo: "Outro documento", situacao: "opcional", porque: "veja se tem dado pessoal antes de incluir" };
}

/** Pedaço da folha que a imagem mostra, em fração (0 a 1) da folha inteira. */
export type Corte = { x: number; y: number; w: number; h: number };
export type Imagem = { nome: string; blob: Blob; largura: number; altura: number; doc: string; folha: number; corte: Corte };
export type Kit = { docs: DocKit[]; paginas: PaginaKit[]; textos: TextoDasFolhas; imagens: Imagem[]; tarjas: number;
  /** Folhas em que o URBIS não consegue achar o que cobrir. */
  semTexto: { doc: string; folhas: number[] }[];
  /** Folhas que o analista tirou na revisão. */
  tiradas?: { tipo: string; folha: number }[] };

export const ehImagem = (nome: string) => /\.(png|jpe?g)$/i.test(nome);

/** Quanto da folha é coberto por imagens (0 a 1). Folha escaneada com assinatura digital por cima
 * tem texto, mas o documento inteiro está na imagem. */
export function parteCobertaPorImagem(lista: { fnArray: number[]; argsArray: any[] }, OPS: Record<string, number>, areaFolha: number): number {
  let m = [1, 0, 0, 1, 0, 0], soma = 0;
  const pilha: number[][] = [];
  const vezes = (a: number[], b: ArrayLike<number>) => [
    a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], 0, 0];
  const pinta = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject]);
  lista.fnArray.forEach((fn, i) => {
    const a = lista.argsArray[i];
    if (fn === OPS.save) pilha.push(m);
    else if (fn === OPS.restore) m = pilha.pop() ?? m;
    else if (fn === OPS.transform) m = vezes(m, a);
    else if (fn === OPS.paintFormXObjectBegin) { pilha.push(m); if (a?.[0]) m = vezes(m, a[0]); }
    else if (fn === OPS.paintFormXObjectEnd) m = pilha.pop() ?? m;
    else if (pinta.has(fn)) soma += Math.min(areaFolha, Math.abs(m[0] * m[3] - m[1] * m[2]));
  });
  return Math.min(1, soma / areaFolha);
}

const FAIXA = 90;

async function pdfjsPronto() {
  const [{ pdfjs }, { enderecoPdfWorker }] = await Promise.all([import("react-pdf"), import("@/lib/pdfWorker")]);
  pdfjs.GlobalWorkerOptions.workerSrc = enderecoPdfWorker(pdfjs.version);
  return pdfjs;
}

function recortar(folha: HTMLCanvasElement, r: { x: number; y: number; w: number; h: number }, larguraMax: number, titulo: string, codigo: string): Promise<{ blob: Blob; w: number; h: number }> {
  const escala = Math.min(1, larguraMax / r.w);
  const c = document.createElement("canvas");
  c.width = Math.round(r.w * escala); c.height = Math.round(r.h * escala) + FAIXA;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = "high";
  g.drawImage(folha, r.x, r.y, r.w, r.h, 0, FAIXA, c.width, c.height - FAIXA);
  g.fillStyle = "#111"; g.fillRect(0, 0, c.width, FAIXA);
  g.fillStyle = "#fff"; g.textBaseline = "middle";
  const tam = Math.min(40, Math.floor(c.width / 34));
  g.font = `bold ${tam}px Arial, sans-serif`;
  g.fillText(titulo, 20, FAIXA / 2, c.width * 0.62);
  g.textAlign = "right"; g.fillText(`CÓDIGO ${codigo}`, c.width - 20, FAIXA / 2);
  return new Promise((ok, erro) => c.toBlob((b) => {
    const saida = { w: c.width, h: c.height };
    c.width = 0;
    if (b) ok({ blob: b, ...saida }); else erro(new Error("o navegador não conseguiu gerar a imagem"));
  }, "image/jpeg", 0.88));
}

/** Pinta as tarjas. Agrupa os pedaços de texto por linha antes de procurar: um telefone costuma vir
 * partido em dois pedaços, e procurar em cada um deixaria passar. */
function tarjar(g: CanvasRenderingContext2D, itens: any[], transformar: (m: number[]) => number[], escala: number, termos: string[]): number {
  const linhas = new Map<string, { str: string; m: number[]; w: number }[]>();
  for (const it of itens) {
    if (!it?.str?.trim()) continue;
    const m = transformar(it.transform);
    const deitado = Math.abs(m[1]) > Math.abs(m[0]);
    const chave = `${deitado ? "v" : "h"}${Math.round((deitado ? m[4] : m[5]) / (4 * escala))}`;
    if (!linhas.has(chave)) linhas.set(chave, []);
    linhas.get(chave)!.push({ str: it.str, m, w: it.width * escala });
  }
  let total = 0;
  g.fillStyle = "#000";
  for (const [chave, l] of linhas) {
    l.sort((a, b) => (chave[0] === "v" ? b.m[5] - a.m[5] : a.m[4] - b.m[4]));
    let texto = ""; const faixas: [number, number][] = [];
    for (const p of l) { faixas.push([texto.length, texto.length + p.str.length]); texto += p.str + " "; }
    for (const [a, b] of trechosPessoais(texto, termos)) {
      total++;
      l.forEach((p, i) => {
        if (faixas[i][1] <= a || faixas[i][0] >= b) return;
        const alt = Math.hypot(p.m[2], p.m[3]) || 10 * escala;
        const comp = Math.hypot(p.m[0], p.m[1]) || 1;
        const folga = alt * 0.3;
        g.save();
        g.transform(p.m[0] / comp, p.m[1] / comp, -p.m[1] / comp, p.m[0] / comp, p.m[4], p.m[5]);
        g.fillRect(-folga, -alt - folga, p.w + 2 * folga, alt * 1.3 + 2 * folga);
        g.restore();
      });
    }
  }
  return total;
}

export async function prepararKit(
  arquivos: { arquivo: File; tipo: string }[], termos: string[], progresso: (texto: string) => void,
): Promise<Kit> {
  const pdfjs = await pdfjsPronto();
  const kit: Kit = { docs: [], paginas: [], textos: {}, imagens: [], tarjas: 0, semTexto: [] };
  const usados = new Set<string>();
  const novoCodigo = () => { let c = ""; do c = codigoAleatorio(4); while (usados.has(c)); usados.add(c); return c; };

  for (let i = 0; i < arquivos.length; i++) {
    const { arquivo, tipo } = arquivos[i];
    const id = `D${i + 1}`;
    const escaneadas: number[] = [];
    if (ehImagem(arquivo.name)) {
      progresso(tipo);
      const foto = await createImageBitmap(arquivo);
      const escala = Math.min(1, 2400 / Math.max(foto.width, foto.height));
      const c = document.createElement("canvas");
      c.width = Math.round(foto.width * escala); c.height = Math.round(foto.height * escala);
      const g = c.getContext("2d")!;
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      g.imageSmoothingQuality = "high"; g.drawImage(foto, 0, 0, c.width, c.height);
      foto.close();
      const codigo = novoCodigo();
      const im = await recortar(c, { x: 0, y: 0, w: c.width, h: c.height }, 2400, `${id} · folha 1`, codigo);
      c.width = 0;
      kit.docs.push({ id, tipo, folhas: 1, nome: arquivo.name });
      kit.textos[id] = [""];
      kit.paginas.push({ doc: id, folha: 1, parte: 0, partes: 0, codigo, digitalizada: true });
      kit.imagens.push({ nome: `${id}_folha1_0.jpg`, blob: im.blob, largura: im.w, altura: im.h, doc: id, folha: 1, corte: { x: 0, y: 0, w: 1, h: 1 } });
      kit.semTexto.push({ doc: id, folhas: [1] });
      continue;
    }
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()), isEvalSupported: false }).promise;
    try {
      kit.docs.push({ id, tipo, folhas: pdf.numPages, nome: arquivo.name });
      kit.textos[id] = [];
      for (let f = 1; f <= pdf.numPages; f++) {
        progresso(`${tipo} — folha ${f} de ${pdf.numPages}`);
        const pag = await pdf.getPage(f);
        const base = pag.getViewport({ scale: 1 });
        const grande = Math.max(base.width, base.height) > 1500;
        const escala = Math.min(grande ? 2 : 1700 / base.width, Math.sqrt(40e6 / (base.width * base.height)));
        const vp = pag.getViewport({ scale: escala });
        const c = document.createElement("canvas");
        c.width = Math.round(vp.width); c.height = Math.round(vp.height);
        const g = c.getContext("2d", { willReadFrequently: false })!;
        g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
        await pag.render({ canvas: c, canvasContext: g, viewport: vp }).promise;
        const conteudo = await pag.getTextContent();
        const texto = conteudo.items.map((t: any) => t.str ?? "").join(" ");
        kit.textos[id].push(texto);
        const letras = letrasUteis(texto);
        // Folha com muito texto não passa pela conta das imagens: em prancha pesada ela demora.
        const digitalizada = letras < 40 || (letras < 1500
          && parteCobertaPorImagem(await pag.getOperatorList(), pdfjs.OPS as any, base.width * base.height) > 0.4);
        if (digitalizada) escaneadas.push(f);
        kit.tarjas += tarjar(g, conteudo.items, (m) => pdfjs.Util.transform(vp.transform, m), escala, termos);

        const cortes = [{ x: 0, y: 0, w: c.width, h: c.height }];
        if (grande) {
          const deitada = c.width >= c.height, nx = deitada ? 3 : 2, ny = deitada ? 2 : 3;
          const w = c.width / nx, h = c.height / ny, sx = w * 0.06, sy = h * 0.06;
          for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
            const x0 = Math.max(0, x * w - sx), y0 = Math.max(0, y * h - sy);
            cortes.push({ x: x0, y: y0, w: Math.min(c.width, (x + 1) * w + sx) - x0, h: Math.min(c.height, (y + 1) * h + sy) - y0 });
          }
        }
        for (let p = 0; p < cortes.length; p++) {
          const codigo = novoCodigo();
          const parte = grande ? (p === 0 ? " · folha inteira" : ` · ampliação ${p} de ${cortes.length - 1}`) : "";
          const im = await recortar(c, cortes[p], 2400, `${id} · folha ${f}${parte}`, codigo);
          kit.paginas.push({ doc: id, folha: f, parte: p, partes: cortes.length - 1, codigo, ...(digitalizada ? { digitalizada } : {}) });
          kit.imagens.push({ nome: `${id}_folha${f}_${p}.jpg`, blob: im.blob, largura: im.w, altura: im.h, doc: id, folha: f,
            corte: { x: cortes[p].x / c.width, y: cortes[p].y / c.height, w: cortes[p].w / c.width, h: cortes[p].h / c.height } });
        }
        c.width = 0; pag.cleanup();
      }
      if (escaneadas.length) kit.semTexto.push({ doc: id, folhas: escaneadas });
    } finally { await pdf.loadingTask.destroy(); }
  }
  return kit;
}

/** Relê só o TEXTO dos mesmos arquivos (depois de recarregar a página), sem trocar os códigos do kit. */
export async function relerTextos(arquivos: File[], docs: DocKit[]): Promise<{ textos: TextoDasFolhas; faltaram: string[] }> {
  const pdfjs = await pdfjsPronto();
  const textos: TextoDasFolhas = {}, faltaram: string[] = [];
  for (const d of docs) {
    let achou = false;
    for (const arq of arquivos.filter((a) => a.name === d.nome)) {
      if (ehImagem(arq.name)) { textos[d.id] = [""]; achou = true; break; }
      const pdf = await pdfjs.getDocument({ data: new Uint8Array(await arq.arrayBuffer()), isEvalSupported: false }).promise;
      try {
        if (pdf.numPages !== d.folhas) continue;
        const folhas: string[] = [];
        for (let f = 1; f <= pdf.numPages; f++) {
          const c = await (await pdf.getPage(f)).getTextContent();
          folhas.push(c.items.map((t: any) => t.str ?? "").join(" "));
        }
        textos[d.id] = folhas; achou = true;
        break;
      } finally { await pdf.loadingTask.destroy(); }
    }
    if (!achou) faltaram.push(d.nome ?? d.tipo);
  }
  return { textos, faltaram };
}

/** Arquivos da pasta que nem entram na lista (Word, planilha, CAD…). O analista precisa saber. */
export const arquivosNaoLidos = (arquivos: File[]) => arquivos
  .filter((a) => !/\.pdf$/i.test(a.name) && !ehImagem(a.name) && !/^(\.|~\$|thumbs\.db$|desktop\.ini$)/i.test(a.name)).map((a) => a.name);

export type Candidato = { arquivo: File; caminho: string; classe: Classe; marcado: boolean };

/** Lista os PDFs e imagens da pasta e já marca os prováveis: a subpasta "LER NO URBIS" manda; sem ela, o mais
 * novo de cada tipo. A escolha final é sempre do analista. */
export function escolherArquivos(arquivos: File[]): Candidato[] {
  const lista = arquivos
    .filter((a) => (/\.pdf$/i.test(a.name) || ehImagem(a.name)) && !a.name.startsWith("._"))
    .map((arquivo): Candidato => ({
      arquivo, caminho: (arquivo as any).webkitRelativePath || arquivo.name, classe: classificarArquivo(arquivo.name), marcado: false,
    }));
  const daPasta = (c: Candidato) => /ler no urbis/i.test(c.caminho);
  const tipos = new Set(lista.filter((c) => c.classe.situacao === "enviar").map((c) => c.classe.tipo));
  for (const t of tipos) {
    const meus = lista.filter((c) => c.classe.tipo === t && c.classe.situacao === "enviar");
    const preferidos = meus.filter(daPasta);
    const novos = [...meus].sort((a, b) => b.arquivo.lastModified - a.arquivo.lastModified).slice(0, 1);
    for (const c of preferidos.length ? preferidos : novos) c.marcado = true;
  }
  const peso = { enviar: 0, opcional: 1, bloqueado: 2 } as const;
  return lista.sort((a, b) => Number(b.marcado) - Number(a.marcado)
    || peso[a.classe.situacao] - peso[b.classe.situacao] || a.caminho.localeCompare(b.caminho));
}

// ── Revisão folha a folha ────────────────────────────────────────────────────

/** Onde uma tarja (em fração da folha) cai dentro de uma imagem do kit. `null` = não aparece nela. */
export function tarjaNaImagem(t: Corte, corte: Corte, largura: number, altura: number): Corte | null {
  const corpo = altura - FAIXA;
  const x0 = Math.max(0, (t.x - corte.x) / corte.w), x1 = Math.min(1, (t.x + t.w - corte.x) / corte.w);
  const y0 = Math.max(0, (t.y - corte.y) / corte.h), y1 = Math.min(1, (t.y + t.h - corte.y) / corte.h);
  if (x1 <= x0 || y1 <= y0) return null;
  const x = Math.floor(x0 * largura), y = FAIXA + Math.floor(y0 * corpo);
  return { x, y, w: Math.ceil(x1 * largura) - x, h: FAIXA + Math.ceil(y1 * corpo) - y };
}

/** Pinta as tarjas em TODAS as imagens da folha: a inteira e as ampliações. Não tem volta. */
export async function cobrirFolha(kit: Kit, doc: string, folha: number, tarjas: Corte[]): Promise<Kit> {
  if (!tarjas.length) return kit;
  const imagens = await Promise.all(kit.imagens.map(async (im) => {
    if (im.doc !== doc || im.folha !== folha) return im;
    const px = tarjas.map((t) => tarjaNaImagem(t, im.corte, im.largura, im.altura)).filter((t): t is Corte => !!t);
    if (!px.length) return im;
    const foto = await createImageBitmap(im.blob);
    const c = document.createElement("canvas");
    c.width = im.largura; c.height = im.altura;
    const g = c.getContext("2d")!;
    g.drawImage(foto, 0, 0); foto.close();
    g.fillStyle = "#000";
    for (const t of px) g.fillRect(t.x, t.y, t.w, t.h);
    const blob = await new Promise<Blob>((ok, erro) => c.toBlob((b) => (b ? ok(b) : erro(new Error("o navegador não conseguiu refazer a imagem"))), "image/jpeg", 0.9));
    c.width = 0;
    return { ...im, blob };
  }));
  return { ...kit, imagens, tarjas: kit.tarjas + tarjas.length };
}

export function tirarFolha(kit: Kit, doc: string, folha: number): Kit {
  const fica = (x: { doc: string; folha: number }) => x.doc !== doc || x.folha !== folha;
  const paginas = kit.paginas.filter(fica);
  return {
    ...kit, tiradas: [...(kit.tiradas ?? []), { tipo: kit.docs.find((d) => d.id === doc)?.tipo ?? doc, folha }],
    paginas, imagens: kit.imagens.filter(fica), docs: kit.docs.filter((d) => paginas.some((p) => p.doc === d.id)),
    semTexto: kit.semTexto.map((s) => (s.doc === doc ? { ...s, folhas: s.folhas.filter((f) => f !== folha) } : s)).filter((s) => s.folhas.length),
  };
}

export async function kitEmPdf(kit: Kit): Promise<Blob> {
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  for (const im of kit.imagens) {
    const j = await doc.embedJpg(await im.blob.arrayBuffer());
    doc.addPage([im.largura / 2, im.altura / 2]).drawImage(j, { x: 0, y: 0, width: im.largura / 2, height: im.altura / 2 });
  }
  return new Blob([(await doc.save()) as BlobPart], { type: "application/pdf" });
}

/** Plano B, quando o ChatGPT não enxerga o PDF: as mesmas imagens, em pastas de 10. */
export async function kitEmImagens(kit: Kit): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  kit.imagens.forEach((im, i) => zip.file(`envio_${String(Math.floor(i / 10) + 1).padStart(2, "0")}/${im.nome}`, im.blob));
  return zip.generateAsync({ type: "blob" });
}
