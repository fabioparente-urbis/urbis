/* URBIS Mobile — cadeado (Fase 1) e consulta de um processo por número exato (Fase 2). Sem nada guardado no aparelho. Quem decide é o servidor:
   esta tela só pergunta e mostra. Não consulta em intervalos (lição do Radar): pergunta ao abrir, ao
   voltar e no toque — no iPhone instalado, o aviso de "voltei" não é confiável (achado da Fase 0). */
"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const PARADO_MS = 5 * 60 * 1000;
  const instalado = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent);

  // Código do QR: lido uma vez e tirado do endereço na hora.
  let codigo = location.hash.slice(1);
  if (codigo) history.replaceState(null, "", "/m");

  let aberto = false, pedido = 0, ocupado = false, ultimaConferencia = 0, relogio;

  const el = (tag, texto, classe) => Object.assign(document.createElement(tag), { textContent: texto ?? "" }, classe ? { className: classe } : {});

  /** Tira da tela tudo que é de processo. Chamado sempre que a sessão cai ou muda a consulta. */
  function limparConsulta(tambemNumero) {
    pedido++;
    $("resumo").replaceChildren();
    $("resumo").hidden = true;
    $("aviso").textContent = "";
    $("aviso").hidden = true;
    if (tambemNumero) $("numero").value = "";
  }

  function tela({ titulo, texto = "", passos = [], principal, secundario }) {
    $("titulo").textContent = titulo;
    $("texto").textContent = texto;
    $("passos").replaceChildren(...passos.map((p) => Object.assign(document.createElement("li"), { textContent: p })));
    $("passos").hidden = !passos.length;
    for (const [id, b] of [["principal", principal], ["secundario", secundario]]) {
      $(id).hidden = !b;
      $(id).textContent = b ? b[0] : "";
      $(id).onclick = b ? () => executar(b[1]) : null;
    }
  }

  async function executar(f) {
    if (ocupado) return;
    ocupado = true;
    $("principal").disabled = $("secundario").disabled = true;
    try { await f(); } catch (e) { falha(e); } finally {
      ocupado = false;
      $("principal").disabled = $("secundario").disabled = false;
    }
  }

  async function chamar(rota, corpo) {
    const r = await fetch("/api/mobile/" + rota, corpo === undefined
      ? { cache: "no-store" }
      : { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const j = await r.json().catch(() => ({}));
    if (!j.ok) throw Object.assign(new Error(j.erro || "INDISPONIVEL"), { codigo: j.erro || "INDISPONIVEL" });
    return j;
  }

  const MOTIVOS = {
    SEM_SESSAO: ["URBIS", "Confirme que é você para abrir."],
    PARADO: ["Tela bloqueada", "Ficou mais de 5 minutos sem uso. Confirme que é você."],
    SESSAO_VENCIDA: ["Bom te ver de novo", "O acesso vale 12 horas. Confirme que é você."],
    APARELHO_DERRUBADO: ["Celular desconectado", "O acesso deste celular foi encerrado. Para voltar a usar, cadastre-o de novo pelo URBIS no computador."],
    AGUARDANDO_APROVACAO: ["Aguardando aprovação", "O Administrador ainda não aprovou este celular."],
    SEM_ACESSO: ["Sem acesso", "O acesso pelo celular não está liberado para você. Fale com o Administrador."],
    MOBILE_DESLIGADO: ["Acesso desligado", "O acesso pelo celular está desligado no momento."],
    NAO_CONFERIDO: ["Não foi possível confirmar", "Este celular não está cadastrado no URBIS, ou a confirmação falhou."],
    QR_INVALIDO: ["QR Code vencido", "O código vale 5 minutos e uma vez só. Gere outro no computador, em MOBILE."],
    LIMITE_APARELHOS: ["Limite de celulares", "Você já tem 2 celulares cadastrados. Desconecte um deles no computador, em MOBILE."],
    MUITOS_PEDIDOS: ["Muitas tentativas", "Espere 5 minutos e tente de novo."],
    DESAFIO_INVALIDO: ["Demorou um pouco", "A confirmação venceu. Tente de novo."],
  };

  function fechar(motivo) {
    aberto = false;
    clearTimeout(relogio);
    limparConsulta(true);
    $("busca").hidden = true;
    $("marca").replaceChildren();
    $("marca").hidden = true;
    $("app").classList.remove("aberto");
    const [titulo, texto] = MOTIVOS[motivo] || ["Sem conexão", "Não consegui falar com o URBIS. Confira a internet e tente de novo."];
    tela({ titulo, texto, principal: ["Entrar com Face ID ou digital", entrar] });
  }

  function falha(e) {
    if (e && (e.name === "NotAllowedError" || e.name === "AbortError")) {
      if (codigo) return telaCadastro("A confirmação foi cancelada.");
      fechar("SEM_SESSAO");
      $("texto").textContent = "A confirmação foi cancelada. Nada foi aberto.";
      return;
    }
    if (e && e.codigo === "QR_INVALIDO") codigo = "";
    fechar(e && e.codigo);
  }

  async function entrar() {
    const { desafioId, opcoes } = await chamar("entrar/opcoes", {});
    const resposta = await SimpleWebAuthnBrowser.startAuthentication({ optionsJSON: opcoes });
    await chamar("entrar/verificar", { desafioId, resposta });
    await conferir();
  }

  function contarParado() {
    clearTimeout(relogio);
    relogio = setTimeout(() => fechar("PARADO"), PARADO_MS);
  }

  function abrirBusca(s) {
    const ate = new Date(s.expiraEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    tela({ titulo: "Olá, " + s.nome.split(" ")[0], texto: `${s.aparelho} conectado até ${ate}`, secundario: ["Sair", sair] });
    $("app").classList.add("aberto");
    $("busca").hidden = false;
    $("marca").replaceChildren(...Array.from({ length: 60 }, () => el("span", s.nome)));
    $("marca").hidden = false;
  }

  const CORES = { "MAC em análise": "analise", "Aguardando retorno do interessado": "espera", Encerrado: "encerrado", "Arquivado/indeferido": "arquivado" };
  const AVISOS = {
    NAO_ENCONTRADO: "Não encontrei este número entre os processos que você pode ver. Confira se ele está completo.",
    MUITAS_CONSULTAS: "Muitas consultas em pouco tempo. Espere alguns minutos e tente de novo.",
    INDISPONIVEL: "Não consegui consultar agora. Confira a internet e tente de novo.",
  };
  const dataBr = (iso) => (iso ? iso.split("-").reverse().join("/") : "");
  const emDias = (n) => (n === 0 ? "menos de 1 dia" : n === 1 ? "1 dia" : `${n} dias`);

  /** Erro de consulta vira aviso na própria tela; erro de sessão fecha tudo. */
  function falhaConsulta(e) {
    const cod = (e && e.codigo) || "INDISPONIVEL";
    if (!AVISOS[cod]) return fechar(cod);
    limparConsulta(false);
    $("aviso").textContent = AVISOS[cod];
    $("aviso").hidden = false;
  }

  function mostrarResumo(p) {
    const lista = el("dl");
    const linha = (nome, valor) => { const dd = typeof valor === "string" ? el("dd", valor) : valor; lista.append(el("dt", nome), dd); };
    if (p.tempo) linha(p.tempo.rotulo, emDias(p.tempo.dias));
    linha("Analista", p.analista);
    const d = p.ultimoDocumento;
    linha("Último documento", d ? [d.tipo + (d.numero ? ` nº ${d.numero}` : ""), dataBr(d.data)].filter(Boolean).join(", ") : "Nenhum emitido");
    const dd = el("dd"), ver = el("button", "Tocar para ver");
    ver.type = "button";
    ver.onclick = async () => {
      const meu = pedido;
      ver.disabled = true;
      try {
        const r = await chamar("requerente", { numero: p.numero });
        contarParado();
        if (meu === pedido && aberto) dd.textContent = r.nome || "Não informado na ficha";
      } catch (e) { if (meu === pedido) falhaConsulta(e); }
    };
    dd.append(ver);
    linha("Requerente", dd);
    $("resumo").replaceChildren(el("p", p.assunto, "assunto"), el("h2", p.numero), el("span", p.situacao, "selo " + (CORES[p.situacao] || "")), lista);
    $("resumo").hidden = false;
    $("numero").value = p.numero; // como está no cadastro, qualquer que seja o formato do assunto
  }

  /* O teclado numérico do iPhone em português só tem vírgula. Então ele mostra só dígitos e o campo
     põe os pontos e o traço. É SÓ APARÊNCIA: a busca compara os dígitos, em qualquer formato. Até 9
     dígitos (alvará, físico) ou mais de 14 (formato que ainda não existe) fica sem ponto. */
  function formatarNumero(texto) {
    const d = texto.replace(/\D/g, "").slice(0, 25);
    if (d.length < 10 || d.length > 14) return d;
    const fim = d[3] === "0" ? 3 : 4; // unidade de 1 dígito (25.5.0…) ou de 2 (25.28.0…)
    const resto = d.slice(fim);
    // 9 dígitos no meio e o verificador; alguns números antigos têm 8 no meio e fecham em 13 dígitos.
    const meio = fim === 4 && d.length === 13 ? 8 : 9;
    return `${d.slice(0, 2)}.${d.slice(2, fim)}.${resto.slice(0, meio)}${resto.length > meio ? "-" + resto.slice(meio) : ""}`;
  }
  $("numero").addEventListener("input", () => {
    const c = $("numero");
    const digitosAntes = c.value.slice(0, c.selectionStart ?? c.value.length).replace(/\D/g, "").length;
    c.value = formatarNumero(c.value);
    // Mantém o cursor no mesmo dígito quando a pessoa corrige o meio do número.
    let pos = 0;
    for (let n = 0; n < digitosAntes && pos < c.value.length; pos++) if (/\d/.test(c.value[pos])) n++;
    c.setSelectionRange(pos, pos);
  });

  function mostrarOpcoes(opcoes) {
    $("resumo").replaceChildren(el("p", "Mais de um processo tem esses números. Qual assunto?", "assunto"), ...opcoes.map((n) => {
      const b = el("button", `${n.assunto}: ${n.numero}`);
      b.type = "button";
      b.onclick = () => consultarNumero(n.numero, true);
      return b;
    }));
    $("resumo").hidden = false;
  }

  $("busca").addEventListener("submit", (ev) => {
    ev.preventDefault();
    consultarNumero($("numero").value.replace(/\D/g, ""), false);
  });

  async function consultarNumero(numero, exato) {
    limparConsulta(false);
    if (numero.replace(/\D/g, "").length < 3) {
      $("aviso").textContent = "Digite o número completo do processo.";
      $("aviso").hidden = false;
      return;
    }
    const meu = pedido;
    $("numero").blur();
    $("consultar").disabled = true;
    $("consultar").textContent = "Consultando…";
    try {
      const r = await chamar("processo", { numero, exato });
      contarParado();
      // Resposta atrasada de outra consulta, ou que chegou depois de a sessão cair, é descartada.
      if (meu === pedido && aberto) { if (r.opcoes) mostrarOpcoes(r.opcoes); else mostrarResumo(r.processo); }
    } catch (e) { if (meu === pedido) falhaConsulta(e); } finally {
      $("consultar").disabled = false;
      $("consultar").textContent = "Consultar";
    }
  }

  async function sair() {
    await chamar("sair", {});
    fechar("SEM_SESSAO");
  }

  async function conferir() {
    ultimaConferencia = Date.now();
    try {
      const s = await chamar("sessao");
      if (!aberto) {
        aberto = true;
        abrirBusca(s);
      }
      contarParado();
    } catch (e) { fechar(e.codigo); }
    $("cortina").hidden = !document.hidden;
  }

  function telaCadastro(aviso) {
    tela({
      titulo: "Cadastrar este celular",
      texto: aviso || "Use só o QR Code mostrado dentro do URBIS, no computador. Esta página nunca pede a sua senha.",
      principal: ["Cadastrar com Face ID ou digital", cadastrar],
    });
  }

  async function cadastrar() {
    const { desafioId, opcoes } = await chamar("cadastro/opcoes", { codigo });
    const resposta = await SimpleWebAuthnBrowser.startRegistration({ optionsJSON: opcoes });
    const { nome } = await chamar("cadastro/verificar", { codigo, desafioId, resposta });
    codigo = "";
    tela({
      titulo: "Celular cadastrado",
      texto: `"${nome}" aguarda a aprovação do Administrador. Enquanto isso, instale o URBIS:`,
      passos: iphone
        ? ["Toque em Compartilhar (no Safari, embaixo; no Chrome, ao lado do endereço)", "Toque em Adicionar à Tela de Início", "Depois da aprovação, abra pelo ícone do URBIS"]
        : ["Abra o menu do Chrome", "Toque em Instalar app ou Adicionar à tela inicial", "Depois da aprovação, abra pelo ícone do URBIS"],
    });
  }

  // Cobre a tela ao sair dela, para a miniatura do alternador de apps não mostrar conteúdo.
  function voltou() {
    if (document.hidden) return;
    if (aberto) conferir(); else $("cortina").hidden = true;
  }
  document.addEventListener("visibilitychange", () => { if (document.hidden) $("cortina").hidden = false; else voltou(); });
  addEventListener("pagehide", () => { $("cortina").hidden = false; });
  addEventListener("pageshow", voltou);
  addEventListener("focus", voltou);
  // Saída garantida se o iPhone não avisar a volta: tocar na cortina confere a sessão e a tira.
  $("cortina").addEventListener("click", () => { if (aberto) conferir(); else $("cortina").hidden = true; });
  document.addEventListener("pointerdown", () => { if (aberto && Date.now() - ultimaConferencia > 10_000) conferir(); }, true);

  if (codigo) telaCadastro();
  else conferir();
})();
