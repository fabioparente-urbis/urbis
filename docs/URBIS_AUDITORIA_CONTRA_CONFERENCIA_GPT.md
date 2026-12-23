# Auditoria da contra-conferência com o ChatGPT

**Versão:** 0.3 · **Data:** 23/12/2026 · Etapas 1 e 2 juntadas no PR 124. Etapas 3 e 4 pendentes.

Feita lendo o código do Slot 5 inteiro, rodando casos inventados e percorrendo a tela. Os Slots 1 e 2 têm o mesmo
desenho; neles só foram conferidos os pontos marcados. Nunca houve teste com processo real nem com o ChatGPT.

## A. Defeitos que podem enganar (corrigir antes de confiar)

| # | O que acontece | Como foi visto | Slots |
|---|---|---|---|
| A1 | Prova fraca recebe o ✔ verde: trecho "25", "sim" ou palavras soltas fora de ordem. O verde libera o botão sem "Conferi no documento" | teste | 5, 2, 1 |
| A2 | Tira-teima "Repetiu a mesma resposta" mesmo citando folha que não existe e trecho inventado; e não refaz a prova dos códigos na conversa nova | teste e código | 5, 2, 1 |
| A3 | Se um item sair do checklist depois de montar o kit, a numeração anda e o tira-teima pergunta outro item (era a Regra 3, perguntou a 4) | teste | 5 (mesmo trecho nos outros) |
| A4 | Depois de recarregar, as concordâncias sem prova voltam a contar como concordância até reabrir a pasta | teste | 5 |
| A5 | "Vi no desenho" conta como concordância plena, embora o URBIS não consiga conferir | teste | 5 |
| A6 | Slot 5 monta o kit mesmo se o servidor não confirmar a gravação do MAC. Slots 1 e 2 já param | tela | 5 |

## B. Defeitos que travam ou fazem perder trabalho

| # | O que acontece |
|---|---|
| B1 | Fechar no meio da revisão perde todas as tarjas. Ao reabrir, manda para "Abrir o ChatGPT" dizendo que o kit está pronto, sem ele ter sido baixado |
| B2 | Dá para ir direto à etapa 3 sem baixar o kit e sem ver os avisos (desligar uso dos dados, não anexar os originais) |
| B3 | O kit só existe enquanto a janela está aberta: perdeu o arquivo, recomeça do zero, inclusive as tarjas |
| B4 | "Não conseguiu verificar" é beco sem saída: não há como perguntar de novo nem mandar a folha que faltou |
| B5 | Só até 40 itens por tira-teima, e filtros e ficha ficam sem ele |

## C. Praticidade

- Processo do tamanho do 47737 (539 itens, 264 tirados por filtro; resto simulado): **14 rodadas**. Em cada uma, no URBIS:
  copiar, colar, conferir, próxima = 4 ações, fora as do ChatGPT.
- O mais importante não sai do lugar: a tela não diz "agora faça isto", nem quanto falta em tempo.
- Dois nomes (contra-análise e contra-conferência) e botões do fluxo antigo ao lado do novo.
- Ficha mostrada pelo nome interno (`areaTotal`), não pelo nome do campo.
- Tempo gasto medido à mão pelo analista.

## D. Leitura das pranchas

- A ajuda da OpenAI (lida em 23/12/2026) diz que o ChatGPT analisa imagens dentro de PDF anexado na conversa e que reduz
  as imagens antes; não diz para quanto. Limite: 20 MB por imagem e até 80 arquivos a cada 3 horas.
- **Se** reduzir como na API (2.500 blocos de 32 px), letra de 2 mm fica com cerca de 10 px numa A1 e 7 px numa A0. Na A0
  é pouco: 12 ampliações no lugar de 6 resolveriam. É conta, não medição: a rodada 0 prova que ele viu a imagem, não que
  leu letra pequena.
- Falta um teste de nitidez: desenhar em cada ampliação um código também em letra miúda.

## E. Proposta

**Etapa 1, confiança (A e B, nos três slots; Slot 1 desligado).** Verde só para trecho com 3 palavras ou mais, na ordem, ou
com palavra e número juntos; o resto vira "confira você". Tira-teima com prova própria e item preso pelo identificador.
Concordância separada em "com prova no texto" e "ele viu no desenho". Revisão e kit guardados neste computador.
Etapas só liberam em ordem.

**Etapa 2, condução.** Uma ação por vez na tela, com texto grande "Agora faça isto".
Um clique em **Colei? Conferir e seguir**: lê a resposta copiada, confere, avança e já deixa a próxima mensagem copiada.
De 4 ações para 1 por rodada. Se o navegador não deixar ler o que foi copiado, volta a caixa de colar.
Se faltou item ou veio cortado, o URBIS já copia o pedido de correção. Janelinha sempre à frente do ChatGPT, onde o
navegador permitir. Tempo medido sozinho.

**Etapa 3, menos rodadas e mais acerto.** Rodadas por documento e por risco, com os conformes de menor risco por último e
opcionais; cruzamentos entre ART, carimbo, Uso do Solo e ficha no Slot 5; nova chance para "não verificou" com a folha
ampliada; teste de letra miúda. Os números saem do teste real no 48618.

**Etapa 4, limpeza.** Um nome só, "Contra-conferência", e retirada do fluxo antigo depois do teste aprovado.

**O que o URBIS não consegue fazer:** operar o ChatGPT sozinho. Anexar o kit, enviar e copiar a resposta continuam com o
analista, a não ser usando a API paga, que foi recusada.

## Histórico de versões
| Versão | Data | O que mudou |
|---|---|---|
| 0.1 | 23/12/2026 | Primeira auditoria |
| 0.2 | 23/12/2026 | Etapas 1 e 2 escritas nos três slots. Ficou de fora: nome do campo da ficha no Slot 5 ainda é o interno |
| 0.3 | 23/12/2026 | PR 124 juntado com o ok do Fábio. Próximo: teste curto no 48618 com o ChatGPT de verdade |
