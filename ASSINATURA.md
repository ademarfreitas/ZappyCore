# Assinatura paga, indicação, lembretes e depoimentos

O que leva o Zappy Core do teste grátis ao cliente pagando. Código em
`src/pagamento/` (Asaas), `src/indicacao.js`, `src/lembretes.js`,
`src/depoimentos.js` e `src/passos.js`; tabelas na migração `032_mercado.sql`.

## Como funciona a cobrança

- O dono abre **Minha assinatura** (`/assinatura`) — pelo selo do plano no
  menu, pelo botão "Assinar" em `/planos`, ou mandando *planos* no WhatsApp
  (o bot devolve um link que já entra logado).
- Escolhe plano e ciclo (mensal ou anual). Na primeira vez, informa o CPF ou
  CNPJ de quem paga (o Asaas exige; fica salvo em Minha empresa).
- O Zappy cria o cliente e a assinatura no Asaas (`billingType: UNDEFINED`: a
  pessoa escolhe Pix, boleto ou cartão na página do Asaas) e mostra **Pagar
  agora**. Nenhum dado de pagamento passa pelo Zappy.
- Quando o Asaas avisa que a cobrança foi paga, o Zappy **lê a cobrança de
  volta no Asaas** (o aviso só diz onde olhar) e chama `definePlano` com origem
  `pagamento`. É o único ponto em que dinheiro vira acesso.

Regras que o código garante (testes em `testes/assinatura-banco.test.mjs`):

| Situação | O que acontece |
|---|---|
| Pagou | O plano anda **um ciclo** a partir do maior entre o vencimento pago e o que já valia |
| Aviso repetido (o Asaas entrega "pelo menos uma vez") | O id do evento é guardado; a cobrança tem `aplicado_em`. O plano nunca anda duas vezes |
| Falha ao processar o aviso | Responde 500 e libera o id: o Asaas reenvia |
| Cobrança vencida | Assinatura "atrasada", com o link para pagar. O plano vence na data dele e a conta fica somente leitura — nada é apagado |
| Subir de plano no meio do período | Vale na hora, até a mesma data; o novo valor vem na próxima cobrança |
| Descer de plano | Vale no próximo pagamento |
| Trocar mensal ↔ anual | A próxima cobrança já vem no ciclo novo |
| Cancelar | Some a cobrança futura; o que foi pago vale até o fim |
| "Já paguei" | Lê as cobranças no Asaas e aplica o que estiver pago (serve se o aviso atrasar) |

Trocar de plano **encerra a assinatura no Asaas e abre outra com o mesmo
próximo vencimento** — a API de atualização do Asaas não troca o valor. Quem já
pagou o período não paga de novo.

Conta somente leitura continua podendo assinar, pagar e cancelar.

## Ligar o Asaas

1. Crie a conta de **sandbox** em <https://sandbox.asaas.com> (dinheiro de
   mentira; dá para simular o pagamento de uma cobrança no painel).
2. **Integrações → Chaves de API → Gerar chave.** Cole no `.env.local`:
   `ASAAS_TOKEN=…` e `ASAAS_AMBIENTE=sandbox`. Nunca no chat, nunca em arquivo
   versionado.
3. **Integrações → Webhooks → Adicionar**:
   - URL: `https://<seu domínio>/api/assinatura/aviso`
   - Versão da API: v3 · Tipo de envio: sequencial
   - **Token de autenticação**: um valor aleatório (32+ caracteres) — o mesmo
     vai em `ASAAS_WEBHOOK_TOKEN`. Não use a chave da API aqui.
   - Eventos: todos de **Cobranças** (`PAYMENT_*`) e de **Assinaturas**
     (`SUBSCRIPTION_DELETED`, `SUBSCRIPTION_INACTIVATED`).
4. `npm run segredos` sobe `ASAAS_TOKEN` e `ASAAS_WEBHOOK_TOKEN` para o Secret
   Manager; o `publicar.ps1` só os referencia quando existem.
5. Teste no sandbox: assine um plano, pague no painel do sandbox, confira o
   plano em `/assinatura` e no console (`/admin`).
6. Produção: conta Asaas aprovada (documentos da empresa), nova chave de
   produção, `ASAAS_AMBIENTE=producao`, webhook de produção com outro token.

Se o Asaas ficar 15 avisos seguidos sem resposta 200, ele pausa a fila (e
apaga o que ficar parado mais de 14 dias). O botão "Já paguei" e o próprio
reenvio cobrem atrasos curtos; fila pausada se reativa no painel do Asaas.

## Indique e ganhe

- Cada empresa tem um código de 6 caracteres (sem 0/O/1/I/L). Link:
  `https://<domínio>/?ref=CODIGO`. O dono vê em `/assinatura` e recebe pronto
  mandando *indicar* no WhatsApp.
- O botão "Testar grátis" leva o código até a primeira mensagem do WhatsApp
  ("Indicação: CODIGO"); o cadastro liga a empresa nova a quem indicou.
- No **primeiro pagamento** da indicada, a indicadora ganha **30 dias**
  (`DIAS_DA_INDICACAO`): com assinatura ativa, o plano e a próxima cobrança no
  Asaas andam 30 dias; com plano dado pelo console, só o plano; sem plano, os
  dias esperam o primeiro pagamento dela.
- Uma recompensa por indicada; ninguém indica a si mesmo; só conta indicação
  feita no cadastro.

## Lembrete do fim do teste

Dois dias antes, no último dia e no dia seguinte ao fim, das 9h às 20h. Só para
quem está no teste sem plano pago e sem assinatura. Cada lembrete sai uma vez.

Fora da janela de 24 h a Meta só aceita modelo aprovado. Sugestão de modelo
(categoria **Utilidade**, nome livre, em `WHATSAPP_MODELO_LEMBRETE`):

> Oi, {{1}}! Seu teste grátis do Zappy Core {{2}}. Seus dados ficam guardados.
> Para continuar lançando, responda PLANOS e assine em 1 minuto.

Sem o modelo, o lembrete só vai para quem escreveu ao bot hoje ou ontem.
Roda só com `LEMBRETES=1`, que o `publicar.ps1` liga em produção — o banco é um
só, e um servidor de teste marcaria como enviado o lembrete de um cliente real.

## Depoimentos

Console → **Depoimentos**. Só de cliente de verdade, com o consentimento
anotado (ex.: "WhatsApp 27/09/2026"). O site mostra até 6 publicados; sem
nenhum, a seção não aparece. Depoimento inventado é propaganda enganosa.

## Primeiros passos

O painel da conta nova mostra seis passos conferidos no banco (primeira venda,
cliente, produto, chave Pix, dados da empresa, logo). Some quando tudo está
feito, quando o dono clica "Não mostrar mais", ou depois de 45 dias.
