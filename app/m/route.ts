/**
 * /m — a página do celular (Fase 1, 18/12/2026).
 *
 * É uma página pronta, FORA do layout do URBIS: não carrega URBI, SessionTracker nem nada do
 * computador. Sem script embutido, o que permite uma regra de conteúdo (CSP) que bloqueia de
 * verdade, diferente da do computador, que ainda está só avisando.
 * Não traz dado nenhum: quem entrega dado é /api/mobile/*, depois do Face ID.
 */
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

const HTML = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>URBIS</title>
<meta name="robots" content="noindex">
<meta name="color-scheme" content="light dark">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="URBIS">
<link rel="manifest" href="/m/manifest.webmanifest">
<link rel="apple-touch-icon" href="/m/icone-192.png">
<link rel="stylesheet" href="/m/app.css">
</head>
<body>
<main id="app" aria-live="polite">
  <img class="marca" src="/m/icone-192.png" alt="URBIS" width="120" height="120">
  <h1 id="titulo">Verificando…</h1>
  <p id="texto"></p>
  <ol id="passos" hidden></ol>
  <button id="irFila" class="leve" hidden>Minha fila de análise</button>
  <section id="fila" hidden></section>
  <section id="analise" hidden></section>
  <form id="busca" hidden>
    <label for="numero">Número do processo</label>
    <input id="numero" name="numero" type="text" inputmode="numeric" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" maxlength="40" placeholder="Número completo">
    <p class="ajuda">De qualquer assunto. Digite só os números, sem letras.</p>
    <button id="consultar" type="submit">Consultar</button>
  </form>
  <p id="aviso" role="status" hidden></p>
  <section id="resumo" hidden></section>
  <button id="principal" hidden></button>
  <button id="secundario" class="leve" hidden></button>
</main>
<div id="marca" aria-hidden="true" hidden></div>
<div id="cortina" hidden></div>
<script src="/m/webauthn-13.js"></script>
<script src="/m/app.js"></script>
</body>
</html>`;

export function GET() {
  return new Response(HTML, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Content-Security-Policy": CSP, "X-Frame-Options": "DENY" },
  });
}
