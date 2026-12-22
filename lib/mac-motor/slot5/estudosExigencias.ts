/**
 * lib/mac-motor/slot5/estudosExigencias.ts — EIT, EIV e carga e descarga do Slot 5.
 *
 * Funções PURAS, sem Supabase e sem `next/*`: a tela do MAC importa direto e recalcula a cada
 * tecla, e a rota usa as mesmas funções sobre `processos.dados`. Nada aqui grava nada.
 *
 * Por que existe: os três temas são decididos por CONTA, não por desenho — área da atividade,
 * área de depósito/produção, número de vagas. O LIP já traz esses números; o que faltava era a
 * tabela da lei com o OPERADOR certo de cada uma.
 *
 * A distinção que motivou o arquivo (ditada pelo Fábio em 24/08/2026, com a letra da lei):
 *   • EIT — Lei 10.977/2023, art. 5º, IV: "área ocupada IGUAL OU SUPERIOR a 2.000 m²"  → >=
 *   • EIV — LC 349/2022, art. 262, III e Lei 11.127/2024, art. 5º, III: "SUPERIOR a 2.000 m²" → >
 * Com 2.000,00 m² cravados o EIT é exigido e o EIV não. Por isso os dois vereditos são separados,
 * nunca um só "EIT/EIV".
 */

export type Veredito = "exigido" | "dispensado" | "sem_dado";

export type DadosEstudos = {
  /** `cnae` do Uso do Solo — só os dígitos importam. */
  cnae?: string | null;
  /** `areaOcupadaPelaAtividade` (m²) — o termo que as duas leis usam. */
  areaAtividade?: number | null;
  /** Vagas de estacionamento do empreendimento. */
  vagas?: number | null;
  /** Uso habitacional (qualquer tipologia). */
  habitacional?: boolean | null;
  /** Somatória das áreas de produção e/ou depósito (m²) — Lei 10.845/2022, art. 16, I e § 1º. */
  areaDepositoProducao?: number | null;
  /** Pátio de carga e descarga desenhado no projeto (m²). */
  areaPatioProjetada?: number | null;
  /** Atividade com exigência de carga e descarga no Anexo I da Lei 10.845/2022 (hoje na tabela
   * unificada da IN Conjunta 3/2026) — exige pátio independente de depósito. */
  atividadeAnexoI?: boolean | null;
  /** Área administrativa do estabelecimento (m²) — descontada no cálculo do art. 16, § 2º. */
  areaAdministrativa?: number | null;
  /** Capacidade de reunião simultânea (pessoas) — o LIP não tem, entra à mão. */
  capacidadeReuniao?: number | null;
  /** Alunos por turno — o LIP não tem, entra à mão. */
  alunosPorTurno?: number | null;
};

export type Gatilho = {
  id: string;
  estudo: "EIT" | "EIV";
  descricao: string;
  lei: string;
  veredito: Veredito;
  /** A conta feita, com os dois números — vira a fonte gravada no item. */
  conta: string;
};

/* ── Atividades por CNAE ────────────────────────────────────────────────────────────────────
 * Prefixos de CNAE (só dígitos) que caracterizam cada gatilho. Lista curta e explícita: prefixo
 * errado marcaria item por engano, e a regra do Slot 5 é não chutar. */
const CNAE_ABASTECIMENTO = ["4711", "4712", "4721", "4630", "4631", "4632", "4633", "4634", "4635", "4636", "4637", "4639"];
const CNAE_ENSINO = ["851", "852", "853", "854", "855"];
const CNAE_TERMINAL = ["4924", "4930", "5091", "5099", "5211", "5222", "5223", "5229", "4911", "4912"];
const CNAE_AERODROMO = ["5111", "5112", "5120", "5240"];

function soDigitos(v?: string | null) {
  return String(v ?? "").replace(/\D/g, "");
}

/* O Uso do Solo nem sempre traz um CNAE de verdade. Quando a atividade ainda não foi definida
 * ele imprime um código de preenchimento — "000000008 · Comércio sem uso definido" é o que veio
 * nos processos 48533 e 48535 (26/08/2026). Esse código não é uma atividade: tratá-lo como CNAE
 * real fazia todo gatilho de EIT/EIV responder "dispensado" (não é abastecimento, não é ensino,
 * não é terminal...), transformando FALTA DE DADO em dispensa automática — exatamente o que a
 * regra do Slot 5 proíbe. Placeholder agora vale o mesmo que CNAE ausente: "sem dado". */
export function cnaeEhPlaceholder(cnae: string | null | undefined) {
  // Só zeros, ou zeros seguidos de um único dígito (000000008, 00000000, 0...) — nenhum CNAE real
  // começa com zero: a seção A da CNAE começa em 01.
  return listaDeCnaes(cnae).some((d) => /^0+\d?$/.test(d));
}

/** O Uso do Solo com várias atividades grava todas no mesmo campo ("478140000 / 471130200"). Até
 * 22/12/2026 os dígitos eram colados num número só e apenas a PRIMEIRA atividade contava: supermercado
 * em segundo lugar saía dispensado de EIT/EIV. A barra de dentro do CNAE ("4711-3/02") não separa. */
export function listaDeCnaes(cnae: string | null | undefined): string[] {
  const texto = String(cnae ?? "");
  const partes = texto.split(/\s+\/\s*|\/(?=\s*\d{2}\.?\d{2})|[,;|\n]|\s+(?=\d)/).map(soDigitos).filter((d) => d.length >= 5);
  const tudo = soDigitos(texto);
  return partes.length ? partes : tudo ? [tudo] : [];
}

function ehAtividade(cnae: string | null | undefined, prefixos: string[]) {
  const lista = listaDeCnaes(cnae);
  if (!lista.length) return null;            // sem CNAE não dá para afirmar nem negar
  if (lista.some((d) => prefixos.some((p) => d.startsWith(p)))) return true; // basta UMA atividade
  if (cnaeEhPlaceholder(cnae)) return null;  // código de preenchimento também não afirma nem nega
  return false;
}

function numero(v?: number | null) {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Converte "2.265,41" (e variações) em 2265.41. Devolve null para vazio ou lixo. */
export function comoNumero(bruto: unknown): number | null {
  if (typeof bruto === "number") return Number.isFinite(bruto) ? bruto : null;
  const s = String(bruto ?? "").trim();
  if (!s) return null;
  const limpo = s.replace(/\s|m²|m2/gi, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  const n = Number(limpo);
  return Number.isFinite(n) ? n : null;
}

/**
 * Um gatilho de área: precisa saber se a ATIVIDADE se enquadra e comparar a ÁREA com o limite.
 * Três saídas, nunca chute: sem CNAE ou sem área → "sem_dado".
 */
function gatilhoDeArea(
  base: Omit<Gatilho, "veredito" | "conta">,
  ehDaAtividade: boolean | null,
  area: number | null,
  operador: ">=" | ">",
  limite: number,
): Gatilho {
  if (ehDaAtividade === false) {
    return { ...base, veredito: "dispensado", conta: "a atividade do Uso do Solo não é dessa lista" };
  }
  if (ehDaAtividade === null) {
    return { ...base, veredito: "sem_dado", conta: "falta o CNAE no Uso do Solo" };
  }
  if (area === null) {
    return { ...base, veredito: "sem_dado", conta: "falta a área ocupada pela atividade" };
  }
  const bate = operador === ">=" ? area >= limite : area > limite;
  const sinal = operador === ">=" ? (bate ? "≥" : "<") : bate ? ">" : "≤";
  return {
    ...base,
    veredito: bate ? "exigido" : "dispensado",
    conta: `${fmt(area)} m² ${sinal} ${fmt(limite)} m²`,
  };
}

function gatilhoDeContagem(
  base: Omit<Gatilho, "veredito" | "conta">,
  aplicavel: boolean | null,
  valor: number | null,
  limite: number,
  unidade: string,
): Gatilho {
  if (aplicavel === false) return { ...base, veredito: "dispensado", conta: `o projeto não tem ${unidade === "vagas" ? "uso habitacional" : unidade}` };
  if (valor === null) return { ...base, veredito: "sem_dado", conta: `falta ${unidade}` };
  const bate = valor > limite;
  return { ...base, veredito: bate ? "exigido" : "dispensado", conta: `${fmt(valor)} ${unidade} ${bate ? ">" : "≤"} ${fmt(limite)}` };
}

export function fmt(n: number) {
  return n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

/** Todos os gatilhos do EIT e do EIV, avaliados sobre os dados disponíveis. */
export function avaliarEstudos(d: DadosEstudos): Gatilho[] {
  const area = numero(d.areaAtividade);
  const abastecimento = ehAtividade(d.cnae, CNAE_ABASTECIMENTO);
  const ensino = ehAtividade(d.cnae, CNAE_ENSINO);
  const terminal = ehAtividade(d.cnae, CNAE_TERMINAL);
  const aerodromo = ehAtividade(d.cnae, CNAE_AERODROMO);
  const hab = d.habitacional === null || d.habitacional === undefined ? null : d.habitacional;

  const g: Gatilho[] = [];

  // ── EIT — Lei 10.977/2023, art. 5º ────────────────────────────────────────────────────────
  g.push(gatilhoDeArea(
    { id: "EIT_ABASTECIMENTO", estudo: "EIT", lei: "Lei 10.977/2023, art. 5º, IV",
      descricao: "centro de abastecimento, mercado, supermercado ou hipermercado" },
    abastecimento, area, ">=", 2000));

  g.push(gatilhoDeArea(
    { id: "EIT_ENSINO", estudo: "EIT", lei: "Lei 10.977/2023, art. 5º, V",
      descricao: "ensino e educação" },
    ensino, area, ">=", 2000));

  g.push(gatilhoDeContagem(
    { id: "EIT_VAGAS", estudo: "EIT", lei: "Lei 10.977/2023, art. 5º, II, VIII, X e XI",
      descricao: "uso habitacional, seriada, coletiva, conjunto residencial ou PDU" },
    hab, numero(d.vagas), 500, "vagas"));

  g.push(gatilhoDeContagem(
    { id: "EIT_REUNIAO", estudo: "EIT", lei: "Lei 10.977/2023, art. 5º, II",
      descricao: "atividade com reunião simultânea de pessoas" },
    null, numero(d.capacidadeReuniao), 600, "pessoas"));

  g.push({
    id: "EIT_TERMINAL", estudo: "EIT", lei: "Lei 10.977/2023, art. 5º, VI e VII",
    descricao: "terminal de cargas ou passageiros, estação férrea ou metrô",
    veredito: terminal === null ? "sem_dado" : terminal ? "exigido" : "dispensado",
    conta: terminal === null
      ? (cnaeEhPlaceholder(d.cnae)
        ? `o Uso do Solo não define a atividade (código ${listaDeCnaes(d.cnae).join(" / ")} — "sem uso definido")`
        : "falta o CNAE no Uso do Solo")
      : `CNAE ${listaDeCnaes(d.cnae).join(" / ") || "—"}`,
  });

  g.push({
    id: "EIT_AERODROMO", estudo: "EIT", lei: "Lei 10.977/2023, art. 5º, VII",
    descricao: "aeródromo, heliporto ou heliponto",
    veredito: aerodromo === null ? "sem_dado" : aerodromo ? "exigido" : "dispensado",
    conta: aerodromo === null
      ? (cnaeEhPlaceholder(d.cnae)
        ? `o Uso do Solo não define a atividade (código ${listaDeCnaes(d.cnae).join(" / ")} — "sem uso definido")`
        : "falta o CNAE no Uso do Solo")
      : `CNAE ${listaDeCnaes(d.cnae).join(" / ") || "—"}`,
  });

  // ── EIV — LC 349/2022, art. 262 e Lei 11.127/2024, art. 5º ────────────────────────────────
  g.push(gatilhoDeArea(
    { id: "EIV_ABASTECIMENTO", estudo: "EIV", lei: "LC 349/2022, art. 262, III · Lei 11.127/2024, art. 5º, III",
      descricao: "centro de abastecimento, mercado, supermercado ou hipermercado" },
    abastecimento, area, ">", 2000));

  g.push(gatilhoDeArea(
    { id: "EIV_ENSINO_AREA", estudo: "EIV", lei: "LC 349/2022, art. 262, IV",
      descricao: "ensino" },
    ensino, area, ">", 360));

  g.push(gatilhoDeContagem(
    { id: "EIV_ENSINO_ALUNOS", estudo: "EIV", lei: "LC 349/2022, art. 262, IV",
      descricao: "ensino, por alunos em um turno" },
    ensino, numero(d.alunosPorTurno), 100, "alunos por turno"));

  return g;
}

/** Resumo por estudo: exigido se QUALQUER gatilho dispara; dispensado só quando nenhum dispara e
 * nenhum ficou sem dado — pendência não vira dispensa. */
export function vereditoDoEstudo(gatilhos: Gatilho[], estudo: "EIT" | "EIV"): {
  veredito: Veredito; porQue: string; gatilhos: Gatilho[];
} {
  const meus = gatilhos.filter((g) => g.estudo === estudo);
  const exigem = meus.filter((g) => g.veredito === "exigido");
  const semDado = meus.filter((g) => g.veredito === "sem_dado");
  if (exigem.length) {
    return {
      veredito: "exigido",
      porQue: exigem.map((g) => `${g.descricao}: ${g.conta} (${g.lei})`).join(" · "),
      gatilhos: meus,
    };
  }
  if (semDado.length) {
    return {
      veredito: "sem_dado",
      porQue: `falta dado em ${semDado.length} gatilho(s): ${semDado.map((g) => g.conta).join(" · ")}`,
      gatilhos: meus,
    };
  }
  return { veredito: "dispensado", porQue: meus.map((g) => g.conta).join(" · "), gatilhos: meus };
}

/* ── Carga e descarga — Lei 10.845/2022, art. 16 + IN 2/2025, Anexo III ───────────────────────
 * A IN 8/2023 foi revogada pelo art. 19, I, da IN 2/2025; o piso de 25 m² para atividade do Anexo I
 * com pouco ou nenhum depósito (art. 3º da IN 8) não foi repetido. Regra decidida pelo Fábio em
 * 22/12/2026, uma conta por inciso do art. 16:
 *   • I   — depósito/produção ≥ 180 m²: conta sobre depósito/produção (§ 1º);
 *   • II  — atividade do Anexo I: área ocupada pela atividade − área administrativa (§ 2º), também
 *           quando se enquadra no I ao mesmo tempo (IN 2/2025, arts. 5º e 6º);
 *   • III — macroprojeto ou sujeito a EIT/EIV: o órgão de trânsito define, mínimo de 50 m² (§ 3º). */

/** Anexo III da IN 2/2025: faixa da área de cálculo → pátio mínimo. Abaixo de 180 m² é isento; a
 * faixa de cima é aberta e cai em estudo específico, com piso de 50 m². */
export const FAIXAS_PATIO: { ate: number; minimo: number; rotulo: string }[] = [
  { ate: 360, minimo: 25, rotulo: "180,00 a 360,00 m²" },
  { ate: 540, minimo: 50, rotulo: "360,01 a 540,00 m²" },
  { ate: 1500, minimo: 100, rotulo: "540,01 a 1.500,00 m²" },
  { ate: 3000, minimo: 200, rotulo: "1.500,01 a 3.000,00 m²" },
  { ate: 5000, minimo: 400, rotulo: "3.000,01 a 5.000,00 m²" },
];

export type ExigenciaCarga = {
  veredito: Veredito;
  /** Área mínima do pátio, quando obrigatório. */
  minimo: number | null;
  /** Se o pátio desenhado atende — null quando não há área projetada informada. */
  atende: boolean | null;
  porQue: string;
  /** Acima de 5.000 m², ou sujeito a EIT/EIV, o dimensionamento sai de estudo específico. */
  estudoEspecifico: boolean;
};

type ContaPatio = Omit<ExigenciaCarga, "atende">;

/** Aplica o Anexo III da IN 2/2025 a uma área já calculada. `conta` descreve de onde ela saiu. */
function patioPelaFaixa(area: number, conta: string): ContaPatio {
  if (area < 180) {
    return { veredito: "dispensado", minimo: null, estudoEspecifico: false,
      porQue: `${conta} < 180,00 m² — isento (Anexo III da IN 2/2025)` };
  }
  if (area > 5000) {
    return { veredito: "exigido", minimo: 50, estudoEspecifico: true,
      porQue: `${conta}, acima de 5.000,00 m² — dimensionamento por estudo específico, respeitado o mínimo de 50,00 m² (Anexo III da IN 2/2025)` };
  }
  const faixa = FAIXAS_PATIO.find((f) => area <= f.ate)!;
  return { veredito: "exigido", minimo: faixa.minimo, estudoEspecifico: false,
    porQue: `${conta} (faixa ${faixa.rotulo}) — pátio mínimo de ${fmt(faixa.minimo)},00 m² (Anexo III da IN 2/2025)` };
}

/** Incisos I e II do art. 16: os que se resolvem pela tabela. */
function patioPelaAtividade(d: DadosEstudos): ContaPatio {
  const semDado = (porQue: string): ContaPatio =>
    ({ veredito: "sem_dado", minimo: null, estudoEspecifico: false, porQue });
  const dep = numero(d.areaDepositoProducao);

  if (d.atividadeAnexoI !== true) {
    if (dep === null) {
      return semDado("falta a somatória das áreas de produção e/ou depósito (Lei 10.845/2022, art. 16, I) — ou marque que a atividade exige carga e descarga");
    }
    return patioPelaFaixa(dep, `depósito/produção de ${fmt(dep)} m²`);
  }

  const lei = "Lei 10.845/2022, art. 16, § 2º";
  const ocupada = numero(d.areaAtividade);
  const adm = numero(d.areaAdministrativa);
  if (ocupada === null) return semDado(`falta no LIP a área ocupada pela atividade (${lei})`);
  // Sem a administrativa só dá para concluir quando a área cheia já é isenta: descontar não a aumenta.
  if (adm === null) {
    if (ocupada < 180) return patioPelaFaixa(ocupada, `área ocupada pela atividade de ${fmt(ocupada)} m² (${lei})`);
    return semDado(`falta a área administrativa, descontada da área ocupada pela atividade (${lei}) — informe 0 se não houver`);
  }
  if (adm < 0 || adm > ocupada) {
    return semDado(`a área administrativa (${fmt(adm)} m²) não cabe na área ocupada pela atividade (${fmt(ocupada)} m²) — confira os números`);
  }
  return patioPelaFaixa(ocupada - adm,
    `área ocupada ${fmt(ocupada)} m² − administrativa ${fmt(adm)} m² = ${fmt(ocupada - adm)} m² (${lei})`);
}

export function avaliarCargaDescarga(d: DadosEstudos): ExigenciaCarga {
  const patio = numero(d.areaPatioProjetada);
  const base = patioPelaAtividade(d);

  const gatilhos = avaliarEstudos(d);
  const estudos = (["EIT", "EIV"] as const).map((e) => ({ e, v: vereditoDoEstudo(gatilhos, e).veredito }));
  const motivos: string[] = estudos.filter((x) => x.v === "exigido").map((x) => x.e);
  const ocupada = numero(d.areaAtividade);
  // Macroprojeto (Plano Diretor, glossário 1.51) é de atividade econômica: não vale para habitação.
  if (ocupada !== null && ocupada > 5000 && d.habitacional !== true) motivos.unshift("macroprojeto");

  if (motivos.length) {
    // O órgão de trânsito define; o piso é 50 m², ou o da tabela quando ela já pede mais.
    const minimo = Math.max(50, base.minimo ?? 0);
    return {
      veredito: "exigido", minimo, estudoEspecifico: true,
      atende: patio === null ? null : patio >= minimo,
      porQue: `${motivos.join(" + ")} — pátio definido pelo órgão de trânsito, mínimo de 50,00 m² (Lei 10.845/2022, art. 16, III e § 3º)`
        + (base.veredito === "dispensado" ? "" : ` · pela atividade: ${base.porQue}`),
    };
  }

  const pendentes = estudos.filter((x) => x.v === "sem_dado").map((x) => x.e);
  return {
    ...base,
    atende: base.minimo === null || patio === null ? null : patio >= base.minimo,
    // A isenção pela área não alcança o inciso III: enquanto EIT/EIV estiver em aberto, avisa.
    porQue: base.porQue + (base.veredito === "dispensado" && pendentes.length
      ? ` · atenção: ${pendentes.join(" e ")} ainda sem dado — se for exigido, o pátio mínimo é de 50,00 m²` : ""),
  };
}

/** Lê do `processos.dados` do LIP o que os três motores precisam. */
export function dadosDoLip(dados: Record<string, any> | null | undefined): DadosEstudos {
  const valor = (chave: string) => dados?.[chave]?.valor ?? null;
  const simNao = (chave: string) => {
    const v = String(valor(chave) ?? "").trim().toUpperCase();
    if (!v || v === "NP") return null;
    return v === "SIM";
  };
  return {
    cnae: valor("cnae"),
    areaAtividade: comoNumero(valor("areaOcupadaPelaAtividade")),
    vagas: comoNumero(valor("totalDeVagasAtendidasParaAtividade")) ?? comoNumero(valor("totalDeVagasExigidasParaEssas")),
    habitacional: simNao("habitacional"),
  };
}
