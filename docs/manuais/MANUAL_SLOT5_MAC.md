# Manual do MAC — Slot 5 (Aprovação de Projeto)

**Versão:** 1.93
**Data:** 2027-01-02
**Módulo:** MAC — Slot 5
**Autor:** Claude (sessão Cantus)

---

> ## ⛔ REGRA SUPREMA DO SLOT 5 — manuais versionados
>
> **Toda modificação, ampliação, alteração ou expansão do Slot 5 obriga a atualizar, versionar e
> datar OS DOIS manuais** — este e o seu par (`MANUAL_SLOT5_LIP.md` e `MANUAL_SLOT5_MAC.md`).
> Não é opcional e não depende de o trabalho ter tocado só um dos módulos: o manual do módulo que
> não mudou registra, na mesma data, que foi conferido e o que mudou do outro lado.
>
> Ordem obrigatória, antes de encerrar qualquer tarefa do Slot 5:
> 1. escrever o que mudou na seção certa do manual (não só no histórico);
> 2. acrescentar a linha nova em **Histórico de versões**, com versão e data;
> 3. subir o `**Versão:**` e o `**Data:**` do cabeçalho;
> 4. repetir 1-3 no outro manual.
>
> Regra declarada pelo Fábio em 2026-08-25. Registrada também no `CLAUDE.md` do repositório.

---

## 1. O que é o MAC no Slot 5

> **Uma análise por vez na abertura (29/12/2026):** ao abrir o checklist pela primeira vez, todas as gravações automáticas usam a mesma análise, que é a 1ª.

O **MAC** (Módulo de Análises e Conformidades) é um dos dois **módulos principais** do URBIS (o
outro é o LIP — ver [`MANUAL_SLOT5_LIP.md`](./MANUAL_SLOT5_LIP.md)). É o checklist de conformidade:
cada item representa uma exigência legal ou técnica que o projeto precisa cumprir para ser aprovado.

O Slot 5 (Aprovação de Projeto) tem hoje uma **tela própria** de MAC — diferente do Slot 1
(Regularização SEI), que usava a tela do Slot 1 antes de o Slot 5 ganhar a sua. Este manual cobre
o MAC como implementado hoje para o Slot 5: modelo de dados, tela, motor de execução, reconciliação
do checklist contra a planilha real do Fábio, geração de documentos e o backlog oficial pendente.

---

## 2. Modelo de dados

**Modelo do checklist do Slot 5**: `modelo_id = 88451782-86ed-47b5-b34c-e2e2b8f3a99f`, dentro da
tabela `mac_checklist_itens` (que guarda, na mesma tabela, os itens dos 3 modelos existentes — Slot
5 + Regularização + Aceite — sempre filtrar por `modelo_id`, nunca confiar em filtro por nome de
grupo sozinho, ver seção 5.9 "armadilha grave").

**Contagem ao vivo nesta sessão (25/08/2026, consultado direto no banco)**: **774 itens totais**
no modelo do Slot 5, dos quais **538 ativos**. Este número mudou várias vezes ao longo do trabalho
de reconciliação (ver seção 5) — a memória de sessões anteriores registra 768→731→718→697→660→
575→572, e o valor vivo hoje (538) reflete lotes de SQL que o Fábio rodou nas últimas 24h, alguns
dos quais não tinham sido reconferidos nas memórias de sessão até este manual ser escrito. **Trate
538 como o número correto no momento deste manual, mas reconfira contra o banco antes de qualquer
trabalho que dependa da contagem exata** — a reconciliação foi declarada 100% fechada em
25/08/2026 (seção 5.10), mas o número final de itens ativos após os últimos lotes de SQL não foi
reconferido byte a byte contra a lista completa dos 48 grupos neste manual.

Vínculos (contagem ao vivo, 25/08/2026): `mac_bip_vinculos` **727** (item do checklist ↔ artigo de
lei) · `mac_lip_vinculos` **147** (item do checklist ↔ campo do LIP). Ambos caíram desde os números
originais de 29/07 (887 e 160) por causa da limpeza de duplicatas feita durante a reconciliação.

**Classificações originais confirmadas em 29/07/2026** (antes da reconciliação começar — não
reconferidas depois, porque a reconciliação desativou itens sem recalcular classificação):
- **BIP**: 655 VINCULADO_BIP · 91 SEM_FUNDAMENTO_BIP · 22 REVISAO_MANUAL
- **LIP**: 42 AUTOMATIZAVEL · 45 PARCIALMENTE_AUTOMATIZAVEL · ~658 MANUAL_COM_EVIDENCIA_LIP · 23
  REVISAO_MANUAL

---

## 3. A tela própria do MAC do Slot 5

> **22/12/2026 — Aviso "Agora devemos configurar os filtros".** Ao chegar ao MAC, **no máximo uma
> vez a cada 15 minutos em cada processo**, este aviso aparece no meio da tela, com o fundo escurecido, e só sai no botão **Fechar e ir para os
> filtros** (Esc e clique fora não fecham). O botão leva à barra "🚫 Não se aplica a este processo".
> O "Enviou no ATENDIMENTO?" segue o mesmo limite ao abrir a tela, mas sempre aparece logo depois de emitir um documento.
> Os dois nunca aparecem juntos: o do ATENDIMENTO vem 10 segundos depois de você fechar o dos filtros.
> Trocar de análise dentro da tela não repete o aviso. É só um lembrete: não grava nem marca nada.

> **16/10/2026 — LIP próprio do Slot 5.** Os botões "← LIP", "🔍 Ver LIP ↗" e os atalhos dos campos
> do LIP em rascunho passaram a abrir a ficha própria (`/lip-aprovacao-projeto/<processo>`), e a
> legenda de foto do indeferimento passou a ser lida por `/api/aprovacao-projeto/lip/legenda-foto`.
> Nada mais mudou na tela do MAC, que já usava só rotas `/api/mac/slot-05/*`. Ver
> `MANUAL_SLOT5_LIP.md` seção 2.

> **19/10/2026 — botão ← Pilha de Processo.** No topo da tela, depois de 🚪 Sair (igual ao do LIP), o botão "← Pilha de Processo" salva a
> análise e leva direto à Pilha de Processos (`/processos`), sem passar pela Home.

Arquivo: `app/analise-aprovacao-projeto/[codigo]/page.tsx` — exclusivo do Slot 5 (diferente da tela
do LIP, que é 1 arquivo para os 15 slots; aqui dá para mexer num slot sem tocar o outro, mas ainda
assim **toda mudança de comportamento equivalente precisa ser feita duas vezes**, uma vez em cada
tela de MAC própria, se for para manter paridade com o Slot 1/2).

### 3.1 Estrutura da tela

Índice dos **48 grupos** do checklist, cada um com:
- Contagem de subitens respondidos (ex.: "10/10")
- Cor de resumo sem precisar abrir: vermelho claro se ao menos 1 item é não conforme (prioridade
  máxima), azul se o grupo inteiro é N/A, verde se está todo respondido sem erro, branco enquanto
  falta responder (`ESTADO_GRUPO`)
- Botões ✅ ❌ ⬜ 🧹 na própria linha do índice, para marcar o grupo inteiro sem precisar abrir
  (`marcarGrupo(grupo, status, salvarAgora)`, salva na hora quando acionado pelo índice)
- **🧹 Limpar Todas as Abas** (18/11/2026), ao lado do "🧹 Limpar Aba" dentro do grupo aberto: apaga
  as marcações de todos os grupos da análise aberta, depois de confirmar quantos itens serão
  apagados; observações não são apagadas; salva na hora (`limparTodasAbas()`). Mesmo botão nos
  MACs dos Slots 1-4.
- Numeração **"ÍTEM 1..48"** (a aba de observações é o **"item 49"**) — vocabulário exato pedido
  pelo Fábio: "ÍTEM" com acento, "SUB ITEM" sem, dentro de cada grupo

Dentro de cada item aberto: texto da exigência, botões Conforme/Não Conforme/Não se Aplica, campo
de observação sempre visível (não expansível — decisão do Fábio), vínculos com BIP (lei/artigo) e
LIP (campo de origem).

### 3.1.1 Abertura da tela — já na análise seguinte (23/10/2026)

Ao entrar no MAC, a tela abre **na análise posterior à anterior** quando a última análise já foi
emitida (tem despacho ou parecer), não está indeferida/arquivada e ainda há vaga no limite do slot
(coluna "Análises" do admin). Isso roda **depois** dos filtros automáticos, que continuam gravando na
análise anterior. Usa o mesmo caminho do botão da próxima análise (`iniciarNovaAnalise`: nasce em
branco, herdando só os "não se aplica", e a linha é criada no banco). Se a última não foi emitida, foi
indeferida ou o limite foi atingido, abre na última, como antes.

### 3.2 Ícone de origem por item

🎛️ filtro automático · 🤖 sugerido por IA · ✍️ manual (`origemDoItem`) — substitui o texto cru da
fonte que existia antes. **Achado no caminho**: a função de marcação manual não gravava
`fontes[id]` no clique direto do analista — marcações por IA e manuais caíam juntas na mesma
categoria "Marcados por você". Corrigido (`marcar`/`marcarGrupo`/"Concluir pendentes" agora
gravam `"manual"` explicitamente). **Limitação real, não bug**: itens marcados manualmente ANTES
dessa correção não têm fonte gravada — não há como recuperar isso retroativamente, só os marcados
depois mostram o ícone certo.

### 3.3 Números clicáveis e progresso

Os números do painel (Conforme/Não Conforme/N.A./Pendentes/por filtro/por IA/por você) são
clicáveis — abrem a lista dos itens daquele balde; clicar num item da lista manda para o grupo dele
e destaca por 2 segundos.

**Despacho interno** (18/11/2026): além do MDP e do MRP (agora com o número da análise aberta), grava a tag "Com despacho interno" no processo, com a análise aberta — o card da Pilha mostra.

**Parar leitura** (18/11/2026): enquanto o LER PASTA (IA) roda, a barra de progresso mostra o botão vermelho "⏹ Parar leitura". Ele cancela a chamada no navegador e nada é aplicado nos itens (aviso "Leitura interrompida"). O servidor pode concluir a chamada ao Gemini por conta própria, então o custo já gasto não volta.

**LER PASTA (IA) com progresso real**: a rota (`app/api/mac/slot-05/ler-pasta/route.ts`) usa
NDJSON (mesmo formato de `/api/lip/ler-pasta`) — evento por fase (catalogando → enviando cada PDF
→ analisando). A tela mostra percentual + tempo decorrido + documento atual. A fase "analisando" é
uma única chamada bloqueante ao Gemini (1-3 minutos, sem progresso real possível durante ela) — uma
rampa por tempo cobre visualmente até 92% enquanto espera.

### 3.4 Filtros de aplicabilidade — dois mecanismos

**Filtros do banco** (`mac_slot5_filtros`, tabela com 13 filtros cadastrados hoje): filtro acionado
JÁ marca os itens correspondentes como Não se Aplica; os recomendados aplicam sozinhos ao abrir a
tela. Botão vira "Desfazer", que devolve só o que veio daquele filtro específico (reconhecido pela
fonte gravada). **Desfazer é definitivo** (corrigido em 25/08/2026): a decisão fica gravada em
`analises_mac.aceites.filtros`, então a aplicação automática da próxima abertura pula o filtro
recusado. Antes disso, cada visita à tela remarcava exatamente o que o analista tinha desfeito.
O painel também diz de onde as regras vieram — dos filtros cadastrados ou, se nenhum estiver ativo,
das regras fixas do código (fallback). Alcançam item pelo **texto** (`termos_item`), não só por grupo — foi assim que o
filtro "APRO DE PROJ" foi de 25 para 65 itens alcançados e "COMERCIAL" de 60 para 78 (depois de um
ajuste que também passou a derrubar os dois grupos de índice de aproveitamento).

**Filtros de tema** (`FILTROS_TEMA`, direto na tela, sem tabela): barra "🚫 Não se aplica a este
processo" — 🛫 Zona aeroportuária (4 itens) · 🎖️ Zona militar (0 — checklist não tem item sobre
isso, botão desabilitado) · 🏛️ Setor Central/Campinas (5) · 🏊 Área de lazer (9) · 🚦 EIT (12) ·
🏘️ EIV (4) · 🚚 Carga e descarga (10) · 🪜 Rampa (15) · e os três filtros de opção do índice
paisagístico (🏠 IP Opção 1/2/3, mutuamente exclusivos entre si).

Regras comuns aos dois mecanismos:
- Busca sempre por **palavra inteira sem acento** — substring dava falso positivo ("POSTO" batendo
  dentro de "COMPOSTO").
- Só a versão **VIGENTE** de cada documento conta na busca de tema — concatenar versões antigas
  fazia filtro deixar de acionar.
- **Nunca sobrescreve resposta do analista**, em nenhum caminho (filtro, IA, importação de Excel).
- IA: o filtro **propõe**, o Gemini **confirma** (campo `temas` na resposta da leitura de pasta) —
  dupla checagem antes de retirar um item da fila do analista.
- Sem dado suficiente → pendência explícita, **nunca chute**.

**EIT/EIV são calculados, não só filtrados**: `lib/mac-motor/slot5/estudosExigencias.ts` (puro,
sem Supabase) traduz a legislação (Lei 10.977/2023 para EIT, exige quando área ocupada ≥ 2.000 m²
para hiper/super/mercado; Lei 11.127/2024 + LC 349/2022 art. 262 para EIV, exige quando > 2.000
m²) em gatilhos campo+operador+base legal, com **três saídas por gatilho**: exigido / dispensado /
SEM DADO (pendência nunca vira dispensa automática). Ao abrir o MAC, "dispensado pela conta" aplica
o filtro sozinho com os números na fonte; "exigido" não marca nada, só escreve a conta na
observação de cada item envolvido.

**Filtro com campo vazio (22/12/2026).** Filtro que depende de vários campos do LIP só tira itens quando **todos**
valem NP ou NÃO. Se faltar um, fica "sem dado" e mostra qual campo falta. Antes bastava um campo preenchido: só
"habitacional = NP" já tirava todo o uso habitacional.

**X do LIP (22/12/2026).** O item ligado a um campo com X vira Não Conforme na análise aberta, com a fonte "X no LIP"
e registro no histórico. Não troca resposta existente nem mexe em análise emitida, indeferida ou apagada.

**Vários CNAEs (22/12/2026).** Basta **um** dos CNAEs do Uso do Solo estar na lista da lei para o gatilho valer.
Antes só o primeiro contava, e supermercado em segundo lugar saía dispensado. Ao abrir o MAC de uma análise ainda
não emitida, item que a conta antiga marcou como "Não se aplica" volta para a análise, com aviso. Marca feita por
você não é trocada. Análise já emitida não é alterada: confira à mão as que têm mais de um CNAE.

**Painel "🧮 EIT · EIV · Carga e descarga"** (25/08/2026): no índice, recolhido, com um selo de
veredito para cada um dos três. É onde entram os números que o LIP não tem — área de
depósito/produção, área administrativa, pátio de carga desenhado, capacidade de reunião, alunos por
turno e a marcação "atividade exige carga e descarga". Sem esses campos na tela, `avaliarCargaDescarga` nunca saía
de "sem dado" e o resultado era calculado e jogado fora. O botão "Levar a conta para os N itens"
aplica o mesmo tratamento do EIT/EIV: **dispensado** retira os itens de carga e descarga da análise
com a conta na fonte; **exigido** só escreve a conta (e se o pátio desenhado atende o mínimo) na
observação de cada item — a decisão continua sendo do analista.

**Como a carga e descarga é calculada** (regra decidida pelo Fábio em 22/12/2026). A IN 8/2023 foi
revogada pela IN 2/2025 (art. 19, I); valem a Lei 10.845/2022, art. 16, a IN 2/2025 (Anexo III) e a
tabela de atividades da IN Conjunta 3/2026. O antigo mínimo de 25 m² para atividade com pouco ou
nenhum depósito **não existe mais**.

| Situação | Área usada na conta | Base |
|---|---|---|
| Atividade sem exigência de carga e descarga na tabela | só depósito/produção | art. 16, I e § 1º |
| Atividade **com** exigência na tabela, tenha ou não depósito | área ocupada pela atividade (LIP) − área administrativa | art. 16, II e § 2º; IN 2/2025, arts. 5º e 6º |
| Macroprojeto (atividade econômica acima de 5.000 m²) ou sujeito a EIT/EIV | definida pelo órgão de trânsito, mínimo de 50 m² (ou o da tabela, se for maior) | art. 16, III e § 3º |

Faixas do Anexo III: abaixo de 180 m², isento · 180 a 360, 25 m² · 360,01 a 540, 50 m² · 540,01 a
1.500, 100 m² · 1.500,01 a 3.000, 200 m² · 3.000,01 a 5.000, 400 m² · acima de 5.000, estudo
específico com mínimo de 50 m².

- Exemplo: loja com exigência, 1.000 m² ocupados e 100 m² de administração → 900 m² → pátio de 100 m².
- Falta a área administrativa: fica **sem dado** (informe 0 se não houver), salvo se a área ocupada já
  for menor que 180 m².
- Dispensado com EIT ou EIV ainda sem dado: o painel avisa que, se o estudo for exigido, o pátio
  mínimo é de 50 m².
- Ponto ambíguo da norma: o título da tabela fala só em "produção ou depósito". Prevaleceu a conta do
  § 2º porque o art. 5º da IN 2/2025 manda aplicá-la expressamente.
- Análises já gravadas não mudam sozinhas: a conta só vai para os itens pelo botão.
- Teste: `scripts/testar_carga_descarga_slot5.mts`.
- Os títulos dos grupos de vagas e de carga e descarga, os dois itens do art. 16 e a lista de normas no
  fim do despacho também passaram a citar a IN 2/2025 (e a IN Conjunta 3/2026, na tabela de atividades).
  O título do grupo de carga e descarga existe no banco (checklist e filtro "S/ CARGA E DES") e no
  código: quem renomear troca os dois juntos.

#### 3.4.1 Classificação manual item → filtro (botão de funil, 02/10/2026)

Cada item do checklist tem um botão pequeno com o ícone de funil (o do filtro do Excel), **só para o perfil Administrador** (Diretor/a não vê). Abre uma caixa com todos os filtros
(de tema, da tela, e os do banco, `mac_slot5_filtros`), com busca: o administrador escolhe **a qual filtro o item pertence**, ou **"Nenhum
filtro"**, ou **"Voltar à regra automática"**. É o jeito de ir otimizando os filtros aos poucos, item a item, enquanto analisa.

- **A classificação manual vence a regra automática** (grupos, `termos_item`, `itens_ids`, termos, `idsExplicitos`/`idsExtras`): o item classificado
  em outro filtro ou em "nenhum" **sai** do filtro que o pegava por regra; o classificado em um filtro **entra** nele mesmo sem casar regra.
- **Persistência:** tabela `mac_slot5_item_filtro` (migration `2026_10_02_mac_slot5_item_filtro.sql`; só `service_role` lê/escreve), rota
  `/api/mac/slot-05/item-filtro` (GET para todos, PUT só Administrador). Sem a tabela, o botão some e a tela segue como antes.
- **Onde vale:** filtros de tema (`itensDoTema`, na tela) e filtros do banco (`preencher-automatico`, no servidor). **Só nas próximas aplicações de
  filtro** — análises já marcadas não mudam.
- **Na tela:** ao lado da numeração do item aparece o filtro a que ele pertence hoje (borda azul + ✓ = classificado à mão; cinza = regra automática).

### 3.5 Filtro de Unidade Territorial

Campo no topo do índice, com a sigla escolhida pelo analista. **Histórico de idas e vindas nessa
regra, as duas por pedido explícito do Fábio:** uma primeira tentativa pré-preenchia automático a
partir do LIP; foi revertida para nascer sempre em branco, preenchendo só quando uma leitura de
documento *dentro do MAC* via a sigla. Em 26/08/2026 essa segunda regra foi revertida de novo
(seção 14.9): o valor de `dados.unidadeTerritorialDoUsoDoSolo` do LIP volta a valer, mas agora como
**último** fallback — só entra quando a análise salva e o `localStorage` não têm nada; uma leitura
de documento feita depois, dentro do MAC, ainda pode trocar a sigla normalmente. Marca N/A todo
item que trata só de outras Unidades Territoriais. Escolha fica em `localStorage`
(`mac5-ut-<codigo>`), sem coluna nova no banco. Siglas reconhecidas: AA, AAB, AAD, ADD, AOS, ARAU,
APA, APAC, AEIS, AEBT. Casamento por fronteira Unicode (para "AAB" não bater dentro de "ACRÉSCIMO")
e com regra de exceção: item que cita "exceto AOS e ARAU" nunca é marcado automaticamente (a regra
ali é invertida, marcar por semelhança daria o resultado errado).

A sigla passou a viver **na análise** (`analises_mac.aceites.unidadeTerritorial`), com o
`localStorage` só como fallback do que já estava gravado antes — o mesmo vale para os números do
painel de estudos (`aceites.estudos`). Enquanto morava só no navegador, abrir o processo em outro
computador (ou limpar o navegador) apagava tudo sem aviso. "Limpar MAC" **não** apaga esses dois:
eles não são resposta de item.

### 3.6 Auxílio de "Via / Logradouro"

Ao voltar da tela `/logradouro/[codigo]` (compartilhada por 4 chamadores: Aceite SEI, Regularização,
MAC do Slot 5 e o LIP), o item do checklist que cita "Cadastro de Logradouros" + "largura" recebe
automaticamente a observação no padrão que o Fábio escrevia à mão (ex.: *"Para a Av Anapolis:
28,5m, para a R RSL3: 13m..."*), e o MAC é salvo na hora. Texto do analista nunca é sobrescrito —só
entra em caixa vazia ou em cima de texto que o próprio gerador escreveu antes. **Limitação real**:
o Cadastro de Logradouros guarda nome sem acento, então sai "Av Anapolis", não "Av Anápolis".

---

**Rua e calçada separadas (22/12/2026).** A largura da **rua** vai só para o item da rua e a da **calçada** só
para o item "Cotar largura da calçada". Antes, a da rua caía também na calçada, no carimbo e no item do
levantamento in loco; ao abrir a análise, essa sobra é corrigida. Texto escrito por você não é trocado.

**Trava de emissão (22/12/2026).** Despacho, laudo e indeferimento só saem depois de verificadas as larguras das
vias (planta de situação) e das calçadas (planta do térreo) no Cadastro Imobiliário. Se você não clicou em
**🗺️ Via / Logradouro** nesta análise, ou clicou e não salvou nenhuma via, aparece um aviso com dois caminhos: abrir
a tela ou **"✅ Já verifiquei, continuar"**. Vale por análise: a reanálise pergunta de novo. A prévia, o despacho
interno e a reimpressão de parecer já emitido não passam pela trava.

### 3.7 Liberar para análise no celular (23/12/2026, URBIS Mobile, Fase E)

Botão **"📱 Liberar para análise no celular"** na barra lateral, antes de **Manutenção**. Só aparece
quando o analista dono do processo tem o nível **"Consulta e análise"** pelo celular (dado pelo
Administrador na página MOBILE, no máximo 3 pessoas, por 90 dias) e a análise pelo celular está
ligada. Para todos os outros, a tela fica exatamente como antes.

- Quem libera: o analista dono do processo ou um Administrador.
- O que é liberado: **a análise aberta** (a de número mais alto, não apagada), por **7 dias**. O celular
  nunca cria análise nova, então a contagem de análises e o limite que leva ao indeferimento não mudam.
- Quando não pode liberar, o botão fica apagado e diz por quê: LIP ainda não salvo, nenhuma análise
  aberta ou análise com documento emitido (abra a próxima). Campo com X no LIP **não** impede.
- Liberado, a barra mostra **"📱 No celular: análise N, até dd/mm"** e o botão **"Retirar do celular"**.
  A Pilha mostra **"📱 no celular"** na linha do analista.
- A liberação acaba sozinha quando a análise recebe despacho ou parecer, é apagada, vence, quando o
  analista perde o nível ou quando a análise pelo celular é desligada. Liberar a análise seguinte fecha
  a anterior. Nada é apagado: a tabela `mobile_liberacoes` guarda quem liberou e quem retirou, e o MAP
  registra `MOBILE_PROCESSO_LIBERADO` e `MOBILE_LIBERACAO_RETIRADA`.
- Rota própria do Slot 5: `/api/mac/slot-05/celular`.
- **No celular** (etapas E3 e E4, 23/12/2026): em "Minha fila de análise" aparecem os processos liberados para
  a pessoa, com "N de M itens marcados". Dentro, cada item tem três botões (Conforme, Não conforme, Não se
  aplica; tocar de novo na marca escolhida tira a marca) e a observação do item. **Cada toque grava na hora.**
  O celular não mexe na observação geral, no LIP, em documento, número ou IA. Para gravar, o Face ID precisa ter
  sido confirmado há no máximo 15 minutos; passou disso, o celular pede de novo. Se o mesmo item mudou no
  computador enquanto o celular olhava, nada é gravado por cima: o celular mostra o valor atual em amarelo.
  Do LIP, só a área total e a contagem de pendências. Rotas próprias `/api/mobile/slot-05/analise` e
  `/api/mobile/slot-05/marcar`.
- **De volta ao computador:** o item marcado pelo celular mostra 📱 ("Marcado pelo celular (nome)"). Na barra
  lateral, **"📱 Ver o que veio do celular"** lista cada mudança (item, antes → depois, quem, quando), com
  **Desfazer** em cada uma e **"Desfazer tudo o que veio do celular"**. Desfazer devolve o valor de antes, só se
  o item ainda estiver como o celular deixou (se alguém mexeu depois, não passa por cima) e nunca em análise com
  documento. Nada é apagado: a mudança fica registrada como desfeita (tabela `mobile_alteracoes`), e tudo vai
  para o MAP e para o histórico do item. A lista continua visível mesmo depois de tirar o nível da pessoa.
  Recarregue a página para ver na tela o que veio do celular. Emitir, usar número,
  apagar, zerar, copiar análise e chamar a IA continuam só no computador.

## 4. O motor de execução (`lib/mac-motor/slot5/`)

### 4.1 Infraestrutura de execução — tabelas

Migration `2026_07_30_mac_execucoes.sql`, três tabelas:
- `mac_execucoes` — uma rodada do motor sobre um processo (`versao_lip/mac/bip` são hashes
  reproduzíveis, não números digitados à mão; imutável depois de `concluido_em`)
- `mac_resultados_item` — resultado de um item dentro de uma execução (`UNIQUE(execucao_id,
  mac_item_id)` — regravar o mesmo item na mesma execução é erro, nunca um upsert silencioso)
- `mac_resultados_revisoes` — correção humana, sempre `INSERT`, nunca `UPDATE` sobre
  `mac_resultados_item` — o "resultado efetivo" é a revisão mais recente ou o original

Serviço em `lib/mac-execucao/` (`iniciarExecucao`, `registrarResultado`, `concluirExecucao`,
`marcarErro`, `revisarResultado`, `resultadoEfetivo`, `execucoesDoProcesso`, `resultadosDaExecucao`).

### 4.2 O piloto híbrido — 3 dos 15 arquétipos originais implementados

O plano original previa 15 arquétipos automatizáveis (documento anexado, alerta do Uso do Solo,
índice de aproveitamento, fórmula percentual, etc.). Só **2 chegaram a ser implementados e testados
com processo real** antes de o plano mudar de direção (seção 5):

1. **Dimensões/área do terreno** (item `9086573b-14cc-45f9-9769-eb88f8ab5d0d`, grupo PLANTA DE
   SITUAÇÃO): Gemini lê planta+certidão, extrai área + 4 medidas de perímetro. CONFORME automático
   só com as 5 medidas presentes E dentro de tolerância 0,02 (mesma tolerância de arredondamento já
   usada no LIP) E confiança não-baixa. Qualquer coisa incompleta ou divergente vira
   `REVISAO_MANUAL` — nunca decide sozinho no meio-termo. **Estável em todas as execuções reais**
   (ver seção 5).
2. **Memorial da caixa de recarga** (item `971cc08c-cbc1-4bff-b16c-a19aed12a825`): confere se o
   memorial usa a fórmula certa (área impermeabilizada = terreno − permeável). **Instável** — ver
   seção 5, virou postura ASSISTIDA oficial.
3. **Volume da caixa de recarga** (item `34abc7ef-34c7-4d08-96a0-faf10b548609`): volume exigido usa
   SEMPRE a área impermeável calculada de forma independente, nunca o valor que o memorial declara
   — evita que um memorial errado se auto-aprove.

Um 4º comparador (quadro de áreas × carimbo) é **experimental, sem vínculo MAC** — não corresponde a
nenhum dos itens cadastrados no modelo, implementado em `comparadorQuadroCarimbo.ts` sem gravar em
`mac_resultados_item`.

**Conferido em 04/09/2026** (Fase O da Inteligência URBIS): a receita `prancha.quadro_areas_completo`
entrou no catálogo `RECEITAS` (`lib/visao/receitas.ts`, lado LIP), ainda com `ativa: false` — **nada
mudou no MAC**. `comparadorQuadroCarimbo.ts` (motor MAC, acima) e `lib/visao/
quadroAreasComparacao.ts` (lado LIP, Fase K) continuam duas coisas separadas, sem ligação entre si;
esta rodada não uniu os dois. Ver `MANUAL_SLOT5_LIP.md` v1.21 para o que mudou do lado LIP.

**Conferido em 05/09/2026** (Fase AA — mapa semântico de campos LIP/MAC): a receita ganhou
`DOMINIO_SEMANTICO_POR_CHAVE`, ligando suas 5 chaves de área ao catálogo semântico novo
(`lib/urbi/catalogoSemantico.ts`) — **nada mudou no MAC**, `comparadorQuadroCarimbo.ts` segue
intocado e separado. O catálogo semântico em si é transversal aos 3 slots (Regularização,
Aceite SEI, Slot 5) e mora em `lib/urbi/`, não em `lib/mac-motor/slot5/` — só cito aqui porque
`quadroAreas.ts` (lado LIP do Slot 5) é um dos arquivos que passou a importá-lo.

**Prompts próprios e versionados** (`lib/mac-motor/slot5/prompts.ts`) — nunca reaproveitam o
`P3_MAC` da Regularização/Aceite, hash FNV-1a próprio por prompt.

**Isolamento do Slot 1**: a rota do piloto tem autenticação própria
(`lib/mac-motor/slot5/autorizacao.ts`) que autentica ANTES de ler o corpo da requisição e resolve o
processo pelo trio exato `codigo+assunto_id+tipo_processo` — não usa a busca genérica só-por-código
que poderia, em teoria, pegar processo de outro slot se o código se repetisse (hoje
`processos.codigo` tem constraint única global, então não é reproduzível, mas a resolução por trio
é defesa em profundidade mantida mesmo assim).

### 4.3 `outorgaOnerosa` — implementado, roda a cada salvamento

`lib/mac-motor/slot5/outorgaOnerosa.ts` (commit `271ab26`). Regra do Fábio, as **duas** condições
juntas: altura do térreo até a **cobertura** (ou o **forro**, se não tiver cobertura; ou a **parte
de baixo do telhado**, se não tiver nem forro — NUNCA a altura total do prédio) `>= 7,5m` **E**
área construída `>` área do terreno. Roda a cada `POST /api/processo/salvar` do Slot 5 (desde 16/10/2026, `POST /api/aprovacao-projeto/processo/salvar`, rota própria do Slot 5, que recalcula sempre) (não no LER
PASTA, porque `alturaDaEdificacao` é `PENDENTE_VISAO` — só existe quando o analista digita manual,
então o cálculo precisa reagir a QUALQUER salvamento, não só a uma leitura de pasta). Isolado por
`tipoProcesso === "slot_05"` dentro da rota compartilhada — Slot 1 nunca é tocado por esse cálculo.

**Depende de um bug ainda não corrigido em geral**: usa `areaTotal`/`areaTerreno`, os dois campos
que têm o bug de leitura de carimbo (dígito cortado, ver `MANUAL_SLOT5_LIP.md` seção 8.3). Só
confiável onde a área já foi corrigida manualmente — herda essa fragilidade até o bug de leitura ser
corrigido no código, não só ad-hoc por processo.

### 4.4 Caixa de recarga: única fonte da área impermeável (26/08/2026, `REGRA_VERSAO_CAIXA_RECARGA = 5`)

Achado ao vivo no 48533: `caixaDeRecarga.ts` recebia `areaTerreno`/`areaPermeavelProjetada` e
recalculava `área impermeabilizada = terreno − permeável` **por conta própria**, dentro do motor —
a MESMA fórmula que `lerPastaSlot5.ts` já calcula e grava no LIP como `areaImpermeabilizada`
(seção 3, `MANUAL_SLOT5_LIP.md`). Duas contas iguais, dois lugares: se o analista corrige
`areaPermeavelProjetada` à mão depois da leitura (foi exatamente o que aconteceu nesta sessão), o
campo `areaImpermeabilizada` do LIP fica com o valor antigo — e o motor, se recalculasse sozinho,
usaria o valor NOVO sem ninguém perceber a divergência entre o que a tela mostra e o que a caixa de
recarga decide.

Pedido do Fábio: *"o que deveria alimentar a caixa de recarga deveria ser essa área aí... área
impermeável, e não área permeável projetada."* `EntradaDecisaoCaixaRecarga` passou a receber
`areaImpermeabilizada` (o campo do LIP) direto — o motor não subtrai mais nada, só lê o que já foi
calculado. Única fonte da verdade; a tela e o motor nunca mais podem discordar sobre esse número.
`camposLip` dos dois itens (MEMORIAL e VOLUME) passou de 2–3 campos para 1–2, refletindo o que
cada item efetivamente lê agora. Testes de `scripts/testar_mac_motor_slot5.mts` atualizados (as
mesmas 18 seções, só trocando o par `areaTerreno+areaPermeavelProjetada` pelo valor já subtraído)
— `areaTerreno` continua existindo em `EntradaPilotoSlot5` porque `MAC_ITEM_DIMENSOES_TERRENO`
(item 1 da seção 4.2) ainda depende dele, só a caixa de recarga parou de usar.

### 4.5 Arquétipo 4 — `carimboMetadados.ts`, experimental e isolado (03/09/2026)

Autorizado pelo Fábio como extensão do motor piloto: "biblioteca isolada, com evidência, página,
região, confiança e abstenção — não ligar à tela nem alterar fluxo do Slot 5 nesta rodada". Novo
arquivo `lib/mac-motor/slot5/experimental/carimboMetadados.ts` — **nenhum arquivo existente foi
alterado**, não é importado por `index.ts` nem por rota nem por tela nenhuma. Mesmo padrão de
`comparadorQuadroCarimbo.ts` (arquétipo 3, seção 4.2): sem `mac_item_id`, sem gravação em
`mac_resultados_item`.

Extrai só metadado NÃO pessoal do carimbo (número do projeto/protocolo, número da prancha, escala,
data de emissão, título do projeto) — prompt proíbe explicitamente ler nome, CPF, CREA/CAU ou
endereço do proprietário/responsável técnico. Comparador puro `compararConsistenciaCarimbo()`
verifica se o número do projeto é o MESMO em todas as páginas com carimbo lido (sinal prático de
prancha errada/misturada — nunca decisão de conformidade). 9 testes de fixture passando, sem rede.

**`alturaDaEdificacao` foi cogitada e descartada** para esta rodada: cortes reais têm várias cotas
de altura (total, entrepiso, platibanda) e escolher qual delas corresponde à definição do Fábio para
`outorgaOnerosa` (seção 4.3) é decisão de conteúdo, não só leitura — risco real de decidir outorga
onerosa errado. Fica como PENDENTE_VISAO, sem mudança.

**Não testado contra Gemini de verdade ainda** — só a lógica determinística (comparador) tem teste.
A extração em si (prompt → Gemini → fato) precisa de validação com prancha real antes de qualquer
wiring, mesmo padrão que os arquétipos 1 e 2 já passaram (seção 5).

---

## 5. A série de testes históricos — por que o plano mudou

### 5.1 O experimento (processo 44353, agosto de 2026)

Processo-controlado `TESTE-HIST-44353-AN3` (2V Holding e Participações), com gabarito humano real
(`LAUDO.pdf` assinado, confirma os 3 itens do piloto como CONFORME). **6 execuções** ao longo de
2026-08-03/04, com 4 commits de correção de prompt/regra entre elas.

Resultado estável desde a 3ª execução real: **dimensões automáticas funcionam de verdade** (CONFORME/
ALTA em todas as execuções). **Volume da caixa melhorou** ao longo das execuções (de fallback-LIP/
MEDIA para confirmação-documental/ALTA na execução 6, depois do recorte por categoria — seção 5.2).
**Memorial nunca estabilizou** — variou entre PENDENTE (abstenção total do Gemini), CONFORME por
evidência fraca (uma fórmula simbólica sem número, achado que expôs uma lacuna real no código —
corrigido depois) e PENDENTE de novo, mesmo com prompt e regra corrigidos.

### 5.2 Diagnóstico: não era mais bug de código, era legibilidade visual

Investigação dedicada confirmou que o quadro ICCAP existe em **dois blocos separados** na mesma
prancha (~750pt de distância): um bloco-cabeçalho compacto e inequívoco (uma linha literal
"ICCAP-ÍNDICE CONTROLE CAPTAÇÃO ÁGUA PLUVIAL: EXIGIDO X / ATENDIDO Y") e um bloco-memorial detalhado
(onde mora o rótulo ambíguo "ÁREA PERMEABILIZADA" e o cálculo geométrico). O Gemini, olhando a
prancha inteira ou um recorte mal-localizado, cai em qualquer um dos dois ou nos dois picotados —
daí a instabilidade.

**Solução implementada** (`lib/mac-motor/slot5/recorteIccap.ts`, commits `3943b78`/`586cbf0`):
localizar por texto (`mupdf.Page.search("ICCAP")`) e recortar com a MESMA biblioteca (mupdf) —
nunca misturar com coordenadas do pdfjs (ver armadilha em `MANUAL_SLOT5_LIP.md`, seção 3.4/4.6).
Medido: 132ms para localizar+recortar o bloco-cabeçalho, legível, contra ~2,6s de renderizar a
página inteira. Na execução 6 (com o recorte por categoria — `cabecalho_iccap`/`memorial_iccap`),
os 4 recortes foram encontrados e enviados corretamente ao Gemini, com evidência registrada — **mas
o Gemini ainda se absteve do valor da área impermeabilizada dentro do recorte de memorial.**

### 5.3 Decisão: encerrar o experimento, não perseguir mais versões de prompt

Depois da execução 6, decisão explícita do Fábio: **não reexecutar mais buscando 3× CONFORME**. O
experimento já ensinou o que tinha a ensinar. Regra de governança nova, válida para sempre: **uma
tentativa automática por campo** — abstenção, baixa confiança ou guarda determinística rejeitando a
evidência vira pergunta assistida ao analista, **nunca** uma nova versão de prompt para o mesmo
campo.

**O papel do recorte ICCAP mudou** por causa dessa decisão: deixou de ser insumo para "forçar" o
Gemini a acertar sozinho e virou a **ilustração da pergunta assistida** ("olhe aqui, página X, este
quadro") quando o item cai na postura DADO NECESSÁRIO (seção 6). O valor do módulo parou de
depender do modelo acertar.

---

## 6. O plano vigente — 4 posturas (substitui o roteiro de 10 etapas)

O roteiro original de 10 etapas (fechar rastreabilidade → motor de execução → piloto → motor
declarativo → tela do analista → ... → primeiro processo real) assumia que automação vinha antes de
tela e analista. A experiência do memorial ICCAP provou que essa ordem trava o projeto inteiro
esperando um modelo de IA acertar uma leitura visual difícil. **Substituído em 04/08/2026** por um
plano fechado com o Fábio (e um segundo modelo consultado sob pedido explícito dele em pontos
específicos, nunca como plano concorrente).

### 6.1 Decisão central

**Não automatizar os 774 itens do MAC do Slot 5 antes de usar o URBIS.** Meta: o URBIS **conduz e
registra** a análise dos itens, automatizando o que for seguro e pedindo intervenção humana no
resto. Automação vira otimização, nunca pré-requisito. O Slot 5 fica "usável" quando os itens estão
**endereçados** (cada um numa das 4 posturas, com registro auditável) — não quando estão
automatizados.

### 6.2 Fluxo canônico

URBIS tenta extrair o fato **uma vez** → conseguiu: congela com origem/evidência → não conseguiu:
**pergunta o FATO** ao analista (nunca pede decisão de conformidade — "o usuário informa dados do
documento, não decide sozinho se está conforme") → MAC consome LIP + fatos assistidos → regra
determinística ou veredito humano → confirmação humana → laudo (ainda não construído, seção 8).

### 6.3 As 4 posturas — toda a fila cai numa delas

1. **RESOLVIDO** — regra determinística + fato disponível; analista confirma.
2. **NÃO APLICÁVEL** — recolhido, mas auditável (regra, fatos, versão, justificativa registrados);
   nunca desaparece do histórico.
3. **DADO NECESSÁRIO** — o sistema pergunta o fato ao analista, mostrando onde olhar (recorte de
   PDF quando existir — é aqui que o recorte ICCAP da seção 5.2 se encaixa hoje).
4. **VEREDITO HUMANO** — analista decide e justifica; é o catch-all para a maioria dos itens
   (`MANUAL_SEM_DADO_LIP`) — cobre a fila inteira sem precisar de lógica dedicada por grupo.

Postura é **derivada**, nunca uma coluna nova no banco: `posturaDe()` no cliente calcula a partir de
`linha.resultado?.resultado` — ENCONTRADO/CALCULADO/INFERIDO → RESOLVIDO; NAO_APLICAVEL →
NAO_APLICAVEL; AGUARDANDO_FATO → DADO_NECESSARIO; qualquer outra coisa (incluindo `null`/sem
execução, que é a maioria hoje) cai em VEREDITO_HUMANO.

Contradição entre humano e leitura automática (ex.: LIP diz um valor, Gemini leu outro) sempre vira
`REVISAO_MANUAL` — nunca resposta humana sobrepondo silenciosamente o valor automático. Resolvida
**inline**, mostrando os dois valores, com override explícito e auditável.

### 6.4 Taxonomia de triagem — 2 eixos, não 1

A primeira tentativa de classificar itens (FATO / VEREDITO / CONDICIONAL como categorias únicas,
mutuamente exclusivas) quebrou em itens do tipo *"ADMITE-SE concregrama em estacionamento..."* — não
é fato nem veredito nem simplesmente condicional, é uma **norma permissiva**. Correção adotada: são
2 eixos **independentes**:
- **Forma normativa**: OBRIGACAO / PERMISSAO / PROIBICAO / INSTRUCAO / INFORMATIVO
- **Ação operacional**: COLETAR_FATO / CONFIRMAR_VISUALMENTE / APLICAR_REGRA_DETERMINISTICA /
  JULGAR_TECNICAMENTE / NENHUMA

`PERMISSAO` carrega um `fato_que_aciona` — só entra na fila do analista se o projeto de fato usar a
solução permitida; senão fica recolhido.

### 6.5 Armazenamento — reaproveitado, sem migration nova

`mhd_resultados_campo` (a mesma tabela satélite usada pelo LIP, ver `MANUAL_SLOT5_LIP.md` seção 4)
já tinha `AGUARDANDO_FATO`/`MANUAL` no enum de resultado e colunas `valor_manual`/
`autor_manual_id`/`complementado_em` que nunca sobrescrevem o resultado automático — desenhada
exatamente para este caso, só nunca usada fora do LIP até este plano. Decisão: reaproveitar
integralmente, sem tabela nova. Fatos complementares (ainda não-oficiais no LIP) entram como
`modulo="LIP"` com uma chave fora dos 136 campos oficiais — se um dia forem promovidos a campo
oficial, o dado já está no formato certo, zero migração.

**Contagem ao vivo (25/08/2026)**: `mhd_resultados_campo` com `modulo=MAC` tem só **1 linha** — é o
clique de teste manual feito em 04/08/2026 para validar o endpoint (seção 6.6, Bloco 2), não uma
execução automática real. `modulo=LIP` tem **548**.

### 6.6 O que foi construído — 3 blocos, todos em produção

**Bloco 1** (commit `a448875`) — endpoint de escrita para `valor_manual`: `lib/mhd.ts` ganhou
`complementarCampo()` (grava só `valor_manual`/`autor_manual_id`/`complementado_em`, nunca toca
`resultado`/`valor`/`fonte` automáticos; cria a linha do zero quando o item nunca teve tentativa
automática; toda gravação registra evento em `mhd_eventos`). `app/api/admin/rastreabilidade/route.ts`
ganhou `POST` (antes só tinha `GET`).

**Bloco 2** (commit `8600159`) — não virou página nova: `app/admin/rastreabilidade/page.tsx` já lia
os itens MAC do Slot 5 (filtros, classificação BIP/LIP, painel expansível) — só faltava a AÇÃO de
responder. Badges de postura clicáveis (filtram a lista) + coluna "Postura" na tabela. Componente
novo `RespostaItem`: formulário inline no painel expandido; para RESOLVIDO pré-preenche com o valor
automático e o botão vira "Confirmar" (reenvia o mesmo valor, zero mudança de backend); NAO_APLICAVEL
não tem ação; DADO_NECESSARIO/VEREDITO_HUMANO pedem texto livre. **Verificado ponta a ponta pelo
usuário** (não pela sessão de IA, que não tinha cookie de sessão): processo de teste, item
respondido, gravou `resultado=MANUAL`, UI atualizou na hora.

**Bloco 3** (commit `47a0db0`) — a ponte piloto→tela: `lib/mac-motor/slot5/ponteMhd.ts` traduz
aplicabilidade/resultado do piloto (seção 4.2) para o `resultado` do MHD (o mesmo campo que decide a
postura na tela): CONFORME/NAO_CONFORME → INFERIDO (postura RESOLVIDO); PENDENTE → AGUARDANDO_FATO
(DADO_NECESSARIO); NAO_APLICAVEL → NAO_APLICAVEL; ERRO_DADOS/INDETERMINADO/REVISAO_MANUAL →
BLOQUEADO (catch-all VEREDITO_HUMANO); NAO_AVALIADO → nada é escrito. **Achado que quase virou bug
sério**: a função batch já usada pelo LIP (`registrarResultados()`) APOSENTA todas as linhas
vigentes de `(processo,modulo,slot)` antes de inserir — pensada para "leitura completa da pasta"
(sempre todos os campos de uma vez). Reusá-la para o piloto do MAC (que só resolve 3 dos itens por
execução) teria **apagado as respostas manuais do analista em todos os outros itens**. Por isso
nasceu `registrarResultadoItem()`, que grava/aposenta só a chave dada, nunca o lote inteiro.

**Estado real de uso**: a tela nasceu correta mas **vazia de automação** — qualquer processo mostra
a maioria dos itens em VEREDITO_HUMANO hoje, porque nenhuma execução automática real ainda grava
nessa tabela para o Slot 5 (só o piloto de 3 itens, e só quando chamado diretamente, sem link em
tela nenhuma para o analista comum). Isso é o comportamento **esperado** pelo plano — endereçar não
é o mesmo que automatizar.

### 6.7 O que foi descartado deliberadamente

Roteiro de 10 etapas antigo · meta de automatizar 100% dos itens · mais versões de prompt para o
memorial ICCAP · reexecutar o 44353 buscando 3× CONFORME · expandir para os outros 13 dos 15
arquétipos originais do piloto (pausado, não apagado) · taxonomia de 1 eixo só · "validar a matriz
inteira por humano antes de construir qualquer coisa" (armadilha que o plano anterior e uma consulta
externa cometeram do mesmo jeito) · tabela nova para fatos assistidos.

---

## 7. Reconciliação do checklist contra a planilha real

### 7.1 O achado original (18/08/2026)

O checklist do MAC do Slot 5 no banco **não batia** com a planilha real do Fábio (`LIP MAC
APROVAÇÃO.xlsm`, aba "DENTRO DAS ABAS DO MAC" = 524 itens reais + 50 cabeçalhos). 47 dos 48 grupos
tinham contagem diferente — só "RECUOS E AFASTAMENTOS" batia exato. Diferença total: **+244 itens no
banco**, alguns grupos quase 10× maiores do que deveriam (ex.: "PL. DE COBERTURA" tinha 3 itens
reais e apareceu com 27).

**Causa raiz confirmada**: a migration `2026_07_29_mac_compatibilizacao_despacho_oficial.sql` (só
adiciona colunas) foi seguida de um script não versionado que importou o **Despacho Geral Oficial**
inteiro e, ao segmentar por grupo, **duplicou blocos inteiros no grupo errado** — a leva inteira caiu
em **ordem alfabética de grupo** (ordem 9000 = "47.QUANTO...", depois ACESSIBILIDADE, ALTURA,
ATIVIDADE ECONÔMICA...), ou seja, cada item novo foi jogado por casamento automático de palavra, não
pela estrutura real do documento. Por isso "atividade econômica" atraiu a lista de embarque/EIT, e
"cobertura" atraiu tudo que falava de laje.

**Não era lixo puro**: já existiam 67 respostas gravadas exatamente nesses itens "extras" (Análise 1
do processo 50724), e 44% dos vínculos BIP e 25% dos vínculos LIP originais estavam pendurados
neles.

### 7.2 Estratégia — nunca deletar na hora

1. Item que bate com a planilha (por grupo + texto): `UPDATE` no lugar, mesmo `id` — preserva
   vínculo LIP/BIP automaticamente.
2. Item sem correspondência: `ativo=false`, **nunca `DELETE`**. Motivo registrado em
   `nota_analista`. Vínculos e respostas continuam existindo, só dormentes.
3. `versao_compatibilizacao` nova por rodada de reconciliação, para distinguir do rastro do import
   malfeito de 29/07.
4. **Regra final combinada**: só quando o Fábio confirmar "fechou o MAC" é que os itens
   `ativo=false` que sobrarem são apagados de verdade (`DELETE`). Até lá, tudo é reversível — mesmo
   padrão de segurança já usado no "Zerar Slot" do admin (trava + aviso + confirmação explícita).
5. Migração sem perda: antes de desativar um item, migrar vínculos e respostas do analista para o
   item "gêmeo" que fica, quando existir gêmeo.

**Lição que custou uma rodada inteira**: casar por **similaridade de texto sozinha erra e erra
perigoso**. Um item real e em uso (`"Área construída, número de pavimentos, descrição de
pavimentos;"`) foi classificado como "sobra" por um comparador fuzzy, porque a planilha tinha a
versão completa e o banco guardava só o começo (item **truncado**, não duplicado). Corrigido usando
sinal ESTRUTURAL (duplicata EXATA + grupo que a planilha realmente atribui), nunca só o score de
similaridade.

### 7.3 Cronologia resumida (18-25/08/2026) — 768 → 538 ativos

A reconciliação avançou em levas sucessivas, cada uma auditada e revertível:

- **18/08 — Levas 1-6**: 37 duplicatas exatas migradas sem conflito (768→731); +4 achados olhando a
  tela ao vivo contra o Despacho Geral (731→727); +20 resolvidos usando a posição dos parágrafos do
  Despacho Geral como juiz para casos ambíguos (levas 3-4, →718); +19 desativados a pedido explícito
  do Fábio ("se tá duplicado, joga fora e conserta o problema que der", leva 5, →697, com uma trava
  que impediu zerar um grupo inteiro por engano); +37 títulos de grupo que tinham virado item
  marcável por engano (leva 6, →660).
- **Itens 1 (INFORMAÇÕES NO SISTEMA), 2 (DOCUMENTAÇÃO) e 3 (CARIMBO) fechados item a item** contra
  a planilha E contra o texto completo do Despacho Geral (não só estrutura — cobertura real do LIP
  campo a campo, texto cortado comparado e corrigido). Esse processo (conferir estrutura → checar
  cobertura do LIP → comparar texto contra planilha e despacho) é o **método-modelo** para os outros
  45 grupos.
- **24/08 — achado grande**: 136 itens ativos com `ordem >= 9000` (rastro do import de 29/07,
  espalhados por 34 dos 48 grupos) estavam sistematicamente em grupo errado. Auditoria completa por
  trigramas: 35 duplicatas exatas + 49 trechos de item já existente = **84 saem sem perder regra
  nenhuma**; 52 são conteúdo novo do Despacho Oficial, ficaram para decisão grupo a grupo depois
  (659→575).
- **25/08 — reconciliação item a item completa, grupos 1 a 48**: o Fábio trouxe o Excel real (abas
  "MAC ABAS" + "DENTRO DAS ABAS DO MAC") e o Despacho Geral padrão. **Regra final, exata**: item da
  planilha fica idêntico ao Excel; item só do Despacho Geral (sem par na planilha) fica, mas com
  **asterisco na frente da frase**; duplicado/lixo sai. Método: alinhamento de sequência por
  programação dinâmica entre as linhas do Excel de um grupo e os itens ativos do mesmo grupo no
  banco (mais preciso que comparação gananciosa isolada — pega frases compostas que a reescrita de
  29/07 partiu em pedaços, inclusive pedaços que foram parar em outro grupo). Os 48 grupos foram
  percorridos, SQL gerado para cada lote, o Fábio rodou no SQL Editor (o modo automático da sessão
  bloqueia escrita direta em produção, sempre foi o Fábio colando o SQL). **Declarada 100% fechada
  em 25/08/2026** — as 5 perguntas em aberto que sobraram (ver 7.4) foram todas respondidas pelo
  próprio Fábio no mesmo dia.

### 7.4 As 5 perguntas em aberto — todas respondidas

1. **3.6** (CARIMBO, título do projeto): achou que era truncamento (banco tinha mais opções de
   trâmite que o Excel) — o Fábio confirmou por print que o Excel **não** estava cortado, era texto
   curto mesmo. Erro da análise automática, corrigido.
2. **3.15** (CARIMBO): banco tem "compatibilizar com a representação do projeto" a mais — Fábio
   decidiu **manter o banco** (a planilha estava incompleta).
3. **17.3** (ALTURA DE EDIFICAÇÃO, Setor Jaó/Sul): banco cita LC 349/2022 + nota de subsolo
   aflorado; Excel cita LC 364/2023 sem nota — divergência de **lei diferente**, não só redação.
   Fábio decidiu **manter o banco** (Excel estava desatualizado).
4. **31.12** (ESTACIONAMENTO): Excel fala de recuo com pilares E paredes; banco só falava de
   paredes — Fábio decidiu **forçar o texto do Excel** (Anexo XXI), banco estava errado.
5. **ÍTEM 25** (rebaixo de meio-fio solto, sem par claro no grupo): Fábio decidiu **remover**, sem
   marcar com asterisco.

### 7.5 Achados que continuam relevantes para qualquer reconciliação futura

- **Padrão de merge que se repete**: muitas frases da planilha são um PREFIXO compartilhado +
  cláusula específica (ex.: "Atender Índice de Permeabilidade para AOS e ARAU (Art.194...): Atender
  25%..." e "...: Indicar em planta..."). O import de 29/07 frequentemente separou prefixo e
  cláusula em duas linhas diferentes do banco — às vezes na mesma posição (fácil), às vezes solta na
  leva `ordem>=9000` ou até em outro grupo inteiro.
- **Item no grupo errado, não só duplicado**: um trecho de índice paisagístico apareceu dentro de
  FRAÇÃO IDEAL (movido para o ÍTEM 19); a regra do EIT que faltava apareceu dentro de ATIVIDADE
  ECONÔMICA (movida para o ÍTEM 22).
- **Duplicata de verdade dentro do próprio Excel do Fábio**, não bug do banco: ÍTEM 14 tem 3 pares
  de linha idêntica; ÍTEM 22 tem "macroprojeto" 3×, "ensino" 2×, "habitação" 2×, "anexar EIV/RIV"
  2×. Mantido 1 de cada par/trio no checklist, sem inserir repetido.
- **Snapshot local desatualiza rápido**: o script de alinhamento (`alinhar.py`, efêmero) lê um dump
  do banco que fica desatualizado assim que o Fábio roda um SQL — refazer o fetch antes de continuar
  numa sessão nova, ou o alinhamento de grupos já tocados sai errado.
- **Antes de qualquer UPDATE/DELETE**: sempre checar (1) se o item que vai sair tem resposta
  gravada no processo real e migrar para o gêmeo se ele não tiver; (2) vínculos LIP/BIP presos no
  item que sai; (3) rodar em `begin/commit` com `select count(*)` conferindo o total esperado antes
  de fechar a transação.

### 7.6 Trilha de auditoria

`mac_checklist_itens` **não tinha trigger de auditoria** (uma tentativa de assumir que existia, como
em outras tabelas do URBIS, falhou alto com `RAISE EXCEPTION` — o guard-rail funcionou). No URBIS,
`auditoria_log` é **sempre escrito pelo código da aplicação**, nunca por trigger de banco — cada
rota grava sua própria `operacao` (`MAC_ITEM_DESATIVADO`, `MAC_VINCULO_MIGRADO`,
`MAC_RESPOSTA_MIGRADA`, `MAC_VINCULO_REDUNDANTE_REMOVIDO`, `MAC_TEXTO_COMPLETADO`, etc.).

### 7.7 Item pendente por decisão consciente, não esquecimento

O item "Art. 6º — 180 dias sem movimentação" (grupo DOCUMENTAÇÃO) não batia nem com a planilha nem
com o Despacho Geral extraído — quase foi desativado por engano. **O Fábio corrigiu**: é regra de
negócio real, com efeito concreto que ele quer implementado — todo processo com mais de 180 dias
parado com o interessado deve (a) ficar **impedido de gerar laudo** e (b) **recomendar** o parecer
de indeferimento. Fica ativo, não é para tocar. O laudo já existe (seção 8.3, 24/09/2026), mas a regra
ainda não foi ligada a ele —
precisa de um contador de "dias desde a última movimentação com o interessado" que não existe em
nenhuma tabela hoje.

---

## 8. Geração de documentos a partir da análise MAC

> **22/12/2026 — 📝 PRÉVIA DO DESPACHO.** Botão logo abaixo de "Gerar Despacho", igual ao do Slot 1. Baixa o Word como sairia
> agora (`PREVIA_despacho_<processo>.docx`), com "PRÉVIA" no lugar do número. Não usa número da faixa,
> não grava a análise e não registra nada no MDP, MRP ou auditoria. Inclui o que está na tela e ainda
> não foi salvo. Não aplica padrão de despacho: o padrão só é escolhido na janela de emissão.

### 8.1 Despacho ao Interessado — construído, em produção

> **22/12/2026 — só emite com a gravação confirmada.** Se a última gravação da análise não chegar ao servidor
> (queda, sessão vencida ou item guardado na fila offline), o despacho não é gerado e nenhum número é usado; a tela
> avisa para tentar de novo. O mesmo vale se o checklist não puder ser lido na hora: sai erro, nunca um despacho
> dizendo que não há exigências.
>
> **Aviso de número e data (22/12/2026).** Com padrão de despacho aplicado, o aviso de que o número **não foi
> registrado** volta a aparecer. A data de laudo, despacho, despacho interno e indeferimento segue o horário de
> Goiânia: o laudo emitido depois das 21h saía com a data do dia seguinte.

> **22/12/2026 — despacho anterior citado no documento.** Na tabela Controle de Etapas, cada análise
> anterior sai com a data **e o número** do despacho dela, por exemplo "17/03/2026 – Despacho nº 699/2026
> (CHEADV)". Vale para análise feita no MAC e para análise pulada (⏭️), que usa o nº e a data informados.
>
> **22/12/2026 — recado interno não sai mais.** Linha de checklist que começa com "Obs. Ao analista"
> continua na tela do MAC, mas não é impressa no despacho.

O template `public/templates/despacho-slot5-base.docx` é o próprio **"Despacho Geral -
Aprovacao.docx"** do Fábio com o miolo recortado (script `scripts/montar-template-despacho-slot5.py`)
— por isso o documento emitido sai visualmente igual ao modelo oficial: mesma fonte, mesmos
estilos, mesma numeração automática das exigências (o Word numera sozinho via `numId=6` do próprio
template, o gerador nunca escreve "1.", "2." no texto).

Peças: `lib/mac-motor/slot5/gerarDespacho.ts` (preenche o template) · `app/api/mac/slot-05/despacho/
route.ts` (junta LIP + análise + assinante) · `scripts/montar-template-despacho-slot5.py` (refaz o
template quando o Despacho Geral original mudar).

**O que muda por processo**: cabeçalho (OS/PROJETO Nº/INTERESSADO/ASSUNTO/DESPACHO Nº, do LIP) ·
tabela "Controle de Etapas" (data de cada uma das até 5 análises — a data da 1ª nunca é
sobrescrita quando a 2ª é emitida, é histórico) · o miolo (exigências = itens marcados NÃO CONFORME,
agrupados pelo grupo do checklist) · data por extenso e assinatura do analista logado.

**Corrigido em 25/08/2026** (commits `0890830`, `c90f134` — ver histórico de versões deste manual
para a data de referência):
- **Item não divide mais entre páginas** — `keepNext`/`keepLines` em todos os parágrafos de um item
  (exigência + continuação + observação) exceto o último, na ordem exigida pelo schema OOXML (logo
  após `pStyle`, antes de `numPr`).
- **Logo do Slot 1**: a imagem que o template original trazia (flutuante, `behindDoc=1`, herdada de
  outra pessoa) **nunca apareceu nem no arquivo-fonte** — confirmado pelo Fábio. Trocada por
  `public/logo_prefeitura.png` (a mesma do Slot 1), inserida como imagem INLINE (sem posição/z-order
  ambígua) no cabeçalho.
- **Numeração de página "X/Y"** compacta no rodapé — o template não tinha nenhuma, via `w:fldSimple`
  PAGE/NUMPAGES.
- **Botão "Reemitir Despacho nº X"**: reaproveita o número já gravado na análise sem consultar a
  série nem consumir número novo (mesma lógica do Slot 1, `prepararNumeracao`) — antes o botão dizia
  "Reemitir" mas o modal sugeria o PRÓXIMO número da série, risco real de queimar um número à toa.
  Reemissão também usa o checklist e as observações **atuais** (o próprio fluxo salva o estado
  corrente antes de gerar), mantendo o número original mas com a data de emissão do dia da
  reemissão (a menos que o analista edite manualmente).

**Regras de negócio, iguais ao Slot 1/2**: numeração de despacho/parecer é **fonte única para todos
os slots** (`/api/numeracao/proximo`), nunca série própria por slot. `peek` ao abrir o modal,
`commit` só depois do `.docx` pronto — falha na geração nunca queima um número da faixa. Só entram
itens **ativos** do checklist — marca presa a item desativado do checklist sumiria calada, por isso
a rota devolve o cabeçalho `X-Exigencias-Perdidas` e a tela avisa.

**Padrões de Despacho (27/08/2026, revisado no mesmo dia)**: o modal ganhou um seletor "Usar um
padrão (opcional)" — só ESCOLHE entre padrões já existentes, sem link nenhum pra criar/editar/
excluir a partir daqui (decisão explícita do Fábio: gerenciamento é tarefa do ADMIN, não do fluxo de
emissão). Quem cria/edita/exclui os padrões é a tela `/admin/despacho-padroes`, alcançada pelo botão
"📋 Padrões de Despacho" dentro de **Configurações** (`/admin/configuracoes`) — não por um link
dentro do modal. Lá dentro há um seletor em cascata (Slot → Módulo → Tipo) porque a tela pode ser
aberta direto do menu, sem vir de um despacho aberto; escolhido o bucket, é lista + formulário de
CRUD, isolado por bucket (nenhum padrão criado num aparece em outro slot, módulo ou tipo). Toda
criação/edição/exclusão dispara auditoria (`registrar({modulo:"DESPACHO", acao:"PADRAO_DESPACHO_..."
})`, satélite MAP — ver `lib/auditoria-tipos.ts`). Ao escolher um padrão no modal de emissão, a rota
`POST /api/mac/slot-05/despacho` busca o texto **no servidor** por `padrao_id` (nunca confia em
texto vindo do client) e `gerarDespacho.ts` usa `paragrafoSimples()` linha a linha em vez de
`montarExigencias()` — **as exigências do checklist são inteiramente ignoradas no documento** quando
um padrão está selecionado. Os headers `X-Exigencias`/`X-Exigencias-Perdidas` saem `0`/`0` nesse
caso (e um novo header `X-Padrao-Aplicado` leva o título), para a notificação da tela não afirmar "N
exigências" sobre algo que não foi impresso. O checklist real continua sendo gravado em
`mdp_registros.conteudo.pendencias_mac` pelo client (`registrarNosSatelites`) mesmo com padrão
aplicado — é auditoria do estado real da análise, não do que saiu no papel; `padrao_id`/
`padrao_titulo` entram no mesmo `conteudo`. Schema: tabela nova `despacho_padroes`
(`supabase/migrations/2026_08_27_despacho_padroes.sql`), API `app/api/despacho-padroes/route.ts`.

**Armadilhas do template docx** (relevantes para qualquer edição futura do gerador):
- **Namespaces**: editar `document.xml` sem registrar todos os prefixos do `<w:document>` original
  faz o Word recusar o arquivo.
- **Texto fragmentado em runs**: campos não são strings contíguas — o número da CHEADV vive num run
  isolado, a data é 3 runs separados ("Goiânia, " / "26 de maio de 2026" / "."). A substituição mira
  o run exato, nunca a frase inteira.
- **`sectPr` é o último filho do `<w:body>`** e não pode ser removido no recorte.

### 8.2 Despacho Interno — construído, em produção

Tem rota própria — `app/api/mac/slot-05/despacho-interno/route.ts` — decisão do Fábio: o ato é da
Aprovação de Projeto e não pode depender do gerador da Regularização. Sai da MESMA série de
numeração do despacho ao interessado, com `documento=despacho_interno` discriminando o commit (sem
isso um sobrescreveria o número do outro). Chamado tanto pela tela própria do MAC (`modalDI` em
`analise-aprovacao-projeto/[codigo]/page.tsx`) quanto pelo botão de Despacho Interno do LIP — em
`ProcessoClient.tsx`, `handleDespachoInterno` desvia por `tipoUrl === "slot_05"` para esta rota; os
demais slots usam `/api/despacho-interno` (agnóstica). **Desde 16/10/2026** o botão do LIP do Slot 5
fica na ficha própria (`components/aprovacaoProjeto/LipAprovacaoProjeto.tsx`) e chama só esta rota,
sem desvio.

**Reemissão dentro de 15 min (08/09/2026)**: o botão "📨 Despacho Interno" agora reemite — mesma
regra do Despacho ao Interessado (seção 8.1), mas com janela de tempo em vez de "sempre que já
existir número". Ao clicar, a tela consulta `GET /api/mdp?processo=<codigo>` (única fonte com
timestamp real — `mdp_registros.criado_em`) e compara com `analise.numero_despacho_interno`: se o
último despacho interno gravado para esse número foi há **até 15 minutos**, reaproveita o mesmo
número (`reemitindoDI=true`, botão e modal viram "🔄 Reemitir Despacho Interno nº X") e **não**
comita a série em `gerarDespachoInterno` — igual à reemissão do despacho ao interessado, nunca
consome um número novo. Passados os 15 minutos, o botão volta a fazer `peek` normal e pede número
novo. `POST /api/mac/slot-05/despacho-interno` também passou a fazer *upsert* no MDP por
`(processo_codigo, tipo='interno', numero)` em vez de `insert` cego — antes, reemitir duplicava a
linha na listagem do MDP.

**Padrões de Despacho (27/08/2026, revisado no mesmo dia)**: mesmo seletor "Usar um padrão" da seção
8.1 (só seleção — CRUD é sempre em `/admin/despacho-padroes`, ver seção 8.1), só que aqui é puro
preenchimento de formulário — a rota de emissão não mudou de lógica, continua aceitando texto livre
em `corpo`. Ao escolher um padrão, o texto preenche a textarea (e o
destinatário, se o padrão tiver um sugerido) mas continua **editável** antes de gerar — quem decide
e clica "Gerar e Baixar" continua sendo o analista. `padrao_id`/`padrao_titulo` (quando usados) são
gravados em `mdp_registros.conteudo` para rastreabilidade. Bucket próprio por módulo:
`modulo=MAC&tipo_despacho=interno` aqui, `modulo=LIP&tipo_despacho=interno` no botão do LIP — os
dois nunca compartilham a mesma lista de padrões, mesmo sendo o mesmo slot.

### 8.3 Laudo (construído em 24/09/2026) e Indeferimento (construído em 02/10/2026)

**Laudo — em produção desde 24/09/2026.** Botão "📑 Gerar Laudo (Excel)" na tela do MAC
(`analise-aprovacao-projeto/[codigo]/page.tsx`, `gerarLaudoSlot5Tela`) → `POST /api/mac/slot-05/laudo`.
Sai em **`.xlsx`** (não `.xlsm`: os botões de macro do Excel ficam fora da área de impressão e não
são reproduzidos; o arquivo não leva VBA) e **não consome número de faixa** — o Laudo não é
despacho nem parecer.

**Acessibilidade (02/10/2026):** laudo emitido = projeto atende à acessibilidade. A célula L140 ("Atende acessibilidade?") sai sempre **SIM** no laudo, mesmo que o LIP ainda diga NÃO. Ao emitir, a rota grava também `atendeAcessibilidade` = SIM no LIP, só esse campo, pela função `lip_gravar_campo` (migration `2026_10_02_lip_gravar_campo.sql`, **ainda não aplicada em produção na data**: sem ela a rota só registra aviso no log e o laudo sai igual).

**MDP (02/10/2026):** o teste de emissão no 50724 mostrou que a rota do laudo nunca gravava no MDP (só MRP, MAP e tag, pelo cliente). Agora a rota grava `mdp_registros` tipo `laudo` pela `gravarRegistroMDPLaudo` (a mesma do Slot 1 e do Slot 2), com a análise mais recente do processo; reemitir a mesma análise atualiza a linha em vez de duplicar. Falha silenciosa: o laudo não quebra se o MDP estiver fora.

**Sem faixa de pendência (02/10/2026):** o laudo não leva mais o texto vermelho "PENDENCIA: VER PREENCHIMENTO DO LAUDO" em B1; o que falta aparece só no aviso da tela.

**Estética do laudo igualada ao feito à mão (02/10/2026).** O template `public/templates/laudo_slot5.xlsx` saía com cores erradas (cinza virava roxo, azul no lugar do branco) e com uma caixa de comentário vazia em D6 por cima do laudo: o template guardava cores por índice de paleta e o exceljs não grava a paleta. `scripts/corrigir_estetica_template_laudo_slot5.mts` regrava fundo, bordas e negrito/cor da fonte em RGB explícito, célula a célula, a partir do `.xls` do Fábio (`scripts/ler_xls_estilos.mts` lê os estilos do .xls). Conferido: 0 diferenças de estética, mesmas 390 mesclagens, mesmas linhas ocultas (41-53, 60-88, 99-105, 115-123) e mesma configuração de impressão. Na comparação de conteúdo com o 50724 (669 células iguais), o que sobra vem do LIP: área total privativa (3.167,10 no LIP × 3.572,10), volume da caixa de recarga (2,26 × 22,6), vagas de idoso, atende acessibilidade, e os campos sem origem no LIP (recuos/alturas, área não permeável em m²).

**Reemissão do Laudo (15/10/2026).** Quando o processo já tem a tag `laudo`, o botão vira "🔄 Reemitir Laudo (Excel)" e pergunta "O laudo deste processo já foi emitido em <data>. Reemitir?" antes de gerar de novo (a tela lê a tag por `GET /api/processo/tag`). O laudo não consome número, então reemitir não mexe na faixa. Para a reemissão não somar pontos duas vezes, `POST /api/mrp/registros` passou a reconhecer o laudo por (analista, processo, análise) e **atualiza** a linha do MRP em vez de inserir outra; a tag (já deduplicada por tipo+análise) e o MDP (idem, `gravarRegistroMDPLaudo`) já se comportavam assim. O mesmo vale para o Slot 1 e o Slot 2 (botões próprios de cada um).

**Taxa, vagas e ruas corrigidas (29/12/2026, laudo do 44556).**
- **Recolher taxa sobre área de** (e Área a Construir, Área Total e Área Tributável) usava a *área total privativa*, que é
  NP em atividade econômica: saía vazia. Agora, fora do uso habitacional, vale a **área total de construção**. No
  habitacional continua a privativa, com aviso quando difere da total.
- **Vagas exigidas** dividia sempre a área ocupada por 45 e saía com decimais (2,74). Agora sai o campo
  **TOTAL DE VAGAS EXIGIDAS** do LIP; sem ele, calcula pela tabela do Uso do Solo (até 90 m² isento; até 1.500, 1/90;
  até 5.000, 1/60; acima, 1/45), arredondando para baixo. Se o LIP e a tabela divergem, a tela avisa. Entre 1.500 e
  5.000 m² há Uso do Solo com 1/90: a tela pede para conferir.
- **Quadro de recuos:** o modelo trazia as ruas do 50724 (AV ANAPOLIS, R RSL-12, RSL13, RSL3) no laudo de qualquer
  processo. Agora saem as vias do próprio LIP. Laudos emitidos antes desta data devem ser conferidos.
- Avisos novos: 1 vaga exigida com idoso também exigido; área ocupada do LIP diferente de total menos desconto.
- Teste: `scripts/testar_laudo_slot5.mts`.

**Quebra de página (29/12/2026).** O laudo sai com a largura inteira (B a N) em uma folha e a altura livre, em 2 páginas;
no Excel do Fábio a página 2 começa na linha 133. Antes a escala era fixa em 61% e não cabia na largura: a coluna N ia
para outra folha e a página 2 começava na linha 130.

**Botão "Laudo TESTE" (provisório) — removido em 02/10/2026**, depois de validar o laudo do 50724 contra o feito à mão. O laudo volta a ter um só botão, que emite de verdade.

Origem do conteúdo: o **LIP** (`processos.dados`). O laudo do Fábio nasce no Excel `PAINEL V39`: a
aba `Painel` (coluna F, linhas 2–121) recebe os dados e a aba `Laudo5` calcula por fórmula. O LIP do
Slot 5 foi modelado sobre esse Painel, então cada linha do Painel corresponde a uma chave do LIP
(`PAINEL_LIP` em `lib/mac-motor/slot5/laudoSlot5.ts`, conferido contra `lip_campos.label`); as
fórmulas do `Laudo5` foram reescritas em TypeScript (`calcularLaudo`, função pura). Exceções ao
padrão: linhas 17–32 do Painel (numeração das análises) não entram no laudo; linha 35 (área
construída) lê `areaTotal`; linha 50 (unidade territorial) guarda só a sigla ("AAB") e o LIP guarda a
frase do Uso do Solo — a sigla é extraída; linha 13 (CHEADV) tem os espaços em torno da barra
removidos; linha 101 é a **área** não permeável em m² e o LIP guarda o percentual nesse campo — nesse
caso a célula sai vazia com aviso, nunca com o percentual.

Arquivos: molde `public/templates/laudo_slot5.xlsx` (gerado por `scripts/gerar_template_laudo_slot5.mts`
a partir de um laudo já finalizado, com as células do processo esvaziadas), gerador
`lib/geradores/gerarLaudoSlot5.ts` e comparador `scripts/comparar_laudo_slot5.mts`. **Isolado do
Slot 1**: não importa `gerarLaudo.ts` nem `/api/mac/gerar-laudo`.

**O que o LIP não dá, sai vazio e volta em `X-Avisos`** (a tela lista): recuos utilizados em projeto
(`I58:L61`), alturas acumuladas (`H58:H61`), ocupação por pavimento (`I64:I86`) e vagas de uso
habitacional (`C118:L122`) — o analista completa na planilha. Campo do LIP ausente também vira aviso,
nunca "0" (o Excel trata célula vazia como 0, e 0 num "A ÁREA CONFERE?" parece resposta). Há uma
conferência que o Excel não faz: volume da caixa de recarga menor que o exigido.

Satélites (mesmo comportamento do Laudo do Slot 1): **MRP** (`tipo_despacho: "laudo"`, `auto_gerado`),
**MAP** (`LAUDO_EXCEL_GERADO`) e a **tag `laudo`** no processo — é ela que a Pilha lê como
"Encerrado". **MDP não recebe** (só registra despacho e parecer). **MHD não se aplica** (é memória
do que ENTROU). Verificado contra o processo real 50724: o laudo gerado do LIP dele bate 670 células
com o feito à mão; as ~34 divergentes são LIP desatualizado (o LIP foi lido em 17/08, antes da
correção da Análise 2 — área privativa, total a descontar, atende acessibilidade, vaga idoso
exigida), o nº do Uso do Solo (LIP tem 92202842, o laudo à mão diz "SN – emitido em 22/4/24") e o
nome do interessado (caixa alta no LIP).

**Pendente, não construído:**
- `atendeAcessibilidade` virar SIM no LIP na emissão (ver `MANUAL_SLOT5_LIP.md`, seção 8.5): agora
  possível, mas exige escrita atômica em `processos.dados` (reler e regravar o objeto inteiro do LIP já apagou
  campos em produção — não repetir esse padrão).
- Regra dos 180 dias (seção 7.7) — falta o contador de dias parado com o interessado.
- Pontuação do MRP para "laudo" no Slot 5 segue a mesma tabela dos demais — confirmar se é a regra
  que o Fábio quer.

**Indeferimento — construído em 02/10/2026**, idêntico ao do Slot 1 em mecânica e tela, com o assunto Aprovação de Projeto:
- **Tela:** botão "❌ Indeferir" → modal (motivos, observações, fotos com legenda sugerida pelo URBIS, data) →
  "Confirmar Indeferimento" marca a análise como `indeferido` → botão "📄 Baixar Indeferimento" → depois "🖨️ Re-imprimir Parecer nº".
- **Rota própria** `POST /api/mac/slot-05/indeferimento` (`lib/mac-motor/slot5/gerarIndeferimento.ts`, cópia isolada da peça do Slot 1;
  nada importado de `lib/geradores.ts`). Assinatura = usuário logado; gerente e diretora lidos do cadastro; lista de análises com data e nº
  de cada despacho; endereço do LIP.
- **Número de parecer:** série única (`/api/numeracao/proximo?tipo=parecer`) — espiado antes, **consumido só depois do .docx pronto**
  (3 tentativas), pelo clique do analista. Nada consome número sem o documento.
- **Satélites ao emitir:** MAP, MRP (`tipo_despacho: indeferimento`), MDP (`indeferimento`), tag `indeferimento` (Pilha) e conclusão da
  passagem (`concluir-analise` com `tipo: "indeferimento"`, que relê o `numero_parecer` do banco).
- **Diferenças deliberadas em relação ao Slot 1:** (1) os motivos marcados na tela **saem impressos** no parecer (no Slot 1 a rota os recebe e
  não os repassa ao documento); (2) a rota **não regrava `processos.dados`** (o Slot 1 faz `{...dados, ultimo_documento}`, padrão que apagou
  campos do LIP em 15-16/09/2026); (3) o parecer imprime o endereço do LIP, não o código do processo.
- **Motivos disponíveis** (`lib/mac-motor/slot5/motivosIndeferimento.ts`, definidos pelo Fábio em 02/10/2026): 180 dias parado com o interessado; desistência do interessado; cinco análises concluídas. A lista do Slot 1 é de Regularização e não se aplica. O parágrafo de fundamento do parecer é o mesmo do Slot 1 para qualquer motivo ("Por não cumprimento ao exigido nos despachos anteriormente listados…") — não se ajusta ao motivo marcado.
- **Não testado ao vivo** na data: a rota gera o .docx corretamente com dados reais (conferido o texto), mas o fluxo da tela inteiro, com
  consumo de número, ainda não foi exercitado.

**Botão "Marcados pelo LIP" (02/10/2026).** No painel de números do MAC, ao lado de "Marcados por você": conta e lista os itens que saíram sozinhos pelos campos do LIP (filtros calculados de `mac_slot5_filtros`, fonte `Filtro "RÓTULO"` com rótulo que não é filtro de tema). É a mesma regra do anel "do LIP" do monitor de preenchimento (`fonteEhDoLip`), então o número do botão e o do anel conferem. Não muda nenhuma marca, só mostra.

### 8.4 Excel export/import do MAC do Slot 5

Formato `slot5-mac-2` (compatível com `-1` da planilha antiga — a importação aceita os dois).
**Bug corrigido**: a exportação dizia levar "TUDO o que é preciso para RESTAURAR", mas deixava de
fora `observacoes_por_item` — um ciclo backup → limpar MAC → reimportar perdia todas as observações
por item em silêncio.

**Escopo por análise** (25/08/2026): exportar, importar, "Limpar MAC" e LER PASTA agora recebem o
`analiseId` da tela. Antes todos agiam na análise de MAIOR NÚMERO — quem estivesse conferindo a
Análise 1 baixava a planilha da 3, limpava a 3 achando que limpava a 1, e mandava ao Gemini a lista
de pendências da 3.

**Marcas órfãs**: a análise do 50724 tem marcas apontando para itens que a reconciliação (seção 7)
desativou — descartadas corretamente no Excel e no despacho, mas ainda inflam o registro bruto.
Limpeza pendente, nunca pedida explicitamente.

---

### 8.5 Emitir despacho baixa o Excel do MAC (25/09/2026) e o do LIP (17/11/2026)

Desde 17/11/2026, logo depois do Excel do MAC a tela baixa também o Excel do LIP do processo (vale nos 5 slots).


Regra copiada do Slot 1 a pedido do Fábio: "MAC só finaliza com a exportação de documento". Em
`emitirDespacho()` (`analise-aprovacao-projeto/[codigo]/page.tsx`), logo depois que o `.docx` do
Despacho ao Interessado é baixado, a tela baixa também o Excel da **análise aberta**
(`GET /api/mac/slot-05/exportar?codigo=…&analise=N`, o mesmo do botão "Exportar Excel"), com 800 ms de
respiro porque o navegador costuma engolir o segundo download simultâneo. Automático, sem
confirmação. Não muda numeração (o commit do número segue depois do documento pronto) nem nenhum
satélite. Fora desta regra por ora: Despacho Interno e Laudo; e o aviso do URBI de "backup LIP+MAC"
do Slot 1 não foi copiado.

### 8.6 Laudo emitido marca o LIP como finalizado (25/09/2026)

`POST /api/mac/slot-05/laudo` passou a gravar `processos.lip_finalizado = true` (+ `lip_finalizado_em`,
sem sobrescrever data existente) ao gerar o Laudo — regra do Fábio válida em todos os slots (as rotas
dos Slots 1 e 2 fazem o mesmo). Não consome número de faixa. Ver `MANUAL_SLOT5_LIP.md` seção 27.


### 8.7 Barra de pendências do LIP não lista mais `pag` (30/09/2026)

A barra vermelha "⚠ LIP: …" do topo do MAC listava a chave `pag`, campo que só existe nas telas do
Slot 1 e do Slot 2 e que o analista do Slot 5 não vê nem preenche. A rota
`/api/mac/slot-05/analise` agora ignora `pag` ao montar `pendenciasLip`. O mesmo ajuste tira o
MVO 50724 do vermelho na Pilha (ver `MANUAL_SLOT5_LIP.md`, seção 28). Nada mais mudou na barra:
campo vazio, em rascunho ou "x" continua sendo listado.

### 8.8 Despacho da 4ª análise leva o aviso de penúltimo (30/09/2026)

Pedido do Fábio, válido em todos os slots: o despacho da **4ª análise** é o penúltimo — a 5ª e última
vai acompanhada do indeferimento. Por isso, só quando a análise emitida é a 4ª, sai logo abaixo da
tabela de Controle de Etapas, em letra pequena: *"\*OBS: penúltimo despacho, sendo que a última
análise vai acompanhada do indeferimento;"*. Na 1ª, 2ª, 3ª e 5ª análise nada muda. A rota
`/api/mac/slot-05/despacho` passa o número da análise ao gerador (`numeroAnalise`); o texto é
reproduzido no gerador do Slot 5, sem importar do Slot 1. Testado gerando o .docx na 3ª, 4ª e 5ª.

> **19/10/2026 — a penúltima segue o limite do admin.** A quantidade de análises do Slot 5 deixou de
> ser fixa em 5: o administrador escolhe de 1 a 10 em `/admin/configuracoes`, coluna **Análises** da
> tabela de Assuntos (`urbis_config.mac_limite_analises`, ver `lib/macLimiteAnalises.ts`). Com limite N, a tela
> mostra as Análises 1..N (as que o processo já tiver acima de N continuam visíveis), a rota
> `/api/mac/slot-05/analise` recusa criar a N+1, e o aviso de penúltimo sai na **N-1** (a rota de
> despacho passa `penultima` ao gerador). Ex.: limite 2 → a 1ª avisa, a 2ª indefere. Sem a
> configuração, vale 5 (a 4ª avisa, como antes). **Limite conhecido:** a tabela "Controle de
> Etapas" do modelo tem 5 linhas fixas — com limite abaixo de 5 as linhas de sobra ficam
> `__/__/____`; acima de 5, as datas da 6ª em diante não aparecem na tabela.
## 9. LER PASTA (IA) do MAC — motor próprio, distinto do LIP

**Não confundir com o LER PASTA do LIP** (`MANUAL_SLOT5_LIP.md`, seção 3) — são mecanismos
diferentes, em rotas diferentes (`/api/mac/slot-05/ler-pasta` vs `/api/lip/ler-pasta`). O botão
existia desde 17/08/2026 mas **nunca tinha sido executado de verdade** até 18/08/2026 — nem em
teste, nem em produção.

### 9.1 Dois bugs reais de produção, achados na 1ª execução real

1. **`ArrayBuffer` detached** — mesma armadilha documentada no `MANUAL_SLOT5_LIP.md` (seção 3.4):
   `lerPastaSlot5` usa pdfjs para catalogar, que detacha o buffer recebido; a rota reusava o mesmo
   buffer depois para subir o PDF vencedor ao Gemini → sempre quebrava. Corrigido catalogando com
   uma cópia (`buffer.slice()`).
2. **Nome de arquivo acentuado quebra o header HTTP** do upload ao Gemini
   (`X-Goog-File-Name`) — mesma armadilha e mesma correção do LIP (sanitizar só a cópia usada no
   header).

### 9.2 O Atendimento vira papel reconhecido — decisão de arquitetura

Pedido original: automatizar o PDF do Atendimento para preencher o item 1 do MAC. A primeira
tentativa construiu um parser+comparação determinística separada (`lerAtendimento.ts`) — **o Fábio
corrigiu a direção**: *"eu tenho 48 itens... isso é só um item... esse pdf vai tá dentro da pasta"*
— ele queria o Atendimento como **mais um documento reconhecido** dentro do LER PASTA (IA) já
existente, usado holisticamente pelo Gemini para qualquer um dos 48 grupos, não um mecanismo
hardcoded à parte. Implementado assim: novo papel `"atendimento"` em `ASSINATURAS`
(`lib/lerPastaSlot5.ts`), reconhecido pelo texto do documento, adicionado a `PAPEIS_UTEIS` na rota
do MAC. `lerAtendimento.ts` foi **deletado** depois da correção de direção.

**Por que não é papel do LER PASTA do LIP**: o item 1 do MAC é uma CONFERÊNCIA (compara Atendimento
× LIP já preenchido) — só faz sentido depois do LIP estar pronto. Por isso mora no LER PASTA do
**MAC**, nunca no do LIP.

### 9.3 Estado real — nunca completou uma execução com sucesso

Confirmado por script rodando a mesma lógica da rota contra os arquivos reais do 50724: upload dos
6 PDFs ao Gemini funciona (os 2 bugs acima não travam mais), mas a chamada final `generateContent`
bateu em **503 (sobrecarga do servidor do Google) 4 vezes seguidas** — não é bug de código, é
externo, mesmo padrão já visto no teste histórico do 44353 (seção 5). **Ninguém nunca viu o
resultado classificado de verdade.**

Mitigação de 25/08/2026: a rota repete a chamada final até 3 vezes em 429/500/502/503/504, com
espera crescente e o motivo visível na barra de progresso — um 503 não joga mais fora a pasta
inteira que acabou de subir. `maxOutputTokens` passou a ser explícito e, quando o Gemini devolve
resposta vazia, o erro diz o `finishReason` (MAX_TOKENS, bloqueio…) em vez do genérico "resposta do
Gemini não é JSON". Ainda vale rodar fora do horário de pico.

---

## 10. Recurso relacionado, fora do Slot 5: "LER ARQUIVOS INDIVIDUAIS"

Construído em 20/08/2026 para os **Slots 1 e 2** (não o Slot 5) — botão que manda os documentos do
processo um por um ao Gemini, em vez de um PDF único (contorna o limite de 50MB de arquivo único).
Mencionado aqui só como contexto, porque revelou uma armadilha de arquitetura relevante para
qualquer prompt que processe documento isolado: enviar um documento por vez faz o modelo interpretar
"não vejo a prancha aqui" como "a prancha está ausente do processo" (`nao_conforme` em vez de
`null`) — corrigido com um bloco de prompt concatenado em runtime, sem tocar `lip_prompts`
compartilhado. **O Slot 5 usa rota própria** (`/api/mac/slot-05/*`), inteiramente separada de
`/api/mac/p3` — nada desse trabalho alcança o Slot 5, confirmado por diff a cada commit daquela
sessão.

---

## 11. Backlog oficial — 8 itens parados de propósito (snapshot de 20/08/2026)

Avaliação pedida pelo Fábio, cruzada contra o banco real. **Decisão explícita: não mexer em nenhum
destes sem ele pedir** — só memorizar. Não retomar sozinho (ver seção 12, rotina de trabalho do
Fábio).

1. **Reconciliação do checklist** — a maior parte estava pendente neste snapshot; **avançou muito
   desde então e foi declarada 100% fechada em 25/08/2026** (ver seção 7). Item tecnicamente
   superado por este manual, mantido aqui só para registro histórico da ordem em que os itens do
   backlog foram anotados.
2. **LER PASTA (IA) do MAC nunca terminou com sucesso** — segue valendo (seção 9.3).
3. **Bug de área obsoleta corrigido só no 50724, não em código geral** — segue valendo (ver
   `MANUAL_SLOT5_LIP.md`, seção 8.3). Sem script de detecção geral — se o mesmo padrão aparecer em
   outro processo, ninguém pega automaticamente.
4. **`outorgaOnerosa` depende do bug 3** — segue valendo (seção 4.3).
5. **Indeferimento** passou a gerar em 02/10/2026 (seção 8.3), assim como o **Laudo** em 24/09/2026.
6. **Regra "180 dias sem movimentação" travada no item 5** — segue valendo (seção 7.7).
7. **Filtro "MÉDIO PORTE" sem alvo definido** — a condição (`grandePorte`) já existe no código;
   ninguém definiu ainda quais grupos do checklist esse filtro deve atingir.
8. **EIV/EIT — legislação recebida, parcialmente processada**: o Fábio mandou a Lei 11.127/2024
   (EIV) e a Lei 10.977/2023 (EIT) numa mensagem que cortou no meio antes de decidir se era para
   automatizar tudo. **Atualização**: parte disso JÁ foi implementada depois deste snapshot — os
   gatilhos de EIT/EIV com saída exigido/dispensado/SEM DADO existem hoje (seção 3.4). O que
   continua manual: a parte "está aprovado?" (depende de processo externo, nunca vai automatizar) e
   qualquer refinamento que dependa de "área ocupada pela atividade" virar campo confiável no LIP
   (hoje é `PENDENTE_VISAO`, não confiável para decidir sozinho).

**Nota**: no mesmo dia desse snapshot, a busca de coordenadas por IPTU no Mapa Fácil foi estendida ao
Slot 5 a pedido explícito — isso NÃO é uma pendência parada, foi executado (ver
`MANUAL_SLOT5_LIP.md`, seção 6). Não confundir os dois.

---

## 12. Governança — regras que valem para qualquer trabalho neste módulo

- **Slot 1 é intocável sem pedido explícito nomeando "Slot 1"** — regra suprema do Fábio, cobre
  telas, APIs, prompts, regras, fluxos, dados, fallbacks e qualquer comportamento compartilhado que
  possa atingir o Slot 1, mesmo como efeito colateral de uma tarefa que é sobre o Slot 5. O Slot 5
  tem `P3_MAC` próprio justamente para não depender do fallback compartilhado que hoje aponta para o
  Regularização/Aceite.
- **Cada slot fica travado por padrão** — só o(s) autorizado(s) explicitamente **na sessão atual**
  ficam destravados; autorização de sessão anterior não vale sozinha. Autorização vigente conhecida
  mais recente para o Slot 5: *"TA AUTORIZADO MEXER SO NO SLOT 5, EM TUDO... PROIBIDO SLOT 1 E 2"*
  (24/08/2026) — mas confirmar de novo no início de qualquer sessão nova, a regra é por sessão, não
  permanente.
- **O Fábio é analista de verdade, não só quem constrói o sistema.** Ele processa Regularização e
  Aprovação de Projeto na prefeitura de tempo real; existe meta de produção de Regularização que
  compete pelo tempo dele. Quando ele avisa que vai parar para bater meta, **não é para retomar
  trabalho de dev sozinho na sessão seguinte** — guardar o ponto exato de parada (qual item, qual
  arquivo, o que falta) para a retomada ser rápida, mas esperar ele pedir.
- **"Subir" significa `git commit` + `git push`** — ele normalmente pede as duas coisas juntas, não
  como passos separados. Ainda assim, sempre mostrar o diff/resumo antes de executar.
- **Mais de uma sessão de IA mexe neste repositório ao mesmo tempo** — sempre `git status`/`git log
  --oneline -10` no início de qualquer sessão nova, antes de assumir que o estado local bate com o
  que a memória registra.

---

## 13. Glossário específico do MAC

| Termo | Significado |
|---|---|
| **MAC** | Módulo de Análises e Conformidades — o checklist de conformidade legal/técnica |
| **Item / grupo** | Um item é uma exigência (`SUB N`); um grupo é uma seção do checklist (`ÍTEM N`, 1-48 + OBS=49) |
| **Postura** | Um dos 4 estados derivados que resumem como o URBIS trata um item: RESOLVIDO, NÃO APLICÁVEL, DADO NECESSÁRIO, VEREDITO HUMANO |
| **RESOLVIDO** | Regra determinística + fato disponível; analista só confirma |
| **DADO NECESSÁRIO** | O sistema sabe que precisa de um fato específico e pergunta ao analista, com evidência ilustrativa quando existir |
| **VEREDITO HUMANO** | Analista decide e justifica — catch-all para a maioria dos itens hoje |
| **ICCAP** | Índice de Controle de Captação de Água Pluvial — quadro na prancha, campo historicamente instável na leitura automática |
| **Outorga onerosa** | Cálculo que compara altura da edificação (até cobertura/forro/telhado) e área construída contra área do terreno |
| **Reconciliação** | O processo de 18-25/08/2026 que ajustou o checklist do banco para bater exatamente com a planilha real do Fábio |
| **Asterisco** | Marca convencionada na reconciliação para item que vem do Despacho Geral mas não tem par na planilha do Fábio |
| **`ordem >= 9000`** | Marca de rastro do import malfeito de 29/07/2026 — não é regra de negócio, é resíduo técnico |
| **Classificação BIP** | VINCULADO_BIP / SEM_FUNDAMENTO_BIP / REVISAO_MANUAL — o quanto um item se ancora num artigo de lei |
| **Classificação LIP** | AUTOMATIZAVEL / PARCIALMENTE_AUTOMATIZAVEL / MANUAL_COM_EVIDENCIA_LIP / REVISAO_MANUAL |

Para o vocabulário compartilhado com o LIP (Matriz de Rastreabilidade, declaração/resultado,
método/regra, MHD, BIP como módulo satélite), ver `MANUAL_SLOT5_LIP.md`, seção 10.

---

## 14. Auditoria geral do Slot 5 — 25/08/2026

Varredura da tela, das 16 rotas, do motor e do estado real do banco. O que foi corrigido:

### 14.1 Perda de dados

1. **Gravação encadeada apagava a anterior.** Toda ação que grava (`marcar`, filtros, LER PASTA,
   EIT/EIV) montava seu mapa a partir do `marcas` da renderização em que a função nasceu. Numa
   sequência dentro do mesmo clique — LER PASTA aplica os itens da IA e, logo depois, cada filtro
   de tema que a leitura confirmou — a segunda gravação salvava por cima da primeira e **apagava
   do banco as sugestões da IA que acabaram de ser gravadas**. Corrigido com um estado
   autoritativo em `useRef` (`estadoRef`): quem MUTA lê do ref, que é atualizado de forma
   síncrona; quem só EXIBE continua lendo o state.
2. **Observação por item e OBS geral só iam para o banco por acaso.** Digitar e fechar a aba
   perdia o texto. Agora salvam ao sair do campo (`onBlur`), 1,5s depois da última tecla, **e a
   qualquer clique na tela** (ver seção 14.11).
3. **Duas análises criadas por dois cliques rápidos.** Como qualquer marcação grava na hora, dois
   cliques num MAC ainda sem linha no banco entravam ao mesmo tempo em `garantirAnalise` e criavam
   duas. Agora a criação em voo fica num ref e o segundo clique espera a mesma promessa.

### 14.2 Ação na análise errada

4. **Exportar / Importar / Limpar MAC / LER PASTA** agiam sempre na análise de maior número, e
   não na que estava aberta. Todos passaram a receber o `analiseId` da tela; a rota devolve 404
   quando o id não pertence ao processo.
5. **O histórico não trocava junto com a análise.** Selecionar a Análise 1 mostrava a trilha da 3.

### 14.3 Trabalho refeito

6. **Filtro desfeito voltava a cada abertura** (ver 3.4).
7. **Unidade territorial e números de estudo só no navegador** (ver 3.5).
8. **Toast a cada abertura** ("Filtros avaliados — nada novo a retirar") removido; o registro de
   filtros na OBS passou a contar o que REALMENTE foi marcado, não o alcance total do filtro.

### 14.4 Trilha e documento

9. **Desmarcar não entrava no histórico.** A comparação só percorria as chaves do mapa novo; item
   devolvido para pendente some do mapa e ficava fora da trilha. Agora a comparação é sobre a
   união das chaves e a saída é registrada com `status_novo = "limpo"` — o mesmo rótulo que
   "Limpar MAC" já usava.
10. **A trilha creditava o dono da análise, não quem alterou.** Corrigido: `mac_historico` grava o
    usuário logado.
11. **Ordem dos grupos no despacho podia divergir da tela.** Onze grupos do Slot 5 têm itens
    acrescentados depois, com `ordem` na casa dos 9000; um grupo cuja única não conformidade
    estivesse num deles descia para o fim do documento. O despacho passou a ordenar os grupos pela
    MENOR ordem do grupo no checklist — a mesma posição do "ÍTEM N" do índice.

### 14.5 Achados na noite de 26/08, com processo real na mão

12. **A sigla da unidade territorial era inventada.** O Uso do Solo do 48535 escreve
    `ÁREA DE ADENSAMENTO BÁSICO` sem a sigla; `siglaDaUnidade` pescava "a última palavra curta" e
    adotava **`BASICO`** (no 48533, `AREA`; em "ÁREA DE OCUPAÇÃO SUSTENTÁVEL", **`DE`**). Agora usa
    a tabela de nomes por extenso que o próprio `promptP3.ts` já declara — `AAB`, `AA`, `AOS`,
    `ADD` — e, quando não reconhece, deixa **em branco** em vez de chutar.
13. **CNAE de preenchimento tratado como atividade real.** O Uso do Solo dos dois traz
    `000000008 — Comércio sem uso definido`. A IA lia certo, mas o motor tratava o código como uma
    atividade conhecida que simplesmente não era nenhuma das listadas: EIT e EIV iam para
    **dispensado** e os filtros retirariam 16 itens do checklist sozinhos. Código só de zeros
    agora vale **sem dado** — pendência não vira dispensa (`cnaeEhPlaceholder`).

### 14.6 Monitor de preenchimento — dois anéis lado a lado (26/08/2026)

Os anéis concêntricos escondiam qual número era qual. Agora são dois círculos iguais, lado a
lado, no mesmo padrão do Monitor IA do LIP:

- **marcado** — respondidos ÷ itens do checklist
- **por filtro** (azul) — quantos saíram sem o analista marcar

**Pendente, pedido do Fábio na mesma noite e não implementado:** separar um terceiro número, para
distinguir o que veio dos **filtros do banco** (`mac_slot5_filtros`, calculados a partir dos campos
do LIP — `COMERCIAL`, `APRO DE PROJ`, `S/ SUBSOLO`…) do que veio dos **filtros de tema**
(`FILTROS_TEMA`, com emoji, marcados pelo analista ou pela leitura da pasta — `🚦 Sem EIT`,
`🛫 Sem zona aeroportuária`…). A distinção existe e é visível na fonte gravada de cada item.

### 14.7 Três anéis e o "Limpar MAC" que zera de verdade (26/08/2026)

**Três monitores, não dois** — pedido do Fábio: *"total marcados, filtros, e LIP"*.

- **marcado** — respondidos ÷ itens
- **filtros** (azul) — temas marcados na tela ou pela leitura da pasta (`FILTROS_TEMA`,
  reconhecidos pelo rótulo gravado na fonte)
- **do LIP** (roxo) — os que saíram sozinhos pelos filtros de `mac_slot5_filtros`, calculados a
  partir dos campos do LIP (`COMERCIAL`, `APRO DE PROJ`, `S/ SUBSOLO`…)

O terceiro é o que interessa acompanhar: mede **quanto do checklist o LIP resolve sem ninguém
decidir nada**. No 48533, 200 dos 538 itens saíram assim.

**"Limpar MAC" passou a zerar tudo** — respostas, filtros, observações e **todas as análises** —
em vez de só apagar as respostas da análise aberta. Exclusão LÓGICA (`excluido_em`), nunca DELETE:
a linha continua no banco e dá para recuperar. A numeração de análises passou a ignorar as
excluídas, senão a próxima nasceria como nº 4 num processo que voltou a ter zero.

### 14.8 Sinalizado, não alterado

- `app/api/mac/slot-05/p3/route.ts` está **sem chamador** desde que `ler-pasta` assumiu; ficou de
  pé com aviso no cabeçalho. Quem for mexer no motor de leitura mexe em `ler-pasta`.
- `app/api/mac/slot-05/executar-piloto/route.ts` também não tem chamador de tela — é exercitada
  pelo `scripts/testar_mac_motor_slot5.mts`.
- `aplicabilidade.ts` (482 linhas) é **fallback**: com 13 filtros ativos em `mac_slot5_filtros`,
  ele nunca roda. O painel de filtros agora diz qual dos dois está no ar.
- Dois itens ativos do checklist compartilham `ordem = 52` (grupos CARIMBO e PROCESSOS
  MODIFICAÇÃO SEM ACRÉSCIMO). Não afeta a numeração da tela porque são de grupos diferentes, mas
  é candidato à próxima reconciliação.
- O filtro **MEDIO PORTE** está cadastrado sem grupos, itens nem termos: alcança zero itens e
  aparece corretamente em "Sem dado para decidir". Falta configurá-lo em Gerenciar Filtros.

### 14.9 Unidade territorial: o valor do LIP passou a valer como preenchimento automático (26/08/2026)

**A decisão registrada na seção 3.5 foi revertida, a pedido do Fábio.** O campo do filtro
UNIDADE TERRITORIAL ficava em branco até uma leitura de documento *dentro do MAC* (pasta ou
arquivo avulso) enxergar a sigla no Uso do Solo — o valor que o **LIP** já tinha lido não contava.
No processo 48533 isso significava abrir o MAC com o campo vazio mesmo o LIP já sabendo
`ÁREA ADENSÁVEL → AA` corretamente (mesma tabela da seção 14.5), e o analista tinha que digitar a
sigla à mão de novo.

Agora `/api/mac/slot-05/estudos` também devolve `unidadeTerritorialDoUsoDoSolo` (mais um campo em
`CAMPOS_MOSTRADOS`, sem tocar em `DadosEstudos`/`estudosExigencias.ts` — é só leitura extra do
mesmo LIP), e a tela usa esse valor como **último** fallback: só entra se a análise salva e o
`localStorage` do navegador não já tiverem um valor. Não muda a hierarquia que já existia (análise
> navegador), só acrescenta uma fonte abaixo delas. Uma leitura de documento dentro do MAC
continua podendo trocar a sigla depois, normalmente.

### 14.10 O laço LIP→MAC — 8 filtros novos marcam item sozinho a partir do cruzamento (26/08/2026)

Pendência que o Fábio pediu para cobrar nesta conversa (a recomendação de fechamento da noite de
26/08 — ver seção 12 do `MANUAL_SLOT5_LIP.md`): o motor de cruzamento já sabia dizer "isto
divergiu" ou "isto foi declarado e não entregue", mas ficava preso num texto livre — o analista
lia o campo do LIP e marcava o item do MAC à mão, um por um.

**8 filtros novos em `mac_slot5_filtros`, todos com prefixo `LAÇO LIP:`**, todos `CAMPO_LIP_IGUAL`
com `status_alvo = "nao_conforme"`, todos mirando o ITEM 1 ("INFORMAÇÕES NO SISTEMA ALVARÁ MAIS
FÁCIL") — porque esse item já lista, no próprio texto, exatamente os campos que o cruzamento
compara:

| Filtro | Campo do LIP acionador | Item do checklist |
|---|---|---|
| ÁREA DO TERRENO DIVERGENTE | `divergenciasChaves` contém `areaTerreno` | "Área do terreno;" |
| ÁREA CONSTRUÍDA DIVERGENTE | `divergenciasChaves` contém `areaTotal` | "Área construída, número de pavimentos..." |
| ART DE PROJETO DIVERGENTE | `divergenciasChaves` contém `numeroDeArtProjeto` | "Compatibilizar Nº das ARTs e RRTs;" |
| ART DE EXECUÇÃO DIVERGENTE | `divergenciasChaves` contém `numeroDeArtExecucao` | idem |
| ART DE CAIXA DIVERGENTE | `divergenciasChaves` contém `numeroDeArtCaixa` | idem |
| ART DECLARADA E NÃO ENTREGUE | `declaradoMasNaoEntregueChaves` contém `artNaoEntregue` | idem |
| VAGAS ATENDIDAS DIVERGENTES | `divergenciasChaves` contém `totalDeVagasAtendidasParaAtividade` | "Vagas atendidas para comércio;" |
| VAGAS PCD ATENDIDAS DIVERGENTES | `divergenciasChaves` contém `vagasPcdAtendidas` | "Vagas PcD" |

O valor de cada campo é uma lista com pipe nas duas pontas (`|areaTerreno|numeroDeArtProjeto|`);
o `valor_esperado` de cada filtro também vem com pipe (`|areaTerreno|`), então a comparação por
substring do `CAMPO_LIP_IGUAL` não deixa `numeroDeArtProjeto` bater dentro de
`numeroDeArtExecucao`, nem `areaTerreno` dentro de `areaTotal` — testado com `avaliarFiltros`
contra um LIP simulado antes de subir.

**Deliberadamente sem filtro** para as outras ~9 chaves que o cruzamento também cobre (endereço,
proprietário, responsável técnico, data de pagamento, vagas *exigidas*): nenhum item do checklist
cita esses campos no próprio texto, e inventar um mapeamento sem o item dizer isso seria decisão
de analista, não coisa que eu decido sozinho. Ver seção 15 do `MANUAL_SLOT5_LIP.md` para a lista
completa do que ficou de fora e por quê.

**Não testado ainda com leitura real de pasta ponta a ponta** — só com `avaliarFiltros` isolado.
O próximo processo lido no Slot 5 é o primeiro teste de verdade em produção.

### 14.11 Qualquer clique na tela grava (26/08/2026)

Pedido do Fábio, fechando a última janela de perda de trabalho. **Não é um salvamento por clique**
— seria uma enxurrada de requisições. É o **adiantamento** do salvamento que já estava agendado:

- Marcação de item já gravava na hora (não mudou nada aí).
- Observação (geral e por item) gravava no `onBlur` e 1,5s depois da última tecla.
- **Agora**: qualquer clique na tela descarrega imediatamente o que estiver pendente. Sem nada
  pendente, o clique não dispara requisição nenhuma.

Um `visibilitychange` cobre o caso de fechar/trocar de aba. O listener roda na **fase de captura**
do `document`, para gravar mesmo quando o clique é num elemento que chama `stopPropagation` (os
modais desta tela fazem isso). O timer da observação passou a zerar `obsTimer.current` ao disparar
— sem isso, o descarregador acharia que ainda havia pendência e mandaria uma gravação repetida a
cada clique seguinte.

**A janela que fechou:** digitar na observação e fechar a aba (ou trocar de janela) dentro do 1,5s
sem tirar o foco do campo — o `onBlur` não chega a disparar nesse caminho.

O LIP recebeu o mesmo tratamento na mesma data (ver seção 18 do `MANUAL_SLOT5_LIP.md`), com a
diferença de que lá o debounce é de 2s e vale para qualquer campo, não só a observação.

---

#### 14.11.1 Tela desatualizada não apaga mais o que está no banco (22/12/2026)

**O caso:** no 48618, 12 itens e 12 observações gravados por fora sumiram 39 segundos depois. A tela, aberta
desde antes, mandava o mapa inteiro da memória a cada gravação e escreveu a versão velha por cima.

**Como ficou:**
- A tela manda o estado **e a base** (a última versão que recebeu do servidor). O servidor aplica só o que
  difere da base e mantém o resto como está no banco (`lib/mac-motor/slot5/mesclarAnalise.ts`).
- A resposta traz a análise já junta, e a tela passa a mostrá-la. Se algo tinha mudado fora dela, aparece
  "🔄 N item(ns) tinham sido alterados fora desta tela. Nada foi apagado".
- **O mesmo item mudado nos dois lados:** vale o clique manual do analista. Filtro, IA e "desfazer" não
  passam por cima. **Observação mudada nos dois lados:** ficam os dois textos.
- Duas telas gravando no mesmo instante: `atualizado_em` é a trava; a segunda refaz a junção.
- Uma gravação por vez em cada tela: cliques rápidos não chegam fora de ordem.
- Zerar e copiar a análise anterior continuam trocando tudo (`substituir: true`).
- Aba aberta com a versão anterior do programa (sem base) só acrescenta; para desmarcar, apertar F5.
- Análise apagada em outra tela: a gravação é recusada com aviso, em vez de ir para uma linha excluída.

**Defeitos ligados, corrigidos junto:** o LER PASTA e a troca de análise releem o banco antes de agir, mas
procuravam `data` e a rota devolvia só `analises`: a releitura nunca funcionou. O aviso de conflito da fila
offline do MAC (seção 32) tinha a mesma falha. A rota agora devolve os dois nomes.

**Limite:** uma mudança feita por fora só aparece na tela no próximo salvamento dela ou com F5.

Prova: `scripts/testar_mac_slot5_tela_desatualizada.mts` (banco simulado, não toca produção).

---

### 14.12 Quatro filtros de aplicabilidade revisados (26/08/2026)

Rodada pedida pelo Fábio olhando o 48533 na tela. Tudo em `mac_slot5_filtros` — **nenhuma linha de
código mudou**, é configuração de banco, e já vale sem deploy.

**1. `NÃO É LOTE DE ESQUINA` (novo, automático).** Aciona quando `esquina = NÃO` no LIP — campo que
o próprio leitor deriva de `quantasFrentes` (`nVias > 1 ? "SIM" : "NÃO"`), então "uma via só" já
cai aqui sozinho. Marca **9 itens** como Não se Aplica: os 5 de chanfro/afastamento em relação ao
chanfro (ord 145-149), os 2 de face de menor caixa em terreno com 3 vias (ord 137 e 140), o da
calçada a 10m da interseção dos alinhamentos (ord 296) e o do rebaixo a 10m da interseção (ord
319).

*Dois itens ficaram de fora de propósito*, e por isso a lista é explícita em `itens_ids` em vez de
um `termos_item: ["ESQUINA"]` que os varreria: ord 308 ("Para terrenos com testadas de até 50m… —
*Obs. Somar testadas no caso de esquina*") e ord 309 ("início do rebaixo das esquinas com mín.
5,00m"). Nos dois, "esquina" é observação lateral e a regra principal vale de qualquer jeito.

**2. `S/ CORREDOR` — de MANUAL para automático.** Passou a acionar por
`anexouCertidaoDeCorredorViario = NÃO`, retirando o **ÍTEM 16 (CORREDOR VIÁRIO)** inteiro, 8 itens.

> ⚠️ **Rótulo x conteúdo desse campo.** O rótulo diz "ANEXOU CERTIDÃO DE CORREDOR VIÁRIO?", mas o
> valor é `uds.corredorViario ? "SIM" : "NÃO"` (`lerPastaSlot5.ts`) — ou seja, responde **"o Uso do
> Solo aponta corredor?"**, não "a certidão foi anexada?". São perguntas diferentes: um lote em
> corredor cuja certidão não veio é exigência, não N/A. O filtro está correto porque usa o
> conteúdo real; o RÓTULO é que engana. Renomear é decisão do Fábio — não mexi.

**3. `SEM UTILIZAÇÃO DO RECUO FRONTAL` (novo, MANUAL).** Nenhum campo do LIP diz se o projeto ocupa
o recuo frontal, então é botão para o analista, no mesmo padrão do antigo `S/ CORREDOR`. Alcança
**7 itens** — os do Art. 67 e 68 da LC 364/2023 cujo assunto É a utilização do recuo (escadas e
rampas, piscina, marquise do Art. 67, guarita, abrigo de resíduos, subestação e o limite de 2%).

*Deixados de fora, cada um por um motivo:* marquises (ord 344-347) e subsolo aflorado (ord 124,
125, 127) já têm filtro próprio (`SEM MARQUISE`, `S/ SUBSOLO`) e teriam dois donos; Central/
Campinas (ord 143) fala de **obrigatoriedade** de ocupar, não de utilização opcional; e as vagas no
recuo (ord 389, 420-422, 9205) são o caso mais delicado — no próprio 48533 a manobra é pela
calçada, o que sugere que o projeto **usa** o recuo, então marcá-las N/A poderia estar errado
justamente aqui.

**4. `S/ ONEROSA` — cobertura ampliada.** A condição já estava certa (`CAMPO_LIP_AUSENTE` sobre
`outorgaOnerosa` + `tDC`; `ausente()` reconhece tanto "NP" quanto "NÃO"), mas o alcance era só 1
grupo + 1 item avulso. Com `termos_item: ["ONEROSA", "ONEROSO", "TDC"]` passou a **21 itens**, em 5
grupos — o do coeficiente (14), ALTURA DE EDIFICAÇÃO (2), DOCUMENTAÇÃO (2), OBSERVAÇÕES GERAIS DA
LEI DE ATIVIDADE (2) e ÍNDICE DE APROVEITAMENTO (1). Conferido que com `outorgaOnerosa = SIM` o
filtro não dispara.

Os quatro foram testados com `avaliarFiltros` contra LIPs simulados (o caso do 48533 e o inverso).
**Nenhum testado ainda com LER PASTA real ponta a ponta.**

---

### 14.13 Térreo e vagas: 6 filtros novos + 2 campos internos (26/08/2026)

Continuação da rodada de filtros pedida pelo Fábio olhando o 48533. Dois campos internos novos no
LIP (mesmo padrão de `divergenciasChaves` — não são `lip_campos`, só existem para o motor de
filtros ler com segurança):

- **`ehTerreo`** — `"SIM"` quando `pav === 1`. Existe porque comparar `pav` direto num filtro
  `CAMPO_LIP_IGUAL` seria perigoso: a comparação é substring, e `valor_esperado="1"` bateria dentro
  de `"10"`, `"11"`, `"21"`. Mesma lógica que já zera `acessoVertical`/`trafegoElevadores` no LIP,
  agora disponível para o MAC também.
- **`temVagasExigidas`** — `"SIM"` quando `totalDeVagasExigidasParaEssas > 0`. Existe porque o
  motor de filtros não tem como expressar "diferente de zero" com `CAMPO_LIP_IGUAL`.

**6 filtros novos:**

| Filtro | Gatilho | Alcance |
|---|---|---|
| TÉRREO — S/ PAVIMENTO SUPERIOR | `ehTerreo=SIM`, automático | 1 item (grupo ACESSIBILIDADE - NBR9050) |
| TÉRREO — S/ CIRCULAÇÃO VERTICAL | `ehTerreo=SIM`, automático | 8 itens, lista explícita (ver abaixo) |
| TEM VAGAS — S/ ISENÇÃO | `temVagasExigidas=SIM`, automático | 5 itens (grupo ISENÇÃO DE VAGAS) |
| SEM VAGAS EXTERNAS | MANUAL | 7 itens (CALÇADA + Rebaixo atividades §11º) |
| SEM VAGAS DESCOBERTAS | MANUAL | 4 itens (VAGAS uso habitacional/atividades gerais) |
| SEM LOCAÇÃO DE VAGAS | MANUAL | 10 itens (CARIMBO, CORREDOR VIÁRIO, DA QUANTIDADE DE VAGAS) |

**Por que "TÉRREO — S/ CIRCULAÇÃO VERTICAL" é lista explícita, não `termos_item`.** Primeiro teste
usou `termos_item: ["ESCADA", "PLATAFORMA", "ELEVAÇÃO VERTICAL", "ELEVADOR", "ELEVADORES",
"ELEVAÇÃO INCLINADA"]` (os termos que o Fábio pediu, literalmente) e pegou **falsos positivos
sérios**: "Apresentar vaga acessível... (2% do número total de vagas)" e a regra de acesso a
tanques de PISCINA — nenhum dos dois tem relação com número de pavimentos, entraram só por
coincidência da palavra "plataforma" em outro trecho do próprio texto do item. Reconstruído com 8
ids explícitos, cada um conferido individualmente:

1. "Para unidade que contenha mais de um pavimento: deverá ser previsto espaço..." — explícito
2. "Será obrigatória a instalação de elevadores nas edificações que excedam 12,00m..." (único item do grupo CIRCULAÇÃO HORIZONTAL E VERTICAL)
3. Anexar Tráfego de Elevadores (>12m)
4. Equipamento eletromecânico de circulação (elevador) — observação em prancha
5. Plataforma de elevação vertical (item 6.10.3) — observação em prancha
6. Plataforma de elevação inclinada — observação em prancha
7. "Em edificações comerciais, não é permitida somente a previsão de instalação de elevadores" — moot sem elevador algum
8. Largura mín. 1,5m fronteira às portas de elevadores/plataformas — moot sem elevador/plataforma

Ficaram de fora, **de propósito**, dois itens sobre caixa de escada de acesso a terraço descoberto
oriundo de TDC (grupo ALTURA DE EDIFICAÇÃO, Art. 73/74) — um terraço com escada própria pode
existir mesmo em edificação de 1 pavimento (acréscimo por TDC), então não é seguro presumir N/A só
pelo número de pavimentos do carimbo.

**Deliberadamente sem filtro automático** — "SEM VAGAS EXTERNAS"/"SEM VAGAS DESCOBERTAS"/"SEM
LOCAÇÃO DE VAGAS": nenhum campo do LIP diz onde ficam as vagas, se são cobertas, ou se o projeto
usa a opção de locação a 300m — os três continuam MANUAL, mesmo padrão do "SEM UTILIZAÇÃO DO RECUO
FRONTAL" (seção 14.12).

**Itens 20 e 30 ficaram de fora desta rodada**, adiados a pedido do Fábio: os textos ("se é
comercial → item 20 NP" e "1 pavimento → item 30 NP") não batiam com o conteúdo real desses grupos
(ÍNDICE PAISAGÍSTICO/ICCAP e MARQUISES E COBERTURAS, respectivamente — o próprio 48533, comercial,
tem ICCAP exigido de 1,35m³ no carimbo, então zerar o item 20 esconderia exigência real). Fica
pendência explícita — não implementado, não chutado.

### 14.14 Item partindo entre páginas no despacho — título de grupo sem `keepNext` (26/08/2026)

Achado ao vivo, o Fábio concluiu uma análise e viu um "item" partido entre duas páginas do
despacho gerado. `paragrafoItem()` (`gerarDespacho.ts`) já protegia isso desde antes — todo
parágrafo do item (exigência + continuações + observação) recebe `<w:keepNext/><w:keepLines/>`
exceto o último, grudando o bloco inteiro. Só o **título do grupo** (`paragrafoGrupo()`) não tinha
proteção nenhuma: podia ficar sozinho no fim de uma página com todos os itens do grupo começando
na seguinte — mesmo sintoma visual ("pedaço numa página, pedaço na outra"), na fronteira
título↔primeiro item em vez de dentro de um item. Corrigido com `<w:keepNext/>` no título.

**Não confirmado contra o despacho exato que gerou o achado** — não tenho como reproduzir a
geração fora da sessão do Fábio (precisa de análise real no banco). Se acontecer de novo, salvar o
`.docx` e mandar — dá pra abrir o XML e achar o ponto exato da quebra.

### 14.15 Filtro duplicado — "S/ EIT E EIV" desativado, botões da tela ganharam os órfãos (26/08/2026)

Achado do Fábio: o filtro `S/ EIT E EIV` (`mac_slot5_filtros`, `PALAVRA_AUSENTE`, alcançava só o
grupo EIT/EIV) duplicava os botões `🚦 Sem EIT`/`🏘️ Sem EIV` da tela (`FILTROS_TEMA`), que já
controlam o mesmo grupo de forma mais granular e ainda alcançam itens fora dele (DOCUMENTAÇÃO,
CARGA E DESCARGA, CALÇADA). Desativado (`ativo=false`, não apagado — a descrição no banco explica
por quê, pra quem olhar depois não achar que sumiu sem motivo).

**Antes de desativar, conferência de cobertura**: os botões da tela alcançavam 13 dos 18 itens do
grupo EIT/EIV por citarem a sigla EIT/RIT/EIV/RIV no texto. Os outros 5 são **continuação de
lista** (a primeira linha diz "EIT. Considerar os seguintes empreendimentos..." ou "Estarão
sujeitos ao EIV: Art.262...", e os itens seguintes só trazem o inciso, sem repetir a sigla) —
ficariam órfãos, sem filtro nenhum os alcançando. Corrigido com `idsExtras` — campo novo no tipo
`FiltroTema` (`page.tsx`), que SOMA ids explícitos aos `termos` (ao contrário de `idsExplicitos`,
que substitui): 1 item no `🏘️ Sem EIV` (operação urbana/lei específica, inc. VIII e IX) e 4 no
`🚦 Sem EIT` (Ceasa/supermercado ≥2.000m², terminal de cargas, aeródromo).

### 14.16 Análise nova nasce em branco + botão de copiar a anterior (26/08/2026)

Mudança pedida pelo Fábio depois de um incidente no Slot 1, aplicada aos três slots (1, 2 e 5).

**Antes**: `iniciarNovaAnalise(n)` copiava a análise anterior inteira — itens, fontes, observações
e aceites. Reanálise nascia idêntica à anterior.

**Agora**: a análise nova herda **apenas os `nao_aplica`**. Esses descrevem o lote e o tipo de
edificação (não é lote de esquina, não incide onerosa, não é corredor viário) e não mudam de uma
análise para a outra. `conforme`/`nao_conforme` é juízo sobre a prancha em mãos — e a prancha da
reanálise é outra —, então nasce vazio, para ser efetivamente reexaminado. Sem isso o analista
herda "conforme" dado sobre um desenho que já foi substituído, e assina por ele.

**Efeito colateral que motivou a mudança**: com a cópia automática, "análise N idêntica à N-1" era
o estado NORMAL logo após criar — indistinguível de uma gravação indevida. Em 26/08/2026 isso
escondeu por horas um problema real no Slot 1 (duas linhas de Análise 2 no banco, uma invisível na
tela). Nascendo em branco, duas análises iguais viram evidência de defeito, não ruído.

**Botão 📄**: cada análise a partir da 2ª ganhou, ao lado da lixeira, um botão que copia a análise
anterior por cima dela, com modal de confirmação. O atalho continua existindo — virou ato
deliberado em vez de padrão silencioso. A Análise 1 não tem o botão (não há de onde copiar).

**`selecionarAnalise` passou a reler do servidor**: antes usava o objeto da lista em memória, que
não acompanha gravações feitas por outra aba, outro dispositivo ou correção direta no banco.

**Trava no banco (vale para os três slots)**: índice único parcial
`analises_mac_unica_por_numero` sobre `(processo_codigo, tipo_processo, numero_analise)` com
`WHERE excluido_em IS NULL` — migration `2026_08_26_analises_mac_unica_por_numero.sql`, aplicada em
produção e verificada. Impede a "análise fantasma": duas linhas com o mesmo número, das quais a
tela mostra uma e a outra segue recebendo gravações invisíveis. Já havia um caso pré-existente
fora do Slot 5 (duas Análises 2 criadas com 171 ms de diferença, disparo duplo).

**Não aplicado ao Slot 5**: a bolinha laranja de "aba com item não respondido", que entrou só nos
Slots 1 e 2. A lista de grupos do Slot 5 já mostra `respondidos/total` e colore o grupo inteiro por
estado; decisão do Fábio de não mexer nela.

**Verificação**: typecheck limpo nos três slots; Slots 1 e 2 conferidos ao vivo no navegador. A
tela do Slot 5 **não pôde ser verificada visualmente** — exige sessão autenticada, indisponível no
ambiente local de quem fez a alteração. Vale conferir o botão 📄 no primeiro processo do Slot 5 com
duas ou mais análises.


### 14.17 Sequência de análises: liberar a próxima só quando a anterior tiver despacho/parecer emitido (26/08/2026)

Achado ao vivo pelo Fábio: clicou querendo abrir a Análise 2 no Slot 1, o clique caiu na Análise 3
(dedo em cima do botão errado) e o sistema **criou a Análise 3 em branco**, sem que a Análise 2
tivesse sido sequer respondida — muito menos despachada. Apagadas as duas manualmente (Análise 2
tinha 18 itens de trabalho real perdido no processo, Análise 3 nasceu vazia).

**Causa raiz — os três slots tinham o mesmo defeito**: `liberada` (a condição que habilita o botão
`Análise N`) checava só se a linha `numero_analise = N-1` **existia** em `analises_mac`:

```ts
const liberada = n === 1 || analises.some((a) => a.numero_analise === n - 1);
```

Uma análise existe assim que criada — em branco, sem nenhum despacho. Bastava a N-1 ter sido
aberta (nem respondida) para a N ficar clicável. O Slot 5 já calculava `jaEmitida` certo (usando
`numero_despacho`/`numero_parecer`) para colorir o botão de verde, mas `liberada` usava o mesmo
critério fraco dos outros dois — o comentário na tela dizia até "mesma regra do Slot 1/2: a N só
libera quando a N-1 existe", documentando o defeito como se fosse a regra pretendida.

**Por que `status` não servia de sinal**: `jaEmitida` no Slot 1/2 comparava `existente.status !==
"em_andamento"`, mas uma consulta no banco mostrou que **nenhuma análise emitida por despacho
normal muda de status** — das 105 linhas de produção com `status`, todas ficam em `"em_andamento"`
para sempre; só `"indeferido"` aparece como alternativa (7 linhas). O campo que de fato muda no
COMMIT do despacho é `numero_despacho`/`numero_parecer`, gravado atomicamente por
`/api/numeracao/proximo` (`route.ts:145`, grava em `analises_mac` via `analise_id`) — é esse o
sinal usado agora, nos três slots, tanto para `jaEmitida` quanto para `liberada`:

```ts
const anterior = analises.find((a) => a.numero_analise === n - 1);
const anteriorEmitida = !!anterior && !!(anterior.numero_despacho || anterior.numero_parecer);
const liberada = n === 1 || anteriorEmitida;
```

Despacho grava em `numero_despacho`; indeferimento e arquivamento gravam em `numero_parecer` (série
de parecer) — os dois contam como "emitida". O Laudo não consome número de faixa (não é despacho
nem parecer) e por isso não destrava a próxima análise sozinho — coerente, porque o Laudo é
normalmente o fecho do processo, não um passo intermediário.

**O botão continua acessível para análises que já existiam** antes desta correção mesmo sem
despacho na anterior (`disabled={!liberada && !existente}` não mudou) — a regra nova trava só a
**criação** de análises novas, não tranca trabalho em andamento legítimo que já estava na tela.

**Defesa em profundidade**: `selecionarOuCriarAnalise` repete a mesma checagem antes de chamar
`iniciarNovaAnalise`, com um aviso (`notificar`/`mostrarToast`) — o botão `disabled` já deveria
impedir o clique, mas a função não confia só nisso.

**Reproduzido por leitura nos três slots**, não compartilhado (regra do slot 1 do `CLAUDE.md`):
Slot 1 (`analise-regularizacao`), Slot 2 (`analise-aceite-sei`) e Slot 5 (este arquivo,
`analise-aprovacao-projeto`) cada um com sua própria cópia do trecho.

### 14.18 Análise nova cria a linha no banco já ao iniciar + LER PASTA (IA) relê o servidor antes de mesclar (22/09/2026)

Primeira verificação **ao vivo em produção** do fluxo de análises do Slot 5 descrito na seção
14.16 — a 14.16 registrava explicitamente "Slot 5 não pôde ser verificado visualmente". Esta
sessão verificou, achou dois bugs reais e uma armadilha de workflow, todos no processo 50724.

**Pedido do Fábio**: clicar em "Análise 2" deveria mostrar o botão 📄 "copiar a anterior" na hora,
igual ao Slot 1 — lá o autosave cria a linha da análise nova no banco em segundos após qualquer
mudança de estado. No Slot 5 a criação é preguiçosa (`garantirAnalise`, só no primeiro
salvamento/item marcado) — até lá, o botão 📄 fica escondido porque a linha não existe.

**1ª tentativa (não funcionou)**: `iniciarNovaAnalise(n)` passou a chamar `garantirAnalise(herdados,
{})` direto ao iniciar. Medido em produção depois do deploy: **zero POST chegando na rota**, banco
seguia só com a Análise 1. Causa: `garantirAnalise` decide se já existe análise com `analiseRef.current
?? analise` (ou a ordem inversa — as duas erram aqui). `iniciarNovaAnalise` zera `analiseRef.current`
e chama `garantirAnalise` **na mesma execução de função**: o `??` só cai pro segundo operando quando
o primeiro é `null`/`undefined`, e como o ref acabou de ser zerado (`null`), cai pro `analise` — mas
`analise` (state) é da mesma closure/render, então ainda é a Análise 1 antiga. A função devolve a
Análise 1 em silêncio, sem nunca chamar o servidor.

**Correção real**: `garantirAnalise` ganhou um terceiro parâmetro `{ forcarNova: true }`, que pula de
vez a checagem de "já tem" — usado só por `iniciarNovaAnalise`, que já sabe com certeza (acabou de
zerar tudo) que não existe análise nenhuma para reaproveitar. Verificado ao vivo: deploy no Railway
conferido batendo no bundle JS servido em produção (`grep forcarNova`), linha da Análise 2 criada de
fato (conferido direto no Supabase), botão 📄 aparecendo.

**Armadilha de workflow encontrada em seguida (não é bug de código)**: o Fábio clicou no 📄 "copiar a
Análise 1" — que já faz exatamente o que a seção 14.16 documenta, cópia integral deliberada — e na
sequência rodou "LER PASTA (IA)" pra reavaliar contra a prancha corrigida. Como o LER PASTA nunca
sobrescreve item já respondido (regra de não perder marca manual), ele só achou **1 item** ainda em
branco pra avaliar — os outros 160 ficaram com o julgamento da Análise 1, nunca reexaminados contra
o projeto novo. Combinar "copiar tudo" com "ler a pasta" não reavalia nada; se a intenção é
reanálise de verdade, o certo é rodar o LER PASTA direto na análise recém-criada (nasce em branco,
161 itens pendentes de verdade), sem passar pelo 📄 antes.

**2º bug real, achado corrigindo o caso acima**: a Análise 2 do 50724 foi revertida pro estado "nasce
em branco" direto no banco (script com `supabaseAdmin`, reproduzindo a mesma lógica do PUT da rota —
itens/fontes/observações resetados, 161 linhas gravadas em `mac_historico`, evento
`MAC_ANALISE_RESETADA_CORRECAO` em `auditoria_eventos`). A aba do MAC continuava aberta, sem reload.
Ao rodar LER PASTA (IA) de novo, `lerPastaIA()` montou o resultado em cima de `estadoRef.current` —
que ainda tinha o estado de ANTES da correção — e o `salvar()` no fim gravou tudo de volta por cima,
**desfazendo a correção em silêncio**. Mesma classe de bug que já motivou `selecionarAnalise()` reler
do servidor (seção 14.16: "não acompanha gravações feitas por outra aba, outro dispositivo ou
correção direta no banco") — só que essa função nunca tinha ganhado a mesma proteção.

**Correção**: `lerPastaIA()` agora relê `/api/mac/slot-05/analise` (mesma rota, mesmo padrão de
`selecionarAnalise`) antes de montar `novasMarcas`/`novasFontes`/`novasObs`, e usa o resultado fresco
como base do merge em vez do `estadoRef` em memória. Escopo deliberadamente restrito a esta função —
é a que roda 1-3min (a chamada ao Gemini), a mais exposta à janela de divergência. As ~7 outras
ocorrências do padrão `{...estadoRef.current.marcas}` no arquivo (aplicação de filtro/tema) rodam
dentro da mesma renderização/clique e já se protegem pelo `estadoRef` síncrono — não mexidas.

**Dado corrigido, não código**: a Análise 2 do 50724 foi resetada 2x (a 1ª vez desfeita pelo bug
acima) até ficar estável no estado "nasce em branco" — nenhuma perda real, tudo rastreado em
`mac_historico`/`auditoria_eventos`, registrado também no OBS COD.

**Verificação**: `tsc --noEmit` limpo nas duas mudanças. As duas foram confirmadas **ao vivo em
produção** — primeira vez que o fluxo de análises do Slot 5 desta seção (14.16-14.18) sai do "não
pôde ser verificado" para verificado de fato, com processo real (50724).

---

## 31. "Enviou no ATENDIMENTO?" — confirmação após emitir (13/11/2026, texto corrigido em 29/12/2026)

Depois de emitir despacho, despacho interno ou parecer de indeferimento, a tela do MAC mostra um
pop-up piscando "Enviou no ATENDIMENTO?" com o botão **SIM** (componente `components/mdp/AvisoEnviadoSei.tsx`).
O clique grava dia e hora do servidor em `mdp_registros.enviado_sei_em` (rota `POST /api/mdp/enviado-sei`;
só quem emitiu ou o Administrador confirma). Dá para fechar com "responder depois": fica pendente.
Registros anteriores à migration `2026_11_13c_mdp_enviado_sei.sql` foram marcados como tratados.
O Laudo não entra. O Slot 1 ainda não usa isto (aguarda autorização).
A Aprovação de Projeto não usa SEI, e sim a plataforma ATENDIMENTO; nos Slots 2 a 4 o texto segue "SEI".
Os nomes internos (`enviado_sei_em`, rota `enviado-sei`) não mudaram.

## 32. URBIS OFFLINE — marcar o checklist sem servidor (19/11/2026)

O checklist do MAC do Slot 5 passa a guardar o que você marca quando o servidor, o banco ou a internet caem.
- **Salvar:** marcação, fonte e observações de uma análise **que já existe** são guardadas neste computador e reenviadas sozinhas (mesma rota `PUT /api/mac/slot-05/analise`) quando a conexão volta.
- **Abrir:** sem resposta do servidor, o checklist abre pela cópia do último acesso (180 dias), com as pendências por cima. Nesse modo os filtros automáticos e a abertura da análise seguinte não rodam, e o aviso diz isso.
- **Selo** ao lado de "Sair": 🟡 aguardando / 🔴 precisa de você. Conflito = o item mudou no servidor enquanto esperava; você escolhe manter o seu ou usar o do servidor (para ver o do servidor, recarregue a página).
- **Continua exigindo servidor:** criar análise nova, emitir despacho/parecer, numerar, Preencher do LIP, Ler Pasta, indeferir/concluir. A fila só cobre marcações e observações; conflito é conferido só nos itens marcados (não nas observações).
- Detalhes comuns (backup, logout, sessão expirada) em `MANUAL_SLOT5_LIP.md` seção 32.

---

## 33. Botão ⏭️ "Pular análise" (24/11/2026)

Ao lado de cada botão de análise da coluna AÇÕES há um botão **⏭️**. Serve quando a Análise N foi feita
por outro analista ou no Excel e não deve ser refeita aqui.
- **Dentro do MAC liga e desliga** (clique de novo desfaz). O botão da análise passa a "⏭️ Análise N (pulada)" e a **próxima análise é liberada** sem despacho da pulada. A seguinte nasce com o número certo (o servidor numera depois da maior análise existente **ou pulada**).
- **Ao sair do MAC a marca fica fixa, sem volta** (Home, Sair, Pilha, LIP ou fechar a aba). Antes de sair, o sistema avisa e pede confirmação. O servidor recusa qualquer desfazer depois disso.
- Vale para análise **vazia ou já preenchida**. A preenchida continua abrindo e dá para copiá-la para a próxima (📄); o ⏭️ só libera a seguinte sem despacho. A vazia fica fechada. Não vale para análise com despacho emitido. A pulada não conta no MRP, não gera despacho e não aparece nos satélites. Dados em `mac_analises_puladas` (migration `2026_11_24_mac_analises_puladas.sql`, a aplicar), rota `/api/mac/analise-pulada`. Só computador.
- **Dados obrigatórios (24/11/2026):** ao clicar no ⏭️ abre uma janela pedindo o **nº do despacho/parecer** e a **data** da análise feita em outro ambiente; sem os dois não grava (o número é o do despacho ou parecer; a data é a da emissão dele). **A janela vale 1 minuto**: sem salvar nesse prazo ela fecha e o pulo é desfeito. Esses dados aparecem nos despachos ("Nª ANÁLISE: data (Despacho/Parecer nº X)") e no parecer de indeferimento (Slot 5 usa a data na tabela de etapas). O ⏭️ só aparece com o cursor sobre a análise. Marca feita antes desta regra, sem dados, não aparece nos documentos até ser preenchida (clique no ⏭️ da análise).
- Mesmo botão nos MACs dos Slots 1-4. Ir à tela Via / Logradouro também conta como sair do MAC.

---

## 34. Leitura do LIP exige login — conferido (17/12/2026)

Sem mudança no MAC. Conferido: as rotas de leitura do LIP do Slot 5 (S1, S2, S3 e S3/status) passaram
a exigir login (seção 9.1 do `MANUAL_SLOT5_LIP.md`). As rotas do MAC do Slot 5 (`/api/mac/slot-05/*`)
não foram tocadas nesta etapa.


Grupo 3 (mesma data): o importar LIP do Slot 5 também passou a exigir login (seção 9.2 do
`MANUAL_SLOT5_LIP.md`). Ainda sem mudança nas rotas do MAC do Slot 5.

Grupo 4 (mesma data): legenda de foto (que o MAC lê pela rota do Slot 5), registro de evento e
coordenadas passaram a exigir login (seção 9.3 do `MANUAL_SLOT5_LIP.md`). O MAC logado lê a legenda
como antes.

Leitor de PDF (mesma data): o worker do pdfjs passou a ser servido pelo próprio URBIS, não mais por
unpkg.com (seção 23.1 do `MANUAL_SLOT5_LIP.md`). O MAC não usa esse leitor; sem mudança.
---

## 35. Versão vigente e sugestão vinda do LIP (22/12/2026)

- **LER PASTA do MAC** ordena as subpastas pela mesma regra do LIP (antes usava a profundidade, e
  "Correção 01" e "Correção 02" empatavam). Arquivo dentro de .zip/.rar também passa a ser lido. Se a
  ordem das subpastas for incerta, o registro na OBS avisa.
- O resultado é gravado pela mesma junção com o banco da seção 14.11.1.
- Cada chamada ao Gemini desta rota passa a registrar o consumo em Rastreabilidade → IA / Custos.
- **Sugestão da leitura do LIP** (interruptor, desligado por padrão; ver seção 33 do manual do LIP): ao
  abrir o MAC, os filtros rodam primeiro e a sugestão preenche só o que continuar em branco. Não entra
  em análise já emitida, indeferida ou arquivada: espera a próxima. É aplicada uma vez.

## 36. Acesso vertical em comercial com 2 ou mais pavimentos (22/12/2026)

Ao abrir o MAC, o URBIS olha três dados do LIP: uso comercial, nº de pavimentos e acesso vertical.
- **2 ou mais pavimentos e uma só forma de subir** (por exemplo, só escada): o item da NBR 9050 "no mínimo
  duas formas de deslocamento vertical (item 6.3)" vai direto para **Não Conforme**, com a observação pronta.
- **Acesso vertical em branco no LIP:** só avisa, não marca.
- **Escada e elevador, plataforma ou rampa:** não faz nada.
- Troca a marca da leitura da pasta (IA) e a de filtro. **Nunca** troca marca feita por você, item que já tem
  observação, nem análise com despacho ou parecer emitido.
- Mezanino conta como pavimento. Se o interessado alegar uso restrito, a área passa a ser depósito e entra na
  conta de carga e descarga (a partir de 180,00 m²).

**Filtro "🪜 Sem rampa" corrigido.** Ele retirava 7 itens que citam "rampa" mas valem sem ela: duas formas de
deslocamento vertical, inclinação do piso, circulação e manobra livres, tamanho das vagas P, M e G e vaga
acessível. Esses itens continuam na análise. Análises que já usaram o filtro não mudam sozinhas.

Código: `lib/mac-motor/slot5/acessoVertical.ts`; teste `scripts/testar_acesso_vertical_slot5.mts`.

---

## 37. Contra-análise com o ChatGPT, passo a passo (22/12/2026)

Botão **🤖 Contra-análise com o ChatGPT**, na coluna de ações. Use com o checklist respondido e **antes** de gerar o
documento. Você usa o seu ChatGPT, no site; o URBIS diz o que fazer em cada passo.

A tela mostra uma instrução por vez, no quadro **Agora faça isto**. As etapas só abrem em ordem.

1. **Preparar.** Quatro passos: escolher a pasta; conferir os arquivos marcados; digitar os dados da matrícula; dizer que
   nomes cobrir. Matrícula, CNH, contrato social, procuração e parecidos ficam 🔒 e não vão. O kit só é montado se o MAC
   estiver gravado. Depois você passa **folha por folha**: arraste o mouse para cobrir dado pessoal, ou tire a folha.
   Pode fechar e voltar: o URBIS continua na folha em que parou, com as tarjas. O nome do autor e do responsável técnico
   aparece de propósito. No fim, baixe o kit.
2. **Abrir o ChatGPT.** Três passos: desligar "Melhorar o modelo para todos"; abrir conversa nova fora de Projeto; anexar
   só o kit.
3. **Perguntar.** Copie a primeira pergunta, cole no ChatGPT, envie e copie a resposta dele. De volta ao URBIS, aperte
   **Copiei a resposta: conferir e seguir**. Ele lê o que você copiou, confere, avança e já deixa a próxima pergunta
   copiada. Se a resposta vier cortada ou faltar item, o pedido de correção já fica copiado. Se o navegador não deixar ler
   o que você copiou, aparece uma caixa para colar. No Chrome e no Edge, **📌 Deixar as instruções por cima do ChatGPT**
   abre uma janelinha que fica à frente. A primeira rodada prova quais folhas ele viu; se faltar alguma, use as imagens
   soltas. Depois vêm: filtros, itens tirados sem filtro, exigências, itens sem resposta, ficha do LIP e conformes. A
   pergunta não diz o que você pretende cobrar; o seu texto vai como "afirmação a conferir".
4. **Decidir.** O quadro diz a ordem: tira-teima, divergências uma por vez, listas e, por fim, pedir que ele **olhe de novo**
   o que não conseguiu verificar (uma vez por item).

**O que vale como prova.** ✔ verde só quando o trecho citado está na folha, na ordem, e diz alguma coisa ("área total
410,13"). Só "25", "sim" ou palavras soltas aparecem como ⚠ e pedem que você confira. "Vi no desenho" conta como
**só pela palavra dele**. Concordância com trecho que não existe fica em lista à parte e não vale.

**Tira-teima.** Conversa nova, com o kit anexado de novo. Vale para itens, filtros e ficha. Só conta como confirmado se ele
devolver o código desenhado na folha que citou.

**Limites.** Trecho encontrado prova que o texto existe, não que a conclusão está certa: a decisão é sua. Nada é
marcado sozinho. Filtro ou valor de ficha apontado como errado só avisa; você corrige no MAC ou no LIP. Análise com
despacho ou parecer emitido abre só para consulta. Os filtros e valores que você já olhou saem da lista em "Já vi,
tirar da lista". O kit e as respostas ficam 7 dias neste computador e saem ao deslogar pelo LIP ou pelo MAC, ou
em "Encerrar e apagar". Apague também a conversa no ChatGPT.

**Folha que é imagem.** Na revisão, um aviso amarelo marca as folhas que são imagem (escaneadas, prints, fotos): nelas o
URBIS não lê nem cobre nada, e só a sua tarja protege. A tarja vale também nas ampliações. O rodapé do SEI e a assinatura digital não
contam como texto. Na decisão, trecho citado dessas folhas aparece como "só você consegue conferir".

**Arquivos.** Além de PDF, aceita imagem PNG ou JPG, como o print do Atendimento. Certidão sem outro nome (por exemplo
`CERTIDAO 4167740.pdf`) é tratada como matrícula e fica 🔒. Outra certidão entra desmarcada, com aviso para abrir antes.

**O que não foi.** O kit pronto e o resumo listam os arquivos da pasta que ficaram de fora e as folhas que você tirou.
Arquivo que não é PDF, PNG nem JPG não pode ir, e o URBIS avisa quais são.

**O que está faltando.** O URBIS avisa quando não estão marcados documentos que a ficha pede: Atendimento, Uso do Solo,
ART ou RRT e, conforme o caso, certidão de corredor, COMAER e CHEADV. É só aviso: pode seguir sem eles. Mostra também
os campos do LIP com **X** (pendência sua) ou NP, que não são perguntados ao ChatGPT.

**Gravação.** Ao aceitar uma mudança, ela só conta como aceita quando o servidor confirma. Se não confirmar, aparece um
aviso vermelho com o item e o botão **Gravar de novo**. Não gere o documento antes de ele sumir.

**⬇️ Baixar o resumo.** Salva no seu computador um texto com as folhas vistas, cada divergência, a prova e a sua
decisão. Baixe antes de "Encerrar e apagar". CPF, contatos e os nomes que você listou saem cobertos.

## Histórico de versões

| Versão | Data | Mudança |
|---|---|---|
| 1.93 | 2027-01-02 | Seção 8.3: impressão do laudo ajustada à largura da folha (quebra de página). Conferido contra o LIP (`MANUAL_SLOT5_LIP.md` v1.92) |
| 1.92 | 2026-12-29 | Correção: na primeira abertura o checklist podia criar DUAS análises (filtros automáticos e largura de via gravando ao mesmo tempo), e o despacho saía como Reanálise 1. Agora as duas gravações usam a mesma análise. LIP conferido: sem mudança |
| 1.91 | 2026-12-29 | Seção 8.3: laudo com área da taxa em atividade econômica, vagas exigidas pelo LIP/tabela (não mais ÷ 45) e ruas do próprio processo no quadro de recuos. Conferido contra o LIP (`MANUAL_SLOT5_LIP.md` v1.90) |
| 1.90 | 2026-12-29 | Nenhuma mudança na tela do MAC. No LIP, "Volume confere com o projeto?" passa a comparar as ARTs de projeto e de execução da caixa, e pode dar NÃO onde antes dava SIM (`MANUAL_SLOT5_LIP.md` seção 34) |
| 1.89 | 2026-12-29 | Nenhuma mudança no MAC. O LIP ganhou CNAE 1 a 10 na aba USO DO SOLO (`MANUAL_SLOT5_LIP.md` seção 35); o EIT/EIV e o Laudo continuam usando o campo CNAE da aba OUTROS |
| 1.88 | 2026-12-29 | Seções 3 e 31: o pop-up passa a perguntar "Enviou no ATENDIMENTO?" (o Slot 5 não usa SEI). Só o texto mudou. Conferido contra o LIP da mesma data (seção 31) |
| 1.87 | 2026-12-23 | Seção 3.7: marcar pelo celular (marca e observação do item, cada toque grava, Face ID de 15 min, sem gravar por cima) e, no computador, ícone 📱, "Ver o que veio do celular" e Desfazer. Conferido contra o LIP: a ficha não muda |
| 1.86 | 2026-12-23 | Seção 37 (contra-análise): uma instrução por vez; um clique por rodada; kit e tarjas guardados no computador; verde só para trecho que prova algo; tira-teima com prova própria; segunda chance para o que ele não viu; kit só com o MAC gravado; tempo medido. Conferido contra o LIP |
| 1.85 | 2026-12-23 | Seção 3.7: o celular passa a mostrar, só para ver, a fila de processos liberados e os itens da análise com marca e observação. Conferido contra o LIP: a ficha não mudou; do LIP, o celular mostra só a área total e a contagem de pendências |
| 1.84 | 2026-12-23 | Seção 3.7 (nova): botão "Liberar para análise no celular", selo na Pilha e quando a liberação acaba. Conferido contra o LIP: a ficha não mudou; só exige o LIP salvo para liberar |
| 1.83 | 2026-12-23 | Seção 37 (contra-análise): revisão obrigatória folha a folha com tarja à mão; concordância sem prova separada; pergunta neutra; filtros e não se aplica antes das exigências; lista do que não foi ao ChatGPT; ampliação citada na prova. Conferido contra o LIP |
| 1.82 | 2026-12-22 | Seção 37 (contra-análise): aviso de imagem folha por folha, sem se enganar com rodapé do SEI ou assinatura digital; certidão sem nome bloqueada como matrícula; aceita PNG e JPG; aviso de documento que a ficha pede; X e NP listados; aceite só conta com gravação confirmada; "Já vi"; resumo para baixar. Conferido contra o LIP: a ficha não mudou |
| 1.81 | 2026-12-22 | Seção 3.4: filtro com campo vazio fica sem dado; X do LIP marca Não Conforme na análise aberta. Seção 8.1: aviso de número não registrado com padrão aplicado e data no horário de Goiânia. Conferido contra o LIP (seção 18) |
| 1.80 | 2026-12-22 | Seção 3.4: EIT/EIV avaliam todos os CNAEs, não só o primeiro. Seção 8.1: despacho só sai com a gravação confirmada no servidor. Conferido contra o LIP (seção 18): as vias não somem mais ao salvar a ficha |
| 1.79 | 2026-12-22 | Nenhuma mudança no MAC — conferido contra o LIP da mesma data (seção 34): ART/RRT da caixa separada em projeto e execução. Laudo e filtros seguem usando os campos antigos |
| 1.78 | 2026-12-22 | Seção 3: avisos dos filtros e "Enviou no SEI?" no máximo uma vez a cada 15 minutos por processo; o do SEI sempre aparece após emitir e só vem 10 s depois de fechar o dos filtros |
| 1.77 | 2026-12-22 | Seção 37: contra-análise guiada com o ChatGPT (kit com tarjas, rodadas conferidas, tira-teima). Os botões antigos de contra-conferência continuam. Seção 3.6: largura da calçada no item da calçada (recebia a da rua) e trava de emissão até verificar vias e calçadas no Cadastro Imobiliário |
| 1.76 | 2026-12-22 | Seção 36: comercial com 2+ pavimentos e só uma forma de subir vai direto para Não Conforme; filtro "Sem rampa" deixa de retirar 7 itens que valem sem rampa |
| 1.75 | 2026-12-22 | Seção 8.1: Controle de Etapas cita o nº do despacho das análises anteriores; linha "Obs. Ao analista" não é mais impressa |
| 1.74 | 2026-12-22 | Seção 3.4: títulos de grupo, itens do checklist, filtro e modelo Word do despacho citam a IN 2/2025 no lugar da IN 8/2023 |
| 1.73 | 2026-12-22 | Seção 3.4: carga e descarga pelas normas vigentes (IN 2/2025 e IN Conjunta 3/2026); conta por inciso do art. 16 da Lei 10.845, campo de área administrativa e fim do piso de 25 m² |
| 1.72 | 2026-12-22 | Seção 8: botão "Prévia do Despacho", sem consumir número e sem registrar nada |
| 1.71 | 2026-12-22 | Seção 3: aviso central "Agora devemos configurar os filtros" a cada chegada ao MAC, com botão obrigatório para fechar |
| 1.70 | 2026-12-22 | Seção 35: ordem das subpastas igual à do LIP, compactados, custo registrado e sugestão da leitura única |
| 1.69 | 2026-12-22 | Seção 14.11.1: tela desatualizada não apaga mais marcações/observações; releitura do banco no LER PASTA, na troca de análise e no conflito offline corrigida |
| 1.68 | 2026-12-17 | Seção 34: conferido que o leitor de PDF passou a usar worker local (Fase S); MAC sem mudança |
| 1.67 | 2026-12-17 | Seção 34: conferido que legenda de foto, registro de evento e coordenadas passaram a exigir login (Fase S, grupo 4) |
| 1.66 | 2026-12-17 | Seção 34: conferido que o importar LIP do Slot 5 passou a exigir login (Fase S, grupo 3); MAC sem mudança |
| 1.65 | 2026-12-17 | Seção 34: sem mudança no MAC; conferido que a leitura do LIP do Slot 5 passou a exigir login (Fase S) |
| 1.64 | 2026-11-24 | Seção 33: a janela do ⏭️ tem prazo de 1 minuto (sem salvar, desfaz o pulo); rótulos "nº do despacho ou parecer" e "data de emissão". LIP conferido: sem mudança |
| 1.63 | 2026-11-24 | Seção 33: pular análise exige nº do despacho/parecer e data (janela), mostrados nos despachos e no indeferimento; ⏭️ só aparece com o cursor sobre a análise. LIP conferido: sem mudança |
| 1.62 | 2026-11-24 | Seção 33 (vale também para análise preenchida): botão ⏭️ Pular análise (liga/desliga no MAC, fixo ao sair; libera a próxima; numeração do servidor respeita a pulada). Mesmo botão nos Slots 1-4. LIP conferido: sem mudança |
| 1.61 | 2026-11-21 | Seção 32: URBIS OFFLINE no checklist — marcações guardadas na fila local, abertura pela cópia, selo e conflito por item |
| 1.60 | 2026-11-21 | Sem mudança no MAC. Conferido: o URBIS OFFLINE Etapa 1 entrou só na ficha do LIP (seção 32 do `MANUAL_SLOT5_LIP.md`); o checklist do MAC ainda NÃO usa a fila local e continua exigindo servidor para salvar |
| 1.59 | 2026-11-18 | Seção 3.1: botão **🧹 Limpar Todas as Abas** ao lado do "Limpar Aba" — limpa as marcações de todos os grupos, com confirmação; observações ficam. Mesmo botão nos Slots 1-4. LIP conferido (`MANUAL_SLOT5_LIP.md` v1.58). |
| 1.58 | 2026-11-18 | Despacho interno do Slot 5 passa a gravar a tag "Com despacho interno" no card da Pilha (com a análise aberta) e a mandar o número da análise ao MRP — igual aos Slots 1-4 (seção 8). Aviso grande do URBI dispensado volta ao reentrar no MAC. O Slot 5 continua gravando a análise ao entrar (filtros automáticos), de propósito. LIP conferido (`MANUAL_SLOT5_LIP.md` v1.57). |
| 1.57 | 2026-11-18 | LER PASTA (IA) ganhou o botão vermelho **⏹ Parar leitura**, na barra de progresso (igual ao do LIP): cancela a chamada em voo e nada é aplicado nos itens. Mesmo botão nos MACs dos Slots 1-4. LIP conferido (`MANUAL_SLOT5_LIP.md` v1.56). |
| 1.56 | 2026-11-17 | Seção 8.5: emitir despacho baixa também o Excel do LIP (5 slots). LIP conferido (`MANUAL_SLOT5_LIP.md` v1.55). |
| 1.55 | 2026-11-13 | Seção 31: pop-up "Enviou no SEI?" após emitir despacho/parecer; registra dia e hora. LIP ajustado (`MANUAL_SLOT5_LIP.md` v1.54). |
| 1.54 | 2026-11-05 | Conferido: o MAC não mudou. Do lado do LIP (`MANUAL_SLOT5_LIP.md` v1.53, seção 30.1), o S1 passou a recusar processo de outro slot antes de gastar a IA. |
| 1.53 | 2026-11-05 | Conferido: o MAC não mudou. Do lado do LIP (`MANUAL_SLOT5_LIP.md` v1.52, seção 30), entrou o botão "⏹ Parar leitura" no LER PASTA/LER PROCESSO. |
| 1.52 | 2026-11-05 | Conferido: o MAC não mudou. Do lado do LIP (`MANUAL_SLOT5_LIP.md` v1.51), o botão do painel de coordenadas passou de "Ver no Google Maps" para "Ver no Google Earth". |
| 1.51 | 2026-10-23 | Seção 3.1.1: o MAC abre já na análise seguinte quando a última foi emitida, não é indeferida/arquivada e há vaga no limite (igual nos Slots 1, 2, 3 e 4) |
| 1.50 | 2026-10-19 | Seção 8.8: quantidade de análises configurável por slot no admin (1 a 10, coluna "Análises" na tabela de Assuntos de /admin/configuracoes); a penúltima (aviso) é a N-1 e a última a N; rota de criar análise respeita o limite. Limite da tabela de 5 etapas registrado. Lado LIP: `MANUAL_SLOT5_LIP.md` v1.49. |
| 1.49 | 2026-10-19 | Seção 3 (caixa no topo): novo botão **← Pilha de Processo**, depois de 🚪 Sair (igual ao do LIP), leva direto à Pilha de Processos (`/processos`), salvando a análise antes de sair. Mesmo botão nos MACs dos Slots 1 a 4. Lado LIP: `MANUAL_SLOT5_LIP.md` v1.48. |
| 1.48 | 2026-10-16 | Seção 3 (caixa no topo), 4.3 e 8.2: com o LIP do Slot 5 virando programa próprio, os botões de voltar ao LIP abrem `/lip-aprovacao-projeto/<id>`, a legenda de foto usa a rota do Slot 5, a outorga roda na rota de salvar própria e o despacho interno do LIP sai só pela rota do Slot 5. Lado LIP: `MANUAL_SLOT5_LIP.md` v1.47. |
| 1.47 | 2026-10-15 | Seção 8.3: reemissão do Laudo — botão "Reemitir" com confirmação quando já há tag `laudo`; MRP do laudo deixa de duplicar na reemissão. Lado LIP: `MANUAL_SLOT5_LIP.md` v1.46. |
| 1.46 | 2026-10-02 | Seção 3.4.1: o botão de classificar item em filtro passa a usar o ícone de funil do filtro do Excel (antes 🏷️), a pedido do Fábio. Lado LIP: `MANUAL_SLOT5_LIP.md` v1.45. |
| 1.45 | 2026-10-02 | Tela do MAC: o contador "N/M respondidos" dentro de cada ÍTEM (aba) passa a letra maior, vermelha e em negrito (pedido do Fábio). Lado LIP: `MANUAL_SLOT5_LIP.md` v1.44. |
| 1.44 | 2026-10-02 | Seção 3.4.1: botão 🏷️ por item (só Administrador) para classificar o item em um filtro ou em nenhum; vence a regra automática; tabela `mac_slot5_item_filtro` (migration pendente de aplicar). Lado LIP: `MANUAL_SLOT5_LIP.md` v1.43. |
| 1.42 | 2026-10-02 | Painel de números do MAC: botão "Marcados pelo LIP" ao lado de "Marcados por você". Lado LIP: `MANUAL_SLOT5_LIP.md` v1.41. |
| 1.41 | 2026-10-02 | Seção 8.3: lista de motivos do indeferimento definida pelo Fábio (180 dias parado, desistência, cinco análises concluídas). Lado LIP: `MANUAL_SLOT5_LIP.md` v1.40. |
| 1.40 | 2026-10-02 | Seção 8.3: **Indeferimento do Slot 5 construído** (rota e gerador próprios, tela idêntica à do Slot 1, número de parecer da série única só depois do documento, satélites MAP/MRP/MDP/tag/conclusão). Motivos: 180 dias, desistência, cinco análises. Lado LIP: `MANUAL_SLOT5_LIP.md` v1.39. |
| 1.39 | 2026-10-02 | Seção 8.3: a emissão do laudo passa a gravar no MDP (satélite que faltava). Lado LIP: `MANUAL_SLOT5_LIP.md` v1.38. |
| 1.38 | 2026-10-02 | Seção 8.3: a emissão do laudo grava `atendeAcessibilidade` = SIM no LIP (campo único, função `lip_gravar_campo`; migration pendente de aplicar). Lado LIP: `MANUAL_SLOT5_LIP.md` v1.37. |
| 1.37 | 2026-10-02 | Seção 8.3: botão "Laudo TESTE" removido; "Atende acessibilidade" do laudo sai sempre SIM. Lado LIP: `MANUAL_SLOT5_LIP.md` v1.36. |
| 1.36 | 2026-10-02 | Seção 8.3: a faixa vermelha "PENDENCIA: VER PREENCHIMENTO DO LAUDO" (B1) deixa de sair no laudo; as pendências ficam só na tela (X-Avisos). Lado LIP: `MANUAL_SLOT5_LIP.md` v1.35. |
| 1.35 | 2026-10-02 | Seção 8.3: estética do template do laudo igualada ao laudo feito à mão (paleta de cores e comentário vazio em D6). Lado LIP: `MANUAL_SLOT5_LIP.md` v1.34. |
| 1.34 | 2026-10-02 | Seção 8.3: botão provisório "Laudo TESTE" (modo `teste` da rota do laudo), que não registra em LIP/MAC/MRP/MAP/Pilha. Lado LIP: `MANUAL_SLOT5_LIP.md` v1.33. |
| 1.33 | 2026-10-01 | Conferido: o LIP passou a propor o veredito de "dimensões do lote × certidão" (ver `MANUAL_SLOT5_LIP.md` v1.32, seção 29). Nenhuma mudança na tela do MAC. |
| 1.32 | 2026-10-01 | Conferido: a leitura da pasta (LIP) passou a ler pranchas giradas e mais campos do carimbo (ver `MANUAL_SLOT5_LIP.md` v1.31); conferências do MAC que dependem de área, volume da caixa e índice paisagístico deixam de cair em "sem dado" nesses processos. Nenhuma mudança na tela do MAC. |
| 1.31 | 2026-09-30 | Seção 8.8: despacho da 4ª análise leva o aviso "*OBS: penúltimo despacho…". Lado LIP conferido: `MANUAL_SLOT5_LIP.md` v1.30 (sem mudança na tela do LIP). |
| 1.30 | 2026-09-30 | Seção 8.7: a barra de pendências do LIP deixa de listar `pag` no Slot 5. Lado LIP conferido: `MANUAL_SLOT5_LIP.md` v1.29. |
| 1.29 | 2026-09-25 | Seção 8.6: gerar o Laudo do Slot 5 marca o LIP como finalizado. Lado LIP conferido: `MANUAL_SLOT5_LIP.md` v1.28. |
| 1.28 | 2026-09-25 | Seção 8.5: ao emitir o Despacho ao Interessado, a tela baixa também o Excel do MAC da análise aberta (regra do Slot 1 copiada). Lado LIP conferido no mesmo dia: botão Finalizar LIP agora vale no Slot 5 (`MANUAL_SLOT5_LIP.md` v1.27). |
| 1.27 | 2026-09-24 | Seção 8.3: **Laudo do Slot 5 construído** — `POST /api/mac/slot-05/laudo`, `.xlsx` a partir do LIP (Painel V39 → LIP, fórmulas do `Laudo5` reescritas em `lib/mac-motor/slot5/laudoSlot5.ts`), botão "📑 Gerar Laudo (Excel)" na tela, satélites MRP/MAP/tag `laudo`, sem número de faixa. Molde em `public/templates/laudo_slot5.xlsx`; comparador `scripts/comparar_laudo_slot5.mts` (50724: 670 células iguais, ~34 divergentes por LIP desatualizado). PDF e Indeferimento seguem pendentes. |
| 1.26 | 2026-09-22 | Seção 14.18: `garantirAnalise` ganhou `{ forcarNova: true }` — `iniciarNovaAnalise` cria a linha da análise no banco já ao iniciar (não só no 1º item marcado), corrigindo um bug real em que a checagem `?? ` de "já tem análise" caía pro state antigo da mesma closure e nunca chamava o servidor. `lerPastaIA()` passou a reler `/api/mac/slot-05/analise` antes de mesclar o resultado, mesmo padrão que `selecionarAnalise` já usava — sem isso, uma correção feita fora da aba aberta (outra aba, ou direto no banco) era desfeita em silêncio pelo autosave. Primeira verificação ao vivo em produção do fluxo de análises 1-5 do Slot 5 (processo 50724), inclusive uma armadilha de workflow (copiar a análise anterior + LER PASTA na sequência quase não reavalia nada, por desenho) |
| 1.25 | 2026-09-08 | Seção 8.2: reemissão do Despacho Interno dentro de 15 min da emissão original — mesmo botão, mesma tela (`analise-aprovacao-projeto/[codigo]/page.tsx`, `abrirModalDI`/`gerarDespachoInterno`), checando `mdp_registros.criado_em` via `GET /api/mdp` antes de decidir entre reaproveitar o número ou pedir um novo. Não comita numeração na reemissão. `POST /api/mac/slot-05/despacho-interno` passou a fazer upsert no MDP por `(processo_codigo, tipo, numero)` em vez de insert cego, evitando linha duplicada. Mesma mudança feita em paralelo nos Slots 1 e 2 (rota compartilhada `/api/despacho-interno`) e na tela do LIP (`ProcessoClient.tsx`) — pedido explícito do Fábio, urgente, para reemitir o processo 24.5.000024350-0 (Slot 1) dentro da janela |
| 1.24 | 2026-09-06 | Nenhuma mudança no motor/checklist do MAC — conferido contra o LIP da mesma data (`MANUAL_SLOT5_LIP.md` v1.23): painel novo **Organizador de Documentos** (lado LIP, `components/aprovacaoProjeto/OrganizadorSlot5.tsx`), só leitura sobre o MHD, sem fatiamento. A única peça que mora sob `/api/mac/slot-05/` é a rota nova `organizador-evento` — só grava 1 evento de auditoria (`mhd_eventos`) por abertura do painel, não toca `analises_mac`, checklist, nem a tela `app/analise-aprovacao-projeto/[codigo]/page.tsx` (o "LER PASTA (IA)" do MAC continua igual) |
| 1.23 | 2026-09-05 | Nenhuma mudança no MAC — conferido contra o LIP da mesma data (`MANUAL_SLOT5_LIP.md` v1.22): `lib/visao/quadroAreas.ts` (lado LIP) ganhou `DOMINIO_SEMANTICO_POR_CHAVE`, ligando a receita ao catálogo semântico novo `lib/urbi/catalogoSemantico.ts` (Fase AA, transversal aos 3 slots). `comparadorQuadroCarimbo.ts` (motor MAC) intocado |
| 1.22 | 2026-09-04 | Nenhuma mudança no MAC — conferido contra o LIP da mesma data (`MANUAL_SLOT5_LIP.md` v1.21): a receita `prancha.quadro_areas_completo` entrou em `RECEITAS` (lado LIP, `lib/visao/receitas.ts`), ainda com `ativa: false`. `comparadorQuadroCarimbo.ts` (motor MAC, seção 4) continua separado de `lib/visao/quadroAreasComparacao.ts` (lado LIP) — esta rodada não uniu os dois |
| 1.21 | 2026-09-03 | Seção 4.5: arquétipo 4 do motor piloto — `lib/mac-motor/slot5/experimental/carimboMetadados.ts`, biblioteca isolada e experimental (autorização explícita do Fábio), extrai metadado não pessoal do carimbo (número de projeto/prancha, escala, data, título) e compara consistência entre páginas. Sem `mac_item_id`, não gravado, não wired a nenhuma tela nem rota, nenhum arquivo existente alterado. `alturaDaEdificacao` cogitada e descartada por ambiguidade de qual cota extrair. Extração ainda não validada contra Gemini/documento real — só a lógica determinística tem teste |
| 1.20 | 2026-09-02 | Nenhuma mudança na tela nem nas rotas do MAC. Registrado por conferência: o `mac_historico` (10.320 linhas) passou a ser **lido** por views novas do BDI — `vw_bdi_retrabalho` (trocas de status por processo), `vw_bdi_exigencias_por_contexto` (o que mais reprova por assunto, bairro e faixa de área) e `vw_bdi_desempenho_referencia` (qual referência legal mais reprova). O dado sempre esteve lá; ninguém colhia. Duas correções de leitura que valem para quem for consultar essas tabelas: `tipo_processo` foi gravado em duas grafias (`regularizacao` e `REGULARIZACAO`) e precisa de `lower()`, e as áreas vêm com vírgula decimal ("375,00"), então cast direto para numeric estoura a consulta. O Vigia do processo consome essas views na tela do LIP — ver `MANUAL_SLOT5_LIP.md` v1.19. Migration `2026_09_02_bdi_views_vivas.sql`, aplicada; nenhuma alteração em `analises_mac`, `mac_resultados_item` ou no checklist |
| 1.19 | 2026-08-27 | Seção 8: revisão da 1.18 — o Fábio corrigiu o desenho inicial. CRUD de Padrões de Despacho sai do modal de emissão (removido o link "📋 Padrões" de dentro dele) e passa a viver só em `/admin/despacho-padroes`, alcançado por um botão dentro de Configurações (`/admin/configuracoes`), com seletor em cascata Slot→Módulo→Tipo pra funcionar como destino direto do ADMIN. Dentro do modal de emissão só resta "usar" um padrão já criado. Criação/edição/exclusão de padrão agora dispara evento de auditoria no satélite MAP (`registrar()`, novas ações `PADRAO_DESPACHO_CRIADO/EDITADO/EXCLUIDO` em `lib/auditoria-tipos.ts`) |
| 1.18 | 2026-08-27 | Seção 8: "Padrões de Despacho" — textos reutilizáveis para Despacho Interno e Despacho ao Interessado, isolados por (módulo LIP\|MAC × slot × interno\|externo), tabela nova `despacho_padroes`. No despacho ao interessado, escolher um padrão substitui inteiramente as exigências do checklist no documento (`paragrafoSimples()` em vez de `montarExigencias()`); no despacho interno é só preenchimento de formulário, texto continua editável. Corrigida também a descrição da seção 8.2, que estava desatualizada (dizia reusar `/api/despacho-interno`; a rota própria do Slot 5 já existia antes desta mudança) |
| 1.17 | 2026-08-26 | Seção 14.17: `liberada` (botão Análise N) passa a checar despacho/parecer emitido na análise anterior (`numero_despacho`/`numero_parecer`), não a mera existência da linha — achado ao vivo: clique errado criou Análise 3 em branco sem a 2 sequer respondida. Reproduzido nos três slots (1, 2 e 5), com defesa em profundidade em `selecionarOuCriarAnalise` |
| 1.16 | 2026-08-26 | Seção 14.16: análise nova nasce em branco (herda só os `nao_aplica`) + botão 📄 de copiar a anterior a partir da 2ª, nos três slots; `selecionarAnalise` relê do servidor; índice único `analises_mac_unica_por_numero` em produção impede "análise fantasma" (duas linhas com o mesmo número). Bolinha laranja de aba incompleta ficou fora do Slot 5, por decisão do Fábio. Slot 5 não verificado visualmente (exige sessão) |
| 1.15 | 2026-08-26 | Seções 14.13-14.15: 6 filtros de térreo/vagas + 2 campos internos (`ehTerreo`, `temVagasExigidas`); título de grupo do despacho ganhou `keepNext` (item partindo entre páginas); filtro `S/ EIT E EIV` desativado por duplicar os botões da tela, 5 itens órfãos cobertos por `idsExtras` |
| 1.14 | 2026-08-26 | Seção 14.12: 4 filtros de aplicabilidade revisados — NÃO É LOTE DE ESQUINA (novo, automático por `esquina=NÃO`), S/ CORREDOR virou automático (ÍTEM 16 inteiro), SEM UTILIZAÇÃO DO RECUO FRONTAL (novo, manual) e S/ ONEROSA ampliado de 2 para 21 itens. Só configuração de banco, sem deploy |
| 1.13 | 2026-08-26 | Seção 14.11: qualquer clique na tela descarrega o salvamento pendente (observação geral e por item), fechando a janela de perder texto ao fechar a aba dentro do 1,5s; sem nada pendente o clique não dispara requisição |
| 1.12 | 2026-08-26 | Nenhuma mudança no MAC — conferido contra o LIP da mesma data (seção 6.5 do `MANUAL_SLOT5_LIP.md`): o painel da busca de coordenadas passou a abrir sempre no Slot 5. É tela do LIP, não toca em item de checklist, filtro nem documento emitido |
| 1.11 | 2026-08-26 | Nenhuma mudança no MAC — conferido contra o LIP da mesma data (seção 17 do `MANUAL_SLOT5_LIP.md`): cadeia de vagas (AOA, total exigido, PCD/idoso) calculada no LIP, nenhum item do checklist nem filtro tocado |
| 1.10 | 2026-08-26 | Seção 4.4: caixa de recarga passa a ler `areaImpermeabilizada` do LIP direto, em vez de recalcular terreno−permeável por conta própria dentro do motor — achado ao vivo no 48533, `REGRA_VERSAO_CAIXA_RECARGA` 4→5 |
| 1.9 | 2026-08-26 | Seção 14.10: laço LIP→MAC — 8 filtros novos (`LAÇO LIP:`) marcam item `nao_conforme` sozinho a partir do cruzamento declarado×entregue do LIP; tabela completa de campo→item e do que ficou de fora de propósito |
| 1.8 | 2026-08-26 | Sem mudança de comportamento no MAC — o campo `licencaPrevia` foi removido do LIP (ver seção 14 do `MANUAL_SLOT5_LIP.md`) e o único ponto tocado no MAC foi o texto do prompt P3 (`promptP3.ts`), que citava o campo como referência descritiva ao apoiar o ITEM 1; nenhum item do checklist nem filtro dependia dele |
| 1.7 | 2026-08-26 | Seção 3.5 e 14.9: unidade territorial do LIP volta a valer como preenchimento automático do filtro do MAC (como último fallback, atrás da análise salva e do navegador) — segunda reversão dessa regra, achado ao vivo no 48533 |
| 1.6 | 2026-08-26 | Nenhuma mudança no MAC — conferido contra o LIP da mesma data, que reordenou os campos da aba INÍCIO (Interessado, Projeto Nº, Ordem de Serviço Nº, Data Pagto. Taxa inicial pro topo; ver seção 13 do `MANUAL_SLOT5_LIP.md`). Reordenação de campo não muda leitura nem checklist |
| 1.0 | 2026-08-25 | Primeira versão do manual, consolidando toda a memória de sessão acumulada sobre o MAC do Slot 5 (motor, reconciliação, tela, documentos, backlog) e conferência ao vivo de contagens contra o banco |
| 1.1 | 2026-08-25 | Auditoria geral do Slot 5 (seção 14): gravação encadeada, escopo por análise, filtro recusado que não volta, observação que se salva sozinha, painel de EIT/EIV/carga, retry do Gemini, trilha de desmarcação, ordem dos grupos no despacho |
| 1.2 | 2026-08-25 | Regra suprema dos manuais versionados incorporada ao manual e ao `CLAUDE.md` do repositório |
| 1.5 | 2026-08-26 | Seção 14.7: três anéis no monitor (marcado · filtros · do LIP) e "Limpar MAC" zerando tudo por exclusão lógica, com a numeração ignorando as análises excluídas |
| 1.4 | 2026-08-26 | Seção 14.6: monitor com dois anéis lado a lado, no padrão do LIP. Conferido contra o motor de cruzamento do LIP da mesma noite (seção 12 do `MANUAL_SLOT5_LIP.md`), que passa a produzir `divergenciasEntreDocumentos` e `declaradoMasNaoEntregue` — a matéria-prima do laço LIP→MAC, ainda não construído |
| 1.3 | 2026-08-26 | Seção 14.5: sigla da unidade territorial deixa de ser inventada quando o Uso do Solo escreve o nome por extenso, e CNAE de preenchimento (`000000008`) passa a valer "sem dado" em vez de dispensar EIT/EIV sozinho. Conferido contra os defeitos de leitura do LIP da mesma noite (seção 11 do `MANUAL_SLOT5_LIP.md`) |
