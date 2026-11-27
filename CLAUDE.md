# Zappy Core — instruções para o Claude

Este arquivo leva para o repositório o que foi aprendido no chat principal do
projeto ("Flow", sessão 0f919ced, set–out/2026). Toda sessão — local, no Mac ou
na nuvem — deve ler isto antes de mexer em qualquer coisa. Fale com o usuário em
**português do Brasil**.

## O que é

**Zappy Core**: ERP/CRM/PDV para pequena e média empresa brasileira (MEI,
comércio, serviço, distribuidora, B2B), com gestão também pelo WhatsApp — o
WhatsApp é um canal de integração, não o centro do produto. Nome em duas
palavras; símbolo em `src/marca.js`. Antes se chamava "Finanças da casa" — por
isso os nomes antigos na infraestrutura.

## Regras que não se quebram

1. **Minha Lida é outro produto e não se toca.** Fica em `C:\app\agroflux` /
   GitHub `ademarfreitas/FarmIA` (nomes antigos). Não ler, não alterar, não
   renomear, não usar o projeto Google, o banco ou os números dele.
2. **Segredos só em `.env.local` (local) ou no Secret Manager (produção).** Nunca
   em código, commit, log, resposta ou URL. Nunca imprimir valor de segredo.
3. **Publicar só com o OK explícito do usuário**, depois da bateria de testes
   verde. Push no GitHub também: combinar antes.
4. **Teste nunca no dado de produção**: `npm run teste:banco` usa o esquema
   `teste`; `npm run sandbox` usa o esquema `sandbox` (mesmo banco Neon,
   `?esquema=` na `DATABASE_URL`). Produção é o esquema `public`. Migração nova
   não cita `public` (usar `current_schema()`).
5. **Não mandar WhatsApp real para número real em teste.** Escrita em massa no
   banco de produção: pedir OK antes.
6. **Edição de código com crase, `$` ou `\`: sempre pela ferramenta de edição**
   (Edit/Write), nunca `node -e`, `sed` ou heredoc. Em 05/10/2026 um
   `String.replace` com `` $` `` no texto de troca copiou o arquivo inteiro para
   dentro de si (`src/pdv/web.js`) — o padrão `$`/`` $` ``/`$&` na troca é
   especial. Em script, usar `s.split(a).join(b)`. Depois de gerar, conferir com
   `grep`/`node --check`. Arquivo corrompido: parar, comparar com o Git (ou com o
   zip do último deploy) antes de "consertar".
7. Respeitar bloqueios do modo automático; não contornar.

## Infraestrutura

| | |
|---|---|
| Código | GitHub **privado** `ademarfreitas/ZappyCore`, branch `main` (LF; `core.autocrlf false`) |
| Servidor | Google Cloud Run, projeto **`financas-da-casa-2026`**, serviço **`financas`**, região `southamerica-east1` |
| Endereço | https://financas-tynirybcwq-rj.a.run.app (também `financas-262049991504.southamerica-east1.run.app`) |
| Banco | Neon Postgres; esquemas `public` (produção), `teste`, `sandbox` |
| Cobrança da assinatura | Asaas (`src/pagamento/asaas.js` é o único arquivo que fala com ele) |
| Notas fiscais | Focus NFe (provedor) + emissão direta (NFS-e Nacional e NFC-e SEFAZ) atrás de `FISCAL_DIRETO=1` |
| Fonte do último deploy | `gcloud builds list` → `gs://run-sources-financas-da-casa-2026-southamerica-east1/services/financas/*.zip` |

Produção em 21/10/2026: revisão **financas-00076-kxb** (main 21d5cc2), migrações até a **071**.
Voltar, se precisar: `gcloud run services update-traffic financas --to-revisions financas-00075-8cw=100`.
No Mac: Node em `.node/` (fora do Git; `export PATH="$PWD/.node/bin:$PATH"`), sem
`.env.local` nem PowerShell — publicar com `gcloud run deploy` direto, usando a lista de `--update-secrets` do publicar.ps1.

## Comandos

- `npm run teste` — testes sem banco (rápidos; o `publicar` roda antes).
- `npm run teste:banco` — bateria com banco (≈35 arquivos, ~35 min). Retomar de um
  arquivo: `npm run teste:banco -- --desde <arquivo>`; um só: `-- <arquivo>`.
  Lista e ordem em `testes/lista-banco.mjs`. Queda de conexão do Neon
  ("terminating connection", `ENOTFOUND`) é ambiente: rodar o arquivo sozinho e
  retomar do seguinte.
- `npm run migrar` — aplica migrações pendentes em produção (pedir OK).
- `npm run publicar` — publica no Cloud Run (no Windows, pelo PowerShell; pedir OK).
- `npm run sandbox` — ambiente de teste em http://127.0.0.1:8100/sandbox
  (empresas de demonstração, "Painel" entra sem senha). Loja com PDV: Pet Shop
  Amigo Fiel (plano CRM).
- `npm run entrar -- <final-do-telefone>` — link de entrada para testar o site.

Fluxo de uma mudança: código → `npm run teste` → teste com banco do que mudou →
bateria completa → OK do usuário → `migrar` (se houver migração) → `publicar` →
conferir as páginas no ar → commit/push (combinado).

## Arquitetura (o essencial)

- Node ESM, HTML montado no servidor, **CSP com nonce**. Páginas não fazem `fetch`
  (CSP `connect-src 'none'`), exceto o PDV (`connect-src 'self'` + Zappy Agente).
- Rotas em `src/servidor.js` e nos módulos `rotasDo…` (pdv/, fiscal/, pagamento/).
  `donoOuEntrar` → `permissaoDaRota` (perfis.js) → `recursoDaRota` (plano) →
  somente leitura bloqueia POST.
- **Planos** (`src/planos.js`, explicação em PLANOS.md): Essencial R$ 89,90 ·
  Empresa+ R$ 199 · Empresa+ PDV R$ 259 · Empresa+ CRM R$ 299. **Sem teste grátis**
  (`DIAS_DE_TESTE = 0`): conta nasce somente leitura; o aviso de pagamento do
  Asaas libera o plano sozinho (`aplicaCobranca` → `definePlano`). Subir de plano
  no meio do período cobra a diferença proporcional; estorno/contestação tira o
  plano.
- **Permissões por cargo** configuráveis pelo dono/gerente (`src/perfis.js`).
- **Multiempresa**: filial usa o plano da matriz (`casa.matriz_id`).
- **Login**: e-mail e senha (scrypt) + duas etapas (TOTP) opcional; a primeira
  senha nasce pelo link de uso único que o bot manda ao receber "senha".
- **Gestão** (PROPOSTA-ESTRATEGICA-2026-10.md): DRE gerencial com EBITDA,
  orçamento × realizado, projeção 12 meses, alçadas/aprovações, auditoria,
  contratos com reajuste, comissões, conciliação OFX, API pública + webhooks,
  reposição.
- **Fiscal direto**: `src/fiscal/sefaz.js` (NFC-e 4.00, 27 UFs, Simples/MEI, QR v2,
  contingência offline), `danfce.js`, `nacional.js` (NFS-e). Detalhes e pendências
  em FISCAL-DIRETO.md.
- **PDV**: `src/pdv/` + `html-pdv.js`. Cupom automático depois da venda
  (`pdv/cupom.js`: HTML ou ESC/POS), gaveta, alerta de sangria, abre e vende sem
  internet (service worker `/pdv/sw.js` + fila no aparelho). **Zappy Agente**
  (`agente/zappy-agente.mjs` + `instalar.ps1`): impressora USB/rede/serial e gaveta,
  em 127.0.0.1:17890, só aceita Origin do Zappy. Detalhes em PDV.md.

- **Ambiente do contador** (`/escritorio`, `src/escritorio/`, migrações 076 e 077; desenho em
  `analises/contador-multiempresa/03-desenho-tecnico.md`, migração 078 também; etapas 1 a 5 prontas, 6 a 9 pendentes;
  onda 1 dos concorrentes na migração 079: lançamentos no layout Domínio/Alterdata/CSV, escopo fiscal com XML de entrada,
  perfis de acesso, pedido de documento, alerta de limite MEI/Simples, retrato do mês fechado, equipe do escritório — ver CONTADOR.md; teste de isolamento em `testes/escritorio-isolamento-banco.test.mjs`):
  conta do escritório com login individual e TOTP obrigatório; vínculo com estados, escopos e prazo;
  `autoriza()` é a única regra de acesso a empresa, `dados.js` o único que chama módulos de dados
  (recebe o selo, grava a trilha antes), acesso negado responde 404. Rota nova de empresa entra na
  tabela `rotas.js` com `nivel: 'empresa'` e `escopo`.

## Documentos

PLANOS.md · PDV.md · FISCAL.md · FISCAL-DIRETO.md · ASSINATURA.md · CONTADOR.md ·
AGENTES.md (custo do WhatsApp, sugestões, créditos de campanha) ·
CRM.md · SEGURANCA.md · INFRA.md · AUDITORIA-2026-10-05.md (achados e correções) ·
CONCORRENTES.md (mercado brasileiro) · SIMULACAO-CUSTOS-2026-10.md ·
PROPOSTA-ESTRATEGICA-2026-10.md · TESTES-ENTERPRISE.md · TESTES-BETA.md ·
ROTEIRO-DEMONSTRACAO.md (apresentação de 10 minutos e a demonstração aberta `/demo`, `src/demo.js`, liga com `DEMO_ABERTA=1`).

## Decisões tomadas (não repropor sem o usuário pedir)

- **Marketplace (Mercado Livre/Shopee) e plano de R$ 49,90: adiados** (05/10/2026).
  Foco: loja física, distribuidora, serviço e B2B.
- **Indicação**: continua 30 dias de plano para quem indica; trocar por 10% de
  desconto ficou para depois (falta decidir quem ganha, por quanto tempo, se soma).
- **Cobrança da assinatura**: manter Asaas (cartão, boleto e Pix recorrentes numa
  fatura); Mercado Pago só se as taxas compensarem — cotar as duas.

## Pendências (em ordem de prioridade)

1. **Trabalhar só na nuvem**: (a) banco de desenvolvimento separado no Neon
   (branch) para os testes — hoje os testes usam o mesmo banco da produção em
   outro esquema; (b) publicação pelo GitHub Actions com Workload Identity
   Federation e aprovação obrigatória do usuário; (c) uma publicação de prova.
2. **Assinatura pelo site** (formulário com senha, já logado, pagamento em
   seguida, Pix na tela, e-mail de boas-vindas) — hoje o cadastro é só pelo
   WhatsApp. E **5 dias de tolerância** no atraso antes do somente leitura.
3. **Piloto da NFC-e direta em MG**: precisa de empresa piloto, certificado A1,
   CSC de homologação e responsável técnico (`RESP_TEC_*`). Depois, homologar
   cada UF nova antes da primeira loja dela.
4. **NFC-e sem internet dentro da loja** (agente assina em contingência, faixa de
   números por caixa) — só depois do piloto.
5. Instalador `.exe` assinado do Zappy Agente (precisa de certificado de
   assinatura de código).
6. Melhorias anotadas na auditoria: importação casa cliente pelo nome (casar por
   CPF/CNPJ/telefone); "50 reais e 30 centavos" lê R$ 50; venda pelo WhatsApp
   abaixo do preço não passa pela alçada de desconto.
7. Em aberto com o usuário: preço de um "Empresa+ Gestão", subir `VERSAO_TERMOS`,
   ligar `COPILOTO_IA`, ciclo de cobrança da Ademar Imports (cliente no plano
   CRM), preço do Claude no `admin_parametro` (5/25), domínio próprio, nome de
   exibição do projeto Google, busca no INPI pela marca.
