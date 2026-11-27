# Zappy Core — Plano Estratégico de Preços e Funcionalidades

**Data:** 27 de novembro de 2026
**Base:** Análise competitiva verificada (CONCORRENTES.md, 05/10/2026) + auditoria completa + roadmap de inteligência
**Escopo:** Brasil (prioridade) + expansão América do Sul (Fase 2)

---

## 1. Diagnóstico Competitivo Atual

### Mapa de posicionamento por preço × profundidade de gestão

```
ALTA PROFUNDIDADE DE GESTÃO
        │
        │  ★ Zappy Empresa+ Gestão (proposto: R$ 399)
        │     DRE+EBITDA+projeção+IA+benchmark
        │
        │  Omie ERP Padrão (R$ 309+)    Conta Azul Controle (R$ 499)
        │     gestão forte, preço variável   caro, 2 usuários só
        │
        │  ★ Zappy Empresa+ CRM (R$ 299)
        │     ERP+PDV+CRM+WhatsApp+API
        │
        │  Bling Diamante (R$ 357)      VHSYS Gestão (R$ 499)
        │     50 users, sem CRM profundo   multi-CNPJ, transporte
        │
MÉDIA   │  ★ Zappy Empresa+ PDV (R$ 259)
        │     ERP+PDV+8 pessoas
        │
        │  Tiny Impulsione (R$ 390)     GestãoClick Ouro (R$ 289)
        │     marketplace focus          5 users, 2 empresas
        │
        │  ★ Zappy Empresa+ (R$ 199)
        │     gestão+fiscal+8 pessoas+3 empresas
        │
        │  Bling Titânio (R$ 96)        GestãoClick Prata (R$ 199)
        │     50 users, NF ilimitada     3 users, NF
        │
BAIXA   │  ★ Zappy Essencial (R$ 89,90)
        │     gestão+WhatsApp, sem NF
        │
        │  Bling Cobalto (R$ 60)        Tiny Avance (R$ 66)
        │     5 users, NF ilimitada      NF inclusa
        │
        └──────────────────────────────────────────────►
          BAIXO PREÇO              ALTO PREÇO
```

### Lacunas competitivas críticas

| Lacuna | Impacto | Concorrente líder | Nossa resposta estratégica |
|--------|---------|-------------------|---------------------------|
| Sem teste grátis | Alto na conversão | Todos (7-30 dias) | Demo interativa + garantia 7 dias |
| Conciliação Open Finance | Alto | Conta Azul, Omie | Parceria Pluggy/Belvo no plano Gestão |
| Marketplaces | Alto no varejo online | Bling, Tiny | Fora de escopo; foco loja física/B2B |
| Usuários limitados | Médio | Bling (50), Tiny (∞) | Aumentar para 15 no CRM, 25 no Gestão |
| Marca/rede contadores | Alto | Omie, Conta Azul | Programa parceiro contábil gratuito |
| IA/Copilot | Emergente | Conta Azul (básico), Tiny (Lis) | Diferencial principal nos planos superiores |
| Benchmarking setorial | Inexistente | Ninguém | Monopólio temporário no plano Gestão |

---

## 2. Nova Estrutura de Planos Proposta

### Visão geral dos 5 degraus

| Plano | Preço mensal | Público-alvo | Posicionamento vs mercado |
|-------|-------------|--------------|--------------------------|
| **Essencial** | R$ 89,90 | MEI, microempresa iniciante | Gestão + WhatsApp (sem NF). Mais caro que Bling/Tiny entrada, mas entrega gestão que eles não têm |
| **Empresa+** | R$ 199 | PME em crescimento (serviço, comércio) | Melhor custo-benefício com NF + gestão + 3 empresas. Emparelha com GestãoClick Prata, supera Bling Titânio em profundidade |
| **Empresa+ PDV** | R$ 259 | Varejo físico com ponto de venda | PDV completo + gestão. Mais barato que Tiny Impulsione (R$ 390) e GestãoClick Ouro (R$ 289) |
| **Empresa+ CRM** | R$ 299 | PME com equipe comercial | ERP+PDV+CRM+API. Substitui Bling Diamante (R$ 357) + CRM separado (R$ 472+) |
| **Empresa+ Gestão** ⭐ NOVO | R$ 399 | PME que quer visão de CFO + IA | Tudo + IA Copilot + previsão caixa + benchmark + otimização fiscal. Menos da metade do Conta Azul Performance (R$ 929) |

### Detalhamento funcional por plano

#### ESSENCIAL — R$ 89,90/mês
*Para quem está começando e precisa de organização antes de emitir nota*

| Categoria | Funcionalidade | Limite |
|-----------|---------------|--------|
| Pessoas | Usuários com acesso | 3 |
| Cadastros | Clientes, fornecedores, produtos | 500 cada |
| Financeiro | Contas a pagar/receber, fluxo de caixa, conciliação OFX manual | Ilimitado |
| Relatórios | Resumo mensal, extrato por período, categorias | Básico |
| WhatsApp | Lançar despesas/receitas, consultar saldo, "como foi o mês" (texto) | Ilimitado |
| Perguntas IA | Parser de regras (75+ tipos de pergunta, zero custo IA) | Ilimitado |
| Multiempresa | — | Não |
| Nota fiscal | — | Não |
| PDV | — | Não |
| CRM | — | Não |
| IA Analista | — | Não |
| Suporte | Chat (horário comercial) | Incluído |

**Por que R$ 89,90 e não R$ 60 como Bling Cobalto?** O Essencial não compete em preço de entrada; compete em *gestão*. Bling Cobalto dá NF ilimitada e 5 usuários, mas não tem DRE, projeção, WhatsApp operacional ou perguntas inteligentes. O cliente que escolhe Zappy Essencial quer organização financeira com inteligência, não emissão fiscal barata. A mensagem no site deve ser explícita: "Gestão inteligente para quem ainda não precisa de nota fiscal."

**Gatilho de upgrade:** Quando o cliente atinge 200 transações/mês ou precisa de NF, o sistema sugere Empresa+ com cálculo de ROI ("você gastou X horas lançando manualmente; o Empresa+ paga-se em Y dias").

---

#### EMPRESA+ — R$ 199/mês
*O coração do produto: gestão completa com nota fiscal para PMEs em crescimento*

| Categoria | Funcionalidade | Limite |
|-----------|---------------|--------|
| Pessoas | Usuários com acesso | 8 |
| Empresas | Multiempresa com painel consolidado | 3 |
| Cadastros | Clientes, fornecedores, produtos | Ilimitado |
| Financeiro | Tudo do Essencial + conciliação com scoring (0-100), regras personalizadas, batch automático | Ilimitado |
| Nota fiscal | NFS-e Nacional + NFC-e via provedor Focus NFe | 300 notas/mês |
| Fiscal direto | NFC-e 4.00 direta (MG piloto; demais UFs conforme homologação) | Incluso |
| DRE gerencial | EBITDA, margem de contribuição, centro de custo | Completo |
| Orçamento | Orçamento × realizado com semáforo | Completo |
| Projeção | 12 meses com cenários what-if | Completo |
| Contratos | Recorrentes com reajuste IPCA/IGP-M automático | Ilimitado |
| Crédito cliente | Limite, score A-E, trava automática | Completo |
| Comissões | Cálculo por receita ou margem, metas por vendedor | Completo |
| Alçadas | Aprovação hierárquica com trilha de auditoria | Completo |
| WhatsApp | Tudo do Essencial + aprovar/rejeitar propostas, fechar tarefas, sugestões diárias | Ilimitado |
| IA Analista | Perguntas abertas com raciocínio (Sonnet + tool-use) | 20 perguntas/mês |
| API | Webhooks + endpoints REST (leitura) | 1.000 req/dia |
| Exportação | Excel, CSV, pacote contábil mensal | Ilimitado |
| Suporte | Chat + e-mail prioritário | Incluído |

**Por que R$ 199 é o sweet spot?** Bling Titânio custa R$ 96 com 50 usuários e NF ilimitada, mas não tem DRE com EBITDA, orçamento × realizado, projeção 12 meses, alçadas, crédito de cliente ou WhatsApp operacional. GestãoClick Prata custa exatamente R$ 199 mas oferece apenas 3 usuários e funcionalidades básicas. O Empresa+ entrega profundidade de gestão de CFO pelo preço de um ERP básico.

**Nota fiscal adicional:** Pacote de 100 notas extras por R$ 29,90. Cliente que passa de 300 notas/mês consistentemente deve migrar para Empresa+ CRM (notas ilimitadas).

---

#### EMPRESA+ PDV — R$ 259/mês
*Tudo do Empresa+ mais ponto de venda completo para varejo físico*

| Categoria | Funcionalidade | Adicional vs Empresa+ |
|-----------|---------------|----------------------|
| PDV | Tela de vendas touch, leitor de barras, gaveta, impressora térmica (ESC/POS + HTML) | ✅ Novo |
| Offline | Service worker + fila local; vende sem internet e sincroniza depois | ✅ Novo |
| Cupom | Automático pós-venda (HTML ou ESC/POS); QR Code Pix integrado | ✅ Novo |
| Caixa | Abertura/fechamento, sangria, alerta de troco, resumo por operador | ✅ Novo |
| Zappy Agente | Impressora USB/rede/serial + gaveta em 127.0.0.1:17890 | ✅ Novo |
| Devolução | Pelo PDV com PIN do gerente; estorno automático de estoque + financeiro | ✅ Novo |
| Maquininha | Integração Stone/PagSeguro/Mercado Pago | ✅ Novo |
| Notas fiscais | NFC-e direta + DANFE automático | 500 notas/mês |
| Usuários | — | 10 (vs 8 no Empresa+) |
| IA Analista | — | 30 perguntas/mês (vs 20) |
| Tudo do Empresa+ | — | Incluso |

**Comparativo direto:** Tiny Impulsione custa R$ 390 com foco em marketplace (que não é nosso público). GestãoClick Ouro custa R$ 289 com 5 usuários e 2 empresas. Zappy PDV a R$ 259 entrega PDV offline + agente local + 10 usuários + toda a gestão do Empresa+ por menos que ambos.

---

#### EMPRESA+ CRM — R$ 299/mês
*ERP + PDV + CRM completo para PMEs com equipe comercial ativa*

| Categoria | Funcionalidade | Adicional vs PDV |
|-----------|---------------|-----------------|
| CRM completo | Funil de vendas (5 etapas), oportunidades, perda com motivo | ✅ Novo |
| Segmentação | Ritmo de compra, classificação automático (fiel/sumindo/perdido/novo/ativo) | ✅ Novo |
| Campanhas | WhatsApp em massa com filtro LGPD, ROI em 7 dias | ✅ Novo |
| Cashback | Programa de fidelidade com bônus de retorno | ✅ Novo |
| Ações diárias | "Quem ligar hoje" com mensagem pronta e link WhatsApp | ✅ Novo |
| Perfil de compra | Dia preferido, canal, forma de pagamento, categorias | ✅ Novo |
| Recomendações | "Clientes que compraram X também compraram Y" (filtragem colaborativa) | ✅ Novo |
| Timeline | Histórico unificado por cliente (vendas, pagamentos, propostas, campanhas) | ✅ Novo |
| Tags e notas | Etiquetas customizáveis, anotações internas | ✅ Novo |
| Notas fiscais | — | Ilimitadas |
| Usuários | — | 15 (vs 10 no PDV) |
| IA Analista | — | 50 perguntas/mês (vs 30) |
| API | — | 5.000 req/dia (vs 1.000) |
| Tudo do PDV | — | Incluso |

**Matemática competitiva:** Para ter ERP + PDV + CRM no mercado brasileiro hoje:
- Bling Diamante (R$ 357,50) + Agendor CRM (R$ 472 para 8 vendedores) = **R$ 829,50/mês**
- Omie Multivarejo (R$ 419+) + CRM externo = **R$ 891+/mês**
- Conta Azul Avançado (R$ 579,90) + CRM externo = **R$ 1.051+/mês**
- **Zappy Empresa+ CRM: R$ 299/mês** → economia de 64-71%

Este é o plano hero. A demo de 10 minutos deve mostrar: funil → segmento "sumindo" → campanha automática → ROI em 7 dias → tudo pelo WhatsApp.

---

#### EMPRESA+ GESTÃO — R$ 399/mês ⭐ NOVO
*Visão de CFO + inteligência artificial para PMEs que querem crescer com dados*

| Categoria | Funcionalidade | Adicional vs CRM |
|-----------|---------------|-----------------|
| 🤖 IA Copilot Avançado | Perguntas + ações via WhatsApp (criar cobrança, ajustar preço, enviar campanha) com confirmação | ✅ Novo |
| 🤖 Memória de longo prazo | Preferências aprendidas, contexto persistente entre sessões | ✅ Novo |
| 📊 Previsão de caixa probabilística | Monte Carlo 100 simulações, P10-P90 por semana, alertas automáticos | ✅ Novo |
| 📊 Benchmarking setorial | Comparação anonimizada vs pares do mesmo setor/região (ticket, margem, inadimplência) | ✅ Novo |
| 🔍 Inteligência de fornecedores | Histórico de preços, detecção de anomalias, comparação entre fornecedores | ✅ Novo |
| 🏛️ Otimização fiscal | Simulador Simples vs Presumido vs MEI, DAS estimado, planejamento reforma tributária | ✅ Novo |
| 🏗️ Depreciação de ativos | Registro, depreciação linear CPC/PME, lançamento mensal automático, balanço patrimonial | ✅ Novo |
| 📸 Conciliação OCR | Foto de recibo → extração automática → categorização → conciliação | 30 fotos/mês |
| 💳 Pix automático | Matching automático de notificações Pix contra contas a receber | ✅ Novo |
| 🔮 CRM preditivo | Score de churn (0-100), LTV por cliente, análise de coorte, re-engajamento automático | ✅ Novo |
| 📈 Projeção avançada | Sazonalidade + AR/AP timing + working capital (não só competência) | ✅ Novo |
| Usuários | — | 25 (vs 15 no CRM) |
| IA Analista | — | Ilimitada |
| API | — | 20.000 req/dia |
| Conciliação Open Finance | Via parceiro Pluggy/Belvo | ✅ Novo |
| Suporte | — | Prioritário + onboarding dedicado |
| Tudo do CRM | — | Incluso |

**Por que R$ 399?** Conta Azul Performance custa R$ 929,90 e não tem WhatsApp, PDV, CRM preditivo, benchmarking ou otimização fiscal. Omie sob consulta para funcionalidades equivalentes provavelmente supera R$ 600. Nenhum concorrente brasileiro oferece IA Copilot com ações, previsão probabilística de caixa ou benchmarking setorial em nenhum plano. O Zappy Gestão cria uma categoria nova: "ERP inteligente para PME" a menos da metade do preço do líder premium.

**Margem bruta estimada:** Custo de IA por empresa ativa ~R$ 15-25/mês (Sonnet tool-use + Haiku resumos). Margem bruta no plano Gestão: ~93%. Mesmo com uso intensivo, a margem permanece saudável porque o parser de regras absorve 80% das perguntas sem custo de IA.

---

## 3. Matriz Comparativa Completa

| Funcionalidade | Essencial R$ 89,90 | Empresa+ R$ 199 | PDV R$ 259 | CRM R$ 299 | Gestão R$ 399 | Bling Titânio R$ 96 | Omie Padrão R$ 309+ | Conta Azul Controle R$ 499 |
|---|---|---|---|---|---|---|---|---|
| Usuários | 3 | 8 | 10 | 15 | 25 | 50 | Variável | 2 |
| Multiempresa | — | 3 | 3 | 3 | 5 | 3 | ✓ | — |
| NF-e/NFC-e/NFS-e | — | 300/mês | 500/mês | ∞ | ∞ | ∞ | ✓ | ✓ |
| PDV offline | — | — | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| DRE + EBITDA | — | ✓ | ✓ | ✓ | ✓ | ◐ | ✓ | ◐ |
| Orçamento × realizado | — | ✓ | ✓ | ✓ | ✓ | — | ◐ | — |
| Projeção 12 meses | — | ✓ | ✓ | ✓ | ✓✓ | — | ◐ | — |
| Previsão caixa probabilística | — | — | — | — | ✓ | — | — | — |
| CRM completo | — | — | — | ✓ | ✓ | — | ✓ | — |
| CRM preditivo (churn/LTV) | — | — | — | — | ✓ | — | — | — |
| Campanhas WhatsApp | — | — | — | ✓ | ✓ | — | — | — |
| Cashback/fidelidade | — | — | — | ✓ | ✓ | — | — | — |
| WhatsApp operacional | ✓ | ✓ | ✓ | ✓ | ✓ | — | — | — |
| IA Copilot (perguntas) | Regras | 20/mês | 30/mês | 50/mês | ∞ | — | — | ◐ |
| IA Copilot (ações) | — | — | — | — | ✓ | — | — | — |
| Benchmarking setorial | — | — | — | — | ✓ | — | — | — |
| Otimização fiscal | — | — | — | — | ✓ | — | — | — |
| Depreciação de ativos | — | — | — | — | ✓ | — | — | — |
| Inteligência fornecedores | — | — | — | — | ✓ | — | — | — |
| Conciliação OCR | — | — | — | — | 30/mês | — | — | — |
| Pix automático | — | — | — | — | ✓ | — | — | — |
| Open Finance | — | — | — | — | ✓ | ✓ | ✓ | ✓✓ |
| Alçadas + auditoria | — | ✓ | ✓ | ✓ | ✓ | — | ◐ | — |
| Crédito cliente (score) | — | ✓ | ✓ | ✓ | ✓ | — | ◐ | — |
| Contratos c/ reajuste | — | ✓ | ✓ | ✓ | ✓ | — | ◐ | ✓ |
| API + webhooks | — | 1k/dia | 1k/dia | 5k/dia | 20k/dia | ✓ | ✓ | ✓ |
| Teste grátis | Demo | Demo | Demo | Demo | Demo | ✓ | ✓ | ✓ |
| Preço fixo (sem faixa) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ | ✗ |

---

## 4. Estratégia de Expansão para América do Sul

### Por que expandir
O mercado de ERPs para PMEs na América do Sul fora do Brasil é fragmentado e carente de soluções modernas. A maioria dos sistemas locais são desktop legacy ou adaptações de ERPs americanos/europeus sem localização fiscal adequada. O Zappy Core tem vantagem estrutural: nasceu mobile-first (WhatsApp), cloud-native (Cloud Run), e com inteligência embutida.

### Mercados prioritários (ordem de entrada)

| País | Tamanho PME | Dor principal | Adaptação necessária | Timing |
|------|------------|---------------|---------------------|--------|
| 🇧🇷 Brasil | 20M+ empresas | Gestão + fiscal complexo | Já adaptado | Agora |
| 🇵🇹 Portugal | 1,2M empresas | Fiscal (IVA/e-Fatura) + gestão simples | IVA, e-Fatura, PT-PT | Q3 2027 |
| 🇦🇷 Argentina | 3M+ empresas | Inflação + múltiplas moedas + AFIP | Multi-moeda, indexação, AFIP | Q4 2027 |
| 🇨🇴 Colômbia | 2,5M empresas | DIAN (faturação eletrônica) + gestão | Facturación electrónica DIAN | Q1 2028 |
| 🇲🇽 México | 5M+ empresas | CFDI 4.0 + SAT + gestão | CFDI, timbrado, PAC | Q2 2028 |
| 🇨🇱 Chile | 1,5M empresas | SII (DTE) + gestão simples | DTE, libro de ventas | Q3 2028 |

### Modelo de precificação regional

**Princípio:** Preço ancorado no poder de compra local, não em conversão direta de real. Usar paridade de poder de compra (PPP) ajustada pelo tamanho do mercado.

| Plano | Brasil (BRL) | Portugal (EUR) | Argentina (ARS)* | Colômbia (COP) | México (MXN) | Chile (CLP) |
|-------|-------------|----------------|-----------------|----------------|-------------|-------------|
| Essencial | R$ 89,90 | € 19,90 | ARS 25.000 | COP 65.000 | MXN 349 | CLP 15.000 |
| Empresa+ | R$ 199 | € 39,90 | ARS 55.000 | COP 135.000 | MXN 699 | CLP 32.000 |
| PDV | R$ 259 | € 49,90 | ARS 70.000 | COP 175.000 | MXN 899 | CLP 42.000 |
| CRM | R$ 299 | € 59,90 | ARS 85.000 | COP 200.000 | MXN 1.049 | CLP 48.000 |
| Gestão | R$ 399 | € 79,90 | ARS 110.000 | COP 270.000 | MXN 1.399 | CLP 65.000 |

*Argentina: preços em ARS devem ser reajustados mensalmente por índice oficial (IPC) devido à inflação. Implementar campo `indice_reajuste` na tabela de planos por país.

### Adaptações técnicas por país

**Portugal:**
- IVA em vez de ICMS/ISS (taxas: 23%, 13%, 6%)
- e-Fatura (comunicação mensal à AT)
- SAF-T (ficheiro normalizado para auditoria)
- Moeda EUR, formato dd/mm/aaaa
- Idioma PT-PT (terminologia diferente: "fatura" não "nota fiscal", "IVA" não "ICMS")

**Argentina:**
- Multi-moeda obrigatória (ARS + USD + EUR)
- Indexação por IPC mensal em todos os valores históricos
- AFIP: Factura Electrónica (WSFE), RG 4291
- Retenções (IVA, Ganancias, IIBB) por jurisdição
- Plano de contas adaptado ao modelo argentino

**Colômbia:**
- Facturación Electrónica DIAN (formato XML UBL 2.1)
- Validación previa (cada factura validada em tempo real pela DIAN)
- IVA 19%, retenções na fonte
- RUT (Registro Único Tributario) como identificador

**México:**
- CFDI 4.0 com complemento de pago
- Timbrado via PAC (Proveedor Autorizado de Certificación)
- SAT: catálogo de produtos/serviços, uso de CFDI
- ISR, IVA, IEPS

**Chile:**
- DTE (Documento Tributario Electrónico) via SII
- Libro de Ventas y Compras eletrônico
- IVA 19%
- Factoring integrado (mercado chileno é forte em factoring)

### Arquitetura de internacionalização

```
src/
├── i18n/
│   ├── pt-BR.js      # Português Brasil (atual)
│   ├── pt-PT.js      # Português Portugal
│   ├── es-AR.js      # Espanhol Argentina
│   ├── es-CO.js      # Espanhol Colômbia
│   ├── es-MX.js      # Espanhol México
│   └── es-CL.js      # Espanhol Chile
├── fiscal/
│   ├── sefaz.js       # Brasil NFC-e (existente)
│   ├── nacional.js    # Brasil NFS-e (existente)
│   ├── at-pt.js       # Portugal e-Fatura
│   ├── afip-ar.js     # Argentina WSFE
│   ├── dian-co.js     # Colômbia DIAN
│   ├── sat-mx.js      # México CFDI
│   └── sii-cl.js      # Chile DTE
├── contabil/
│   ├── regras.js      # Brasil (existente)
│   ├── regras-pt.js   # Portugal SNC/IRC
│   ├── regras-ar.js   # Argentina NIIF
│   └── ...
└── moeda/
    ├── brl.js         # Real (existente)
    ├── eur.js         # Euro
    ├── ars.js         # Peso argentino (+ indexação)
    ├── cop.js         # Peso colombiano
    ├── mxn.js         # Peso mexicano
    └── clp.js         # Peso chileno
```

**Princípio arquitetural:** Cada módulo fiscal é independente e implementa a mesma interface (`emite()`, `consulta()`, `cancela()`, `valida()`). O `servidor.js` seleciona o módulo correto baseado no `pais` da empresa. Isso permite adicionar países sem modificar o core.

---

## 5. Roadmap de Lançamento dos Novos Planos

### Fase 0 — Preparação (dezembro 2026)
- [ ] Implementar módulo de depreciação (`ativo-fixo.js`) — gap crítico da auditoria
- [ ] Criar ambiente `/demo` com dados realistas para 3 verticais (pet shop, oficina, distribuidora)
- [ ] Configurar garantia de 7 dias no Asaas (reembolso automático)
- [ ] Atualizar `planos.js` com estrutura de 5 degraus
- [ ] Migrar clientes existentes: Empresa+ CRM atual → novo CRM; oferecer upgrade para Gestão com 30 dias grátis

### Fase 1 — Lançamento Brasil (janeiro-fevereiro 2027)
- [ ] Lançar plano Empresa+ Gestão (R$ 399) com IA Copilot + previsão de caixa
- [ ] Lançar demo interativa no site
- [ ] Iniciar programa de contador parceiro (10 empresas grátis por escritório)
- [ ] Campanha de lançamento: "O primeiro ERP brasileiro que pensa junto com você"
- [ ] Meta: 50 empresas no plano Gestão nos primeiros 60 dias

### Fase 2 — Inteligência completa (março-abril 2027)
- [ ] Ship CRM preditivo (churn/LTV/coorte)
- [ ] Ship inteligência de fornecedores
- [ ] Ship otimização fiscal
- [ ] Ship conciliação OCR + Pix automático
- [ ] Ship benchmarking setorial (requer ≥50 empresas opt-in)
- [ ] Meta: 200 empresas no plano Gestão

### Fase 3 — Internacionalização (Q3 2027 - Q3 2028)
- [ ] Q3 2027: Portugal (e-Fatura + IVA + PT-PT)
- [ ] Q4 2027: Argentina (AFIP + multi-moeda + indexação)
- [ ] Q1 2028: Colômbia (DIAN + facturación electrónica)
- [ ] Q2 2028: México (CFDI 4.0 + SAT)
- [ ] Q3 2028: Chile (DTE + SII)

### Critérios de sucesso

| Métrica | 6 meses | 12 meses | 18 meses |
|---------|---------|----------|----------|
| Empresas ativas (Brasil) | 300 | 800 | 2.000 |
| Empresas no plano Gestão | 50 | 200 | 600 |
| Receita mensal recorrente | R$ 60k | R$ 180k | R$ 500k |
| Churn mensal | <5% | <4% | <3% |
| NPS | >40 | >50 | >60 |
| Contadores parceiros | 10 | 50 | 150 |
| Países ativos | 1 | 2 | 4 |
| Empresas internacionais | 0 | 30 | 200 |

---

## 6. Análise de Sensibilidade de Preço

### Cenário conservador vs otimista

| Variável | Conservador | Base | Otimista |
|----------|------------|------|----------|
| Conversão demo → pago | 3% | 5% | 8% |
| Upgrade Empresa+ → CRM/Gestão | 10%/ano | 15%/ano | 25%/ano |
| Churn mensal | 5% | 3,5% | 2% |
| Ticket médio | R$ 180 | R$ 220 | R$ 260 |
| Break-even (empresas ativas) | 350 | 200 | 120 |
| Tempo até break-even | 14 meses | 8 meses | 5 meses |

### Elasticidade de preço por plano

O plano Empresa+ a R$ 199 é o mais sensível a preço (concorre com Bling Titânio a R$ 96). Se a conversão ficar abaixo de 3%, considerar R$ 179 com redução de usuários para 5. O plano Gestão a R$ 399 é o menos sensível (não tem comparável direto); pode testar R$ 449 após validar valor percebido com os primeiros 100 clientes.

---

## 7. Riscos e Mitigações

| Risco | Probabilidade | Impacto | Mitigação |
|-------|--------------|---------|-----------|
| Bling reduz preço ou adiciona IA | Alta | Alto | Nossa vantagem é WhatsApp + gestão profunda; Bling teria que reescrever arquitetura |
| Conta Azul lança plano barato | Média | Alto | Focar em funcionalidades que eles não têm (PDV, CRM, WhatsApp) |
| Custo de IA escala além do previsto | Média | Médio | Parser de regras absorve 80%; limitar tool-use rounds; cache agressivo |
| Expansão internacional atrasa | Alta | Médio | Brasil é autossuficiente; internacional é growth, não sobrevivência |
| Benchmarking não atinge massa crítica | Média | Baixo | Começar com benchmark nacional por setor; regionalizar depois |
| Regulamentação fiscal muda (reforma tributária) | Certa | Alto | `contabil/regras.js` já tem parâmetros CBS/IBS; atualizar anualmente |

---

*Este plano foi elaborado com base na análise competitiva verificada (CONCORRENTES.md), auditoria completa do código-fonte, leitura de todos os módulos de infraestrutura, e conhecimento do mercado de ERPs para PMEs no Brasil e América do Sul. Todos os preços de concorrentes são da pesquisa de 05/10/2026 e devem ser reconferidos antes de qualquer decisão de preço.*