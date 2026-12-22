// Filtros de tema do MAC do Slot 5: usados pela tela e pela rota da leitura da pasta.

/* --- Filtros de tema (marcados pelo analista ou diagnosticados na leitura) ----------------------
 * Cada um responde a uma pergunta de sim/não sobre o processo. Marcado = o tema NÃO existe aqui,
 * então todo item do checklist que trata dele sai da análise (Não se Aplica, azul).
 * Os termos casam por palavra inteira e sem acento — "MILITAR" sozinho não entra na lista porque
 * casaria com "CORPO DE BOMBEIROS MILITAR", que é nota de carimbo de todo projeto. */
export type FiltroTema = {
  id: string; rotulo: string; tema: string; termos: string[]; explica: string;
  /** Quando presente, ignora `termos` e usa exatamente estes ids — para os casos em que o texto
   * sozinho não separa um item do outro (ex.: os três itens de "Opção 1/2/3" do índice
   * paisagístico citam Art. 192 duas vezes; casar por palavra pegaria os dois). */
  idsExplicitos?: string[];
  /** SOMA aos `termos` (ao contrário de `idsExplicitos`, que substitui). Para o item que pertence
   * ao tema mas não cita a sigla — tipicamente a continuação de uma lista, onde só a primeira
   * linha nomeia o assunto e as seguintes seguem só com "inc. VI e VII". */
  idsExtras?: string[];
  /** Item que cita a palavra mas NÃO pertence ao tema: nunca sai por este filtro. */
  idsFora?: string[];
};

export const FILTROS_TEMA: FiltroTema[] = [
  {
    id: "aeroportuaria",
    rotulo: "🛫 Sem zona aeroportuária",
    tema: "terreno em zona aeroportuária (exige De Acordo da COMAER / ICA / ANAC)",
    termos: ["COMAER", "AERONAUTICA", "AEROPORTUARIA", "AEROPORTUARIAS", "AEROPORTO", "ANAC", "AERODROMO", "ICA"],
    explica: "o terreno não está em zona aeroportuária — cai o que depende de COMAER/ICA/ANAC",
  },
  {
    id: "central",
    rotulo: "🏛️ Não é Setor Central",
    tema: "terreno no Setor Central",
    // "SETORES CENTRAL" cobre "Nos setores Central e Campinas"; "SETOR CENTRAL" cobre o singular.
    termos: ["SETOR CENTRAL", "SETORES CENTRAL"],
    explica: "o terreno não fica no Setor Central",
  },
  {
    id: "campinas",
    rotulo: "🏛️ Não é Setor Campinas",
    tema: "terreno no Setor Campinas",
    termos: ["CAMPINAS"],
    explica: "o terreno não fica no Setor Campinas",
  },
  {
    // "Setor Sul" no checklist aparece nos DOIS sentidos: ord=174 é a regra QUE VALE pra quem
    // está no Setor Sul; ord=119/120/186 são regras que valem pra quem NÃO ESTÁ ("EXCETO SETOR
    // SUL") — um filtro por palavra pegaria os quatro e inverteria o sentido dos três últimos.
    // Por isso só o item certo, por id.
    id: "sul",
    rotulo: "🏛️ Não é Setor Sul",
    tema: "terreno no Setor Sul",
    termos: [],
    idsExplicitos: ["ccdad59c-b515-4164-9ce9-c3f70e415630"],
    explica: "o terreno não fica no Setor Sul",
  },
  {
    id: "eit",
    rotulo: "🚦 Sem EIT",
    tema: "empreendimento sujeito a Estudo de Impacto de Trânsito (EIT/RIT)",
    termos: ["EIT", "RIT", "IMPACTO DE TRANSITO"],
    /* Continuação da lista de polos geradores do Art. 267: a primeira linha diz "EIT. Considerar
     * os seguintes empreendimentos...", e estas seguem só com o inciso, sem repetir a sigla.
     * Ficavam órfãs quando o filtro do banco "S/ EIT E EIV" foi desativado (26/08/2026). */
    idsExtras: [
      "1406b3ce-cc6f-4a9e-b7d9-13a461b7e309", // Ceasa/supermercado > 2.000 m², inc. III
      "1d9b3b42-7e77-49af-8f0f-be57f553751e", // terminal de cargas/passageiros, estação, inc. VI e VII
      "7172db39-b89e-4302-8bff-02d0c713861d", // Ceasa/supermercado >= 2.000 m², inc. IV
      "aef26efc-8275-4e59-abcc-adfc8c1a32c0", // aeródromo, heliporto, heliponto, inc. VII
    ],
    explica: "o empreendimento não é polo gerador de tráfego pelos limites da Lei 10.977/2023",
  },
  {
    id: "eiv",
    rotulo: "🏘️ Sem EIV",
    tema: "empreendimento sujeito a Estudo de Impacto de Vizinhança (EIV/RIV)",
    termos: ["EIV", "RIV", "IMPACTO DE VIZINHANCA"],
    // Continuação da lista do Art. 262 ("Estarão sujeitos ao EIV: ..."), sem repetir a sigla.
    idsExtras: ["df12a5c6-b8ee-4802-80b2-39e0a09ff12b"], // operação urbana e lei específica, inc. VIII e IX
    explica: "o empreendimento não atinge os limites do art. 262 da LC 349/2022",
  },
  {
    id: "macroprojeto",
    rotulo: "🏗️ Não é macroprojeto",
    tema: "empreendimento classificado como macroprojeto",
    termos: ["MACROPROJETO", "MACROPROJETOS"],
    explica: "o empreendimento não é macroprojeto",
  },
  {
    // Os 3 itens de "Opção 1/2/3" do índice paisagístico (ÍTEM 19) — a lei dá três caminhos pra
    // atender o mesmo requisito, o projeto só precisa atender UM. Marcar a opção usada tira as
    // outras duas da análise. Por id, não por texto: os três citam Art. 192/85 em comum.
    id: "ip_opcao_1",
    rotulo: "🌿 IP Opção 1",
    tema: 'índice paisagístico atendido pela Opção 1 (Art. 192 LC 349/2022 — 15% permeável)',
    termos: [],
    idsExplicitos: ["32451fec-cde2-4a00-81e7-e41bebea0a42", "04085d11-3204-4795-93c5-0e64f0423ff9"],
    explica: "atendido pela Opção 1 — as opções 2 e 3 não se aplicam",
  },
  {
    id: "ip_opcao_2",
    rotulo: "🌿 IP Opção 2",
    tema: 'índice paisagístico atendido pela Opção 2 (Art. 192 LC 349/2022 — 15%/10%/não permeável)',
    termos: [],
    idsExplicitos: ["7f6ae634-2db2-4e10-9ad5-dd9fe70256c2", "04085d11-3204-4795-93c5-0e64f0423ff9"],
    explica: "atendido pela Opção 2 — as opções 1 e 3 não se aplicam",
  },
  {
    id: "ip_opcao_3",
    rotulo: "🌿 IP Opção 3",
    tema: 'índice paisagístico atendido pela Opção 3 (Art.85 LC 364/2023 — 25% não permeável)',
    termos: [],
    idsExplicitos: ["7f6ae634-2db2-4e10-9ad5-dd9fe70256c2", "32451fec-cde2-4a00-81e7-e41bebea0a42"],
    explica: "atendido pela Opção 3 — as opções 1 e 2 não se aplicam",
  },
  {
    id: "carga",
    rotulo: "🚚 Sem carga e descarga",
    tema: "pátio de carga e descarga exigido para o empreendimento",
    termos: ["CARGA E DESCARGA", "CARGA/DESCARGA", "DOCA", "DOCAS"],
    explica: "o empreendimento não é obrigado a ter pátio de carga e descarga",
  },
  {
    id: "gaveta",
    rotulo: "🅿️ Não tem vaga de gaveta",
    tema: "vaga de gaveta (vaga atrás de outra, dependente de manobra) no projeto",
    termos: ["GAVETA", "GAVETAS"],
    explica: "o projeto não tem vaga de gaveta",
  },
  {
    id: "manobrista",
    rotulo: "🧑‍✈️ Sem manobrista",
    tema: "manobrista no projeto",
    termos: ["MANOBRISTA", "MANOBRISTAS"],
    explica: "o projeto não tem manobrista",
  },
  {
    id: "planta_popular",
    rotulo: "🏠 Não é Planta Popular",
    tema: "projeto de Planta Popular",
    termos: ["PLANTA POPULAR"],
    explica: "o projeto não é de Planta Popular",
  },
  {
    id: "rampa",
    rotulo: "🪜 Sem rampa",
    // Um tema só, como o Fábio pediu: a resposta é "não" quando o projeto não tem rampa NENHUMA —
    // nem de veículos (garagem) nem de acessibilidade. Dos 15 itens alcançados, 6 são de
    // estacionamento e 6 da NBR 9050, então a distinção importa antes de marcar.
    tema: "rampa desenhada no projeto — de veículos (garagem) ou de acessibilidade",
    termos: ["RAMPA", "RAMPAS"],
    /* 22/12/2026 (48618): citam "rampa" mas valem sem ela — o filtro escondia a falta de elevador
     * e o tamanho das vagas (título "RAMPAS: vide Anexo XVII", conteúdo de vaga). */
    idsFora: [
      "65ba861c-aac2-4a24-8d5a-504d0604fa17", // duas formas de deslocamento vertical (6.3)
      "36e827bf-b5e8-4e08-bc89-3013eb627c3d", // inclinação do piso
      "182abd45-de1f-4cd1-accf-0e35728226f2", // circulação, manobra e estacionamento livres
      "b7540caf-a383-462a-864b-54acfebc47da", // tamanho da vaga P
      "d4350469-258f-46b3-8ec6-7a3c23134826", // tamanho da vaga M
      "c6b5891a-ac71-44be-a21c-e22ef974f637", // tamanho da vaga G
      "f475b1e9-9c87-43f7-9625-f28d5c592857", // vaga acessível
    ],
    explica: "o projeto não tem rampa",
  },
  {
    id: "lazer",
    rotulo: "🏊 Sem área de lazer",
    tema: "área de lazer no projeto (piscina, playground, quadra, salão de festas)",
    termos: ["LAZER", "RECREACAO", "PLAYGROUND", "PISCINA", "PISCINAS", "DECKS", "DUCHAS",
             "QUADRA ESPORTIVA", "SALAO DE FESTAS", "ESPORTES"],
    explica: "o projeto não tem área de lazer",
  },
  {
    id: "baia_desaceleracao",
    rotulo: "🚗 Sem baia de desaceleração",
    tema: "baia de desaceleração de velocidade exigida no acesso ao terreno",
    termos: ["BAIA", "BAIAS"],
    explica: "o projeto não tem baia de desaceleração",
  },
  {
    id: "saliencia",
    rotulo: "🧱 Sem saliência",
    tema: "saliência acessória sobre o recuo (brise, floreira, balcão, beiral...)",
    termos: ["SALIENCIA", "SALIENCIAS"],
    explica: "o projeto não tem saliência sobre o recuo",
  },
];
