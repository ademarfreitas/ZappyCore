# Zappy Core

Gestão financeira pessoal, da casa e do MEI, lançada pelo WhatsApp.

| | |
|---|---|
| O produto | [PRODUTO.md](PRODUTO.md) |
| Planos (Pessoal, +Empresa Plus, +Empresa Pro) | [PLANOS.md](PLANOS.md) — a regra está em `src/planos.js` |
| Plano Empresa (ERP) | [ERP-EMPRESA.md](ERP-EMPRESA.md) |
| Estudo do caso família | [ESTUDO-FAMILIA.md](ESTUDO-FAMILIA.md) |
| Concorrentes | [CONCORRENTES.md](CONCORRENTES.md) |
| Segurança e privacidade | [SEGURANCA.md](SEGURANCA.md) |
| Infraestrutura e projeto Google | [INFRA.md](INFRA.md) |
| Número de teste da Meta | [SETUP-META.md](SETUP-META.md) |
| Notas fiscais (NF-e, NFC-e, NFS-e) | [FISCAL.md](FISCAL.md) — conta e conexão na Focus NFe: [SETUP-FOCUS.md](SETUP-FOCUS.md) |
| Assinatura paga (Asaas), indique e ganhe, lembrete do fim do teste, depoimentos | [ASSINATURA.md](ASSINATURA.md) |
| Contador e impostos (MEI, Simples, carnê-leão, IR do dono, pacote e link do contador) | [CONTADOR.md](CONTADOR.md) |
| PDV — frente de caixa (código de barras, troco, Pix, cartão, caderneta, turno do caixa) | [PDV.md](PDV.md) |
| Layout do painel | `design/project/` |
| Ficha do cliente (proposta) e carteira de cobrança (feita) | [PROPOSTA-CLIENTE-COBRANCA.md](PROPOSTA-CLIENTE-COBRANCA.md) |

Estado: **rodando de ponta a ponta** — webhook, parser, banco no Neon, painel web
com entrada por link mágico. Fuso de São Paulo em todos os três relógios.
1.716 testes passando, incluindo uma varredura por propriedade, fuzzing e
concorrência (`npm run teste:pesado`), validada por teste de mutação.

https://financas-262049991504.southamerica-east1.run.app

## Rodar

```
npm run dev       # lê .env.local, sobe em http://localhost:8080
npm run teste     # 916 testes offline, sem tocar no banco nem na Meta
npm run segredos  # manda o .env.local para o Secret Manager do projeto ativo
npm run publicar      # publica no Cloud Run (segredos + configurações públicas do .env.local)
npm run migrar        # migrações, com o dono do banco
npm run chave         # chave da cifra da descrição — cria uma vez, nunca troca por cima
npm run usuario-app   # usuário do banco sem permissão de estrutura, testado antes de guardar
npm run solicitacoes  # pedidos de titular (LGPD) em aberto
npm run plano -- <final-do-telefone> [pessoal|plus|pro] [--ciclo mensal|anual] [--ate AAAA-MM-DD]   # vê/muda o plano
npm run limpa-teste -- <final-do-telefone>   # mostra/apaga os dados de demonstração
npm run entrar -- <final-do-telefone> [--local]   # link que entra no painel sem passar pelo WhatsApp (teste)
```

## Testes

```
npm run teste         # exemplos, offline — rápido, roda a cada mudança
npm run teste:banco   # 635 testes contra o Neon de verdade
npm run teste:pesado  # a varredura: propriedade, fuzzing, concorrência, injeção
npm run mutantes      # estraga o código de propósito e cobra que a suíte reclame
```

**QA com volume** (antes de uma publicação grande), numa empresa descartável
marcada com o telefone `5500000000001`:

```
node --env-file=.env.local scripts/estresse.mjs --meses 6   # 6 meses de movimento pelas funções reais
node --env-file=.env.local scripts/auditoria.mjs             # os números recalculados por SQL independente
node --env-file=.env.local scripts/varredura.mjs             # aditividade, estabilidade, desfazer, idempotência
node --env-file=.env.local scripts/ambiguidade.mjs           # homônimos: nunca baixar na conta errada
node --env-file=.env.local scripts/qa-web.mjs --saida r.json # o site e o WhatsApp usados centenas de vezes
node --env-file=.env.local scripts/estresse.mjs --limpar     # apaga a empresa de teste
```

`qa-web.mjs` sobe o servidor de verdade (com o WhatsApp simulado) e roda cerca
de 80 cenários: cadastro em massa, ficha, vendas, receber/pagar com
concorrência e clique duplo, mensagens pelo webhook, todos os Excel/CSV
conferidos contra a tela, varredura de páginas, e segurança (sessão, CSRF,
acesso cruzado entre empresas, upload). Leva ~45 min daqui (banco remoto).

`teste:pesado` não testa exemplos, testa **leis** — coisas que têm que valer para
qualquer entrada. Ele gera milhares de casos sozinho e, quando acha uma falha,
encolhe o caso até o menor que ainda quebra.

| Bloco | O que ele cobra |
|---|---|
| 1 propriedade | todo valor escrito em pt-BR volta igual do parser |
| 2 fuzzing | 2.400 frases de lixo, emoji e byte nulo — nada pode derrubar o parser |
| 3 metamórfico | "pro", "pra" e "para" têm que dar o mesmo cliente |
| 4 propriedade | soma das parcelas fecha com o total; DRE fecha; margem e markup batem |
| 5 concorrência | entrega repetida da Meta, clique duplo no link, venda simultânea |
| 6 modelo | um espelho em memória contra o banco real, 40 operações sorteadas |
| 7 invariante | recalcula tudo do zero em SQL e compara com o painel |
| 8 saída | nenhum `undefined`/`NaN` chega ao WhatsApp ou ao painel |
| 9 isolamento | a conta de um assinante nunca pode aparecer na do outro |
| 10 concorrência | dois "recebi 300" ao mesmo tempo não podem sumir com 300 |
| 11 webhook | assinatura forjada, corpo deformado, corpo gigante, travessia de caminho |
| 12 injeção | nome de cliente é texto livre e vai para o HTML do painel |
| 13 caixa | saldo informado anda certo com venda, gasto, prazo e pagamento parcial |
| 14 relatórios | sem login não abre; link mágico não redireciona para fora; nada de outra conta |
| 15 WhatsApp | pelo webhook: cadastro, entrada, venda que baixa, "chegou 300" como dinheiro, ordem entre dois servidores |
| 16 titular | aceite dos termos como portão, descrição cifrada, exportar, pedido de contato, apagar tudo |
| 17 planos | Pessoal trancado no WhatsApp e no site, limite que não perde dado, mudou o plano = vale na hora |

`npm run mutantes` responde a pergunta que a suíte verde não responde: *ela
está verde porque está tudo certo, ou porque ela não olha para nada?* Cada
mutante é um bug plantado de propósito. Mutante que **sobrevive** é um teste que
falta.

## O painel

Três partes, nesta ordem, porque é a ordem das decisões:

1. **O que fazer agora** — no máximo três conclusões, urgente antes de atenção,
   dentro do nível por dinheiro em jogo.
2. **Daqui pra frente** — caixa das próximas 13 semanas (só o que está
   contratado; vencido a receber fica fora), quem deve com o jeito que costuma
   pagar e a cobrança pronta para copiar, meta do mês (ponto de equilíbrio),
   dependência de clientes (concentração) e ritmo de vendas (anomalia por
   mediana e MAD).
3. **Como foi o período** — o retrovisor, com o seletor de período em cima só
   do que ele filtra.

As medidas estão em `src/analise.js`, todas funções puras. Regra do arquivo:
quando a amostra não sustenta a afirmação, a medida devolve `null` e o painel
mostra um estado vazio que explica o que falta — não um número bonito e errado.

O saldo de caixa é **informado** pelo dono (`meu caixa tem 5000` no WhatsApp).
Sem ele o fluxo parte de zero e o painel não diz "vai faltar", diz "vai sair
mais do que entra". O banco guarda o ajuste, não o saldo (migração 007).

Prévia local com dados reais, sem login: `node --env-file=.env.local scripts/previa.mjs <final-do-telefone>`
(só escuta em 127.0.0.1; `scripts/` não sobe no deploy).

## Planos

Só ERP, para autônomos, micro e pequenas empresas. Quatro planos — **Essencial** (R$ 29,90),
**+Empresa Plus** (R$ 49,90, o recomendado), **+Empresa Pro** (R$ 79,90) e **+Empresa Premium**
(R$ 99,00). Conta nova tem 7 dias do Plus; sem plano ativo, a conta fica **somente leitura**
(vê e exporta, não lança; nada é apagado). Tabela completa em `/planos` e em [PLANOS.md](PLANOS.md).

- O plano é lido **a cada mensagem e a cada página**: mudou o plano, mudou o acesso
  na hora, sem sair e entrar.
- Recurso fora do plano responde o que é, em que plano está e quanto custa — no
  WhatsApp e no site. O site recusa no **servidor** (URL digitada à mão não passa).
- **Plano tranca recurso, nunca dado:** passar do limite de clientes grava a venda
  e avisa. Exportar e apagar os próprios dados valem em qualquer plano (LGPD).
- Conta nova: **7 dias de +Empresa Plus**; depois, Pessoal. Contas que já existiam
  ficaram no Pro, sem vencimento.
- **Mensal ou anual** (`casa.plano_ciclo`, migração 017): o vencimento anda um mês
  ou doze a partir da contratação, e dia que não existe no mês seguinte (31/01)
  cai no último. O site mostra quantos dias faltam — no selo do topo e em
  `/planos`; quem não tem vencimento aparece como "sem vencimento", sem
  contagem inventada.
- Contratar, por enquanto, é `npm run plano`. Quando houver cobrança, o aviso de
  pagamento chama a mesma função (`definePlano` em `src/assinatura.js`), e cada
  troca fica em `plano_historico`.
- No WhatsApp: `planos` ou `meu plano`.

## Áudio e foto

**Áudio:** a nota de voz vira texto (Whisper na Groq, `src/voz.js`) e segue o
caminho de qualquer mensagem escrita — lançamento, cadastro, pedidos. Número
falado vira algarismo ("dois mil e quinhentos" → 2500; "dez e cinco centavos" →
10,05). A resposta começa com o que foi entendido (🎤 _vendi 500 pro João_), na
mesma mensagem: nenhuma mensagem a mais é cobrada.

**Foto ou PDF:** o Claude (`src/leitura.js`) diz o que o documento é e devolve os
números num esquema fixo (saída estruturada). Quem decide o que gravar é o código
(`src/registro-leitura.js`):

| Documento | Vira |
|---|---|
| Nota fiscal, cupom, recibo de compra | gasto pago, na data do documento, com fornecedor e categoria |
| Boleto, conta de luz/água/internet | conta a pagar no vencimento |
| Fatura de cartão | um gasto por compra, todos vencendo no dia da fatura; estorno e pagamento ficam de fora; encargo (IOF, juros, anuidade) vai para impostos e taxas |
| Comprovante de Pix/TED enviado | gasto pago |
| Pix recebido | baixa na conta de quem devia; se ninguém devia, venda recebida |
| Nota emitida pelo próprio negócio | venda (a receber, se tiver vencimento) |

- **Não conta duas vezes:** gasto com o mesmo valor a até 3 dias de um já lançado
  é o mesmo gasto. Na fatura, o repetido é pulado e contado na resposta; no cupom,
  o bot pergunta (_Lançar mesmo assim_).
- **Desfazer:** toda leitura que grava vem com o botão. Apaga só o que aquela
  leitura criou, só da mesma conta, em até 24 horas. Também vale mandar _desfazer_.
- **Nada é guardado:** o arquivo fica na memória só durante a leitura. Número de
  cartão, CPF, chave Pix e código de barras não têm campo no esquema — não voltam.
- **Cota por plano** (conferida antes de chamar o modelo): fotos por mês — Pessoal
  10, Plus 40, Pro 100; áudios, 300 em todos. Uso e tokens de cada conta ficam em
  `uso_ia` (só contagem).

**Custo medido** (Claude Opus 5, esforço baixo, documentos de teste): cupom
~4,5 mil tokens de entrada e ~100 de saída ≈ US$ 0,025; fatura de 1 página ≈
US$ 0,04 (fatura real de 3 a 6 páginas: US$ 0,10 a 0,25). Áudio: ~US$ 0,0002 por
nota de 15 s. O modelo da leitura troca por `MODELO_LEITURA` no `.env.local` (vai
no deploy) — `claude-sonnet-5` custa ~40% do Opus por token.

## Analista com IA

Pergunta livre ("por que vendi menos esta semana?", "qual vendedor dá mais
desconto?", "o que repor antes do sábado?") vai para o analista
(`src/analista/`): o Claude consulta o sistema por ferramentas só de leitura
(vendas por produto, cliente, vendedor, hora e dia; clientes; contas; caixa;
resultado; estoque; PDV; CRM; maquininha), filtradas pela empresa, pelo perfil
de quem pergunta e pelo plano. Toda conta passa pela ferramenta `calcular`, e
todo R$ e % da resposta é conferido contra o que as consultas devolveram;
número sem origem volta para o modelo refazer e, se insistir, sai com aviso.
Pergunta simples ("quanto vendi hoje?") continua na regra fixa, sem custo.
No WhatsApp o analista lembra as últimas 3 trocas por 15 minutos ("e no mês
passado?"). Cota mensal por plano (`limites.perguntas`; `ANALISTA_LIMITE` troca),
contada em `uso_ia.perguntas` com os tokens. Sem `ANTHROPIC_API_KEY`, tudo
segue nas respostas por regra.

As ferramentas cobrem o sistema inteiro: além das de cima, reposição e pedidos
de compra, comissões e metas, orçamentos, funil, notas fiscais, contratos,
fornecedores, estoque entre lojas e a central de ajuda ("como faço…?"). O
prompt diz ao modelo o que o plano da empresa tem e o que não tem.

**Sem chave de IA** (ou cota cheia), o "Pergunte" continua entendendo do jeito
que o dono fala: `src/perguntas-gestao.js` normaliza a frase (abreviação de
WhatsApp, erro de digitação nas palavras-chave) e reconhece CONCEITOS — "o que
mais vendo", "o que mais sai", "meu carro-chefe" e "top 5 itens" são a mesma
pergunta. As respostas (`src/respostas-gestao.js`) usam as mesmas consultas do
analista: ranking de produtos e categorias, o que repor (com quanto comprar),
parados, valor do estoque, ficha de um produto ou cliente, vendedores, formas
de pagamento, dia e hora, ticket, comparativo, descontos, margem, clientes
sumindo/novos, aniversariantes, cashback, comissões e metas, maquininha, PDV,
orçamentos, funil, tarefas, notas, contratos, pedidos de compra e um resumo da
empresa. O "não entendi" mostra exemplos do assunto da frase.

O catálogo completo (`src/perguntas-catalogo.js` + `src/respostas-catalogo.js`,
dados em `src/analista/consultas-catalogo.js`, que também viram ferramentas da
IA) cobre o resto do sistema: produtos em falta, dias de cobertura, curva ABC,
vendidos no prejuízo, custo que subiu, grade (tamanho/cor), trocas, promoções,
lojas e canais, crédito de um cliente, quem paga à vista, quem paga em dia,
ranking de inadimplentes, frequência, campanhas, contas atrasadas e fixas,
aprovações, conciliação, DRE, ponto de equilíbrio, orçado x realizado, projeção
do ano, turnos e anomalias do caixa, operadores, serviços, limite do MEI e
impostos. Também entende prazo ("quem me deve há mais de 30 dias", "como estará
meu caixa em 15 dias", "qual fornecedor pago nesta semana").
`testes/perguntas-catalogo.test.mjs` traz as frases de cada intenção.

## Diário, desfazer e "Pergunte à sua empresa"

Arquitetura e próximas etapas: [ARQUITETURA.md](ARQUITETURA.md).

**Diário de operações** (`src/operacoes.js`, migração 014): cada lançamento
guarda de onde veio (texto, áudio, foto, web), a mensagem original (cifrada,
apagada em 90 dias), como foi entendido e o que mudou. Tudo que a operação cria
leva o `operacao_id`.

| No WhatsApp | O que acontece |
|---|---|
| `desfazer` | mostra o que vai sair e pede confirmação; recusa venda que já recebeu pagamento; devolve o estoque |
| `errei, era 900` · `era pro Pedro` · `errei, venceu 15/08` | desfaz a última e grava de novo com o dado certo (`corrige_id` liga as duas) |
| valor ≥ R$ 20.000, ou 10× o habitual (a partir de R$ 1.000, com 5+ lançamentos) | pergunta antes de gravar |
| `João ainda não pagou os 3500 da nota de agosto` | pergunta a data de vencimento — não assume hoje |
| `quem está inadimplente?` · `quanto tenho pra pagar esta semana?` · `quanto entrou este mês?` | responde com os números do banco (`src/perguntas.js` entende, `src/perguntas-dados.js` responde com SQL fixo); pergunta não entendida recebe exemplos, nunca um chute |
| `se eu contratar alguém por 4 mil…` | simulador (`src/cenario.js`): compara com a projeção real, não grava nada |

No site: campo **Pergunte qualquer coisa** no painel, `/perguntar` e
`/historico` com o botão Desfazer (token anti-CSRF). A exportação de dados
inclui o histórico.

## O site, por dentro

O menu tem uma aba por assunto, na ordem das perguntas do dono:

| Aba | O que tem |
|---|---|
| **Painel** | o que fazer agora, **cobrar**, caixa das 13 semanas, quem te deve, meta do mês |
| **Minha Empresa** | nome, celular, e-mail, endereço e CNPJ — editáveis aqui ou pelo WhatsApp |
| **Minha Equipe** | funcionários (cargo, salário, gasto total com a folha), quem entra no sistema, **+ Adicionar usuário** e a ficha de cada um |
| **Clientes** | quem compra, quanto, como paga e o que está em aberto |
| **Produtos** | preço, custo, margem, estoque, giro e o que está parado |
| **Serviços** | o catálogo do que você faz: preço, como é cobrado (hora, visita, mês…), duração, descrição e quanto vendeu |
| **Minhas Vendas** | cada venda do período com o vendedor, se entrou o dinheiro, vendas por vendedor e os mais vendidos |
| **Orçamentos** | proposta com itens, desconto e condição de pagamento; o cliente aprova por link e vira venda; conversão e expirados |
| **Fornecedores** | quanto você deve a cada um, com cadastro pelo site |
| **Financeiro** | ver abaixo |
| **Estoque** | quanto tem de cada produto e o que repor |
| **Relatórios** | o catálogo, em três grupos: dinheiro, clientes e vendas, produtos e fornecedores |
| **Histórico** | tudo que foi lançado, com desfazer |

Ao lado das abas fica o atalho **Perguntar**. Não é uma caixa de busca: o campo
de pergunta é um só, o grande do painel — dois campos na mesma tela fazem a
pessoa parar para escolher qual dos dois é o certo.

O selo do plano, no alto à direita, mostra **quantos dias faltam** para vencer;
clicando, `/planos` abre com a assinatura na frente da tabela (plano, ciclo
mensal ou anual, preço, data de renovação e quanto do período já passou). O
ciclo fica em `casa.plano_ciclo`; quem não tem vencimento aparece como
"sem vencimento", sem contagem inventada.

### Cobrar

O painel tem um bloco de **carteira de cobrança**, separado de "O que fazer
agora" de propósito: aquele é um motor de prioridade que compara coisas
diferentes (aperto de caixa, teto do MEI, concentração) e corta em três
conclusões; este é uma lista de trabalho e mostra todo mundo.

Dois grupos: **Vencidas** (barro, ordenadas por valor × dias de atraso) e
**Vencem em até 7 dias** (cor neutra — conta em dia não é "atenção"; pintar de
âmbar o que está certo ensina o dono a ignorar âmbar).

Cada linha tem um botão que abre o WhatsApp com a mensagem já escrita
(`textoCobranca`). **Nada é enviado sozinho** — quem aperta enviar é o dono.
Com o telefone do cliente cadastrado, abre a conversa certa; sem ele, abre o
WhatsApp com a mensagem pronta para escolher o contato.

A mensagem diz **do que se trata**: a venda, a data e os produtos de cada conta
em aberto. Cobrar sem dizer de quê faz o cliente responder "que valor?" e a
cobrança vira discussão. Com mais de uma conta vencida, cada uma aparece
separada, com seu valor e seu prazo, e o **total aparece uma vez só**; com uma
conta só não há linha de total, porque o valor já está na frase e repetir
parece cobrança dobrada. O fecho (`fechoDaCobranca`) é o mesmo no painel e no
relatório de inadimplentes — eram duas redações e o cliente recebia uma ou
outra conforme o botão clicado.

O botão passa por `GET /cobrar/<cliente>` antes de ir ao `wa.me`, para a
cobrança **ficar registrada no diário** (`acao = 'cobranca'`). Sem registro, o
dono cobra duas vezes no mesmo dia ou esquece por três semanas. O diário guarda
que cobrou, nunca o texto — a mensagem tem nome e valor devido.

Telefone entra no cadastro: _cadastrar cliente Ademar Freitas telefone 11
99999-8888_. A normalização (`src/telefone.js`) é internacional: número com `+`
mantém o código do país, sem `+` assume Brasil, e telefone fixo não ganha nono
dígito.

No WhatsApp, a mesma carteira responde a **cobrar**.

### Minha Empresa

Nome, celular, e-mail, endereço (um campo só) e CNPJ — ou CPF, para o MEI.
Nenhum é obrigatório: o sistema funciona inteiro sem eles. Servem para a
cobrança assinar dizendo como falar com você, e para o dia em que houver
documento. CNPJ e CPF são conferidos pelo dígito verificador.

A definição dos campos mora em um lugar só (`src/empresa.js`): a aba do site e
o WhatsApp leem de lá o que existe, como validar e como perguntar. Se fossem
duas, o chat aceitaria um CNPJ que a tela recusa.

No WhatsApp, **completar empresa** pergunta um campo por vez ("pular" deixa em
branco, "parar" sai e o que foi respondido fica salvo); **minha empresa** só
mostra o que está guardado. É um fluxo separado do cadastro inicial de
propósito: o cadastro já faz seis perguntas antes da primeira venda, e somar
cinco ali mataria a vantagem de começar a lançar sem preencher formulário.

Na tela, salvar é tudo-ou-nada: com um campo inválido nada é gravado, para a
pessoa não ficar sem saber o que entrou.

### Cadastrar pelo site

As abas **Clientes**, **Produtos** e **Fornecedores** têm o botão
**+ Cadastrar**, que abre o formulário na própria página (`src/cadastro.js`).

| | Obrigatórios | Opcionais |
|---|---|---|
| Cliente | nome, **WhatsApp** | CPF/CNPJ, observação, endereço, cidade, estado |
| Produto | nome, **preço de venda**, **custo** | quantidade, estoque mínimo |
| Fornecedor | nome | telefone, CNPJ, observação, endereço, cidade, estado |

A cidade do cliente sugere os nomes da lista do IBGE (`src/dados/municipios.json`,
servida em `/municipios.js` com cache longo) e grava sempre o nome oficial:
"uberlandia" vira "Uberlândia", e o estado se preenche quando a cidade só
existe em um. O estado é uma lista das 27 UFs, mais "Fora do Brasil".

O formulário é o caminho deliberado, por isso exige mais que o chat. O
WhatsApp do cliente é o que faz a cobrança abrir na conversa certa; o custo do
produto é o que dá margem e lucro (zero vale). No WhatsApp nada mudou:
"vendi 500 pro João" continua sem pedir cadastro. Com erro, o formulário volta
aberto, com o que foi digitado e a mensagem em cada campo. Nome que já existe é
atualizado, nunca duplicado.

**Produto que já existe não é gravado direto: vai para conferência.** Ele é
reconhecido pela mesma regra do chat ("canecas azuis" = "Caneca Azul"), e a
tela mostra qual produto foi achado e o que muda nele.

**E pelo cadastro o estoque só aumenta.** Estoque não se edita, se movimenta —
o Bling separa cadastro de lançamento de estoque pelo mesmo motivo. A
quantidade digitada num produto existente tem duas opções, com a conta na tela:
*chegaram agora* (soma, registrada como entrada) ou *não mexer no estoque*.
Reduzir não é opção: quem digita "20" num produto que tem 30 pode achar que
está informando o total, e aí 10 unidades sumiriam caladas. Nesse caso a tela
avisa e aponta o caminho certo para dar baixa (*contei 20 …* no WhatsApp).
A validação é refeita no servidor ao confirmar — campo escondido é campo que
qualquer um edita no navegador.

### Importar clientes, produtos e fornecedores

As abas **Clientes**, **Produtos** e **Fornecedores** têm *Baixar modelo* e
*Importar planilha*. A planilha também pode ir **pelo WhatsApp**, com a palavra
clientes, produtos ou fornecedores na mensagem (`src/importar.js`, um
importador só para os dois caminhos).

- **Modelo em Excel (.xlsx)**, gerado por `modeloXlsx` (`src/planilha.js`) a
  partir das mesmas colunas que o importador lê (`MODELOS`): o cabeçalho da
  empresa como nas planilhas baixadas, uma coluna por campo (Clientes tem
  endereço, cidade e estado), WhatsApp e CPF formatados como texto, lista de
  estados, número só positivo em preço e estoque, a linha de exemplo, e a aba
  "Como preencher". O CSV com `;` abria tudo na coluna A do Excel em inglês.
- **O próprio .xlsx é importado**, pelo site ou pelo WhatsApp (`csvDoXlsx`):
  acha a aba e a linha dos títulos sozinho, reconhece de que tipo é o modelo
  (modelo de clientes na aba Produtos é recusado) e os avisos apontam a linha
  da planilha. CSV continua valendo; `.xls` antigo e `.ods` recebem a
  explicação de como salvar em .xlsx.
- **Windows-1252 e UTF-8.** O "CSV" comum do Excel no Brasil sai em
  Windows-1252; lido como UTF-8, "João" vira "Jo�o" e vira um cliente novo.
  O navegador decide pelos bytes antes de enviar.
- **Colar do Excel** funciona (texto separado por TAB).
- **Importar duas vezes não duplica.** Cliente e fornecedor casam pelo nome sem
  acento e sem caixa; produto casa pela chave ("camisetas" = "camiseta") — as
  mesmas regras do WhatsApp, senão o mesmo cliente vira dois conforme por onde
  entrou.
- **Atualizar nunca apaga.** Coluna vazia deixa o que estava.
- **A planilha nunca mexe no estoque de produto que já existe.** A coluna é
  "Estoque inicial" e só vale para produto novo (entra como o primeiro saldo,
  com histórico). Produto existente fica com o saldo que tinha, e a importação
  avisa — senão uma planilha velha reduziria o estoque calada.
- **Campo ruim não derruba a linha**: telefone ou documento inválido fica em
  branco, com aviso e o número da linha. Linha sem nome é recusada. Se mais da
  metade das linhas não for entendida, o arquivo inteiro é recusado — importar
  3 de 200 é pior que não importar.
- **A linha de exemplo do modelo**, deixada como veio, é ignorada com aviso.
- **Limite do plano**: importa até o limite e avisa quantos ficaram de fora;
  quem já existe continua sendo atualizado. Produtos exigem o recurso de estoque.
- Uma transação só, e a importação fica no diário (quanto entrou, nunca a
  planilha — ela tem dado de terceiros).
- Cliente e fornecedor têm as mesmas colunas: pelo WhatsApp, sem a palavra na
  mensagem nem no nome do arquivo, o sistema **pergunta** o que é a planilha
  em vez de adivinhar.

### Nome ambíguo: perguntar em vez de chutar

Numa base realista, quase um terço dos primeiros nomes serve para mais de um
cliente (29 de 96, na base de estresse). Então *"recebi 300 do José"* com dois
Josés cadastrados não pode baixar num deles no escuro.

Esse é o erro mais caro do sistema porque é o único que **nenhum relatório
denuncia**: o caixa fica certo, o total a receber fica certo, o DRE fecha — o
dinheiro entrou mesmo, só entrou na conta de outra pessoa. Só aparece quando o
cliente certo liga cobrando o recibo.

Agora o sistema lista e pergunta:

```
Tenho 3 clientes que começam com José. Qual deles?

1. José Silva
2. José Santos
3. José da Rocha

Responda com o número ou com o nome completo.
```

Aceita número, nome completo ou pedaço único ("santos"). Resposta que não
resolve mantém a pergunta de pé — nunca chuta. Lista numerada e não botões:
botão de WhatsApp corta o título em 20 caracteres e só cabem três, e "Açougue"
tem quatro candidatos na base de teste.

Duas regras em tensão, ambas cobradas em teste (`candidatosDeCliente`):

- **Nome exato vence prefixo.** Existindo "Ana Costa" e "Ana Costa Souza",
  escrever "Ana Costa" resolve direto — quem escreveu o nome inteiro não está
  em dúvida.
- **"José" casa com "José Silva", não com "Josefa".** O espaço depois do nome
  separa palavra inteira de pedaço de palavra.

A venda tinha o caso pior: *"vendi 500 pro José"* criava um **terceiro** cliente
chamado "José", e a dívida da pessoa passava a viver em dois lugares. Também
pergunta agora. Nome novo de verdade continua entrando na hora, sem pergunta —
essa é a virtude do produto e tem teste só para ela.

**Financeiro** (`src/financeiro.js`) tem seis abas. Cinco são do mês, com o
seletor `‹ SET. DE 2026 ›`: **Contas** (tudo do mês, com total de entradas, de
saídas e resultado, e filtro por tipo e situação), **A pagar** e **A receber**
(o que vence no mês e o que ficou atrasado de antes), **Extrato** (o que mexeu
no dinheiro, com saldo acumulado) e **Livro caixa** (um dia por linha, para o
contador). Cada aba baixa planilha.

**Fluxo de caixa** é a exceção: ancora em **hoje**, não no mês — saldo de caixa
filtrado por setembro não responde nada. Ele abre com a fita do dia (com quanto
o dia abriu, o que já entrou e saiu, o que você tem agora, o que ainda vence e
com quanto o dia fecha) e tem cinco horizontes: **Hoje**, **7**, **30**, **90
dias** e **13 semanas**. Abaixo, quatro indicadores: **fôlego de caixa** (dias
que o caixa aguenta sem entrar nada), **pior saldo do período** e em que dia,
**quanto falta para não furar** (ou o resultado do período, quando não falta) e
o **atrasado a receber** — que fica de fora da projeção de propósito, e avisa
quando cobrá-lo resolveria o aperto. A projeção dia a dia marca em barro o dia
que vira negativo. As 13 semanas são o mesmo cálculo do painel: dois números
diferentes para a mesma pergunta acabam com a confiança no sistema inteiro.

Os relatórios de gestão, além dos operacionais: **Resultado (DRE)** com
comparativo e últimos 6 meses, **Curva ABC de clientes** (quem faz os
primeiros 80% do faturamento), **Margem por produto** (receita, custo, lucro e
margem por item) e **Gastos por categoria** (fatia e o que subiu mais de 20%
desde o mês passado).

## Venda guiada no WhatsApp

A venda falada ou escrita vira um **rascunho** preenchido contra os dados da empresa (`src/venda-guiada.js`,
`src/itens-da-venda.js`), e o WhatsApp pergunta só o que faltar — com lista de toque, não digitação:

| Campo | Como resolve | Quando pergunta |
|---|---|---|
| **Itens** | lidos contra o cadastro de serviços e produtos: "corte masculino e corte feminino", "um corte", "2 pomadas"; o preço vem do cadastro (valor dito na frase vale mais) | item que bate com mais de um → lista "Qual corte?"; item fora do cadastro → diz qual e não inventa preço |
| **Cliente** | exato → liga; parecido (parte do nome, erro de digitação ou de voz) → lista com os parecidos + "Cadastrar novo" + "Venda sem cliente"; inexistente → pergunta se cadastra e pede o WhatsApp (com Pular) | nunca cria cliente sem confirmar |
| **Pagamento** | dito na frase (pix, dinheiro, débito, crédito, fiado, 3x) | não dito → lista: Pix, Dinheiro, Débito, Crédito, Fiado, Parcelado — na ordem do que a empresa mais usa |
| **Fiado / parcelado** | precisa de cliente e vencimento / número de parcelas | "Fiado para qual cliente?", "Em quantas vezes?" (com o valor de cada), "Quando vence?" |

A forma de pagamento fica gravada na venda (`forma_pagamento`). Outra mensagem de lançamento no meio de uma
pergunta vale como nova — o rascunho anterior fica para trás.

## Serviços, orçamentos e faturas

- **Serviço é item do catálogo** (`produto.tipo = 'servico'`), com o que é só dele em `servico_detalhe`
  (unidade, duração, descrição). Entra na venda, na margem e na curva ABC sem nada mudar. Não tem estoque.
- **Orçamento** (tabela `proposta`, numeração ORC-0001): rascunho → enviado → aprovado/recusado; *expirado*
  é a validade vencida, calculada na leitura. **Não mexe em dinheiro**: nenhuma conta, estoque ou relatório
  vê orçamento. Na aprovação nasce a **venda** numa transação só (itens, desconto distribuído, custo, estoque
  de produto, contas a receber), e o Histórico desfaz tudo — o orçamento volta a esperar resposta.
- **Link público** (`/o/<código>` orçamento, `/f/<código>` fatura): um documento por link, expira, o banco
  guarda só o hash. O cliente aprova com nome + "concordo" (fica gravado quem, quando e de que IP); o dono
  é avisado no WhatsApp. Recusar pede o motivo.
- **Fatura com Pix**: cada conta a receber vira fatura com QR Code e copia e cola (BR Code estático, gerado
  aqui — `src/pix.js`, conferido contra o exemplo do Banco Central e lido de volta por um leitor de QR nos
  testes). Precisa da **chave Pix** em Minha Empresa. A baixa continua no **Receber**.
- **Enviar** gera um link novo e a mensagem pronta no WhatsApp do cliente (`wa.me`), do seu celular.
- Próximas fases: baixa automática do Pix por um intermediador (Asaas, Efí, Mercado Pago), envio pelo
  próprio Zappy Core com modelo aprovado pela Meta, contratos mensais e agenda.

## Notas fiscais

NF-e, NFC-e e NFS-e (nacional e da prefeitura) direto da venda, pelo site (Minhas Vendas → "Emitir nota")
ou pelo WhatsApp (_emitir nota_, _emitir nota da venda 12_, _notas do mês_), pela API da Focus NFe. A nota em
digitação lista tudo o que falta e corrige ali mesmo; a correção vai para o cadastro. Cancelamento, carta de
correção, devolução, inutilização, link público com PDF e XML para o cliente, emissão automática ao vender e
o pacote do contador (ZIP com os XMLs do mês). Arquitetura e decisões fiscais: [FISCAL.md](FISCAL.md). Criar a
conta e conectar: [SETUP-FOCUS.md](SETUP-FOCUS.md). Prévia no navegador, sem SEFAZ nem WhatsApp:
`node --env-file=.env.local scripts/previa-fiscal.mjs`.

## Console do Zappy Core (/admin)

A gestão da plataforma, separada do painel das empresas: **receita recorrente** (MRR, ARR, ticket médio,
conversão do teste, receita em risco, margem), **triagem de hoje** (converter o teste, onboarding de quem não
começou, renovar antes de vencer, recuperar quem venceu, reengajar pagante sumido, rever quem custa mais do
que paga, oferecer o plano de cima) com a mensagem pronta para o WhatsApp do cliente, **ciclo de vida** e
**saúde (0–100)** de cada cliente, a lista com filtros e planilha, e a ficha com 6 meses de uso, custo e plano.
Regras e pesos em `src/admin.js`.

**Acesso:** e-mail e senha, sem código por mensagem. O e-mail precisa estar em `ADMIN_EMAILS` (configuração
do deploy) **e** ter sido convidado. A senha nasce por um link de uso único (30 minutos):

```
npm run admin -- convite <email>   # o link sai só na tela de quem roda
npm run admin -- lista
npm run admin -- remove <email>
```

Senha com scrypt, 12+ caracteres, 5 erros travam por 15 minutos, sessão de 12 horas com cookie só de /admin,
trocar a senha encerra as sessões, e cada entrada/erro fica em **Acessos** (sem guardar IP).
Prévia local: `node --env-file=.env.local scripts/previa-admin.mjs`.

## Perfis de acesso

O cargo de cada pessoa na **Minha Equipe** define o que ela vê e faz, **no site e no
WhatsApp** — a regra mora em `src/perfis.js` (e a mesma tabela aparece na Minha Equipe).

| Área | Proprietário | Gerente | Escritório | Vendedor |
|---|---|---|---|---|
| Painel (caixa, projeção) | ✓ | ✓ | ✓ | — |
| Clientes | ver e mexer | ver e mexer | ver e mexer | ver e mexer (sem Receber) |
| Produtos: preço e estoque | ver e mexer | ver e mexer | ver e mexer | só ver |
| Produtos: custo e margem | ✓ | ✓ | ✓ | — |
| Vendas | todas + registra | todas + registra | todas, só ver | **só as dele** + registra |
| Orçamentos | todos + cria e envia | todos + cria e envia | todos, só ver | **só os dele** + cria e envia |
| Fornecedores | ver e mexer | ver e mexer | ver e mexer | — |
| Financeiro e cobrança | ver e mexer | ver e mexer | ver e mexer | — |
| Estoque (entrada, contagem) | ✓ | ✓ | ✓ | — |
| Relatórios, DRE, Perguntar | ✓ | ✓ | ✓ | — |
| Histórico | desfaz tudo | desfaz tudo | desfaz só o seu | desfaz só o seu (WhatsApp) |
| Minha Equipe | ✓ | monta o time (vendedor e escritório) | — | — |
| Salários | ✓ | — | — | — |
| Minha Empresa, exportar tudo | ✓ | — | — | — |

- O **titular** é sempre Proprietário. Rota ou comando novo nasce **fechado** (só Proprietário).
- Custo e margem são tirados dos **dados** (tela, Excel e CSV), não só escondidos.
- "Desfazer" e "errei" no WhatsApp pegam o último lançamento **de quem mandou**.
- Da equipe, "exportar meus dados" devolve os dados da pessoa; os da empresa são do proprietário.

## Entrar no site pelo computador

A página inicial (`/`) pede **o número do WhatsApp ou o e-mail cadastrado** e
manda um **código de 6 dígitos no WhatsApp**, que vale **5 minutos** e serve
uma vez só. Sem senha para criar, esquecer ou vazar. Quem já tem sessão cai
direto no painel. O link mágico pedido no chat (`painel`) continua valendo.

- **Cadastrar o e-mail:** no WhatsApp, `meu email é ana@gmail.com`. O mesmo
  e-mail não pode estar em dois cadastros.
- **Número:** vale com ou sem +55, com ou sem o nono dígito, com parênteses e
  traços — "(34) 99999-0000" e "5534999990000" são a mesma pessoa.
- **Segurança** (`src/login.js`, migração 016): o código é guardado só como
  hash amarrado à linha; 5 tentativas erradas queimam o código; no máximo 3
  pedidos por pessoa a cada 15 minutos e 12 por IP por hora; pedido vindo de
  outro site é recusado; a tela é **a mesma** exista ou não o cadastro, para
  não virar consulta de "esse número tem conta?".

⚠️ **Depende da Meta:** mensagem livre só sai dentro da janela de 24 h depois
de a pessoa escrever. Para o código chegar a quem não falou com o bot hoje é
preciso um **modelo de autenticação aprovado** (categoria *Authentication*,
com botão "copiar código"). Com o modelo criado, ponha o nome em
`WHATSAPP_MODELO_CODIGO` no `.env.local` (e `WHATSAPP_MODELO_IDIOMA`, se não
for `pt_BR`) e publique. Sem o modelo, o código só chega para quem falou com o
bot nas últimas 24 horas. Passo a passo em [SETUP-META.md](SETUP-META.md).

## Contas a pagar, a receber e contas fixas

| No WhatsApp | O que acontece |
|---|---|
| `vendi 500 pro João` | pergunta, com botões, se **já recebeu ou vai receber depois** — não supõe prazo. `no pix`/`à vista` e `fiado dia 10` na frase evitam a pergunta |
| `tenho que pagar 300 de luz dia 15` · `conta de água 85 vence 28/09` · `devo 2000 pra Distribuidora` | conta a pagar; sem data, pergunta o vencimento |
| `paguei 1200 de aluguel dia 10` | **pago** (no dia 10), não conta em aberto |
| `paguei 500 pra Distribuidora` · `paguei 300 de luz` | baixa a conta que estava aberta (pela empresa, ou pela descrição); pagou a mais, o resto entra como gasto pago |
| `vou receber 700 do Roberto dia 5` | conta a receber |
| `caiu 900 do João` (devia 300) | baixa a conta e os 600 a mais entram no caixa como venda recebida |
| `chegou pix de 500 do Carlos` (sem conta aberta) | pergunta, com botão, se registra como venda recebida — dinheiro não some |
| `aluguel de 1200 todo dia 10` | **conta fixa** (`src/fixas.js`, migração 015): lança sozinho as próximas ~100 dias como contas em aberto; `paguei 1200 de aluguel` baixa a do mês. Sem o dia, pergunta |
| `contas fixas` · `cancelar conta fixa do aluguel` | lista · para e tira as futuras não pagas (as pagas ficam) |
| `cadastrar fornecedor X` · `quanto devo pra X?` · `quanto devo pra cada fornecedor?` · `fornecedores` | fornecedores e quanto se deve a cada um (também em Relatórios → Fornecedores, com cadastro pelo site) |
| `quanto o João me deve?` | só as contas do João |

Nomes valem sem acento e sem maiúscula ("João" = "joao" = "JOÃO"). Gasto
parcelado entra no resultado do mês de cada parcela. Limite diário de 400
mensagens por número (`LIMITE_DIARIO`), com aviso na primeira que passar.

## Estoque

| No WhatsApp | O que acontece |
|---|---|
| `cadastrar camiseta preço 50 custo 20 mínimo 10` | cria ou atualiza o produto |
| `chegaram 30 camisetas` · `+20 bonés` | soma no estoque (cria o produto se não existir) |
| `vendi 3 camisetas pro João` | registra a venda **e baixa 3 do estoque**; sem preço na frase, usa o do cadastro |
| `comprei 5 pacotes de café a 12 cada` | só gasto: a sugestão de controlar estoque aparece só para quem já tem produto cadastrado, e só em compra de mercadoria |
| `comprei 50 camisetas a 20 cada` | lança o gasto de R$ 1.000 e, se o produto existe, soma 50 no estoque |
| `contei 42 camisetas` | corrige o estoque e diz a diferença |
| `mínimo de camiseta 10` | define o aviso de reposição |

Singular, plural, maiúscula e acento são o mesmo produto ("camiseta",
"Camisetas", "pães"/"pão"). Estoque pode ficar negativo: se o dono vendeu, a
mercadoria saiu — o sistema grava e avisa para conferir. Entrada de estoque não
lança gasto (o pagamento pode já ter sido lançado); compra com quantidade faz
as duas coisas.

"chegou" serve para mercadoria **e** para dinheiro: "chegaram 50 camisetas" é
estoque, "chegou 300 do João" é recebimento.

## Relatórios

Clientes, vendas, contas a receber, contas a pagar, inadimplentes e estoque.
As mesmas palavras funcionam nos dois lugares — é uma função só
(`qualRelatorio` em `src/parser.js`):

- **WhatsApp:** `relatório clientes`, `vendas da semana`, `contas a pagar`,
  `inadimplentes`, `quem me deve`, `estoque`. Responde o resumo no chat
  (cabe no limite de 4.096 caracteres) e manda um link para o completo.
  `relatórios` mostra a lista.
- **Site:** `/relatorios`, com uma caixa de busca no topo de toda página. Cada
  relatório (e cada aba do Financeiro) tem a tabela completa e **Baixar Excel**:
  um `.xlsx` (`src/planilha.js`) com os dados e o logo da empresa (aba Minha
  Empresa), a marca do Zappy Core, a tabela com R$, datas e percentuais de
  verdade, filtro, cabeçalho congelado e linha de total. Ao lado fica o **CSV**
  (ponto e vírgula, vírgula decimal e BOM), para levar os dados a outro sistema;
  nome de cliente que começa com `=` não vira fórmula em nenhum dos dois.
  O CSV sozinho não bastava: o Excel em inglês não separa o `;` e joga a
  linha inteira na coluna A. O `.xlsx` não depende do idioma do Excel.

Inadimplentes separa a dívida por idade (1–30, 31–60, 61–90, mais de 90 dias) e
traz a mensagem de cobrança pronta, com todas as parcelas atrasadas do cliente.

Os números fecham entre si: o atraso dos inadimplentes é igual às vencidas do
contas a receber e ao que o painel mostra — `testes/relatorios.test.mjs` cobra.

## O que o webhook faz

`GET /api/whatsapp` — a Meta valida a URL uma vez. Confere o `WHATSAPP_VERIFY_TOKEN` e devolve o `hub.challenge` **em texto puro**. JSON aqui faz a validação falhar.

`POST /api/whatsapp` — chegou mensagem. Nesta ordem:

1. Confere o `X-Hub-Signature-256` sobre o corpo **cru**, com comparação de tempo constante
2. Processa: ignora recibo de entrega, descarta repetida, responde no WhatsApp
3. Só então devolve o 200. No Cloud Run a CPU só existe enquanto a requisição está
   aberta — trabalho depois do 200 fica estrangulado, e ler uma foto leva segundos.
   Se a Meta reenviar por demora, o dedupe (`mensagem_vista`) descarta a repetida.

`GET /saude` — para o Cloud Run saber que está de pé.

## Publicar

Confira o projeto antes — publicar com a configuração errada é o único jeito de atingir o Minha Lida:

```
gcloud config get-value project     # tem que ser financas-da-casa-2026
```

```
gcloud run deploy financas --source . --region southamerica-east1 --allow-unauthenticated
```

Detalhes e permissões: [INFRA.md](INFRA.md).

## Pendências de lançamento

- [x] `META_APP_SECRET` preenchido e `MODO=teste` apagado — a assinatura é conferida de verdade
- [x] Revisão 1: conferido que **não** contém o `.env.local` — nada a apagar ([INFRA.md](INFRA.md))
- [x] Dedupe no banco (`mensagem_vista`), com entrega repetida coberta por teste
- [x] Limite de mensagens por conta (`uso`), contra custo descontrolado
- [x] Graph API: **v25.0** (a v21.0 expira em 21/01/2027; a v25.0 vale até 29/07/2028). Nada que usamos mudou entre elas
- [x] Descrição do gasto guardada **cifrada**; contas a pagar mostram "Aluguel", não só a categoria
- [x] Termos de uso e política de privacidade, com aceite obrigatório, "apagar meus dados", "exportar meus dados" e canal de contato ([SEGURANCA.md](SEGURANCA.md))
- [x] Ordem das mensagens garantida também entre instâncias (trava por telefone no banco)
- [x] Produção conecta com usuário do banco que não mexe em tabela

### O que depende de você

| O quê | Como |
|---|---|
| Dados do responsável nos termos | preencha no `.env.local`: `CONTROLADOR_NOME=`, `CONTROLADOR_DOCUMENTO=` (CPF ou CNPJ), `CONTATO_EMAIL=` — e `npm run publicar` |
| Revisão jurídica | os textos em `/termos` e `/privacidade` descrevem fielmente o sistema, mas não são parecer; passe por um advogado antes de abrir para clientes |
| Prazo das cópias do banco | no Neon: *Settings → Storage → History retention*. Se for diferente de 7 dias, ponha `RETENCAO_BACKUP_DIAS=` no `.env.local` |
| Tirar os dados de demonstração da sua conta | `npm run limpa-teste -- 3446504339` mostra o que sai; `npm run limpa-teste -- 3446504339 --apagar` apaga (o "Tênis" que você cadastrou fica) |
| Reduzir o log para 7 dias | `gcloud logging buckets update _Default --location=global --retention-days=7 --project=financas-da-casa-2026` — apaga logs com mais de 7 dias; depois ponha `RETENCAO_LOG_DIAS=7` no `.env.local` |
| Token permanente e verificação na Meta | Business Manager → usuário do sistema; exige o app num portfólio de negócios |
| Nome do produto | define domínio e marca; entra em `PRODUTO_NOME=` |
| Pedidos de titular | `npm run solicitacoes` — prazo de 15 dias |
