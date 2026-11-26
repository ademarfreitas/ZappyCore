# Contador e impostos

O módulo que transforma o dia a dia da empresa no que o contador e a Receita
pedem — sem o dono virar contador. Tela `/contador` (menu Dinheiro), comando
*contador* / *fechamento do mês* no WhatsApp, e um link só de leitura para o
contador.

Código: `src/contabil/regras.js` (as regras, por ano, com fonte),
`apuracao.js` (os números), `pacote.js` (o ZIP), `web.js` (rotas),
`src/html-contador.js` (tela e relatório do MEI). Migração `033_contador.sql`.

## O princípio

**O sistema organiza; o contador assina.** Toda estimativa de imposto é
marcada como referência, com a regra e a fonte. O valor oficial sai do
PGDAS-D, do Carnê-Leão Web ou da declaração — e o pacote dá ao contador tudo
o que ele precisa para chegar lá sem pedir nada de novo.

## O que cada regime recebe

| | MEI | Simples Nacional | Autônomo sem CNPJ |
|---|---|---|---|
| Todo mês | **Relatório Mensal das Receitas Brutas** pronto (modelo da Res. CGSN 140/2018), lembrete do DAS (dia 20) | **DAS estimado** por anexo, RBT12 | **Carnê-leão**: recebido de PF, livro-caixa, IR estimado com a tabela de 2026 |
| No ano | **DASN-SIMEI**: os números para digitar; **limite** de R$ 81 mil (20% de tolerância) | Pró-labore e distribuição de lucros (Lei 15.270/2025) | — |
| IR do dono | **Parcela isenta** do lucro (presunção 8/16/32%) × lucro pelos lançamentos | Pró-labore (tributável) | Base mensal |
| Reforma | — | **% da receita para CNPJ** + as janelas de opção do IBS/CBS "por fora" | — |

Para todos: **pendências** (o que o contador vai perguntar), resumo do mês
(receita por natureza, com/sem nota, PF/PJ; despesas por categoria; caixa;
em aberto), **pacote ZIP** e **link do contador**.

## Como a natureza da receita é decidida

- Serviço cadastrado → serviço. Produto cadastrado → revenda ou indústria
  (o dono diz se revende ou fabrica).
- Venda digitada sem item ("vendi 80 pra Juliana") → a natureza padrão da
  empresa. Sem padrão (empresa "produto e serviço"), fica **a classificar** e
  vira pendência: o contador não pode adivinhar.
- Venda com nota = nota autorizada em produção pelo módulo fiscal. Nota
  emitida fora do sistema conta como "sem nota" (o relatório avisa).
- Receita pela **data da venda** (competência); livro-caixa e carnê-leão pela
  **data do dinheiro** (caixa).

## O pacote do contador (ZIP)

`LEIA-ME.txt` · `01-resumo` · `02-receitas` (venda a venda, com CPF/CNPJ,
natureza e nota) · `03-despesas` (com fornecedor e documento) ·
`04-livro-caixa` · `05-contas-em-aberto` · `06-lancamentos-contabeis` (conta
débito e conta crédito de cada lançamento) · `07-plano-de-contas` — cada tabela em **.xlsx** (ler) e
**.csv** (importar; ";" e UTF-8) · `notas/` (XMLs) ·
`relatorio-mensal-MEI.html` (MEI).

## Mapa de contas (plano de contas)

`src/contabil/mapa.js`: cada categoria do Zappy tem uma conta de um plano
referencial simples para o Simples Nacional (1.1.1.01 Caixa e bancos, 1.1.2.01
Clientes, 2.1.1.01 Fornecedores, 2.1.2.01 Contas a pagar, 3.1… receita e
deduções, 3.2… custos, 3.3… despesas, 3.4… financeiro). Partidas: à vista =
resultado × caixa; a prazo = resultado × clientes/fornecedores no dia do fato
e, a cada pagamento do livro (`movimento_baixa`), caixa × clientes/fornecedores.
O contador troca código e nome em `/c/<código>/mapa` (a única escrita do link;
não mexe em número nenhum) e o dono em `/contador/mapa`. Só as trocas ficam no
banco (`mapa_contabil`, migração 070).

## O link do contador

Código de 32 bytes; no banco só o hash. Vale 30 dias, é cancelável, conta os
acessos, não aparece em buscador (`noindex`, `no-referrer`) e é só leitura:
a mesma tela do dono, sem configuração e sem botões de alterar. Com o
WhatsApp do contador cadastrado, o link vai pronto para ele.

## O painel do contador (várias empresas)

Hoje é o **ambiente do contador** (`/escritorio`, `src/escritorio/`, migrações
076 a 078; desenho em `analises/contador-multiempresa/03-desenho-tecnico.md`).
O escritório tem conta própria (login individual, TOTP obrigatório). **A empresa
decide quem vê o quê**: o contador A (clientes A, B, C) só acessa A, B e C; o
contador B só D, E e F; um nunca vê o outro. Sem aceite do titular, nada abre.

- **A empresa** (`/contador/escritorio`, permissão exportar; só o **titular**
  convida, aprova, nega, pausa, retoma e revoga): convida um escritório por um
  link de uso único (7 dias, só o hash no banco, aparece uma vez, com botão
  copiar e e-mail pronto); vê os pedidos que escritórios fizeram pelo CNPJ e
  aprova ou nega, **podendo reduzir o escopo** (ver, pacote, mapa, fechar) e
  escolher o prazo (3, 6 ou 12 meses); pausa, retoma e revoga (vale na
  requisição seguinte e derruba os links `/c/` do escritório); vê a **trilha**
  de quem do escritório abriu o quê, agrupada por dia. Escritório que o Zappy
  não conferiu aparece como "não conferido". Digitar o código do escritório só
  cria um **pedido pendente**: ele aceita, nada abre na hora. Trocar de
  escritório revoga o anterior.
- **O escritório** (`/escritorio`): a carteira "minhas empresas" (só vínculo
  ativo e dentro do prazo; o auxiliar só as atribuídas e nunca fecha mês), a
  tela da empresa no mês, o pacote de uma e **de todas num ZIP** (teto de 80,
  com LEIA-ME), o CSV da carteira (fórmula neutralizada: `= + - @`), **fechar as
  prontas** e a atribuição de empresa a usuário. Pede acesso pelo **CNPJ** (um
  ou lote de até 20): o vínculo nasce pendente, sem dado nenhum; a resposta é a
  mesma exista ou não a empresa; 10 pedidos por usuário/dia (30 por escritório);
  3 negações bloqueiam o par por 30 dias; o pedido expira em 15 dias. Também
  aceita o convite da empresa estando logado.
- **Por empresa, no mês** (padrão: o mês passado): regime, receita, DAS
  estimado (Simples), o que falta (checklist do fechamento + pendências) e a
  situação: *falta resolver*, *pronta para fechar*, *mês em andamento*,
  *fechado*. Pronta = mês terminado, checklist limpo e nenhuma pendência alta.
- **O link `/c/<token>`** de um parceiro contador só vale com o parceiro e o
  escritório ativos e o vínculo vivo (dentro do prazo, com o escopo); o POST do
  mapa e o de fechar conferem a Origin.
- **As rotas antigas** `/parceiro/…/carteira` redirecionam para `/escritorio`;
  "Abrir como contador" saiu. Cadastrar um parceiro contador no console cria
  também o escritório dele (mesmo código).

Teste de isolamento: `testes/escritorio-isolamento-banco.test.mjs` (X lista só
A, B, C; Y só D, E, F; 404 idêntico ao da empresa inexistente em toda rota,
com id na URL e no corpo; matriz de rotas × estados; dono de D não mexe no
vínculo de A; teste estático de que só `dados.js` importa módulo de dado).
Pendente: etapa 9 (sai `empresasDoEscritorio` e o legado), cadastro público
do escritório já existe em `/escritorio/cadastro`.

## As regras (e como atualizar)

Tudo em `src/contabil/regras.js`, com a fonte no topo do arquivo:

- IRPF 2026: tabela mensal, **redução da Lei 15.270/2025** (zera até
  R$ 5.000; decresce até R$ 7.350: `978,62 − 0,133145 × rendimento`), desconto
  simplificado mensal (R$ 607,20, substitui as deduções), tabela anual.
- Dividendos: retenção de 10% acima de R$ 50 mil/mês da mesma PJ para a mesma
  PF (aplicação ao Simples em discussão no STF).
- Simples: Anexos I, II, III e V (LC 155/2016); alíquota efetiva
  `(RBT12 × nominal − dedução) ÷ RBT12`.
- MEI: R$ 81.000/ano; excesso até 20% (paga a diferença, sai em 1º/jan) ou
  acima (retroativo a janeiro); presunção 8% comércio/indústria, 16%
  transporte, 32% serviços.
- Reforma: CBS 0,9% e IBS 0,1% de teste em 2026 (Simples/MEI dispensados de
  destacar; exigido em 4/1/2027); opção do Simples pelo IBS/CBS "por fora":
  1–30/09/2026 (jan–jun/2027) e 1–31/03/2027 (jul–dez/2027); DEFIS integrada ao
  PGDAS-D a partir de 2027.

Mudou a lei: atualize o ano em `regras.js`; `testes/contabil.test.mjs` confere
os valores oficiais (R$ 5.000 → imposto zero; R$ 6.000 → redução de 179,75…).

## O que ainda depende do dono

- Registrar o **pró-labore** ("paguei meu pró-labore 2000") — sem ele o IR do
  dono sai incompleto.
- Dizer o **regime** e a **natureza padrão** na tela (uma vez).
- No ano de abertura do MEI, o limite é proporcional (R$ 6.750 × meses) — o
  sistema não sabe a data de abertura do CNPJ; a tela avisa.

## Próximos passos

1. Relatório de **IRPF anual** do dono (informe de rendimentos da empresa:
   pró-labore, lucros isentos e tributáveis) em PDF.
2. **Notas de entrada** (XML de compra) no pacote, para o crédito de IBS/CBS a
   partir de 2027.
3. Classificação tributária por item (cClassTrib/NBS) no cadastro, pronta para
   o destaque obrigatório de 2027.
