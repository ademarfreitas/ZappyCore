# Auditoria do Zappy Core — 05/10/2026

Olhar de consultor de PME e de ERP/CRM sobre o código em produção (revisão 00069).
Foco no que mexe com **dinheiro, acesso e confiança nos números**. Cada achado foi
conferido no código (arquivo:linha). As correções estão marcadas logo abaixo.

> **Correções feitas em 05/10 (publicadas na revisão 00070):** achados 1, 2, 3, 4, 5, 6, 7 e 11 —
> migração `048_auditoria_correcoes.sql`, testes em `assinatura-banco` (troca com
> diferença, estorno) e `auditoria-banco` (os demais).
>
> - **1:** subir de plano no meio do período gera cobrança avulsa da diferença
>   proporcional (`diferencaDaTroca`); o plano novo vale quando ela é paga, até a
>   mesma data. Abaixo de R$ 5 (mínimo do Asaas), vale na hora.
> - **2:** "preparar" recusa com as duas etapas ligadas.
> - **3:** estorno feito ou contestação aberta encerra o plano ontem (somente
>   leitura), uma vez. Pedido de estorno sozinho não mexe.
> - **4:** o reajuste confere a data lida; a fila de webhooks reserva com `SKIP LOCKED`.
> - **5:** a conciliação confere o valor e o índice único em `movimento_id`.
> - **6:** o PDV lê o preço de tabela do cadastro.
> - **7:** 5 PINs errados travam por 15 minutos.
> - **11:** trocar a senha derruba as outras sessões.
>
> **Segunda leva (05/10, publicada só depois da bateria):** 8, 9, 10, 12 e os baixos.
> - **8:** "Lançar comissões" lança só a diferença do que entrou depois (e a tela
>   mostra "lançada R$ X · falta R$ Y"). Dois cliques não duplicam.
> - **9:** o destino do webhook tem o nome resolvido e é recusado se apontar para
>   rede interna (na criação e a cada envio), sem seguir redirecionamento.
>   Cabeçalhos novos: `X-Zappy-Momento` e `X-Zappy-Assinatura-V2` (o v1 continua).
> - **10:** contrato só aceita cliente/fornecedor da própria empresa e categoria
>   que existe.
> - **12:** a regra para conta vencida há +30 dias é da empresa ("trava" ou "não
>   trava"), na ficha do cliente, só para proprietário/gerente; o limite definido
>   vale sempre. Salvar as alçadas não apaga mais essa regra.
> - **Baixos:** o aniversário do contrato segue o dia do início (31/01 não vira
>   28); a sugestão de conciliação usa a data do pagamento para o que já foi pago
>   e o saldo para o que foi pago em parte; OFX em UTF-8 ou Windows-1252 com
>   acento certo; apagar webhook entra na auditoria.

**O que foi revisado:** login, senha e duas etapas; assinatura e cobrança (Asaas);
crédito, aprovações, contratos, comissões, conciliação, API e webhooks; venda do PDV.
**Ainda não revisado a fundo:** parser.js (leitura das mensagens), fiscal, CRM,
importação, telas HTML e o fluxo do WhatsApp.

## Crítico

### 1. Plano mais caro pelo preço do Essencial (receita)
`pagamento/assinaturas.js:116-141`
- Subir de plano no meio do período libera o plano novo **na hora e de graça até o
  próximo vencimento**. Descer de plano só vale no próximo pagamento.
- Repetindo "sobe → desce" a cada ciclo, o cliente usa o Empresa+ CRM pagando R$ 89,90.
- No anual é pior: quem pagou o Essencial anual sobe para o CRM e ganha até 11 meses
  sem pagar a diferença.
- **Correção:** cobrar a diferença proporcional (cobrança avulsa no Asaas) e só liberar
  quando for paga. Ou então: a subida vale a partir do próximo vencimento.

## Alto

### 2. Duas etapas desligam sem código
`mfa.js:246` · `servidor.js:3385`
- A ação "preparar" grava `mfa_ativo_em = NULL`. Quem tem uma sessão aberta (um
  computador esquecido logado, um cookie roubado) desliga as duas etapas com um clique.
- **Correção:** com as duas etapas ativas, "preparar" exige o código atual.
  - O link "senha" do WhatsApp continua entrando sem as duas etapas. É uma decisão
    de produto, mas deve ficar escrita.

### 3. Estorno e chargeback não tiram o plano
`pagamento/asaas.js:87`
- O conjunto `DEVOLVIDA` existe, mas não é usado em lugar nenhum.
- Pagamento estornado ou contestado continua liberando o plano até `plano_ate`.

### 4. Tarefas automáticas rodando em dobro
`servidor.js:3980-3988`
- Os jobs de reajuste de contrato e de entrega de webhooks rodam em cada instância do
  Cloud Run, sem trava. Não há `max-instances` configurado.
- Com 2 instâncias ao mesmo tempo:
  - o contrato pode ser **reajustado duas vezes** (o UPDATE não confere o
    `proximo_reajuste` antigo);
  - o webhook pode ser entregue duas vezes.
- **Correção:**
  - reajuste com `AND proximo_reajuste = <o lido>` e conferir o rowCount (ou `comTrava`);
  - fila de webhooks com `FOR UPDATE SKIP LOCKED`.

### 5. Conciliação pode dar baixa errada
`conciliacao.js:288-294, 270, 315`
- Ao escolher o lançamento à mão, o **valor não é conferido**: uma linha de R$ 100 no
  extrato pode quitar uma conta de R$ 1.000.
- O mesmo lançamento pode ser ligado a **duas linhas do extrato**. Na conciliação
  automática, dois pagamentos iguais no mesmo dia caem no mesmo lançamento e escondem
  a falta de um deles.
- **Correção:**
  - conferir o valor (ou fazer baixa parcial);
  - índice único em `extrato_bancario.movimento_id`.

## Médio

| # | Achado | Onde | Correção |
|---|---|---|---|
| 6 | O limite de desconto do PDV confia no "preço de tabela" enviado pelo navegador: alterando a requisição, o caixa dá desconto sem o PIN | `pdv/venda.js:59-62` | Ler o preço do produto no banco |
| 7 | PIN do gerente sem limite de tentativas: são 10 mil combinações para 4 dígitos | `pdv/config.js:110` | Travar depois de 5 erros e avisar o dono |
| 8 | Comissão lançada no meio do mês trava o mês: o que for recebido depois nunca vira comissão | `comissoes.js:198` | Lançar só a diferença, ou só depois de o mês fechar |
| 9 | Webhook: o bloqueio de endereço interno é só por texto. Escapam nomes que apontam para IP interno, `172.16–31.x` e redirecionamentos (o fetch segue redirecionamento). A assinatura não tem horário, então o mesmo envio pode ser reenviado | `api-publica.js:116, 160` | Resolver o DNS e bloquear faixas privadas; `redirect: 'manual'`; carimbo de tempo na assinatura |
| 10 | Contrato aceita cliente ou fornecedor de **outra empresa** pelo id (a tela mostra o nome dele); a categoria não é validada | `contratos.js:58, 81` | Conferir `casa_id`; validar a categoria |
| 11 | Trocar a senha não encerra as outras sessões | `senha.js:70` | Encerrar as outras sessões ao trocar |
| 12 | A trava de crédito (conta vencida há 30 dias) vale mesmo para quem nunca configurou crédito e pode barrar venda na caderneta sem o dono esperar | `credito.js:61` | Tornar configurável (travar, avisar ou desligado) |

## Baixo

- O reajuste de contrato prende o dia em 28: um contrato do dia 31 passa a reajustar
  no dia 28 (`contratos.js:16`).
- Para lançamento já pago, a sugestão da conciliação compara o vencimento, não a data
  do pagamento. Também falta tratar a codificação ISO-8859-1 do OFX dos bancos.
- Apagar webhook não entra na auditoria (`api-publica.js:131`).

## Melhorias de negócio (visão de CFO/COO)

1. **Conciliação da maquininha (um depósito = várias vendas, menos a taxa).** É o
   principal trabalho manual da loja física e o que mais gera diferença de caixa.
   Hoje a conciliação é 1 para 1.
2. **Cobrança proporcional na troca de plano** (achado 1). Também é argumento de
   venda: "suba quando quiser, pague só a diferença".
3. **Régua de cobrança do próprio Zappy:** aviso antes do vencimento, no dia e depois.
   Hoje ou paga, ou fica só leitura.
4. **Aprovação de desconto e de cancelamento de nota:** a configuração já existe,
   falta fazer valer fora do PDV.
5. **Conta de demonstração com dados de exemplo:** substitui o teste grátis que todo
   concorrente dá (CONCORRENTES.md).

## Ordem sugerida

1. Hoje: achados 1, 2, 3 e 4 (dinheiro e acesso) e testes de banco para cada um.
2. Esta semana: 5, 6, 7 e 11.
3. Depois: 8, 9, 10 e 12, e as melhorias de negócio.

---

# Segunda rodada — WhatsApp, fiscal, CRM, importação e telas (05/10/2026)

| # | Achado | Risco | Correção |
|---|---|---|---|
| 13 | **Parcela lida como total.** No WhatsApp, "vendi em 3x de 100" gravava R$ 100 (e não 300); "em 10 vezes de 50" gravava R$ 10; "3 parcelas de 200" gravava R$ 3 | Alto: receita e contas a pagar subestimadas | `numero.js`: "N vezes/parcelas" não é valor; "Nx de V" vira N × V quando o total não foi dito antes. "300 em 3x de 100" continua 300. 8 testes novos em `numero.test` |
| 14 | **Alçadas que não valiam.** "Cancelar nota pede aprovação" e "Desconto acima de X%" apareciam em Aprovações, mas só o pagamento era conferido | Alto: o dono marca e acredita que está protegido | Cancelar nota por quem não aprova vira pedido (o "aprovar N" cancela sozinho, com a justificativa do pedido). Desconto acima da alçada no orçamento: só o proprietário (ou o gerente, se a empresa deixar) dá. No PDV continua o PIN do gerente |
| 15 | **Cota de notas estourava** com duas emissões ao mesmo tempo (a cota era lida antes, fora da trava) | Médio | A cota é conferida de novo dentro da trava da empresa, junto com a troca para "processando" |

Verificado e **sem problema**:
- Escape de HTML em todas as telas: todo dado de cliente passa por `esc()`, inclusive títulos de página e opções de seleção.
- Planilhas exportadas: fórmula injetada (=, +, -, @) é neutralizada.
- Campanhas do CRM: saem por link do WhatsApp do próprio dono, nunca em massa pelo número do Zappy. Oferta só vai para quem aceitou (LGPD).
- Importação: tem limite de 2.000 linhas e respeita o limite do plano. Importar de novo atualiza, não duplica.

Melhorias anotadas (sem urgência):
- Na importação, o cliente é casado pelo nome: dois clientes "Maria" viram um só. É melhor casar primeiro pelo CPF/CNPJ ou pelo telefone.
- No WhatsApp, "50 reais e 30 centavos" lê R$ 50.
- Venda pelo WhatsApp com total abaixo do preço do cadastro também é desconto: ainda não passa pela alçada.
