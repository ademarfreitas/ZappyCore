# Plano Empresa — leitura da especificação

> Varredura de 20/09/2026 contra o sistema atual: 14 tabelas, ~1.000 linhas,
> 56 testes. Não existe parser, painel, venda, produto nem estoque.

## 1. Seis seções não são módulos

A especificação tem 26 seções, o que dá a impressão de 26 coisas a construir. Seis delas são **consultas sobre dados que as outras já produzem**:

| Seção | O que é de verdade |
|---|---|
| 9 · Inadimplência | consulta sobre contas a receber vencidas — nenhuma tabela nova |
| 14 · Orçamento | é a **mesma tabela de venda**, com status rascunho/enviado/aprovado. "Converter em venda" = mudar o status |
| 17 · Calculadora de preço | função pura de cinco linhas |
| 18 · Indicadores | as consultas do dashboard |
| 20 · Fechar o dia | composição de consultas que já existem |
| 13 · DRE gerencial | soma por categoria, desde que a categoria saiba se é custo ou despesa |

Sobre o **DRE**: eu tinha recusado antes, com o argumento de que obrigaria o usuário a separar custo de despesa a cada lançamento. Estava errado — a classificação mora na **categoria**, definida por nós, não pelo usuário. Uma coluna `tipo_dre` em `categoria` resolve a seção 13 inteira sem pedir nada a ninguém. **Retiro a objeção.**

## 2. O que já serve, sem tocar

| Seção | Onde já está |
|---|---|
| 6 · Clientes | tabela `cliente` |
| 7 · Fornecedores | tabela `fornecedor` |
| 8 · Contas a receber | `movimento` entrada, `data_caixa` futura, `situacao` pendente |
| 11 · Contas a pagar | `movimento` saída, mesma estrutura |
| 12 · Caixa | `carteira` + transferência com origem e destino |
| 16 · Recorrentes | tabela `recorrente` + `src/recorrentes.js`, testado |
| Categorias empresariais | já semeadas, com escopo `negocio` |
| Separação pessoal × empresa | é o **bolso**, e o banco já impede mistura |

## 3. A quebra estrutural: venda tem itens

Hoje `movimento` é **uma linha, um valor**. Uma venda de 5 camisetas a R$ 110 é um documento com itens, custo por item e margem. Isso não cabe em `movimento`.

E daí sai o princípio mais importante desta integração:

> **Venda é documento. Movimento é dinheiro.**
> Uma venda gera de 1 a N contas a receber. Elas não são a mesma coisa.

Quem tenta fazer venda = movimento trava no primeiro pagamento parcial, e trava de novo no parcelamento, e de novo na inadimplência. A separação é o que faz as seções 5, 8, 9 e 10 funcionarem juntas.

```
venda (documento)          movimento (dinheiro)
  cliente                    entrada · data_caixa · situacao
  data, desconto             ↑ 1..N, uma por parcela
  status, validade           ↑
  └── venda_item             └── baixa parcial reduz o saldo
        produto, qtd, preço, custo
```

## 4. Produto não pode ser obrigatório

Metade do público da especificação — autônomos e prestadores de serviço — **não tem produto**. "Vendi 500 de instalação para o João" é uma venda completa sem item nenhum.

Se a venda exigir produto cadastrado, o produto deixa de servir a metade do mercado que ele mais quer atender. Venda com valor livre primeiro; itens e produtos como enriquecimento para quem vende coisa física e quer margem.

Isso também encurta muito o caminho até algo utilizável.

## 5. Estoque tem a mesma armadilha do saldo disponível

Estoque só fica certo se **toda** saída for registrada. Uma venda no balcão que não passou pelo WhatsApp, uma peça quebrada, uma doação — e o número começa a derivar.

**Estoque errado é pior que estoque nenhum**, pelo mesmo motivo que saldo errado: a pessoa confere uma vez, vê que não bate, e nunca mais confia em nada que o sistema disser.

Recomendação: estoque entra **depois** do laço principal, e nasce com contagem manual fácil ("tenho 12 camisetas") para reancorar sem culpa.

## 6. O custo da IA muda de patamar

A seção 22 lista ~12 tipos de intenção — vender, cadastrar produto, alterar preço, consultar faturamento, consultar devedores, fechar o dia. Nosso desenho de custo era "parser determinístico primeiro, modelo como exceção". Com um domínio pequeno (número + categoria) isso funcionava.

**Com 12 intenções, o parser determinístico não cobre mais a maioria.** O modelo passa a ser o caminho normal, não a exceção, e o custo por usuário sobe junto.

Mitigação possível: um classificador barato decide a intenção, e só as intenções com muitos campos (venda, cadastro de produto) usam modelo caro. Mas o número não volta ao que era.

## 7. O que isto reverte

| Decisão anterior | Situação |
|---|---|
| DRE fora | **volta** — a classificação mora na categoria (item 1) |
| Metas fora | volta (seção 21) |
| Estoque fora do modo negócio | volta (seção 4) |
| Clientes e fornecedores em versão simples | vira cadastro completo com histórico |
| "Nada que não termine num número que a pessoa decide" | continua valendo, e quase tudo aqui passa no teste |

Não são contradições, são mudanças de escopo. Mas vale decidir, não deixar acontecer.

## 8. Sequência proposta

**Camada 1 — o laço que faz alguém pagar.** Venda com valor livre · parcelas viram contas a receber · baixa total e parcial · inadimplência (consulta) · cobrança (gerar texto) · dashboard com seis números.

É o menor conjunto que resolve a dor real: *"quem está me devendo?"*. Nenhum concorrente que pesquisamos responde isso bem — o Focca-Ai chega perto e para em "contas a receber".

**Camada 2 — produto e margem.** `produto`, `venda_item`, custo, margem, markup, calculadora de preço. Habilita as seções 3, 5 completa, 17, e parte do dashboard.

**Camada 3 — estoque.** Movimentação, mínimo, alerta, contagem manual.

**Camada 4 — o resto.** Orçamento (status na venda), agenda, metas, DRE, fechar o dia, alertas inteligentes.

## 9. Tabelas novas: sete

`produto` · `venda` · `venda_item` · `estoque_movimento` · `agenda` · `meta` · `cobranca`

Mais uma coluna `tipo_dre` em `categoria`, e campos de histórico em `cliente` e `fornecedor` (que são consultas, não colunas).

Sete tabelas para 26 seções é um resultado bom — e só acontece porque o item 1 desmonta seis seções e o item 3 separa documento de dinheiro.

## 10. Escala, sem maquiagem

Hoje não existe parser nem painel. A especificação pede um dashboard com ~15 indicadores e IA entendendo ~12 intenções.

Para uma pessoa só, isto **não é uma sprint**. A camada 1 sozinha já é um produto vendável; as quatro camadas juntas são meses. O erro clássico aqui é construir as 26 seções pela metade e não lançar nenhuma.

**Sugestão:** tratar a camada 1 como o Plano Empresa v1, e o resto como roteiro público — o que se promete, não o que se constrói agora.
