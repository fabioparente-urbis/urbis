# URBIS MOBILE — plano (foco em segurança)

**Versão:** 1.9 (Fases 1 e 2 em produção; Fase E aprovada: E1 a E3 em produção, E4 no código)
**Data:** 23/12/2026
**Pedidos do Fábio (25/10):**
1. versão do URBIS para instalar na tela de início do celular (iPhone de preferência), botão
   **MOBILE** no fim da Home com instruções para iPhone e Android, estética própria, avaliar o
   que é possível e o que o celular pode contribuir para o prefeito, secretário, diretor,
   gerente e contribuintes;
2. "pense em tudo novamente com foco em evitar acidentes, foco em segurança para evitar agentes
   intrusos e perigosos, ou alguém não autorizado ter acesso… com senhas já abertas… de repente
   uma identificação por face, por digital".

**Estado:** Fases S, 0, 1 e 2 feitas no código (seções 6.2 a 6.4); da Fase 2b em diante, só planejamento. Onde está escrito
"medido", foi lido no código ou no banco; o resto é estimativa ou pesquisa.

---

## 0. Regra acima de todas (v0.6)

> **O Mobile não pode atrapalhar a utilização do URBIS em NADA. A prioridade não é o Mobile, é
> o Mac/PC.** — Fábio, 25/10/2026

- Nenhuma fase deste plano passa na frente de trabalho, defeito ou pedido do URBIS no computador.
- Nada feito para o Mobile pode mudar o que o analista vê ou faz no computador (telas, botões,
  velocidade, login, tempo de sessão, fluxo, documentos). O Mobile vive em área própria (`/m`,
  `/api/mobile/*`) e se acomoda ao computador, nunca o contrário.
- O Mobile não pode deixar o servidor ou o banco mais lento para o computador (lição do Radar).
- Toda trava que exija mexer em algo comum (login, sessão, `autenticar()`) declara antes o efeito
  no computador e só segue com autorização. Na dúvida, o computador ganha.
- **Cada fase tem um portão a mais:** "o URBIS no computador continua igual" — conferido antes de
  publicar (entrar, abrir ficha, salvar, emitir como sempre).

**Itens da Fase S que mexem no computador** (são segurança do URBIS inteiro, não "do Mobile", e
cada um passa por autorização própria com o efeito explicado):
- `autenticar()` recusar inativado (PR #43): para quem está "Ativo" **nada muda** — medido, os 6
  usuários estão "Ativo";
- limite de tentativas de login: só afeta quem erra a senha muitas vezes seguidas;
- cabeçalhos de proteção (CSP): **risco de quebrar tela** se mal calibrado (PDF, mapa, Excel) —
  entra primeiro em modo "só avisar", sem bloquear, e só bloqueia depois de conferido;
- fechar rotas sem login: cada rota conferida para não derrubar uma tela que dependa dela.

**Fica de fora de propósito:** a sessão de 30 dias do computador e a saída por inatividade
desligada (pedido seu de 08/09) **não mudam** por causa do Mobile. A sessão curta de 12h vale só
para o celular.

## 1. Resposta curta

- **Instalar no iPhone é possível** (PWA, sem App Store, custo zero). Isso não muda.
- **Face ID e digital são possíveis**, mas não do jeito que muita gente imagina: o site nunca vê
  o rosto nem a digital. Ele pede ao celular "confirme que é o dono", e o celular devolve uma
  prova assinada que o servidor confere. É o padrão chamado *passkey* (WebAuthn). Funciona no
  iPhone (iOS 16+) e no Android. **Ainda não testei num app instalado pelo Safari — fica como
  primeiro teste, num iPhone real.**
  **Limite (v0.4):** a passkey prova "alguém destravou esta credencial", **não** prova que foi o
  rosto (pode ser o PIN do celular) nem que foi aquele aparelho (pode estar sincronizada no
  iCloud/Google). É uma tranca a mais, não uma garantia de identidade.
- **O maior risco hoje NÃO é o celular, é o que já está aberto.** Medido em 25/10: a `main`
  ainda tem as falhas da auditoria de 21/10 (51 métodos de API sem login, cadastro público do
  Supabase ligado na última releitura, correção C1 parada num branch). Levar o URBIS para o
  celular e divulgar um botão e um QR Code **aumenta a vitrine** dessas portas. Por isso o
  plano novo começa por uma **Fase S (segurança antes de tudo)**, e **nenhum usuário recebe o
  Mobile antes dela**. Só a prova técnica isolada (Fase 0, sem dado real) pode correr junto.
- **Regra de ouro do mobile (precisada na v0.5):** **a primeira versão do URBIS Mobile é só
  leitura.** Toda função que altere dado (tag na Pilha, foto de vistoria, qualquer outra) só
  entra depois de uma **avaliação de segurança própria**, aprovada pelo Fábio — não vem
  "prevista" de antemão. Emitir, consumir número, apagar e configurar ficam fora do Mobile.
  O pior que um intruso com o celular na mão consegue fazer **pela sessão do Mobile** deve ser
  **ler um resumo** — e mesmo isso fica registrado, tem prazo curto e pode ser derrubado de longe.
- **O que essa regra NÃO cobre:** ela vale para a sessão do Mobile. Nada impede alguém de abrir o
  URBIS **completo** no navegador do telefone com o login comum, como já é possível hoje. Isso
  não é "o Mobile"; é o risco da seção 10, com decisão própria (decisão 10).
- **Essa regra só vale se for imposta no servidor (v0.4).** Criar rotas `/api/mobile/*` de
  leitura não basta: hoje o cookie de login vale para o site inteiro e o `autenticar()` não sabe
  se a chamada veio do celular ou do computador. Uma sessão de celular válida conseguiria chamar
  qualquer rota do computador. A separação tem que estar no `autenticar()`, para todas as rotas.

---

## 2. O que existe hoje (medido no código, 25/10)

| Ponto | Situação hoje | Por que pesa no celular |
|---|---|---|
| Duração do login | cookie de **30 dias**, renovado sozinho (`app/api/auth/login/route.ts`, `middleware.ts`) | celular perdido = 30 dias de acesso aberto. É exatamente o "senha já aberta" |
| Saída por inatividade | **desligada** desde 08/09 (`hooks/useAutoLogout.ts`) | no celular, esquecido na mesa, ninguém sai |
| Segundo fator (código, Face ID) | **não existe** (nenhum MFA no código) | senha vazada = acesso completo |
| Derrubar sessão de longe | **não existe**. A auditoria de 21/10 provou que bloquear ou trocar a senha no Supabase **não encerra** sessões já abertas | se o celular sumir, não há botão "desconectar aquele aparelho" |
| Métodos de API sem login | **51** (auditoria 21/10); correção C1 no branch `sec/c1-gestao-usuarios`, **não publicada** | porta aberta para robô, com ou sem celular |
| Cadastro público do Supabase | **ligado** na última releitura (22/10 13h16) | qualquer pessoa cria conta no Auth |
| Cabeçalhos de proteção (CSP, anti-iframe) | **não existem** em `next.config.ts` nem no `middleware.ts` | abre caminho para página falsa embutir o URBIS ou roubar a sessão por script |
| Quem é o usuário | conferido no servidor do Supabase a cada chamada (`lib/auth.ts`, `autenticar()`) — **bom**; os cookies `urbis_id/perfil/nome` são só enfeite de tela | base sólida para construir em cima |
| **Usuário inativado continua passando** (achado v0.4, conferido no código) | o login recusa quem não está "Ativo", mas o `autenticar()` (`lib/auth.ts`) busca só `id, perfil, perfis, gerencia` e **não olha o `status`**. Quem já estava logado, ou tem o cookie de renovação, continua passando depois de inativado, enquanto a sessão do Supabase viver | defeito de hoje, não só do mobile; entra na Fase S |
| Login vale para tudo | um único par de cookies (`urbis_token`, `urbis_refresh`) serve qualquer rota; não há "canal" | sem separar no servidor, "celular só consulta" é promessa de tela |
| Possível segredo exibido | `.env.local` linha 9 exibiu um código de 64 caracteres no terminal em 22/10 | se for chave, precisa ser trocada antes de abrir mais portas |

---

## 3. Quem pode atacar e como (mapa de ameaças)

| # | Ameaça | Exemplo real | Dano possível |
|---|---|---|---|
| A1 | **Celular perdido ou roubado, desbloqueado** | esquecido no táxi, na reunião | leitura de processos com nome, endereço, CPF |
| A2 | **Alguém de confiança pega o celular** | filho, colega, assessor | o mesmo do A1, sem ninguém saber |
| A3 | **Senha vazada ou adivinhada** | senha repetida de outro site, phishing | entrar como o analista, de qualquer lugar |
| A4 | **Página falsa do URBIS** | "instale o URBIS" por link no WhatsApp, com tela de login idêntica | rouba senha |
| A5 | **Robô atacando a API** | testa as 51 rotas sem login, tenta senhas em massa | ler ou alterar dado sem ser ninguém |
| A6 | **Vazamento pelo próprio uso** | print do WhatsApp com CPF, notificação na tela bloqueada, miniatura do app aberto | dado pessoal circulando (LGPD) |
| A7 | **Dado guardado no celular** | cópia de processo no armazenamento do navegador | sobrevive ao logout, vai junto com o aparelho |
| A8 | **Acidente do próprio usuário** | dedo escorrega e muda uma tag, marca algo, emite | dano real sem intenção nenhuma |
| A9 | **Excesso de quem tem acesso** | perfil de gabinete consultando processo que não deveria, ou baixando a base aos poucos | raspagem de dados |
| A10 | **Contribuinte (futuro)** | consulta pública usada para descobrir de quem é cada imóvel | dado pessoal exposto para o mundo |

---

## 4. As travas, camada por camada

A ideia é ter **várias portas fechadas em sequência**, para que falhar uma não abra tudo.

### Camada 1 — Fechar o que já está aberto (Fase S, antes do mobile)
- Publicar a C1 (já homologada, falta autorização) e fechar os demais métodos sem login (C2 em
  diante).
- **Critério (precisado na v0.5):** "zero método sem login" estava errado, porque o próprio
  login, o "esqueci a senha" e eventuais consultas públicas precisam funcionar sem sessão. O
  critério certo é: **nenhuma rota sensível sem autenticação E autorização** (quem é + se pode),
  e uma **lista explícita e fechada das exceções públicas**, cada uma com o motivo. Rota nova que
  não esteja na lista e não peça login é falha. O teste de autorização da Fase S confere as duas
  coisas.
- Desligar o cadastro público do Supabase e **reler** para confirmar (`disable_signup = true`).
- Conferir a linha 9 do `.env.local`; se for chave, trocar.
- Cabeçalhos de proteção: proibir o URBIS dentro de iframe de outro site, restringir de onde vêm
  scripts (CSP), forçar HTTPS.
- Limite de tentativas de login (por e-mail e por endereço de rede), com aviso ao admin.
- **`autenticar()` passa a conferir `usuarios.status = 'Ativo'`** em toda chamada. Inativou,
  parou na hora, em todas as rotas. (v0.4)
  **FEITO em 21/11/2026** (branch `sec/autenticar-status-ativo`, ainda não publicado): `autenticar()`,
  `resolverUsuarioIdPorCookie()` e `usuarioDaRequisicao()` barram quem não é "Ativo". Medido: 6 de 6
  usuários "Ativo"; prova em `scripts/testar_autenticar_inativo.mts`.
- **Testar a autorização das APIs atuais** antes de qualquer tela nova: cada rota, com sessão de
  cada perfil e sem sessão. É o portão de saída da Fase S. (v0.4)
- **Decidir o domínio definitivo** antes de qualquer passkey: a passkey fica presa ao domínio, e
  a documentação do Supabase avisa que trocar o domínio depois inutiliza todas as passkeys já
  cadastradas. Hoje o domínio próprio (P10) está adiado, então isso vira decisão. (v0.4)

### Camada 2 — Aparelho cadastrado (quem pode usar o mobile)
- O mobile **nasce desligado**: interruptor geral `mobile_ativo` (padrão desligado, como o
  `chat_gemini_ativo`) **e** autorização individual por usuário (padrão: ninguém).
- **Cadastro do aparelho é feito no computador, já logado**: o usuário clica "cadastrar meu
  celular", aparece um QR Code que vale 5 minutos e serve uma vez só; o celular lê, a pessoa
  confirma com Face ID/digital e o aparelho fica registrado com nome ("iPhone do Fábio").
  → Só quem já está dentro do URBIS no computador consegue ligar um celular. Senha vazada sozinha
  não basta (A3), e link de WhatsApp não instala nada (A4).
- **Corrigido na v0.4:** o QR sozinho **não** barra quem roubou a senha — essa pessoa entra no
  URBIS por um computador qualquer e gera o próprio QR. Por isso:
  - **no piloto, o admin aprova cada aparelho novo (obrigatório, não opcional)**, e a aprovação é
    confirmada com o dono **por fora do sistema** (de viva voz ou telefone), não por um aviso
    dentro do URBIS que o intruso também veria;
  - o pedido mostra ao admin de onde veio (horário, rede, navegador do computador que gerou o QR).
- Aviso por e-mail ao dono a cada aparelho novo ("um novo celular foi ligado à sua conta").
- **Corrigido na v0.4:** "2 aparelhos por usuário" é **limite de cadastro no URBIS**, não garantia
  técnica. Uma passkey sincronizada pelo iCloud/Google pode abrir em outro aparelho do dono. O
  URBIS controla quantas **sessões de celular** existem, não quantos aparelhos têm a credencial.

### Camada 3 — Face ID / digital a cada abertura (o "cadeado")
- Ao abrir o app, e de novo depois de **5 minutos em segundo plano**, a tela fica embaçada até a
  confirmação por Face ID/digital (passkey). Sem confirmação, nada carrega.
- A confirmação é **conferida no servidor**: a prova assinada pelo celular vai junto com o
  pedido, e o servidor recusa dado se a última confirmação tiver mais de 5 minutos. Não é só uma
  tela bonita que se contorna desligando o script.
- **Limite honesto:** se o Face ID falhar, o celular oferece a **senha do aparelho** como
  alternativa. Quem souber a senha do celular passa (A2). O padrão WebAuthn admite várias formas
  de verificação (rosto, digital, PIN) e o servidor não tem como exigir "só rosto". Por isso as
  camadas 4 e 5 existem: a passkey é uma tranca a mais, não a única.
- **Como implementar (revisto na v0.4, decisão adiada para a Fase 0):** o Supabase tem passkeys
  em **beta/experimental** (anúncio de 28/05/2026; exige `supabase-js` 2.105+, o projeto usa
  ^2.97). O alerta de segurança citado na v0.2 **tem correção publicada** (05/06/2026, commit
  `7e6f2e4` do supabase/auth), mas a correção parece valer só para quem já tem um segundo fator
  ativo — o próprio alerta não diz como fica quem não tem. Duas opções, a comparar na Fase 0:
  1. **passkey do Supabase**, exigindo nova senha antes de cadastrar e conferindo, num teste, que
     a trava da correção vale para o nosso caso;
  2. **tranca própria do URBIS** por cima do login atual, com biblioteca de padrão aberto.
  Nas duas, o cadastro exige aprovação do admin (camada 2). Não decidir no escuro: medir.

### Camada 4 — Sessão curta e separada do computador
- A sessão do celular é **outra**, com prazo próprio: sugestão **12 horas** (fim do expediente),
  e não os 30 dias do computador. O analista refaz o Face ID, e não a senha, no dia seguinte.
- Cada sessão do celular fica numa tabela própria do URBIS (aparelho, dono, criada, último uso,
  revogada). **Toda rota do mobile confere essa tabela**, além do `autenticar()` de sempre. É
  isso que permite **derrubar de longe**, já que o Supabase não derruba.
- Botões **"Desconectar este celular"** (para o dono, no computador) e **"Derrubar todos os
  aparelhos de fulano"** (admin). Encaixa no MURBIS (`docs/MURBIS_PLANO_MESTRE.md`), que vira o
  painel de aparelhos.
- Inativar o usuário no admin derruba automaticamente todos os aparelhos dele.
- **Separação imposta no servidor (v0.4):** a sessão do celular é marcada como "canal celular" na
  tabela de sessões. O `autenticar()` — o mesmo que as rotas já chamam — passa a recusar
  qualquer rota fora da lista `/api/mobile/*` quando a chamada vem de uma sessão de celular. Não
  é a tela que impede: é o servidor, em todas as rotas, num lugar só. O cookie do celular é
  outro, e não serve como cookie do computador.
- Teste obrigatório: com uma sessão de celular válida, chamar uma rota do computador (ex.: salvar
  MAC, numeração) e conferir que dá recusa.

### Camada 5 — O celular só enxerga pouco (mínimo necessário)
- Rotas próprias `/api/mobile/*`, **só leitura**, numa lista fechada. O mobile não chama as rotas
  do computador.
- **Campos mínimos**: número, slot, situação, com quem está, há quantos dias, último despacho
  (número e data). **No piloto, o CPF não vai na resposta, nem mascarado** (v0.5): o servidor
  simplesmente não o envia. Voltar com ele, mascarado, é decisão depois do piloto. Nome do
  requerente só para quem já o vê no computador, e escondido por padrão ("toque para ver", o
  toque é registrado).
- Cada perfil vê no celular **no máximo o que já vê no computador**, nunca mais.
- Nada de admin, numeração, lixeira, backup, usuários ou configurações no celular.

### Camada 6 — Minimizar o que fica no aparelho
- **Corrigido na v0.4:** "nada fica no aparelho" era promessa forte demais. "Não guardar"
  (`no-store`) evita cópias novas, mas não apaga respostas antigas já guardadas nem impede print
  de tela. O objetivo é **minimizar**, e o comportamento real é **medido** no iPhone e no Android
  (Fase 0), não presumido.
- Respostas do mobile com "não guardar" (`no-store`) desde a primeira versão.
- O service worker guarda **só a casca** (ícone, cores, tela "sem conexão"), nunca dado.
- Ao ir para segundo plano, a tela fica embaçada, para que a miniatura do alternador de apps não
  mostre processo (A6).
- Ao sair, o app **pede** ao navegador que apague o que guardou dele (cookies, cache,
  armazenamento). **Não é garantia** (v0.5): o que o aparelho de fato apaga depende do iPhone ou
  do Android, e isso é medido na Fase 0. A proteção que vale de verdade é a do servidor: a sessão
  revogada não abre mais nada, mesmo que algo tenha ficado no aparelho.

### Camada 7 — Vazamento pelo uso (A6)
- **Compartilhar no WhatsApp**: texto pronto **sem nome, CPF ou endereço**, só número, situação
  e datas, e **sem link que funcione sem login**.
- **Notificações**: nunca levam dado. "URBIS: há uma atualização para você." O detalhe só aparece
  depois do Face ID.
- Marca d'água discreta com o nome do usuário no fundo das telas de processo: se vazar print,
  sabe-se de quem saiu. Isso também desestimula o print.

### Camada 8 — Contra acidentes (A8)
- **Primeira versão só leitura.** Nenhum botão que altere dado.
- Se um dia uma ação de alterar for aprovada (ex.: tag de prioridade na Pilha), ela passa antes
  pela avaliação de segurança da regra de ouro, e o **mínimo** será: confirmação + **"desfazer"
  por 10 segundos** + registro na auditoria (MAP). (v0.5: deixou de ser "ação prevista".)
- **Nunca no celular:** emitir documento, consumir número, marcar checklist, apagar, configurar.
  Regra do projeto: número consumido não volta, e o dedo no celular erra mais.
- Telas do computador abertas no celular (link de LIP/MAC) mostram "esta tela é para computador"
  em vez de carregar o formulário. **É conforto contra engano, não trava de segurança** (v0.5):
  a detecção de celular pelo navegador é falsificável. A trava de verdade é a do servidor
  (camada 4).

### Camada 9 — Vigilância e alarme (A5, A9)
- Todo acesso pelo mobile vai para o MAP (`auditoria_eventos`): quem, qual aparelho, qual
  processo, quando.
- **Alarmes ao admin**: muitas consultas em pouco tempo (raspagem), aparelho novo, login de
  madrugada, tentativas erradas seguidas, Face ID recusado várias vezes.
- Limite de consultas por minuto por aparelho. Passou, trava e avisa.
- **No código (18/12/2026):** `lib/mobile/avisos.ts` e `/api/mobile-painel/avisos`. O Administrador vê
  uma faixa na Home e a lista na página MOBILE: limite de consultas passado, celular desconectado ou
  pessoa sem acesso tentando entrar, 5 tentativas não reconhecidas em 1 hora, 10 números não encontrados
  em 1 hora, entrada entre 22h e 6h (Goiânia) e celular esperando aprovação. Calculado ao abrir a tela,
  sobre os últimos 7 dias do MAP, sem consulta em intervalo. "Marcar como visto" não apaga o registro.
  E-mail é reforço e só sai com `RESEND_API_KEY`.
- Relatório semanal: "quem consultou o quê pelo celular" (não feito).

### Camada 10 — Contra a página falsa (A4)
- **Corrigido na v0.5:** o QR Code **cadastra o acesso**, não é a única forma de instalar. Um
  PWA pode ser instalado de qualquer página aberta no navegador, inclusive de uma página falsa.
  O que protege é que **só um aparelho cadastrado pelo QR e aprovado pelo admin recebe dado**.
  Instrução oficial, repetida na página MOBILE: **"o acesso do celular só é liberado pelo QR Code
  mostrado dentro do URBIS, no computador. Nunca digite a senha do URBIS em página aberta por
  link recebido."**
- Página MOBILE mostra o endereço oficial por extenso, para conferir.
- Domínio próprio (P10, adiado na auditoria) ajuda muito aqui: um endereço próprio e curto é mais
  difícil de imitar que endereço de hospedagem (v0.7: o domínio será do Fábio, nunca da prefeitura).

---

## 5. O que fica possível, o que fica proibido

| Função | Situação | Trava principal |
|---|---|---|
| Consulta por **número exato** do processo | ✅ piloto (fase 2) | camadas 3, 4, 5, 9 |
| Busca por IPTU ou endereço | ⏸️ decisão própria após o piloto | facilita raspagem (A9) |
| Compartilhar andamento no WhatsApp | ⏸️ decisão própria após o piloto | camada 7 |
| Painel executivo (números, gargalos) | ✅ fase 3 | só agregados, sem dado pessoal |
| Minha produtividade (MRP) | ✅ fase 3 | só o próprio usuário |
| Pilha da equipe (ver) | ✅ fase 3 | perfil |
| Tag de prioridade | ⏸️ só após avaliação de segurança própria (altera dado) | camada 8 (confirma + desfaz + auditoria, no mínimo) |
| Avisos (push) | ✅ fase 4 | camada 7 (sem dado no aviso) |
| Foto de vistoria com GPS → MHD | ⏸️ fase 5, só após avaliação de segurança própria (altera dado) | toca slot → autorização por slot; o app **tenta** não gravar no rolo do celular, mas isso depende do aparelho e é medido, não prometido (v0.5) |
| URBI por voz | ⚠️ | interruptor de custo zero; só respostas determinísticas |
| Consulta pública do contribuinte | ⏸️ fase 6 | ver seção 7 |
| Marcar a análise (MAC) | 📝 Fase E, em plano: só para quem tiver o nível "Consulta e análise" e só nos processos liberados (6.5) | E.5 |
| LIP, Fatiador, admin; criar, apagar ou zerar análise | ❌ nunca | — |
| Emitir documento / consumir número | ❌ nunca | — |

---

## 6. Ordem das fases (nova)

| Fase | O que entrega | Toca slot? | Portão para avançar |
|---|---|---|---|
| **S — Segurança antes** | C1 publicada; nenhuma rota sensível sem autenticação e autorização + lista fechada de exceções públicas; signup desligado e relido; segredo do `.env.local` conferido; cabeçalhos de proteção; limite de tentativas de login; **`autenticar()` confere status Ativo**; **teste de autorização de todas as APIs atuais** por perfil e sem sessão; **domínio definitivo decidido** | não (C1 já mexe em rotas comuns) | auditoria refeita: nenhuma rota sensível aberta, exceções públicas todas listadas, e o teste de autorização passa inteiro |
| **0 — Prova em aparelhos reais** (v0.5: **pode correr antes ou junto da Fase S**) | página de teste **isolada, sem nenhum dado real** e sem acesso ao banco do URBIS (prévia separada, usuário de teste): instala no iPhone e no Android, cadastra passkey, abre com Face ID/digital, recusa sem confirmação, **revoga de longe**, **mede o que fica guardado** no aparelho; compara passkey do Supabase × tranca própria | não | instalação, desbloqueio e revogação **medidos** nos dois sistemas |
| **1 — Instalável e trancado** | manifesto, ícones, botão MOBILE + página de instruções, cadastro de aparelho por QR **com aprovação do admin**, Face ID na abertura, sessão de 12h, tabela de sessões, **separação do canal celular no `autenticar()`**, "derrubar aparelho", interruptor geral desligado | não | teste de ataque: celular "roubado" derrubado de longe; sessão vencida; QR reutilizado recusado; **sessão de celular chamando rota do computador recusada** |
| **2 — Piloto de consulta** | 2 pessoas; consulta por **número exato**; resumo mínimo; **só leitura** | não (só lê comuns) | conferência de que nenhum campo proibido sai na resposta |
| **2b — Depois do piloto** | busca por IPTU/endereço, compartilhar, cada um com **decisão própria** | não | resultado do piloto |
| **3 — Gestor** | painel, Pilha, MRP, tag com desfazer | não | — |
| **4 — Avisos** | push sem dado | não | — |
| **E — Análise pelo celular** | para pouquíssimas pessoas, nos processos liberados no computador (seção 6.5) | **sim, Slot 5 primeiro** | aprovação do Fábio (E.9) |
| **5 — Campo** | foto de vistoria | **sim, por slot** | autorização do slot |
| **6 — Contribuinte** | consulta pública | sim (geradores, se tiver QR) | ver seção 7 |

### 6.1 Quem escolhe o modelo (Opus ou Sonnet) — decisão do Fábio, 25/10

O Fábio pediu que a própria IA escolha e troque o modelo, sem ele precisar mexer. O plano fica
assim:

- **Uma sessão "maestro" em Opus** coordena o projeto. Ela não programa as telas: lê este plano,
  abre **uma sessão nova para cada fase**, já no modelo certo, confere o resultado e passa à fase
  seguinte.
- **Regra de escolha** (a maestro segue esta tabela, não decide no gosto):

| Trabalho | Modelo | Motivo |
|---|---|---|
| Fase S, Fase 0, Fase 1 (tudo que tranca: login, sessão, Face ID, derrubar aparelho) | **Opus** | erro aqui abre o sistema |
| Fases 2, 3, 4, página de instruções, ícones, protótipo visual | **Sonnet** | trabalho de tela, mais repetitivo; gasta bem menos |
| Revisão de segurança ao fim de **cada** fase (inclusive as do Sonnet) | **Opus** | conferir que nenhuma tela vazou campo proibido ou abriu rota |
| Fases 5 e 6 (tocam slot / abrem ao público) | **Opus** | risco alto |

- **Se a sessão de Sonnet travar** no mesmo problema duas vezes ou esbarrar em algo de segurança,
  a maestro troca aquela sessão para Opus e registra por quê.
- **Limite da ferramenta (medido na descrição do app, 25/10):** uma sessão **não pode trocar o
  próprio modelo**. Só pode abrir sessões novas no mesmo modelo ou num mais barato, e trocar o
  modelo de outra sessão. Subir uma sessão para um modelo mais caro **pede a confirmação do
  Fábio** na tela, um clique. Por isso a maestro precisa estar em Opus: daí ela consegue abrir as
  de Opus e as de Sonnet.
- **O que continua com o Fábio:** cada autorização da Fase S (publicar C1, desligar cadastro,
  migration), o teste com o iPhone na mão (Fase 0) e a aprovação do protótipo. Trocar de modelo
  não é autorização para publicar nada.
- Cada sessão de fase começa limpa ("leia `docs/URBIS_MOBILE_PLANO.md` e faça a Fase X"), o que
  também economiza uso.

Começar o piloto por **2 ou 3 pessoas** (Fábio + um gestor) antes de liberar para mais gente.
Cada fase registra OBS COD. Fase que tocar o Slot 5 atualiza os dois manuais.

---

### 6.2 Resultado — Fase S no código e Fase 0 no iPhone (17/12/2026)

**Fase S (código pronto, esperando merge):** auditoria achou 93 rotas de API sem login; todas
fechadas em 4 grupos (PRs #88, #89, #90, #92 — ordem #88 → #90 → #92 → #95; #89 livre). Limite de
tentativas no login (PR #93; tabela `login_tentativas` já aplicada em produção e bloqueio testado).
Cabeçalhos de proteção com CSP em modo só aviso (PR #94). Worker do leitor de PDF servido pelo
próprio URBIS em vez de unpkg.com (PR #95). Cadastro público do Supabase conferido desligado.
Falta: merge, teste logado, observar os `[csp-aviso]` antes de bloquear, escolher o domínio.

**Fase 0 (medido num iPhone real, iOS 18.7, app instalado pelo Safari):** página isolada em
`mobile-fase0/`, sem nada do URBIS, exposta por túnel temporário.

| Teste | Resultado |
|---|---|
| Instalar na tela de início | ✅ abre em modo app (standalone) |
| Cadastrar passkey com Face ID | ✅ verificação do usuário confirmada |
| Abrir com Face ID | ✅ (2 vezes, `userVerified: true`) |
| Derrubar de longe | ✅ depois de derrubado, 5 tentativas recusadas pelo servidor e a reabertura mostra FECHADO |
| O que fica no aparelho | ✅ nada: localStorage, sessionStorage, cache e IndexedDB vazios; 8 bytes |
| Service worker | ✅ registra no iPhone |
| Cancelar o Face ID / 5 min parado / Android | não testados — o cancelamento é barrado pelo próprio iOS e os 5 min usam a mesma trava do servidor já provada; Android fica para quando houver aparelho |

**Achados que mudam a Fase 1:**
1. **A passkey do iPhone é sincronizável e já sai copiada no iCloud** (`multiDevice`, `backedUp`).
   Abre em outro aparelho Apple do mesmo dono. Confirma a v0.4: a tranca de aparelho tem que ser o
   cadastro com aprovação do admin + derrubar, nunca a passkey sozinha.
2. **O app instalado no iPhone não avisou a volta à tela** (`visibilitychange`): uma tela aberta
   continuou mostrando ABERTO depois de derrubada, sem pedir nada ao servidor. Na Fase 1 o app
   confere a sessão em todo toque, ao reabrir e em `pageshow`/`focus`, e apaga o conteúdo quando a
   sessão cai.
3. O endereço da passkey ficou preso ao endereço do teste — confirma que o **domínio definitivo**
   precisa estar escolhido antes da Fase 1.
4. Endereço temporário de túnel pode ser barrado pela rede Wi-Fi ou por erro de digitação: o link
   tem que chegar ao celular por mensagem/QR, nunca digitado.

---

### 6.3 Fase 1 no código (18/12/2026)

**Onde vive:** `lib/mobile/`, `/api/mobile/*` (celular), `/api/mobile-painel/*` (computador), `/m`
(app), `/mobile` (página do computador), `public/m/`, tabelas `mobile_*`
(`supabase/migrations/2026_12_18_mobile_fase1.sql`). Prova: `scripts/testar_mobile.mts`
(não toca em produção; `--ver` deixa as telas no ar para olhar).

**Fluxo:** Administrador liga o Mobile e autoriza a pessoa → ela gera o QR em MOBILE (5 min, uma
vez) → celular lê e cria a passkey → aparelho fica **pendente** → Administrador confirma por fora
e aprova → Face ID abre por 12h, e de novo após 5 min parado.

**Mudou em relação à camada 4:** `autenticar()` **não foi alterado**. O celular usa outro cookie
(`urbis_mobile`), que o navegador só envia a `/api/mobile/*` e que as rotas do computador não
conhecem. O resultado pedido (sessão de celular recusada no computador) vem por construção e foi
testado, sem mexer em nada comum.

**Regras:** uma sessão por aparelho; máximo de 2 aparelhos por pessoa; inativar, desautorizar,
derrubar ou desligar o interruptor geral corta na hora; religar ou reativar não ressuscita sessão.
Banco guarda só o hash do QR e da sessão. Sem consulta automática em intervalos. Tudo vai ao MAP
(módulo `MOBILE`). Exceções públicas novas, cada uma com trava própria: `/m` (sem dado),
`cadastro/*` (código do QR) e `entrar/*` (é o login).

**Provada no iPhone real (18/12/2026, conferido no MAP):** recusou antes da aprovação, abriu com Face
ID depois dela, caiu na hora ao ser derrubada pelo Mac e recusou o Face ID seguinte. Migration
aplicada no mesmo dia. Não medidos em aparelho: Android, 5 min parado e 12h (só em teste simulado).

**Ainda não feito:** relatório semanal da
camada 9; aviso por e-mail só sai se `RESEND_API_KEY` estiver configurada;
tela "sem conexão" guardada no aparelho (nada é guardado por enquanto). O
card MOBILE aparece só para acesso irrestrito: antes do gestor do piloto, decidir se ele o vê.

### 6.4 Fase 2 no código — consulta por número exato (18/12/2026)

**Mostra:** número, assunto, situação, dias, analista e último documento (tipo, número, data). O nome
do requerente só aparece em "Tocar para ver", com registro próprio no MAP; se houver CPF/CNPJ
digitado junto do nome, o número é cortado. CPF, endereço, IPTU e o resto da ficha nunca saem.

**Mesma verdade do computador:** situação e visibilidade usam as regras da Pilha
(`lib/bdi/situacao.ts`). `scripts/conferir_mobile_x_pilha.mts` comparou as duas nos 103 processos,
para os 6 usuários: iguais. Rodar de novo sempre que a regra da Pilha mudar.

**Digitação:** o teclado numérico do iPhone em português só tem vírgula (visto no aparelho). O campo mostra
só dígitos e põe os pontos e o traço sozinho; até 9 dígitos (alvará, processo físico) fica sem ponto.
A pontuação é só aparência: a busca compara todos os dígitos, na ordem, em qualquer formato, para não
quebrar se o SEI mudar o número. Se os dígitos servirem a mais de um processo, a pessoa escolhe pelo assunto.
**O assunto vem sempre do cadastro do processo, nunca do formato do número** (Aprovação de Projeto usa
alvará; Regularização e Aceite, SEI ou processo físico; o PED ainda não tem formato conhecido). O formato
só corrobora, nunca decide. Letras no número também são aceitas no cadastro.

**Dias só a partir de fato gravado:** aguardando (view do BDI), encerrado/arquivado (data da tag), em
análise (criação da análise atual), demais (cadastro). Sem o fato, não mostra nada.

**Travas:** processo alheio e inexistente recebem a mesma resposta; busca parcial e curinga não
funcionam; 15 consultas por minuto e 120 por hora por pessoa; sem registro no MAP não há resposta;
marca d'água com o nome de quem consulta; ao sair, vencer ou derrubar, o conteúdo sai da tela.

**Ficou de fora:** aviso ativo ao administrador quando o limite estoura (hoje só evento
`MOBILE_LIMITE_CONSULTAS` no MAP); aviso "tela para computador" só em `/mobile`.

### 6.5 Fase E — análise pelo celular, para poucos (APROVADA 23/12/2026; E1 a E3 em produção, E4 no código)

**Pedido do Fábio (23/12/2026):** "eu importava tudo, preparava tudo, vários processos pelo computador
e depois só fazia as análises pelo celular". E depois: "na tela de configuração de usuários, mobile,
apenas visualização ou visualização mais edição. A edição iria exigir uma preparação prévia no
computador, importando, lendo os PDFs". E: "pouquíssimas pessoas têm essa autorização para trabalhar
pelo celular. A maioria esmagadora apenas vai visualizar". Pediu controle total: expandir, corrigir,
achar falhas e propor ideias.

**Esta fase muda uma regra.** Hoje o celular é só leitura (seção 0, seção 5 e o CLAUDE.md, item 3 da
conferência do Mobile: "celular nunca faz… marcar checklist"). Só depois de o Fábio aprovar este plano
a regra muda, e muda só para quem ele escolher, só na marcação da análise e só nos processos que ele
liberar. Aprovado o plano, o CLAUDE.md é atualizado na mesma entrega.

#### E.1 A ideia, em uma frase

O computador **prepara**: importa, lê, monta o LIP, abre a análise. O celular **analisa**: marca os itens
e escreve observações. O computador **fecha**: confere, emite e usa o número. O celular nunca emite, nunca
usa número, nunca apaga e nunca chama a IA.

#### E.2 Três níveis de acesso pelo celular

| Nível | Quem | O que faz |
|---|---|---|
| **Sem acesso** | quem não foi autorizado | nada |
| **Consulta** | a maioria (todos os autorizados de hoje entram aqui) | o que a Fase 2 já faz |
| **Consulta e análise** | pouquíssimas pessoas, escolhidas uma a uma | consulta + análise dos processos liberados |

Travas do nível "Consulta e análise":
1. **Só um Administrador concede**, nunca a própria pessoa (nem um Administrador para si sem ficar
   registrado). Cada concessão e retirada vai para o MAP e gera aviso aos Administradores (camada 9).
2. **Teto de pessoas**: no máximo 3 ao mesmo tempo (número ajustável pelo Fábio). Pedido para o 4º é
   recusado com explicação. Mantém o "pouquíssimas" como regra do sistema, não como hábito.
3. **Validade**: a permissão vence em 90 dias e precisa ser renovada. Esquecimento não vira acesso eterno.
4. **Só em aparelho aprovado** (Fase 1) e **só com a pessoa ativa**. Inativar o usuário derruba tudo.
5. **Onde fica o botão:** na página MOBILE do computador, ao lado de "Autorizar" (que já existe). Correção
   da ideia original: pôr também na tela de configuração de usuários criaria dois lugares para a mesma
   chave, e um dia eles iam discordar. A tela de usuários pode **mostrar** o nível, com link para a
   página MOBILE.

#### E.3 "Preparado no computador": a liberação

Correção importante da ideia: "preparado" não pode ser um palpite do sistema ("tem LIP, então está
pronto"). É uma **decisão do analista**, com um botão na tela do MAC do computador:
**"Liberar para análise no celular"**.

Para o botão funcionar, o URBIS confere sozinho (e diz o que falta, em português):
- o processo é **do próprio analista** (ou de quem tem acesso irrestrito);
- a pessoa tem o nível "Consulta e análise";
- o LIP está **salvo** (campo com X é pendência legítima e **não** bloqueia: é assim que o Fábio marca
  problema no LIP);
- existe uma **análise aberta** (a análise N já criada no computador). O celular nunca cria análise nova:
  criar análise mexe na contagem de 5 análises do Slot 5 e no limite que leva ao indeferimento;
- a análise ainda **não tem documento emitido**.

A liberação:
- vale **só para aquela análise** (análise 2 liberada não libera a análise 3);
- **vence em 7 dias** (ajustável) e some quando o documento for emitido;
- pode ser **retirada a qualquer momento** no computador, e o celular perde o acesso na hora;
- aparece como selo **"no celular"** no processo, na tela do MAC e na Pilha, só para quem pode ver;
- vai para o MAP (quem liberou, quando, até quando).

**Liberar vários de uma vez:** na Pilha, marcar vários processos e "Liberar para o celular". Cada um
passa pelas mesmas conferências; o que não passar aparece com o motivo.

#### E.4 O que o celular mostra e faz

Na tela inicial do celular, para quem tem o nível: **"Minha fila de análise"**, com os processos liberados,
em ordem (o mais antigo primeiro), com o progresso de cada um ("31 de 120 itens").

Dentro do processo:
- **resumo do LIP** para consultar (os mesmos campos que a tela do MAC usa, sem CPF);
- os **itens do checklist**, um grupo por vez, com botões grandes para as mesmas situações do computador,
  e o que já foi marcado no computador aparece marcado;
- **observação por item** e **observação geral**, com o ditado do próprio teclado do celular;
- **"Só os que faltam"**, para pular o que já foi marcado;
- **"Terminei pelo celular"**: avisa no computador que a análise está pronta para a conferência final.
  Não conclui a análise nem emite nada.

O celular **não** faz: criar, copiar, zerar ou apagar análise; rodar a IA (contra-análise, leitura,
sugestão: custa dinheiro e é longa); aplicar filtros; mexer no LIP; ver PDF; emitir; usar número.

**Sobre os PDFs:** na primeira versão o celular **não mostra PDF**. Abrir documento do requerente no
celular deixa cópia no aparelho, e a camada 6 manda guardar o mínimo. Se fizer falta no uso real, vira
uma decisão própria depois (página a página, sem baixar, com marca d'água).

#### E.5 Proteções

1. **Face ID de novo para entrar na análise.** A sessão de 12h basta para consultar; para alterar,
   o celular pede o rosto outra vez se a última confirmação tiver mais de 15 minutos.
2. **Nada se perde nem se sobrepõe.** Cada toque grava na hora, usando a mesma junção do MAC do Slot 5
   (`lib/mac-motor/slot5/mesclarAnalise.ts`, criada em 22/12 depois do 48618): o celular manda o que mudou e
   o que tinha visto, e o servidor junta com o que está no banco. Se o mesmo item foi mudado no
   computador e no celular, a tela do celular mostra o item em amarelo ("mudou no computador") em vez
   de gravar por cima.
3. **Aviso dos dois lados.** O computador mostra "esta análise está sendo feita no celular" e o celular
   mostra "aberta também no computador", quando for o caso.
4. **Sem sinal, nada some em silêncio.** Toque não gravado fica vermelho na tela, com "tentar de novo".
   Nada é guardado no aparelho (camada 6). Trabalhar sem internet é outro assunto: auditoria do
   URBIS OFFLINE.
5. **Cada item marcado leva a marca "celular"** na fonte (`fontes`), então o computador sabe o que veio de
   lá. Na tela do MAC do computador: **"Ver o que veio do celular"** e **"Desfazer o que veio do celular"**
   (de uma sessão inteira, de uma vez).
6. **MAP completo:** cada gravação registra quem, qual aparelho, qual processo, quais itens, de quê para quê.
7. **Limites e avisos novos (camada 9):** muitas alterações em pouco tempo; alteração entre 22h e 6h;
   tentativa de alterar processo não liberado; permissão concedida ou retirada.
8. **Rotas próprias por slot.** Pela regra dos 5 programas independentes, a gravação pelo celular é
   `/api/mobile/slot-05/analise` (e, um dia, uma por slot), com as regras do Slot 5 e sem passar pelo
   código de outro slot. Continua dentro de `/api/mobile/*`, com o cookie próprio do celular: a sessão
   do celular nunca chega às rotas do computador.
9. **Interruptor próprio**, desligado ao nascer, separado do interruptor geral do Mobile: dá para desligar
   só a análise pelo celular e manter a consulta.

#### E.6 Falhas da ideia, achadas e corrigidas

| Falha | Correção |
|---|---|
| "Preparado" automático liberaria processo mal lido | liberação é um botão do analista (E.3) |
| Permissão na tela de usuários e na página MOBILE | um lugar só para mudar; o outro só mostra |
| Permissão esquecida vira acesso eterno | vence em 90 dias; liberação vence em 7 |
| Celular e computador gravando por cima um do outro | junção do Slot 5 + aviso dos dois lados (E.5) |
| Celular criando análise nova mexe no limite de 5 | celular só trabalha em análise já aberta |
| Celular perdido com análise aberta | derrubar de longe (Fase 1) + Face ID de novo para alterar |
| Sessão de 12h longa demais para alterar | Face ID nos últimos 15 minutos para gravar |
| PDF no celular deixa documento pessoal no aparelho | sem PDF na primeira versão |
| IA disparada do celular gera custo sem controle | IA só no computador |
| Analista não sabe o que veio do celular | marca "celular" + "Ver" e "Desfazer" no computador |
| Cada slot tem seu checklist | começa só pelo Slot 5; cada outro slot é pedido próprio |

#### E.7 Ideias novas

1. **"Minha fila de análise"** no celular, em ordem, com progresso.
2. **"Terminei pelo celular"** + aviso no computador: "3 análises terminadas no celular, prontas para
   conferir e emitir".
3. **Ditado** nas observações, usando o teclado do próprio celular (custo zero).
4. **Prévia das exigências** no celular: lista em texto do que vai virar exigência, sem gerar documento nem
   usar número, para o analista conferir antes de voltar ao computador.
5. **Liberar vários de uma vez** pela Pilha.
6. Mais tarde, se o uso pedir: foto de vistoria anexada ao item (já prevista na Fase 5 do plano).

#### E.8 Etapas

**E1 no código (23/12/2026):** tabela `mobile_analistas` e colunas `analise_ativo`/`analise_teto` no
`mobile_config` (migration `2026_12_23_mobile_fase_e1_niveis.sql`, só acrescenta); `lib/mobile/niveis.ts`
(`nivelDe`: na dúvida, "consulta"); rota `/api/mobile-painel/analise` (dar, renovar, tirar; só
Administrador; pessoa ativa e já autorizada a consultar; teto conferido antes e depois de gravar, para
dois Administradores ao mesmo tempo não passarem do limite); interruptor próprio em
`/api/mobile-painel/config` (`{ analise }`), nascendo desligado; retirar a consulta retira a análise;
avisos aos Administradores a cada concessão, renovação e ao ligar. Página MOBILE: nível e validade de
cada pessoa, "Dar análise", "Renovar", "Tirar análise", contagem "X de 3" e o interruptor. Sem a
migration, a página segue funcionando como antes. 125 provas. Ninguém consegue analisar pelo celular
ainda: isso só chega na E4. **E1 em produção em 23/12/2026** (PR #121, migration aplicada).

**E2 no código (23/12/2026):** tabela `mobile_liberacoes` (migration `2026_12_23_mobile_fase_e2_liberacoes.sql`,
só cria; no máximo uma liberação em aberto por análise; nada é apagado, retirar grava quem e quando);
`lib/mobile/liberacoes.ts` (`liberacoesValidas`: vale só se não foi retirada, não venceu, a análise não foi
apagada nem tem despacho/parecer, o analista ainda tem o nível e a análise pelo celular está ligada; conferido
na hora de ler, sem rotina rodando; sem liberação nenhuma custa uma consulta só); rota do Slot 5
`/api/mac/slot-05/celular` (dono ou Administrador; responde `disponivel: false` para os outros); botão na
barra do MAC do Slot 5 (`components/mobile/LiberarCelular.tsx`) e selo "📱 no celular" na Pilha
(`/api/processos` devolve `no_celular`). Manuais do Slot 5 atualizados (MAC 1.84, seção 3.7; LIP 1.83).
149 provas. "Liberar vários pela Pilha" (E.3) fica para depois da E4, quando o uso real mostrar se faz falta. **E2 em produção em 23/12/2026** (PR #123, tabela criada).

**E3 no código (23/12/2026):** `/api/mobile/sessao` passa a dizer o `nivel` (só decide o que a tela oferece;
cada rota confere de novo); `/api/mobile/fila` ("Minha fila de análise": só as liberações válidas da própria
pessoa, com "N de M itens marcados") e `/api/mobile/slot-05/analise` (POST, número no corpo; só o processo
liberado para a pessoa; itens por grupo com marca e observação; do LIP só a área total e a contagem de
pendências). Ver a fila e abrir a análise vão para o MAP (`MOBILE_FILA_VISTA`, `MOBILE_ANALISE_VISTA`) e contam
no mesmo limite das consultas. Ver não grava nada na análise. Tela `/m`: botão "Minha fila de análise", cartões,
barra de progresso, grupos que abrem e fecham, "Só os que faltam marcar"; tudo some da tela quando a sessão cai.
166 provas. Manuais do Slot 5 atualizados. **E3 em produção em 23/12/2026** (PR #125).

**E4 no código (23/12/2026), com migration `2026_12_23_mobile_fase_e4_alteracoes.sql` (tabela
`mobile_alteracoes`):** `/api/mobile/slot-05/marcar` grava UMA mudança por pedido (marca ou observação de um
item ativo). Travas no servidor: sessão + nível + liberação da própria pessoa; Face ID com no máximo 15 min
(senão `CONFIRMAR` e a tela pede de novo); `antes` igual ao banco (senão `CONFLITO` com o valor atual); gravação
condicionada a `atualizado_em` e a não haver documento nem exclusão; 60 mudanças/min. Fonte do item:
"Celular — nome" (ícone 📱 no computador). Cada mudança vai para `mobile_alteracoes` (com o valor de antes),
`mac_historico` e MAP (`MOBILE_ITEM_ALTERADO`). No computador, `/api/mac/slot-05/celular` lista o que veio do
celular e desfaz (`acao: "desfazer"`), só se o item ainda estiver como o celular deixou e sem documento;
`MOBILE_ALTERACAO_DESFEITA`. A tela do computador junta pela `base` (mesclarAnalise), então não apaga o que veio
do celular. 187 provas. Falta: E5 (prova no iPhone).

| Etapa | O que entrega | Muda o computador? |
|---|---|---|
| E1 | três níveis de acesso, teto, validade, avisos | só a página MOBILE |
| E2 | botão "Liberar para análise no celular" + selo | tela do MAC do Slot 5 e Pilha (só quem tem o nível vê) |
| E3 | "Minha fila" e checklist no celular **só para ver** | não |
| E4 | gravação pelo celular, junção, Face ID de novo, MAP, avisos | aviso "sendo feita no celular", "Ver/Desfazer o que veio do celular" |
| E5 | prova no iPhone do Fábio com um processo real dele | não |
| E6+ | outros slots, um por pedido (o Slot 1 só com autorização própria) | por slot |

Cada etapa com testes de ataque como nas Fases 1 e 2: pessoa sem o nível, processo não liberado,
liberação vencida, análise com documento emitido, processo de outra pessoa, gravação concorrente,
sessão do computador tentando a rota do celular e vice-versa. Etapas E2 e E4 tocam o Slot 5: os dois
manuais do Slot 5 (`docs/manuais/MANUAL_SLOT5_LIP.md` e `MANUAL_SLOT5_MAC.md`) são atualizados juntos.
Precisa de migration (nível de acesso, teto, validade e a tabela de liberações): aplicada só com
autorização.

#### E.9 Decisões do Fábio

> **APROVADAS (Fábio, 23/12/2026: "Aprovo as 8")** — as 8 recomendações abaixo valem como estão. O
> CLAUDE.md (item 3 da conferência do Mobile) foi atualizado na mesma entrega da E1.

1. **Aprovar a mudança da regra** "celular só leitura" para quem tiver o nível "Consulta e análise"?
2. **Teto de pessoas:** 3 (recomendado)?
3. **Validade da permissão:** 90 dias (recomendado)?
4. **Validade da liberação de um processo:** 7 dias (recomendado)?
5. **Face ID de novo para alterar:** a cada 15 minutos (recomendado)?
6. **Começar pelo Slot 5** (recomendado: é o que está em uso e já tem a proteção contra gravação por cima)?
7. **PDF no celular:** fora da primeira versão (recomendado)?
8. **Quem pode liberar um processo:** só o analista dono do processo e o Administrador (recomendado)?

## 7. Contribuinte — por que fica por último e como seria

Abrir o URBIS para o público é **outro nível de risco**: qualquer pessoa do mundo, inclusive
robô. Se um dia for feito:
- endereço e programa **separados** do URBIS interno, sem login e sem acesso a nenhuma rota
  interna;
- consulta só por **número do processo + código de verificação** impresso no documento (não dá
  para "chutar" números em sequência);
- devolve **só** situação e datas. Nada de nome, CPF, endereço, documentos ou analista;
- limite forte de consultas por endereço de rede, e verificação "não sou robô";
- só depois da Fase S concluída e auditada.

---

## 8. Estética do MOBILE (mantida da v0.1)

- Cores e temas do URBIS (claro/escuro). Antes de usar, corrigir as variáveis que faltam em
  `globals.css` (`--surface`, `--success-bg`, `--error-bg`, `--primary`).
- Barra de abas embaixo: Início · Buscar · Pilha · Painel · Mais.
- **Tela do cadeado**: logo do URBIS embaçada ao fundo + botão grande "Entrar com Face ID".
- Ficha-resumo com selo colorido da situação, linha do tempo e botão "Compartilhar".
- Botões ≥ 44 pt, fonte ≥ 16 px, respeito ao entalhe do iPhone; ícones gerados de
  `public/logo_urbis.png` (1024×1024).
- Protótipo visual para o Fábio aprovar antes de programar.

## 9. Página MOBILE (botão no fim da Home)

- **No computador (logado):** explicação curta + botão "Cadastrar meu celular", que mostra o QR
  de uso único + endereço oficial por extenso + aviso "o acesso do celular só é liberado por este QR; nunca digite a senha do URBIS em
  página aberta por link recebido".
- **No iPhone:** abrir no Safari → Compartilhar → "Adicionar à Tela de Início" → abrir pelo
  ícone → Face ID.
- **No Android:** abrir no Chrome → "Instalar URBIS" → abrir pelo ícone → digital.
- **Se o mobile estiver desligado** para aquele usuário: "o acesso pelo celular ainda não foi
  liberado para você — fale com o administrador".

---

## 10. Riscos que sobram (sem mágica)

- **Quem souber a senha do celular** passa no lugar do Face ID. Mitigação: sessão de 12h, alarme,
  derrubar de longe.
- **Android com o URBIS completo aberto no Chrome**: hoje já é possível logar o URBIS inteiro pelo
  navegador do celular, com 30 dias de login. O mobile não cria esse risco, mas não o resolve
  sozinho. Decisão sua: aceitar, ou encurtar o login do computador quando o aparelho for celular
  (detecção imperfeita).
- **Passkey sincroniza pelo iCloud/Google** entre os aparelhos do próprio dono. É conforto, mas
  significa que o iPad do dono também abre. Pode-se exigir aparelho cadastrado mesmo assim.
- **Face ID não testado em app instalado**: por isso a Fase 0 existe. **Não há plano B
  definido** (v0.5): a ideia anterior de um PIN de 6 dígitos próprio do URBIS foi retirada,
  porque um PIN próprio traz riscos novos (adivinhação, guarda do PIN, bloqueio por tentativas)
  e precisaria de uma análise de segurança específica. Se a passkey falhar no iPhone, o
  plano volta para decisão antes de seguir.

---

## 11. Decisões que são suas

> **DECIDIDO (Fábio, 20/11/2026: "concordo com tudo")** — aceitas as recomendações abaixo nos itens
> 1 a 10 e 12: Fase S antes de tudo; sessão do celular 12h; Face ID de novo após 5 min parado;
> aparelho novo com aprovação do admin no piloto; piloto só Fábio + 1 gestor; nome do requerente
> escondido ("toque para ver"); tag de prioridade só depois do piloto; marca d'água com o nome do
> usuário; contribuinte fora por enquanto; login do Chrome no Android aceito como está; fotos, voz
> e contribuinte com decisão própria depois do piloto.
> **Item 11 (domínio) — resposta do Fábio, 20/11/2026:** "esse programa nunca pertencerá à
> prefeitura… se for vendido será vendido para os servidores". Logo, **o domínio nunca será da
> prefeitura**; qualquer domínio é do Fábio/dos servidores. Resta só escolher QUAL domínio dele
> (o endereço atual de hospedagem ou um próprio), e isso precisa estar fixado antes da primeira
> passkey — trocar depois obriga todo mundo a recadastrar.
> **Item 11 FECHADO (Fábio, 17/12/2026: "Usar Railway"):** domínio definitivo das passkeys =
> `urbis-production.up.railway.app`. Sem custo. Risco aceito: mudar de hospedagem ou renomear o
> serviço na Railway inutiliza as passkeys e obriga todos a recadastrar; domínio próprio fica como
> opção futura (o endereço antigo pode seguir junto, mas as passkeys não migram).

1. **Fase S antes de qualquer coisa do mobile?** (recomendado: sim, sem exceção)
2. **Duração da sessão do celular**: 12h (recomendado), 8h ou 24h?
3. **Face ID de novo após quanto tempo parado**: 5 min (recomendado)?
4. **Aparelho novo precisa de aprovação do admin?** (recomendado no piloto)
5. **Quem entra no piloto**: só você + 1 gestor (recomendado)?
6. **Nome do requerente no celular**: escondido com "toque para ver" (recomendado) ou nunca?
7. **Tag de prioridade pelo celular**: (v0.5) a primeira versão já é só leitura; a pergunta
   passa a ser se a tag merece, depois do piloto, a avaliação de segurança própria.
8. **Marca d'água com nome do usuário** nas telas de processo?
9. **Contribuinte** no plano (Fase 6) ou fora por enquanto?
10. **Login do Chrome no Android**: aceitar como está ou encurtar (seção 10)? (v0.6: pela regra
    da seção 0, a recomendação passa a ser **aceitar como está** — encurtar exigiria detectar
    celular no login comum, com risco de errar e deslogar quem está no computador.)
11. **Domínio definitivo** antes das passkeys: (20/11: nunca da prefeitura) domínio próprio do Fábio agora, ou fixar o
    atual sabendo que trocar depois obriga todo mundo a recadastrar? (v0.4)
12. **Fotos, voz e contribuinte**: cada um vira decisão própria **depois** do piloto, não agora?
    (v0.4, recomendado)

---

## Fontes da pesquisa (25/10/2026)

- Supabase — passkeys em beta: https://supabase.com/changelog/46458-passkeys-for-supabase-auth-beta
- Supabase — documentação de passkeys (experimental): https://supabase.com/docs/guides/auth/auth-passkeys
- Alerta de segurança (correção publicada em 05/06/2026, commit `7e6f2e4`; conferido em 25/10): https://red.anthropic.com/2026/cvd/findings/ANT-2026-0JJXMV3G
- Supabase — trocar o domínio (RP ID) inutiliza as passkeys: https://supabase.com/docs/guides/auth/passkeys
- Especificação WebAuthn (credenciais sincronizáveis, formas de verificação): https://www.w3.org/TR/webauthn-3/
- MDN — limites do cache HTTP: https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching
- passkeys.dev — iOS: https://passkeys.dev/docs/reference/ios
- Fórum Apple — Face ID em web app (sem resposta): https://developer.apple.com/forums/thread/848271

---

## Histórico de versões

| Versão | Data | O que mudou |
|---|---|---|
| 0.1 | 25/10/2026 | Primeiro plano, só planejamento. |
| 0.2 | 25/10/2026 | Replanejado com foco em segurança a pedido do Fábio: estado medido hoje (seção 2), mapa de ameaças, 10 camadas de trava, Face ID/digital por passkey própria (não o beta do Supabase), nova Fase S e Fase 0 de prova em iPhone real, riscos que sobram, 10 decisões. Nada implementado. |
| 0.3 | 25/10/2026 | Seção 6.1: a IA escolhe o modelo por fase (sessão maestro em Opus abre cada fase no modelo da tabela; Opus no que tranca e nas revisões, Sonnet nas telas); limite registrado: sessão não troca o próprio modelo, e subir para Opus pede um clique do Fábio. |
| 0.4 | 25/10/2026 | Revisão crítica trazida pelo Fábio (ChatGPT), conferida ponto a ponto no código e nas fontes. Os 5 pontos procedem: (1) "só consulta" precisa ser imposto no `autenticar()`, para todas as rotas; (2) QR não barra senha roubada → aprovação do admin obrigatória no piloto, confirmada por fora; e **achado real: `autenticar()` não confere `status` Ativo** (entra na Fase S); (3) passkey não prova rosto nem aparelho; (4) "nada fica no aparelho" vira "minimizar", medido; (5) domínio definitivo antes das passkeys, e o alerta do Supabase tem correção (05/06), então a escolha passkey do Supabase × própria vai para a Fase 0. Piloto reduzido: 2 pessoas, número exato, resumo mínimo, só leitura. |
| 0.5 | 25/10/2026 | Segunda revisão trazida pelo Fábio (ChatGPT), os 4 pontos conferidos e procedentes: (1) regra de ouro precisada — **a primeira versão é só leitura**, e toda função que altera dado (tag, foto) exige avaliação de segurança própria; a regra cobre a sessão do Mobile, não o URBIS completo aberto no navegador do telefone; (2) frases que prometiam demais corrigidas: o QR cadastra o acesso mas não é a única forma de instalar; "sair apaga tudo" e "a foto não fica no rolo" viram tentativas medidas, não garantias; o aviso "tela para computador" é conforto, não trava; (3) "zero método sem login" virou **nenhuma rota sensível sem autenticação e autorização + lista fechada de exceções públicas**, e no piloto o CPF sai da resposta por completo; (4) a Fase 0, isolada e sem dado real, pode correr antes ou junto da Fase S (que segue obrigatória antes de liberar a usuários), e o PIN de 6 dígitos como plano B foi retirado. |
| 0.6 | 25/10/2026 | Nova seção 0, regra acima de todas, pedido do Fábio: **o Mobile não pode atrapalhar o URBIS em NADA; a prioridade é o Mac/PC**. Portão novo em toda fase ("o computador continua igual"); itens da Fase S que tocam o computador listados com o efeito de cada um; CSP entra primeiro só avisando; sessão de 30 dias e saída por inatividade do computador ficam como estão; decisão 10 recomendada como "aceitar". Mesma regra no CLAUDE.md. |
| 0.7 | 20/11/2026 | Decisões 1-10 e 12 registradas (aceitas as recomendações); 11: domínio nunca será da prefeitura (programa é do Fábio/servidores), falta escolher qual domínio dele. Só texto, nada implementado |
| 0.8 | 17/12/2026 | Seção 6.2: Fase S no código (PRs #88-#95, tabela de tentativas aplicada) e Fase 0 provada num iPhone real — instala, Face ID abre, derrubar de longe funciona, nada fica no aparelho; achados: passkey vai para o iCloud e o app instalado não avisa a volta à tela |
| 0.9 | 17/12/2026 | Decisão 11 fechada: passkeys no domínio da Railway (`urbis-production.up.railway.app`), risco de recadastro em troca de hospedagem aceito |
| 1.0 | 18/12/2026 | Seção 6.3: Fase 1 no código (QR, aprovação, Face ID, sessão de 12h, derrubar, interruptor geral desligado), 58 testes de ataque e fluxo. `autenticar()` não precisou mudar: cookie próprio do celular. Migration ainda não aplicada |
| 1.1 | 18/12/2026 | Fase 1 em produção e provada no iPhone (6.3). Fase 2 no código (6.4): resumo mínimo por número exato, requerente em "Tocar para ver", limite de consultas, marca d'água; igual à Pilha nos 103 processos |
| 1.2 | 18/12/2026 | Fase 2 em produção. Campo do número sem vírgula: pontos e traço entram sozinhos (103 de 103 números reais saem iguais aos do URBIS) |
| 1.3 | 18/12/2026 | Consulta de processo real conferida no iPhone. Busca passa a comparar só os dígitos, sem depender do formato do número, e o assunto vem sempre do cadastro (pedidos do Fábio) |
| 1.4 | 18/12/2026 | Camada 9: avisos de segurança ao Administrador na Home e na página MOBILE. Tentativa de celular não reconhecido passa a ficar no MAP. 104 provas |
| 1.5 | 23/12/2026 | Seção 6.5: plano da Fase E (análise pelo celular), pedido do Fábio. Três níveis de acesso, liberação por processo no computador, proteções, falhas corrigidas, ideias novas, etapas E1-E6 e 8 decisões. Nada implementado |
| 1.6 | 23/12/2026 | Fábio aprovou as 8 decisões da Fase E. Etapa E1 no código: três níveis, teto de 3, validade de 90 dias, interruptor próprio desligado, avisos. CLAUDE.md atualizado com a exceção aprovada |
| 1.7 | 23/12/2026 | E1 em produção. E2 no código: liberação por processo no MAC do Slot 5, selo na Pilha, liberação que acaba sozinha; manuais do Slot 5 atualizados |
| 1.8 | 23/12/2026 | E2 em produção. E3 no código: fila e análise no celular, só para ver, com as mesmas travas de nível, liberação, MAP e limite |
| 1.9 | 23/12/2026 | E3 em produção. E4 no código: marcar pelo celular, ver e desfazer no computador, tabela mobile_alteracoes |
