# Módulo fiscal

> 26/09/2026. NF-e (55), NFC-e (65) e NFS-e (padrão nacional e sistema da
> prefeitura), emitidas pelo provedor **Focus NFe**. Como criar a conta e
> conectar: `SETUP-FOCUS.md`.

## O que tem, comparado a Bling e Conta Azul

| Funcionalidade | Zappy Core | Onde |
|---|---|---|
| Emitir NF-e, NFC-e e NFS-e a partir da venda | ✓ | Minhas Vendas → "Emitir nota"; WhatsApp: _emitir nota_ |
| Escolha automática do tipo de nota (serviço, produto para empresa, balcão) | ✓ | `regras.modeloSugerido` |
| Nota em digitação com **tudo o que falta**, corrigido ali mesmo | ✓ | `/fiscal/notas/<id>` |
| Correção vai para o cadastro (NCM do produto, endereço do cliente) | ✓ | "Levar as correções para o cadastro" |
| Preencher o cliente pelo CNPJ (Receita) e pelo CEP | ✓ | botões na nota |
| Naturezas de operação com CFOP e tributação | ✓ | `/fiscal/naturezas` |
| CFOP dentro/fora do estado/exterior automático | ✓ | `regras.cfopDoItem` |
| Simples/MEI (CSOSN) e Regime Normal (CST, ICMS, PIS/COFINS) | ✓ | `montagem.js` |
| Duplicatas (parcelas) na NF-e | ✓ | vêm das contas a receber da venda |
| Cancelamento, com prazo por modelo | ✓ | NF-e 24 h, NFC-e 30 min, NFS-e conforme o município |
| Carta de correção (até 20) | ✓ | NF-e |
| Devolução referenciada | ✓ | cria NF-e de devolução a partir da nota |
| Inutilização de numeração | ✓ | `/fiscal/inutilizar` |
| Envio ao cliente por e-mail (automático e manual) | ✓ | provedor |
| Envio ao cliente pelo **WhatsApp**, com link público (PDF e XML) | ✓ | diferencial |
| Emitir sozinho ao registrar a venda | ✓ | Configurar → "Emitir a nota sozinho" |
| Aviso no WhatsApp quando autoriza ou é rejeitada | ✓ | quando pediu pelo WhatsApp ou foi automática |
| Pacote do contador (ZIP com os XMLs do mês + resumo) | ✓ | `/fiscal/contador` |
| Guarda do XML autorizado (5 anos) no nosso banco | ✓ | `nota_fiscal.xml` (gzip) |
| Certificado A1 enviado pelo sistema | ✓ | vai direto ao provedor, não fica guardado |
| Perfis: quem configura, quem emite, quem só vê | ✓ | `perfis.js` |
| Cota de notas por plano | ✓ | 30 / 100 / 300 / 1.000 por mês |
| Manifestação do destinatário (notas recebidas) | — | próxima fase (a API existe no provedor) |
| ICMS-ST, DIFAL, FCP calculados | — | de propósito: configurado com o contador na natureza |
| NFC-e em contingência offline | — | depende de hardware no balcão |
| IBS/CBS (reforma) | parcial | NBS no serviço; campos obrigatórios para Simples/MEI em 2027 |

## Arquitetura

```
src/fiscal/
  regras.js     puro: modelo, CFOP, indIEDest, meio de pagamento (tPag), naturezas padrão,
                pendências, prazos, rejeições em português
  montagem.js   puro: nota em digitação → JSON do provedor (NF-e, NFC-e, DPS nacional, RPS municipal)
  focus.js      o ÚNICO arquivo que fala com o provedor (HTTP Basic, token por ambiente)
  notas.js      banco: configuração, rascunho, emissão, retorno, cancelamento, CC-e,
                inutilização, devolução, arquivos, link público, pacote do contador
  zip.js        ZIP sem dependência nova
  web.js        as rotas (o servidor injeta sessão, formulário, cabeçalhos e WhatsApp)
src/html-fiscal.js   as telas
migracoes/028_fiscal.sql
```

Trocar de provedor (PlugNotas, NFE.io) é reescrever `focus.js` e o mapa de
status; `regras.js`, `notas.js` e as telas não mudam.

### O ciclo da nota

```
rascunho ──emite──▶ processando ──retorno──▶ autorizada ──cancela──▶ cancelada
   ▲                    │                        └──devolução──▶ nova NF-e
   └──── corrige ◀── rejeitada
```

1. **Um emite, os outros esperam.** A troca para "processando" é um UPDATE
   condicional, dentro de uma trava por nota (`comTrava`). Dois cliques, duas abas
   ou site e WhatsApp juntos emitem uma vez. E o banco tem um índice único parcial:
   uma nota viva por venda e modelo.
2. **Falha de rede não volta para rascunho.** A nota pode ter chegado ao provedor.
   Ela fica "processando" e a **consulta** decide: 404 depois de 1 minuto quer
   dizer que não chegou, e aí volta para corrigir e reenviar.
3. **O webhook não é confiado.** Ele só avisa que algo mudou. A nota é consultada
   com o token da empresa, e o segredo do cabeçalho é comparado em tempo constante.
4. **Três caminhos para saber o resultado:** o webhook, a abertura da tela e a
   conferência a cada 90 s das notas paradas.
5. **Mesma referência no reenvio.** A rejeitada é corrigida e reenviada com a mesma
   `ref`, como a API manda. A autorizada nunca reusa `ref`.

### Segurança

- O certificado A1 e a senha passam pelo servidor e vão direto ao provedor.
  **Não são gravados** em banco, log ou disco.
- Os tokens do provedor ficam **cifrados** (AES-256-GCM, `cifra.js`), um por ambiente.
- O link público da nota é um código aleatório. O banco guarda só o hash, e o
  link expira em 90 dias.
- O PDF e o XML do provedor são servidos com a CSP `sandbox`: nenhum script roda.
- **Produção** só com plano contratado: no teste grátis, só homologação. Na conta
  somente leitura, cancelar e mandar ao cliente continuam liberados.

### Decisões fiscais (confirmar com o contador de cada cliente)

- **Simples/MEI:** CSOSN 102, PIS/COFINS 49 na saída, 98 na entrada, e o texto
  do art. 23 da LC 123 nas informações complementares.
- **MEI é CRT 4** (Simples Nacional – MEI). Na NFS-e nacional, `opSimpNac = 2` e
  sem alíquota, porque o ISS vai no DAS.
- **Pix da nossa fatura é estático:** tPag 20. Fiado é 91 (pagamento posterior).
  Devolução sai "sem pagamento" (90).
- **Regime normal:** a natureza de operação nasce **sem alíquota de ICMS**, de
  propósito. Ela depende do estado e do produto, e chute ali é imposto errado. A
  pendência pede para preencher com o contador.
- **NFC-e:** o CPF na nota é opcional até R$ 10 mil. Em homologação, o 1º item
  leva o texto que a SEFAZ exige (rejeição 373).
- **NFS-e:** uma nota por código de serviço. Autônomo com CPF só emite pelo
  padrão nacional.

## Planos

Todo plano tem o módulo, e o que muda é a cota mensal de notas de produção
(homologação não conta): Essencial 30, Plus 100, Pro 300, Premium 1.000.
O custo do provedor (Focus Growth) é de cerca de R$ 0,14 por nota, então no
teto de cada plano fica entre R$ 4 e R$ 140 por mês.

## Testes

- `testes/fiscal.test.mjs` (offline, 86): regras, montagem campo a campo, ZIP,
  parser, perfis e planos.
- `testes/fiscal-banco.test.mjs` (70): o ciclo inteiro contra a Focus falsa
  (`testes/focus-falsa.mjs`), com servidor, banco e Meta falsa.
- `node --env-file=.env.local scripts/previa-fiscal.mjs`: as telas no navegador,
  com empresa de demonstração, sem SEFAZ e sem WhatsApp.
