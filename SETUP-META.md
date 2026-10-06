# Número de teste da Meta — passo a passo

> Para o app de finanças da casa. Projeto novo, **sem nenhuma ligação com o Minha Lida**.
> O número de teste é gratuito e serve só para desenvolver: no máximo 5 destinatários.

## Antes de começar

**Portfólio comercial separado.** Dá para criar o app dentro do portfólio do Minha Lida, mas não faça: os limites, a verificação do negócio e a cobrança ficam misturados, e se um dia um for restringido o outro vai junto. Crie um portfólio novo em `business.facebook.com` → Configurações → **Portfólios comerciais** → Criar.

⚠️ A Meta às vezes sinaliza para revisão quando a mesma conta pessoal cria vários portfólios em sequência. Se cair em revisão, não crie outro — espere a análise.

**Nada é reaproveitado do Minha Lida:** app novo, portfólio novo, WABA novo, token novo, webhook novo.

---

## 1. Criar o app

1. `developers.facebook.com` → **Meus apps** → **Criar app**
2. Caso de uso: a opção que fala em **WhatsApp / mensagens comerciais** (a Meta muda o texto; se aparecer só lista de tipos, escolha **Empresa / Business**)
3. Nome do app: algo interno, só você vê (ex.: `financas-casa-dev`)
4. Vincule ao **portfólio comercial novo**

## 2. Adicionar o produto WhatsApp

No painel do app → **Adicionar produto** → **WhatsApp** → Configurar.

A Meta cria sozinha, e de graça:

- Uma **conta do WhatsApp Business (WABA)** de teste
- Um **número de teste** com DDI americano
- Um **token temporário**, válido por 24 horas

Anote na tela **Introdução / API Setup**:

| O quê | Para quê |
|---|---|
| **Identificação do número de telefone** (Phone number ID) | é ele que vai na URL de envio, não o número |
| **Identificação da conta do WhatsApp Business** (WABA ID) | gerenciar modelos de mensagem |

## 3. Cadastrar quem pode receber

Ainda na mesma tela, campo **Para / To** → **Gerenciar lista de números de telefone** → adicione o seu.

- Máximo **5 números**, e só eles conseguem receber
- Cada um recebe um código pelo WhatsApp para confirmar
- Coloque desde já o seu, o de quem vai testar com você e um terceiro de reserva

## 4. Primeiro teste

Na própria tela tem um botão **Enviar mensagem** que dispara o modelo `hello_world`. Chegou no seu WhatsApp: a ponte está de pé.

**Responda a mensagem.** Isso abre a janela de 24 horas, e só dentro dela dá para enviar texto livre; fora dela só modelo aprovado.

## 5. Token permanente

O token de 24 horas serve para o primeiro teste e mais nada. O definitivo vem de um **usuário do sistema**:

1. `business.facebook.com` → **Configurações do negócio** → **Usuários** → **Usuários do sistema** → **Adicionar**
2. Nome: `financas-casa-api` · Função: **Administrador**
3. **Adicionar ativos** → marque o **app** e a **conta do WhatsApp Business**, com controle total
4. **Gerar novo token** → escolha o app → permissões:
   - `whatsapp_business_messaging`
   - `whatsapp_business_management`
5. Expiração: **nunca**

O token aparece **uma única vez**. Copie direto para o cofre de segredos — nunca para um arquivo do projeto, nunca para um chat.

## 6. Webhook

Precisa de uma URL pública em HTTPS respondendo antes de configurar — a Meta valida na hora.

1. App → **WhatsApp** → **Configuração** → **Webhook** → Editar
2. **URL de callback**: o endereço do serviço, ex. `https://<servico>/api/whatsapp`
3. **Token de verificação**: uma frase qualquer que você inventa; tem que ser a mesma que o código espera
4. Salvar → a Meta faz um `GET` com `hub.mode`, `hub.verify_token` e `hub.challenge`. O endpoint confere o token e devolve **só o `hub.challenge`, em texto puro**. Errou o token ou devolveu JSON: a validação falha.
5. Depois de validado → **Gerenciar** → assine o campo **`messages`** (só esse)

**Assinatura.** Toda entrega vem com o cabeçalho `X-Hub-Signature-256`: HMAC-SHA256 do corpo **cru** usando o **Segredo do app** (Configurações → Básico). Confira sempre, senão qualquer um posta lançamento falso na conta de alguém.

## 7. Guardar os segredos

Nunca no git. No cofre do provedor (Secret Manager) e, para rodar local, num `.env.local` já no `.gitignore`.

```
WHATSAPP_TOKEN=          # token do usuário do sistema
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_WABA_ID=
WHATSAPP_VERIFY_TOKEN=   # a frase do passo 6
META_APP_SECRET=         # para conferir a assinatura
WHATSAPP_MODELO_CODIGO=  # modelo de autenticação (passo 8), para o código do site
```

## 8. Modelo do código de acesso (para entrar no site)

A página inicial do sistema manda um **código de 6 dígitos no WhatsApp**. O
problema: mensagem livre só sai dentro da **janela de 24 horas** depois de a
pessoa escrever para você. Quem está no computador para entrar quase nunca
está nessa janela — então a Meta exige um **modelo de autenticação**.

1. **Gerenciador do WhatsApp → Modelos de mensagem → Criar modelo**
2. Categoria: **Autenticação** · Nome: `codigo_acesso` · Idioma: **Português (BR)**
3. Marque **Código de senha de uso único** e o botão **Copiar código**
4. Validade do código: **5 minutos** (é o que o sistema usa)
5. Envie para aprovação — modelo de autenticação costuma sair em minutos

O texto é fixo da Meta e sai assim:

> *`<código>` é seu código de verificação. Por segurança, não compartilhe este código.*

Depois de aprovado, no `.env.local`:

```
WHATSAPP_MODELO_CODIGO=codigo_acesso   # o nome do modelo aprovado
WHATSAPP_MODELO_IDIOMA=pt_BR           # só se o idioma for outro
```

e `npm run publicar`. Sem essa variável o sistema tenta a mensagem livre, que
funciona **só** para quem falou com o bot nas últimas 24 horas.

Cada envio desse modelo é uma **conversa de autenticação cobrada** pela Meta
(centavos por código). O limite de 3 códigos por pessoa a cada 15 minutos, que
o sistema já aplica, é o que segura o custo.

---

## 9. Custo das mensagens (um número só)

Desde 01/10/2026 a Meta cobra cada resposta do bot (R$ 0,035 no Brasil) e dá **1.000 mensagens de
serviço grátis por mês por número**. O Zappy Core usa **um número só** e conta cada mensagem enviada,
por empresa (`src/envios.js`, tabela `envio_mes`):

```bash
npm run envios                 # o mês: enviadas, franquia que sobra, custo até agora
npm run envios -- empresas     # mensagens de cada empresa (o custo de cada cliente)
```

**Vários números (decidido em 26/09/2026: não usar).** Cada número a mais traz outra franquia de
1.000, mas economiza no máximo R$ 35 por mês e custa uma linha, a verificação da empresa e a gestão de
qual cliente fica em qual número. As alavancas que reduzem o custo de verdade são mandar menos
mensagens (lembrar a forma de pagamento, resumo do dia). A distribuição entre números chegou a ser
desenhada e testada; se um dia voltar, o desenho está no histórico da migração 025.

## Limites do número de teste

- Só **5 destinatários**, cadastrados à mão
- Não serve para cliente real
- Não vira número de produção: mais tarde você **adiciona** um número próprio (que não pode estar em uso no WhatsApp comum) e verifica o negócio
- Gratuito

## Erros que custam tempo

- **Usar o token de 24h no deploy.** Para de funcionar no dia seguinte e o sintoma parece bug de código.
- **Mandar texto livre fora da janela de 24h.** A API aceita e devolve sucesso, mas nada chega. Só modelo aprovado abre conversa.
- **Validar a assinatura sobre o corpo já convertido em objeto.** Tem que ser o corpo cru, byte a byte.
- **Assinar campos demais no webhook.** Só `messages`; o resto vira ruído e custo de processamento.
