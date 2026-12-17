/**
 * Endereço do worker do pdfjs servido pelo próprio URBIS (Fase S, 17/12/2026) — antes vinha de
 * unpkg.com. O arquivo é copiado por scripts/copiar_pdf_worker.mjs antes de `dev`/`build`, com a
 * versão no nome: se o react-pdf for atualizado, a cópia nova acompanha.
 */
export function enderecoPdfWorker(versao: string): string {
  return `/pdfjs/pdf.worker-${versao}.min.mjs`;
}
