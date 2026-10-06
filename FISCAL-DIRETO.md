# Emissão fiscal direta (sem provedor) — o que está pronto e o que falta

_Outubro de 2026. Parte do plano de redução de custos ("do all", item 4 e 5)._

## Por que

Cada nota pela Focus NFe custa **R$ 0,14** (NF-e/NFS-e) ou **R$ 0,06** (NFC-e no plano Retail+).
Uma barbearia com 150 NFS-e/mês paga R$ 21; uma loja com 3.000 NFC-e/mês, R$ 180.
Emitir direto no governo zera esse custo por nota. Em troca, **o Zappy Core passa a
guardar o certificado A1 do cliente** e a responder pela comunicação com o fisco.

## Item 4 — NFS-e Nacional direto: PRONTO (atrás de chave)

| Peça | Onde | Teste |
|---|---|---|
| Certificado A1: abre o .pfx, confere senha, CNPJ e validade | `src/fiscal/assinatura.js` | `nacional.test.mjs` |
| Assinatura XMLDSig (RSA-SHA256 e RSA-SHA1), C14N do XML que nós geramos | `src/fiscal/assinatura.js` | idem |
| DPS v1.00 a partir do JSON que já ia à Focus (`montaNFSeNacional`) | `src/fiscal/nacional.js` | idem |
| API Sefin Nacional com TLS mútuo: emitir, consultar (chave ou DPS), cancelar (evento 101101), XML e DANFSe | `src/fiscal/nacional.js` | idem (Sefin falsa) |
| Cofre: .pfx e senha cifrados (AES-256-GCM, `cifra.js`); apagados ao desligar | `notas.js` `guardaCertificadoDireto` / `desligaDireto` | `nacional-banco.test.mjs` |
| Numeração da DPS (série 70000), reservada e gravada antes do envio; queda de rede resolvida pela consulta da DPS, sem nota em dobro | `notas.js` `reservaDps` + migração 042 | idem |
| Tela: Notas Fiscais → Configurar → "NFS-e direto no Emissor Nacional" | `html-fiscal.js` `blocoDireto`, `POST /fiscal/direto` | — |

**Desligado por padrão.** Liga com `FISCAL_DIRETO=1` no servidor e, por empresa, enviando o
certificado na seção nova. Notas já emitidas pela Focus continuam sendo consultadas/canceladas
pela Focus (a nota direta é reconhecida por ter `dps_id`).

### Antes de ligar em produção (precisa de você)

1. **Um certificado A1 real** de uma empresa nossa (ou de um cliente-piloto que autorize).
2. **Produção Restrita** (homologação da Sefin): emitir, consultar, cancelar e baixar o DANFSe.
   Conferir a DPS contra o **XSD vigente** — o leiaute foi escrito pela documentação v1.00 e
   pode ter campos a ajustar (ex.: regras de `IM` do prestador, `regApTribSN`, `pAliq` do MEI).
3. Conferir o **município** do piloto no painel do Emissor Nacional (convênio ativo).
4. Ligar `FISCAL_DIRETO=1` em produção e mover **um** cliente; observar uma semana.

### Riscos e cuidados

- O certificado A1 assina **qualquer** documento em nome da empresa. Fica cifrado com a chave de
  `DESCRICAO_CHAVE_n` (Secret Manager); só é decifrado em memória, na hora de emitir.
  Recomendação: chave própria para certificados (`CERTIFICADO_CHAVE_n`) antes de escalar.
- `node-forge` é usado só para abrir o .pfx (o `npm audit` aponta um problema na *verificação*
  de assinatura do forge, que não usamos; a assinatura é do `crypto` do Node).
- Certificado vence em 1 ano: avisar 30 dias antes (o painel de avisos já existe — falta o job).

## Item 5a — NFC-e direto na SEFAZ: PRONTO PARA PILOTO (atrás de chave) — out/2026

O cupom do PDV sai direto na SEFAZ da UF, **sem custo por nota** (a NFC-e é a nota mais
frequente do varejo e o maior custo dos planos PDV e CRM — ver a simulação de custos).

| Peça | Onde | Teste |
|---|---|---|
| Chave de acesso (DV módulo 11), cNF determinístico e ≠ do número | `src/fiscal/sefaz.js` | `sefaz.test.mjs` |
| XML NFC-e 4.00 a partir do mesmo documento que ia à Focus (`montaNFCe`) + emitente da `fiscal_config`; CSOSN 102/103/300/400/500/900; pagamento com cartão (tpIntegra 2, bandeira, autorização) e troco | `sefaz.js` `nfceXml` | idem |
| Assinatura RSA-SHA1 do infNFe; infNFeSupl entre o infNFe e a Signature | `sefaz.js` `assinaComQr` | idem |
| QR Code **v2** com CSC, online e **offline** (dia, vNF, digVal em hex) | `sefaz.js` `parametroQr` | idem |
| SOAP 1.2 com TLS mútuo: autorização síncrona, consulta, status, cancelamento (110111), inutilização | `sefaz.js` `emissorSefaz` | idem (SEFAZ falsa) |
| **Contingência offline** (tpEmis 9) quando a SEFAZ não responde: o cupom já imprime; o job de notas paradas transmite; se a SEFAZ já tinha a nota normal (resposta perdida → duplicidade 539), vale a online e a de contingência é descartada | `sefaz.js` + `notas.js` `transmiteContingencia` | `nfce-direta-banco.test.mjs` |
| Série PRÓPRIA (padrão 10, configurável) e número nosso, reservado antes do envio; **nota rejeitada reaproveita o número** (sem buraco na numeração) | `notas.js` `reservaNfce` + migração 049 | idem |
| CSC de homologação e de produção, cifrados | `notas.js` `guardaCsc` | idem |
| Cupom (DANFE NFC-e 80 mm) gerado por nós, do XML guardado, com QR | `src/fiscal/danfce.js` | ambos |
| Tela: Notas Fiscais → Configurar → "Emissão direta" (certificado) + "NFC-e direto na SEFAZ" (CSC, série, ligar/desligar) | `html-fiscal.js`, `POST /fiscal/nfce-direta` | render conferido |

**Escopo: as 27 UFs**, Simples Nacional e MEI. Oito UFs autorizam no próprio servidor (AM, GO, MG, MS,
MT, PR, RS, SP); as outras 19 pela SEFAZ Virtual do RS (SVRS) — mas o QR Code e a consulta pela chave
no cupom são sempre os da UF. Endereços: portal SVRS, SPED MG e os arquivos do projeto sped-nfe
(nfephp), usados em produção por muitos emissores; tabela em `UFS` (`sefaz.js`). Regime normal
continua pela Focus (falta CBS/IBS e ICMS próprio). **Cada UF nova deve ser homologada antes da
primeira loja de produção** (a SEFAZ recusa com 395/878 se o endereço do QR divergir).

### Antes de ligar em produção (precisa de você)

1. **Certificado A1 real** de uma empresa piloto (a primeira: MG) e o **CSC de homologação** gerado
   no portal da SEFAZ.
2. **Homologação**: emitir, imprimir o cupom e conferir o QR no celular, cancelar, testar a
   contingência (tirar a internet), conferir contra o **XSD vigente** e as NTs (2025.001 e
   seguintes) — o leiaute foi escrito pela documentação e pode ter campos a ajustar.
3. Responsável técnico: `RESP_TEC_CNPJ`, `RESP_TEC_CONTATO`, `RESP_TEC_EMAIL`, `RESP_TEC_FONE`
   (grupo infRespTec, exigido por várias UFs).
4. Ligar `FISCAL_DIRETO=1` em produção, mover **uma** loja, observar uma semana.

### Pendências conhecidas

- **QR Code v3** (NT 2025.001, assinatura no lugar do CSC): obrigatório só para produtor rural
  pessoa física; para CNPJ a v2 continua valendo. Implementar quando a especificação completa
  estiver em mãos e a v2 tiver data para acabar.
- **CBS/IBS** (reforma tributária): fora do piloto (Simples/MEI). Necessário antes de abrir para
  regime normal.
- **Inutilização automática** de número que ficou para trás (nota descartada depois de reservar
  número): a função existe (`emissorSefaz().inutiliza`), falta o job/tela usar.
- Aviso de certificado vencendo (30 dias antes) — já anotado no item 4.

## Item 5b — NF-e (modelo 55) direto na SEFAZ: PLANO (não implementado; a NFC-e está no 5a)

É um projeto de outro tamanho. O que a Focus faz por nós hoje e teríamos que fazer:

| Etapa | O que | Esforço | Depende de |
|---|---|---|---|
| 5.1 | XML NF-e/NFC-e 4.00 completo a partir do que `montagem.js` já monta (ICMS por CST/CSOSN, PIS/COFINS, pagamento, transporte), chave de acesso com DV, `cNF` | 2–3 semanas | XSD + validador |
| 5.2 | Web services SOAP 1.2 por UF (Autorização, RetAutorização, Consulta, Status, Evento, Inutilização) — 27 UFs, SVRS/SVAN/SVC | 1–2 semanas | certificado real por UF de piloto |
| 5.3 | NFC-e: QR Code v2/v3 com CSC, `infNFeSupl`, DANFCE (cupom 80 mm) gerado por nós | 1 semana | CSC de homologação da UF |
| 5.4 | **Contingência offline** da NFC-e (tpEmis 9) com reenvio automático em até 24 h — obrigatório para PDV | 1 semana | 5.2 |
| 5.5 | DANFE em PDF, CC-e, cancelamento por substituição, inutilização, manifestação | 1–2 semanas | 5.1–5.2 |
| 5.6 | Homologação por UF (começar por MG/SP) e monitoramento de rejeições/NT novas | contínuo | — |

**Já reaproveitável:** cofre de certificado, assinatura RSA-SHA1 (padrão da NF-e 4.00), TLS
mútuo, a interface de provedor em `notas.js` (o emissor direto entra igual ao nacional).

### Recomendação

- Ligar o **item 4** com um piloto assim que houver certificado: é o de melhor relação
  esforço/economia e o risco é baixo (um endpoint nacional, leiaute único).
- **Adiar o item 5** até haver volume: com os preços atuais, a NFC-e direta economiza ~R$ 0,06
  por cupom. Só compensa 6–8 semanas de trabalho + manutenção das Notas Técnicas quando a base
  passar de algumas centenas de lojas emitindo NFC-e. Até lá, negociar faixa de volume com a
  Focus (ou cotar PlugNotas/NFE.io) rende mais por hora investida.
