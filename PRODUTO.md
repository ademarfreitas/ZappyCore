# Produto — gestão pelo WhatsApp

> Rascunho vivo. Desenho acordado em 17/09/2026.

## 0. Virada de posicionamento — 20/09/2026

**O foco passa a ser microempresário e autônomo.** A gestão financeira pessoal continua no projeto, mas como **secundária**.

Por que a virada se sustenta, com o que já pesquisamos:

- O mercado de finanças pessoais está cheio (ZapGastos, Focca-Ai, Poupa.ai, MeusGastos, Financinha, POQT, Magie, Jota, AI Money) e **o consumidor não paga bem**.
- Só **20% dos brasileiros** usam qualquer app de gestão financeira.
- Negócio compra por **prazo e multa**; pessoa compra por vontade própria, e desiste.
- *"Quem está me devendo?"* é dor semanal, com data e valor.
- São ~15 milhões de MEIs.

**A tese continua a mesma e fica mais afiada:** separar o dinheiro do negócio do dinheiro pessoal. O MEI mistura tudo numa conta só — é o problema do Minha Lida, agora no mercado certo.

Cuidado registrado (19/09): negócio e casa são **livros distintos**. A parte pessoal é um companheiro, não uma ponte. Ver seção 8.

**Consequências no que já está construído:**

| Item | Situação |
|---|---|
| Tabela raiz `casa` | nome ficou errado — "Oficina do Carlos" não é uma casa. Renomear agora custa uma migração; depois custa tudo. **[a decidir]** |
| Onboarding | pergunta nome e quem mora na casa; precisa perguntar do negócio primeiro |
| Bolso padrão | hoje `casa`; passa a ser `negocio` |
| Chave casa/meu, acerto, pastas | continuam válidos, mas deixam de ser a manchete |
| Esquema, bolso, movimento, recorrentes | servem aos dois sem mudança |

---

## 1. O que é

Um sistema onde **lançar custa 5 segundos**: a pessoa manda uma mensagem, um áudio ou a foto de um cupom pelo WhatsApp, e um painel web mostra tudo organizado.

O WhatsApp resolve o motivo número um pelo qual todo app de finanças pessoais é abandonado na terceira semana: abrir o app, achar a categoria, digitar. Ninguém mantém isso. Mandar mensagem, mantém.

**Projeto independente.** Não é cópia nem fork do Minha Lida. A única semelhança é a forma — entrada pelo WhatsApp e painel de consulta.

## 2. Quem usa

A conta não é de uma pessoa, é de uma **casa**. Alguém é o titular e convida os outros; cada membro usa o próprio número de WhatsApp.

| Papel | Lança | Vê a casa | Vê o "meu" dos outros |
|---|---|---|---|
| **Titular** | ✅ | ✅ | ❌ |
| **Adulto** (cônjuge) | ✅ | ✅ | ❌ |
| **Dependente** (filho) | ✅ | ❌ — só o que ele mesmo gastou | ❌ |

## 3. Privacidade dentro da casa

É o item que mata o produto se for ignorado. Marido e mulher compartilhando parece simples até a primeira vez que ela vê, item por item, o que ele gastou no sábado — ou até o filho de 19 anos ver o salário do pai na tela. Gente boa desinstala por causa disso, e não volta.

A solução não é configuração complicada. É **uma chave em cada lançamento**:

- **É da casa** → todo adulto vê, e entra no bolo da casa
- **É meu** → só quem lançou vê o detalhe

> *O que é da casa, da casa. O que é meu, meu.*

Mercado, luz, escola e aluguel entram na casa. O presente que você comprou para ela, não. **Ninguém vê o "meu" de ninguém — nem o titular.** É o que torna seguro convidar o outro.

## 4. Quem pagou ≠ de quem é o gasto

A mulher passa o cartão dela no mercado: é gasto **da casa**, pago **por ela**.

No fim do mês isso produz um número que casal nenhum tem hoje: **quem bancou mais a casa**. Não é para cobrar; é para parar de discutir sem dados.

**Este é o diferencial.** Os apps grandes de finanças pessoais ignoram quem pagou; os apps de dividir conta sabem dividir mas não sabem nada da sua vida financeira. Ninguém entrega as duas coisas juntas.

## 5. Como se usa

Exemplos do que o robô precisa entender:

| A pessoa manda | O que vira |
|---|---|
| "45 no mercado" | gasto, categoria mercado, da casa, hoje |
| áudio: "paguei 120 de farmácia no cartão" | gasto no cartão, cai na fatura |
| foto do cupom | valor, estabelecimento e data lidos da imagem |
| "geladeira 2.400 em 10x" | 10 parcelas de 240, nas próximas 10 faturas |
| "isso é meu" (logo depois) | tira o último lançamento do bolo da casa |
| "quanto a gente gastou de mercado esse mês?" | consulta |
| foto de um boleto | conta a pagar, com vencimento |

**Categoria aprendida uma vez:** "Posto Shell de novo — da última vez você marcou transporte, da casa. Mantenho?" Depois de uns 30 dias a categorização fica quase automática, e é aí que a pessoa para de abandonar.

## 6. O painel

Quatro coisas, nada além disso no começo:

1. **O mês da casa** — para onde foi o dinheiro de todo mundo junto
2. **O meu mês** — o que é só meu, que ninguém mais vê
3. **O que ainda vai sair** — contas a vencer e fatura fechando
4. **O acerto** — quem bancou quanto da casa

O painel **confere e corrige**; quem lança é o WhatsApp.

Layout das telas (protótipo navegável): https://claude.ai/artifact/CFDRWNEvzMSp2TtTXMXqvC — fontes em `design/project/`.

## 7. Modelo de dados

A peça central: **um lançamento tem duas datas** — quando você gastou e quando o dinheiro sai. No débito ou Pix são a mesma; no cartão, a segunda é o vencimento da fatura.

```
Pessoa (número de WhatsApp)
 ├── Casa ───── Membros (papel) ──── Carteiras
 └── Negócio ─────────────────────── Carteiras
                (conta, cartão de crédito, dinheiro)

Movimento: ENTRADA · SAÍDA · TRANSFERÊNCIA
  valor · data do fato · data que sai · categoria
  bolso (casa · meu · negócio) · pasta · quem lançou · quem pagou · parcela 3/10

Pasta (opcional): "Pedro", "Viagem Bahia", "Reforma"
  vive DENTRO de um bolso e só recebe lançamento daquele bolso

Transferência
  pagar a fatura; tirar do negócio para a casa
  nunca conta como gasto nem como receita, em lugar nenhum

Regra
  "Posto Shell → transporte, da casa" (aprendida uma vez, aplicada sozinha)
```

**Os três tipos de movimento são a regra que evita a maior classe de erro do sistema.** Pagamento de fatura e retirada do negócio são a mesma coisa: dinheiro mudando de lugar, não dinheiro nascendo ou sumindo. Contar qualquer um dos dois como gasto (ou como receita do outro lado) erra todos os totais ao mesmo tempo.

Com duas datas, o painel dá as duas respostas sem inventar nada depois: **para onde foi** (pela data da compra) e **quanto ainda vai sair** (pela data de vencimento).

⚠️ Quem tenta encaixar cartão de crédito num modelo de uma data só reescreve o banco no terceiro mês. No Brasil a maior parte do gasto passa pelo cartão, e a compra de hoje só vira dinheiro saindo daqui a 40 dias.

## 8. Modo negócio (MEI)

**Correção do usuário, 19/09/2026: negócio e casa são coisas distintas.** O produto **não** se organiza em torno de "o negócio paga a casa" — isso é herança do Minha Lida, onde a fazenda é a fonte de renda da família. Aqui são dois livros separados; o que os liga é uma transferência ocasional, não a pergunta central.

Consequências:

- **Dois contextos, não um total.** O seletor Casa | Negócio troca o contexto inteiro — cada um com suas carteiras, categorias e mês. Nenhuma tela soma os dois.
- **A retirada é transferência.** Dinheiro que sai do negócio para a casa não é despesa do negócio nem receita da casa. Lançar como despesa faz o MEI achar que não lucra nada.
- **Cada modo se vende sozinho.** Alguém pode usar só o negócio, ou só a casa. A ligação é conveniência, não o motivo de comprar.

O que o modo negócio tem de próprio:

- **O teto.** "Faturou R$ 63.400 dos R$ 81.000." Estourar desenquadra o MEI e a conta de imposto sobe; quase ninguém acompanha durante o ano e descobre em dezembro. *(Conferir o valor vigente — há projeto de aumento em tramitação.)*
- **O DAS, dia 20.** Lembrete mensal, na carona da conversa, custo zero.
- **O lucro.** Entrou, saiu, sobrou — do negócio, sem nada da casa misturado.

**Nota fiscal por foto, sem IA cara:** toda NFC-e e NF-e traz QR code com a chave de acesso de 44 dígitos. Ler o QR é biblioteca local — custo zero e exato, sem alucinação. Visão só para nota velha em papel sem QR.

**A linha que não se cruza** (escrever no termo de uso): não emite nota (exige certificado e integração com prefeitura — é outro produto); não declara nada, nem DAS nem DASN-SIMEI (lembra e entrega o número; quem declara é a pessoa); não dá conselho fiscal ("está a R$ 17.600 do teto" é fato, "pode faturar mais" é opinião contábil).

**Fora:** conciliação bancária, emissão de documento, relatório contábil, estoque, separação por cliente ou projeto.

## 9. Custo baixo por desenho

Restrição do usuário (18/09/2026): simples, sem gasto grande em infraestrutura e IA, mas que resolva o problema de verdade. A economia vem **da entrada, não do corte de funcionalidades**.

**Onde o dinheiro vai**

| | Custa | Escala com |
|---|---|---|
| Infraestrutura | quase nada (serviço que dorme + Postgres pequeno) | tempo ligado |
| Mensagens (Meta) | resposta dentro de 24h da mensagem da pessoa: grátis. Aviso por iniciativa própria: pago | avisos, não uso |
| IA | por mensagem processada | cada lançamento |

*100 pessoas × 60 lançamentos/mês ≈ 14 MB/ano — cabe em plano gratuito. Confirmar a tabela atual da Meta antes de definir preço.*

**A IA é exceção, não caminho principal.** Ordem de processamento:

1. **Regra aprendida** — estabelecimento já visto antes, resolve sem ler nada
2. **Parser** — número + palavra conhecida, dicionário de ~300 lojas e serviços
3. **Modelo barato**, só para o que sobrou

Depois de ~30 dias a maioria das mensagens nunca chega a um modelo. A regra aprendida é ao mesmo tempo conforto de uso e **controle de custo**.

**Duas economias concretas**

- **Boleto não precisa de IA.** A linha digitável já codifica valor e vencimento; ler o código de barras é biblioteca local, custo zero e mais exato que um modelo.
- **Foto de cupom sai do v1.** É a chamada mais cara (visão) para economizar os três segundos de digitar o valor. Troca ruim. Áudio fica: transcrição é barata e cai no mesmo parser.

**O aviso pega carona.** Em vez de mandar "vence amanhã" por iniciativa própria (mensagem paga), a resposta ao lançamento da pessoa já leva o alerta junto: *"Anotado. E o aluguel vence sexta; a fatura já está em R$ 3.842."* Quem usa toda semana nunca gera mensagem paga. Só quem sumiu recebe aviso pago — e esse vale o preço.

**O que não se corta:** o acerto da casa. Parece avançado, mas é pura aritmética — nenhuma IA, nenhuma infraestrutura. É o mais barato de construir e o único que os concorrentes não têm. *Simplicidade se compra cortando IA, não cortando o diferencial.*

⚠️ **Risco:** a varredura do Minha Lida mostrou que os piores bugs estavam justamente no parser feito à mão (`numeroBR` lendo "1200.50" como 120050 e "2k" como 2). Trocar modelo por regex economiza dinheiro e **paga em bug**. Só vale com bateria de testes do parser desde o primeiro dia e o modelo como rede de segurança quando ele não tiver certeza.

## 10. Primeira versão

**Entra:** lançar por texto e áudio · 6 categorias fixas · a chave casa/meu · o campo de bolso (casa · meu · negócio) no banco **desde o primeiro dia** · boleto por código de barras · cartão com fatura e parcelas · convidar familiares · o painel com as quatro telas acima · o acerto.

**Logo atrás, e é o que se cobra:** o modo negócio da seção 8.

**Fica de fora:** foto de cupom · Open Finance · metas e reserva de emergência · orçamento por categoria · relatórios e Excel · investimentos · múltiplas moedas · relatório para imposto de renda · gráficos.

## 11. Decisões em aberto

- **Rateio da casa: meio a meio ou proporcional à renda?** A segunda é mais justa quando o casal ganha diferente, mas exige que cada um informe quanto ganha — o dado mais sensível que existe dentro de uma casa. Protótipo com os dois lados: o layout do painel, tela "O acerto".
- Nome, domínio e marca. **Precisa caber em casa e em negócio** — um nome só sobre casa não estica.
- Stack (a infraestrutura já está decidida pela seção 8: um serviço só, que dorme, mais um Postgres pequeno).
- Preço, e se cobra por casa ou por pessoa.

## 12. Contexto herdado (conhecimento, não código)

Do Minha Lida vêm três aprendizados que valem aqui:

- **O WhatsApp é o único canal de captura; o painel nunca cria lançamento.** Separar isso mantém o produto simples.
- **Classificar uma vez e a regra se aplica sozinha depois.**
- **Dado financeiro de família é sensível na LGPD** — termos e política de privacidade próprios desde o início.

E um alerta: o mercado de finanças pessoais é **muito mais disputado** que o do agro. Já existem apps grandes e robôs de WhatsApp (ex.: Zeca das Contas). O diferencial — o acerto da casa, item 4 — precisa estar claro antes de construir.
