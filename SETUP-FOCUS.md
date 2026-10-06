# Focus NFe: conta, homologação e conexão

> Como o módulo fiscal funciona por dentro: `FISCAL.md`.
> Documentação da API: https://doc.focusnfe.com.br (autenticação, ambientes, NF-e, NFS-e nacional).

## 1. Criar a conta (grátis por 30 dias)

1. Cadastro em **https://focusnfe.com.br/cadastro/**. O teste é gratuito por 30
   dias, sem contrato.
2. Entre no painel: **https://app-v2.focusnfe.com.br**.
3. No painel fica o **token principal** da conta, que dá acesso a todas as
   empresas cadastradas nela. Trate como senha: ele vai só no `.env.local` e no
   Secret Manager, **nunca** em conversa, e-mail ou código.

Para o Zappy Core, que atende várias empresas, peça à Focus o plano para várias
empresas (Start: 3 CNPJs; Growth: CNPJs ilimitados) e pergunte pelo programa de
**parceiro/revenda**. O plano Solo aceita um CNPJ só.

## 2. Escolher como conectar

### A) Revenda: o Zappy Core cadastra cada empresa sozinho (recomendado)

É o modo de produto. O cliente sobe o certificado A1 na tela do Zappy Core, e o
sistema cria a empresa na Focus pela API de empresas e guarda os tokens dela,
cifrados.

1. No `.env.local`, preencha as duas linhas com os valores do painel. Não cole
   esses valores em lugar nenhum além desse arquivo.
   ```
   FOCUS_TOKEN_PRINCIPAL=...
   FOCUS_GATILHO_SEGREDO=...
   ```
   Para o segredo do webhook, gere um valor aleatório:
   ```bash
   node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"
   ```
2. Suba os segredos para o Secret Manager e publique:
   ```bash
   npm run segredos
   ```
   ```bash
   npm run publicar
   ```
   O `publicar` só inclui os segredos da Focus se eles existirem. Sem eles, o
   deploy segue normalmente e o fiscal funciona no modo B.
3. A API de empresas da Focus só existe em **produção**. O token principal é de
   produção, e cada empresa criada recebe **dois** tokens (homologação e produção).

### B) Manual: cada empresa cadastrada no painel da Focus

Serve para o primeiro teste com a sua própria empresa, ou para um cliente que já
tem conta na Focus.

1. No painel: **Empresas → Nova empresa**. Informe CNPJ, endereço e regime, envie o
   certificado A1 (.pfx) e marque os documentos (NFS-e nacional, NF-e, NFC-e).
2. Copie o **token de homologação** e o **token de produção** da empresa.
3. No Zappy Core: **Notas Fiscais → Configurar → Conexão com o emissor**, cole os
   dois tokens e clique em **Guardar tokens**. Eles ficam cifrados, e em branco o
   que já estava guardado continua.

## 3. O que cada tipo de nota pede (inclusive em homologação)

| Nota | Precisa |
|---|---|
| **NFS-e nacional** (serviço; obrigatória para MEI) | Certificado A1 (ou acesso gov.br da empresa ao Emissor Nacional). O município precisa ter aderido ao padrão nacional. Código de tributação nacional do serviço (6 dígitos). |
| **NFS-e da prefeitura** | Certificado A1 e inscrição municipal. Alguns municípios pedem login e senha da prefeitura; veja a lista em https://focusnfe.com.br/guides/nfse/municipios-integrados/ |
| **NF-e** (produto) | Certificado A1, inscrição estadual ativa e credenciamento na SEFAZ do estado (em vários estados é automático). NCM em cada produto. |
| **NFC-e** (balcão) | O mesmo da NF-e, mais o **CSC** gerado no portal da SEFAZ. São dois CSC: um de homologação e um de produção. |

A **homologação** é o ambiente de teste: a nota passa pela SEFAZ ou pela
prefeitura, mas não tem valor fiscal. O certificado precisa ser **real e do mesmo
CNPJ**, mesmo em teste.

## 4. Primeiro teste, no Zappy Core

1. **Minha Empresa:** CNPJ (ou CPF, para o autônomo que emite só NFS-e nacional).
2. **Notas Fiscais → Configurar:** razão social, regime, inscrições, endereço,
   tipos de nota, código do serviço padrão, ambiente **Homologação**. Salve.
3. **Conexão:** envie o certificado (modo A) ou cole os tokens (modo B).
4. Registre uma venda e clique em **Minhas Vendas → Emitir nota** (no WhatsApp:
   _emitir nota_).
5. A nota em digitação lista o que falta. Corrija ali mesmo e clique em **Salvar e
   emitir**.
6. Autorizada: confira o PDF, o XML, o link para o cliente, a carta de correção e
   o cancelamento. Em teste pode tudo, porque nada tem valor fiscal.

## 5. Ligar a produção

1. Com o **plano contratado** (no teste grátis do Zappy Core só a homologação é
   liberada), mude o ambiente para **Produção** em Configurar.
2. Para NFC-e, informe o CSC de **produção**.
3. Emita a primeira nota real e **confira com o contador**: CFOP, CSOSN/CST e
   código do serviço.
4. Todo mês, **Pacote do contador** gera um ZIP com os XMLs e o resumo.

## 6. Aviso automático (webhook)

Com `FOCUS_GATILHO_SEGREDO` configurado e o `APP_URL` em https, o Zappy Core
cadastra os gatilhos sozinho ao conectar a empresa. A Focus avisa em
`/api/fiscal/gatilho`, e o sistema **consulta** a nota antes de acreditar no aviso.
Sem webhook (ambiente local, por exemplo), a situação é conferida quando a nota
é aberta e a cada 90 segundos.

## 7. Quando algo dá errado

| Mensagem | O que é |
|---|---|
| "o provedor recusou o token" | Token do ambiente errado, ou revogado. Refaça a conexão. |
| "A empresa não está habilitada no emissor para este tipo de nota" | Marque o tipo de nota na Configuração e clique em **Atualizar conexão**. |
| "O município ainda não usa a NFS-e nacional" | Troque para "Sistema da prefeitura" na Configuração. |
| "Problema com o certificado digital" | Certificado vencido ou de outro CNPJ. Envie o novo. |
| Nota parada em "processando" | A SEFAZ ou a prefeitura está lenta. O sistema confere sozinho; "Atualizar agora" força a consulta. |

Toda rejeição aparece em português, com o texto original da SEFAZ ou da
prefeitura logo abaixo, para o contador.
