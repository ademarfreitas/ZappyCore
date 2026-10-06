# Varredura do Zappy Core — outubro de 2026

Olhar de arquiteto de ERP/CRM e de quem conhece os líderes (Bling, Omie,
Conta Azul, Tiny/Olist, Kyte, Square/Shopify POS, HubSpot/RD). O critério:
o que faz o dono de pequeno negócio **ganhar tempo ou dinheiro na primeira
semana**, sem curva de aprendizado.

## 1. O que a varredura achou e já foi consertado

| # | Achado | Risco | O que foi feito |
|---|---|---|---|
| 1 | Configuração de maquininha, taxas, código de barras e balança só em PDV → Configurar (que só o gerente vê) | dono não acha | **Minha Empresa → Recebimentos e maquininha** e **Código de barras e balança**, com passo a passo, teste de conexão e teste do leitor |
| 2 | Cobrança de maquininha esperando para sempre quando o navegador fecha | relatório e conciliação errados | expira em 30 min, **perguntando antes ao provedor** (aprovada não se perde) |
| 3 | Faltavam índices: `movimento (casa_id, cliente_id)`, `movimento (venda_id)`, entradas de estoque, cobranças esperando | ficha/CRM lentos com volume | migração `039_indices.sql` |
| 4 | Tela de recurso trancado acendia "Relatórios" no menu | confusão | acende a aba clicada (CRM, PDV…) |
| 5 | Duas consultas do CRM por id sem `casa_id` | (o id já vinha conferido) | `casa_id` acrescentado — defesa em profundidade |
| 6 | Testes que quebravam nos primeiros dias do mês | falso alarme | datas dentro do mês |
| 7 | Sessão antiga do Flow editando o projeto ao mesmo tempo | arquivo de teste corrompido | restaurado; recomendação: fechar a janela antiga |

Verificado e **sem problema**: injeção de SQL (todo nome de tabela/coluna
dinâmico vem de lista fixa), isolamento entre empresas nas consultas por id,
segredos (tokens cifrados, nunca na tela), CSP com nonce em todas as páginas,
nenhum TODO/FIXME esquecido.

## 2. O que entrou agora: entrada pela NF-e de compra (XML)

O recurso que mais economiza tempo num ERP de comércio, e que liga com o
código de barras: **Estoque → Entrada por nota (XML)** (ou **+ Novo**).

- Arraste o XML que o fornecedor mandou → a tela mostra cada item.
- Produto novo ou **somar a um que já existe** (sugestão pelo EAN, pelo código
  do fornecedor já ligado antes ou pelo nome).
- **Fator da embalagem** lido da própria nota ("CX C/12" → 12) e o preço de
  venda sugerido **por unidade**.
- **Custo real**: valor − desconto + frete + seguro + outras + IPI + ICMS-ST,
  item a item (é o que vai para margem e DRE).
- **Código de barras e NCM** da nota entram no produto.
- Fornecedor cadastrado pelo CNPJ; **duplicatas viram contas a pagar** (ou à
  vista, ou com vencimento, ou não lançar).
- A mesma nota **não entra duas vezes**; a próxima do mesmo fornecedor **já
  vem ligada**; nota de outro CNPJ ou sem autorização da SEFAZ é avisada.
- Leitor de XML próprio, sem DTD/entidades (sem XXE).

## 3. Roteiro para ser o melhor do mercado

Ordem pelo retorno para o dono ÷ esforço. "Quem tem" = onde o cliente já viu.

| Prior. | Recurso | Quem tem | Por que importa | Esforço |
|---|---|---|---|---|
| 1 | **Conciliação bancária** (OFX/extrato do banco → bate com o que foi lançado, um clique por linha) | Conta Azul, Omie, Bling | o caixa do Zappy passa a bater com o banco; é o que o contador mais cobra | médio |
| 2 | **Variações de produto** (tamanho/cor, com estoque e código de barras por variação) | Bling, Tiny, Shopify | loja de roupa/calçado (público grande) não vive sem | grande |
| 3 | **Catálogo online + pedido pelo WhatsApp** (link com fotos e preços; o pedido cai como orçamento/venda) | Kyte, Shopify | venda nova, não só controle — o argumento mais forte de marketing | médio |
| 4 | **Ordem de serviço** (OS com equipamento, defeito, peças, mão de obra, status e assinatura do cliente) | Omie, Bling | prestador (refrigeração, assistência, oficina) | médio |
| 5 | **Agenda** (horários, lembrete automático no WhatsApp do cliente, falta/no-show) | Trinks, AgendaPro | salão, clínica, estética | médio |
| 6 | **Comissão de vendedor** (por venda/PDV, regra por % ou produto, fechamento do mês) | Omie, Bling | equipe vendendo | pequeno |
| 7 | **Tabela de preços** (atacado/varejo, por cliente) | Bling, Tiny | revenda | pequeno |
| 8 | **Pedido de compra** (sugestão do que repor pelo giro → manda ao fornecedor → recebe pela NF-e) | Omie, Bling | fecha o ciclo de compras | médio |
| 9 | **App instalável (PWA)** e PDV que abre sem internet | Kyte, Square | balcão de bairro com internet ruim | médio |
| 10 | **Boleto e cobrança automática** do cliente (Asaas/PSP da própria empresa) | Conta Azul, Asaas | inadimplência cai | médio |
| 11 | **Marketplaces** (Mercado Livre, Shopee: pedidos e estoque sincronizados) | Bling (o forte dele) | quem vende online | grande |

Recomendação: **1 → 3 → 2** nesta ordem. Conciliação deixa o financeiro
"de verdade" (o contador confia); catálogo traz venda nova (marketing);
variações abrem o varejo de moda.

## 4. Diferenciais que já são só nossos (manter na frente)

- Tudo pelo **WhatsApp** (lançar, perguntar, CRM, PDV) — nenhum concorrente
  faz o ERP inteiro por conversa.
- **CRM que sabe o que o ERP sabe**: ritmo de compra, "chegou a mercadoria
  que ele compra", funil ligado ao orçamento.
- **PDV no navegador** com leitor a qualquer momento, maquininha integrada,
  caderneta, vale-troca e fechamento cego — sem instalar nada.
- **Contador e IR** com as regras de 2026 versionadas.
