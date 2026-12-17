// URBIS MOBILE — Fase 0: prova de Face ID/digital (passkey) em aparelho real.
//
// ISOLADO DE PROPÓSITO (docs/URBIS_MOBILE_PLANO.md, seção 6): não importa nada do URBIS, não lê
// .env, não toca no banco. Usuário único de teste ("teste-fase0"). Os cadastros ficam num arquivo
// local (dados-teste.json, fora do git) só para sobreviver a um reinício durante o teste.
//
// O que se mede aqui:
//  1. instala na tela de início (manifest + modo standalone);
//  2. cadastra passkey e abre com Face ID/digital (userVerification obrigatório);
//  3. recusa sem a confirmação;
//  4. derrubar de longe (rota de administração com chave impressa só no terminal);
//  5. o que fica guardado no aparelho (relatório enviado pela própria página);
//  6. se a passkey é sincronizável (iCloud/Google) — flags BE/BS que o aparelho devolve.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PORTA = Number(process.env.PORTA || 3930);
const ARQ_DADOS = path.join(DIR, "dados-teste.json");
const ARQ_LOG = path.join(DIR, "relatorios.log");
const SESSAO_HORAS = 12; // decisão 2 do plano
const OCIOSO_MIN = 5; // decisão 3: Face ID de novo após 5 min parado
const CHAVE_ADMIN = crypto.randomBytes(12).toString("hex");

/** @type {{ credenciais: any[], revogadas: string[] }} */
let dados = { credenciais: [], revogadas: [] };
try { dados = JSON.parse(fs.readFileSync(ARQ_DADOS, "utf8")); } catch {}
const salvar = () => fs.writeFileSync(ARQ_DADOS, JSON.stringify(dados, null, 2));

const sessoes = new Map(); // token -> { criada, ultimoUso, credId }
const desafios = new Map(); // id -> { desafio, criado }

function log(tipo, obj) {
  const linha = `${new Date().toISOString()} ${tipo} ${JSON.stringify(obj)}\n`;
  fs.appendFileSync(ARQ_LOG, linha);
  console.log(linha.trim());
}

function origemDe(req) {
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
  const proto = String(req.headers["x-forwarded-proto"] || "https").split(",")[0].trim();
  return { rpID: host.replace(/:\d+$/, ""), origin: `${proto}://${host}` };
}

function cookies(req) {
  return Object.fromEntries(
    String(req.headers.cookie || "").split(";").map((c) => c.trim().split("=")).filter((p) => p[0]),
  );
}

function json(res, status, corpo, extra = {}) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", ...extra });
  res.end(JSON.stringify(corpo));
}

async function corpo(req) {
  let t = "";
  for await (const p of req) { t += p; if (t.length > 200_000) break; }
  try { return JSON.parse(t || "{}"); } catch { return {}; }
}

function sessaoValida(req) {
  const tok = cookies(req).f0_sessao;
  const s = tok && sessoes.get(tok);
  if (!s) return { ok: false, motivo: "sem_sessao" };
  const agora = Date.now();
  if (dados.revogadas.includes(s.credId)) { sessoes.delete(tok); return { ok: false, motivo: "aparelho_derrubado" }; }
  if (agora - s.criada > SESSAO_HORAS * 3600_000) { sessoes.delete(tok); return { ok: false, motivo: "sessao_vencida" }; }
  if (agora - s.ultimoUso > OCIOSO_MIN * 60_000) { sessoes.delete(tok); return { ok: false, motivo: "parado_5min" }; }
  s.ultimoUso = agora;
  return { ok: true, s };
}

const COOKIE = (nome, valor, maxAge) =>
  `${nome}=${valor}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;

const ESTATICOS = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/manifest.webmanifest": ["manifest.webmanifest", "application/manifest+json"],
  "/icone-192.png": ["icone-192.png", "image/png"],
  "/icone-512.png": ["icone-512.png", "image/png"],
  "/sw.js": ["sw.js", "text/javascript"],
  "/webauthn.js": ["../node_modules/@simplewebauthn/browser/dist/bundle/index.umd.min.js", "text/javascript"],
};

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const { rpID, origin } = origemDe(req);
  // Registro de todo pedido (17/12): sem ele não dava para ver recusas e consultas de sessão.
  res.on("finish", () => {
    if (url.pathname.startsWith("/admin/") || /\.(png|js|webmanifest)$/.test(url.pathname)) return;
    log("PEDIDO", { metodo: req.method, rota: url.pathname, status: res.statusCode, celular: /iPhone|Android/.test(String(req.headers["user-agent"])) });
  });
  try {
    if (req.method === "GET" && ESTATICOS[url.pathname]) {
      const [arq, tipo] = ESTATICOS[url.pathname];
      res.writeHead(200, { "Content-Type": tipo, "Cache-Control": "no-store" });
      return res.end(fs.readFileSync(path.join(DIR, "publico", arq)));
    }

    // ── cadastro da passkey ──
    if (url.pathname === "/api/cadastro/opcoes" && req.method === "POST") {
      const opcoes = await generateRegistrationOptions({
        rpName: "URBIS Mobile — teste Fase 0",
        rpID,
        userName: "teste-fase0",
        userDisplayName: "Teste Fase 0",
        attestationType: "none",
        authenticatorSelection: { residentKey: "required", userVerification: "required", authenticatorAttachment: "platform" },
        excludeCredentials: dados.credenciais.filter((c) => c.rpID === rpID && !dados.revogadas.includes(c.id)).map((c) => ({ id: c.id, transports: c.transports })),
      });
      const id = crypto.randomUUID();
      desafios.set(id, { desafio: opcoes.challenge, criado: Date.now() });
      return json(res, 200, opcoes, { "Set-Cookie": COOKIE("f0_desafio", id, 300) });
    }
    if (url.pathname === "/api/cadastro/verificar" && req.method === "POST") {
      const d = desafios.get(cookies(req).f0_desafio);
      if (!d) return json(res, 400, { ok: false, erro: "desafio vencido" });
      const b = await corpo(req);
      const v = await verifyRegistrationResponse({ response: b.resposta, expectedChallenge: d.desafio, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true });
      desafios.delete(cookies(req).f0_desafio);
      if (!v.verified) return json(res, 400, { ok: false, erro: "não verificado" });
      const info = v.registrationInfo;
      const cred = {
        id: info.credential.id,
        publicKey: Buffer.from(info.credential.publicKey).toString("base64url"),
        counter: info.credential.counter,
        transports: info.credential.transports || b.resposta?.response?.transports || [],
        rpID,
        tipo: info.credentialDeviceType, // singleDevice | multiDevice (sincronizável)
        copiadaNaNuvem: info.credentialBackedUp,
        aparelho: String(req.headers["user-agent"] || "").slice(0, 200),
        criada: new Date().toISOString(),
      };
      dados.credenciais.push(cred);
      salvar();
      log("CADASTRO", { credId: cred.id.slice(0, 12), tipo: cred.tipo, copiadaNaNuvem: cred.copiadaNaNuvem, transports: cred.transports, aparelho: cred.aparelho });
      return json(res, 200, { ok: true, tipo: cred.tipo, copiadaNaNuvem: cred.copiadaNaNuvem });
    }

    // ── abrir com Face ID/digital ──
    if (url.pathname === "/api/entrar/opcoes" && req.method === "POST") {
      const validas = dados.credenciais.filter((c) => c.rpID === rpID && !dados.revogadas.includes(c.id));
      if (!validas.length) return json(res, 404, { ok: false, erro: "nenhuma passkey ativa — cadastre primeiro" });
      const opcoes = await generateAuthenticationOptions({ rpID, userVerification: "required", allowCredentials: validas.map((c) => ({ id: c.id, transports: c.transports })) });
      const id = crypto.randomUUID();
      desafios.set(id, { desafio: opcoes.challenge, criado: Date.now() });
      return json(res, 200, opcoes, { "Set-Cookie": COOKIE("f0_desafio", id, 300) });
    }
    if (url.pathname === "/api/entrar/verificar" && req.method === "POST") {
      const d = desafios.get(cookies(req).f0_desafio);
      if (!d) return json(res, 400, { ok: false, erro: "desafio vencido" });
      const b = await corpo(req);
      const cred = dados.credenciais.find((c) => c.id === b.resposta?.id);
      if (!cred) return json(res, 404, { ok: false, erro: "passkey desconhecida" });
      if (dados.revogadas.includes(cred.id)) { log("RECUSADO_REVOGADA", { credId: cred.id.slice(0, 12) }); return json(res, 403, { ok: false, erro: "aparelho derrubado" }); }
      const v = await verifyAuthenticationResponse({
        response: b.resposta, expectedChallenge: d.desafio, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
        credential: { id: cred.id, publicKey: Buffer.from(cred.publicKey, "base64url"), counter: cred.counter, transports: cred.transports },
      });
      desafios.delete(cookies(req).f0_desafio);
      if (!v.verified) { log("RECUSADO", { credId: cred.id.slice(0, 12) }); return json(res, 401, { ok: false, erro: "não verificado" }); }
      cred.counter = v.authenticationInfo.newCounter; salvar();
      const tok = crypto.randomBytes(24).toString("base64url");
      sessoes.set(tok, { criada: Date.now(), ultimoUso: Date.now(), credId: cred.id });
      log("ENTROU", { credId: cred.id.slice(0, 12), userVerified: v.authenticationInfo.userVerified, copiadaNaNuvem: v.authenticationInfo.credentialBackedUp });
      return json(res, 200, { ok: true, userVerified: v.authenticationInfo.userVerified }, { "Set-Cookie": COOKIE("f0_sessao", tok, SESSAO_HORAS * 3600) });
    }

    if (url.pathname === "/api/sessao") {
      const v = sessaoValida(req);
      if (!v.ok) return json(res, 401, v);
      return json(res, 200, { ok: true, conteudo: "Conteúdo de teste — nenhum dado do URBIS.", minutosSessao: Math.round((Date.now() - v.s.criada) / 60000) });
    }
    if (url.pathname === "/api/sair" && req.method === "POST") {
      sessoes.delete(cookies(req).f0_sessao);
      return json(res, 200, { ok: true }, { "Set-Cookie": COOKIE("f0_sessao", "", 0) });
    }
    if (url.pathname === "/api/relatorio" && req.method === "POST") {
      log("RELATORIO", await corpo(req));
      return json(res, 200, { ok: true });
    }

    // ── administração (chave só no terminal) ──
    if (url.pathname.startsWith("/admin/")) {
      if (url.searchParams.get("chave") !== CHAVE_ADMIN) return json(res, 403, { ok: false });
      if (url.pathname === "/admin/estado") {
        return json(res, 200, { credenciais: dados.credenciais.map((c) => ({ id: c.id.slice(0, 12), tipo: c.tipo, copiadaNaNuvem: c.copiadaNaNuvem, revogada: dados.revogadas.includes(c.id), aparelho: c.aparelho })), sessoesAtivas: sessoes.size });
      }
      if (url.pathname === "/admin/derrubar" && req.method === "POST") {
        for (const c of dados.credenciais) if (!dados.revogadas.includes(c.id)) dados.revogadas.push(c.id);
        salvar();
        const n = sessoes.size; sessoes.clear();
        log("DERRUBADO", { credenciais: dados.revogadas.length, sessoesEncerradas: n });
        return json(res, 200, { ok: true, sessoesEncerradas: n });
      }
    }
    json(res, 404, { ok: false });
  } catch (e) {
    log("ERRO", { rota: url.pathname, msg: String(e?.message || e) });
    json(res, 500, { ok: false, erro: String(e?.message || e) });
  }
});

servidor.listen(PORTA, "127.0.0.1", () => {
  console.log(`Fase 0 em http://127.0.0.1:${PORTA}`);
  console.log(`CHAVE_ADMIN=${CHAVE_ADMIN}`);
});
