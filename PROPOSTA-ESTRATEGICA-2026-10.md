# Zappy Core — de sistema de registro a sistema de decisão

_Proposta estratégica · outubro de 2026 · visão de conselheiro de negócios, CFO e COO._
_Base: o documento "Funcionalidades Estratégicas para Sistemas de Gestão e ERP de Grandes
Empresas" e o estado atual do produto (código, testes e planos de out/2026)._

---

## 1. Resumo executivo

**Recomendação:** adotar a tese do documento — *transformar o ERP de sistema de registro em
sistema operacional de decisão* — **sem** perseguir a amplitude de um ERP de grande empresa.

O documento descreve o ERP de quem fatura bilhões (MRP, PMO, SSO, operações internacionais).
O nosso cliente fatura de R$ 300 mil a R$ 20 milhões por ano, tem de 1 a 30 pessoas e não tem
um controller. O que ele precisa é **o que o CFO de uma grande empresa entrega, sem precisar
contratar um**: saber onde ganha e perde dinheiro, quanto vai ter em caixa, o que fazer agora —
e ter controle quando a empresa cresce (filiais, equipe, alçadas).

**Três apostas, nesta ordem:**

1. **Controladoria e FP&A para PME** — DRE gerencial por unidade e consolidada, margem de
   contribuição por cliente, produto, vendedor e filial, orçamento × realizado e projeção de 12
   meses. *É o que justifica R$ 199–299 por mês e o que nenhum concorrente nessa faixa faz bem.*
2. **Command Center + Control Tower com copiloto** — uma tela e uma mensagem de WhatsApp que
   dizem "como foi, por quê, e o que fazer", com alertas que viram ações para o time.
   *É o hábito diário que derruba o churn.*
3. **Governança e dinheiro automático** — alçadas e aprovações, trilha de auditoria completa,
   MFA, contratos com cobrança recorrente e conciliação bancária. *É o que destrava o cliente
   maior (e o contador como canal) e tira trabalho manual do financeiro.*

**O que NÃO fazer agora:** MRP/produção, PMO, gestão de ativos completa, RH/folha, SPED próprio,
SSO corporativo, multimoeda. Custo alto, demanda baixa no nosso público e, em vários casos,
melhor resolvido por integração com o contador.

**Impacto esperado em 12 meses** (metas a calibrar com os dados reais da base):
ARPA de R$ 150 para R$ 230+, churn mensal abaixo de 2,5%, NRR acima de 105% (expansão para os
planos superiores e para empresas adicionais), e tempo até o primeiro valor abaixo de 1 dia.

---

## 2. Diagnóstico: onde o Zappy Core está

Leitura honesta das 19 áreas do documento contra o que existe hoje.

| Área do documento | Hoje no Zappy Core | Nível |
|---|---|---|
| Fluxo de caixa | Projeção de 13 semanas, "o que fazer agora", contas fixas, simulações de caixa | **Forte** |
| Vendas | Vendas, orçamentos com aprovação online, fatura com Pix, vendas por vendedor | **Forte** |
| Clientes / CRM | CRM com funil, quem está sumindo, campanhas; ficha do cliente | **Forte** |
| Produtos | Catálogo, código de barras, custo real pela NF-e, margem, curva ABC | **Forte** |
| Fiscal (documentos) | NF-e, NFC-e, NFS-e (Focus) + NFS-e Nacional direta pronta | **Forte** |
| Gestão de unidades | Multiempresa recém-entregue (até 3), painel com KPIs somados | Parcial |
| Controladoria | DRE e margem por produto; **sem** centro de custo, DRE por unidade, EBITDA, consolidação | Parcial |
| BI executivo | Painel, relatórios, comparativos; **sem** drill-down e visão por papel (CEO/CFO/COO) | Parcial |
| IA | Leitura de foto e áudio, "Pergunte" com respostas sobre os números; **sem** causas, anomalias e ações | Parcial |
| Compliance | Perfis e permissões por cargo, histórico com desfazer, PIN do gerente no PDV; **sem** alçadas gerais, MFA, trilha antes/depois | Parcial |
| Supply chain | Compras pela NF-e, estoque, mínimo, fornecedores; **sem** pedido de compra, demanda, reposição sugerida | Parcial |
| Integrações | Asaas, Mercado Pago, Focus, Meta, Sefin Nacional; **sem** bancos, marketplaces, API pública | Parcial |
| RH | Equipe, cargos, salários, vendas por vendedor; **sem** comissão calculada | Parcial |
| Planejamento / FP&A | Meta do mês (ponto de equilíbrio); **sem** orçamento, forecast, budget × actual | **Ausente** |
| Contratos | Contas fixas; **sem** contratos com cliente, reajuste e cobrança recorrente | **Ausente** |
| Riscos / crédito | Inadimplência por idade; **sem** limite de crédito e score do cliente | **Ausente** |
| Ativos | — | Ausente (não priorizar) |
| Projetos / PMO | — | Ausente (não priorizar) |
| Produção / MRP | — | Ausente (não priorizar) |

**Leitura de CFO:** a operação (vender, receber, emitir, estocar) está madura para o nosso
público. A lacuna está na camada de **gestão**: ninguém hoje responde para o dono *"qual filial,
cliente ou vendedor me dá lucro, e quanto vou fechar o ano"*. É exatamente a camada que o
documento chama de controladoria, FP&A e Command Center — e é ela que sustenta preço.

**Leitura de COO:** o produto já tem as peças de uma Control Tower (avisos, "o que fazer agora",
inadimplentes, estoque mínimo, caixa projetado), mas espalhadas. Falta juntar, priorizar e
transformar alerta em **ação com dono e prazo**.

---

## 3. Critérios de escolha

Toda funcionalidade proposta passou por quatro perguntas:

1. **Paga a conta?** Aumenta ARPA (sobe o cliente de plano ou cria add-on) ou reduz churn.
2. **Cria hábito?** O dono abre (ou recebe) toda semana.
3. **Usa um dado que só nós temos?** Venda, custo real da NF-e, caixa, cliente — juntos. É o fosso
   competitivo: quem tem só o financeiro (ou só o PDV) não consegue fazer.
4. **Cabe na nossa estrutura?** Sem implantação, sem consultoria, sem suporte pesado.

---

## 4. As apostas, em detalhe

### Aposta 1 — Controladoria e FP&A para PME *(plano Empresa+ e acima)*

**1.1 Plano de contas gerencial e centro de resultado.** Cada lançamento ganha uma *unidade*
(a filial já é a unidade natural) e, opcionalmente, um *centro de custo* (comercial,
administrativo, operação). As categorias atuais viram um plano de contas gerencial em três
níveis: receita, custos variáveis, despesas fixas, resultado financeiro, impostos.

**1.2 DRE gerencial por unidade e consolidada, com EBITDA.**
Receita líquida → margem de contribuição → despesas fixas → **EBITDA** → resultado.
Consolidação do grupo (multiempresa) com eliminação simples de transferências entre empresas
do grupo. Comparativo com mês anterior, mesmo mês do ano anterior e orçamento.

**1.3 Rentabilidade multidimensional.** Margem de contribuição por **cliente, produto,
vendedor, filial e canal** (balcão, WhatsApp, orçamento, e-commerce). Já temos custo real
(pela NF-e) e a venda item a item: falta ratear frete, taxa de maquininha, comissão e imposto
sobre a venda. A pergunta de ouro: *"quais 20% dos clientes dão 80% do lucro — e quais dão
prejuízo?"*

**1.4 Orçamento anual e orçamento × realizado.** Orçamento por categoria e unidade, criado em
minutos a partir do realizado dos últimos 12 meses com um ajuste percentual ("+10% de vendas,
custos com a inflação"). Desvio mensal com semáforo e o "porquê" (preço, volume ou mix).

**1.5 Projeção de 12 meses por drivers (rolling forecast).** Estende a projeção de 13 semanas:
drivers simples que o dono entende (vendas por mês, ticket médio, % de inadimplência, custo
fixo, contratos recorrentes) e cenários *what-if* — "e se eu aumentar o preço em 5%?",
"e se eu contratar um vendedor?", "e se abrir a segunda loja?" — recalculando margem, EBITDA
e caixa. Já temos o motor de simulação de caixa: é evoluir, não começar do zero.

*Métrica de sucesso:* % de contas Empresa+ que abrem a DRE ou o orçamento × realizado ao menos
2 vezes por mês. *Esforço:* 8–10 semanas para 1.1 a 1.4; 4–6 semanas para 1.5.

### Aposta 2 — Command Center, Control Tower e copiloto *(todos os planos, profundidade por plano)*

**2.1 Command Center (uma tela, por papel).** Para o dono/CEO: receita, margem, EBITDA, caixa
hoje e em 13 semanas, inadimplência, estoque parado e desempenho por unidade. Para o
financeiro: a pagar, a receber, conciliação, desvios do orçamento. Para o gerente da loja/COO:
vendas do dia, ticket, caixa do PDV, ruptura de estoque, metas do time. **Drill-down** de todo
número até a transação ("R$ 48 mil de vendas" → por filial → por vendedor → a venda).

**2.2 Control Tower: alerta que vira ação.** Monitoramento contínuo com regras claras (sem IA
cara): margem do produto caiu, cliente grande sumiu, estoque vai acabar em X dias, caixa fica
negativo na semana 6, orçamento estourado na categoria, preço de compra subiu na última NF-e,
contrato vence em 30 dias. Cada alerta tem **dono, prazo e botão de ação** (cobrar, repor,
renegociar, ligar) — e pode ser **encaminhado ao responsável pelo WhatsApp**, com retorno de
"feito". Isso é o "sistema operacional de decisão" na prática.

**2.3 Copiloto de decisão (WhatsApp e site).** "Como foi o mês?" → resposta em três partes:
**o que aconteceu** (números), **por quê** (decomposição em preço, volume e mix; clientes e
produtos que mais explicam a variação) e **o que fazer** (as 3 ações de maior impacto, prontas
para encaminhar). Detecção de anomalias em despesas e vendas.

*Desenho de custo (decisão de CFO):* os números, as causas e as anomalias são **calculados por
regra e estatística, no banco**; o modelo de IA só **redige** a narrativa (modelo rápido e
barato, como na cascata de leitura de fotos). Resultado: respostas confiáveis, auditáveis e
com custo previsível por conta.

*Métrica:* contas com ao menos uma interação de decisão por semana (é a nossa **métrica
norte**). *Esforço:* 2.1 em 6 semanas; 2.2 em 6 semanas; 2.3 em 4–6 semanas sobre a camada
de métricas (ver seção 5).

### Aposta 3 — Governança e dinheiro automático

**3.1 Alçadas e aprovações (workflow simples).** Hoje só o PDV tem PIN do gerente. Levar para
o sistema inteiro: desconto acima de X%, pagamento acima de R$ Y, compra acima de R$ Z,
estorno e cancelamento de nota pedem aprovação — **no WhatsApp do aprovador, com um toque**.
Configurável por cargo, aproveitando a tela de permissões que já existe.

**3.2 Trilha de auditoria completa.** Para todo registro sensível: quem, quando, de onde, valor
**antes e depois**. Exportável para o contador e para auditoria. Base de compliance e de
confiança para empresa com sócios ou investidor.

**3.3 Segurança de conta: MFA (TOTP) e políticas.** Obrigatório para proprietário e
financeiro; opcional para os demais. Alerta de login novo. É barato e passa a ser exigência
assim que o cliente tem mais de uma empresa ou movimenta valores relevantes.

**3.4 Contratos e receita recorrente.** Contratos com clientes (mensalidade, vigência,
**reajuste automático por IPCA/IGP-M**, renovação, multa) gerando **cobrança recorrente no
Asaas** e a nota fiscal do mês sozinhas. Contratos com fornecedores (aluguel, sistemas) com
alerta de reajuste e vencimento. Para prestador de serviço, academias, escolas, clínicas e
manutenção, isso é *o* motivo de assinar.

**3.5 Crédito e risco do cliente.** Limite de crédito por cliente, score interno de
pontualidade (dados que já temos), bloqueio automático de fiado/caderneta acima do limite e
aviso antes de vender a prazo para quem está atrasado. Menos inadimplência = argumento direto
de ROI na venda.

**3.6 Conciliação bancária automática.** Extrato bancário (via agregador de Open Finance ou
importação OFX como primeiro passo) conciliado com o que foi lançado, com sugestões de
correspondência. É a dor nº 1 de todo financeiro de PME. Observação: em setembro o Open Finance
foi deliberadamente retirado dos planos; recomendo reabrir essa decisão **como add-on pago**,
começando por OFX (custo zero) e medindo a demanda antes de contratar um agregador.

*Esforço:* 3.1 e 3.2 em 6 semanas; 3.3 em 2 semanas; 3.4 em 6–8 semanas; 3.5 em 3 semanas;
3.6 (OFX) em 4 semanas.

### Complementos de alto retorno (rápidos)

- **Comissões e metas por vendedor:** regras de comissão (sobre venda ou sobre margem,
  pagas no recebimento), ranking e meta do time. Já existe "vendas por vendedor". *(3 semanas)*
- **Reposição sugerida e pedido de compra:** a partir do giro e do estoque mínimo, gerar o
  pedido para o fornecedor e conferir com a NF-e quando ela chegar. *(4 semanas)*
- **API pública e webhooks** no plano mais alto: abre integrações sem custo nosso e é
  requisito comum para o cliente maior. *(4 semanas)*
- **E-commerce e marketplace** (Nuvemshop, Mercado Livre): pedidos entrando como venda e
  estoque único. Prioridade média; validar a demanda no segmento de lojas antes.

### O que fica de fora (e por quê)

| Item do documento | Decisão | Motivo |
|---|---|---|
| MRP / produção | Não fazer; no máximo **ficha técnica simples** (alimentação) | Público pequeno, implantação complexa |
| PMO / projetos | Não agora; talvez "obra/projeto" como centro de resultado | Coberto parcialmente por centro de custo |
| Ativos / depreciação | Cadastro simples + depreciação linear, horizonte 3 | Valor gerencial baixo para PME |
| RH / folha | **Integrar** com o contador, não construir | Responsabilidade e risco trabalhista |
| SPED / apuração | Entregar via pacote do contador (já existe) | O contador faz; nós alimentamos |
| SSO / multimoeda / internacional | Não | Fora do público |

---

## 5. Arquitetura: o que precisa existir por baixo

A sequência do documento — *WhatsApp → IA → ERP → Dados → BI → IA estratégica → Automação* —
já está metade construída. Para as apostas acima funcionarem com qualidade, três peças técnicas
são pré-requisito:

1. **Camada de métricas única** (*semantic layer*): uma definição canônica de receita líquida,
   margem de contribuição, EBITDA, ticket, giro, inadimplência — usada pelo painel, pelos
   relatórios, pelo "Pergunte", pelo copiloto e pelo Command Center. Hoje cada tela calcula à
   sua maneira; isso vira inconsistência quando a mesma pergunta tem duas respostas.
2. **Dimensões em todo lançamento:** unidade, centro de custo, canal, vendedor — gravadas na
   origem (venda, compra, despesa), não deduzidas depois.
3. **Registro de eventos de negócio** (venda feita, nota emitida, alerta disparado, aprovação
   pedida): a base da automação, da trilha de auditoria e da Control Tower.

---

## 6. Monetização (visão de CFO)

Os planos de outubro (Essencial R$ 89,90 · Empresa+ R$ 199 · PDV R$ 259 · CRM R$ 299) ficam.
A proposta acrescenta **um plano acima e add-ons**, para capturar o cliente que cresce:

| Oferta | Conteúdo | Preço sugerido |
|---|---|---|
| **Empresa+ Gestão** (novo topo) | Tudo do CRM + controladoria por unidade, orçamento × realizado, forecast de 12 meses, Command Center por papel, alçadas e aprovações, trilha de auditoria, MFA, API, até 5 empresas | R$ 449–599/mês |
| Empresa adicional | Além do limite do plano | R$ 49–79/mês por empresa |
| Conciliação bancária | Por conta bancária conectada | R$ 39–59/mês |
| Contratos e cobrança recorrente | Incluído no Empresa+; taxa por cobrança via Asaas | repasse + margem |
| Copiloto avançado | Narrativas e análises além da franquia do plano | pacote de créditos |

Regras: (a) **o que gera hábito fica em todos os planos** (Command Center básico, alertas
essenciais), porque é retenção; (b) **o que gera valor de gestão sobe de plano**; (c) **o que
tem custo variável nosso vira add-on** (agregador bancário, IA intensiva).

Antes de lançar: simular com a base real (como na simulação de custos de outubro) a migração
esperada entre planos e a margem por plano com o custo de IA do copiloto.

---

## 7. Roteiro em três horizontes

**Horizonte 1 — 0 a 90 dias: fundação e valor rápido**
- Camada de métricas única e dimensões (unidade, centro de custo, canal) nos lançamentos.
- DRE gerencial com EBITDA, por unidade e consolidada (aproveita a multiempresa).
- Command Center v1 (dono) com drill-down.
- Limite de crédito e score do cliente.
- MFA e alerta de login novo.
- Bateria de testes enterprise (seção 8) — começa junto, porque as mudanças são profundas.

**Horizonte 2 — 3 a 6 meses: gestão e governança**
- Rentabilidade por cliente, produto, vendedor e canal.
- Orçamento anual e orçamento × realizado.
- Control Tower com alertas que viram ação encaminhada pelo WhatsApp.
- Alçadas e aprovações + trilha de auditoria antes/depois.
- Contratos com reajuste e cobrança recorrente.
- Comissões e metas.
- Lançamento do **Empresa+ Gestão**.

**Horizonte 3 — 6 a 12 meses: inteligência e conexões**
- Forecast de 12 meses por drivers e cenários what-if completos.
- Copiloto de decisão: o quê, por quê e o que fazer, com encaminhamento de ações.
- Conciliação bancária (OFX → agregador), API pública e webhooks.
- Reposição sugerida e pedido de compra; e-commerce/marketplace se a demanda se confirmar.

---

## 8. Bateria de testes enterprise

O documento recomenda 300–500 casos. Ponto de partida: **74 arquivos e cerca de 2.100
verificações automatizadas** — boa cobertura de unidade e de fluxos, mas organizada por módulo,
não por **risco de negócio**. Proposta: uma matriz de ~400 cenários por cima do que existe,
priorizada pelo que custa caro quando quebra.

| Domínio | Cenários | Exemplos do que validar |
|---|---|---|
| Integridade financeira | 60 | caixa = soma dos movimentos; DRE fecha com o razão; estorno, devolução e cancelamento não deixam resíduo |
| Multiempresa e isolamento | 50 | nenhum dado cruza empresas; filial herda plano; troca de empresa só pelo titular; consolidação correta |
| Segurança e permissões | 60 | cada cargo × cada rota × cada canal (site e WhatsApp); tentativas de acesso direto por id; sessão, senha, bloqueio |
| Plano e cobrança | 40 | pagamento confirmado libera na hora; vencido vira somente leitura; troca de plano; limites (pessoas, empresas, WhatsApp) |
| Fiscal | 50 | emissão, rejeição, contingência, cancelamento, nota automática, cota do plano, NFS-e nacional |
| Estoque e compras | 40 | NF-e de compra, custo médio, conversão de embalagem, inventário, venda sem estoque |
| PDV | 40 | caixa cego, sangria, maquininha (aprovação, recusa, queda), devolução, contingência |
| CRM e vendas | 30 | funil, orçamento → venda, comissão, campanhas |
| IA e WhatsApp | 30 | leitura de documentos (cascata), lote de mensagens, limites, mensagens ambíguas |
| Desempenho | 20 | 50 vendas/min no PDV, relatórios com 100 mil lançamentos, 500 contas simultâneas |

Entrega: matriz versionada no repositório, cada cenário com risco (alto/médio/baixo) e status,
executada a cada publicação (os de alto risco bloqueiam o deploy, como hoje).

---

## 9. Riscos e como mitigar

- **Complexidade para o usuário:** gestão avançada pode afastar o dono que só quer vender.
  *Mitigação:* tudo começa pronto (padrões por segmento), aparece por plano e por papel, e o
  copiloto explica em português simples.
- **Custo de IA:** o copiloto pode crescer sem controle. *Mitigação:* cálculo no banco, IA só
  redige, franquia por plano e créditos extras pagos.
- **Dispersão do time:** as 19 áreas do documento são uma armadilha. *Mitigação:* três apostas,
  uma métrica norte, revisão trimestral do roteiro.
- **Dados ruins geram decisões ruins:** DRE por unidade só presta se a unidade e o custo
  estiverem certos na origem. *Mitigação:* dimensões obrigatórias na origem e alertas de
  qualidade de dados ("12 despesas sem centro de custo este mês").

---

## 10. Decisões que preciso de você

1. **Aprovar as três apostas e a ordem** (controladoria/FP&A → Command Center/copiloto →
   governança e dinheiro automático).
2. **Criar o plano Empresa+ Gestão** (faixa de R$ 449–599) quando o Horizonte 2 estiver pronto?
3. **Reabrir Open Finance** como add-on pago, começando por OFX?
4. **Começar já a bateria de testes enterprise** (matriz de ~400 cenários) em paralelo ao
   Horizonte 1?
