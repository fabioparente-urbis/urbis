# URBIS — vocabulário e convenções do projeto

Arquivo lido automaticamente por qualquer sessão de IA que abrir este repositório.
Serve para não precisar reexplicar as mesmas coisas a cada conversa.

## Vocabulário: módulos principais x satélites

Quando o Fábio disser **"módulos principais"**, está falando de:

| módulo | o que é | onde vive |
|---|---|---|
| **LIP** | Leitura Inteligente de Processo — a ficha do processo | `app/processo/ProcessoClient.tsx` |
| **MAC** | Módulo de Análises e Conformidades — o checklist | `app/analise-*/[codigo]/page.tsx` |

Quando disser **"módulos satélites"**, está falando de **todo o resto** — e a lista é aberta:
qualquer módulo novo que apareça entra automaticamente nela.

| módulo | o que é | fonte de dados |
|---|---|---|
| **URBI** | assistente de conversa do sistema | `app/api/urbi/*` |
| **MAP** | Auditoria e Produtividade | `auditoria_eventos` |
| **MRP** | Minha Produtividade (pontuação do analista) | `mrp_registros` |
| **MDP** | Despachos e Pareceres — registro do que SAIU | `mdp_registros` |
| **tag / pilha** | marcação do processo na pilha | `processos.tags` |
| **MHD** | Histórico e Documentos — memória do que ENTROU, por hash | `mhd_documentos` / `mhd_versoes` / `mhd_conteudos` |

**Regra que decorre disso:** todo módulo principal deve disparar para **todos** os satélites.
Quando implementar um documento, uma emissão ou uma ação relevante num slot, verifique se ela
alimenta cada um deles — não só o que a tarefa pediu. Uma emissão que não chega ao MDP, por
exemplo, deixa 16 campos do LIP "aguardando o fato" para sempre (ver
`lib/lipDocumentosEmitidos.ts`).

## Slots

Um "slot" é um tipo de processo. Cada um tem seu checklist e seus documentos.

- **Slot 1** — Regularização SEI (`regularizacao`)
- **Slot 2** — Aceite SEI (`aceite_sei`)
- **Slot 3** — Regularização PED (`slot_03`) — nasceu em 16/10/2026 como cópia 100% do Slot 1
- **Slot 4** — Aceite PED (`slot_04`) — nasceu em 16/10/2026 como cópia 100% do Slot 2
- **Slot 5** — Aprovação de Projeto (`slot_05`)

**Slots 3 e 4 (PED)** — plano e registro completo em `docs/URBIS_PLANO_SLOTS_3_4_PED.md`.
- Regras em `lib/regularizacaoPed/` e `lib/aceitePed/` (inclui `lip/` com as bibliotecas de LIP
  próprias); rotas `/api/regularizacao-ped/*`, `/api/aceite-ped/*` e `*-ped`; geradores em
  `lib/geradores/regularizacaoPed/` e `lib/geradores/aceitePed/`; fichas do LIP em
  `components/regularizacaoPed/LipRegularizacaoPed.tsx` e `components/aceitePed/LipAceitePed.tsx`;
  telas do MAC `app/analise-regularizacao-ped/` e `app/analise-aceite-ped/`.
- Prompts e checklists: as rotas PED usam SÓ os do próprio slot. As rotas comuns caem no prompt de
  qualquer assunto quando o slot não tem o seu; as PED param e avisam.
- **Slug nunca por prefixo.** Os arquivos do Slot 1/2 decidem por `startsWith("regularizacao")` /
  `startsWith("aceite")`. Por isso os slugs PED são `slot_03`/`slot_04` (e não `regularizacao_ped`),
  e todo arquivo PED se reconhece por igualdade exata (`ehRegularizacaoPed` / `ehAceitePed`).
- Número do processo: 3/4 aceitam **qualquer formato** (18/12/2026, `numeracaoDoAssunto` em
  `lib/numeracao.ts`; prova `scripts/testar_numeracao_ped_livre.mts`). O número pode ter espaço ou
  barra: sempre `encodeURIComponent` ao montar endereço e `decodeURIComponent` ao ler de `useParams`.
- Condições bloqueantes do URBI: o 3/4 tem liga/desliga próprio em `urbi_regras_bloqueio_slot`;
  o 1/2 segue em `urbi_regras_bloqueio`.
- Provas que precisam continuar passando: `scripts/testar_regras_slots_3_4_ped.mts` e
  `scripts/testar_geradores_slots_3_4_ped.mts` (documentos byte a byte iguais aos do 1/2 até
  alguém mudar uma regra PED de propósito — aí o teste é atualizado junto).

**5 programas independentes dentro de uma plataforma** (decisão do Fábio, 16/10/2026 — "QUERO QUE
SEJAM 5 PROGRAMAS INDEPENDENTES DENTRO DE UMA PLATAFORMA RODEADO POR MODULOS COMUNS E NUMEROS DE
PARECERES E DESPACHOS COMUNS"). Cada slot é um programa completo e próprio: **LIP** (ficha + rotas
de leitura, salvar, carregar, histórico), **MAC** (tela + rotas) e **geração de documentos**.
Quando o comportamento precisa ser igual, o código é reproduzido por leitura, nunca compartilhado.
Dois atos que hoje se parecem são de setores diferentes e podem divergir amanhã — um ajuste num
não pode mudar o outro em silêncio.

**Comum a todos (de propósito):** os módulos satélites (MRP, MDP, MAP, MHD, URBI, tag/Pilha,
Vigia), a numeração de despachos e pareceres (`/api/numeracao/proximo`, **fonte única**, mesmas
regras — não criar série por slot), cadastros gerais (assuntos, logradouros, profissionais),
login, banco e utilitários puros sem regra de slot.

**Estado da separação do LIP (16/10/2026): os 5 slots têm ficha do LIP e rotas próprias.**

| slot | ficha do LIP | rotas de LIP/MAC | prova |
|---|---|---|---|
| 1 | `/lip-regularizacao-sei/<id>` (`components/regularizacao/LipRegularizacaoSei.tsx`) | `/api/regularizacao-sei/*` | `scripts/testar_slot1_lip_proprio.mts` |
| 2 | `/lip-aceite-sei/<id>` (`components/aceiteSei/LipAceiteSei.tsx`) | `/api/aceite-sei/*` | `scripts/testar_slot2_lip_proprio.mts` |
| 3 | `/lip-regularizacao-ped/<id>` | `/api/regularizacao-ped/*` | `scripts/testar_*_slots_3_4_ped.mts` |
| 4 | `/lip-aceite-ped/<id>` | `/api/aceite-ped/*` | idem |
| 5 | `/lip-aprovacao-projeto/<id>` (`components/aprovacaoProjeto/LipAprovacaoProjeto.tsx`) | `/api/aprovacao-projeto/*` + `/api/mac/slot-05/*` | `scripts/testar_slot5_lip_proprio.mts` |

`/processo/<id>?tipo=<slug>` (e `/processo/<id>` sem tipo, que sempre abriu como Regularização) só
encaminha. Cada slot tem o seu interruptor da leitura única (o Slot 1 ficou com
`leitura_unica_lip_mac_ativo`, o de sempre). `app/processo/ProcessoClient.tsx` e as rotas comuns de
LIP/MAC (`/api/lip/*`, `/api/processo/*`, `/api/mac/{p3,checklists,...}`, `/api/admin/lip`) não
servem mais nenhum slot ativo — viraram código morto, mantido por enquanto; a exceção é
`/api/processo/salvar`, que o "Cadastrar" da tela inicial (`app/page.tsx`) ainda usa para CRIAR o
processo. Slot novo nasce com ficha e rotas próprias, nunca na ficha comum.

## Regras de trabalho

- **Não mexer num slot sem pedido explícito para aquele slot.** Só o slot autorizado na sessão fica
  destravado.
- **Nunca emitir documento no lugar do analista.** Gerar arquivo de teste local é permitido;
  consumir número da faixa de numeração, não. O `commit` da numeração é sempre ação do usuário
  pela tela.
- **Consumir número só depois do documento pronto.** A faixa é finita e um buraco nela não se
  desfaz.
- **Nunca deixar item sumir em silêncio.** Marca presa a item desativado do checklist não pode
  simplesmente não aparecer no documento — conte e reporte (ver o cabeçalho
  `X-Exigencias-Perdidas` em `app/api/mac/slot-05/despacho/route.ts`).

### 📓 OBS COD — registro obrigatório de sessão (regra declarada em 2026-09-08)

**Toda sessão de IA que fizer uma mudança real no código, banco ou comportamento do sistema
termina registrando uma entrada no OBS COD** — não é opcional e não depende do Fábio pedir.
"Real" exclui só resposta a pergunta e leitura/exploração sem mudança; qualquer commit,
correção, decisão de arquitetura ou risco identificado entra.

Registrar assim, sem sessão logada no navegador nem inventar data/hora manualmente:

```bash
node scripts/registrar_obs_cod.mjs \
  --titulo "Resumo curto do que mudou" \
  --texto "O que foi feito, por quê, e o que ficou pendente." \
  --categoria decisao \
  --onde "arquivo(s)/rota(s) principais tocados"
```

`--categoria`: `arquitetura` | `bug` | `decisao` | `pendencia` | `risco`. Data e hora são do
próprio banco (`criado_em`), nunca escritas à mão. Uma sessão com várias mudanças não
relacionadas registra uma entrada por mudança, não um resumo genérico no fim.

O item fica **aberto** por padrão — resolver é ação do Fábio pela tela (`/admin/configuracoes`,
aba OBS COD), depois de conferir que funcionou. Não marcar como resolvido no registro.

### 📱 MOBILE — pensar no celular em toda mudança (regra suprema, declarada em 2026-10-25)

Pedido do Fábio: "toda vez que eu criar ou modificar algo, já pensar nas implicações do mobile...
vou esquecer, mas você vai me lembrar sempre". Plano de referência: `docs/URBIS_MOBILE_PLANO.md`.

**⛔ ACIMA DE TUDO — o Mobile não pode atrapalhar o URBIS em NADA** (Fábio, 25/10/2026: "não
pode atrapalhar a utilização do URBIS em NADA! a prioridade NÃO É O MOBILE... é no Mac/PC").
- **A prioridade é sempre o URBIS no Mac/PC.** Nenhuma tarefa de Mobile passa na frente de
  defeito, pedido ou trabalho do computador.
- **Nenhuma mudança feita por causa do Mobile pode mudar o que o analista vê ou faz no
  computador**: telas, botões, velocidade, login, tempo de sessão, fluxo de trabalho, documentos.
  O Mobile vive na área própria (`/m`, `/api/mobile/*`) e **se acomoda ao computador, nunca o
  contrário**.
- Se alguma trava de segurança pensada para o Mobile exigir mexer em algo comum (login, sessão,
  `autenticar()`), avisar o efeito no computador **antes**, em linguagem simples, e só fazer com
  autorização. Na dúvida, o computador ganha e o Mobile espera ou muda de desenho.
- O Mobile **não pode pesar no servidor nem no banco** a ponto de deixar o URBIS do computador
  lento (lição do Radar, 22/09).
- A linha "📱 Mobile:" é lembrete curto, não trava: ela nunca atrasa nem complica uma entrega do
  computador.

**Vale mesmo antes de o mobile existir** e mesmo quando o pedido não fala de celular. Toda tarefa
que crie ou modifique tela, rota, tabela, documento, permissão ou login passa por esta conferência,
e **a resposta final ao Fábio sempre traz uma linha "📱 Mobile:"** com o resultado — ainda que seja
"sem impacto no mobile". Ele não precisa lembrar de pedir.

Conferir, nesta ordem:
1. **Segurança:** a mudança abre rota sensível sem autenticação e autorização, cria rota pública
   fora da lista fechada de exceções, devolve campo a mais (CPF, nome, endereço) ou enfraquece
   sessão/login? Se sim, avisar ANTES de implementar — o mobile depende da Fase S do plano.
2. **Celular vê?** O dado novo deveria aparecer na consulta do celular (plano: seção 5 e "Camada 5" da seção 4)?
   Se sim, anotar como pendência do mobile; se for dado pessoal, dizer como mascarar.
3. **Celular nunca faz:** a mudança cria ação de emitir, consumir número, apagar, configurar,
   criar/zerar/copiar análise ou chamar a IA? Essas ficam **só no computador** — nunca expor em
   `/api/mobile/*`. Para quase todos, o Mobile é **só leitura**. Única exceção aprovada (Fábio,
   23/12/2026, plano `docs/URBIS_MOBILE_PLANO.md` seção 6.5, "Fase E"): **marcar itens e escrever
   observações da análise já aberta**, só para quem tiver o nível "Consulta e análise" (no máximo 3
   pessoas, 90 dias) e só nos processos liberados no computador; começa pelo Slot 5. Qualquer outra
   função que altere dado pelo celular (tag, foto, outra) precisa de avaliação de segurança própria,
   aprovada pelo Fábio, antes.
4. **Rotas do mobile:** se mexeu em tabela comum lida pelo celular (`processos`, MDP, MRP, MAP,
   MHD, tags), conferir que as rotas `/api/mobile/*` (quando existirem) continuam certas.
5. **Tela:** tela nova do computador aberta no celular deve mostrar "esta tela é para computador",
   não quebrar.
6. **Sessão e aparelho:** mudança em login, logout, inativação de usuário ou cookies precisa
   derrubar também as sessões do celular (tabela de aparelhos do plano, camada 4).

Se a mudança afeta o plano, atualizar `docs/URBIS_MOBILE_PLANO.md` (seção certa + Histórico de
versões + Versão/Data no cabeçalho) na mesma tarefa.

### ⛔ Slot 5 — manuais versionados (regra suprema, declarada em 2026-08-25)

**Toda modificação, ampliação, alteração ou expansão do Slot 5 obriga a atualizar, versionar e
datar OS DOIS manuais**, `docs/manuais/MANUAL_SLOT5_LIP.md` e `docs/manuais/MANUAL_SLOT5_MAC.md`.

Vale mesmo quando o trabalho tocou só um dos módulos: o manual do módulo que não mudou registra,
na mesma data, que foi conferido e o que mudou do outro lado. Nenhuma tarefa do Slot 5 se encerra
sem isso — nem correção de bug, nem ajuste de texto de botão.

Ordem obrigatória, nos dois arquivos:
1. escrever o que mudou **na seção certa** do manual, não só no histórico;
2. acrescentar a linha nova em **Histórico de versões** (versão + data + o que mudou);
3. subir o `**Versão:**` e o `**Data:**` do cabeçalho.

Os manuais são servidos na tela (`/manuais/slot5`, ver `lib/manuaisSlot5.ts`): manual desatualizado
não é documentação velha parada num diretório, é instrução errada na frente do analista.
