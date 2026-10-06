# PDV — frente de caixa

Venda no balcão: leitor de código de barras (a qualquer momento, até com o
pagamento aberto), balança, troco, Pix, cartão, caderneta e vale-troca; o
turno do caixa (abertura, sangria, suprimento, recebimento de caderneta,
fechamento às cegas); devolução e troca; relatório e etiquetas.
Menu **Vender → PDV · Caixa**, ou **+ Novo → Abrir o PDV**. Planos Plus, Pro e
Premium.

Código: `src/pdv/caixa.js` (o turno), `src/pdv/venda.js` (a venda),
`src/pdv/config.js` (configuração, PIN do gerente, contas, maquininha,
balança), `src/pdv/devolucao.js` (devolução e vale), `src/pdv/relatorio.js`,
`src/pdv/etiquetas.js` (EAN-13/EAN-8 em SVG), `src/pdv/maquininha.js`
(maquininha integrada e Pix com confirmação), `src/pdv/web.js` (rotas),
`src/html-pdv.js` (telas). Migrações `034_pdv.sql`, `035_pdv_completo.sql`,
`036_pdv_categorias.sql`, `038_pdv_maquininha.sql`.

## Comparação com o mercado

| | Bling PDV | Kyte | Stone / Mercado Pago | Square / Shopify POS | **Zappy Core** |
|---|---|---|---|---|---|
| Onde roda | navegador | app (celular) | maquininha / app | tablet / app | **navegador, no computador e no celular** |
| Código de barras | leitor | câmera | leitor | leitor / câmera | **leitor a qualquer momento (até no pagamento) + câmera; `3*` para quantidade** |
| Balança | sim | não | não | — | **etiqueta de balança (prefixo 2), por preço ou peso** |
| Código desconhecido | cadastrar depois | cadastrar | — | cadastrar | **cadastro rápido ali e o item já entra** |
| Formas | várias | várias | as da maquininha | várias + dividido | **dinheiro (troco), Pix com QR, débito, crédito (bandeira, autorização, parcelas), caderneta, vale-troca — e dividido** |
| Maquininha integrada | sim (TEF) | não | é a própria | sim | **Mercado Pago Point: o valor vai para a maquininha e a aprovação volta sozinha (bandeira, autorização, parcelas); estorno ao cancelar** |
| Pix | QR | QR | QR | — | **QR dinâmico com confirmação automática: a venda conclui quando o Pix cai** |
| Taxa da maquininha | não | não | sim | sim | **taxa e prazo por forma: o recebível cai na data certa, já líquido** |
| Fiado / caderneta | contas a receber | sim | não | não | **caderneta do cliente, mostrando quanto deve; recebe no caixa** |
| Devolução / troca | sim | básico | estorno | sim | **por item, estoque volta; dinheiro, Pix, estorno, vale-troca ou abater da caderneta** |
| Gerente | permissão | — | — | PIN | **PIN do gerente para desconto acima do limite, cancelar e devolver** |
| Vendas em espera / orçamento | sim | — | — | sim | **sim (F7) e orçamento aprovado vira venda (F8)** |
| Sem internet | não | sim (app) | sim (maquininha) | sim | **sim: a venda fica guardada e sobe sozinha, sem duplicar** |
| Turno do caixa | sim | básico | — | sim | **abertura, sangria, suprimento, fechamento cego, relatório Z; a quebra vira lançamento** |
| NFC-e | sim | não | não | — | **sai sozinha ou num clique; uma linha de pagamento por forma, com bandeira** |
| Recibo | impresso | WhatsApp | impresso/SMS | e-mail/SMS | **80 mm para imprimir e no WhatsApp do cliente** |
| Etiquetas | sim | não | — | sim | **EAN-13 impresso; produto sem código ganha código interno (29…)** |
| O dono fica sabendo | relatório | app | app | app | **o fechamento chega no WhatsApp dele** |

O que é só nosso: o PDV é a **mesma venda** do WhatsApp e do painel — o
estoque, o caixa, a caderneta, o painel ("o que fazer agora"), o Histórico
(desfazer), o fiscal e o pacote do contador já sabem da venda na hora, sem
integração.

## A tela

- **Leitor de código de barras em qualquer momento.** O leitor USB/Bluetooth
  "digita" o código em rajada e termina com Enter. A tela reconhece a rajada
  (6+ teclas, menos de 35 ms entre elas) **esteja onde estiver o cursor**: na
  busca, no desconto, na busca de cliente ou com o **pagamento aberto** — o
  item entra, o total se refaz e o campo onde o cursor estava volta ao que
  era. Não precisa configurar nada no leitor. A luz "leitor pronto" pisca a
  cada leitura.
- **Busca única**: nome, SKU ou código. `3*789…` = 3 unidades. Texto que não
  acha produto vira item avulso (pede o valor).
- **Código que não existe**: abre "Código novo" para cadastrar ali (nome,
  preço, estoque) e o item já entra — para quem pode cadastrar produto. Se o
  nome já existe, o código passa a ser daquele produto.
- **Balança**: etiqueta de 13 dígitos começando com `2` traz o código do
  produto e o preço (ou o peso) — configurável. Um código cadastrado igual
  tem preferência.
- **Câmera** do celular lê o código (onde o navegador tem `BarcodeDetector`).
- **Os produtos que mais saem** aparecem primeiro, em blocos grandes.
- **Carrinho**: +/−, remover, e por item: quantidade, preço e desconto.
  Desconto no total em R$ ou % (F4). Cliente (F6). Sobrevive a recarregar.
- **Desconto acima do limite** (padrão 10%, contando preço mexido para baixo
  da tabela): pede o PIN do gerente. Gerente, proprietário e titular não
  precisam.
- **Vendas em espera** (F7): o cliente foi buscar mais uma coisa; a próxima
  venda segue e depois a outra volta.
- **Orçamento** (F8): o número da proposta aprovada carrega o carrinho; a
  proposta fica ligada à venda.
- **Pagar** (F9 ou Enter na busca vazia): uma ou mais formas.
  - Dinheiro: valor recebido e cédulas rápidas → troco na tela.
  - Pix: QR Code com o valor, da chave Pix da empresa. O operador confere
    no app do banco e conclui (campo opcional para o código da transação).
  - Débito e crédito: bandeira, código de autorização (opcional), parcelas,
    e a taxa estimada aparece. A cobrança é na maquininha da loja.
  - Caderneta: conta a receber do cliente (vence em 7, 15, 30 ou 60 dias),
    mostrando quanto ele já deve.
  - Vale-troca: digita (ou passa no leitor) o código; mostra o saldo; o
    vale paga parte ou tudo.
- **Depois**: troco grande na tela, recibo (80 mm ou WhatsApp) e NFC-e
  (sozinha, se a empresa ligou "emitir ao vender", ou num clique).
- Atalhos: **F2** busca · **F4** desconto · **F6** cliente · **F7** espera ·
  **F8** orçamento · **F9** pagar (com o pagamento aberto: concluir/cobrar) ·
  **F10** nova venda (a do carrinho vai para Vendas em espera) ·
  **Alt+1** dinheiro · **Alt+2** Pix · **Alt+3** débito · **Alt+4** crédito ·
  **Alt+5** caderneta · **Alt+6** vale-troca (de qualquer lugar: abre o pagamento
  já na forma) · **Esc** fecha (com a maquininha esperando: cancela a cobrança).

## Maquininha e Pix integrados

PDV → Configurar → **Maquininha e Pix integrados**:

- **Mercado Pago Point** (cartão) + **Pix com confirmação**: o access token
  da conta (guardado cifrado) e a maquininha Point da lista; ao salvar, ela é
  posta no modo PDV.
- **Maquininha simulada**: para treinar a equipe (aprova em 3 s; valor
  terminado em ,13 é recusado).
- **Sem integração**: o operador digita bandeira e autorização (qualquer
  maquininha).

No pagamento: **Débito/Crédito → "Cobrar na maquininha"** (Enter/F9). O valor
vai para a maquininha, a tela mostra "passe o cartão" e, aprovado, o
pagamento entra com bandeira, autorização, final do cartão e parcelas — e a
venda conclui sozinha. Recusado mostra o motivo (ex.: limite insuficiente);
Esc cancela a cobrança na maquininha. **Pix → QR dinâmico**: a venda conclui
quando o pagamento cai (há o botão "recebi pelo app do banco" para o caso
de demora). Cancelar a venda pede o **estorno** ao Mercado Pago.

Segurança: cada cobrança é uma linha (`pdv_cobranca`); o servidor só aceita
um pagamento integrado se a cobrança desta empresa está **aprovada**, com o
**mesmo valor e forma**, e **ainda não pagou outra venda**. Bandeira,
autorização e parcelas gravadas são as que o provedor devolveu, não as da
tela. Stone, PagBank, Cielo e Getnet integram por app no terminal (SDK) —
ficam para o app Android.

No sandbox: Estilo Moda usa o Mercado Pago falso (aprova em 4 s), o Pet Shop
a simulada.

## O dinheiro no lugar certo

Na primeira venda o PDV cria as suas contas (carteiras), e cada forma vai
para a sua:

| Forma | Conta | Como entra |
|---|---|---|
| Dinheiro | PDV · Gaveta do caixa | recebido na hora |
| Pix | PDV · Banco (Pix) | recebido na hora |
| Débito / crédito | PDV · Maquininha (a receber) | um recebível por parcela, na data em que a maquininha paga, e a taxa como despesa "Taxas de cartão" — os dois dão baixa sozinhos no dia |
| Caderneta | conta a receber do cliente | pendente até ele pagar |
| Vale-troca | PDV · Vales-troca | o vale emitido é um crédito do cliente; usar o vale baixa esse crédito |

- **Sangria** e **suprimento** são transferências (gaveta ↔ cofre ou banco)
  — não são venda nem gasto.
- **Quebra de caixa**: a diferença do fechamento vira lançamento "Quebra de
  caixa" (falta ou sobra), para o resultado bater com a gaveta.
- Taxas e prazos padrão (mudam em PDV → Configurar): débito 1,99% em 1 dia,
  crédito à vista 3,49% em 30 dias, parcelado 4,99% com as parcelas de 30 em
  30 dias.

## O caixa (o turno)

- **Abrir**: operador e fundo de troco. Um caixa aberto por pessoa.
- **Sangria** (nunca mais do que há na gaveta) e **suprimento**.
- **Receber caderneta**: o cliente paga o que deve no balcão (dinheiro, Pix
  ou cartão); em dinheiro, conta no esperado da gaveta.
- **Vendas do caixa**: reimprimir, mandar o recibo, **cancelar** (estoque
  volta, valor sai; com NFC-e autorizada, cancela-se a nota primeiro; PIN do
  gerente se configurado).
- **Fechar às cegas**: o operador digita o dinheiro contado **antes** de ver
  o esperado; opcionalmente os totais de Pix/débito/crédito. O relatório Z
  mostra esperado × contado e a diferença — e o resumo vai para o WhatsApp do
  dono.

Esperado em dinheiro = fundo + vendas em dinheiro (sem o troco) +
recebimentos de caderneta em dinheiro − devoluções em dinheiro − sangrias +
suprimentos.

## Devolução e troca

PDV → Devolução: o número da venda, os itens e quantos voltam (devolução
parcial vale; o que já voltou não volta de novo). O estoque volta na hora. O
valor volta como:

- **vale-troca** (código de 8 letras e números, validade padrão 90 dias,
  comprovante para imprimir) — o mais comum na troca;
- dinheiro (sai da gaveta), Pix, estorno no débito ou no crédito;
- **abater da caderneta** do cliente.

Pede o PIN do gerente quando configurado. Tudo fica no caixa do turno e no
relatório.

## Configurar, relatório e etiquetas

- **PDV → Configurar** (gerente, proprietário ou titular): taxas e prazos da
  maquininha, limite de desconto, o que exige gerente (desconto, cancelar,
  devolver), o **PIN do gerente** (4 a 8 dígitos, guardado com scrypt),
  balança (prefixo, dígitos, preço ou peso) e validade do vale.
- **Relatório do PDV** (quem vê o financeiro): por forma, por operador, por
  hora, produtos que mais saem, descontos, cancelamentos, devoluções, quebras
  de caixa e taxas de cartão.
- **Etiquetas**: escolhe produtos e quantidades e imprime EAN-13 (com ou sem
  preço). Produto sem código ganha um código interno começando com `29` (a
  faixa que o GS1 reserva para uso da loja).
- **Painel**: "caixas abertos agora".

## Impressão automática e gaveta (out/2026)

O cupom sai **sozinho** depois da venda, e a gaveta abre no troco. O documento é a **NFC-e**
(DANFE NFC-e com QR Code) quando houver; se ela está sendo emitida, o cupom espera até 6 s.
Sem resposta da SEFAZ, sai em contingência, com o aviso. Sem nota, sai o recibo não fiscal
(se a loja marcou). `src/pdv/cupom.js` monta o MESMO conteúdo em dois formatos:

| Jeito | Como | Gaveta | Instalação |
|---|---|---|---|
| **Navegador** (Fase 1) | quadro escondido com `/pdv/cupom/<venda>?auto=1` → `window.print()`; com o atalho do Chrome `--kiosk-printing` não aparece a janela | pelo driver da impressora ("abrir gaveta antes de imprimir") — abre em toda impressão | nenhuma |
| **Zappy Agente** (Fase 2) | `agente/zappy-agente.mjs` em 127.0.0.1:17890; o PDV pega `/pdv/cupom/<venda>/escpos` e manda ao agente | pulso ESC/POS **só na venda com dinheiro** (regra `dinheiro`/`sempre`/`nunca`) | `instalar.ps1` (Node + tarefa no login) |

- O PDV procura o agente ao abrir (e a cada minuto); se ele falhar numa impressão, cai para o
  navegador sozinho.
- O agente imprime em impressora **USB do Windows** (spooler, modo RAW), **de rede** (porta
  9100) ou **serial** (COM). Acentos na página 850, QR nativo (`GS ( k`) ou em texto,
  guilhotina, fila (um cupom por vez).
- Segurança do agente: só escuta em 127.0.0.1 e só aceita pedidos do site do Zappy (Origin);
  outro site aberto no computador recebe 403. Responde ao preflight de rede privada do Chrome.
- "Abrir gaveta" sem venda: botão no topo do PDV e na página; fica na **auditoria** (quem, caixa,
  motivo).
- **Alerta de sangria**: dinheiro esperado na gaveta acima do limite da loja → aviso na tela.
- Tela **PDV → Mais → Impressora e gaveta** (`/pdv/impressora`): estado do agente, escolher a
  impressora, imprimir teste, abrir gaveta, passo a passo dos dois jeitos e (dono/gerente) a
  configuração: imprimir sozinho / perguntar / não, vias, 80/58 mm, gaveta, QR, recibo, limite.
- Testes: `impressao.test.mjs` (formatos e o agente de verdade, com impressora de rede falsa) e
  `pdv-banco.test.mjs` (rotas, CSP, gaveta só no dinheiro, auditoria, configuração, alerta).

Pendências: um instalador `.exe` assinado (hoje o `instalar.ps1` usa o Node; o Windows pode
avisar por ser script baixado); aplicativo Android para maquininha smart/Sunmi (Fase 3).

## Sem internet

A tela fica aberta e a venda continua: ela vai para uma fila no aparelho
(com um id) e sobe a cada 15 segundos ou quando a conexão volta. O servidor
grava cada id uma vez só. Recusa do servidor (ex.: sem estoque) aparece como
erro — não vai para a fila.

**Abrir sem internet (out/2026):** o service worker `/pdv/sw.js` (escopo `/pdv`) guarda a
última tela de venda aberta com conexão — catálogo, clientes e o caixa vêm dentro dela — e a
devolve quando não há internet. Só a tela `/pdv` é guardada; se o servidor responder que a
pessoa saiu (redireciona para entrar), a cópia é apagada. Primeira vez no aparelho: precisa
abrir o PDV uma vez com internet.

**Recibo sem internet:** montado no próprio navegador (HTML, ou ESC/POS direto para o Zappy
Agente, que é local), com "VENDA SEM INTERNET — o cupom fiscal sai quando a conexão voltar".
A gaveta abre pelo agente mesmo sem internet. Quando a fila sobe, a NFC-e sai (se a loja emite
ao vender) e pode ser reimpressa em Vendas do caixa.

Conferido no navegador (05/10): servidor desligado → a tela abriu, venda em dinheiro com troco,
recibo com o aviso; servidor de volta → a fila subiu sozinha, uma venda só.

**Ainda não (espera o piloto com certificado A1):** NFC-e em contingência assinada DENTRO da
loja quando a internet cai — o agente guardaria o certificado e uma faixa de números por caixa.

## Segurança

- Rota exige "lançar venda" (perfis.js); cadastro rápido exige "editar
  produtos"; relatório exige ver o financeiro; configurar é do gerente.
- As chamadas da tela exigem o token da sessão no cabeçalho `x-form` e a
  mesma origem; a página só fala com o próprio servidor (`connect-src
  'self'`).
- O código de barras tem dígito verificador conferido (GTIN/EAN) e não se
  repete na mesma empresa.
- O LGPD (exportar meus dados) inclui caixas, operações, pagamentos, vales e
  devoluções.

## Testes

`testes/pdv.test.mjs` (sem banco: formas, troco, desconto por item, vale,
recebíveis, balança, EAN, NFC-e) e `testes/pdv-banco.test.mjs` (de ponta a
ponta: turno, leitor, venda dividida, repetida, caderneta, cartão →
recebíveis e taxa, devolução → vale → venda paga com vale, PIN, sangria,
cancelamento, fechamento cego).

## Próximos passos

1. Stone, PagBank, Cielo e Getnet (app no terminal, quando houver o app
   Android) e o aviso do Mercado Pago por webhook (hoje a tela pergunta a cada
   1,5 s).
2. Página que abre do zero sem internet (service worker).
3. Comissão do vendedor por venda do PDV e metas por turno.
