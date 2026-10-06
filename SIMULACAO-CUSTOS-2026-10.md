# Simulação do custo de servir, por plano (outubro de 2026)

Quanto custa ao Zappy Core atender **um cliente normal** de cada plano por mês,
e quanto sobra. Modelos rodados: `scratchpad/simula.mjs` e `simula2.mjs`
(premissas abaixo; trocar uma premissa = rodar de novo).

## Premissas

**Preços unitários** — os do console (tabela `admin_parametro`, produção) e a
tabela da Focus NFe de 03/10/2026:

| Item | Custo |
|---|---|
| Resposta do bot / código de login (Meta) | R$ 0,035 |
| Leitura de foto/PDF (Claude, ~3 mil tokens in + 800 out) | R$ 0,19 |
| Áudio de 20 s (Groq) | R$ 0,001 |
| **NFC-e** (Focus Retail+: R$ 629,90 com 9 mil, extra R$ 0,06) | **R$ 0,06** |
| **NF-e / NFS-e** (Focus Growth: R$ 548 com 4 mil, extra R$ 0,12–0,15) | **R$ 0,14** |
| Suporte (analista CLT ~R$ 6 mil/mês com encargos) | R$ 37,50/h |
| Implantação (sênior), amortizada em 18 meses de vida | R$ 50/h |
| Imposto: Simples Nacional, Anexo III com fator R | 6% (sem fator R, Anexo V: 15,5%) |
| Cobrança da assinatura (Asaas, Pix + cartão) | 2,5% |
| Receita média: 60% no anual, 40% no mensal | — |
| Custo fixo (servidor, banco, IA de assinatura, domínio, ferramentas) | R$ 450 (50 clientes) · R$ 1.100 (300) · R$ 2.600 (1.000) |

**O cliente normal de cada plano (Brasil):**

| Plano | Negócio típico | Notas/mês | Bot/mês | Fotos | Suporte/mês | Implantação |
|---|---|---|---|---|---|---|
| Start | MEI de serviço, ~R$ 6 mil/mês, 40 atendimentos | 25 NFS-e | 120 | 15 | 10 min | 0,5 h |
| Comércio | loja de bairro, ~R$ 60 mil/mês, **25 vendas/dia com NFC-e** | 650 NFC-e + 30 NF-e | 250 | 30 | 30 min | 2 h |
| Gestão | 10 pessoas, ~R$ 150 mil/mês, 3 caixas | 1.400 NFC-e + 100 NF-e | 600 | 60 | 50 min | 4 h |
| Gestão + CRM | 15 pessoas, ~R$ 200 mil/mês, campanhas | 1.650 NFC-e + 150 NF-e | 900 | 80 | 70 min | 6 h |

## Resultado — custo por cliente/mês e margem de contribuição (com 300 clientes)

| Plano | Receita média | Notas | Suporte | **Custo total** | **Margem** — A (preço proposto + Focus) | B (preço ajustado + Focus) | C (preço proposto + emissão própria) |
|---|---|---|---|---|---|---|---|
| Start | R$ 53 | R$ 3,50 | R$ 7,64 | R$ 32 | **39%** | 39% | 53% |
| Comércio | R$ 125 (B: R$ 152) | R$ 43 | R$ 24 | R$ 104 | **17%** | 30% | 52% |
| Gestão | R$ 224 (B: R$ 269) | R$ 98 | R$ 42 | R$ 209 | **7%** | 21% | 49% |
| Gestão + CRM | R$ 314 (B: R$ 359) | R$ 120 | R$ 60 | R$ 275 | **13%** | 22% | 49% |

Com 50 clientes (hoje), o plano fixo da Focus (R$ 1.178) e a infraestrutura
ainda pesam: A fica entre −8% e +5%; B entre −8% e +16%; C já dá 43–47%.
Com 1.000 clientes: A 8–47%, B 22–47%, C 49–55%.

## O que a simulação mostra

1. **A nota fiscal de consumidor decide a conta do varejo.** Loja normal emite
   NFC-e em toda venda: 650 notas/mês custam **R$ 43 no Comércio** — um terço
   do preço. No Gestão, R$ 98. É o maior custo, maior que suporte.
2. **Os preços que propus (A) não fecham com a Focus**: Gestão e Gestão + CRM
   ficam abaixo de 15% de margem — inviável depois de pagar marketing.
3. **Suporte é o segundo maior custo** (R$ 8 a R$ 60 por cliente). Cada 10
   minutos a menos por cliente/mês = R$ 6,25 de margem.
4. **Imposto**: sem fator R (pró-labore ≥ 28% da receita), o Simples vai para
   o Anexo V e tira mais 9,5 pontos de toda margem acima.
5. **Start é saudável** em qualquer cenário a partir de ~300 clientes.

## Recomendação

**Agora (cenário B):** subir os preços do varejo para cima, ainda dentro do
mercado, e **cobrar a nota além da franquia** (repassar o custo da Focus com
margem):

| Plano | Mensal | Anual (por mês) | Notas incluídas | Nota extra | Contra quem |
|---|---|---|---|---|---|
| Start | R$ 59 | R$ 49 | 30 | R$ 0,30 | Bling Cobalto R$ 60 |
| Comércio | **R$ 169** | R$ 141 | 800 NFC-e + 50 NF-e | NFC-e R$ 0,12 · NF-e R$ 0,30 | Tiny Construa R$ 177 · GestãoClick Prata R$ 199 |
| Gestão | **R$ 299** | R$ 249 | 2.000 NFC-e + 200 NF-e | idem | Omie R$ 309 · Conta Azul Avançado R$ 439,90 |
| Gestão + CRM | **R$ 399** | R$ 333 | 3.000 NFC-e + 300 NF-e | idem | Omie R$ 309 + CRM; ERP + RD CRM |

Margem de contribuição com 300 clientes: **30% / 21% / 22%**, subindo com a
escala — aceitável para lançar, apertada para crescer com mídia paga.

**Em seguida (cenário C): emissão própria de NF-e e NFC-e direto na SEFAZ**
(e NFS-e pelo padrão nacional). Sem o custo por nota, os preços originais
dão **~50% de margem** e permitem anunciar **"notas ilimitadas"** — que é o
argumento do Bling. É um projeto de semanas (assinatura com o certificado A1,
webservices por estado, contingência, DANFE/DANFE NFC-e com QR Code,
cancelamento, carta de correção, inutilização), mas é o que separa um ERP de
varejo lucrativo de um que trabalha para o provedor de nota. A Focus pode
continuar como contingência e para NFS-e de municípios fora do padrão nacional.

**Sempre:** reduzir suporte com ajuda dentro do sistema e implantação guiada
(primeiros passos por segmento, importação de nota/planilha) — é margem direta.
