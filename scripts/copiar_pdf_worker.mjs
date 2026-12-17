// Copia o worker do pdfjs para public/pdfjs/ — roda antes de `dev` e de `build`.
//
// POR QUÊ (Fase S, 17/12/2026): o leitor de PDF baixava este arquivo de unpkg.com, um site de
// terceiros. Se o site fosse comprometido, código alheio rodaria dentro do URBIS. Agora o
// arquivo sai do próprio URBIS.
//
// A versão precisa ser EXATAMENTE a do pdfjs que o react-pdf usa (hoje 5.4.296, dentro de
// react-pdf/node_modules), não a do pdfjs-dist do projeto (5.6): versões diferentes = PDF não
// abre. Por isso o caminho é resolvido a partir do react-pdf, e a versão vai no nome do arquivo.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const req = createRequire(import.meta.url);
const raizReactPdf = path.dirname(req.resolve("react-pdf/package.json"));
const reqReactPdf = createRequire(path.join(raizReactPdf, "package.json"));
const pkgPdfjs = reqReactPdf.resolve("pdfjs-dist/package.json");
const versao = JSON.parse(fs.readFileSync(pkgPdfjs, "utf8")).version;
const origem = path.join(path.dirname(pkgPdfjs), "build", "pdf.worker.min.mjs");
const pasta = path.join(process.cwd(), "public", "pdfjs");
fs.mkdirSync(pasta, { recursive: true });
for (const f of fs.readdirSync(pasta)) if (f.startsWith("pdf.worker-")) fs.rmSync(path.join(pasta, f));
const destino = path.join(pasta, `pdf.worker-${versao}.min.mjs`);
fs.copyFileSync(origem, destino);
console.log(`[pdf-worker] ${path.relative(process.cwd(), destino)} (pdfjs ${versao})`);
