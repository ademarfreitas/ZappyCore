# Arquitetura — "Você conversa. O ERP trabalha."

Este documento compara a especificação do ERP conversacional (os cinco prompts)
com o que já existe, explica as decisões e diz o que entra em cada etapa.

## 0. Onde estamos

| Pedido | Situação | Onde |
|---|---|---|
| Entrada por WhatsApp: texto, áudio, foto | **feito** | `servidor.js`, `voz.js`, `leitura.js` |
| Linguagem natural → registro estruturado | **feito** (regras + IA só para foto) | `parser.js`, `registro-leitura.js` |
| Nunca inventar, perguntar o que falta | **feito**: valor, cliente, preço, quantidade, vencimento do "não pagou" e da conta a pagar, e se a venda já foi recebida | `parser.js` |
| Clientes, fornecedores, receitas, despesas, contas a pagar/receber | **feito** | `registro.js`, `movimento`, `venda` |
| Inadimplência, faixas de atraso | **feito**: relatório, aging e as consultas ("há mais de 30 dias", "quem deve há mais tempo", "quanto o João me deve", taxa de recebimento) | `relatorios.js`, `perguntas-dados.js` |
| Fluxo de caixa, projeção, dashboard, indicadores | **feito** (13 semanas, ponto de equilíbrio, concentração, anomalia) | `analise.js`, `html.js` |
| Relatórios | **feito** (7 relatórios + planilha; fornecedores com cadastro no site) | `relatorios.js` |
| Planos que restringem recursos | **feito** | `planos.js` |
| LGPD (termos, exportar, apagar, cifra, logs sem dado) | **feito** | `titular.js`, `cifra.js`, `juridico.js` |
| **Registrar a mensagem original e como foi interpretada** | **feito** | `operacao` |
| **Corrigir e desfazer qualquer registro, com histórico** | **feito** (inclui estoque e conta fixa) | `operacoes.js` |
| **Confirmar operação crítica** | **feito** (valor alto ou 10× o habitual POR LANÇAMENTO) | `operacoes.js` |
| **Pergunte à sua empresa** | **feito** | `perguntas.js` |
| **Simulador (cenário que não toca o dado real)** | **feito** | `cenario.js` |
| **Conta fixa mensal (aluguel, internet, salário)** | **feito** | `fixas.js`, migração 015 |
| **Pagar conta a pagar (baixa, parcial, excedente)** | **feito** | `registro.js` › `pagaContaAberta` |
| Raio-X periódico, alertas | parcial: o painel já separa números de leitura ("O que fazer agora") · alerta ativo pelo WhatsApp não existe | etapa 3 |
| **Cobrança: carteira e mensagem pronta** | **feito**: vencidas e a vencer em 7 dias, no painel e no WhatsApp (`cobrar`), com link do WhatsApp e registro no diário. Envio automático NÃO existe, de propósito | `consultas.js` › `paraCobrar`, `negocio.js` › `linkDeCobranca` |
| Ficha do cliente (conta-corrente) | proposto, não feito — trava na decisão "pagamento é evento ou campo?" | [PROPOSTA-CLIENTE-COBRANCA.md](PROPOSTA-CLIENTE-COBRANCA.md) |
| **Nome ambíguo ("recebi do José" com dois Josés)** | **feito**: lista os candidatos e pergunta; nome exato vence prefixo; venda não cria cliente duplicado | `registro.js` › `candidatosDeCliente` |
| **Queda de conexão não perde lançamento** | **feito**: repete uma vez, e SÓ quando o commit ainda não foi pedido — depois do commit, repetir poderia duplicar | `banco.js` › `transacao` |
| **Minha Empresa** | **feito**: aba no site e "completar empresa" no WhatsApp, mesma definição de campos | `empresa.js`, migração 018 |
| **Importar clientes, produtos, fornecedores** | **feito**: CSV pelo site ou pelo WhatsApp, sem duplicar, sem apagar, estoque com histórico | `importar.js` |
| **Cadastrar pelo site (+ Cadastrar)** | **feito**: campos obrigatórios; produto existente vai para conferência e o estoque só aumenta | `cadastro.js` |
| Detector de inconsistências | parcial: duplicado na foto · falta o geral | etapa 3 |
| Perfil pessoal separado do empresarial | o banco já separa (`bolso`: casa / meu / negocio, categoria amarrada ao escopo) · o registro só grava `negocio` | etapa 2 |
| Várias empresas por usuário | o banco isola por `casa` (toda chave estrangeira é composta com `casa_id`) · uma pessoa → uma casa | etapa 4 |
| Permissões | `pessoa.papel` existe · só o titular usa | etapa 4 |
| Web: Clientes, Fornecedores, Receitas, Despesas… | painel + relatórios · faltam as telas de cadastro/edição | etapa 2 |
| Campo "Pergunte qualquer coisa…" | **feito** | `html-perguntas.js` |

## 1. Arquitetura geral — e por que não reescrever

```
WhatsApp (texto · áudio · foto)          Navegador (painel, relatórios, perguntas, histórico)
        │                                          │
        ▼                                          ▼
  Webhook /api/whatsapp  ──────────────  Rotas web (link mágico + cookie de sessão)
        │                                          │
        ▼                                          │
  Entrada ─► áudio→texto (Groq) · foto→JSON (Claude)│
        │                                          │
        ▼                                          ▼
  INTERPRETAÇÃO  parser.js (regras) · perguntas.js · cenario.js · leitura.js (IA)
        │   produz um objeto estruturado, nunca texto livre
        ▼
  VALIDAÇÃO + CONFIRMAÇÃO  (falta dado? pergunta · valor fora do padrão? confirma)
        │
        ▼
  NÚCLEO FINANCEIRO  registro.js · estoque.js · registro-leitura.js
        │   uma transação por operação
        ▼
  DIÁRIO  operacao: mensagem original (cifrada) · interpretação · efeitos · desfeita?
        │
        ▼
  Postgres (Neon, São Paulo) ─ consultas.js · analise.js · relatorios.js ─► respostas e telas
```

**Decisão: evoluir o que existe, não trocar a pilha.** Node sem framework, Postgres,
HTML gerado no servidor. Motivos:

- O que está pronto é testado de verdade (varredura pesada, mutação, 20+ suítes).
  Reescrever em React + NestJS jogaria fora isso sem ganho para o usuário.
- "Frontend moderno" para quem usa pelo celular é **rápido, legível e sem
  instalar nada**. Página servida pronta abre em menos de um segundo em 4G; não
  há pacote de 300 KB de JavaScript para baixar.
- Custo baixo é requisito: um serviço, um banco, zero fila, zero cache externo.
- **Escalável o suficiente:** Cloud Run escala instâncias; a ordem por telefone
  é garantida por fila + trava no banco (`comTrava`); o banco é o gargalo e
  aguenta dezenas de milhares de contas pequenas.

Quando mudar: se houver app nativo ou parceiro consumindo dados, a camada
`/api/v1` (JSON) sai das mesmas funções de `consultas.js` — nada de lógica nova.

## 2. Estrutura de pastas

```
src/
  entrada        servidor.js (rotas, webhook), whatsapp.js, midia.js, voz.js
  interpretação  parser.js, numero.js, perguntas.js, cenario.js, leitura.js
  núcleo         registro.js, registro-leitura.js, estoque.js, negocio.js, dominio.js
  diário         operacoes.js
  consulta       consultas.js, perguntas-dados.js, relatorios.js, analise.js, financeiro.js
  telas          html.js, html-relatorios.js, html-financeiro.js, html-planos.js,
                 html-perguntas.js, html-login.js
  conta          casa.js, conversa.js, estado.js, acesso.js, assinatura.js, planos.js, login.js
  apoio          numero.js (valor), telefone.js (E.164 e nono dígito), data.js
  cadastro       empresa.js (dados da empresa), importar.js (planilhas), cadastro.js (formulários)
  segurança      cifra.js, log.js, titular.js, juridico.js
migracoes/       SQL numerado, aplicado por scripts/migrar.mjs
testes/          uma suíte por módulo + pesado.test.mjs (servidor real)
scripts/         publicar, segredos, mutantes, prévia local
```

## 3–4. Modelo de dados e relacionamentos

Já existe (resumo): `casa` (a empresa/o lar) ─┬─ `pessoa` (telefone, papel) ·
`carteira` (caixa, banco) · `cliente` · `fornecedor` · `produto` ·
`venda` ─ `venda_item` · `movimento` (todo dinheiro: entrada/saída/transferência,
`data_fato` e `data_caixa`, `situacao`, `valor_baixado`, `bolso`, categoria) ·
`estoque_movimento` · `plano_historico` · `solicitacao` · `uso_ia`.

Toda chave estrangeira é composta com `casa_id`: um lançamento não consegue
apontar para cliente de outra empresa, nem por erro de JOIN.

**Novo nesta etapa (migração 014):**

```
operacao
  id, casa_id, pessoa_id
  origem        texto | audio | foto | web
  acao          venda | gasto | recebimento | atraso | caixa | leitura | correcao
  interpretacao jsonb   o objeto que o motor produziu (sem texto livre)
  privado_cifrado       mensagem original + descrição, AES-256-GCM (cifra.js)
  efeitos jsonb         o que a operação mudou e que não dá para achar depois
                        (ex.: contas baixadas por um recebimento, com o valor antes)
  situacao      aplicada | desfeita
  corrige_id    a operação que esta corrigiu
  criada_em, desfeita_em

movimento.operacao_id · venda.operacao_id · estoque_movimento.operacao_id
```

Tudo que uma operação cria leva o `operacao_id` — desfazer é "apagar o que tem
este id e devolver o que estava em `efeitos`". A mensagem original fica cifrada
e some em 90 dias (o registro estruturado continua).

**Etapas seguintes:** `empresa` separada de `casa` quando houver mais de uma
por pessoa (hoje casa = empresa); `acesso(pessoa, casa, papel)` para
permissões; `cenario` salvo quando a web permitir guardar simulações;
`alerta` quando houver aviso ativo.

## 5. Fluxos principais

**Lançamento:** mensagem → interpretação → falta dado? pergunta e guarda o
rascunho → valor fora do padrão? confirma com botão → grava (uma transação) →
diário → resposta com o que entendeu.

**Correção:** "errei, era 900" / "era pro Pedro" → acha a última operação →
desfaz → aplica de novo com o dado certo → diário liga as duas (`corrige_id`).

**Desfazer:** "desfazer" → mostra o que vai sair e pede confirmação → apaga o
que a operação criou, devolve o que ela alterou. Recusa se outra operação
depende dela (ex.: venda que já recebeu pagamento).

**Pergunta:** "quanto tenho pra pagar esta semana?" → classificação (regras;
IA só se as regras não entenderem e só para escolher o TIPO da pergunta) →
SQL fixo por tipo → resposta montada com os números do banco. A IA **nunca**
produz número.

**Simulação:** "se eu contratar alguém por 4 mil" → cenário (lista de ajustes)
→ copia da projeção real com os ajustes → compara. Nada é gravado.

## 6. APIs

| Rota | Faz |
|---|---|
| `POST /api/whatsapp` | webhook (assinatura HMAC conferida) |
| `GET /entrar?t=` | link mágico de uso único → cookie |
| `GET /painel`, `/relatorios/*` | telas |
| `GET /perguntar?q=` | **novo** — pergunta em linguagem natural |
| `GET /historico` · `POST /historico/desfazer` | **novo** — diário e desfazer (com token anti-CSRF) |
| `GET /exportar.json` | portabilidade (LGPD) |

`/api/v1/*` em JSON fica para quando houver um consumidor (etapa 4).

## 7. Autenticação

Sem senha, por desenho: o WhatsApp **é** o segundo fator. O painel abre por link
de uso único (10 min) mandado no chat; vira cookie `HttpOnly; Secure;
SameSite=Lax`; sessão revogável ("sair de todos"). Formulário que muda dado leva
token anti-CSRF amarrado à sessão. Permissão por papel (`pessoa.papel`) é
checada no servidor; hoje só existe o titular.

## 8. IA

- **Interpretação de lançamento:** regras (`parser.js`) — grátis, instantâneo,
  testável, sem mandar texto do usuário a terceiros. A política de privacidade
  promete que texto escrito não passa por IA.
- **Foto/PDF:** Claude, saída estruturada (esquema fixo), sem campo para dado
  sensível.
- **Pergunta não entendida pelas regras:** Claude escolhe o tipo da pergunta
  num enum fechado; o número vem do SQL. (Desligado se não houver chave.)
- **Trocar de provedor:** cada uso de IA fica atrás de uma função com entrada e
  saída próprias (`leDocumento`, `transcreve`, `classificaPergunta`); o resto
  do sistema só conhece o objeto que elas devolvem. Trocar = reescrever uma
  função e rodar a mesma suíte de testes.

## 9. WhatsApp

Já integrado (Cloud API v25, webhook assinado). Próximos: modelos de mensagem
aprovados para **alerta ativo** (conta vencendo, cliente atrasado) — cada um é
uma mensagem de utilidade cobrada, então vai com opção de liga/desliga e
limite por semana.

## 10. Etapas

1. **Núcleo confiável e perguntável (esta entrega):** diário de operações,
   desfazer e corrigir qualquer lançamento, confirmação do que foge do padrão,
   "não pagou" pergunta o vencimento, Pergunte à sua empresa (WhatsApp e web),
   consultas de inadimplência, simulador, histórico na web.
1b. **Contas do dia a dia (entregue depois do teste exploratório de ~380
   mensagens):** conta a pagar dita em conversa ("tenho que pagar 300 de luz
   dia 15"), pagamento que BAIXA a conta em vez de lançar outra saída,
   fornecedores com "quanto devo pra cada um", conta a receber avulsa,
   **contas fixas** (`fixas.js` + migração 015: a regra gera as ocorrências
   ~100 dias à frente, e daí em diante são contas comuns) e venda que pergunta
   se já recebeu em vez de supor 30 dias. O relatório do teste está em
   `testes/consertos.test.mjs` e `testes/consertos-banco.test.mjs`, um teste
   por achado.
2. **Perfis e telas:** pessoal × empresa na conversa ("isso é da casa ou da
   empresa?"), telas de Clientes/Fornecedores/Receitas/Despesas com edição.
3. **Inteligência ativa:** Raio-X mensal, alertas, detector de inconsistências
   com fila de revisão.
4. **Multiempresa e equipe:** várias empresas por pessoa, convites com papel,
   API JSON.
