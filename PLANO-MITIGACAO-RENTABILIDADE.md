# Plano de Mitigação de Riscos de Rentabilidade — Zappy Core

**Data:** 05/12/2026  
**Contexto:** Com 50 clientes e provedor Focus NFe, margens estão entre -8% e +5%. O custo por nota (R$ 43-98/cliente/mês) e suporte (R$ 8-60) consomem a receita antes de pagar marketing e crescimento.

---

## Fase 1: Estancar a Sangria (Próximos 30 dias)

### 1.1 Reajuste de Preços (Cenário B)
**Ação:** Atualizar `src/planos.js` e `admin_parametro` com novos preços:
- Start: R$ 59/mensal · R$ 49/anual (30 notas incluídas)
- Comércio: R$ 169/mensal · R$ 141/anual (800 NFC-e + 50 NF-e)
- Gestão: R$ 299/mensal · R$ 249/anual (2.000 NFC-e + 200 NF-e)
- Gestão + CRM: R$ 399/mensal · R$ 333/anual (3.000 NFC-e + 300 NF-e)

**Cobrança de excedente:** NFC-e R$ 0,12 · NF-e R$ 0,30 além da franquia.

**Impacto esperado:** Margem sobe para 20-30% mesmo com 50 clientes.

**Arquivos:** `src/planos.js`, `src/pagamento/asaas.js` (lógica de cobrança por nota extra), tabela `admin_parametro`.

### 1.2 Redução de Suporte Imediata
**Ação:** Implementar ajuda contextual dentro do sistema:
- Tooltips em campos críticos (cadastro de produto, emissão de nota)
- Vídeos curtos (2-3 min) por segmento (MEI, varejo, serviço)
- FAQ expansível em cada tela (`src/html.js` → componentes de ajuda)

**Meta:** Reduzir tempo médio de suporte de 30-70 min para 15-40 min/cliente/mês.

**Impacto:** Cada 10 min economizados = R$ 6,25 de margem pura por cliente.

### 1.3 Implantação Guiada
**Ação:** Criar wizard de primeiros passos por segmento:
1. Escolha do ramo (loja, serviço, distribuidora)
2. Importação de produtos (planilha ou nota fiscal)
3. Configuração de caixa e operador
4. Emissão da primeira nota de teste

**Arquivos:** Novo módulo `src/implantacao.js` + rotas em `src/servidor.js`.

---

## Fase 2: Independência do Provedor (60-90 dias)

### 2.1 Piloto NFC-e Direta em MG
**Pré-requisitos:**
- Empresa piloto (cliente real, certificado A1)
- CSC de homologação SEFAZ-MG
- Responsável técnico cadastrado (`RESP_TEC_*` no `admin_parametro`)

**Ação:** Completar `src/fiscal/sefaz.js` para MG:
- Assinatura com certificado A1 (via `node-forge`)
- Webservices de autorização, consulta, cancelamento
- Contingência offline (agente local assina, sincroniza depois)
- DANFE NFC-e com QR Code v2 (`src/fiscal/danfce.js`)

**Testes:** `testes/sefaz-mg.test.mjs` (homologação) → produção com piloto.

**Arquivos:** `src/fiscal/sefaz.js`, `src/fiscal/danfce.js`, migração 085 (se necessário).

### 2.2 NFS-e Nacional Direta
**Ação:** Expandir `src/fiscal/nacional.js` para municípios no padrão nacional:
- Integração com API NFS-e Nacional (já existe código parcial)
- Validação de schema XML
- Emissão, cancelamento, substituição

**Foco inicial:** Capitais e grandes municípios (SP, RJ, BH, POA, Recife).

**Impacto:** Elimina custo de R$ 0,14/nota para NFS-e nesses municípios.

### 2.3 Focus como Contingência
**Ação:** Manter Focus NFe apenas para:
- Municípios fora do padrão nacional (NFS-e)
- Fallback quando SEFAZ direta estiver fora do ar
- Clientes que não querem certificado A1 próprio

**Configuração:** Flag `FISCAL_DIRETO=1` no `.env.local` para habilitar emissão direta.

---

## Fase 3: Escala e Otimização (3-6 meses)

### 3.1 Expansão para Outras UFs
**Ação:** Homologar NFC-e direta em SP, RJ, RS, PR, SC (80% do varejo brasileiro).

**Processo por UF:**
1. Obter CSC de homologação
2. Ajustar webservices (cada UF tem URL própria)
3. Testar com empresa piloto local
4. Documentar em `FISCAL-DIRETO.md`

**Meta:** 5 UFs até junho/2026.

### 3.2 Otimização de Custos de IA
**Ação:** Reduzir custo por interação com cliente:
- Cache de respostas frequentes (WhatsApp bot)
- Modelo mais barato para áudio (Groq já é R$ 0,001 — manter)
- Leitura de foto/PDF: testar modelo menor (Haiku vs Sonnet)
- Rate limiting por cliente (evitar abuso)

**Meta:** Reduzir custo médio de R$ 0,19 para R$ 0,12 por leitura de documento.

### 3.3 Monitoramento de Unit Economics
**Ação:** Dashboard interno com métricas por cliente:
- Receita mensal vs custo (notas, suporte, IA, pagamento)
- Margem de contribuição individual
- Alertas para clientes com margem < 15%

**Arquivos:** Novo módulo `src/admin/metricas.js` + rota `/admin/rentabilidade`.

---

## Fase 4: Sustentabilidade (Contínuo)

### 4.1 Meta de Clientes
- **100 clientes:** Break-even garantido com preços do Cenário B
- **300 clientes:** Margem de 30-40% (viável para marketing pago)
- **1.000 clientes:** Margem de 45-55% (escala saudável)

### 4.2 Revisão Trimestral
A cada 3 meses, rodar `scratchpad/simula.mjs` com dados reais:
- Custo médio por nota (Focus vs direta)
- Tempo médio de suporte
- Churn por plano
- CAC (custo de aquisição de cliente)

### 4.3 Decisões Futuras
- **Marketplace (ML/Shopee):** Reavaliar em 2027, após 300 clientes
- **Plano de R$ 49,90:** Só se custo de suporte cair para < 10 min/mês
- **Mercado Pago:** Cotar se taxas forem 1% menores que Asaas

---

## Resumo de Impacto

| Fase | Prazo | Margem Esperada | Clientes Mínimos |
|------|-------|-----------------|------------------|
| Atual (Focus + preços baixos) | Hoje | -8% a +5% | 50 |
| Fase 1 (preços + suporte) | 30 dias | 20-30% | 50 |
| Fase 2 (fiscal direta MG) | 90 dias | 35-45% | 100 |
| Fase 3 (5 UFs + otimização) | 6 meses | 45-55% | 300 |

**Conclusão:** O projeto é viável, mas exige execução rápida das fases 1 e 2. Ficar parado no cenário atual (50 clientes + Focus + preços baixos) é insustentável além de 6 meses.

---

## Próximos Passos Imediatos (Esta Semana)

1. ✅ **Aprovar novos preços** (Cenário B) com o usuário
2. 📝 **Atualizar `src/planos.js`** e `admin_parametro`
3. 📝 **Implementar cobrança de nota excedente** em `src/pagamento/asaas.js`
4. 📝 **Criar wizard de implantação** (`src/implantacao.js`)
5. 📝 **Contatar empresa piloto** para NFC-e direta em MG
6. 📝 **Agendar revisão** em 30 dias para medir progresso

---

**Responsável:** Claude (execução técnica) + Ademar (decisões de produto e aprovação)  
**Revisão:** Mensal, com dados reais de custo e receita