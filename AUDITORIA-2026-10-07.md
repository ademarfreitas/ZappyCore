# Auditoria do Zappy Core — 07/10/2026

Teste de ponta a ponta com olhar de ERP grande (Oracle/SAP/TOTVS): estoque e
compras, fiscal e contábil, financeiro e BI, CRM e IA, PDV. Cada achado foi
reproduzido num banco de teste (Postgres local, esquema `teste`), salvo os
marcados *(leitura)*. Nada rodou contra produção.

**Resumo:** cerca de 70 achados. **26 corrigidos** neste PR (#3). Os demais
mudam estrutura ou regra de negócio e estão abaixo, em ordem de prioridade, com a
correção proposta.

## O que foi corrigido (PR #3)

| # | Achado | Onde |
|---|---|---|
| 1 | Venda a prazo paga no Pix aparecia "a prazo"; cartão sem cliente "à vista · em aberto" | `relatorios.js` |
| 2 | Parcela do cartão virava dívida do cliente (contas a receber, limite, caderneta) — migração 057 | `pdv/venda.js` |
| 3 | "Fecha o dia com" ignorava contas a pagar vencidas (dois saldos para o mesmo dia) | `financeiro.js` |
| 4 | **Desfazer pelo Histórico** venda do PDV com devolução: estoque voltava 2× e o reembolso sumia do caixa; também desfazia venda com NFC-e ou de caixa fechado, sem PIN | `operacoes.js` |
| 5 | Desfazer um recebimento antigo apagava os recebimentos posteriores da mesma conta | `operacoes.js` |
| 6 | Desfazer venda de orçamento deixava a oportunidade "Ganho" no funil | `operacoes.js` |
| 7 | Devolução parcial em partes devolvia 1 centavo a mais (ou a menos) | `pdv/devolucao.js` |
| 8 | Alerta de descontos do caixa contava o desconto em dobro (falso alarme) | `pdv/anomalias.js` |
| 9 | Cashback de um cliente podia ser usado por qualquer um | `pdv/venda.js` |
| 10 | RBT12 do Simples inflado quando houve meses sem venda (alíquota maior) | `contabil/apuracao.js` |
| 11 | NF-e de devolução saía com CFOP de venda (5102/5405); 5405 interestadual virava 6405 (não existe) | `fiscal/regras.js` |
| 12 | Data das notas no CSV do contador em UTC (nota de 30/09 22h saía 01/10) | `fiscal/notas.js` |
| 13 | "O João não pagou 500" respondia "anotei" sem gravar (cliente travado/ambíguo) | `registro.js`, `servidor.js` |
| 14 | Barras de tendência perdiam o dia 1º e cortavam o mês atual em hoje | `consultas.js` |
| 15 | Projeção do painel contava a receber vencido na semana como entrada (Fluxo não contava) | `analise.js` |
| 16 | Reajuste de contrato não mudava as parcelas já geradas (≈3 meses no valor velho) | `contratos.js` |
| 17 | Venda devolvida aparecia "em aberto" na lista de vendas | `relatorios.js` |
| 18 | "2 mil e 300" virava R$ 2.000 | `numero.js` |
| 19 | "3 m de tecido" virava R$ 3 milhões | `numero.js` |
| 20 | Valor exatamente no teto (R$ 10 mi) passava | `parser.js` |
| 21 | Funil duplicava a oportunidade movida à mão para "Orçamento" | `crm/funil.js` |
| 22 | Calculadora da IA lia "1.234" como 1,234 | `analista/confere.js` |
| 23 | IA dizia janela de retorno de campanha de 30 dias (é 7) | `analista/ferramentas.js` |
| 24 | Taxa da maquininha pendente aparecia como conta atrasada na IA | `analista/consultas-catalogo.js` |
| 25 | "Dia 31" dito em 30/09 vencia hoje | `registro.js` |
| 26 | Nota de crédito do cliente diluída por compras à vista (atrasador virava "A") | `credito.js` |

## Para decidir (ordem de prioridade)

### Crítico — números errados que o dono vê
1. **Pagamento parcial muda de mês e comissão paga duas vezes.** `baixado_em` é
   sobrescrito a cada pagamento e `valor_baixado` é acumulado: 400 em set + 600 em
   out vira 1000 em out no extrato; comissão 140 em vez de 100.
   *Correção:* tabela `movimento_baixa` (uma linha por pagamento) e extrato,
   fluxo realizado e comissões somando por ela. **Mudança estrutural.**
2. **Venda feita sem internet some quando o servidor recusa** (estoque acabou,
   caixa fechou, desconto sem PIN). O cliente pagou e levou; não fica venda, nem
   baixa de estoque. *Correção:* a fila do aparelho nunca descarta — guarda as
   recusadas para o gerente resolver; o servidor aceita venda offline com estoque
   negativo e no caixa original.
3. **Venda pelo WhatsApp com vários itens grava total errado:** "vendi 2 pizzas e
   1 refri por 95" grava R$ 1 (o "1" do refri). *Correção:* só "por N" explícito
   é total; sem ele, soma dos itens.

### Alto
4. **DRE trata compra de mercadoria como custo** (compra de 5.000 e venda de 200
   mostra margem −4.800). Deveria ser CMV (custo do que foi vendido). Junto:
   **custo do produto é o da última compra, não custo médio**, e com 2 casas
   decimais (arruela de R$ 0,015 vira 0,02). *Correção:* custo médio ponderado com
   4 casas e DRE com CMV. **Muda o resultado mostrado ao dono.**
5. **Devolução não sai da receita** (DRE, margem, DAS, teto do MEI) e reembolso
   em dinheiro vira despesa. *Correção:* devolução como dedução da receita no mês
   em que acontece.
6. **Devolução pode ser paga em qualquer forma:** venda paga com cashback/vale ou
   na caderneta pode ser "devolvida" em dinheiro (bônus vira dinheiro; fiado
   devolvido em espécie e continua devendo). *Correção:* limitar o reembolso à
   forma original.
7. **Fechamento do caixa com venda ao mesmo tempo:** em 12 vendas simultâneas ao
   fechar, o Z registrou 8. *Correção:* travar o caixa (`FOR UPDATE`) no fechamento.
8. **Painel, tendência, DRE e DRE gerencial dão resultados diferentes** no mesmo mês
   (850 / 450 / 1150 no teste): pró-labore, transferência e estorno de fornecedor
   entram de jeitos diferentes. *Correção:* uma função só para o resultado.
9. **Recebeu a mais vira venda** (cliente pagou 150 de uma conta de 100: faturamento
   150, 2 vendas). *Correção:* o excesso vira crédito do cliente.
10. **"Pedro não pagou 800 que venciam dia 20"** joga a venda no mês passado
    (muda faturamento fechado). *Correção:* data de hoje, vencimento no dia 20.
11. **Caderneta no PDV pula o limite de crédito quando o nome é digitado** em vez
    de escolhido; **orçamento aprovado pelo link** também pula o limite.
12. **Cobrança aprovada da maquininha pode pagar uma segunda venda** depois que a
    primeira é cancelada (se o estorno falhou).
13. **Faturamento da IA ≠ painel** quando a venda foi paga com vale/cashback (200 × 190).
14. **Permissões:** cargo com "relatórios" mas sem "financeiro" vê caixa e contas
    pelo WhatsApp; vendedor "só as próprias" vê clientes, produtos e funil de todos
    por algumas ferramentas da IA.
15. **Fiscal:** NF-e de devolução pode ser criada duas vezes com quantidade cheia;
    pagamento da nota editada pode ficar negativo (SEFAZ recusa); inutilização não
    protege número em contingência; numeração única para homologação e produção.

### Médio e baixo
- Desfazer entrada de estoque não volta o custo anterior.
- Estoque em trânsito some do total do grupo; recebimento de transferência não
  ajusta o custo; sugestão de compra ignora o que está a caminho e pedidos abertos.
- Desfazer recebimento de caderneta feito no caixa deixa o esperado da gaveta alto.
- Itens com quantidade fracionada não somam o total da venda (1 centavo).
- Reembolso no cartão não abate as parcelas a receber da maquininha.
- Número da venda cancelada é reaproveitado.
- Sobra de caixa entra como venda (faturamento e teto do MEI).
- Margem do resumo diário conta custo zero de serviço.
- RBT12 não soma as filiais do mesmo CNPJ; prazo de 30 min do cancelamento da
  NFC-e contado do nosso servidor, não da SEFAZ; CSOSN não suportado aparece como
  "sem conexão".
- Lead ganho com o mesmo nome de um cliente antigo é fundido com ele.
- "1/2 kg" lido como data 01/02; "vendi 100 menos 10 de desconto" grava 10;
  "5 caixas de 12 ovos por 70" grava 60.
- XML da nota de compra volta do navegador sem verificação (custo editável);
  pedido de compra sem regras de estado; PDV baixa estoque pelo nome, não pelo id.

## O que um ERP grande tem e falta aqui
Livro de pagamentos (um registro por baixa) · fechamento de mês (período travado) ·
custo médio/PEPS com valoração de estoque e kardex · CMV na DRE · adiantamento e
crédito de cliente como passivo · devolução ao fornecedor · lote/validade/série ·
vários depósitos por CNPJ · venda cancelada guardada (numeração sem buraco) ·
reembolso na forma original · descadastro ("SAIR") de campanhas · deduplicação de
cliente por CPF/telefone · data prevista de fechamento no funil · Anexo IV e
fator R no Simples · inutilização automática de buracos de numeração.
