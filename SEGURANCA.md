# Segurança e privacidade

> Escrito em 19/09/2026. **Não sou advogado.** As referências legais foram
> pesquisadas e conferidas, mas antes de abrir para o público paguem uma revisão
> jurídica — é barato perto da multa.

## O que já está feito

- Assinatura `X-Hub-Signature-256` conferida sobre o corpo cru, com comparação de tempo constante
- Segredos no Secret Manager, nunca no código nem no git (`.gitignore`, `.gcloudignore`)
- Projeto Google isolado, sem nada em comum com o Minha Lida
- Zero dependências de terceiros no servidor — nenhuma superfície de cadeia de suprimentos
- Log sem conteúdo: telefone mascarado, texto do gasto só com `LOG_CONTEUDO=1`
- Menor de idade não é usuário (ver [PLANOS.md](PLANOS.md))
- **Entrar no site sem senha**: link mágico no chat (uso único, 10 min) ou
  código de 6 dígitos mandado no WhatsApp (uso único, 5 min). O código fica
  guardado só como hash amarrado à linha, 5 erros o queimam, e há teto de
  pedidos por pessoa (3 a cada 15 min) e por IP (12 por hora). Pedir código
  responde **a mesma tela** exista ou não o cadastro: a página não serve para
  descobrir se um número é cliente. Formulário de outro site é recusado pela
  conferência de origem, e o cookie de sessão é `HttpOnly; Secure; SameSite`
- **Entrar com e-mail e senha**: quem ligou o app autenticador passa pela
  segunda etapa com o código do app (`mfa.js`). O código no WhatsApp para todo
  login (29/10/2026) foi **desligado em 25/11/2026**: o Zappy não vai depender
  do WhatsApp por enquanto, e sem o modelo de autenticação aprovado na Meta o
  código não chegava. O envio (`codigo-telefone.js`, `mandaCodigoDoDesafio`)
  continua no código para quando voltar (`SEGUNDA_ETAPA_SEMPRE` em `mfa.js`).
- **Contador e parceiros** entram em `/parceiro/entrar` com e-mail e senha
  (`parceiro-acesso.js`; o código no WhatsApp foi desligado em 25/11/2026). A
  primeira senha nasce do link secreto do painel (gerado no console); depois
  disso o link não abre mais o painel — um link novo do console só serve para
  criar outra senha. Sessão de 12 h, cookie `Path=/parceiro; HttpOnly; Secure;
  SameSite=Strict`, e todo POST confere a origem.

## A sutileza que muda o regime legal

**Dado financeiro não é "dado sensível" na LGPD.** O Art. 5º, II lista: origem racial, convicção religiosa, opinião política, filiação sindical, dado de saúde ou vida sexual, genético, biométrico. Saldo e gasto não estão lá.

**Mas o nosso produto captura dado sensível sem querer:**

| Lançamento | O que revela |
|---|---|
| "Dentista 300", "consulta 250", "farmácia 80" | **dado de saúde** |
| "psicólogo 200", "terapia" | **dado de saúde** |
| "dízimo 400", "igreja" | **convicção religiosa** |
| "contribuição sindical" | **filiação sindical** |

As categorias Médico, Dentista e Saúde do [PLANOS.md](PLANOS.md) são, na prática, um cadastro de tratamento de saúde da família.

**Consequências práticas:**

- Dado sensível não pode ser usado para nada além do que a pessoa contratou. **Nunca** para treinar modelo, gerar recomendação comercial, segmentar ou vender.
- O compartilhamento dentro da casa precisa ser deliberado: "Dentista R$ 300" visível para o cônjuge revela tratamento. A chave **casa / meu** já resolve — desde que o padrão de um lançamento de saúde seja pensado, não automático.
- Vale evitar guardar a descrição livre quando ela não é necessária. Categoria + valor + data respondem quase tudo; "consulta com Dr. X" não acrescenta nada e aumenta o dano de um vazamento.

## O dado financeiro em si: o que guardamos e o que pode dar errado

**O que NÃO guardamos** (e isso elimina a classe de ataque mais óbvia): senha de banco, número de cartão, qualquer forma de movimentar dinheiro. Sem Open Finance, ninguém rouba dinheiro através do sistema.

**O que guardamos:** histórico de lançamentos (valor, data, categoria, estabelecimento), renda declarada, quem pagou o quê, faturas e vencimentos.

### Os dois danos reais

**1. Chantagem e constrangimento.** Histórico de gastos é íntimo: para onde a pessoa vai, com quem, o que compra, que remédio toma, quanto deve. Vazamento aqui não tira dinheiro de ninguém — destrói a vida de alguém.

**2. Golpe dirigido — específico deste produto.** Com os nossos dados, o golpista sabe o telefone, o nome, quanto a pessoa ganha, que dia o salário cai e quanto vence dia 10:

> *"Olá, Camila. Sobre a fatura de R$ 3.842 que vence dia 10..."*

Nossos dados transformam golpe genérico em golpe sob medida.

**Consequência de produto:** mandando mensagem financeira no WhatsApp, treinamos o usuário a confiar em mensagem financeira no WhatsApp. Compensar declarando desde o primeiro dia o que **nunca** fazemos — nunca pedimos senha, código, dado de cartão, nem mandamos link de pagamento — para que a mensagem falsa se denuncie sozinha.

### A foto da fatura é o artefato mais perigoso

Tem nome, final do cartão, limite e a lista inteira de compras do mês numa imagem só. Maior dano por kilobyte do produto.

**Regra: extrair e apagar.** A imagem vira linhas no banco e morre — não fica em disco, não vai para bucket, não é reenviada. Número de cartão lido por engano é descartado antes de gravar.

**Feito (`src/midia.js`, `src/leitura.js`):** o arquivo é baixado da Meta para a memória, vai em base64 para a leitura e é descartado. O esquema da saída estruturada **não tem campo** para número de cartão, CPF, CNPJ, chave Pix, código de barras ou endereço — o que não é pedido não volta (testado: `testes/leitura.test.mjs`, e numa leitura real a fatura de teste não devolveu o final do cartão nem a linha digitável). Logs registram tipo e tamanho, nunca conteúdo.

### Cifrar: o que dá e o que não dá

Cifrar tudo na aplicação é **incompatível com o produto** — não se soma valor cifrado nem se agrupa por categoria cifrada.

| Campo | Tratamento |
|---|---|
| Descrição livre | **cifrar na aplicação** — maior dano, menor utilidade analítica |
| Valor, data, categoria | em claro; o produto vive deles |
| Tudo | cifrado em repouso pelo provedor (protege disco roubado, não dump vazado) |

### O caminho real de invasão é o link do painel

Não atacam o banco: atacam o link mágico, que transforma "tenho o número dela" em "vejo tudo dela". Uso único, validade curta, amarrado ao telefone que pediu, sessão com prazo, "sair de todos os aparelhos".

### O acesso que já existe: o seu

Você pode ler o gasto de qualquer pessoa. É o maior risco concreto de um produto de um fundador só. Mínimo: painel administrativo mostra **agregados, nunca lançamento individual**; consulta direta em produção é exceção registrada, não rotina.

### O acesso do escritório de contabilidade (`/escritorio`)

O contador só vê a empresa que **o titular aceitou**, e só até onde ele deixou:

- **Uma única regra**: `autoriza()` (`src/escritorio/autoriza.js`) decide e `empresasVisiveis()`/`selosVisiveis()` listam com o MESMO predicado SQL. Vale só com usuário e escritório ativos, vínculo `ativo` e não expirado, escopo pedido dentro dos escopos do vínculo e, para o auxiliar, empresa atribuída (e nunca `fechar`). Nada é guardado em cache: pausar, revogar, expirar ou suspender valem na requisição seguinte.
- **Gateway**: só `src/escritorio/dados.js` chama módulo de dado de empresa; recebe o selo (objeto congelado, emitido só por `autoriza`) e grava a trilha ANTES de devolver o dado (se a trilha falhar, nada sai: 503). Há teste estático para isso.
- **Negação uniforme**: empresa inexistente, de outro escritório, pendente, pausada, revogada, expirada, escopo curto ou auxiliar sem atribuição respondem o MESMO 404, no id da URL e no corpo do POST. Teste: `testes/escritorio-isolamento-banco.test.mjs`.
- **Anti-enumeração do pedido por CNPJ**: a resposta é idêntica exista ou não a empresa; o escritório não lista os pedidos feitos; 10 pedidos por usuário/dia, 30 por escritório, 20 CNPJs por envio, 3 negações bloqueiam o par por 30 dias; o pedido expira em 15 dias.
- **Quem decide na empresa**: só o titular convida, aprova, nega, pausa, retoma e revoga (outro cargo recebe 403; vínculo de outra empresa, 404). O convite é um token de uso único de 7 dias (só o hash no banco). Aprovar pode reduzir o escopo, nunca ampliar o pedido.
- **Trilha** append-only (o banco recusa UPDATE/DELETE), agrupada por dia, visível só para a empresa dona dela e para o escritório que acessou.
- **Links `/c/`** de parceiro contador exigem vínculo vivo e escritório ativo; revogar encerra os links. POST do mapa e de fechar conferem a Origin.
- **CSV da carteira** neutraliza `= + - @` (injeção de fórmula).

### Provedor de IA

A fatura vai para um modelo. Exigir garantia contratual de que o conteúdo **não é usado para treino**, e mandar o mínimo necessário. O que der para resolver sem modelo — QR code de nota, código de barras de boleto — não passa por IA nenhuma.

**Hoje:** foto e PDF vão para a Anthropic (Claude); áudio, para a Groq (Whisper). Texto escrito não passa por nenhum dos dois. A política de privacidade lista os dois como operadores nos EUA (LGPD art. 33) e a versão dos termos mudou (`2026-09-21`), então quem já usava aceita de novo antes de continuar. **Pendente (você):** conferir nos termos comerciais da Anthropic e da Groq a retenção e o não uso para treino, e guardar a prova.

## Base legal: contrato, não consentimento

Para o serviço que a pessoa assinou, a base é **execução de contrato** (Art. 7º, V) — não consentimento. Isso importa porque consentimento pode ser revogado a qualquer momento e derrubaria o serviço.

Consentimento fica só para o que é opcional: marketing, novidades, pesquisa.

Para os **dados sensíveis** acima, a base do Art. 11 mais provável é o consentimento específico e destacado — outro motivo para tratar saúde com cuidado próprio.

## Antes do primeiro usuário real

- [x] **Revisão 1** — conferido em 22/09: não contém o `.env.local`; nada a apagar ([INFRA.md](INFRA.md))
- [x] **Termos de uso e Política de privacidade** — `/termos` e `/privacidade` (`src/juridico.js`), escritos a partir do que o sistema faz. Faltam os dados do responsável (`CONTROLADOR_NOME`, `CONTROLADOR_DOCUMENTO`, `CONTATO_EMAIL`); sem eles a página se declara preliminar. **Revisar com advogado antes de abrir para clientes.** Hoje nenhuma IA de terceiros é usada — se passar a ser, a política muda antes
- [x] **Canal de contato do titular** — `privacidade` e `pedido: …` no WhatsApp; os pedidos ficam em `solicitacao` com prazo de 15 dias (`npm run solicitacoes`). Como agente de pequeno porte você não é obrigado a nomear encarregado (Resolução CD/ANPD nº 2/2022), **mas é obrigado a oferecer um canal de comunicação**. Nomear conta como boa prática e pesa a favor numa eventual sanção.
- [x] **Aceite dos termos como portão** — primeiro passo do cadastro, antes até do nome; quem já tinha conta aceita no próximo lançamento; data e versão ficam em `pessoa` e `casa`
- [x] **Processo de exclusão que funciona** — "apagar meus dados" + confirmação digitada "APAGAR TUDO"; apaga a casa em cascata, a conversa e o contador de uso. Cópias de segurança do provedor: prazo declarado em `RETENCAO_BACKUP_DIAS` — **confira o "history retention" do seu plano no Neon**
- [x] **Exportação dos dados** — "exportar meus dados" manda link para `/exportar`: arquivo JSON completo (com a descrição decifrada) e as planilhas de cada relatório
- [x] **Limite de mensagens por conta** — 200 por dia (`uso`)
- [ ] **Verificação do negócio na Meta** e conformidade com a WhatsApp Business Policy

## O que falta no código

**Painel por link mágico** (desenho em [PRODUTO.md](PRODUTO.md)): link de uso único, validade curta (10 min), amarrado ao telefone que pediu; sessão com prazo e botão de sair; "sair de todos os aparelhos".

~~**Estado e dedupe fora da memória**~~ — feito: conversa e `mensagem_vista` no banco.

~~**Limite por número**~~ — feito: 200 mensagens por dia.

~~**Banco:** usuário da aplicação sem permissão de DDL~~ — feito: produção conecta como `app_financas` (só lê e grava dados; criar, alterar e apagar tabela são recusados — `npm run usuario-app` testa isso antes de guardar a URL). O dono do banco fica só para migração, rodada daqui. Conexão só por TLS.

**Retenção de log:** reduzir o prazo do Cloud Logging (hoje 30 dias). Os logs já não trazem conteúdo: erro vai para o log só com código, tipo e ponto do código (`src/log.js`), e telefone só com os 4 últimos dígitos. Reduzir apaga logs antigos — comando no README, para você rodar.

~~**Descrição livre:**~~ — decidido e feito: guarda, **cifrada** (AES-256-GCM, `src/cifra.js`), chave `DESCRICAO_CHAVE_1` no Secret Manager. Um dump do banco entrega "R$ 1.200, estrutura, dia 10", não "aluguel". Só a descrição do gasto: é ela que diz o que é cada conta a pagar.

## Se vazar: o prazo é de 3 dias úteis

Resolução CD/ANPD nº 15/2024: o controlador comunica **à ANPD e aos titulares afetados em até 3 dias úteis** contados de quando confirmar que o incidente atingiu dados pessoais. Só é obrigatório para incidente que possa causar **risco ou dano relevante**.

Ter isso escrito antes vale mais que ter depois:

1. Quem decide que é incidente (você)
2. Como se corta o acesso: revogar token do usuário do sistema na Meta, rotacionar segredos, derrubar a revisão
3. Que dados foram atingidos e de quantas pessoas
4. Texto pronto para avisar o titular pelo WhatsApp
5. Formulário da ANPD

## Governança mínima que cabe numa pessoa

- **Registro de operações de tratamento** (Art. 37) — uma tabela: que dado, base legal, finalidade, prazo, com quem compartilha
- **RIPD** — relatório de impacto. Recomendável aqui pelo dado sensível embutido
- **Contrato de operador** com quem processa por você: Google, Neon, Meta, provedor de IA
- **Acesso ao banco de produção só por você**, com conta de serviço separada da sua conta pessoal
- **Rotação de segredo** com data marcada, e imediata se alguém sair do projeto

## Princípio que resolve a maioria das dúvidas

**O dado que você não guarda não vaza, não precisa ser apagado e não entra em relatório de incidente.**

Antes de cada campo novo, a pergunta é: *isso termina num número que a pessoa decide?* Se não termina, não guarda. É a mesma régua de escopo do produto, aplicada à privacidade.

## Fontes

- Resolução CD/ANPD nº 15/2024 (incidentes): https://www.gov.br/anpd/pt-br/assuntos/noticias/anpd-aprova-o-regulamento-de-comunicacao-de-incidente-de-seguranca
- Resolução CD/ANPD nº 2/2022 (pequeno porte): https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd/resolucao-cd-anpd-no-2-de-27-de-janeiro-de-2022
- Comunicação de incidente — canal ANPD: https://www.gov.br/anpd/pt-br/canais_atendimento/agente-de-tratamento/comunicado-de-incidente-de-seguranca-cis
