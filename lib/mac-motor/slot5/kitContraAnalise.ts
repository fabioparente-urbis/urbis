/**
 * lib/mac-motor/slot5/kitContraAnalise.ts — monta, NO NAVEGADOR, o kit que o analista anexa no
 * ChatGPT. EXCLUSIVO do Slot 5. Nenhum arquivo passa pelo servidor do URBIS.
 *
 * O kit é feito de IMAGENS das folhas, não dos PDFs originais, por dois motivos:
 *   · segurança: CPF, e-mail e telefone saem cobertos por tarja pintada na imagem — não sobra texto
 *     por baixo para copiar, nem metadado do arquivo original;
 *   · confiabilidade: prancha A0 num PDF chega à IA encolhida e ilegível. Aqui a folha grande vai
 *     inteira E em 6 partes ampliadas, cada imagem com um código que prova que foi vista.
 */
import { codigoAleatorio, trechosPessoais, type DocKit, type PaginaKit, type TextoDasFolhas } from "./contraAnaliseGpt";

export type Classe = { tipo: string; situacao: "enviar" | "opcional" | "bloqueado"; porque: string };

/** Pela regra mais cautelosa primeiro: documento pessoal nunca vai, mesmo que o nome cite "projeto". */
export function classificarArquivo(nome: string): Classe {
  const n = nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/\bcnh\b|identidade|\brg\b|\bcpf\b|pessoa fisica|contrato|estatuto|\balt\b|alteracao|procura|relatorio.*ass|requerimento|declaracao|casamento|obito|comprovante|cnpj/.test(n)) {
    return { tipo: "Documento pessoal ou societário", situacao: "bloqueado", porque: "tem dado pessoal e o checklist não precisa dele" };
  }
  if (/matricula|certidao.*(imovel|registro)/.test(n)) {
    return { tipo: "Certidão de matrícula", situacao: "bloqueado", porque: "traz CPF e nome de antigos donos. Digite só as medidas do lote, no campo abaixo" };
  }
  if (/despacho|cheadv|parecer/.test(n)) return { tipo: "Despacho", situacao: "opcional", porque: "só se fizer diferença" };
  if (/uso.{0,4}(do|de).{0,2}solo|\buds\b/.test(n)) return { tipo: "Uso do Solo", situacao: "enviar", porque: "" };
  if (/atendimento|alvara mais facil/.test(n)) return { tipo: "Tela do Atendimento", situacao: "enviar", porque: "" };
  if (/\brrt\b/.test(n)) return { tipo: "RRT", situacao: "enviar", porque: "" };
  if (/\bart\b/.test(n)) return { tipo: "ART", situacao: "enviar", porque: "" };
  if (/corredor|comaer|aeronaut/.test(n)) return { tipo: "Certidão ou parecer de órgão", situacao: "enviar", porque: "" };
  if (/prancha|projeto|\barq\b|_arq|\bpap\b|pap-|planta/.test(n)) return { tipo: "Projeto arquitetônico (pranchas)", situacao: "enviar", porque: "" };
  return { tipo: "Outro documento", situacao: "opcional", porque: "veja se tem dado pessoal antes de incluir" };
}

export type Imagem = { nome: string; blob: Blob; largura: number; altura: number };
export type Kit = { docs: DocKit[]; paginas: PaginaKit[]; textos: TextoDasFolhas; imagens: Imagem[]; tarjas: number; semTexto: string[] };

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
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()), isEvalSupported: false }).promise;
    try {
      kit.docs.push({ id, tipo, folhas: pdf.numPages, nome: arquivo.name });
      kit.textos[id] = [];
      let letras = 0;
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
        kit.textos[id].push(texto); letras += texto.replace(/\s/g, "").length;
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
          kit.paginas.push({ doc: id, folha: f, parte: p, partes: cortes.length - 1, codigo });
          kit.imagens.push({ nome: `${id}_folha${f}_${p}.jpg`, blob: im.blob, largura: im.w, altura: im.h });
        }
        c.width = 0; pag.cleanup();
      }
      // Folha digitalizada não tem texto: o URBIS não consegue achar o que tarjar nela.
      if (letras < 40 * pdf.numPages) kit.semTexto.push(id);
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

export type Candidato = { arquivo: File; caminho: string; classe: Classe; marcado: boolean };

/** Lista os PDFs da pasta e já marca os prováveis: a subpasta "LER NO URBIS" manda; sem ela, o mais
 * novo de cada tipo. A escolha final é sempre do analista. */
export function escolherArquivos(arquivos: File[]): Candidato[] {
  const lista = arquivos
    .filter((a) => /\.pdf$/i.test(a.name) && !a.name.startsWith("._"))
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
