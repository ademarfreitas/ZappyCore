# WhatsApp com custo controlado: sugestões e créditos de campanha

Desde 01/10/2026 a Meta cobra por mensagem no Brasil (serviço/utilidade
R$ 0,035; marketing R$ 0,3217; 1.000 grátis por número por mês). O Zappy usa um
número só, então cada mensagem que sai é custo do Zappy. Este documento explica
como o custo fica preso ao preço do plano.

## Três tipos de mensagem

| Tipo (`envio_mes.tipo`) | O que é | Quem paga | Controle |
|---|---|---|---|
| `servico` / `modelo` | resposta ao que o dono mandou | o plano | **uso justo**: até 30% do preço do plano por mês (`whatsapp_uso_justo_pct` no console). Acima disso, o bot avisa uma vez por dia e manda usar o site. Só vale para planos com limite de WhatsApp (Essencial). |
| `proativo` | o Zappy manda sem ser chamado: resumo do dia, resumo do mês, alertas, agenda, cobrança da régua | o plano | **teto por plano** (`TETO_PROATIVO` em `src/envios.js`): Essencial R$ 3 · Empresa+ R$ 8 · PDV R$ 10 · CRM R$ 15 por mês. Acabou, o resumo vira aviso no painel e a cobrança volta para a lista do dono ("Abrir no meu WhatsApp"). |
| `marketing` | campanha para os clientes da empresa | **créditos** comprados à parte | sem crédito, não sai. |

A empresa certa é anotada pelo contexto `comRemetente(casaId, tipo, fn)`
(AsyncLocalStorage); `whatsapp.js` conta cada envio com esse tipo e empresa.
O console (Admin → custo por cliente) já soma os quatro tipos, e a triagem
avisa quando o WhatsApp passa de 15% da receita do cliente.

## Sugestões (agentes que esperam o OK)

`src/agentes.js`. Uma vez por dia, dentro do resumo (zero mensagem a mais), o
Zappy propõe até quatro coisas, numeradas:

1. **Cobrança**: régua no modo "aprovar" com lista → mandar as cobranças (mostra o custo); régua desligada e gente devendo → ligar a régua.
2. **Compra**: fornecedores com item que acaba antes do pedido chegar → pedidos em rascunho.
3. **Recuperar clientes** (CRM): os 10 "sumindo" que mais compravam → campanha pronta; com crédito e modelo aprovado, sai pelo Zappy para quem aceitou ofertas.
4. **Conciliação**: linhas do extrato com par certo → conciliar em lote.

O dono responde **"sim 1"**, **"sim todas"**, **"não 2"** ou **"sugestões"** no
WhatsApp, ou usa a página **/sugestoes** (também liga/desliga cada tipo). Cada
sugestão executa uma vez só e respeita a permissão do cargo. As não decididas
expiram no dia seguinte. Na tela e no texto o nome é "sugestão" (no Zappy
"proposta" é orçamento).

## Créditos de campanha

`src/creditos.js`, página **/creditos** (plano CRM). Pacotes (cobrança avulsa no
Asaas, `externalReference = pacote:<casa>:<código>`):

| Pacote | Mensagens | Preço | Por mensagem |
|---|---|---|---|
| c100 | 100 | R$ 54,90 | R$ 0,549 |
| c500 | 500 | R$ 249,00 | R$ 0,498 |
| c1000 | 1.000 | R$ 449,00 | R$ 0,449 |

O aviso de pagamento credita uma vez; estorno/contestação tira. Na campanha, o
botão **"Mandar pelo Zappy"** reserva o crédito antes de enviar (dois cliques não
gastam duas vezes), manda só em horário comercial, só para quem aceitou ofertas
e não pediu SAIR, no máximo 500 por vez, e devolve o crédito do que o WhatsApp
recusou. "SAIR" de quem recebeu campanha descadastra o cliente.

## Configuração

| Variável | Para quê |
|---|---|
| `WHATSAPP_MODELO_CAMPANHA` | nome do modelo **de marketing** aprovado na Meta: `{{1}}` primeiro nome, `{{2}}` empresa, `{{3}}` texto da campanha (uma linha). Sem ele, a campanha continua só pelo WhatsApp do dono. |
| `WHATSAPP_MODELO_COBRANCA`, `WHATSAPP_MODELO_RESUMO` | já existiam; agora contam como `proativo`. |

Parâmetros no console (`admin_parametro`): `meta_preco_mensagem` (0,035),
`meta_preco_marketing` (0,3217), `whatsapp_uso_justo_pct` (30).

Migração **072** (`agente_proposta`, `credito_campanha`, `pacote_compra`,
`casa.agentes`, tipos novos em `envio_mes`, canal em `campanha_envio`): só cria
estrutura, não mexe em dado existente.

Testes: `testes/agentes.test.mjs` (puro) e `testes/agentes-banco.test.mjs`.
