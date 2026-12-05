# Plano de Otimização de Agentes ECC para ZappyCore

**Data:** 05/12/2026  
**Contexto:** Maximizar o valor dos agentes ECC existentes (Explore, Plan, general-purpose, claude-code-guide) no desenvolvimento do ZappyCore, sem adicionar ferramentas novas como Ruflo.

---

## Visão Executiva

Os agentes do ECC já são "superdotados" para o contexto do ZappyCore. O problema não é falta de ferramentas, mas subutilização das existentes. Este plano propõe três pilares de otimização:

1. **Automação de workflows repetitivos** (reduzir tempo de tarefas manuais em 60%)
2. **Aprimoramento de qualidade de código** (aumentar cobertura de testes e reduzir bugs em produção)
3. **Aceleração de decisões estratégicas** (validar hipóteses de produto mais rápido)

---

## Pilar 1: Automação de Workflows Repetitivos

### 1.1 Pipeline de Revisão de Código Automatizada

**Problema atual:** Revisões de código são feitas manualmente, consumindo 2-3 horas por feature.

**Solução:** Criar um agente especializado que roda automaticamente em cada PR:
- Analisa mudanças em `src/` usando o agente **Explore** para mapear impacto
- Gera relatório de riscos (segurança, performance, breaking changes)
- Sugere testes específicos baseados no código alterado
- Valida conformidade com `CLAUDE.md` (regras de edição, migrações, etc.)

**Implementação:**
```bash
# Script: scripts/revisao-automatica.sh
# Usa agente Plan para gerar plano de revisão
# Usa agente Explore para analisar código
# Output: relatório em .claude/reviews/PR-<numero>.md
```

**Métrica de sucesso:** Reduzir tempo de revisão de 2-3h para 30min, mantendo qualidade.

### 1.2 Geração Automática de Testes E2E

**Problema atual:** O script `teste-e2e-safari.mjs` foi criado manualmente e precisa de ajustes constantes.

**Solução:** Criar agente que:
- Lê a documentação de features (`PLANOS.md`, `PDV.md`, `FISCAL.md`)
- Gera cenários de teste automatizados baseados em user stories
- Valida os testes no sandbox antes de produção
- Atualiza o catálogo de produtos/serviços automaticamente do banco

**Implementação:**
```javascript
// scripts/gerador-testes-e2e.mjs
// Input: lista de features em PROPOSTA-ESTRATEGICA-2026-10.md
// Output: teste-e2e-<feature>.mjs com cenários realistas
```

**Métrica de sucesso:** Cobertura de 80% das features críticas com testes E2E em 90 dias.

### 1.3 Deploy Assistido por Agentes

**Problema atual:** O processo de publicação (`scripts/publicar.sh`) é manual e propenso a erros.

**Solução:** Pipeline de deploy com validação multi-agente:
1. **Agente técnico:** Verifica sintaxe, dependências, migrações pendentes
2. **Agente de segurança:** Confirma que `.env.local.save` não será commitado
3. **Agente de testes:** Roda `npm run teste` e `npm run teste:banco`
4. **Agente de aprovação:** Gera resumo executivo para aprovação humana

**Implementação:**
```bash
# scripts/deploy-assistido.sh
# Step 1: Validação técnica (agente Plan)
# Step 2: Check de segurança (agente Explore)
# Step 3: Testes automatizados
# Step 4: Relatório de aprovação (agente general-purpose)
# Step 5: Deploy no Cloud Run (após OK humano)
```

**Métrica de sucesso:** Zero deploys com bugs críticos em produção nos próximos 6 meses.

---

## Pilar 2: Aprimoramento de Qualidade de Código

### 2.1 Auditoria Contínua de Segurança

**Problema atual:** Auditorias são pontuais (como a de 2026-10-05), não contínuas.

**Solução:** Agente de segurança que roda semanalmente:
- Scans de secrets no código (`grep -r "API_KEY" src/`)
- Validação de CSP headers em todas as rotas
- Check de SQL injection em queries dinâmicas
- Verificação de permissões (`donoOuEntrar`, `permissaoDaRota`)

**Implementação:**
```bash
# scripts/auditoria-semanal.sh
# Roda toda segunda-feira às 6h
# Output: .claude/security/YYYY-MM-DD.md
# Alertas críticos via Slack/email
```

**Métrica de sucesso:** Zero vulnerabilidades críticas descobertas em produção.

### 2.2 Refatoração Guiada por Agentes

**Problema atual:** `src/servidor.js` tem 4.538 linhas — é um monólito difícil de manter.

**Solução:** Plano de refatoração em 4 fases usando agente Plan:
1. **Fase 1 (30 dias):** Extrair rotas de `/empresa/*` para `src/empresa/rotas.js`
2. **Fase 2 (60 dias):** Extrair rotas de `/pdv/*` para `src/pdv/rotas.js`
3. **Fase 3 (90 dias):** Extrair rotas de `/fiscal/*` para `src/fiscal/rotas.js`
4. **Fase 4 (120 dias):** Extrair rotas de `/crm/*` para `src/crm/rotas.js`

**Implementação:**
```javascript
// Para cada fase:
// 1. Agente Plan gera plano de extração
// 2. Agente Explore mapeia dependências
// 3. Agente general-purpose implementa mudanças
// 4. Agente técnico valida testes
// 5. Deploy incremental com rollback automático
```

**Métrica de sucesso:** Reduzir `servidor.js` para <1.000 linhas até Q2/2027.

### 2.3 Cobertura de Testes Inteligente

**Problema atual:** 127 arquivos de teste, mas cobertura desconhecida.

**Solução:** Agente que:
- Roda `npm run teste` com coverage (`--coverage`)
- Identifica módulos com cobertura <70%
- Gera testes específicos para código não coberto
- Prioriza testes baseado em risco (módulos fiscais, pagamento, login)

**Implementação:**
```bash
# scripts/coverage-inteligente.sh
# Step 1: Rodar testes com coverage
# Step 2: Agente Plan analisa gaps
# Step 3: Agente general-purpose gera testes
# Step 4: Validar cobertura >70% em todos os módulos críticos
```

**Métrica de sucesso:** Cobertura >70% em `src/fiscal/`, `src/pagamento/`, `src/acesso.js` até Q1/2027.

---

## Pilar 3: Aceleração de Decisões Estratégicas

### 3.1 Validação de Hipóteses de Produto

**Problema atual:** Decisões de produto (como preços, features) são baseadas em intuição, não dados.

**Solução:** Framework de validação rápida usando agentes:
1. **Hipótese:** "Aumentar preço do plano Comércio para R$ 169 aumentará receita sem churn significativo"
2. **Agente Explore:** Coleta dados de clientes atuais (quantos pagam R$ 125, perfil de uso)
3. **Agente Plan:** Desenha experimento (A/B test com 10% dos clientes por 30 dias)
4. **Agente general-purpose:** Implementa tracking e dashboard de métricas
5. **Agente técnico:** Valida integridade dos dados

**Implementação:**
```markdown
# Template: .claude/experiments/<hipotese>.md
## Hipótese
## Métricas de sucesso
## Plano de experimento
## Resultados (após 30 dias)
## Decisão final
```

**Métrica de sucesso:** 3 experimentos validados por trimestre, com decisões baseadas em dados.

### 3.2 Análise Competitiva Automatizada

**Problema atual:** `CONCORRENTES.md` é atualizado manualmente, fica desatualizado.

**Solução:** Agente que:
- Scraping mensal de preços/features de Bling, Tiny, Conta Azul, Omie
- Compara com ZappyCore (features, preços, diferenciais)
- Gera relatório de gaps e oportunidades
- Sugere ajustes de posicionamento/preço

**Implementação:**
```javascript
// scripts/analise-competitiva.mjs
// Input: lista de competidores em CONCORRENTES.md
// Output: .claude/competitive/YYYY-MM.md
// Alertas para mudanças significativas (novo feature, mudança de preço)
```

**Métrica de sucesso:** Relatório competitivo atualizado mensalmente, sem esforço manual.

### 3.3 Previsão de Churn e Retenção

**Problema atual:** Não há sistema de early warning para clientes em risco de churn.

**Solução:** Agente de análise preditiva que:
- Monitora métricas de engajamento (login frequency, vendas por mês, suporte tickets)
- Identifica padrões de churn (ex: <5 vendas/mês por 3 meses consecutivos)
- Gera alertas para equipe de Customer Success
- Sugere ações de retenção (desconto, treinamento, feature específica)

**Implementação:**
```sql
-- Query: identificar clientes em risco
SELECT casa_id, COUNT(vendas) as vendas_ultimos_90_dias,
       MAX(vendas.created_at) as ultima_venda
FROM vendas
WHERE created_at > NOW() - INTERVAL '90 days'
GROUP BY casa_id
HAVING COUNT(vendas) < 5 OR MAX(vendas.created_at) < NOW() - INTERVAL '30 days';
```

**Métrica de sucesso:** Reduzir churn de 15% para <8% em 6 meses.

---

## Roadmap de Implementação (90 dias)

### Mês 1: Fundação (01/12/2026 - 31/12/2026)

**Semana 1-2:** Pipeline de revisão de código automatizada
- [ ] Criar `scripts/revisao-automatica.sh`
- [ ] Integrar com GitHub Actions (quando CI estiver pronto)
- [ ] Validar em 5 PRs reais

**Semana 3-4:** Auditoria contínua de segurança
- [ ] Criar `scripts/auditoria-semanal.sh`
- [ ] Configurar alertas via Slack/email
- [ ] Rodar primeira auditoria e corrigir achados

**Entregáveis:**
- Revisão de código 60% mais rápida
- Zero vulnerabilidades críticas em produção

### Mês 2: Qualidade (01/01/2027 - 31/01/2027)

**Semana 5-6:** Refatoração Fase 1 (extrair rotas de `/empresa/*`)
- [ ] Agente Plan gera plano de extração
- [ ] Implementar `src/empresa/rotas.js`
- [ ] Validar testes e deploy incremental

**Semana 7-8:** Cobertura de testes inteligente
- [ ] Rodar coverage em todos os módulos
- [ ] Gerar testes para gaps críticos (fiscal, pagamento)
- [ ] Validar cobertura >70%

**Entregáveis:**
- `servidor.js` reduzido em 1.000 linhas
- Cobertura >70% em módulos críticos

### Mês 3: Estratégia (01/02/2027 - 28/02/2027)

**Semana 9-10:** Framework de validação de hipóteses
- [ ] Criar template `.claude/experiments/`
- [ ] Rodar primeiro experimento (preço plano Comércio)
- [ ] Coletar dados e gerar relatório

**Semana 11-12:** Análise competitiva automatizada
- [ ] Criar `scripts/analise-competitiva.mjs`
- [ ] Rodar primeira análise e comparar com `CONCORRENTES.md`
- [ ] Ajustar posicionamento baseado em insights

**Entregáveis:**
- 1 experimento validado com decisão baseada em dados
- Relatório competitivo atualizado

---

## Métricas de Sucesso (KPIs)

### Eficiência
- **Tempo de revisão de código:** 2-3h → 30min (redução de 80%)
- **Tempo de deploy:** 1h → 15min (redução de 75%)
- **Cobertura de testes:** desconhecida → >70% em módulos críticos

### Qualidade
- **Bugs críticos em produção:** 5/mês → 0/mês
- **Vulnerabilidades de segurança:** 3/trimestre → 0/trimestre
- **Churn de clientes:** 15% → <8%

### Estratégia
- **Experimentos validados:** 0 → 3/trimestre
- **Decisões baseadas em dados:** 20% → 80%
- **Relatórios competitivos:** manual → automatizado mensal

---

## Próximos Passos Imediatos (Esta Semana)

1. ✅ **Aprovar plano** com o usuário
2. 📝 **Criar `scripts/revisao-automatica.sh`** usando agente Plan
3. 📝 **Configurar auditoria semanal** de segurança
4. 📝 **Definir primeiro experimento** de validação de hipótese (preço plano Comércio)
5. 📝 **Agendar revisão** em 30 dias para medir progresso

---

## Conclusão

Os agentes do ECC já são suficientes para transformar o desenvolvimento do ZappyCore. O plano foca em três pilares:

1. **Automação** de workflows repetitivos (revisão, testes, deploy)
2. **Qualidade** de código (segurança, refatoração, cobertura)
3. **Estratégia** de produto (validação de hipóteses, análise competitiva, churn)

A implementação em 90 dias vai reduzir tempo manual em 60%, aumentar qualidade e acelerar decisões estratégicas — tudo sem adicionar ferramentas novas como Ruflo.

**Responsável:** Claude (execução técnica) + Ademar (decisões de produto e aprovação)  
**Revisão:** Mensal, com métricas reais de eficiência, qualidade e estratégia