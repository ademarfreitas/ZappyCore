# Zappy Core — Plano de Implementação de Inteligência

**Data:** 27 de novembro de 2026
**Base:** Auditoria completa + leitura de todos os módulos de infraestrutura
**Objetivo:** Transformar o Zappy Core de ERP/CRM/PDV em plataforma inteligente para PMEs brasileiras

---

## Visão Geral da Arquitetura Atual

Antes de propor mudanças, é essencial entender o que já existe. O Zappy Core tem três camadas de inteligência operacional:

1. **Camada de Regras (zero custo):** `perguntas.js`, `perguntas-gestao.js`, `perguntas-catalogo.js` — parser regex que classifica ~75 tipos de pergunta e executa SQL fixa. Responde "quanto vendi?", "quem deve?", "qual produto mais vende?" sem IA.
2. **Camada de Copiloto (custo baixo):** `copiloto.js` — gera revisão mensal por regra; Haiku reescreve em tom conversacional quando `COPILOTO_IA=1`. Números nunca vêm da IA.
3. **Camada de Analista (custo alto):** `analista/analista.js` — Sonnet com tool-use (40+ ferramentas read-only), verificação de números contra outputs de ferramentas, limite mensal por plano. Responde perguntas abertas que exigem raciocínio.

A infraestrutura de dados já cobre: DRE gerencial com EBITDA (`resultado.js`, `gerencial.js`), projeção 12 meses (`projecao12.js`), cenário what-if 13 semanas (`cenario.js`), conciliação bancária com scoring (`conciliacao-regras.js`), CRM com segmentação por ritmo (`crm/metricas.js`), compras com three-way matching (`compras/tres-vias.js`), fiscal direto NFC-e 27 UFs (`fiscal/sefaz.js`), regras fiscais completas (`contabil/regras.js`), e double-entry mapping (`contabil/mapa.js`).

Os 8 módulos abaixo extendem essa base sem reescrevê-la.

---

## 1. AI Copilot Avançado (WhatsApp + Web)

### O que é
Extensão do analista existente para cobrir casos que o parser de regras não entende, com memória de conversa, proatividade (alertas push via WhatsApp), e integração com todas as ações do sistema (não só leitura).

### Por que agora
O analista atual responde perguntas mas não age. O dono pergunta "posso dar desconto pro João?" e recebe análise, mas precisa ir em outro lugar para aplicar. O copilot avançado fecha o loop: pergunta → resposta → ação → confirmação, tudo no WhatsApp.

### Módulos afetados
- `src/analista/analista.js` — estender com ferramentas de escrita (aprovadas pelo dono)
- `src/analista/ferramentas.js` — adicionar ~15 ferramentas de ação (criar cobrança, ajustar preço, enviar campanha, aprovar desconto)
- `src/conversa.js` — adicionar estado de "copilot ativo" que mantém contexto entre mensagens
- `src/agentes.js` — unificar propostas diárias com respostas do copilot (mesmo formato de aprovação)
- Nova migração: tabela `copilot_memoria` (casa_id, chave, valor, criado_em)

### Design técnico

**Memória de curto prazo:** Últimas 10 trocas já são passadas ao analista (`historico`). Estender para 20 trocas com resumo automático (Haiku resume trocas antigas em 200 chars).

**Memória de longo prazo:** Tabela `copilot_memoria` armazena preferências aprendidas ("dono prefere relatório em tabela", "fornecedor X sempre paga em 30 dias", "margem mínima aceitável é 25%"). Consultada antes de cada chamada ao analista via system prompt.

**Ferramentas de ação:** Cada ferramenta de escrita requer confirmação explícita. Fluxo:
1. Analista propõe ação: "Posso criar uma cobrança de R$ 450 para Maria com vencimento em 15/12?"
2. Dono responde "sim" ou ajusta parâmetros
3. Ferramenta executa dentro de transação
4. Confirmação: "Cobrança criada. Mandei o link de pagamento pra Maria."

**Segurança:** Ferramentas de escrita filtradas por perfil (só dono/gerente). Cada execução auditada via `audita()`. Limite diário de ações automáticas (configurável).

**Proatividade:** Agendamento diário (via `agente_proposta`) que analisa padrões e sugere ações sem pergunta: "Notei que 3 clientes fiéis não compram há 40 dias. Quer que eu mande mensagem de reconquista?"

### Custo estimado
- Memória/resumo: Haiku (~R$ 0,002/resumo)
- Ações: Sonnet tool-use (~R$ 0,03/interação com ação)
- Proatividade: 1 chamada/dia por empresa ativa (~R$ 0,03/dia)
- Impacto no plano: incluir no Empresa+ CRM (R$ 299); limite de 30 interações/mês no Empresa+ (R$ 199)

### Dependências
Nenhuma nova dependência externa. Usa Anthropic SDK já instalado.

### Riscos e mitigação
- **Alucinação em ações:** Mitigado pela confirmação obrigatória + auditoria + verificação de números
- **Custo descontrolado:** Limite mensal por plano + alerta de uso em 80%
- **Privacidade:** Memória armazenada no banco do cliente, nunca enviada para treinamento

### Testes necessários
- Teste unitário: cada ferramenta de ação isolada (mock DB)
- Teste de integração: fluxo completo pergunta → ação → confirmação
- Teste de segurança: perfil sem permissão não vê ferramentas de escrita
- Teste de custo: simular 100 interações e verificar token count

---

## 2. Previsão de Fluxo de Caixa Probabilística

### O que é
Combina a projeção estratégica de 12 meses (`projecao12.js`) com a projeção tática de 13 semanas (`analise.js`/`cenario.js`) em um motor único que mostra probabilidade de saldo negativo, considerando sazonalidade, inadimplência histórica, e termos de pagamento reais.

### Por que agora
PMEs brasileiras morrem por fluxo de caixa, não por falta de lucro. As duas projeções atuais são desconectadas: `projecao12.js` usa regime de competência e ignora timing de recebimentos/pagamentos; `cenario.js` é limitado a 13 semanas e não considera sazonalidade. O dono precisa de uma visão unificada que diga "há 70% de chance de ficar negativo em março se não cobrar aqueles 3 inadimplentes".

### Módulos afetados
- Novo arquivo: `src/previsao-caixa.js`
- `src/projecao12.js` — exportar `drivers()` e `projeta()` como funções puras reutilizáveis
- `src/analise.js` — exportar `projecaoDeCaixa()` como função pura
- `src/consultas.js` — adicionar `historicoDeRecebimentos(casaId, meses)` e `historicoDePagamentos(casaId, meses)`
- Nova migração: tabela `previsao_cache` (casa_id, gerado_em, horizonte_semanas, json_resultado)
- `src/html-gestao2.js` — adicionar visualização de previsão probabilística

### Design técnico

**Modelo probabilístico:** Monte Carlo simplificado com 100 simulações. Para cada semana futura:
1. Receita esperada = média móvel 8 semanas × fator sazonal (de `projecao12.drivers`)
2. Variância da receita = desvio padrão das últimas 12 semanas
3. Recebimentos = receita × taxa de recebimento no prazo (histórico real por forma de pagamento)
4. Pagamentos = contas a pagar com data + estimativa de novas despesas (média móvel)
5. Saldo = saldo anterior + recebimentos - pagamentos

**Distribuição de probabilidade:** Das 100 simulações, calcular percentis P10, P25, P50, P75, P90 para cada semana. Exibir como faixa no gráfico.

**Alertas automáticos:** Quando P25 < 0 em qualquer semana nas próximas 8, gerar alerta: "Risco de caixa negativo na semana de [data]. Principais fatores: [top 3]." Enviar via WhatsApp se `COPILOTO_IA=1`.

**Integração com cenário:** Permitir que o what-if do `cenario.js` alimente a previsão probabilística ("e se eu contratar alguém por R$ 3.000?" roda 100 simulações com a despesa adicional).

**Cache:** Recalcular a cada 6 horas ou quando houver mudança significativa (>10% nos AR/AP). Armazenar em `previsao_cache`.

### Dados necessários (já disponíveis)
- `movimento` — histórico de entradas/saídas
- `venda` + `venda_pagamento` — termos de pagamento reais
- `extrato_bancario` — timing real de recebimentos
- `categoria.grupo_gerencial` — classificação para projeção
- `projecao12.drivers` — fatores sazonais

### Custo estimado
- Cálculo: zero (SQL + JS puro)
- Alertas WhatsApp: incluso no quota do bot
- Cache: ~2KB por empresa, TTL 6h

### Riscos e mitigação
- **Precisão com poucos dados:** Empresas com <3 meses recebem aviso "previsão baseada em poucos dados" e fallback para projeção determinística
- **Overfitting sazonal:** Fator sazonal clampado entre 0,4 e 2,5 (já feito em `projecao12.js`)
- **Performance:** 100 simulações × 52 semanas = 5.200 iterações; <50ms em Node

### Testes necessários
- Teste unitário: `previsao-caixa.js` com dados sintéticos (receita constante, crescente, sazonal)
- Teste de precisão: backtest contra últimos 6 meses de empresas sandbox
- Teste de performance: benchmark com 24 meses de dados
- Teste de alerta: verificar gatilho correto quando P25 < 0

---

## 3. Conciliação Inteligente (OCR + Pix Automático)

### O que é
Duas extensões ao sistema de conciliação existente: (a) OCR de comprovantes/receipts via foto no WhatsApp, extraindo valor, data, estabelecimento e categorizando automaticamente; (b) matching automático de notificações Pix contra contas a receber, usando webhook do banco ou parsing de notificação WhatsApp.

### Por que agora
O sistema de conciliação atual (`conciliacao.js` + `conciliacao-regras.js`) é sólido mas depende de importação manual de OFX/CSV. PMEs brasileiras recebem Pix constantemente e tiram fotos de recibos — automatizar esses dois fluxos elimina horas de trabalho semanal. O scoring de confiança (0-100) já existe e pode ser estendido.

### Módulos afetados
- Novo arquivo: `src/conciliacao-ocr.js`
- Novo arquivo: `src/conciliacao-pix.js`
- `src/conciliacao-regras.js` — adicionar tipo de match 'pix_automatico' com score 95
- `src/agentes.js` — adicionar proposta diária de "conciliar Pix pendentes"
- `src/servidor.js` — rota POST `/conciliar/foto` para upload de imagem
- Nova migração: tabela `pix_notificacao` (casa_id, txid, valor, pagador, recebido_em, movimento_id, situacao)

### Design técnico — OCR

**Fluxo:**
1. Dono envia foto de recibo/comprovante no WhatsApp
2. `servidor.js` detecta tipo de mídia `image/*` e chama `conciliacao-ocr.js`
3. Módulo envia imagem para Claude Vision (Haiku ou Sonnet) com prompt estruturado:
   ```
   Extraia deste comprovante brasileiro:
   - valor_total (R$)
   - data (DD/MM/YYYY)
   - estabelecimento (nome)
   - cnpj (se visível)
   - itens (lista de {descricao, quantidade, valor_unitario})
   - forma_pagamento
   Retorne JSON. Se não conseguir ler algum campo, retorne null.
   ```
4. Resultado validado contra schema Zod
5. Busca candidato em `movimento` com mesmo valor ±R$0,50 e data ±2 dias
6. Se score >= 90: auto-concilia e confirma via WhatsApp
7. Se score < 90: apresenta sugestão ao dono para aprovação

**Modelo:** Haiku Vision para recibos simples (~R$ 0,005/foto); Sonnet Vision para documentos complexos (~R$ 0,02/foto). Escolha automática baseada no tamanho da imagem e complexidade estimada.

**Quota:** Incluída no limite de fotos do `uso_ia` (já rastreado).

### Design técnico — Pix Automático

**Opção A (webhook do banco):** Se o banco do cliente suporta webhook Pix (Neon, Inter, Nubank PJ), configurar endpoint `/webhook/pix/:casaId` que recebe notificação e cria entrada em `pix_notificacao`. Matching automático contra `movimento` tipo='entrada' pendente com mesmo valor.

**Opção B (parsing de notificação WhatsApp):** Muitos bancos enviam notificação Pix via WhatsApp. Estender o parser de `conversa.js` para detectar padrão "Pix recebido de [nome] R$ [valor]" e criar entrada em `pix_notificacao`. Menos confiável mas funciona sem integração bancária.

**Matching:** Score 95 para match exato (valor + pagador CPF/CNPJ). Score 85 para match por valor + data. Apresentar ao dono se < 90.

**Idempotência:** TXID do Pix como chave única. Notificação duplicada ignorada.

### Custo estimado
- OCR: R$ 0,005-0,02/foto (dentro da quota existente)
- Pix webhook: zero (endpoint HTTP)
- Pix parsing: zero (regex local)

### Riscos e mitigação
- **OCR impreciso:** Sempre apresentar resultado ao dono para confirmação quando score < 90; nunca auto-categorizar despesas > R$ 500 sem aprovação
- **Pix duplicado:** TXID como chave única + tabela dedicada
- **Privacidade de imagens:** Imagens processadas e descartadas; apenas metadados extraídos persistidos
- **Dependência de modelo externo:** Fallback para conciliação manual se API falhar

### Testes necessários
- Teste unitário: parser de notificação Pix com 20 variações de formato
- Teste de OCR: conjunto de 50 fotos de recibos reais (anonymized) com ground truth
- Teste de idempotência: mesma notificação Pix enviada 3x resulta em 1 entrada
- Teste de integração: fluxo completo foto → OCR → match → conciliação

---

## 4. Inteligência de Clientes (CRM Preditivo)

### O que é
Extensão do CRM existente (`crm/metricas.js`) com: (a) score de churn preditivo baseado em desvio de ritmo de compra; (b) cálculo de Lifetime Value (LTV) por cliente e segmento; (c) automação de re-engajamento via WhatsApp com mensagem personalizada; (d) análise de coorte mensal.

### Por que agora
O CRM já tem segmentação por ritmo (`perdido`, `sumindo`, `fiel`, `ativo`, `novo`, `nunca`) e recomendações colaborativas (`sugestoesPara`). Mas é reativo: identifica o cliente como "perdido" depois que ele já sumiu. Com predição, o sistema alerta "Maria tem 80% de chance de churn nas próximas 2 semanas" antes dela parar de comprar, permitindo ação preventiva.

### Módulos afetados
- Novo arquivo: `src/crm/predicao.js`
- `src/crm/metricas.js` — exportar `mede()` e `classifica()` como funções puras reutilizáveis; adicionar `ltvDoCliente(casaId, clienteId)` e `analiseDeCoorte(casaId, meses)`
- `src/crm/acoes.js` — integrar score de churn na priorização diária
- `src/crm/campanhas.js` — adicionar tipo de campanha 'reengajamento_automatico'
- Nova migração: tabela `cliente_score` (casa_id, cliente_id, score_churn, ltv, calculado_em)
- `src/html-crm.js` — adicionar visualização de scores e coortes

### Design técnico

**Score de Churn (0-100, maior = mais risco):**
```
score = w1 × desvio_ritmo + w2 × dias_sem_compra + w3 × tendencia_valor + w4 × reducao_frequencia

onde:
  desvio_ritmo = min(100, (dias_desde_ultima / ritmo_medio) × 30)
  dias_sem_compra = min(100, dias_desde_ultima × 1.5)
  tendencia_valor = max(0, 100 - (valor_ultimas_3 / valor_3_anteriores) × 100)
  reducao_frequencia = max(0, 100 - (compras_ultimos_90d / compras_90d_anteriores) × 100)

pesos: w1=0.35, w2=0.30, w3=0.20, w4=0.15
```

**Calibração inicial:** Pesos ajustáveis por empresa após 3 meses de dados. Backtest contra churn real dos últimos 6 meses para otimizar pesos.

**Lifetime Value:**
```
LTV = ticket_medio × compras_por_ano × vida_media_anos × margem_media

vida_media_anos = 1 / taxa_de_churn_mensal (por segmento)
```

**Análise de Coorte:** Agrupar clientes por mês de primeira compra. Acompanhar retenção nos meses subsequentes. Visualizar como matriz de calor.

**Automação de Re-engajamento:**
1. Score de churn > 70 E cliente tem telefone válido E aceitou ofertas
2. Gerar mensagem personalizada via template + dados do perfil de compra
3. Criar proposta em `agente_proposta` tipo 'reengajamento'
4. Dono aprova → envio via WhatsApp
5. Rastrear retorno em 7 dias (já feito em `campanhas.js`)

### Dados necessários (já disponíveis)
- `venda` — histórico de compras por cliente
- `cliente` — dados cadastrais, etiquetas, origem
- `crm/metricas.js` — ritmo, segmento, perfil de compra
- `campanha_envio` — histórico de envios e retornos
- `vale` (cashback) — comportamento de fidelidade

### Custo estimado
- Cálculo de scores: zero (SQL + JS puro, batch diário)
- Mensagens de re-engajamento: dentro da quota do WhatsApp
- LTV/coorte: zero (agregação SQL)

### Riscos e mitigação
- **Falso positivo:** Score é sugestão, não ação automática. Dono sempre aprova
- **LGPD:** Re-engajamento só para clientes com `ofertas_aceite_em IS NOT NULL` e `descadastrado_em IS NULL`
- **Dados insuficientes:** Score não calculado para clientes com <3 compras; marcado como "novo"

### Testes necessários
- Teste unitário: fórmula de score com casos conhecidos (cliente fiel, sumindo, perdido)
- Teste de backtest: score predito vs churn real nos últimos 6 meses (sandbox)
- Teste de LGPD: cliente sem aceite de ofertas não entra na fila de re-engajamento
- Teste de coorte: verificar agrupamento correto por mês de primeira compra

---

## 5. Inteligência de Preços de Fornecedores

### O que é
Módulo que rastreia histórico de preços de compra por produto/fornecedor, detecta aumentos anômalos, compara preços entre fornecedores do mesmo produto, e sugere troca de fornecedor quando economia é significativa.

### Por que agora
A infraestrutura de compras já captura `custo_nota`, `custo_pedido`, e `divergencia` por item em `nota_compra_item` (`compras/entrada.js`). O three-way matching (`tres-vias.js`) já detecta divergências. Mas ninguém agrega esses dados ao longo do tempo para responder "o fornecedor X aumentou 23% esse mês" ou "você paga 15% mais caro que o mercado pelo produto Y".

### Módulos afetados
- Novo arquivo: `src/compras/inteligencia.js`
- `src/compras/entrada.js` — após importação de nota, chamar `atualizaHistoricoPreco(c, casaId, notaId)`
- `src/reposicao.js` — integrar comparação de preços nas sugestões de reposição
- Nova migração: tabela `produto_preco_historico` (casa_id, produto_id, fornecedor_id, custo_unitario, imposto_incluso, data_nota, nota_compra_id)
- `src/html-compras.js` — adicionar dashboard de inteligência de preços

### Design técnico

**Histórico de preços:** Após cada importação de NF-e, extrair custo líquido por item (valor - desconto + rateio de frete/seguro/despesas, conforme `nota-xml.js`) e inserir em `produto_preco_historico`. Incluir flag `imposto_incluso` para normalizar comparação entre fornecedores de regimes diferentes.

**Detecção de anomalias:** Para cada produto/fornecedor, calcular média móvel 6 meses e desvio padrão. Se último preço > média + 2σ, alertar. Fórmula:
```
anomalia = (preco_atual - media_6m) / desvio_padrao_6m
alerta_se anomalia > 2.0
```

**Comparação entre fornecedores:** Para produtos comprados de 2+ fornecedores nos últimos 6 meses, comparar custo médio líquido. Sugerir troca se diferença > 10% e fornecedor alternativo tem lead time aceitável.

**Integração com reposição:** Em `reposicao.js:sugere()`, ao agrupar por fornecedor, mostrar preço médio histórico e tendência. Se fornecedor principal teve aumento > 15%, destacar alternativa mais barata.

**Dashboard:** Gráfico de tendência de preço por produto top-20. Tabela de maiores aumentos no mês. Ranking de fornecedores por confiabilidade (% de entregas sem divergência).

### Dados necessários (já disponíveis)
- `nota_compra_item` — custo, quantidade, impostos por item/nota
- `produto_fornecedor` — vínculo produto-fornecedor com código e fator de conversão
- `fornecedor` — dados cadastrais
- `estoque_lote` — lotes de entrada com custo real
- `tres-vias.js` — divergências já detectadas

### Custo estimado
- Cálculo: zero (SQL + JS puro)
- Dashboard: zero (renderização server-side)
- Armazenamento: ~50 bytes/registro; empresa com 500 produtos × 10 fornecedores × 12 meses = ~300KB/ano

### Riscos e mitigação
- **Normalização de impostos:** Fornecedores Simples vs Lucro Presumido têm custos brutos diferentes. Flag `imposto_incluso` + tooltip explicativo
- **Produtos similares com nomes diferentes:** Usar `produto_fornecedor.codigo` como chave de comparação quando disponível; fallback para nome normalizado
- **Volume mínimo:** Comparação só válida com 3+ compras nos últimos 6 meses

### Testes necessários
- Teste unitário: detecção de anomalia com série temporal sintética (preço estável, aumento gradual, spike)
- Teste de comparação: 2 fornecedores com preços diferentes, verificar sugestão correta
- Teste de integração: importação de nota → atualização de histórico → alerta
- Teste de edge case: produto comprado 1x não gera alerta

---

## 6. Motor de Otimização Fiscal

### O que é
Engine que simula cenários fiscais para recomendar o regime tributário ótimo (Simples Nacional vs Lucro Presumido vs MEI), estima DAS antes do vencimento, identifica oportunidades de ICMS-ST, e planeja transição para IBS/CBS da reforma tributária.

### Por que agora
`contabil/regras.js` já tem todas as fórmulas: alíquotas efetivas do Simples por anexo/faixa, limites MEI, IRPF 2026, presunção do Lucro Presumido, e até parâmetros da reforma (CBS 0,9%, IBS 0,1%). `contabil/apuracao.js` já faz fechamento mensal completo. Falta o motor de simulação que responde "se eu mudar para Lucro Presumido, quanto economizo?" e "quando devo sair do MEI?".

### Módulos afetados
- Novo arquivo: `src/contabil/otimizacao.js`
- `src/contabil/regras.js` — exportar todas as funções de cálculo como puras (já são)
- `src/contabil/apuracao.js` — exportar `somaReceitas()` e `despesasDoPeriodo()` como reutilizáveis
- Nova migração: tabela `simulacao_fiscal` (casa_id, tipo, parametros_json, resultado_json, criado_em)
- `src/html-contador.js` — adicionar seção de simulação fiscal

### Design técnico

**Simulador de Regime Tributário:**
```javascript
simulaRegime(casaId, regime, periodo) → {
  imposto_mensal: number,
  imposto_anual: number,
  aliquota_efetiva: number,
  detalhe: { iss, icms, pis, cofins, cpp, irpj, csll },
  comparacao: { simples: X, presumido: Y, diferenca: Z }
}
```

Para cada regime, calcular imposto sobre a receita real dos últimos 12 meses (ou projetada). Comparar lado a lado.

**Estimativa de DAS:** Usar `simplesDoMes()` de `apuracao.js` com dados parciais do mês corrente. Mostrar "Seu DAS estimado para este mês é R$ X,XX (vence em DD/MM)". Atualizar diariamente.

**Oportunidades ICMS-ST:** Para empresas de comércio, verificar se produtos vendidos têm substituição tributária no estado. Se sim, calcular impacto no custo e sugerir ajuste de preço. Dados de CST/CSOSN já estão em `fiscal/sefaz.js`.

**Planejamento Reforma Tributária:** Usar `proximaOpcaoIbsCbs(hoje)` de `regras.js` para mostrar janela de opção. Simular impacto da CBS (0,9%) + IBS (0,1%) sobre a receita atual. Alertar 90 dias antes da janela de opção.

**Timing de Compras/Investimentos:** Se empresa está perto do teto do Simples, alertar "Você atingirá o sublimite em X meses. Considere antecipar compras dedutíveis." Usar `situacaoMei()` e `TETO_SIMPLES` de `regras.js`.

### Dados necessários (já disponíveis)
- `movimento` + `categoria` — receita e despesas por natureza
- `venda` + `venda_item` — receitas por tipo (revenda/industria/serviço)
- `contabil/regras.js` — todas as fórmulas fiscais
- `contabil/apuracao.js` — fechamento mensal
- `fiscal/sefaz.js` — CST/CSOSN, endpoints SEFAZ

### Custo estimado
- Simulação: zero (JS puro + SQL)
- DAS estimado: zero (reusa `simplesDoMes`)
- Armazenamento: ~1KB/simulação; manter últimas 12 por empresa

### Riscos e mitigação
- **Legislação muda:** Fórmulas em `regras.js` já são versionadas e referenciam fontes legais. Atualizar anualmente.
- **Complexidade de ICMS-ST:** Começar com MG (piloto NFC-e direta); expandir por UF conforme homologação
- **Responsabilidade:** Deixar claro que é simulação, não consultoria tributária. Disclaimer em toda tela.

### Testes necessários
- Teste unitário: cada regime com receita conhecida, verificar imposto calculado bate com tabela oficial
- Teste de comparação: empresa com R$ 300k/ano receita serviço → Simples Anexo III vs Lucro Presumido
- Teste de MEI: limite anual, parcela isenta, DAS fixo
- Teste de reforma: janela de opção CBS/IBS com data correta

---

## 7. Módulo de Depreciação de Ativos Fixos

### O que é
Registro de ativos fixos (veículos, máquinas, equipamentos, móveis, software) com depreciação linear conforme CPC 27 / PME, geração automática de lançamento mensal de despesa de depreciação, e relatório de valor contábil para balanço patrimonial.

### Por que agora
A auditoria identificou que a ausência de depreciação é o gap contábil mais crítico. Empresas com ativos significativos lançam a despesa integralmente no mês da compra, distorcendo o DRE. Além disso, o valor dos ativos não aparece em nenhum relatório, impedindo análise de asset-backed lending.

### Módulos afetados
- Novo arquivo: `src/ativo-fixo.js`
- `src/contabil/mapa.js` — adicionar contas de ativo fixo e depreciação acumulada ao plano referencial
- `src/resultado.js` — adicionar grupo_gerencial 'depreciacao' abaixo de EBITDA
- Nova migração: tabelas `ativo_fixo` e `ativo_fixo_depreciacao`
- `src/html-contador.js` — adicionar seção de ativos fixos
- `src/html-gestao2.js` — adicionar resumo de ativos no painel gerencial

### Design técnico

**Tabelas:**
```sql
CREATE TABLE ativo_fixo (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id UUID NOT NULL REFERENCES casa(id),
  nome TEXT NOT NULL,
  conta_contabil TEXT,           -- ex: '1.2.3.01 Veículos'
  valor_aquisicao NUMERIC(15,2) NOT NULL,
  data_aquisicao DATE NOT NULL,
  vida_util_meses INT NOT NULL,  -- ex: 60 para veículos
  valor_residual NUMERIC(15,2) DEFAULT 0,
  metodo TEXT DEFAULT 'linear',  -- futuro: 'degressivo'
  centro_custo_id UUID REFERENCES centro_custo(id),
  ativo BOOLEAN DEFAULT true,
  baixado_em TIMESTAMP,
  motivo_baixa TEXT,
  criado_em TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE ativo_fixo_depreciacao (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ativo_id UUID NOT NULL REFERENCES ativo_fixo(id),
  mes TEXT NOT NULL,             -- 'YYYY-MM'
  valor NUMERIC(15,2) NOT NULL,
  movimento_id UUID REFERENCES movimento(id),
  UNIQUE(ativo_id, mes)
);
```

**Cálculo de Depreciação Linear:**
```
depreciacao_mensal = (valor_aquisicao - valor_residual) / vida_util_meses
```

**Vidas úteis padrão (CPC PME):**
- Veículos: 60 meses (5 anos)
- Máquinas e equipamentos: 120 meses (10 anos)
- Móveis e utensílios: 120 meses (10 anos)
- Equipamentos de informática: 60 meses (5 anos)
- Software: 36 meses (3 anos)
- Benfeitorias em imóvel alugado: menor entre vida útil e prazo do contrato

**Lançamento mensal automático:** No primeiro dia útil de cada mês, gerar movimento de despesa categoria 'depreciacao' para cada ativo ativo. Valor = `depreciacao_mensal`. Vincular ao centro de custo do ativo. Idempotente (UNIQUE constraint previne duplicação).

**Relatórios:**
- **Balanço de ativos:** Valor bruto - depreciação acumulada = valor contábil, por conta contábil
- **Despesa mensal:** Total de depreciação do mês, por centro de custo
- **Ativos a depreciar:** Lista com data de aquisição, vida útil restante, valor contábil atual

**Integração com DRE:** Adicionar linha "Depreciação e Amortização" entre Despesas Fixas e EBITDA no `resultado.js`. Não afeta EBITDA (depreciação já está excluída do EBITDA por definição). Aparece como despesa operacional abaixo do EBITDA.

### Dados necessários
- Entrada manual pelo dono/contador (sem fonte automática inicial)
- Futuro: importação de NF-e de ativo fixo via `compras/entrada.js` com flag `tipo='ativo'`

### Custo estimado
- Cálculo: zero (SQL + JS puro)
- Lançamento mensal: batch job, <100ms para 500 ativos
- Armazenamento: ~200 bytes/ativo + ~50 bytes/mês/depreciação

### Riscos e mitigação
- **Vida útil incorreta:** Oferecer sugestões padrão por categoria; contador pode ajustar
- **Baixa de ativo:** Implementar baixa parcial e total com ganho/perda de capital
- **Integração contábil:** Mapeamento automático para contas do plano referencial (`mapa.js`)

### Testes necessários
- Teste unitário: depreciação linear com valores conhecidos (R$ 60.000 / 60 meses = R$ 1.000/mês)
- Teste de idempotência: rodar batch 2x no mesmo mês não duplica lançamento
- Teste de DRE: verificar que depreciação aparece na linha correta e não afeta EBITDA
- Teste de baixa: ativo baixado no mês 30 de 60 → depreciação acumulada = 50%, ganho/perda calculado corretamente

---

## 8. Benchmarking Anonimizado

### O que é
Comparação anonimizada de KPIs entre empresas do mesmo setor e região, mostrando "seu ticket médio é 15% abaixo da média do setor pet shop na sua região". Cria efeito de rede que retém clientes e atrai novos.

### Por que agora
Com 500+ empresas ativas, há massa crítica para benchmarks significativos. O chart of accounts padronizado (`contabil/mapa.js`) permite comparação apples-to-apples. A integração com escritórios contábeis (`contabil/escritorio.js`) fornece acesso a múltiplas empresas. Nenhum concorrente brasileiro oferece isso para PMEs.

### Módulos afetados
- Novo arquivo: `src/benchmark.js`
- Nova migração: tabelas `benchmark_setor`, `benchmark_kpi_mensal`, `benchmark_config`
- `src/contabil/mapa.js` — usar plano referencial padronizado como base de comparação
- `src/html-gestao2.js` — adicionar seção de benchmarking no painel
- `src/admin.js` — painel admin para gerenciar setores e validar dados

### Design técnico

**Setores:** Classificação CNAE simplificada em ~30 setores relevantes para PMEs:
pet_shop, restaurante, bar, salon, oficina, clinica, loja_roupas, loja_calcados, material_construcao, farmacia, supermercado, distribuidora, servicos_ti, consultoria, escola, academia, lavanderia, grafica, papelaria, floricultura, etc.

Classificação automática pelo `negocio_tipo` do cadastro + tags manuais pelo admin.

**KPIs anonimizados (mensais):**
- Ticket médio
- Margem bruta %
- Margem líquida %
- Despesa fixa / receita %
- Inadimplência %
- Giro de estoque (dias)
- Receita por funcionário
- Crescimento MoM %

**Agregação:** Batch mensal (dia 5) calcula KPIs de cada empresa opt-in, anonimiza, e agrega por setor+estado. Mínimo de 10 empresas por setor+estado para publicar benchmark (evita identificação).

**Visualização:** Para cada KPI, mostrar:
- Seu valor
- Mediana do setor
- Percentil da empresa (top 25%, mediano, bottom 25%)
- Tendência do setor (últimos 6 meses)

**Opt-in/opt-out:** Empresa escolhe participar em Configurações. Dados agregados nunca revelam identidade. Termo de uso específico para benchmarking.

**Privacidade:**
- Dados agregados em nível setor+estado, nunca individual
- Mínimo de 10 empresas por bucket
- Valores extremos winsorizados (P1-P99) para evitar identificação por outlier
- Hash irreversível do casa_id para agregar sem expor identidade
- Opt-out a qualquer momento; dados removidos no próximo batch

### Dados necessários (já disponíveis)
- `movimento` + `categoria` — receita, despesas, margem
- `venda` — ticket médio, volume
- `produto` — estoque, giro
- `funcionario` — headcount
- `casa` — estado, setor
- `contabil/mapa.js` — chart of accounts padronizado

### Custo estimado
- Batch mensal: zero (SQL agregação, <5s para 10k empresas)
- Dashboard: zero (renderização server-side)
- Armazenamento: ~100 bytes/empresa/mês/setor

### Riscos e mitigação
- **Identificação indireta:** Winsorização + mínimo de 10 empresas + hash irreversível
- **Dados inconsistentes:** Validação básica antes de agregar (margem > 100% ou < -100% excluída)
- **Massa crítica insuficiente:** Mostrar "dados insuficientes para seu setor/região" e sugerir setor nacional
- **LGPD:** Opt-in explícito + termo específico + direito de exclusão

### Testes necessários
- Teste de privacidade: verificar que bucket com <10 empresas não publica dados
- Teste de winsorização: outlier extremo não distorce mediana
- Teste de agregação: KPIs calculados corretamente para dataset sintético
- Teste de opt-out: empresa que sai tem dados removidos no próximo batch

---

## Roadmap de Implementação

### Fase 1 — Fundação (meses 1-2)
| # | Módulo | Esforço | Prioridade |
|---|--------|---------|------------|
| 7 | Depreciação de Ativos Fixos | 2 semanas | Crítica (gap contábil) |
| 2 | Previsão de Fluxo de Caixa | 3 semanas | Alta (dor #1 das PMEs) |
| 5 | Inteligência de Fornecedores | 2 semanas | Alta (ROI imediato) |

### Fase 2 — Inteligência (meses 3-4)
| # | Módulo | Esforço | Prioridade |
|---|--------|---------|------------|
| 4 | CRM Preditivo | 3 semanas | Alta (diferencial competitivo) |
| 6 | Otimização Fiscal | 3 semanas | Alta (atrai contadores) |
| 3 | Conciliação Inteligente | 3 semanas | Média (conveniência) |

### Fase 3 — Ecossistema (meses 5-6)
| # | Módulo | Esforço | Prioridade |
|---|--------|---------|------------|
| 1 | AI Copilot Avançado | 4 semanas | Alta (diferencial único) |
| 8 | Benchmarking | 3 semanas | Estratégica (efeito de rede) |

### Critérios de sucesso por fase
- **Fase 1:** Depreciação funcionando em produção; previsão de caixa com backtest <15% MAPE; inteligência de fornecedores detectando ≥80% dos aumentos >20%
- **Fase 2:** Churn prediction com precisão >70% (backtest); simulação fiscal batendo com contador em 95% dos casos; OCR com acurácia >85% em recibos brasileiros
- **Fase 3:** Copilot executando ações com 0 incidentes de segurança; benchmark com ≥50 empresas opt-in em ≥5 setores

### Novas tabelas (resumo)
1. `copilot_memoria` — preferências aprendidas
2. `previsao_cache` — cache de previsões
3. `pix_notificacao` — notificações Pix recebidas
4. `cliente_score` — scores de churn e LTV
5. `produto_preco_historico` — histórico de preços de compra
6. `simulacao_fiscal` — simulações salvas
7. `ativo_fixo` — registro de ativos
8. `ativo_fixo_depreciacao` — lançamentos mensais
9. `benchmark_setor` — classificação setorial
10. `benchmark_kpi_mensal` — KPIs anonimizados agregados

### Impacto nos planos
- **Essencial (R$ 89,90):** Sem mudança. Regras + perguntas básicas.
- **Empresa+ (R$ 199):** Previsão de caixa, inteligência de fornecedores, depreciação básica.
- **Empresa+ PDV (R$ 259):** Mesmo que Empresa+ + PDV.
- **Empresa+ CRM (R$ 299):** Tudo acima + CRM preditivo + copilot avançado (30 interações/mês) + conciliação OCR (20 fotos/mês).
- **Novo: Empresa+ Gestão (R$ TBD):** Tudo acima + otimização fiscal + benchmarking + copilot ilimitado + OCR ilimitado.

---

*Este plano foi elaborado com base na leitura completa de todos os módulos de infraestrutura do Zappy Core. Cada módulo proposto reutiliza funções existentes e segue os padrões arquiteturais já estabelecidos (ESM, CSP com nonce, HTML server-rendered, SQL parameterizado, auditoria via `audita()`).*