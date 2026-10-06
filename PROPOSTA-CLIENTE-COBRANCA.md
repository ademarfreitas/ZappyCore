# Proposta: ficha do cliente e carteira de cobrança

Acumula o que foi proposto nas conversas sobre (a) uma página por cliente e
(b) transformar "O que fazer agora" em lista de cobrança com link de WhatsApp.

**Situação:** os itens 1 a 3 da ordem de execução (seção 6) estão **feitos** —
carteira de cobrança no painel, link de WhatsApp e registro no diário — mais a
captura de telefone no cadastro de cliente. A ficha do cliente e a decisão de
schema do item 2 continuam em aberto.

---

## 1. Ficha do cliente — `/clientes/<id>`

### Por que

A tabela de Clientes hoje é uma lista de perguntas sem resposta. A linha
*"Carlos Ribeiro — R$ 2.090,00 em atraso, 41 dias"* é o pico da intenção do
dono, e é exatamente ali que o sistema dá beco sem saída. Toda a inteligência
de `analise.js` (risco, concentração, projeção) morre numa célula que não
clica.

Em ERP isso se chama conta-corrente do cliente. É o único lugar onde se decide
crédito — e hoje o dono decide de memória.

### O que NÃO fazer

"Ver todas as movimentações" como extrato cronológico. Dump de 200 linhas faz
o dono rolar e fechar sem decidir nada, e contradiz a tese escrita em
`html.js`: *todo concorrente mostra o retrovisor; este painel abre pelo
para-brisa*. A ficha abre com **conclusão**; o extrato vem no fim, fechado.

### Ordem da página, e só essa

1. **Posso vender fiado pra ele de novo?** — uma frase.
2. Quanto deve, quanto venceu, há quantos dias.
3. **Como ele paga** — com o atraso médio, não só o status.
4. Quanto ele vale — margem, ciclo de recompra, fatia do faturamento.
5. As vendas, com itens.
6. O que fazer agora — cobrança pronta.
7. Movimentação crua, no fim, em `<details>`.

### As medidas que separam ficha de lista

Se a página repetir os números da tabela na vertical, não valeu o esforço.

| Medida | De onde sai | Por que importa |
|---|---|---|
| **Atraso médio ponderado por valor** (DSO do cliente) | `baixado_em − data_caixa` nas quitadas | "paga com 18 dias de atraso, em média" vale 10× "em atraso" |
| **Margem, não faturamento** | `venda_item` + custo do produto (já usado em `relMargem`) | ranquear cliente por faturamento é o erro amador nº 1 |
| **Ciclo de recompra e atraso de recompra** | mediana do intervalo entre vendas | "compra a cada 21 dias, está há 44 sem comprar" é o sinal de perda mais barato que existe |
| **Exposição contra histórico** | maior pagamento já feito × aberto atual | "R$ 2.090 na rua com quem nunca te pagou mais de R$ 800" é a decisão de crédito |
| **Concentração** | já existe em `analise.js` | "ele é 24,8% do faturamento — se sair, o mês não fecha" |

### Proibido

- **Score 0–100.** A regra de `analise.js` é devolver `null` quando a amostra
  não sustenta. Com 1 compra não se afirma nada sobre comportamento de
  pagamento; score com n=1 é mentira com casa decimal. Os "sem histórico"
  estão certos e continuam.
- **Página alcançável de um lugar só.** O custo escondido não é a página: é a
  convenção de link em seis telas (Clientes, Inadimplentes, Minhas Vendas,
  A receber, Extrato, Painel).
- Linha inteira clicável, não um "ver" de 30px.

---

## 2. A decisão de schema: pagamento é evento ou é campo?

**Este é o item que trava tudo. Decidir primeiro.**

`registraRecebimento` (`registro.js`) **não cria linha de pagamento**: ele muta
`valor_baixado` e `baixado_em` na própria conta a receber. O comentário no
código é explícito — `baixado_em` é a data do *último* pagamento.

Consequência: nas tabelas financeiras **não existe o evento** "pagou R$ 500 em
12/09". Existe "desta venda de R$ 1.200 já entraram R$ 500, o último pagamento
foi 12/09". Pagamento parcial anterior não deixou rastro.

Logo: **"o que pagou", como lista, é impossível a partir de `movimento`.**

### Opção A — ler o diário `operacao`

O journal grava `acao='pagamento'` com `efeitos.antes` contendo o
`valor_baixado` anterior. O livro-razão de pagamentos existe: está na
auditoria, não na contabilidade.

- **Custo:** baixo. Uma consulta a mais, nenhuma migração.
- **Limite:** o diário começou na migração 014 (22/09/2026). Pagamento
  anterior não tem evento. A ficha **tem que dizer isso na tela** — "histórico
  de pagamentos desde 22/09/2026" — e não fingir completude.
- **Risco:** `efeitos` é jsonb de formato interno, pensado para o desfazer.
  Passar a depender dele numa tela congela esse formato.

### Opção B — tabela `pagamento` de verdade

Cada baixa vira linha (`movimento_id`, `valor`, `data`, `operacao_id`).

- **Custo:** migração + mudar `registraRecebimento` e `pagaContaAberta` +
  reescrever os testes de concorrência que cobrem a baixa.
- **Ganho:** extrato de cliente correto para sempre, conciliação real, e o
  Extrato/Livro caixa param de depender de `baixado_em` como proxy.
- É o modelo que qualquer ERP usa. Quanto mais tarde, mais caro.

**Recomendação:** A agora (destrava a ficha nesta semana), B no próximo ciclo,
com a ficha já lendo de uma função só (`pagamentosDoCliente`) para a troca
custar uma linha.

---

## 3. "O que fazer agora" — o que eu recusaria

**Pedido:** urgente = contas vencidas; atenção = contas vencendo em 7 dias.

**Não fazer assim.** Três razões:

1. **`acoes()` não é uma lista de contas, é um motor de prioridade.** Ele
   compara seis tipos de conclusão — aperto de caixa, devedores, concentração,
   anomalia de vendas, teto do MEI, ponto de equilíbrio — ordena por dinheiro
   em jogo e corta em três. Transformar isso em "contas a receber" **apaga o
   alerta de caixa**, que é o item mais valioso do painel: empresa morre de
   caixa, não de um cliente atrasado. Apaga também o teto do MEI, que tem
   consequência fiscal.
2. **O bloco viraria uma cópia de Financeiro › A receber.** Já existe.
3. **"Atenção" para conta que ainda não venceu é errado.** A regra de cor do
   projeto diz: âmbar = SÓ status de atenção. Uma conta que vence daqui a 5
   dias não tem nada de errado. Pintar de âmbar o que está em dia treina o
   usuário a ignorar âmbar — e aí o âmbar que importa também é ignorado.

### O que fazer no lugar

São dois objetos diferentes, e todo ERP tem os dois:

- **"O que fazer agora"** continua sendo o motor de conclusões (3 no máximo,
  fontes misturadas). Não muda.
- **Bloco novo: "Cobrar"** — a carteira de cobrança, um worklist:
  - **Vencidas** — cor barro, ordenadas por valor × dias de atraso.
  - **Vencem nos próximos 7 dias** — cor neutra/marinho, não âmbar. Rótulo
    honesto: "vence em 3 dias", não "atenção".
  - Sem corte em 3: worklist mostra tudo (com "ver todas" se passar de ~8).

---

## 4. Link de cobrança pelo WhatsApp

### O bloqueio

`cliente.telefone` existe na tabela e está **100% vazio: 0 de 8 clientes**.
Nenhum caminho no parser ou no `registro.js` preenche essa coluna. Um link
`wa.me/<numero>` não tem para onde apontar.

### Desenho

| Situação | Link | Resultado |
|---|---|---|
| Cliente **com** telefone | `https://wa.me/55DDDNNNNNNNN?text=…` | abre a conversa certa, mensagem pronta |
| Cliente **sem** telefone (hoje, todos) | `https://wa.me/?text=…` | abre o WhatsApp com a mensagem pronta e o dono escolhe o contato |

O segundo caso **funciona hoje, sem migração**, e é aceitável: os clientes de
um microempresário já estão na agenda do telefone dele. Não é desculpa para
não capturar o número — é o que permite lançar sem esperar a captura.

### Capturar o telefone (em paralelo)

- Pelo WhatsApp: *"telefone do João é 11 99999-8888"*.
- Na ficha do cliente (item 1), um campo.
- Normalizar com `src/numero.js`, que já existe e tem testes. **Não escrever
  um segundo normalizador** — `wa.me` exige só dígitos, formato internacional
  (`5511999998888`), e o nono dígito brasileiro é exatamente o tipo de detalhe
  que já está resolvido lá.

### A mensagem

`textoCobranca` em `negocio.js` já existe e já é usada no painel ("Copiar
cobrança"). O tom está certo — lembra, oferece o benefício da dúvida, não
ameaça. **Reusar, não escrever outra.**

### Registrar que cobrou

O link não deve ir direto para o `wa.me`. Deve passar pelo servidor:

```
GET /cobrar/<movimento_id>  →  grava operacao(acao='cobranca')  →  302 para wa.me
```

Sem isso o dono cobra duas vezes no mesmo dia ou esquece por três semanas — e
a ficha do cliente ganha de graça o campo "última cobrança: 12/09". É o que
transforma um botão em processo de cobrança.

### Detalhes que não podem ser esquecidos

- `target="_blank" rel="noopener noreferrer"`. O `noreferrer` importa: não
  vazar a URL do painel para o WhatsApp.
- CSP não bloqueia navegação por link (`default-src 'none'` não cobre
  top-level navigation). Nenhuma mudança de cabeçalho é necessária.
- A mensagem leva nome e valor devido numa URL, logo entra no histórico do
  navegador. É o aparelho e o dado do próprio dono — aceitável, mas dito.
- **Nunca disparar sozinho.** O dono aperta "enviar" no WhatsApp. Cobrança
  automática é risco de relacionamento e, no CDC (art. 42), risco jurídico.
- Não repetir cobrança do mesmo título no mesmo dia — o registro do item
  anterior permite bloquear.

---

## 5. LGPD

A ficha é um dossiê sobre pessoa física nomeada.

- Dentro da sessão, `noindex` (já é), descrição decifrada só em memória, nunca
  em log.
- Entra no "exportar meus dados" e some no "apagar meus dados".
- Telefone de cliente é dado pessoal: mesma cifra/tratamento do resto.
- Gate de plano: `relatorio_clientes` é Plus, a ficha segue o mesmo — lembrando
  que **plano tranca recurso, nunca dado**.

---

## 6. Ordem de execução

| # | O quê | Depende de | Custo |
|---|---|---|---|
| 1 | ✅ Bloco "Cobrar" no painel (vencidas + 7 dias) | — | feito |
| 2 | ✅ Link `wa.me` com fallback sem número | 1 | feito |
| 3 | ✅ `GET /cobrar/<id>` com registro no diário | 2 | feito |
| 4 | Ficha do cliente, itens 1–4 e 6 da ordem | — | médio |
| 5 | ✅ Captura de telefone no cadastro (falta a ficha) | — | feito |
| 6 | Pagamentos na ficha via `operacao` (opção A) | 4 | médio |
| 7 | Links para a ficha nas seis telas | 4 | baixo |
| 8 | Tabela `pagamento` (opção B) | 6 | alto |

1 a 3 entregam valor sozinhos e não dependem de decisão de schema. 6 e 8 são o
mesmo recurso em duas profundidades — fazer 6 com a fronteira certa para que 8
seja uma troca de implementação, não uma reescrita.

---

## 7. Desempenho

Hoje são 8 clientes. Em 200, a ficha vira N+1 se cada bloco fizer sua consulta.
Uma ida só, como `consultas.painel` já faz, e índice em
`movimento(casa_id, cliente_id, data_caixa)`.

---

## 8. Paridade com o WhatsApp

A espinha do produto é o chat. Se a ficha nascer só na web, o produto racha em
dois. *"ficha do João"* precisa responder no WhatsApp com o resumo e o link —
simétrico ao *"quanto devo pra \<fornecedor\>"* que já existe.
