// Prova do URBIS Mobile (Fases 1 e 2) — ataques e caminho normal, de ponta a ponta.
//   npx tsx scripts/testar_mobile.mts
// NÃO TOCA EM PRODUÇÃO: sobe o URBIS local apontando para um Supabase de mentira, em memória, e usa
// um autenticador de software no lugar do Face ID. As chaves abaixo são falsas.
import http from "node:http";
import crypto from "node:crypto";
import { spawn } from "node:child_process";

const PORTA = 3941, PORTA_BD = 3942, URL_APP = `http://localhost:${PORTA}`;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- linhas soltas do banco de mentira
type Linha = Record<string, any>;
const agora = () => new Date().toISOString();
const ADM = crypto.randomUUID(), ANA = crypto.randomUUID();
const BIA = crypto.randomUUID(), CAI = crypto.randomUUID(), DUD = crypto.randomUUID(), INA = crypto.randomUUID();
const diasAtras = (n: number) => new Date(Date.now() - n * 86_400_000 - 60_000).toISOString();
// Dados-armadilha: nada disto pode aparecer em resposta nenhuma do celular.
const PROIBIDOS = ["123.456.789-09", "12345678909", "Rua Secreta", "998.877.0001", "62999990000", "Fulano Procurador"];
const proc = (codigo: string, analista_id: string, extra: Linha = {}): Linha => ({
  id: crypto.randomUUID(), codigo, analista_id, tipo_processo: "regularizacao", criado_em: diasAtras(40), excluido_em: null, lip_incompleto: false, tags: [],
  assuntos: { nome: "Regularização SEI" }, pag: null, prop: { valor: "MARIA DE TESTE CPF: 123.456.789-09" },
  dados: { cpf: { valor: "123.456.789-09" }, endereco: { valor: "Rua Secreta, 10" }, iptu: { valor: "998.877.0001" }, telefone: { valor: "62999990000" }, procurador: { valor: "Fulano Procurador" } }, ...extra,
});
const bd: Record<string, Linha[]> = {
  usuarios: [
    { id: ADM, nome: "Admin Teste", email: "adm@exemplo.test", perfil: "Administrador", perfis: ["Administrador"], status: "Ativo", gerencia: null },
    { id: ANA, nome: "Ana Teste", email: "ana@exemplo.test", perfil: "Analista", perfis: ["Analista"], status: "Ativo", gerencia: null },
    ...[[BIA, "Bia"], [CAI, "Caio"], [DUD, "Duda"], [INA, "Ina"]].map(([id, nome]) => ({ id, nome: nome + " Teste", email: nome + "@exemplo.test", perfil: "Analista", perfis: ["Analista"], status: id === INA ? "Inativo" : "Ativo", gerencia: null })),
  ],
  mobile_config: [{ id: 1, ativo: false, analise_ativo: false, analise_teto: 3 }], mobile_autorizados: [], mobile_analistas: [], mobile_liberacoes: [], mobile_alteracoes: [], mac_historico: [],
  // Checklist mínimo do Slot 5, só para a tela do MAC abrir no modo --ver.
  mac_checklist_modelos: [{ id: "mod-s5", tipo_processo: "slot_05", dono_id: null }],
  mac_checklist_itens: [1, 2, 3].map((n) => ({ id: "it" + n, modelo_id: "mod-s5", texto: `Item de teste ${n}`, grupo: "Geral", ordem: n, ref: null, ativo: true })), mobile_convites: [], mobile_aparelhos: [],
  mobile_desafios: [], mobile_sessoes: [], auditoria_eventos: [], admin_auditoria: [],
  processos: [
    proc("25.5.000000001-1", ANA),
    proc("25.5.000000002-2", ADM),
    proc("25.5.000000003-3", ANA, { excluido_em: agora() }),
    proc("25.5.000000004-4", ANA, { tags: [{ tipo: "laudo", numero_analise: 1, criado_em: diasAtras(7) }] }),
    proc("25.5.000000005-5", ANA, { lip_incompleto: true, prop: { valor: "X" } }),
    proc("12345", ANA, { assuntos: { nome: "Aprovação de Projeto" }, tipo_processo: "slot_05" }),
    proc("25.51.00000000-9", ANA), proc("25.5.100000000-9", ANA, { assuntos: { nome: "Aceite SEI" } }),
    proc("PED-2027/00123-A", ANA, { assuntos: { nome: "Regularização PED" }, tipo_processo: "slot_03" }),
    proc("7654321", ANA, { assuntos: { nome: "Aprovação de Projeto" } }), proc("7654322", ANA), // mesmo formato, assuntos diferentes
    proc("2027/123.0000045678-90", ANA), proc("27.123.000000456-7", ANA), // formatos que o SEI ainda não usa
  ],
  vw_bdi_campos_criticos: [{ codigo: "25.5.000000005-5", campos_vazios: 3, campos_em_x: 0, campos_totais: 10 }],
  analises_mac: [
    { processo_codigo: "25.5.000000001-1", numero_analise: 1, status: "em_andamento", numero_despacho: "1500", numero_parecer: null, mac_carregado: true, criado_em: diasAtras(30), excluido_em: null },
    { processo_codigo: "25.5.000000001-1", numero_analise: 2, status: "em_andamento", numero_despacho: null, numero_parecer: null, mac_carregado: false, criado_em: diasAtras(1), excluido_em: null },
    { processo_codigo: "12345", numero_analise: 1, status: "em_andamento", numero_despacho: null, numero_parecer: null, mac_carregado: true, criado_em: diasAtras(3), excluido_em: null },
  ],
  vw_bdi_aguardando_retorno: [{ processo_codigo: "25.5.000000001-1", situacao: "ainda aguardando", dias_aguardando_retorno: 12.7 }],
  mdp_registros: [
    { processo_codigo: "25.5.000000001-1", tipo: "interno", numero: "90", data_despacho: "02/12/2026", criado_em: diasAtras(1), conteudo: { cpf: "123.456.789-09" } },
    { processo_codigo: "25.5.000000001-1", tipo: "despacho", numero: "1500", data_despacho: "05/12/2026", criado_em: diasAtras(12), conteudo: { cpf: "123.456.789-09" } },
  ],
};
const PADRAO: Record<string, () => Linha> = {
  mobile_convites: () => ({ usado_em: null }),
  mobile_aparelhos: () => ({ situacao: "pendente", ultimo_uso: null }),
  mobile_desafios: () => ({ usado_em: null }),
  mobile_sessoes: () => ({ ultimo_uso: agora(), encerrada_em: null }),
  mobile_liberacoes: () => ({ retirada_em: null, retirada_por: null }),
};
const cmp = (a: string, b: string) => (isNaN(Date.parse(b)) ? (a < b ? -1 : a > b ? 1 : 0) : Date.parse(a) - Date.parse(b));
function filtra(linhas: Linha[], q: URLSearchParams) {
  const valor = (l: Linha, c: string) => (c.includes("->>") ? (l[c.split("->>")[0]]?.[c.split("->>")[1]] ?? null) : l[c]);
  const achadas = linhas.filter((r) => [...q].every(([c, v]) => {
    if (["select", "order", "limit", "on_conflict", "columns"].includes(c)) return true;
    const l: Linha = { [c]: valor(r, c) };
    const [op, ...resto] = v.split("."); const x = resto.join(".");
    if (op === "eq") return String(l[c]) === x;
    if (op === "neq") return String(l[c]) !== x;
    if (op === "is") return (l[c] ?? null) === null;
    if (op === "gt") return cmp(l[c], x) > 0;
    if (op === "gte") return cmp(l[c], x) >= 0;
    if (op === "match") return new RegExp(x).test(String(l[c]));
    if (op === "lt") return cmp(l[c], x) < 0;
    if (op === "lte") return cmp(l[c], x) <= 0;
    if (op === "in") return x.slice(1, -1).split(",").map((s) => s.replace(/"/g, "")).includes(String(l[c]));
    if (v === "not.is.null") return l[c] != null;
    throw new Error("filtro não simulado: " + v);
  }));
  const [col, dir] = (q.get("order") ?? "").split(".");
  if (col) achadas.sort((a, b) => cmp(a[col], b[col]) * (dir === "desc" ? -1 : 1));
  return q.get("limit") ? achadas.slice(0, Number(q.get("limit"))) : achadas;
}
const falso = http.createServer(async (req, res) => {
  const u = new URL(req.url!, "http://x"); let t = ""; for await (const p of req) t += p;
  const envia = (s: number, c: unknown, h = {}) => { res.writeHead(s, { "Content-Type": "application/json", ...h }); res.end(c === null ? "" : JSON.stringify(c)); };
  if (u.pathname === "/auth/v1/user") {
    const m = { "tok-adm": "adm@exemplo.test", "tok-ana": "ana@exemplo.test", "tok-bia": "Bia@exemplo.test" }[(req.headers.authorization ?? "").replace("Bearer ", "")];
    return m ? envia(200, { id: crypto.randomUUID(), email: m, aud: "authenticated" }) : envia(401, { msg: "invalido" });
  }
  const tab = u.pathname.replace("/rest/v1/", ""); const linhas = bd[tab];
  if (!linhas) return envia(404, { message: "sem tabela " + tab });
  let alvo: Linha[];
  if (req.method === "POST") {
    alvo = [JSON.parse(t)].flat().map((l) => ({ id: crypto.randomUUID(), criado_em: agora(), ...PADRAO[tab]?.(), ...l }));
    if (tab === "mobile_aparelhos" && linhas.some((l) => l.credencial_id === alvo[0].credencial_id || l.convite_id === alvo[0].convite_id)) return envia(409, { message: "unico" });
    // Chave primária: autorizar de novo (upsert) substitui, como no banco real.
    if (tab === "mobile_autorizados" || tab === "mobile_analistas") bd[tab] = linhas.filter((l) => l.usuario_id !== alvo[0].usuario_id);
    bd[tab].push(...alvo);
  } else {
    alvo = filtra(linhas, u.searchParams);
    if (req.method === "PATCH") { const m = JSON.parse(t); alvo.forEach((l) => Object.assign(l, m)); }
    if (req.method === "DELETE") bd[tab] = linhas.filter((l) => !alvo.includes(l));
  }
  const saida = alvo.map((l) => tab === "mobile_sessoes" ? { ...l, mobile_aparelhos: bd.mobile_aparelhos.find((a) => a.id === l.aparelho_id) }
    : tab === "mobile_aparelhos" ? { ...l, mobile_convites: bd.mobile_convites.find((c) => c.id === l.convite_id) } : l);
  if (req.method === "HEAD") { res.writeHead(200, { "Content-Range": `0-0/${alvo.length}` }); return res.end(); }
  if (String(req.headers.accept).includes("pgrst.object")) return saida.length === 1 ? envia(200, saida[0]) : envia(406, { code: "PGRST116", details: "The result contains 0 rows", message: "0 rows" });
  envia(200, saida);
}).listen(PORTA_BD);

// ── autenticador de software ──
const sha = (b: crypto.BinaryLike) => crypto.createHash("sha256").update(b).digest();
const b64 = (b: Buffer) => b.toString("base64url");
class Celular {
  id = crypto.randomBytes(16); par = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  dados(tipo: string, desafio: string, origem: string) { return Buffer.from(JSON.stringify({ type: tipo, challenge: desafio, origin: origem, crossOrigin: false })); }
  cadastrar(desafio: string, { origem = URL_APP, flags = 0x45 } = {}) {
    const j = this.par.publicKey.export({ format: "jwk" });
    const cose = Buffer.concat([Buffer.from("a5010203262001215820", "hex"), Buffer.from(j.x!, "base64url"), Buffer.from("225820", "hex"), Buffer.from(j.y!, "base64url")]);
    const ad = Buffer.concat([sha("localhost"), Buffer.from([flags]), Buffer.alloc(4), Buffer.alloc(16), Buffer.from([0, 16]), this.id, cose]);
    const att = Buffer.concat([Buffer.from([0xa3, 0x63]), Buffer.from("fmt"), Buffer.from([0x64]), Buffer.from("none"), Buffer.from([0x67]), Buffer.from("attStmt"), Buffer.from([0xa0, 0x68]), Buffer.from("authData"), Buffer.from([0x58, ad.length]), ad]);
    return { id: b64(this.id), rawId: b64(this.id), type: "public-key", clientExtensionResults: {}, response: { clientDataJSON: b64(this.dados("webauthn.create", desafio, origem)), attestationObject: b64(att), transports: ["internal"] } };
  }
  assinar(desafio: string, { origem = URL_APP, flags = 0x05 } = {}) {
    const ad = Buffer.concat([sha("localhost"), Buffer.from([flags]), Buffer.alloc(4)]); const cd = this.dados("webauthn.get", desafio, origem);
    return { id: b64(this.id), rawId: b64(this.id), type: "public-key", clientExtensionResults: {}, response: { authenticatorData: b64(ad), clientDataJSON: b64(cd), signature: b64(crypto.sign("sha256", Buffer.concat([ad, sha(cd)]), this.par.privateKey)) } };
  }
}

let total = 0, falhas = 0;
const ok = (nome: string, c: boolean, extra: unknown = "") => { total++; if (!c) falhas++; console.log(`  ${c ? "ok   " : "FALHA"} ${nome}${c ? "" : " — " + JSON.stringify(extra)}`); };
async function ch(rota: string, { corpo, cookie = "", origem = URL_APP, metodo }: { corpo?: unknown; cookie?: string; origem?: string; metodo?: string } = {}) {
  const r = await fetch(URL_APP + rota, { method: metodo ?? (corpo === undefined ? "GET" : "POST"), redirect: "manual", headers: { cookie, origin: origem, "x-forwarded-for": "10.0.0.1", ...(corpo !== undefined ? { "content-type": "application/json" } : {}) }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({})); return { s: r.status, j, set: r.headers.get("set-cookie") ?? "", h: r.headers };
}
const adm = "urbis_token=tok-adm", ana = "urbis_token=tok-ana", bia = "urbis_token=tok-bia";
const painel = (r: string, corpo: unknown, cookie = adm) => ch("/api/mobile-painel/" + r, { corpo, cookie });
/** O QR é imagem: para o teste, troca o hash do último convite por um código conhecido. */
async function convite(cookie = ana) {
  const r = await painel("convite", {}, cookie); const codigo = crypto.randomBytes(32).toString("base64url");
  if (r.j.ok) bd.mobile_convites.at(-1)!.token_hash = sha(codigo).toString("hex");
  return { r, codigo };
}
async function cadastrar(c: Celular, codigo: string, op = {}) {
  const o = await ch("/api/mobile/cadastro/opcoes", { corpo: { codigo } }); if (!o.j.ok) return o;
  return ch("/api/mobile/cadastro/verificar", { corpo: { codigo, desafioId: o.j.desafioId, resposta: c.cadastrar(o.j.opcoes.challenge, op) } });
}
async function entrar(c: Celular, op = {}) {
  const o = await ch("/api/mobile/entrar/opcoes", { corpo: {} }); if (!o.j.ok) return { ...o, ck: "", corpo: {} };
  const corpo = { desafioId: o.j.desafioId, resposta: c.assinar(o.j.opcoes.challenge, op) };
  const r = await ch("/api/mobile/entrar/verificar", { corpo }); return { ...r, ck: r.set.split(";")[0], corpo };
}
const sessao = (cookie: string) => ch("/api/mobile/sessao", { cookie });

const app = spawn("node", ["node_modules/next/dist/bin/next", "dev", "-p", String(PORTA)], { stdio: "ignore", env: { ...process.env, PORT: String(PORTA), NEXT_PUBLIC_SUPABASE_URL: `http://localhost:${PORTA_BD}`, NEXT_PUBLIC_SUPABASE_ANON_KEY: "falsa", SUPABASE_SERVICE_ROLE_KEY: "falsa", RESEND_API_KEY: "", MOBILE_RP_ID: "", MOBILE_ORIGEM: "" } });
try {
  for (let i = 0; i < 60; i++) { if (await fetch(URL_APP + "/m").then((r) => r.ok).catch(() => false)) break; await new Promise((r) => setTimeout(r, 500)); }
  const c1 = new Celular();

  console.log("\n── nasce desligado ──");
  ok("entrar recusado com o Mobile desligado", (await entrar(c1)).j.erro === "MOBILE_DESLIGADO");
  ok("QR recusado com o Mobile desligado", (await convite()).r.j.erro === "MOBILE_DESLIGADO");
  ok("analista não liga o Mobile", (await painel("config", { ativo: true }, ana)).s === 403);
  ok("anônimo não liga o Mobile", (await painel("config", { ativo: true }, "")).s === 401);
  ok("administrador liga", (await painel("config", { ativo: true })).j.ok === true);
  ok("pessoa não autorizada não gera QR", (await convite()).r.j.erro === "SEM_ACESSO");
  ok("analista não autoriza a si mesma", (await painel("autorizar", { usuarioId: ANA, autorizado: true }, ana)).s === 403);
  ok("administrador autoriza", (await painel("autorizar", { usuarioId: ANA, autorizado: true })).j.ok === true);

  console.log("\n── QR e cadastro ──");
  const q0 = await convite(); ok("QR sai como imagem", String(q0.r.j.qr).startsWith("data:image/png"), q0.r);
  const q1 = await convite();
  ok("QR novo cancela o anterior", (await cadastrar(c1, q0.codigo)).j.erro === "QR_INVALIDO");
  ok("código inventado recusado", (await cadastrar(c1, crypto.randomBytes(32).toString("base64url"))).j.erro === "QR_INVALIDO");
  ok("cadastro sem Face ID (verificação ausente) recusado", (await cadastrar(c1, q1.codigo, { flags: 0x41 })).j.erro === "NAO_CONFERIDO");
  ok("cadastro vindo de página falsa recusado", (await cadastrar(c1, q1.codigo, { origem: "https://falso.test" })).j.erro === "NAO_CONFERIDO");
  const cad = await cadastrar(c1, q1.codigo);
  ok("cadastro normal aceito, sem abrir sessão", cad.j.ok === true && !cad.set, cad);
  ok("mesmo QR não serve de novo", (await cadastrar(new Celular(), q1.codigo)).j.erro === "QR_INVALIDO");
  const q2 = await convite(); bd.mobile_convites.at(-1)!.expira_em = new Date(Date.now() - 1000).toISOString();
  ok("QR vencido recusado", (await cadastrar(new Celular(), q2.codigo)).j.erro === "QR_INVALIDO");

  console.log("\n── aprovação ──");
  const ap1 = bd.mobile_aparelhos[0];
  ok("Face ID certo não abre antes da aprovação", (await entrar(c1)).j.erro === "AGUARDANDO_APROVACAO");
  ok("a dona não aprova o próprio celular", (await painel("aparelho", { id: ap1.id, acao: "aprovar" }, ana)).s === 403);
  ok("página de outro site não aprova (origem)", (await ch("/api/mobile-painel/aparelho", { corpo: { id: ap1.id, acao: "aprovar" }, cookie: adm, origem: "https://falso.test" })).s === 403);
  ok("administrador aprova", (await painel("aparelho", { id: ap1.id, acao: "aprovar" })).j.ok === true);

  console.log("\n── entrada ──");
  ok("celular desconhecido recusado", (await entrar(new Celular())).j.erro === "NAO_CONFERIDO");
  const ladrao = new Celular(); ladrao.id = c1.id;
  ok("credencial certa com chave de outro recusada", (await entrar(ladrao)).j.erro === "NAO_CONFERIDO");
  ok("sem Face ID recusado", (await entrar(c1, { flags: 0x01 })).j.erro === "NAO_CONFERIDO");
  ok("assinatura feita em página falsa recusada", (await entrar(c1, { origem: "https://falso.test" })).j.erro === "NAO_CONFERIDO");
  const e1 = await entrar(c1);
  ok("Face ID abre", e1.j.ok === true, e1);
  ok("cookie só do celular: HttpOnly, Secure, Strict, só /api/mobile", /urbis_mobile=/.test(e1.set) && /HttpOnly/i.test(e1.set) && /Secure/i.test(e1.set) && /SameSite=strict/i.test(e1.set) && /Path=\/api\/mobile;/i.test(e1.set + ";"), e1.set);
  ok("token não fica em claro no banco", !bd.mobile_sessoes.some((s) => e1.ck.includes(s.token_hash)));
  ok("prova do Face ID não serve duas vezes", (await ch("/api/mobile/entrar/verificar", { corpo: e1.corpo })).j.erro === "DESAFIO_INVALIDO");
  const s1 = await sessao(e1.ck);
  ok("sessão responde só nome, aparelho, prazo e nível, sem guardar", s1.j.nome === "Ana Teste" && Object.keys(s1.j).sort().join() === "aparelho,expiraEm,nivel,nome,ok" && s1.h.get("cache-control") === "no-store", s1.j);

  console.log("\n── separação computador × celular ──");
  const tok = e1.ck.split("=")[1];
  for (const [m, r] of [["GET", "/api/logradouros"], ["GET", "/api/numeracao/proximo?tipo=despacho"], ["POST", "/api/mac/slot-05/analise"], ["POST", "/api/regularizacao-sei/lip/s1"], ["GET", "/api/mobile-painel/estado"], ["GET", "/api/processos"]])
    ok(`sessão de celular recusada em ${r.split("?")[0]}`, (await ch(r, { metodo: m, corpo: m === "POST" ? {} : undefined, cookie: e1.ck })).s === 401);
  ok("token do celular no cookie do computador recusado", (await ch("/api/logradouros", { cookie: "urbis_token=" + tok })).s === 401);
  ok("sessão do computador não abre rota do celular", (await sessao(adm)).j.erro === "SEM_SESSAO");

  console.log("\n── consulta de processo (Fase 2) ──");
  const proc1 = (numero: unknown, cookie = e1.ck, origem = URL_APP) => ch("/api/mobile/processo", { corpo: { numero }, cookie, origem });
  const req1 = (numero: unknown, cookie = e1.ck) => ch("/api/mobile/requerente", { corpo: { numero }, cookie });
  const folga = () => { bd.auditoria_eventos = bd.auditoria_eventos.filter((x) => !["MOBILE_CONSULTA", "MOBILE_NOME_VISTO"].includes(x.acao)); };
  const c1r = await proc1("25.5.000000001-1"); const r1 = c1r.j.processo;
  ok("resumo certo", r1?.situacao === "Aguardando retorno do interessado" && r1.tempo.dias === 12 && r1.analista === "Ana Teste" && r1.assunto === "Regularização SEI", c1r);
  ok("último documento é o de data mais recente", r1?.ultimoDocumento?.tipo === "Despacho" && r1.ultimoDocumento.numero === "1500" && r1.ultimoDocumento.data === "2026-12-05", r1?.ultimoDocumento);
  ok("só os campos combinados saem", Object.keys(r1 ?? {}).sort().join() === "analista,assunto,numero,situacao,tempo,ultimoDocumento", r1);
  ok("CPF, endereço, IPTU, telefone e nome não saem no resumo", ![...PROIBIDOS, "MARIA"].some((x) => JSON.stringify(c1r.j).includes(x)));
  ok("resposta não pode ser guardada", c1r.h.get("cache-control") === "no-store");
  ok("aceita sem pontos e traço, e com vírgula do iPhone", (await proc1("2550000000011")).j.processo?.numero === "25.5.000000001-1" && (await proc1("25,5,000000001-1")).j.processo?.numero === "25.5.000000001-1");
  ok("laudo: encerrado há 7 dias", (await proc1("25.5.000000004-4")).j.processo?.tempo?.dias === 7);
  ok("LIP incompleto: LIP pendente", (await proc1("25.5.000000005-5")).j.processo?.situacao === "LIP pendente");
  ok("alvará do Slot 5: em análise", (await proc1("12345")).j.processo?.situacao === "MAC em análise");
  const amb = await proc1("2551000000009");
  ok("dígitos que servem a dois números: oferece os dois", amb.j.opcoes?.length === 2 && !amb.j.processo && amb.j.opcoes.map((o: Linha) => o.assunto).sort().join() === "Aceite SEI,Regularização SEI", amb);
  ok("mesmo formato, assuntos diferentes: vale o do cadastro", (await proc1("7654321")).j.processo?.assunto === "Aprovação de Projeto" && (await proc1("7654322")).j.processo?.assunto === "Regularização SEI");
  ok("escolher uma opção abre a certa", (await ch("/api/mobile/processo", { corpo: { numero: "25.51.00000000-9", exato: true }, cookie: e1.ck })).j.processo?.numero === "25.51.00000000-9");
  folga();
  ok("formato novo do SEI é achado só pelos dígitos", (await proc1("2027123000004567890")).j.processo?.numero === "2027/123.0000045678-90" && (await proc1("27.1.230000004-567")).j.processo?.numero === "27.123.000000456-7");
  ok("PED com letras no número é achado, com o assunto do cadastro", (await proc1("202700123")).j.processo?.assunto === "Regularização PED");
  ok("número incompleto ou com dígito a mais não acha", (await proc1("255000000001")).s === 404 && (await proc1("25500000000111")).s === 404);
  const alheio = await proc1("25.5.000000002-2"), inexistente = await proc1("25.5.999999999-9");
  ok("processo de outro analista: mesma resposta de inexistente", alheio.s === 404 && JSON.stringify(alheio.j) === JSON.stringify(inexistente.j), alheio);
  folga();
  ok("processo da lixeira não aparece", (await proc1("25.5.000000003-3")).s === 404);
  let vazou: unknown = null;
  for (const n of ["25.5", "25.5.00000000%", "*", "25.5.000000001-1,25.5.000000002-2", "25.5.000000001-1),codigo.neq.(1", "", null, { $ne: 1 }, ["25.5.000000001-1"]]) { const r = await proc1(n); if (r.s !== 404) vazou = { n, r }; }
  ok("busca parcial, curinga e injeção não acham nada", vazou === null, vazou);
  folga();
  const n1 = await req1("25.5.000000001-1");
  ok("nome só no pedido próprio, com o CPF cortado", n1.j.nome === "MARIA DE TESTE" && Object.keys(n1.j).sort().join() === "nome,ok", n1.j);
  ok("nome alheio recusado", (await req1("25.5.000000002-2")).s === 404);
  ok("campo em X vira não informado", (await req1("25.5.000000005-5")).j.nome === null);
  ok("sem sessão não consulta", (await proc1("12345", "")).s === 401 && (await req1("12345", "")).s === 401);
  ok("sessão do computador não consulta por aqui", (await proc1("12345", adm)).s === 401);
  ok("página de outro site não consulta", (await proc1("12345", e1.ck, "https://falso.test")).s === 403);
  ok("consulta e nome visto ficam no MAP com o processo", (await proc1("12345")).s === 200 && bd.auditoria_eventos.some((x) => x.acao === "MOBILE_CONSULTA" && x.processo_codigo === "12345" && x.analista_id === ANA) && bd.auditoria_eventos.some((x) => x.acao === "MOBILE_NOME_VISTO" && x.processo_codigo === "25.5.000000001-1"));
  const guardados = bd.auditoria_eventos; delete (bd as Record<string, unknown>).auditoria_eventos;
  ok("sem conseguir registrar, não mostra nada", (await proc1("12345")).s === 503); bd.auditoria_eventos = guardados;
  const docsBd = bd.mdp_registros; delete (bd as Record<string, unknown>).mdp_registros;
  ok("falha de leitura não vira resumo incompleto", (await proc1("12345")).s === 503); bd.mdp_registros = docsBd;
  folga();
  const rajada = await Promise.all(Array.from({ length: 25 }, () => proc1("12345")));
  ok("raspagem: no máximo 15 por minuto, mesmo tudo ao mesmo tempo", rajada.filter((r) => r.s === 200).length <= 15 && rajada.some((r) => r.s === 429), rajada.map((r) => r.s));
  ok("limite estourado fica no MAP", bd.auditoria_eventos.some((x) => x.acao === "MOBILE_LIMITE_CONSULTAS"));
  folga(); bd.usuarios[1].perfis = ["Gerência GERAED"]; bd.usuarios[0].gerencia = "GERAED";
  ok("gerente vê os da gerência dela", (await proc1("25.5.000000002-2")).s === 200);
  bd.usuarios[1].perfis = ["Analista"]; bd.usuarios[0].gerencia = null;
  ok("perdeu o perfil, perdeu a visão na hora", (await proc1("25.5.000000002-2")).s === 404);

  console.log("\n── prazos ──");
  const viva = () => bd.mobile_sessoes.filter((s) => !s.encerrada_em).at(-1)!;
  viva().ultimo_uso = new Date(Date.now() - 5 * 60_000 - 1000).toISOString();
  ok("parado 5 min pede Face ID", (await sessao(e1.ck)).j.erro === "PARADO");
  ok("e continua pedindo", (await sessao(e1.ck)).j.erro === "PARADO");
  const e2 = await entrar(c1);
  ok("entrada nova encerra a anterior", (await sessao(e1.ck)).j.erro === "SEM_SESSAO" && (await sessao(e2.ck)).j.ok === true);
  viva().expira_em = new Date(Date.now() - 1000).toISOString();
  ok("12 horas vencidas", (await sessao(e2.ck)).j.erro === "SESSAO_VENCIDA");

  console.log("\n── derrubar ──");
  const e3 = await entrar(c1);
  await ch("/api/mobile/sair", { corpo: {}, cookie: e3.ck });
  ok("sair encerra no servidor", (await sessao(e3.ck)).j.erro === "SEM_SESSAO");
  const e4 = await entrar(c1);
  bd.usuarios[1].status = "Inativo";
  ok("pessoa inativada perde o celular na hora", (await sessao(e4.ck)).j.erro === "SEM_ACESSO");
  ok("inativada não entra", (await entrar(c1)).j.erro === "SEM_ACESSO");
  bd.usuarios[1].status = "Ativo";
  ok("reativar não ressuscita a sessão antiga", (await sessao(e4.ck)).j.erro === "SEM_SESSAO");
  const e5 = await entrar(c1);
  ok("derrubar de longe", (await painel("aparelho", { id: ap1.id, acao: "derrubar" }, ana)).j.ok === true);
  ok("sessão derrubada na hora", (await sessao(e5.ck)).j.erro === "APARELHO_DERRUBADO");
  ok("Face ID certo não abre mais", (await entrar(c1)).j.erro === "APARELHO_DERRUBADO");
  ok("derrubado não volta por aprovação", (await painel("aparelho", { id: ap1.id, acao: "aprovar" })).s === 409);

  console.log("\n── limite e interruptor geral ──");
  const cels = [new Celular(), new Celular(), new Celular()]; const rs = [];
  bd.mobile_desafios = [];
  for (const c of cels) rs.push((await cadastrar(c, (await convite()).codigo)).j);
  ok("terceiro celular recusado", rs[0].ok && rs[1].ok && rs[2].erro === "LIMITE_APARELHOS", rs);
  const ap2 = bd.mobile_aparelhos.at(-1)!;
  await painel("autorizar", { usuarioId: ADM, autorizado: true });
  await convite(adm); const cAdm = new Celular(); await cadastrar(cAdm, (await convite(adm)).codigo);
  ok("uma pessoa não derruba o celular de outra", (await painel("aparelho", { id: bd.mobile_aparelhos.at(-1)!.id, acao: "derrubar" }, ana)).s === 404);
  await painel("aparelho", { id: ap2.id, acao: "aprovar" });
  const e6 = await entrar(cels[1]);
  ok("painel da analista não mostra celulares alheios", !("todos" in (await ch("/api/mobile-painel/estado", { cookie: ana })).j));
  await painel("config", { ativo: false });
  ok("desligar geral barra sessão aberta", (await sessao(e6.ck)).j.erro === "MOBILE_DESLIGADO");
  await painel("config", { ativo: true });
  ok("religar não ressuscita sessão", (await sessao(e6.ck)).j.erro === "SEM_SESSAO");
  await painel("autorizar", { usuarioId: ANA, autorizado: false });
  ok("retirar autorização derruba os aparelhos", bd.mobile_aparelhos.filter((a) => a.usuario_id === ANA).every((a) => a.situacao === "derrubado"));
  bd.mobile_desafios = []; let ult = { s: 0 };
  for (let i = 0; i < 31; i++) ult = await ch("/api/mobile/entrar/opcoes", { corpo: {} });
  ok("31º pedido em 5 min da mesma rede recusado", ult.s === 429, ult);
  ok("tudo ficou no MAP", ["MOBILE_LIGADO", "MOBILE_QR_GERADO", "MOBILE_APARELHO_CADASTRADO", "MOBILE_APARELHO_APROVADO", "MOBILE_ENTROU", "MOBILE_ENTRADA_RECUSADA", "MOBILE_APARELHO_DERRUBADO", "MOBILE_SAIU"].every((a) => bd.auditoria_eventos.some((x) => x.acao === a && x.modulo === "MOBILE")));

  console.log("\n── avisos ao Administrador ──");
  process.env.NEXT_PUBLIC_SUPABASE_URL = `http://localhost:${PORTA_BD}`; process.env.SUPABASE_SERVICE_ROLE_KEY = "falsa"; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "falsa";
  const { montarAvisos } = await import("../lib/mobile/avisos");
  const ev = (acao: string, minAtras: number, detalhe: Linha = {}, quem: string | null = ANA) => ({ criado_em: new Date(Date.parse("2026-12-18T15:00:00Z") - minAtras * 60_000).toISOString(), acao, analista_id: quem, analista_nome: quem ? "Ana Teste" : "Celular não reconhecido", detalhe });
  const tipos = (l: ReturnType<typeof ev>[]) => montarAvisos(l, []).map((a) => a.tipo).sort().join();
  const varios = (n: number, passo: number, f: (m: number) => ReturnType<typeof ev>) => Array.from({ length: n }, (_, i) => f(i * passo));
  ok("uso normal não gera aviso", tipos([ev("MOBILE_ENTROU", 60), ev("MOBILE_ENTROU", 5), ...varios(3, 10, (m) => ev("MOBILE_CONSULTA", m, { encontrado: false }))]) === "");
  ok("esperar aprovação não gera aviso de recusa", tipos(varios(5, 1, (m) => ev("MOBILE_ENTRADA_RECUSADA", m, { motivo: "AGUARDANDO_APROVACAO" }))) === "");
  ok("celular desconectado tentando entrar avisa na primeira", tipos([ev("MOBILE_ENTRADA_RECUSADA", 1, { motivo: "APARELHO_DERRUBADO" })]) === "derrubado");
  ok("10 números errados em 1 hora avisam; espalhados no dia, não", tipos(varios(10, 5, (m) => ev("MOBILE_CONSULTA", m, { encontrado: false }))) === "nao_encontrados" && tipos(varios(10, 45, (m) => ev("MOBILE_CONSULTA", m, { encontrado: false }))) === "");
  const desc = (n: number) => varios(n, 2, (m) => ev("MOBILE_ENTRADA_RECUSADA", m, { motivo: "NAO_CONFERIDO" }, null));
  ok("celular não reconhecido: 4 não avisam, 5 avisam", tipos(desc(4)) === "" && tipos(desc(5)) === "nao_reconhecido");
  const entrou = (h: string) => tipos([{ ...ev("MOBILE_ENTROU", 0), criado_em: `2026-12-18T${h}:00Z` }]);
  ok("entrada à noite no horário de Goiânia (22h às 6h)", entrou("01:30") === "noite" && entrou("08:59") === "noite" && entrou("09:01") === "" && entrou("00:59") === "");
  const verAvisos = (cookie = adm) => ch("/api/mobile-painel/avisos", { cookie });
  const a1 = await verAvisos(); const tem = (r: { j: Linha }, tipo: string) => !!r.j.avisos?.some((a: Linha) => a.tipo === tipo);
  ok("os ataques deste teste aparecem para o Administrador", ["limite", "derrubado", "sem_acesso", "pendente"].every((x) => tem(a1, x)), a1.j);
  ok("aviso não leva CPF, IP nem número de processo", !/\d{3}\.\d{3}|10\.0\.0\.1|25\.5\./.test(JSON.stringify(a1.j.avisos)));
  ok("analista e anônimo não veem avisos", (await verAvisos(ana)).s === 403 && (await verAvisos("")).s === 401);
  ok("analista e outro site não marcam como visto", (await painel("avisos", { ate: a1.j.ate }, ana)).s === 403 && (await ch("/api/mobile-painel/avisos", { corpo: { ate: a1.j.ate }, cookie: adm, origem: "https://falso.test" })).s === 403);
  ok("não dá para marcar o futuro como visto", (await painel("avisos", { ate: new Date(Date.now() + 3600_000).toISOString() })).s === 400);
  await painel("avisos", { ate: a1.j.ate });
  const a2 = await verAvisos();
  ok("visto some, mas celular pendente continua até decidir", !tem(a2, "limite") && !tem(a2, "derrubado") && tem(a2, "pendente"), a2.j);
  await new Promise((r) => setTimeout(r, 5)); bd.auditoria_eventos.push({ id: "n", modulo: "MOBILE", ...ev("MOBILE_LIMITE_CONSULTAS", 0), criado_em: agora() });
  ok("aviso novo depois do visto aparece", tem(await verAvisos(), "limite"));
  bd.mobile_desafios = []; await entrar(new Celular());
  ok("tentativa não reconhecida fica no MAP sem apontar ninguém", bd.auditoria_eventos.some((x) => x.detalhe?.motivo === "NAO_CONFERIDO" && x.analista_id === null));

  console.log("\n── nível de análise pelo celular (Fase E, E1) ──");
  const { nivelDe } = await import("../lib/mobile/niveis");
  const dar = (id: string, conceder = true, cookie = adm) => painel("analise", { usuarioId: id, conceder }, cookie);
  const evs = (acao: string) => bd.auditoria_eventos.filter((x) => x.acao === acao);
  ok("analista, anônimo e outro site não dão o nível", (await dar(ANA, true, ana)).s === 403 && (await dar(ANA, true, "")).s === 401
    && (await ch("/api/mobile-painel/analise", { corpo: { usuarioId: ANA, conceder: true }, cookie: adm, origem: "https://falso.test" })).s === 403);
  ok("pedido malformado é recusado", (await painel("analise", { usuarioId: "x", conceder: true })).s === 400 && (await painel("analise", { usuarioId: ANA, conceder: "sim" })).s === 400);
  ok("pessoa inativa não recebe", (await dar(INA)).j.erro === "PESSOA_INVALIDA");
  ok("quem não consulta não recebe análise", (await dar(BIA)).j.erro === "SEM_CONSULTA");
  for (const id of [ANA, BIA, CAI, DUD]) await painel("autorizar", { usuarioId: id, autorizado: true });
  const d1 = await dar(ANA); const dias = (Date.parse(d1.j.venceEm) - Date.now()) / 86_400_000;
  ok("Administrador dá o nível por 90 dias", d1.j.ok && dias > 89.9 && dias <= 90, d1.j);
  ok("concessão vai para o MAP com o nome da pessoa", evs("MOBILE_ANALISE_CONCEDIDA").at(-1)?.detalhe?.pessoa_nome === "Ana Teste");
  ok("interruptor da análise nasce desligado: ninguém analisa", (await nivelDe(ANA)) === "consulta");
  ok("analista não liga a análise", (await painel("config", { analise: true }, ana)).s === 403);
  await painel("config", { analise: true });
  ok("ligada: quem tem o nível analisa, o resto só consulta", (await nivelDe(ANA)) === "analise" && (await nivelDe(BIA)) === "consulta" && evs("MOBILE_ANALISE_LIGADA").length === 1);
  ok("ligar a análise não mexe no interruptor geral", bd.mobile_config[0].ativo === true);
  ok("2ª e 3ª pessoas recebem", (await dar(BIA)).j.ok && (await dar(CAI)).j.ok);
  ok("4ª pessoa é recusada pelo teto de 3", (await dar(DUD)).j.erro === "TETO_ATINGIDO" && !bd.mobile_analistas.some((x) => x.usuario_id === DUD));
  ok("renovar quem já tem passa mesmo no teto", (await dar(ANA)).j.ok && evs("MOBILE_ANALISE_RENOVADA").length === 1);
  bd.mobile_analistas.find((x) => x.usuario_id === CAI)!.vence_em = diasAtras(1);
  ok("permissão vencida não analisa e não ocupa vaga", (await nivelDe(CAI)) === "consulta" && (await dar(DUD)).j.ok);
  const est = await ch("/api/mobile-painel/estado", { cookie: adm });
  ok("página MOBILE mostra nível, validade e teto", est.j.analise?.teto === 3 && est.j.analise?.ativo === true && !!est.j.pessoas.find((x: Linha) => x.id === ANA)?.analiseVence);
  ok("analista não vê os níveis dos outros", (await ch("/api/mobile-painel/estado", { cookie: ana })).j.pessoas === undefined);
  const av = await ch("/api/mobile-painel/avisos", { cookie: adm });
  ok("Administradores são avisados da concessão", av.j.avisos?.some((x: Linha) => x.tipo === "analise" && /Duda Teste/.test(x.texto)), av.j.avisos);
  ok("tirar o nível", (await dar(BIA, false)).j.ok && (await nivelDe(BIA)) === "consulta" && evs("MOBILE_ANALISE_RETIRADA").length === 1);
  await painel("autorizar", { usuarioId: DUD, autorizado: false });
  ok("tirar a consulta tira a análise junto", !bd.mobile_analistas.some((x) => x.usuario_id === DUD));
  await painel("config", { analise: false });
  ok("desligar a análise tira de todos e mantém a consulta", (await nivelDe(ANA)) === "consulta" && bd.mobile_config[0].ativo === true && bd.mobile_autorizados.some((x) => x.usuario_id === ANA));
  bd.mobile_config[0].analise_teto = undefined; delete bd.mobile_config[0].analise_ativo;
  ok("sem a migration, a página continua de pé", (await ch("/api/mobile-painel/estado", { cookie: adm })).j.ok === true);
  Object.assign(bd.mobile_config[0], { analise_ativo: false, analise_teto: 3 });

  console.log("\n── liberar processo para o celular (Fase E, E2) ──");
  const S5 = { assunto_id: "78e2f7bb-7d9e-4b66-a6b8-1fd8418361f3", tipo_processo: "slot_05", assuntos: { nome: "Aprovação de Projeto" } };
  bd.processos.push(proc("S5-0001", ANA, S5), proc("S5-0002", ANA, { ...S5, dados: {} }), proc("S5-0003", BIA, S5));
  const analiseS5 = (codigo: string, numero: number, extra: Linha = {}) => { const a: Linha = { id: crypto.randomUUID(), processo_codigo: codigo, tipo_processo: "slot_05", numero_analise: numero, excluido_em: null, numero_despacho: null, numero_parecer: null, ...extra }; bd.analises_mac.push(a); return a; };
  const A1 = analiseS5("S5-0001", 1); analiseS5("S5-0003", 1);
  const R = "/api/mac/slot-05/celular";
  const ver = (codigo: string, cookie = ana) => ch(`${R}?codigo=${encodeURIComponent(codigo)}`, { cookie });
  const liberar = (codigo: string, acao = "liberar", cookie = ana) => ch(R, { corpo: { codigo, acao }, cookie });
  const selo = async (cookie = ana) => new Set(((await ch("/api/processos", { cookie })).j.data ?? []).filter((x: Linha) => x.no_celular).map((x: Linha) => x.codigo));
  await painel("config", { analise: true }); await painel("autorizar", { usuarioId: BIA, autorizado: true });
  ok("quem não tem o nível não vê o botão", (await ver("S5-0003", bia)).j.disponivel === false);
  ok("quem não tem o nível não libera", (await liberar("S5-0003", "liberar", bia)).s === 403);
  ok("processo de outra pessoa é recusado", (await ver("S5-0001", bia)).s === 403 && (await liberar("S5-0001", "liberar", bia)).s === 403);
  ok("anônimo e outro site não liberam", (await liberar("S5-0001", "liberar", "")).s === 401 && (await ch(R, { corpo: { codigo: "S5-0001", acao: "liberar" }, cookie: ana, origem: "https://falso.test" })).s === 403);
  ok("pedido malformado é recusado", (await liberar("S5-0001", "apagar")).s === 400 && (await ch(R, { corpo: { acao: "liberar" }, cookie: ana })).s === 400);
  const v0 = await ver("S5-0001");
  ok("dona com o nível vê o botão, pronto para liberar", v0.j.disponivel === true && v0.j.motivos.length === 0 && !v0.j.liberacao, v0.j);
  const sem = await ver("S5-0002");
  ok("sem LIP salvo e sem análise aberta: diz o que falta", sem.j.motivos?.length === 2 && (await liberar("S5-0002")).j.erro === "NAO_PRONTO", sem.j);
  const l1 = await liberar("S5-0001"); const d7 = (Date.parse(l1.j.venceEm) - Date.now()) / 86_400_000;
  ok("libera a análise aberta por 7 dias", l1.j.ok && d7 > 6.9 && d7 <= 7, l1.j);
  ok("liberação vai para o MAP com o processo", bd.auditoria_eventos.some((x) => x.acao === "MOBILE_PROCESSO_LIBERADO" && x.processo_codigo === "S5-0001" && x.detalhe?.analise_id === A1.id));
  ok("liberar de novo não duplica", (await liberar("S5-0001")).j.ok && bd.mobile_liberacoes.filter((x) => !x.retirada_em).length === 1);
  ok("selo 'no celular' só no processo liberado", [...(await selo())].join() === "S5-0001");
  ok("Pilha de quem não pode ver o processo não mostra o selo", !(await selo(bia)).has("S5-0001"));
  ok("Administrador também libera e retira", (await liberar("S5-0001", "retirar", adm)).j.ok && !(await selo()).has("S5-0001") && (await liberar("S5-0001", "liberar", adm)).j.ok);
  A1.numero_despacho = "123";
  const v1 = await ver("S5-0001");
  ok("documento emitido: a liberação acaba sozinha", !(await selo()).has("S5-0001") && !v1.j.liberacao && /documento emitido/.test(v1.j.motivos.join()), v1.j);
  ok("análise com documento não pode ser liberada", (await liberar("S5-0001")).j.erro === "NAO_PRONTO");
  const A2 = analiseS5("S5-0001", 2);
  ok("análise seguinte pode ser liberada", (await liberar("S5-0001")).j.ok && (await ver("S5-0001")).j.liberacao?.numeroAnalise === 2);
  ok("liberação da análise anterior foi fechada", bd.mobile_liberacoes.filter((x) => !x.retirada_em).length === 1 && bd.mobile_liberacoes.find((x) => !x.retirada_em)?.analise_id === A2.id);
  A2.excluido_em = agora();
  ok("análise apagada: liberação não vale", !(await selo()).has("S5-0001"));
  A2.excluido_em = null;
  bd.mobile_liberacoes.find((x) => !x.retirada_em)!.vence_em = diasAtras(1);
  ok("liberação vencida não vale", !(await selo()).has("S5-0001") && !(await ver("S5-0001")).j.liberacao);
  ok("retirar fecha até a vencida", (await liberar("S5-0001", "retirar")).j.ok && bd.mobile_liberacoes.every((x) => x.retirada_em) && bd.auditoria_eventos.some((x) => x.acao === "MOBILE_LIBERACAO_RETIRADA"));
  await liberar("S5-0001");
  await painel("config", { analise: false });
  ok("análise pelo celular desligada: selo e botão somem", !(await selo()).has("S5-0001") && (await ver("S5-0001")).j.disponivel === false);
  await painel("config", { analise: true });
  ok("religada: liberação em dia volta a valer", (await selo()).has("S5-0001"));
  await dar(ANA, false);
  ok("nível retirado da analista: selo some", !(await selo()).has("S5-0001") && (await ver("S5-0001")).j.disponivel === false);
  ok("nada foi apagado: tudo fica no histórico", bd.mobile_liberacoes.length >= 4);
  await painel("config", { analise: false });

  console.log("\n── fila e análise no celular, só para ver (Fase E, E3) ──");
  bd.mobile_config[0].ativo = true;
  bd.auditoria_eventos = bd.auditoria_eventos.filter((x) => !String(x.acao).startsWith("MOBILE_CONSULTA") && x.acao !== "MOBILE_NOME_VISTO");
  const novoCelular = (dono: string) => {
    const ap = { id: crypto.randomUUID(), usuario_id: dono, nome: "Celular E3", situacao: "aprovado", credencial_id: crypto.randomUUID(), criado_em: agora(), ultimo_uso: null };
    bd.mobile_aparelhos.push(ap); const ck = crypto.randomBytes(32).toString("base64url");
    bd.mobile_sessoes.push({ id: crypto.randomUUID(), aparelho_id: ap.id, usuario_id: dono, token_hash: sha(ck).toString("hex"), criada_em: agora(), expira_em: new Date(Date.now() + 12 * 3600_000).toISOString(), ultimo_uso: agora(), encerrada_em: null });
    return "urbis_mobile=" + ck;
  };
  const celAna = novoCelular(ANA), celBia = novoCelular(BIA);
  const fila = (cookie = celAna) => ch("/api/mobile/fila", { cookie });
  const verAnalise = (codigo: unknown, cookie = celAna, origem = URL_APP) => ch("/api/mobile/slot-05/analise", { corpo: { codigo }, cookie, origem });
  ok("sem o nível: o celular só oferece consulta", (await sessao(celAna)).j.nivel === "consulta" && (await fila()).j.erro === "SEM_NIVEL" && (await verAnalise("S5-0001")).j.erro === "SEM_NIVEL");
  await painel("config", { analise: true }); await dar(ANA); await dar(BIA);
  ok("com o nível: o celular oferece a fila", (await sessao(celAna)).j.nivel === "analise");
  ok("liberação feita antes de perder o nível volta a valer", (await fila()).j.fila?.length === 1);
  await liberar("S5-0003", "liberar", adm);
  A2.itens = { it1: "conforme", it2: "inventado", it9: "conforme" }; A2.observacoes_por_item = { it1: "Conferido na planta." }; A2.observacoes = "Geral de teste";
  const antes = JSON.stringify(bd.analises_mac);
  const f1 = await fila();
  ok("fila mostra só os processos liberados para a pessoa", f1.j.fila?.map((x: Linha) => x.numero).join() === "S5-0001" && (await fila(celBia)).j.fila?.map((x: Linha) => x.numero).join() === "S5-0003", [f1.j]);
  ok("fila conta só marcas válidas de itens ativos", f1.j.fila?.[0]?.marcados === 1 && f1.j.fila?.[0]?.total === 3 && f1.j.fila?.[0]?.numeroAnalise === 2, f1.j);
  const an1 = await verAnalise("S5-0001");
  ok("análise liberada abre com os itens como estão no computador", an1.j.ok && an1.j.itens?.length === 3 && an1.j.itens[0].status === "conforme" && an1.j.itens[1].status === null && an1.j.itens[0].obs === "Conferido na planta." && an1.j.observacoes === "Geral de teste", an1.j);
  ok("nenhum dado pessoal sai na análise nem na fila", !PROIBIDOS.some((x) => JSON.stringify(an1.j).includes(x) || JSON.stringify(f1.j).includes(x)) && !/MARIA DE TESTE/.test(JSON.stringify(an1.j)));
  ok("abrir a análise vai para o MAP", bd.auditoria_eventos.some((x) => x.acao === "MOBILE_ANALISE_VISTA" && x.processo_codigo === "S5-0001" && x.analista_id === ANA));
  ok("processo de outra pessoa não abre", (await verAnalise("S5-0003")).j.erro === "NAO_LIBERADO" && (await verAnalise("S5-0001", celBia)).j.erro === "NAO_LIBERADO");
  ok("processo não liberado não abre", (await verAnalise("S5-0002")).j.erro === "NAO_LIBERADO" && (await verAnalise("25.5.000000001-1")).j.erro === "NAO_LIBERADO");
  ok("pedido malformado é recusado", (await verAnalise(123)).s === 400 && (await verAnalise("x".repeat(80))).s === 400);
  ok("sessão do computador não abre a análise do celular", (await fila(adm)).s === 401 && (await verAnalise("S5-0001", ana)).s === 401);
  ok("outro site não abre", (await verAnalise("S5-0001", celAna, "https://falso.test")).s === 403);
  ok("ver não altera nada na análise", JSON.stringify(bd.analises_mac) === antes);
  await liberar("S5-0001", "retirar");
  ok("retirada no computador: o celular perde na hora", (await verAnalise("S5-0001")).j.erro === "NAO_LIBERADO" && (await fila()).j.fila?.length === 0);
  await liberar("S5-0001");
  for (let i = 0; i < 16; i++) bd.auditoria_eventos.push({ id: "lim" + i, modulo: "MOBILE", acao: "MOBILE_ANALISE_VISTA", analista_id: ANA, criado_em: agora(), detalhe: {} });
  ok("abrir análise conta no limite de consultas", (await verAnalise("S5-0001")).s === 429);
  bd.auditoria_eventos = bd.auditoria_eventos.filter((x) => !String(x.id).startsWith("lim"));

  console.log("\n── marcar pelo celular (Fase E, E4) ──");
  const marcar = (corpo: Linha, cookie = celAna, origem = URL_APP) => ch("/api/mobile/slot-05/marcar", { corpo: { codigo: "S5-0001", ...corpo }, cookie, origem });
  const desfazerPc = (alteracaoId: string, cookie = ana) => ch(R, { corpo: { codigo: "S5-0001", acao: "desfazer", alteracaoId }, cookie });
  const sessaoDe = (ck: string) => bd.mobile_sessoes.find((x) => x.token_hash === sha(ck.split("=")[1]).toString("hex"))!;
  const m1 = await marcar({ itemId: "it2", campo: "status", valor: "nao_conforme", antes: null });
  ok("marca pelo celular grava na análise liberada", m1.j.ok && A2.itens.it2 === "nao_conforme" && /^Celular — Ana/.test(A2.fontes?.it2), [m1.j, A2]);
  ok("mudança vai para o MAP, para o histórico do item e para a lista de desfazer",
    bd.auditoria_eventos.some((x) => x.acao === "MOBILE_ITEM_ALTERADO" && x.processo_codigo === "S5-0001")
    && bd.mac_historico.some((x) => x.checklist_item_id === "it2" && x.status_novo === "nao_conforme" && x.analista_id === ANA)
    && bd.mobile_alteracoes.length === 1 && bd.mobile_alteracoes[0].antes === null);
  const cf1 = await marcar({ itemId: "it1", campo: "status", valor: "nao_aplica", antes: null });
  ok("mudado no computador enquanto o celular olhava: não grava por cima e mostra o atual", cf1.s === 409 && cf1.j.erro === "CONFLITO" && cf1.j.atual === "conforme" && A2.itens.it1 === "conforme", cf1.j);
  ok("marca inventada, item que não existe e texto gigante são recusados",
    (await marcar({ itemId: "it1", campo: "status", valor: "aprovado", antes: "conforme" })).s === 400
    && (await marcar({ itemId: "it99", campo: "status", valor: "conforme", antes: null })).s === 400
    && (await marcar({ itemId: "it3", campo: "obs", valor: "x".repeat(4001), antes: null })).s === 400
    && (await marcar({ itemId: "it3", campo: "observacoes", valor: "geral", antes: null })).s === 400);
  ok("observação do item grava; a observação geral não muda", (await marcar({ itemId: "it3", campo: "obs", valor: "Falta a ART.", antes: null })).j.ok
    && A2.observacoes_por_item.it3 === "Falta a ART." && A2.observacoes === "Geral de teste");
  ok("outra pessoa, sessão do computador e outro site não gravam",
    (await marcar({ itemId: "it2", campo: "status", valor: "conforme", antes: "nao_conforme" }, celBia)).j.erro === "NAO_LIBERADO"
    && (await marcar({ itemId: "it2", campo: "status", valor: "conforme", antes: "nao_conforme" }, ana)).s === 401
    && (await marcar({ itemId: "it2", campo: "status", valor: "conforme", antes: "nao_conforme" }, celAna, "https://falso.test")).s === 403
    && A2.itens.it2 === "nao_conforme");
  const sa = sessaoDe(celAna); const criada = sa.criada_em; sa.criada_em = new Date(Date.now() - 16 * 60_000).toISOString();
  ok("Face ID com mais de 15 min: pede de novo antes de gravar", (await marcar({ itemId: "it2", campo: "status", valor: "conforme", antes: "nao_conforme" })).j.erro === "CONFIRMAR" && A2.itens.it2 === "nao_conforme");
  ok("só ver continua sem pedir Face ID de novo", (await verAnalise("S5-0001")).j.ok);
  sa.criada_em = criada;
  A2.numero_despacho = "777";
  ok("documento emitido: o celular para de gravar na hora", (await marcar({ itemId: "it2", campo: "status", valor: "conforme", antes: "nao_conforme" })).j.erro === "NAO_LIBERADO" && A2.itens.it2 === "nao_conforme");
  ok("e o computador não desfaz em análise com documento", (await desfazerPc(bd.mobile_alteracoes[0].id)).s === 409);
  A2.numero_despacho = null;
  const vista = await ver("S5-0001");
  ok("computador vê o que veio do celular, com o texto do item", vista.j.alteracoes?.length === 2 && vista.j.alteracoes.some((x: Linha) => x.itemTexto === "Item de teste 2" && x.depois === "nao_conforme" && x.quem === "Ana Teste"), vista.j);
  ok("quem não é dono nem Administrador não vê nem desfaz", !(await ver("S5-0001", bia)).j.alteracoes?.length && (await desfazerPc(bd.mobile_alteracoes[0].id, bia)).j.ok !== true);
  A2.itens.it2 = "conforme";
  ok("item mudado depois no computador: desfazer não passa por cima", (await desfazerPc(bd.mobile_alteracoes[0].id)).j.erro === "MUDOU_DEPOIS" && A2.itens.it2 === "conforme");
  A2.itens.it2 = "nao_conforme";
  const df1 = await desfazerPc(bd.mobile_alteracoes[0].id);
  ok("desfazer devolve como estava antes, sem apagar o registro", df1.j.ok && !("it2" in A2.itens) && !("it2" in (A2.fontes ?? {})) && !!bd.mobile_alteracoes[0].desfeita_em && bd.mobile_alteracoes.length === 2, [df1.j, A2]);
  ok("desfazer vai para o MAP e para o histórico", bd.auditoria_eventos.some((x) => x.acao === "MOBILE_ALTERACAO_DESFEITA") && bd.mac_historico.some((x) => x.checklist_item_id === "it2" && x.status_novo === "limpo"));
  ok("desfazer duas vezes não faz nada", (await desfazerPc(bd.mobile_alteracoes[0].id)).s === 404);
  ok("desfazer a observação devolve o vazio", (await desfazerPc(bd.mobile_alteracoes[1].id)).j.ok && !A2.observacoes_por_item.it3);
  ok("tocar de novo na marca: tira a marca", (await marcar({ itemId: "it1", campo: "status", valor: null, antes: "conforme" })).j.ok && !("it1" in A2.itens));
  for (let i = 0; i < 60; i++) bd.mobile_alteracoes.push({ id: "lim" + i, usuario_id: ANA, criado_em: agora(), processo_codigo: "outro", desfeita_em: null });
  ok("no máximo 60 mudanças por minuto", (await marcar({ itemId: "it1", campo: "status", valor: "conforme", antes: null })).s === 429);
  bd.mobile_alteracoes = bd.mobile_alteracoes.filter((x) => !String(x.id).startsWith("lim"));
  await liberar("S5-0001", "retirar");
  ok("retirado do celular: para de gravar na hora", (await marcar({ itemId: "it1", campo: "status", valor: "conforme", antes: null })).j.erro === "NAO_LIBERADO");
  await liberar("S5-0001");
  await dar(ANA, false);
  ok("sem o nível, o computador ainda vê e desfaz o que veio do celular", (await ver("S5-0001")).j.alteracoes?.length === 1 && (await desfazerPc(bd.mobile_alteracoes.find((x) => !x.desfeita_em)!.id)).j.ok && A2.itens.it1 === "conforme");
  await dar(ANA);
  await painel("config", { analise: false });
  ok("análise desligada: o celular volta a só consultar", (await sessao(celAna)).j.nivel === "consulta" && (await fila()).j.erro === "SEM_NIVEL");

  console.log("\n── página /m ──");
  const pag = await fetch(URL_APP + "/m"); const html = await pag.text();
  ok("regra de conteúdo bloqueia de verdade", (pag.headers.get("content-security-policy") ?? "").includes("default-src 'none'"));
  ok("sem script embutido e sem nada do computador", !/<script>|_next|SessionTracker/.test(html));
  // `--ver`: deixa o sistema de mentira no ar por 10 min, com um celular aprovado e um pendente, para olhar as telas.
  if (process.argv.includes("--ver")) {
    bd.mobile_desafios = []; bd.mobile_aparelhos.length = 0;
    await painel("autorizar", { usuarioId: ADM, autorizado: true }); await painel("autorizar", { usuarioId: ANA, autorizado: true });
    await cadastrar(new Celular(), (await convite(adm)).codigo); bd.mobile_aparelhos[0].situacao = "aprovado";
    await cadastrar(new Celular(), (await convite(ana)).codigo);
    bd.auditoria_eventos = []; bd.mobile_desafios = [];
    bd.auditoria_eventos.push({ id: "v1", modulo: "MOBILE", analista_id: ANA, analista_nome: "Ana Teste", acao: "MOBILE_LIMITE_CONSULTAS", criado_em: agora(), detalhe: {} }, { id: "v2", modulo: "MOBILE", analista_id: ANA, analista_nome: "Ana Teste", acao: "MOBILE_ENTRADA_RECUSADA", criado_em: diasAtras(1), detalhe: { motivo: "APARELHO_DERRUBADO" } });
    bd.mobile_aparelhos[1].situacao = "aprovado"; const ckVer = crypto.randomBytes(32).toString("base64url");
    bd.mobile_sessoes.push({ id: crypto.randomUUID(), aparelho_id: bd.mobile_aparelhos[1].id, usuario_id: ANA, token_hash: sha(ckVer).toString("hex"), criada_em: agora(), expira_em: new Date(Date.now() + 12 * 3600_000).toISOString(), ultimo_uso: agora(), encerrada_em: null });
    console.log("cookie de teste:", ckVer);
    console.log(`\nNo ar em ${URL_APP}`); await new Promise((r) => setTimeout(r, 600_000));
  }
} finally { app.kill(); falso.close(); falso.closeAllConnections(); }
console.log(`\n${total - falhas}/${total} ok${falhas ? ` — ${falhas} FALHA(S)` : ""}`);
process.exit(falhas ? 1 : 0);
