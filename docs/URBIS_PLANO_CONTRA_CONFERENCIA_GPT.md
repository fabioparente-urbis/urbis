# Plano: contra-conferência com o ChatGPT nos Slots 1, 2 e 5 (depois 3 e 4)

**Versão:** 0.7 · **Data:** 23/12/2026 · **Status:** APROVADO pelo Fábio em 22/12/2026, e etapas 1, 3, 4 e 5 escritas (Slot 5 no PR 117, Slot 2 no PR 118, Slot 1 no PR 119 com o botão desligado). Os três foram juntados à versão principal em 22/12/2026. Faltam os testes com processo real e com o ChatGPT de verdade.

**Pedido:** "CRIA UMA NOVA CONVERSA PRA FAZERMOS A CONTRA CONFERENCIA COM O CHAT GPT PRA TODOS OS SLOTS... VAI
SUBSTITUIR A QUE EXISTE HOJE..... ESTUDE UM PLANO PRO SLOT 1, 2 E 5.... AI A GENTE COPIA DO 1 PRO 3 E DO 2 PRO 4".

**Como ler.** ✅ = conferido no código em 22/12/2026. 📝 = está escrito em plano ou anotação anterior, não medi de novo.
❓ = suposição, precisa de teste. O banco de produção não foi consultado.

---

## 1. Resumo

1. Só o Slot 5 tem contra-conferência hoje, e tem **duas**: a antiga (copiar e colar) e a guiada, com o ChatGPT. ✅
2. A proposta é a guiada virar a única. A antiga sai depois que a guiada passar no teste do 48618.
3. A guiada **nunca foi usada com o ChatGPT de verdade**, só com respostas simuladas. 📝 (texto do PR 111) Por isso o
   primeiro passo é testar, não programar.
4. Nos Slots 1 e 2 o método serve, mas o **kit não pode ser copiado como está**: ele foi feito para prancha de
   projeto e erra com documento digitalizado do SEI (seção 4).
5. Ordem recomendada: **5 → 2 → 1 → 4 → 3**. O Slot 1 fica depois do 2 porque é o ganha-pão.
6. Continua sem custo de API: o analista usa o ChatGPT dele, no site.

---

## 2. O que será substituído

"A que existe hoje" pode ser lida de mais de um jeito. **Leitura adotada: os botões de copiar e colar do Slot 5**
("Gerar contra-conferência", "Regerar com o estado atual" e "Importar relatório da IA"). Confirmado com a aprovação do plano.

Não é a leitura automática do MAC (P3 e LER PASTA). Essa usa a chave paga da API do Google, continua igual e **não deve
ser cancelada**. O que pode ser cancelado é só a assinatura do aplicativo Gemini.

### O que muda ao retirar a antiga ✅

| | Antiga | Guiada |
|---|---|---|
| Dados pessoais | manda a ficha inteira, inclusive o nome do proprietário, e os PDFs originais | cobre CPF, e-mail, telefone e nomes listados; não manda matrícula nem documento pessoal |
| Prova de que a IA viu a folha | nenhuma | código desenhado em cada imagem |
| Item pulado | passa despercebido | o URBIS cobra |
| A IA sabe o que o MAC respondeu | sim | não: quem compara é o URBIS |
| Trecho citado | não é conferido | é procurado no PDF |

### O que se perde se nada for feito ✅

- **A lista de documentos necessários**, que muda conforme a ficha (corredor, COMAER, CHEADV). Vale levar para a guiada.
- **"Falta na pasta"**: a IA apontava documento ausente. Na guiada isso é proibido de propósito, porque ela recebe só
  parte do processo. Quem deve apontar é o URBIS.
- **O motivo que o sistema deu para cada item.** Não recomendo levar: influencia a resposta.

As marcas já aceitas pela antiga ficam gravadas nas análises. Nada se apaga.

### Cuidados na retirada ✅

- A guiada usa duas peças da antiga (a numeração dos itens e os tipos). Elas precisam mudar de arquivo antes.
- O teste `scripts/testar_fase10_visao_preparada.mts` abre o arquivo antigo e quebra se ele sumir. Ajustar junto.
- Saem: `lib/mac-motor/slot5/contraConferencia.ts`, `app/api/mac/slot-05/contra-conferencia/route.ts` e os botões, o
  painel e as duas janelas na tela do MAC.

---

## 3. Slot 5: o que falta para a guiada ser a única

| # | O que falta | Por quê |
|---|---|---|
| 1 | **Teste real com o 48618** | Nunca foi feito. Não sei quantas imagens o ChatGPT aceita, nem se lê as cotas. ❓ |
| 2 | **Aviso de folha digitalizada, folha por folha** | Hoje a conta é a média do documento: uma folha digitalizada no meio de folhas com texto não gera aviso. ✅ |
| 3 | **Lista de documentos necessários** | Vem da antiga (seção 2). |
| 4 | **Só dizer "aceito" quando gravou mesmo** | Hoje, se o salvamento falhar, a divergência some da lista do mesmo jeito. ✅ O PR 114 faz o salvar responder se deu certo; dá para usar isso. |
| 5 | **Campos com X ou NP na ficha** | Hoje eles não são perguntados, e a tela não diz. ✅ X é pendência do Fábio: não perguntar, mas mostrar quantos ficaram de fora. |
| 6 | **"Já vi" em filtro e valor de ficha** | Essas divergências só avisam e ficam na lista para sempre. ✅ |
| 7 | **Resumo para guardar** | As respostas somem em 7 dias ou ao sair. Um arquivo baixado no computador dele resolve, sem gravar no servidor. |

**Exigência por preciosismo:** as mensagens já dizem que, se a correção não muda o resultado, é "conforme". ✅ Vale
acrescentar: não apontar diferença de grafia que dá para entender.

**Antes de mexer:** os PRs 114 e 115 precisam estar no `main`. Eles mudam a mesma tela, os filtros e os dois manuais.
Toda mudança aqui atualiza os **dois manuais** (MAC, seção 37, e LIP).

---

## 4. O que não serve para documento do SEI

Testei as funções reais do Slot 5 com nomes e rodapés no formato do SEI. ✅

| Problema | O que acontece hoje | Risco |
|---|---|---|
| **O rodapé do SEI engana o aviso de digitalizado** | O aviso só aparece com menos de 40 letras por folha. O rodapé que o SEI carimba já tem cerca de 50. Uma folha escaneada passa como se tivesse texto. | **Alto:** CPF, RG ou assinatura vai sem tarja e sem aviso |
| **O mesmo rodapé engana a prova** | Trecho verdadeiro de folha escaneada aparece como "não achei, desconfie". E citar só o rodapé conta como "trecho encontrado". | Alto: sinal trocado |
| **Matrícula com nome curto não é bloqueada** | `CERTIDAO 4167740.pdf`, o jeito que o Fábio nomeia, entra como "Outro documento" e pode ser marcada. | **Alto:** dados de donos antigos |
| **Prova do Aceite é bloqueada** | "Declaração de energização" cai na regra de "declaração" e fica trancada. | Alto no Slot 2: é a prova do marco |
| **Vistoria, laudo, embargo, uso** | Entram como "Outro documento", desmarcados. | Médio |
| **RG, filiação e nome de quem assina** | Só saem cobertos se o nome for digitado. RG não é coberto. | Médio |
| **Foto em JPG** | Só PDF é aceito. | Médio |
| **Regras da conversa** | Dizem "não é regularização, não aplique a LC 314/2018". | **Total:** é o contrário nos Slots 1 e 2 |

Essas falhas pesam menos no Slot 5, porque a pasta dele traz PDFs do interessado. Mas um documento baixado do SEI cai
no mesmo erro, então o conserto do aviso (item 2 da seção 3) vale lá também.

### O que serve e pode ser reproduzido

Código por imagem, rodadas curtas, recusa de resposta sem prova, pacote por processo, tira-teima em conversa nova e a
decisão item a item.

### O kit próprio para o SEI

- **Entrada:** os PDFs já separados, com o nome `TIPO SEI.pdf`. O Fatiador do URBIS já exporta assim. ✅ O PDF único do
  processo não vai: é grande demais e cheio de dado pessoal.
  - O Fatiador envia o PDF ao servidor do URBIS para separar as peças (não guarda). A contra-conferência não envia nada.
- **Digitalizado:** folha em que só existe o rodapé é tratada como escaneada, uma a uma.
- **Tarja à mão:** o analista arrasta um retângulo preto sobre a imagem, no próprio URBIS, e a folha é refeita. Sem
  isso, folha escaneada com dado pessoal só tem um caminho: não ir.
- **Prova com endereço do SEI:** a tela mostra "Vistoria, SEI 8898330, pág. 99", lido do rodapé, e não só "D3, folha 2".
- **Texto do rodapé não conta como prova.**

---

## 5. Slot 1: Regularização SEI

### Situação ✅
- Não existe contra-conferência. Confirmado por busca no sistema inteiro.
- O checklist tinha 60 itens em outubro e ganhou 2 em novembro. 📝 São cerca de 6 rodadas, contra umas 20 do Slot 5. ❓
- Defeito conhecido: leitura automática que veio "tudo verde" uma vez, sem causa achada. 📝 Por isso os itens
  **conformes** devem ser conferidos cedo, e não por último como no Slot 5.
- Não há filtros nem texto por item. A observação é **por aba** e sai no despacho.

### Documentos

| Documento | Vai? | Observação |
|---|---|---|
| Levantamento/projeto | Sim | mesmo tratamento de prancha do Slot 5 |
| Vistoria fiscal (a última) | Sim | cobrir quem recebeu o fiscal e contatos |
| Laudo técnico | Sim | cobrir proprietário |
| ART/RRT do levantamento e da caixa | Sim | cobrir contratante pessoa física; manter o profissional |
| Uso do Solo | Sim | |
| Imagem do Google Earth / ortofoto | Sim | é a prova do marco de 04/03/2022 |
| CHEADV, embargo | Se fizer diferença | texto com nomes |
| Fotos | Só se um item depender delas | rosto e placa de carro cobertos à mão |
| Matrícula | **Não** | o analista digita área e medidas |
| Procuração, CNH, contrato, requerimento, processo físico, busca | **Não** | dado pessoal |

### O que conferir
1. **Cruzamentos** (rodada nova, a mais valiosa):
   - área no projeto, laudo, ART e vistoria. A regra dele é igualdade exata, e a da fiscalização prevalece; ✅
   - estrutura concluída antes de 04/03/2022, segundo o fiscal;
   - finalidade escrita no carimbo;
   - até 7 pavimentos e 21 m;
   - responsável e número da ART iguais no carimbo e no documento.
   
   O ChatGPT só **lê e mostra onde**. Quem compara os números é o URBIS.
2. **Checklist:** exigências, conformes, em branco, não se aplica.
3. **Ficha do LIP**, sem nomes nem contatos.

**Caixa de recarga:** o corte de 250 m² é conta do sistema. O ChatGPT só diz se a caixa aparece e com que volume.

**Itens "Anexar X":** o ChatGPT não pode responder, porque não recebe o processo todo. Ficam com o analista, e a tela
mostra quantos foram.

### Rodadas
Enxergar → cruzamentos → exigências → conformes → em branco → não se aplica → ficha → tira-teima.

### Como volta ao MAC
- O analista aceita uma a uma. O aceite muda a marca do item, como se ele tivesse clicado.
- **Texto da exigência:** no Slot 1 sai o texto do próprio checklist. ✅ Não haverá caixa de texto por item. Se ele
  quiser completar, há um botão que leva à observação da aba, avisando que ela sai no despacho.
- **Onde fica a prova:** o Slot 1 só guarda de onde veio a marca como automático, IA ou manual. ✅ Não vou criar um tipo
  novo. A marca entra como manual e a justificativa vai para o registro de auditoria que já existe, sem dado pessoal.
- **Armadilha achada ✅:** o botão "Recusar todas IA" apaga item que tenha origem registrada e não esteja aceito. A
  contra-conferência precisa gravar a marca já como aceita, senão ela some depois.
- Análise com documento emitido abre só para consulta. No Slot 1 o **laudo** não grava número na análise; a prova de
  que saiu está na tag. ✅ A trava tem que olhar os dois.

---

## 6. Slot 2: Aceite SEI

### Situação ✅
- Não existe contra-conferência. Eram 57 itens em outubro, mais 2 em novembro. 📝
- A leitura automática já exige documento, SEI, página e trecho, e devolve em branco o que não prova. Mesmo assim, em
  05/11 o MAC "não encontrou nenhuma pendência" no 25.28.000001552-8. 📝 É onde um segundo olhar mais ajuda.

### O que é igual ao Slot 1
O kit do SEI, a volta ao MAC e as travas. O código é **próprio** do Slot 2.

### O que é diferente

| Tema | Regra do Aceite |
|---|---|
| Marco | existir antes de **19/10/1995** |
| Prova | Vistoria Fiscal **e** um destes: energização, IPTU antigo, averbação ou aerofoto de 1992. Primeiro a imagem |
| Uso do Solo | não é cobrado |
| Caixa de recarga | não é cobrada; se apresentada, tem que estar certa |
| ART/RRT | exigível **acima de 200 m²** |
| Fora do Aceite | Bombeiros, licença ambiental, esgoto, tudo de Habite-se |

**Contradição para resolver antes ✅:** o comentário e a regra de `lib/aceiteSeiDispensas.ts` ainda dizem que a ART
**nunca** é exigível (decisão de 17/09). O Fábio corrigiu isso em 18/09. A contra-conferência seguirá a de 18/09. O
arquivo é outro assunto e não será alterado por este plano.

### Documentos
Os do Slot 1, com estas mudanças:
- **Entram:** declaração de energização, talão de IPTU anterior a 1995 e aerofoto. Os dois primeiros têm nome e
  endereço de pessoa, e costumam ser escaneados. ❓ Dependem da tarja à mão.
- **Não entram:** Uso do Solo por padrão; averbação, que está na matrícula (o analista digita a data e a área averbada).

### O que conferir
- Área na prancha, ART e vistoria. No 25.28.000001552-8 a diferença é real: 1.410,13 × 1.416,70 m². 📝
- Data e tipo da comprovação, embargo ativo e as perguntas da vistoria, uma a uma.
- Depois, checklist e ficha, na mesma ordem do Slot 1. As áreas do Aceite têm nomes de campo próprios.

---

## 7. Código de cada slot e as cópias

Cada slot tem os seus quatro arquivos e o seu teste. Nada é importado de outro slot.

| Slot | Regras e kit | Tela | Rota (só leitura da ficha) |
|---|---|---|---|
| 5 | `lib/mac-motor/slot5/` (já existe) | `components/aprovacaoProjeto/` | `/api/mac/slot-05/contra-analise` |
| 2 | `lib/aceiteSei/contraAnalise/` | `components/aceiteSei/` | `/api/aceite-sei/mac/contra-analise` |
| 1 | `lib/regularizacaoSei/contraAnalise/` | `components/regularizacao/` | `/api/regularizacao-sei/mac/contra-analise` |
| 4 | `lib/aceitePed/contraAnalise/` | `components/aceitePed/` | `/api/aceite-ped/mac/contra-analise` |
| 3 | `lib/regularizacaoPed/contraAnalise/` | `components/regularizacaoPed/` | `/api/regularizacao-ped/mac/contra-analise` |

Cada rota exige login, confere se o analista pode ver o processo e só aceita o tipo exato do slot. O que fica guardado
no navegador também leva o nome do slot. Nenhuma tabela nova.

### Cópia 1→3 e 2→4

**Copia igual:** rodadas, prova, tira-teima, tarjas e a volta ao MAC.

**Precisa trocar ou conferir:**
- identificação do slot, por igualdade exata: `slot_03` e `slot_04`;
- rotas, nomes de arquivo e nome guardado no navegador;
- regras próprias, que já existem em `lib/regularizacaoPed/` e `lib/aceitePed/`;
- checklist: o do próprio slot, lido do banco. Os itens têm códigos diferentes;
- a tela do Slot 3 não tem o "desfazer" nem a prévia do despacho que o Slot 1 ganhou depois. ✅ O encaixe não é idêntico;
- **formato do PED**: ninguém sabe ainda como vêm o número, o rodapé e a página. ❓ O kit deve funcionar sem rodapé,
  mostrando "documento e folha".

**Recomendação:** copiar para o 3 e o 4 só quando houver um processo PED real para testar. Antes disso seria no escuro.

---

## 8. Etapas

Cada etapa é um PR pequeno, com teste, registro no OBS COD e linha de Mobile. Só começa a seguinte com o ok dele.

| Etapa | O que é | Prova de que funcionou |
|---|---|---|
| **0. Teste real no Slot 5** | O Fábio faz a rotina atual no 48618 com o ChatGPT dele. Nada é programado. | Placar contra o gabarito (abaixo) |
| **1. Ajustes do Slot 5** | Itens 2 a 7 da seção 3 e o que a etapa 0 mostrar | Teste automático com folha escaneada com rodapé, matrícula de nome curto e falha ao salvar; dois manuais |
| **2. Retirar a antiga** | Seção 2 | Tela sem os botões; análise antiga abre com as marcas intactas; testes passando; dois manuais |
| **3. Kit do SEI, no Slot 2** | Classificar, tratar escaneado, tarja à mão | Kit de um processo real aberto folha a folha: nenhum dado pessoal visível |
| **4. Rodadas e volta ao MAC, Slot 2** | Regras do Aceite, cruzamentos, decisão | Placar no 25.28.000001552-8 |
| **5. Slot 1** | Cópia adaptada, com autorização própria | Placar no 24.5.000028498-2; despacho de prévia igual antes e depois; "Recusar todas IA" não apaga o aceite |
| **6. Slot 4**, depois **7. Slot 3** | Cópias | Teste de isolamento entre slots e um processo PED real |

**Feito em 22/12/2026:** etapas 1, 3, 4 e 5, testadas só com dados inventados. A coluna "prova" continua em aberto nas três.
Para ver o do Slot 1, o Administrador abre o MAC com `contra=1` no endereço.

**Enquanto não for aprovado, o botão do Slot 1 fica desligado** para que publicar não mude a rotina dele.

### O placar
Para cada processo de teste, com duas passadas em conversas separadas:
1. folhas que ele provou ter visto;
2. **erros graves**: disse "conforme" onde o certo é "não conforme";
3. **alarmes falsos**: mandou cobrar o que está certo;
4. trechos que não existem no PDF;
5. itens que mudaram de resposta entre as duas passadas;
6. tempo gasto por ele.

Eu apresento os números; ele decide se adota. Não proponho nota de corte antes de ver o primeiro resultado.

**Preciso dele:** o gabarito do 48618 em arquivo (exportação do MAC conferido) e os PDFs dos processos de teste dos
Slots 1 e 2. A exportação tem dados do processo e fica fora do repositório.

---

## 9. Riscos

| Risco | Como tratar |
|---|---|
| Dado pessoal vai para o ChatGPT | matrícula e documentos pessoais trancados; tarja à mão; conferência obrigatória do kit; opção de treino desligada; apagar a conversa no fim |
| O ChatGPT não lê as folhas | os códigos denunciam; a folha não vista conta como não verificada |
| Ele inventa | trecho procurado no PDF; escaneado sempre pede o olho do analista |
| O kit fica grande demais ❓ | medir na etapa 0; plano B de imagens soltas já existe |
| Dá mais trabalho do que economiza | medir o tempo; poder parar no meio, com o mais importante primeiro |
| Quebrar o Slot 1 | último dos três, desligado até o ok, sem mexer em salvar, despacho ou numeração |
| Trocar um "aprova tudo" por outro | ele não vê a resposta do MAC; os conformes são conferidos cedo |
| Conflito com os PRs 114 e 115 | esperar entrarem no `main` |

**Aviso:** enviar documento de processo a um serviço externo, mesmo com tarja, pode depender de regra da Prefeitura. Não
sei se existe uma. Vale o Fábio confirmar.

---

## 10. Decisões do Fábio

| # | Pergunta | Recomendo |
|---|---|---|
| 1 | "A que existe hoje" são os botões de copiar e colar do Slot 5? | Sim, e só tirar depois que o 48618 passar |
| 2 | A ordem 5 → 2 → 1 → 4 → 3 serve? | Sim. O Slot 2 é onde o MAC mais falha e tem poucos processos; o Slot 1 recebe a versão já testada |
| 3 | Matrícula continua fora, digitando as medidas? | Sim, nos três slots |
| 4 | Aceita cobrir à mão as folhas escaneadas? | Sim, com o retângulo no próprio URBIS. A alternativa é não mandar essas folhas, e a prova do Aceite ficaria de fora |

O Slot 1 foi autorizado em 22/12/2026 ("PODE") só para ser criado, com o botão desligado. Ligar para os analistas depende de novo ok.

## 11. Mobile

Sem impacto. A contra-conferência é só do computador, muda marca do checklist e nunca entra em `/api/mobile/*`. Não
foram criadas rotas novas: a tela lê a ficha pela mesma rota que o MAC de cada slot já usa. ✅

## 12. Achados fora deste plano (não mexi)

1. **Leitura automática do MAC do Slot 1:** o código ainda chama o `gemini-2.5-flash`. ✅ O plano de troca diz que o Google
   desligaria esse modelo em 01/12/2026. 📝 Não testei se a leitura parou.
2. **"Recusar todas IA" nos Slots 1 e 2:** item que veio da IA e o analista corrigiu à mão volta a contar como "não
   aceito", e o botão apaga a correção. ✅ (lido no código dos dois slots; não testado na tela)
3. **ART no Aceite:** a regra de 17/09 continua no código (seção 6).
4. **"Salvo" sem conferir, nos Slots 1 e 2:** ao gravar uma análise que já existe, a tela não olha a resposta do servidor. Se ele
   recusar, aparece "Salvo" do mesmo jeito. ✅ (lido no código). A contra-conferência não depende disso: usa gravação própria.
5. **Teste antigo do Slot 1:** `testar_slot1_lip_proprio` acusa diferença entre as leituras P3 dos Slots 1 e 3. Vem do ajuste de
   12/11 feito só no Slot 1. ✅ Falta decidir se o Slot 3 recebe o mesmo ajuste ou se o teste é atualizado.

## Histórico de versões

| Versão | Data | Mudança |
|---|---|---|
| 0.1 | 22/12/2026 | Estudo inicial |
| 0.2 | 22/12/2026 | Plano aprovado como recomendado (seção 10). O Slot 1 continua dependendo de autorização própria |
| 0.3 | 22/12/2026 | O Fábio mandou começar a implementar antes do teste: etapa 1 feita no PR 117. A antiga (etapa 2) só sai depois do teste no 48618 |
| 0.4 | 22/12/2026 | O Fábio autorizou criar os Slots 2 e 1 antes do teste no 48618: PRs 118 e 119, o do Slot 1 com o botão desligado |
| 0.5 | 22/12/2026 | Com o ok do Fábio, PRs 114, 115, 117, 118 e 119 juntados. Slot 1 segue com o botão desligado |
| 0.6 | 23/12/2026 | Avaliação do ChatGPT conferida no código. Cinco correções escritas nos três slots. Recusado: amostra dos conformes (todos já são perguntados) e jogar fora a rodada inteira por um erro. Para depois do teste: menos rodadas, cruzamentos no Slot 5 e vínculo do documento antigo com o imóvel no Aceite. Para ligar o Slot 1: 48618, um Aceite e três Regularizações, sem irregularidade grave perdida |
| 0.7 | 23/12/2026 | PR 122 (cinco correções) juntado com o ok do Fábio. Próximo: teste real no 48618 |
