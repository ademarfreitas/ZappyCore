# Cobrança — régua automática e boleto registrado (CNAB 240)

Código em `src/cobranca/` (`regua.js`, `boleto.js`, `cnab.js`, `boletos.js`,
`web.js`, `html.js`). Migrações 062 (régua e descadastro) e 063 (boleto).
Testes: `testes/regua-banco.test.mjs`, `testes/boleto.test.mjs` (sem banco),
`testes/boleto-banco.test.mjs`.

## Régua de cobrança (`/cobranca/regua`)

- Desligada por padrão; liga quem tem a permissão "empresa".
- Etapas padrão: D-3, no dia, D+3, D+7 (configuráveis). Cada (conta, etapa)
  sai uma vez (`regua_envio`, UNIQUE). Folga de 2 dias para a etapa perdida.
- Contas do mesmo cliente no mesmo dia vão numa mensagem. Conta paga sai da
  régua. Parcela da maquininha (`auto_liquida`) nunca entra.
- Segunda a sábado, 9h–19h (Brasília). Conta somente leitura não cobra.
- Modos: **aprovar** (lista na tela + aviso ao dono uma vez por dia) e
  **automático** (sai pelo número do Zappy).
- Liga no servidor com `REGUA_COBRANCA=1` (de hora em hora).

### Mensagem-modelo (pendente na Meta)

O cliente da empresa nunca falou com o número do Zappy: está fora da janela
de 24 h, e só mensagem-modelo aprovada chega. Sem `WHATSAPP_MODELO_COBRANCA`,
o modo automático cai para a lista de aprovação (com o botão do wa.me, que sai
do WhatsApp do próprio dono). Modelo sugerido (categoria Utilidade, pt_BR):

> Oi, {{1}}! Aqui é da {{2}}. Passando para lembrar do valor de {{3}}, que
> {{4}}. {{5}} Se já pagou, pode desconsiderar.
> Botão de resposta rápida: **SAIR**

Parâmetros: nome, empresa, valor, prazo ("vence hoje (10/11/2026)"), como
pagar (a chave Pix da empresa, quando há).

### Descadastro (SAIR)

O cliente responde "SAIR" (texto ou botão) para o número do Zappy: vale para
toda empresa que o cobrou **pelo Zappy** (`canal` automatico/aprovado). Grava
`cliente.descadastrado_em` e ele sai da régua e das campanhas do CRM. Não há
botão para o dono "reinscrever" — o pedido é do cliente. A cobrança manual
(`/cobrar/<id>`, pelo WhatsApp do dono) continua possível.

## Boleto registrado (`/cobranca/boletos`)

Fluxo: convênio → gerar boletos das contas escolhidas → remessa CNAB 240
(P, Q e R quando há multa) → o dono sobe no site do banco → importa o retorno
(T/U) → baixa automática pelo livro de pagamentos (`registraBaixa`, meio
"boleto", data = dia do crédito), juros/multa como receita
`juros_recebidos` e tarifa como despesa `juros_tarifas`. Importar o mesmo
retorno de novo não baixa duas vezes. Mês fechado (ZPF01): não baixa, mostra
o motivo; reabrindo, o mesmo arquivo baixa.

- Pagador precisa de CPF/CNPJ (boleto registrado exige).
- Multa limitada a 2% (CDC); juros ao mês viram juros ao dia na remessa.
- Fator de vencimento com a nova base (22/02/2025 = 1000).

### Layout usado

FEBRABAN CNAB 240 versão 10 (arquivo `103`, lote `060`), carteira simples,
título "DM", aceite "N", cliente emite e distribui, sem protesto, baixa em 60
dias. Ocorrências do retorno lidas: 02 registrado, 03 recusado, 06/17 pago,
09 baixado (as outras são ignoradas).

### Variações por banco — pendentes

Antes da primeira empresa de cada banco, **homologar o arquivo** no ambiente
de testes do banco (todos têm). O que costuma mudar:

| Banco | Código de barras aqui | O que falta conferir/ajustar |
|---|---|---|
| 001 Banco do Brasil | sim (convênio de 7 dígitos) | convênio de 4 e 6 dígitos (outro campo livre e nosso número com DV); no header o BB quer convênio + carteira + variação nos 20 dígitos do campo 033-052; versão do layout (BB aceita 000/030 em alguns convênios) |
| 237 Bradesco | sim | Bradesco usa CNAB 400 na maioria das carteiras; 240 só em convênios novos — confirmar com a agência |
| 341 Itaú | sim | Itaú registra por CNAB 400 ou API; CNAB 240 de cobrança tem posições próprias (nosso número com carteira) |
| 104 Caixa (SIGCB) | não | campo livre próprio (código do beneficiário + nosso número com DV), versão de arquivo 050/lote 030, código do beneficiário no header |
| 756 Sicoob | não | DV do nosso número com a constante 3197; modalidade e parcela no campo livre; versão 081/040 |
| 748 Sicredi | não | campo livre com posto e byte de geração; usa CNAB 240 próprio |
| 033 Santander | não | código do beneficiário de 7 dígitos, nosso número com DV módulo 11, IOS no campo livre |
| 077 Inter, 260 Nubank, 336 C6 | não | cobrança por API (sem CNAB); integrar quando houver demanda |

Banco sem código de barras aqui: a remessa e o retorno funcionam (o banco
registra e devolve o boleto pronto), mas a folha impressa sai sem as barras.

Também pendente: desconto até o vencimento (segmento P/R já têm os campos,
zerados), protesto, alteração de vencimento (movimento 06 na remessa) e
pedido de baixa (02), e a tarifa por banco no DRE (hoje cai em "Juros e
tarifas bancárias").
