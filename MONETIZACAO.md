# Monetização

> Varredura Brasil + exterior, 20/09/2026. Público: microempresário e autônomo.
> A gestão pessoal continua no produto, como parte — não como produto separado.

## 1. O que o mundo ensina

### Khatabook (Índia) — o mais parecido com o nosso caso

Nasceu como caderninho digital de fiado para comerciante de bairro, substituindo o *bahi khata* de papel. Software **gratuito**, altíssima utilidade diária.

**Receita estimada em mais de US$ 120 milhões/ano no início de 2026**, vinda de pagamentos e crédito — não da ferramenta.

O modelo em duas fases, e vale copiar o raciocínio:
1. **Acumular confiança** com um produto grátis que vira hábito diário
2. **Monetizar a confiança** com produtos financeiros — e aí o histórico do caderninho é ao mesmo tempo a análise de risco e a proposta de valor

⚠️ **A ressalva, que também é do próprio Khatabook:** a parte de crédito não cresceu o suficiente para justificar o valuation. Emprestar é mais difícil do que parece.

### Hnry (Nova Zelândia, Austrália, Reino Unido) — o mais visionário

Promessa: **"never think about tax again"**. O dinheiro do freelancer entra numa conta Hnry, e o sistema calcula, separa e paga os impostos sozinho, na hora.

**Preço: 1% da renda, com teto** (~AU$ 1.500/ano; £600 no Reino Unido).

Duas coisas aqui:
- **Preço colado no sucesso do cliente** — não em usuário, plano ou funcionalidade
- **O teto** é o que torna o modelo aceitável: quem ganha muito não é punido

### Square, Asaas, Cora, InfinitePay — o padrão dos pagamentos

Software de gestão de graça; receita na transação.

## 2. O padrão que atravessa os três

> **Ninguém ganha dinheiro com o registro.**
> O registro cria o hábito. A receita vem do dinheiro passando por você, ou de um problema com prazo e multa resolvido no automático.

É por isso que MarketUP, Omie Fit, Kyte e Qipu podem ser grátis no Brasil. Não é generosidade — é aquisição.

E é a resposta para "como competir com grátis": **eles têm uma segunda linha de receita.** Ou você cobra assinatura de verdade, ou encontra a sua.

## 3. A leitura para o MEI brasileiro

O equivalente ao "never think about tax again" aqui já existe e tem data e multa:

| Dor | Prazo | Punição |
|---|---|---|
| DAS | todo dia 20 | juros e multa |
| **Teto de R$ 81.000/ano** | vira em dezembro | desenquadramento, imposto sobe muito |
| DASN-SIMEI | 31 de maio | multa |
| Nota fiscal | conforme o cliente exige | perde o cliente |

**Ninguém no Brasil automatiza a vigilância do teto.** O MEI descobre em dezembro. É a dor mais dateável e menos servida do mercado.

E a segunda, que o ERP nenhum responde: **quanto desse dinheiro é meu de verdade?** O microempresário tira do caixa pelo que vê na conta, não pelo que sobra depois de imposto, custo e reserva.

*(Isso é pergunta do negócio — "quanto o negócio pode me pagar sem quebrar" —, não fusão com o livro da casa. A separação dos dois livros continua valendo.)*

## 4. A sugestão

**O ERP é a isca. O produto é o autopiloto.**

Três camadas, em ordem de quanto alguém paga por elas:

| Camada | O que é | Quem já faz |
|---|---|---|
| 1 · Registro | lançar venda, gasto, cliente | todo mundo, de graça |
| 2 · Recebimento | cobrar, receber, dar baixa | Asaas, PGZap, os PSPs |
| 3 · **Decisão** | quanto é meu, quanto guardar, quando estouro o teto | **ninguém** |

A camada 3 é onde mora a assinatura que ninguém cancela — e ela só é possível para quem tem as camadas 1 e 2, porque precisa do histórico inteiro.

### A funcionalidade que eu construiria como bandeira

**A separação automática do que entra.** A cada recebimento, o sistema diz:

> *"Entraram R$ 3.000. Separe R$ 76 do DAS, R$ 450 de reserva. Sobram R$ 2.474 para tirar. Você está em R$ 63.400 dos R$ 81.000 — no ritmo atual, estoura em novembro."*

Ninguém no Brasil faz isso. É o Hnry traduzido para MEI, e não exige licença nenhuma para *avisar* — só para *segurar o dinheiro*.

## 5. O caminho da receita, em fases

**Fase 1 — assinatura, agora.**
R$ 39/mês empresa, R$ 29 autônomo, anual com desconto agressivo. Mais barato que Bling (R$ 60), mais caro que zero.

Não é o melhor modelo — é o único que funciona sem infraestrutura e o único que responde a pergunta que importa: **essa pessoa paga?**

**Fase 2 — o PIX da cobrança.**
O sistema já sabe quem deve. Gerar o PIX via **PSP parceiro** (Asaas, Cora, Efí, Celcoin) e ficar com uma taxa por recebimento. Aqui o negócio deixa de escalar por usuário e passa a escalar **com o faturamento do cliente**.

Parceria, não licença própria: peso de BACEN que não se quer carregar agora.

**Fase 3 — o modelo Hnry.**
Quando o dinheiro passar por você: **1% da entrada, com teto anual**, e em troca o imposto, a reserva e o teto ficam resolvidos sozinhos. Preço colado no sucesso do cliente.

**Em paralelo, desde já — o contador como canal.**
Um contador atende 30 a 50 MEIs e sofre com a bagunça de todos. Um contato fecha trinta contas; quem cancela é o escritório, não o MEI. É a venda de menor custo neste mercado.

## 6. O que eu não faria

**Crédito.** É o fim da linha do Khatabook e foi exatamente onde ele não entregou. Além do risco: empurrar crédito a microempresário apertado é ganhar dinheiro destruindo cliente. Se um dia, com limite e transparência — nunca com receita como meta.

**Freemium permanente.** Nosso custo marginal é IA por mensagem: usuário grátis custa dinheiro de verdade, diferente de software tradicional. Teste por tempo, não plano eterno.

**Cobrar por mensagem.** Focca-Ai faz (400 no plano de R$ 24,90). Isso ensina o cliente a usar menos — o oposto do que precisamos.

## 7. Como isso muda o que construir

A fase 2 exige **contas a receber com baixa** — que já é a camada 1 do [ERP-EMPRESA.md](ERP-EMPRESA.md). Nada novo.

A fase 3 exige **histórico de faturamento acumulado no ano** — que sai de graça do mesmo dado.

Ou seja: **a camada 1 do ERP é também o alicerce das três fases de receita.** Não há desvio a fazer; há ordem a respeitar.

## Fontes

- Khatabook, receita e modelo: https://miracuves.com/blog/khatabook-revenue-model/
- Khatabook, a ressalva do crédito: https://themorningcontext.com/internet/khatabook-cant-lend-enough-to-justify-its-valuation
- Hnry, 1% com teto: https://hnry.com.au/freelancers/ · https://hnry.co.uk/soletrader/
- Bling, preços: https://www.bling.com.br/planos-e-precos
