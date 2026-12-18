/* URBIS Mobile — tela do cadeado (Fase 1). Sem nada guardado no aparelho. Quem decide é o servidor:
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

  let aberto = false, ocupado = false, ultimaConferencia = 0, relogio;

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

  async function sair() {
    await chamar("sair", {});
    fechar("SEM_SESSAO");
  }

  async function conferir() {
    ultimaConferencia = Date.now();
    try {
      const s = await chamar("sessao");
      aberto = true;
      const ate = new Date(s.expiraEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
      tela({
        titulo: "Olá, " + s.nome.split(" ")[0],
        texto: `${s.aparelho} conectado até ${ate}. A consulta de processos chega na próxima fase.`,
        secundario: ["Sair", sair],
      });
      clearTimeout(relogio);
      relogio = setTimeout(() => fechar("PARADO"), PARADO_MS);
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
        ? ["Toque em Compartilhar, no Safari", "Toque em Adicionar à Tela de Início", "Depois da aprovação, abra pelo ícone do URBIS"]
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
