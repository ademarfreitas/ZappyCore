# Proposta: cadastros e "Minha Empresa"

Como facilitar o cadastro de clientes, produtos, fornecedores e pessoas — pelo
WhatsApp e pelo site — e que campos usar, comparando com o que os sistemas
parecidos pedem.

Nada aqui está implementado. É para decidir antes.

---

## 0. A regra que não pode ser quebrada

**Neste sistema, cadastro não é uma etapa.** No Bling, no Omie e no Tiny você
precisa cadastrar o cliente ANTES de vender para ele. Aqui, `vendi 500 pro
João` cria o João (`achaOuCria` em `registro.js`) e grava a venda na mesma
frase.

Isso não é um detalhe de implementação: é a razão de o produto existir. Quem
abandona um ERP abandona na tela de cadastro, não na de relatório.

Então a pergunta certa não é *"como fazer um formulário melhor?"*. É:

1. **Como completar depois** o que foi criado no meio de uma venda;
2. **Como pedir um campo só**, na hora em que ele faz falta;
3. **Como tirar a digitação** de quem está com o celular na mão.

O formulário do site existe para trabalho deliberado — sentar e organizar a
base — e nunca como porta de entrada. Qualquer proposta que transforme
cadastro em pré-requisito deve ser recusada.

---

## 1. Que campos os outros pedem

Pesquisa nas centrais de ajuda do Conta Azul, Bling, Omie, Tiny e em material
de eSocial. O resumo honesto: **eles pedem muito e exigem pouco.**

### Clientes e fornecedores

| Sistema | O que é obrigatório |
|---|---|
| Conta Azul | **só o nome**; o resto é opcional, mas validado se preenchido |
| Bling | poucos campos básicos; o administrador escolhe o que virar obrigatório |
| Omie | configurável: CPF/CNPJ, endereço e e-mail podem ser ligados ou desligados |

O mercado inteiro convergiu para: **nome obrigatório, todo o resto opcional.**
Quem enrijece isso cria abandono. Vale copiar a conclusão, não a lista.

### Produtos

Campos que aparecem em todos: **SKU (código interno)**, **GTIN/EAN (código de
barras)**, **NCM**, **unidade** (UN, PÇ, KG), **preço de venda**, **custo**,
**origem**, **estoque mínimo**. NCM e unidade só são obrigatórios *para quem
emite nota fiscal*.

### Funcionários

O eSocial exige, para admitir: **CPF, data de nascimento, data de admissão,
matrícula, categoria do trabalhador, natureza da atividade, CBO, salário
contratual e tipo de contrato**, mais **PIS/NIT** e **CTPS**.

---

## 2. Cliente

| Campo | Hoje | Proposta | Por quê |
|---|---|---|---|
| Nome | ✅ | mantém, único obrigatório | é o que o dono diz na frase |
| Telefone | ✅ | mantém | a cobrança abre na conversa certa |
| CPF / CNPJ | coluna existe, **sempre vazia** | passar a preencher | identifica homônimo e é o que vai em qualquer documento |
| E-mail | ❌ | **adicionar** | segundo canal de cobrança e de recibo |
| Endereço | ❌ | **adicionar** (CEP, logradouro, número, complemento, bairro, cidade, UF) | entrega, e sem ele não se emite nada um dia |
| Observação | ✅ | mantém | "só atende de manhã", "prefere Pix" |
| Apelido / como chamar | ❌ | **adicionar** | "Seu Zé da padaria" é como o dono procura, e não é o nome do cadastro |

**Não adicionar:** inscrição estadual, transportadora, tabela de preço,
condição de pagamento padrão. São campos de quem emite NF-e e vende por
representante. Campo que ninguém preenche suja a tela e mente sobre o que o
sistema faz.

**Limite de crédito** merece uma conversa à parte: é útil ("não vendo fiado
mais de R$ 500 pro Carlos"), mas só depois da ficha do cliente, e definido
pelo dono — nunca calculado pelo sistema.

---

## 3. Produto

O cadastro de produto daqui **já é melhor que a média**: `nome, sku, categoria,
tipo, preco, custo, lucro_unidade, margem, markup, estoque, estoque_minimo,
fornecedor_id, ativo`. Margem e markup calculados é coisa que muito ERP não faz.

| Campo | Hoje | Proposta | Por quê |
|---|---|---|---|
| Unidade (UN, KG, CX, L) | ❌ | **adicionar** | "2 kg de queijo" e "2 queijos" são estoques diferentes; hoje o sistema não sabe a diferença |
| Código de barras (GTIN/EAN) | ❌ | **adicionar** | ver a ideia da foto, na seção 6 |
| NCM | ❌ | **NÃO adicionar** | NCM só serve para emitir NF-e, que este sistema não emite. Campo que ninguém sabe preencher é pior que campo que não existe. No dia da NF-e, entra junto |
| Origem (nacional/importado) | ❌ | **NÃO adicionar** | mesma coisa: é campo de nota fiscal |
| Foto | ❌ | talvez depois | ajuda em catálogo, não em gestão |

---

## 4. Fornecedor

Mesmos campos do cliente (e-mail e endereço faltam igual), mais dois que só
fazem sentido aqui:

| Campo | Por quê |
|---|---|
| **O que fornece** (categoria) | responde "de quem eu compro embalagem?" |
| **Prazo padrão de pagamento** | "a Distribuidora Silva é sempre 30 dias" — preenche o vencimento sozinho e melhora a projeção de caixa |

---

## 5. Funcionários — o que eu recomendo NÃO fazer

Você pediu para pesquisar os campos de funcionário. Pesquisei, e a recomendação
é **não construir cadastro de funcionário**.

O eSocial exige CPF, data de nascimento, PIS/NIT, CTPS, CBO, categoria, tipo de
contrato e salário contratual. Ter esses campos numa tela significa, na prática,
três coisas:

1. **Promete folha de pagamento**, que o sistema não faz e não deveria fazer.
   Folha meia-feita é passivo trabalhista do usuário, não recurso do produto.
2. **Sobe muito o risco de LGPD.** CPF, PIS e salário de terceiro são dado
   sensível de alguém que nem é seu cliente. Hoje o sistema guarda dado do dono
   e nome de cliente; guardar folha é outro patamar de responsabilidade.
3. **O MEI pode ter um funcionário só.** O público principal não tem folha.

### O que fazer no lugar

Um registro de **quem trabalha comigo e quanto custa**, para efeito de CUSTO:

| Campo | Para quê |
|---|---|
| Nome | quem é |
| Função | "ajudante", "vendedora" |
| Custo por mês (salário + encargos, um número só) | entra nas contas fixas |
| Dia do pagamento | vira conta fixa e aparece no fluxo de caixa |
| Telefone (opcional) | falar com a pessoa |

Isso alimenta o **ponto de equilíbrio** que já existe em `analise.js` e a
projeção de caixa — valor de negócio de verdade, sem fingir ser departamento
pessoal. E é honesto: a tela pode dizer "isto não substitui o eSocial; fale com
seu contador".

A aba **Minha Equipe** que já existe continua sendo outra coisa: quem tem
*acesso* à conta (`pessoa.papel`). São dois conceitos diferentes e não devem
virar um só — quem trabalha na loja não precisa ver o seu faturamento.

---

## 6. Como facilitar de verdade — pelo WhatsApp

### 6.1. Contato encaminhado (a maior vitória disponível)

O webhook trata `text`, `image`, `document`, `audio` e `interactive`. **Não
trata `contacts`.**

O WhatsApp permite encaminhar um contato da agenda. Passar a tratar esse tipo
significa: **encaminhar o contato do cliente = cadastrar nome e telefone, sem
digitar nada.** Um toque. É o cadastro mais rápido que existe neste produto, e a
tubulação de mensagens já está pronta — falta um ramo no despacho.

Resposta proposta: _"Cadastrei o cliente Maria Souza com o WhatsApp
(11) 99999-8888. É cliente ou fornecedor?"_ com os dois botões (o sistema já
manda botões).

### 6.2. Foto que vira cadastro

`leitura.js` já lê foto e PDF com o Claude e devolve estrutura fixa. Dois usos
novos, de graça, no mesmo caminho:

- **Foto do cartão de visita** → cliente ou fornecedor com nome, telefone,
  e-mail e endereço.
- **Foto da etiqueta / do código de barras** → produto com nome, código e
  preço. Resolve o campo GTIN sem ninguém digitar treze dígitos.

### 6.3. Pergunta única, na hora certa

Não um formulário conversacional de seis perguntas — isso é o formulário do
ERP disfarçado. **Uma pergunta, no momento em que o campo faz falta:**

- primeira venda fiado para alguém sem telefone → _"Quer guardar o WhatsApp do
  João? Assim a cobrança já abre na conversa dele."_
- produto vendido três vezes sem custo cadastrado → _"Quanto te custa a
  camiseta? Com isso eu te digo a margem."_

E a pergunta tem que ser ignorável: quem não responde continua lançando.

### 6.4. `cadastrar` sozinho vira ajuda

Hoje `cadastrar` sem complemento não leva a lugar nenhum. Deveria responder o
menu do que dá para cadastrar, com um exemplo de cada.

---

## 7. Como facilitar pelo site

- **Formulário curto em cada aba.** `/fornecedores` já tem um (`.cadf`, uma
  linha, um botão). Repetir o mesmo padrão em Clientes e Produtos — **um campo
  visível (o nome) e o resto atrás de "mais campos"**. Formulário que abre com
  quinze campos é o que faz o dono desistir.
- **Editar de onde se vê.** O telefone que falta aparece na carteira de
  cobrança; o botão de completar tem que estar ali, não em outra tela.
- **Importar planilha (CSV)** — é como todos os ERPs recebem quem está
  migrando. Vale, mas depois: serve para quem vem de outro sistema, não para
  quem está começando.

---

## 8. A aba "Minha Empresa"

Entra logo depois de Painel, como você pediu. Guarda em `casa`.

| Campo | Hoje | Por que ganha lugar na tela |
|---|---|---|
| **Nome fantasia** | ✅ `negocio_nome` | já assina a cobrança e encabeça o painel |
| **Razão social** | ❌ | o nome que vai em documento, diferente do fantasia |
| **CNPJ** (ou CPF, no MEI) | ❌ | identificação; e confere com o "sou MEI" |
| **Telefone** | ❌ | entra na cobrança: o cliente precisa saber como responder |
| **E-mail** | ❌ | idem, e é o canal de recibo |
| **Endereço** (CEP, logradouro, número, complemento, bairro, cidade, UF) | ❌ | documento, entrega, e o CEP preenche o resto sozinho |
| **Regime** (MEI / Simples / outro) | parcial (`mei` booleano) | é o que define o teto anual que o painel já vigia |
| **Logo** | ❌ | só quando houver PDF para enviar; hoje não paga o próprio custo |

**O ganho imediato não é a tela, é a cobrança.** Hoje a mensagem assina só com
o nome do negócio. Com telefone e e-mail, ela passa a dizer como falar com você
— que é exatamente o que falta numa cobrança recebida por quem não tem o seu
número salvo.

**Não adicionar agora:** inscrição estadual, inscrição municipal, CNAE,
certificado digital A1. São de quem emite nota. Entram no dia em que a nota
entrar.

---

## 9. Ordem sugerida

| # | O quê | Custo | Ganho |
|---|---|---|---|
| 1 | Aba **Minha Empresa** (migração + tela + assinatura da cobrança) | baixo | imediato, e é o que você pediu |
| 2 | **Contato encaminhado** vira cadastro no WhatsApp | baixo | o maior ganho de atrito por real gasto |
| 3 | E-mail e endereço em cliente e fornecedor | baixo | destrava cobrança por e-mail |
| 4 | Formulário curto em Clientes e Produtos no site | baixo | trabalho deliberado |
| 5 | **Unidade** e **código de barras** no produto | médio | estoque correto para quem vende a peso |
| 6 | Foto de cartão de visita e de etiqueta | médio | usa a leitura que já existe |
| 7 | Pergunta única na hora certa | médio | é o que completa a base sozinho |
| 8 | Quem trabalha comigo (custo, não folha) | médio | melhora o ponto de equilíbrio |
| 9 | Importar planilha | alto | só para quem está migrando |

1 a 4 são baratos e independentes.

---

## Fontes

- [Conta Azul — planilha modelo de cadastro de clientes](https://ajuda.contaazul.com/hc/pt-br/articles/45670410949901-Clientes-como-preencher-a-planilha-modelo-de-cadastro)
- [Bling — campos obrigatórios em clientes e fornecedores](https://ajuda.bling.com.br/hc/pt-br/articles/28238610506135-Como-tornar-um-campo-obrigat%C3%B3rio-no-cadastro-de-Clientes-e-Fornecedores)
- [Bling — cadastrar clientes, fornecedores e transportadoras](https://ajuda.bling.com.br/hc/pt-br/articles/360035913053-Cadastrar-clientes-fornecedores-e-transportadoras)
- [Omie — obrigatoriedade de CPF/CNPJ, endereço e e-mail](https://pluga.zendesk.com/hc/pt-br/articles/4412303633939-Omie-ERP-Como-alterar-a-obrigatoriedade-de-alguns-campos-que-retornam-falha)
- [Bling — como cadastrar produtos](https://ajuda.bling.com.br/hc/pt-br/articles/360036756914-Como-cadastrar-produtos)
- [Bling — o que é SKU](https://blog.bling.com.br/o-que-e-sku/)
- [Bling — código NCM](https://blog.bling.com.br/codigo-ncm/)
- [Tiny — módulo de produtos](https://suporteawake.com.br/knowledgebase.php?article=58)
- [eSocial Brasil — dados obrigatórios do empregado](https://www.esocialbrasil.com.br/blog/dados-obrigatorios-empregado-esocial)
- [CTPS digital — admissão e registro](https://fenacon.org.br/noticias/ctps-digital-saiba-como-admitir-registrar-e-consultar-informacoes/)
