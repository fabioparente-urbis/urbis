import type { NextConfig } from "next";

/**
 * Cabeçalhos de proteção — Fase S (17/12/2026).
 *
 * A política de conteúdo (CSP) entra em MODO SÓ AVISO (`Content-Security-Policy-Report-Only`):
 * o navegador não bloqueia nada, só relata o que a regra teria barrado para /api/csp-relatorio
 * (vai para o log do servidor). Depois de conferir os relatos por alguns dias de uso real, a
 * mesma regra passa a bloquear. Pedido do Fábio: nada pode quebrar tela no computador (PDF,
 * mapa, Excel), então nenhuma trava entra sem antes ser observada.
 *
 * Endereços externos usados pelo navegador, levantados no código em 17/12:
 * - unpkg.com: worker do leitor de PDF (pdfjs) — código de terceiro; trocar por cópia local é
 *   recomendação à parte;
 * - *.supabase.co: tela de redefinir senha;
 * - *.r2.cloudflarestorage.com: envio/leitura de arquivos;
 * - generativelanguage.googleapis.com: leituras do Gemini chamadas pela tela.
 *
 * Valendo de verdade já agora, sem risco de quebrar tela: nosniff e Referrer-Policy (este é o
 * padrão dos navegadores atuais, só fica explícito).
 */
const CSP_AVISO = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://unpkg.com",
  "worker-src 'self' blob: https://unpkg.com",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.r2.cloudflarestorage.com https://generativelanguage.googleapis.com https://unpkg.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob:",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "frame-src 'self' blob: data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  "report-uri /api/csp-relatorio",
].join("; ");

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy-Report-Only", value: CSP_AVISO },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
  devIndicators: false,
  // pdfjs-dist não pode ser empacotado no servidor: ele resolve o próprio worker em tempo de
  // execução (`pdf.worker.mjs`) e, dentro do bundle, esse caminho não existe — a leitura da pasta
  // do slot 5 falhava com "Setting up fake worker failed". Fora do bundle, o Node resolve pelo
  // node_modules normalmente.
  // `mupdf` está aqui pela mesma razão: é WASM e carrega `mupdf-wasm.wasm` em tempo de execução.
  // Empacotado, o arquivo não existe no caminho que ele procura. Fora do bundle, o Node resolve
  // pelo node_modules. (WASM, e não binário nativo, é o que torna a rasterização viável na Vercel.)
  serverExternalPackages: ["pdfjs-dist", "mupdf"],
  experimental: {
    serverActions: {
      bodySizeLimit: "200mb",
    },
    middlewareClientMaxBodySize: 200 * 1024 * 1024,
  },
};

export default nextConfig;
