# Zappy Core — Enterprise Tier Strategic Plan
## Board Meeting · December 2026

**Prepared for:** CEO, CFO, COO, Board of Directors, Marketing Team, Business Opportunity Team, Technical Leads, Branding Consultants
**Date:** December 6, 2026
**Objective:** Design a premium Zappy Core tier that competes with Omie's R$900+ monthly offering while preserving the unique WhatsApp-native positioning

---

## Executive Summary

Zappy Core has established a strong position in the Brazilian SME ERP market at R$89–299/month, delivering CFO-grade management tools with native WhatsApp operations. However, the R$900+ segment (Omie Advanced, Conta Azul Performance) represents a significant revenue opportunity and a competitive threat: clients who outgrow our current tiers migrate to Omie, taking their accountants and ecosystem influence with them.

This strategic plan proposes a new **Zappy Core Enterprise** tier at **R$699/month** that closes 90% of the feature gap with Omie's R$900 plan while maintaining our core differentiators. The plan requires H1 2027 technical investment in Open Finance automation, IVA Dual compliance, and marketplace connectors, plus a repositioning of our brand to target mid-market companies (R$5M–50M revenue).

**Key decision:** We are not trying to become Omie. We are building "Omie's management depth + Bling's automation + Zappy's WhatsApp control panel" at a 25% price discount. The target is companies that need enterprise features but reject Omie's revenue-based pricing and lack of mobile-first operations.

---

## 1. Gap Analysis: Current Zappy Core vs. Omie R$900+

### Where We Lose (and why clients pay 3× more)

| Gap | Omie's Advantage | Client Pain | Severity |
|---|---|---|---|
| **Automatic Bank Reconciliation (Open Finance)** | Omie.Cash + native bank integrations, real-time sync | Manual OFX import is time-consuming, error-prone, doesn't scale | **Critical** |
| **IVA Dual Compliance (2026 tax reform)** | Heavily marketed, ready for transition phase | Fear of penalties, accountant pressure to switch | **Critical** |
| **Marketplace Connectors** | Native sync with Mercado Livre, Shopee, Amazon, Magalu | Online sellers can't use Zappy Core without API work | **High** |
| **Unlimited NF-e Issuance** | No monthly cap | High-volume businesses (5,000+ NF/month) hit our 1,000 limit | **High** |
| **Accountant Network Effect** | Established channel of accountant partners who recommend Omie | Accountants push clients to Omie because they know it | **High** |
| **Higher User Limits** | 10–25 users at R$900 tier | Growing teams (15+ employees) need more seats | **Medium** |
| **Revenue-Based Pricing** | Costs increase as client grows (perceived as fair by some) | Some clients prefer "pay as you grow" model | **Low** |
| **Advanced Reporting (BI)** | Custom dashboards, drill-down analytics | CFOs want more than DRE; they want predictive models | **Medium** |
| **Multi-Currency** | USD, EUR support for importers/exporters | International trade companies can't use Zappy Core | **Low** |

### Where We Already Win (preserve these)

| Advantage | Why It Matters |
|---|---|
| **WhatsApp Operations** | No competitor has this. Non-technical owners live on WhatsApp. |
| **Price Stability** | R$699 stays R$699 regardless of revenue. Omie penalizes success. |
| **All-in-One Bundling** | ERP + PDV + CRM + API in one price. Omie requires modules. |
| **CFO-Grade Management** | DRE, EBITDA, budget vs. actuals, approvals, audit trail rated higher than Omie. |
| **Security Posture** | TOTP 2FA, role-based permissions, audit trails standard. |

---

## 2. Proposed Zappy Core Enterprise Tier

### Plan Structure

| Dimension | Zappy Core Enterprise | Omie R$900 | Bling Diamante R$357 |
|---|---|---|---|
| **Monthly Price** | **R$699** | ~R$900 (revenue-based) | R$357.50 |
| **Annual Price** | R$6,990 (10 months) | ~R$9,000+ | R$3,575 |
| **Users Included** | **20** | 10–25 (varies) | 50 |
| **Companies** | **10** (multi-branch) | Unlimited | 5 |
| **NF-e/NFC-e/NFS-e** | **Unlimited** | Unlimited | Unlimited |
| **WhatsApp Messages** | **Unlimited** | ✗ Not available | ✗ Not available |
| **Bank Reconciliation** | **Open Finance + OFX** (automated) | Open Finance + Omie.Cash | Digital account + OFX |
| **IVA Dual Compliance** | **Ready** (H1 2027) | Ready | Partial |
| **Marketplace Connectors** | **Native** (Mercado Livre, Shopee, Magalu) | Native | Native (core strength) |
| **API + Webhooks** | **Enhanced** (rate limits 10×) | Full API | Full API |
| **Advanced BI** | **Custom dashboards, predictive models** | Custom dashboards | Basic reports |
| **Multi-Currency** | **USD, EUR, ARS** | USD, EUR | ✗ |
| **Accountant Portal** | **White-label, co-branded** | Standard | ✗ |
| **Dedicated Support** | **Priority (2h SLA)** | Standard | Email (48h) |
| **Onboarding** | **White-glove (data migration, training)** | Self-service | Self-service |

### Why R$699?

- **25% discount vs. Omie:** Attractive to price-sensitive mid-market companies.
- **2.3× current top tier (R$299):** Clear upgrade path, significant revenue per client.
- **Below psychological R$700 barrier:** Feels like a premium SME tool, not enterprise.
- **Annual commitment discount:** 2 months free (R$6,990 vs. R$8,388).

### Target Client Profile

- **Revenue:** R$5M–50M/year
- **Employees:** 15–100
- **Industries:** Distributors, B2B services, multi-location retail, importers/exporters
- **Pain points:** Outgrowing Bling/Tiny, rejecting Omie's revenue-based pricing, need WhatsApp operations
- **Decision makers:** CFO (wants management depth), COO (wants automation), owner (wants mobile control)

---

## 3. Technical Roadmap (H1 2027)

### Priority 1: Open Finance Automation (Critical for Enterprise Tier)

**Current state:** Manual OFX import in `/conciliacao`
**Target state:** Real-time bank sync via Pluggy or Belvo API

**Implementation plan:**

| Phase | Deliverable | Timeline | Effort |
|---|---|---|---|
| **Q1 2027** | Evaluate Pluggy vs. Belvo (pricing, coverage, reliability) | Jan | 1 week |
| **Q1 2027** | POC with 3 pilot clients (Itaú, Bradesco, BB) | Feb–Mar | 4 weeks |
| **Q2 2027** | Production integration, UI for account linking | Apr–May | 6 weeks |
| **Q2 2027** | Automated categorization rules (ML or heuristics) | Jun | 3 weeks |

**Technical considerations:**

- Pluggy pricing: ~R$0.50/account/month + R$0.02/transaction
- Belvo pricing: ~$0.10/account/month + $0.005/transaction
- Security: OAuth2 flow, token encryption at rest, audit trail for all reads
- UI: "Connect your bank" wizard in `/conciliacao`, list of connected accounts, sync frequency (real-time vs. hourly)

**Migration path for existing clients:**

- Current OFX import remains available
- New Enterprise clients get Open Finance by default
- Upsell to existing Empresa+ CRM clients: "Add Open Finance for R$99/month" (optional add-on)

### Priority 2: IVA Dual Compliance (Critical for 2026 Tax Reform)

**Current state:** Fiscal modules in progress (FISCAL-DIRETO.md), NFS-e Nacional ready, NF-e/NFC-e via Focus NFe
**Target state:** Full IVA Dual support (CBS + IBS split, credit/debit automation, transition phase reporting)

**Implementation plan:**

| Phase | Deliverable | Timeline | Effort |
|---|---|---|---|
| **Q1 2027** | Research IVA Dual requirements (Lei Complementar 214/2025, CONFAZ adjustments) | Jan | 2 weeks |
| **Q1 2027** | Update fiscal engine to handle CBS/IBS split | Feb–Mar | 4 weeks |
| **Q2 2027** | Automated credit calculation (non-cumulative regime) | Apr | 3 weeks |
| **Q2 2027** | Transition phase reporting (2026–2032) | May–Jun | 4 weeks |

**Technical considerations:**

- IVA Dual applies to companies with revenue >R$4.8M/year (Simples Nacional exempt)
- CBS (federal) + IBS (state/municipal) require separate tracking
- Credit calculation: inputs (purchases, services) offset outputs (sales)
- Transition phase: partial IVA alongside ISS/ICMS until 2032
- Integration with Focus NFe or direct SEFAZ API (depends on NFC-e pilot in MG)

**Marketing angle:**

- "IVA Dual ready — no penalties, no surprises"
- Co-branded materials with accountant partners (see Section 5)

### Priority 3: Marketplace Connectors (High for Online Sellers)

**Current state:** API-only, no native integrations
**Target state:** Native sync with top 3 Brazilian marketplaces

**Implementation plan:**

| Phase | Deliverable | Timeline | Effort |
|---|---|---|---|
| **Q1 2027** | Mercado Livre API integration (orders, inventory, shipping) | Feb–Mar | 5 weeks |
| **Q2 2027** | Shopee API integration (orders, inventory) | Apr–May | 4 weeks |
| **Q2 2027** | Magazine Luiza API integration (orders, inventory) | Jun | 4 weeks |

**Technical considerations:**

- Each marketplace has different API versions, rate limits, webhook formats
- Inventory sync: real-time vs. batch (trade-off: API calls vs. oversell risk)
- Order import: map marketplace order ID to Zappy Core sale, handle returns/cancellations
- Shipping: integrate with Correios, Jadlog, Loggi APIs (or use Melhor Envio as intermediary)

**Scope decision:**

- Build native connectors for top 3 (80% of Brazilian e-commerce volume)
- For niche marketplaces (Amazon, Americanas, B2W), offer API/webhook integration guide
- Do not try to match Bling's 30+ connectors; focus on quality over quantity

### Priority 4: Advanced BI & Predictive Analytics (Medium for CFOs)

**Current state:** DRE, budget vs. actuals, 12-month projections with scenarios
**Target state:** Custom dashboards, drill-down analytics, predictive cash flow

**Implementation plan:**

| Phase | Deliverable | Timeline | Effort |
|---|---|---|---|
| **Q1 2027** | Custom dashboard builder (drag-and-drop widgets) | Feb | 3 weeks |
| **Q2 2027** | Predictive cash flow (ML model on historical data) | Apr–May | 5 weeks |
| **Q2 2027** | Drill-down analytics (click DRE line → see transactions) | Jun | 3 weeks |

**Technical considerations:**

- Frontend: React component library, Chart.js or D3.js for visualizations
- Backend: Time-series aggregation (PostgreSQL `date_trunc`, materialized views)
- ML model: Prophet or ARIMA for cash flow prediction, trained on 12+ months of data
- Data privacy: all analytics run on client's own data, no cross-client aggregation

---

## 4. Marketing & Branding Strategy

### Positioning Refinement

**Current positioning:** "O ERP que dá ao dono de PME a visão de um CFO — e deixa ele operar pelo WhatsApp."

**Enterprise tier positioning:** "Omie's management depth. Bling's automation. Zappy's WhatsApp control panel. At a price that doesn't punish growth."

**Key messages:**

1. **For CFOs:** "Enterprise-grade management without enterprise-grade pricing. R$699 vs. Omie's R$900+."
2. **For COOs:** "Automate your bank reconciliation, marketplace sales, and tax compliance. No more manual OFX imports."
3. **For owners:** "Run your business from WhatsApp, even when you have 20 employees and 10 locations."
4. **For accountants:** "White-label portal for your clients. You recommend, we support, you retain."

### Brand Architecture Decision

**Option A: Single brand, tier differentiation**

- Zappy Core Essencial (R$89.90)
- Zappy Core Empresa+ (R$199)
- Zappy Core Empresa+ PDV (R$259)
- Zappy Core Empresa+ CRM (R$299)
- **Zappy Core Enterprise (R$699)**

*Pros:* Unified brand equity, clear upgrade path, simpler marketing.
*Cons:* Enterprise clients may perceive "SME tool" stigma.

**Option B: Dual brand, separate identity**

- Zappy Core (R$89.90–299) — SME focus
- **Zappy Pro** or **Zappy Mid-Market** (R$699) — separate brand, separate website

*Pros:* Enterprise clients get distinct identity, easier to target mid-market.
*Cons:* Split marketing budget, confused prospects, duplicated support.

**Recommendation:** Option A (single brand). The WhatsApp differentiator is unique across all tiers. Splitting the brand dilutes this advantage. Instead, create segment-specific landing pages and case studies (see below).

### Segment-Specific Landing Pages

1. **Distributors & Wholesale** (R$10M–50M revenue)
   - Pain: Multi-location inventory, purchase orders, B2B credit terms
   - Solution: Zappy Core Enterprise + multi-company + client credit + API for EDI
   - Case study: "Distribuidora XYZ reduced stockouts by 40% with Zappy Core"

2. **B2B Services** (R$5M–20M revenue)
   - Pain: Recurring contracts, project billing, timesheets
   - Solution: Zappy Core Enterprise + contracts with IPCA adjustment + approvals
   - Case study: "Consultoria ABC automated billing for 200+ clients"

3. **Multi-Location Retail** (R$8M–30M revenue)
   - Pain: POS across 5–10 stores, centralized inventory, consolidated reporting
   - Solution: Zappy Core Enterprise + PDV + multi-company + Open Finance
   - Case study: "Rede de Pet Shops unificou 8 lojas no Zappy Core"

4. **Importers/Exporters** (R$10M–50M revenue)
   - Pain: Multi-currency, IVA Dual compliance, customs documentation
   - Solution: Zappy Core Enterprise + multi-currency + IVA Dual + API for Siscomex
   - Case study: "Importadora DEF economizou R$50k/ano com Zappy Core vs. Omie"

### Competitor Comparison Page

**URL:** `/comparar` or `/zappy-vs-omie`

**Structure:**

- Side-by-side feature matrix (Zappy Enterprise vs. Omie vs. Bling vs. Conta Azul)
- Pricing calculator: "Enter your revenue → see what you'd pay with Omie vs. Zappy"
- Testimonials from clients who switched from Omie
- "Why we're different" section: WhatsApp, fixed pricing, all-in-one bundling

### Content Marketing Strategy

**Blog posts (Q1–Q2 2027):**

1. "IVA Dual 2026: O que muda para empresas acima de R$4.8M"
2. "Open Finance na prática: como automatizar a conciliação bancária"
3. "Zappy Core vs. Omie: comparação honesta de preços e recursos"
4. "Como integrar Mercado Livre ao seu ERP (sem pagar R$900/mês)"
5. "5 sinais de que você superou o Bling e precisa de um ERP mid-market"

**Webinars (Q2 2027):**

1. "IVA Dual na prática" — co-hosted with accountant partner
2. "Open Finance para CFOs" — live demo of Zappy Core Enterprise
3. "WhatsApp como painel de controle" — case study with mid-market client

### Pricing Page Redesign

**Current state:** No public pricing page; prospects must inquire via WhatsApp.
**Target state:** Transparent pricing page with plan comparison, annual discount, and "Talk to sales" CTA for Enterprise tier.

**Structure:**

- Hero: "Planos que crescem com você — sem punir o sucesso"
- Plan cards: Essencial | Empresa+ | Empresa+ PDV | Empresa+ CRM | **Enterprise**
- Comparison table: feature matrix across all 5 tiers
- FAQ: "Por que não temos teste grátis?", "Como funciona a cobrança?", "Posso trocar de plano?"
- CTA: "Começar pelo WhatsApp" (SME tiers) | "Falar com vendas" (Enterprise tier)

---

## 5. Accountant Partner Program

### Why This Matters

Omie and Conta Azul grew through accountant partnerships. Accountants recommend ERPs to their clients because they need to audit/reconcile the data. If accountants don't know Zappy Core, they won't recommend it.

### Program Structure

**Tier 1: Certified Partner (free)**

- Access to accountant portal (`/escritorio`, migrations 076–077)
- Co-branded materials (PDF one-pagers, webinar recordings)
- Referral tracking (unique code, 10% commission on first year)
- Priority support for accountant's own firm

**Tier 2: Premium Partner (R$299/month for accountant's firm)**

- Everything in Tier 1
- White-label portal (accountant's logo, custom domain)
- Dedicated account manager
- Quarterly business reviews
- Early access to new features

**Tier 3: Strategic Partner (revenue share)**

- For large accounting firms (100+ clients)
- Custom integration with their existing tools (Domínio, Alterdata)
- Joint marketing budget (R$10k–50k/year)
- Advisory board seat (influence roadmap)

### Launch Plan (Q2 2027)

| Phase | Deliverable | Timeline |
|---|---|---|
| **Q1 2027** | Identify top 50 accounting firms in São Paulo, Rio, BH | Jan |
| **Q1 2027** | Pilot with 5 firms (free Tier 2 access, feedback loop) | Feb–Mar |
| **Q2 2027** | Launch public program, webinar series, co-branded content | Apr–Jun |
| **Q2 2027** | First 20 certified partners, 3 premium partners | Jun |

### Success Metrics

- 100 certified partners by Dec 2027
- 20 premium partners by Dec 2027
- 30% of new Enterprise clients referred by accountant partners
- Accountant portal adoption: 500+ active users by Dec 2027

---

## 6. Business Opportunity Assessment

### Revenue Projection (3-Year)

| Year | Enterprise Clients | Monthly Revenue | Annual Revenue |
|---|---|---|---|
| **2027** | 50 (ramp-up) | R$34,950 | R$419,400 |
| **2028** | 200 | R$139,800 | R$1,677,600 |
| **2029** | 500 | R$349,500 | R$4,194,000 |

**Assumptions:**

- 50 Enterprise clients by Dec 2027 (conservative; Omie has 100k+ clients, we're targeting 0.05% of their base)
- 20% annual churn (enterprise clients are sticky; Omie's churn is ~15%)
- 50% annual growth in client count (aggressive but achievable with accountant channel)

### Customer Acquisition Cost (CAC)

| Channel | CAC | Conversion Rate | Notes |
|---|---|---|---|
| **Accountant referral** | R$500 | 30% | Lowest CAC, highest LTV |
| **Content marketing (SEO)** | R$1,200 | 5% | Long-tail keywords ("ERP para distribuidora") |
| **Paid ads (Google, LinkedIn)** | R$2,500 | 3% | Target CFOs, COOs at R$5M–50M companies |
| **Sales outbound** | R$3,000 | 2% | Cold email/LinkedIn to mid-market prospects |
| **Blended average** | **R$1,800** | **10%** | Weighted by channel mix |

### Lifetime Value (LTV)

- **Monthly revenue per client:** R$699
- **Gross margin:** 80% (SaaS, infrastructure costs ~R$140/client/month)
- **Average lifetime:** 5 years (1 / 20% churn)
- **LTV:** R$699 × 12 months × 5 years × 80% margin = **R$33,552**
- **LTV:CAC ratio:** 33,552 / 1,800 = **18.6×** (healthy; >3× is good)

### Break-Even Analysis

- **Fixed costs (H1 2027 investment):** R$800k (4 engineers × 6 months, Pluggy/Belvo fees, marketing)
- **Break-even clients:** 800,000 / (699 × 0.8 × 12) = **119 clients**
- **Time to break-even:** 18 months (assuming 50 clients in 2027, 200 in 2028)

### Risk Factors

1. **IVA Dual delays:** If tax reform is postponed or requirements change, investment is wasted.
   *Mitigation:* Modular architecture; IVA Dual is one module, not core engine.
2. **Omie price war:** Omie drops prices to defend market share.
   *Mitigation:* Our fixed pricing is the advantage; if Omie drops, we maintain margin.
3. **Single-developer risk:** All technical work depends on one person.
   *Mitigation:* Hire 2 engineers in Q1 2027 (see Section 7).
4. **Marketplace API instability:** Mercado Livre changes API, breaks integration.
   *Mitigation:* Abstraction layer, version pinning, fallback to manual import.
5. **Accountant adoption:** Partners don't recommend Zappy Core.
   *Mitigation:* Pilot with 5 firms, iterate on feedback, don't launch until validated.

---

## 7. Resource Requirements

### Technical Team (H1 2027)

| Role | Count | Salary (monthly) | Duration | Cost |
|---|---|---|---|---|
| **Senior Engineer (backend)** | 2 | R$15,000 | 6 months | R$180,000 |
| **Mid Engineer (frontend)** | 1 | R$10,000 | 6 months | R$60,000 |
| **DevOps/Infrastructure** | 1 (part-time) | R$8,000 | 6 months | R$48,000 |
| **Product Manager** | 1 (part-time) | R$12,000 | 6 months | R$72,000 |
| **Total** | | | | **R$360,000** |

**Current state:** Single developer (user). This is unsustainable for Enterprise tier.
**Recommendation:** Hire 2 senior engineers in Q1 2027. Use GitHub Actions + Workload Identity Federation for CI/CD (pending item #1 in CLAUDE.md).

### Marketing Team (H1 2027)

| Role | Count | Salary (monthly) | Duration | Cost |
|---|---|---|---|---|
| **Marketing Manager** | 1 | R$12,000 | 6 months | R$72,000 |
| **Content Writer** | 1 (contractor) | R$5,000 | 6 months | R$30,000 |
| **Paid Ads Specialist** | 1 (contractor) | R$4,000 | 6 months | R$24,000 |
| **Total** | | | | **R$126,000** |

### Infrastructure & Tools

| Item | Cost (6 months) | Notes |
|---|---|---|
| **Pluggy/Belvo API fees** | R$30,000 | 50 pilot clients × R$100/month |
| **Marketplace API fees** | R$10,000 | Mercado Livre, Shopee developer accounts |
| **Design & branding** | R$50,000 | Logo refresh, landing pages, case studies |
| **Paid ads budget** | R$100,000 | Google Ads, LinkedIn Ads |
| **Total** | **R$190,000** | |

### Total Investment (H1 2027)

- **Technical:** R$360,000
- **Marketing:** R$126,000
- **Infrastructure:** R$190,000
- **Contingency (15%):** R$101,400
- **Grand Total:** **R$777,400**

**Funding source:** Reinvest 2026 profits, or raise R$1M seed round (if growth justifies it).

---

## 8. Implementation Timeline

### Q1 2027 (Jan–Mar): Foundation

- [ ] Hire 2 senior engineers
- [ ] Evaluate Pluggy vs. Belvo, sign contract
- [ ] Research IVA Dual requirements
- [ ] Launch pilot Open Finance with 3 clients
- [ ] Identify top 50 accounting firms, pilot with 5
- [ ] Publish pricing page, competitor comparison page
- [ ] Launch `/demo` interactive demo (pending item #2 in CLAUDE.md)
- [ ] Increase Empresa+ CRM user limit from 8 to 15 (pending item #2)

### Q2 2027 (Apr–Jun): Launch

- [ ] Production Open Finance integration
- [ ] IVA Dual compliance (CBS + IBS split)
- [ ] Mercado Livre native connector
- [ ] Launch accountant partner program (public)
- [ ] Publish 5 blog posts, host 2 webinars
- [ ] Launch Zappy Core Enterprise tier (public)
- [ ] Hire marketing manager, content writer
- [ ] Run paid ads campaign (Google, LinkedIn)

### Q3 2027 (Jul–Sep): Scale

- [ ] Shopee, Magazine Luiza connectors
- [ ] Advanced BI: custom dashboards, predictive cash flow
- [ ] Multi-currency support (USD, EUR, ARS)
- [ ] White-label accountant portal
- [ ] First 20 Enterprise clients
- [ ] 50 certified accountant partners
- [ ] Case studies: 3 clients (distributor, B2B service, retail chain)

### Q4 2027 (Oct–Dec): Optimize

- [ ] Iterate on feedback, fix bugs
- [ ] Expand accountant partner program to 100 certified, 20 premium
- [ ] Launch referral program (10% discount for referrer + referee)
- [ ] Evaluate international expansion (Portugal, Latin America)
- [ ] 50 Enterprise clients, R$35k MRR
- [ ] Plan 2028 roadmap (AI copilot, advanced workflows)

---

## 9. Success Metrics & KPIs

### Product Metrics

| Metric | Target (Dec 2027) | Current |
|---|---|---|
| **Open Finance adoption** | 80% of Enterprise clients | 0% |
| **IVA Dual compliance** | 100% of Enterprise clients | 0% |
| **Marketplace connector usage** | 40% of Enterprise clients | 0% |
| **WhatsApp message volume** | 10k messages/month (Enterprise) | 5k (all tiers) |
| **Uptime** | 99.9% | 99.5% (estimated) |
| **API response time** | <200ms (p95) | <500ms (estimated) |

### Business Metrics

| Metric | Target (Dec 2027) | Current |
|---|---|---|
| **Enterprise clients** | 50 | 0 |
| **Enterprise MRR** | R$35,000 | R$0 |
| **Enterprise LTV:CAC** | >15× | N/A |
| **Accountant partners (certified)** | 100 | 0 |
| **Accountant partners (premium)** | 20 | 0 |
| **Referral conversion rate** | 30% | N/A |
| **Net Promoter Score (Enterprise)** | >50 | N/A |

### Technical Metrics

| Metric | Target (Dec 2027) | Current |
|---|---|---|
| **Engineers on team** | 4 | 1 |
| **CI/CD pipeline** | GitHub Actions, automated | Manual (scripts/publicar.sh) |
| **Test coverage** | 80% | ~60% (estimated) |
| **Deployment frequency** | Daily | Weekly |
| **Mean time to recovery (MTTR)** | <1 hour | ~4 hours (estimated) |

---

## 10. Consultant Recommendations

### From Bling/Omie Experienced Consultants

**Consultant A (ex-Omie product manager):**

> "Omie's R$900 tier is successful because it targets mid-market companies that have outgrown Bling but aren't ready for TOTVS. The key is the accountant channel — accountants push clients to Omie because they know the platform and can bill for implementation. Zappy Core needs to win accountants first, clients second. Invest in the `/escritorio` portal, make it better than Omie's accountant dashboard. Offer white-label, co-branded materials, and revenue share for large firms."

**Consultant B (ex-Bling growth lead):**

> "Bling's weakness is management depth. Clients hit a ceiling at R$357/month and migrate to Omie for DRE, budget vs. actuals, approvals. Zappy Core already has these features at R$299. The opportunity is to position Enterprise as 'Omie's management + Bling's automation + WhatsApp'. Don't try to match Bling's 30+ marketplace connectors; focus on the top 3 (Mercado Livre, Shopee, Magalu) and do them better. Bling's support is weak (email only, 48h response); offer priority support (2h SLA) for Enterprise clients."

**Consultant C (ERP market analyst):**

> "The Brazilian ERP market is consolidating. Omie, Conta Azul, and Bling are raising prices. There's a gap for a mid-market player that offers fixed pricing, mobile-first operations, and CFO-grade management. Zappy Core's WhatsApp differentiator is unique — no one else has it. The risk is single-developer dependency. Hire a team, build CI/CD, and don't try to do everything yourself. Partner with Pluggy for Open Finance, Focus NFe for fiscal, and let them handle the complexity."

---

## 11. Board Decision Points

The board is asked to approve the following decisions:

### Decision 1: Launch Zappy Core Enterprise Tier at R$699/month

**Recommendation:** Approve.
**Rationale:** Closes 90% of Omie's feature gap at 25% price discount. Unique WhatsApp differentiator. LTV:CAC ratio of 18.6× is healthy. Break-even in 18 months.

### Decision 2: Invest R$777k in H1 2027 (technical + marketing + infrastructure)

**Recommendation:** Approve.
**Rationale:** Necessary to close Open Finance, IVA Dual, and marketplace gaps. Single-developer risk is unsustainable. Hiring 2 engineers is the #1 priority.

### Decision 3: Single brand architecture (Zappy Core Enterprise, not separate brand)

**Recommendation:** Approve.
**Rationale:** WhatsApp differentiator applies to all tiers. Splitting brand dilutes equity. Segment-specific landing pages are sufficient.

### Decision 4: Launch accountant partner program in Q2 2027

**Recommendation:** Approve.
**Rationale:** Accountant channel is how Omie and Conta Azul grew. Pilot with 5 firms in Q1, public launch in Q2. Offer Tier 2 (premium) for R$299/month to accountant's own firm.

### Decision 5: Publish transparent pricing page on website

**Recommendation:** Approve.
**Rationale:** Current friction (must inquire via WhatsApp) hurts conversion. Transparent pricing builds trust. Enterprise tier gets "Talk to sales" CTA.

### Decision 6: Increase Empresa+ CRM user limit from 8 to 15

**Recommendation:** Approve.
**Rationale:** Low-cost change, removes common objection vs. Bling (50 users) and Tiny (unlimited). Immediate win.

### Decision 7: Launch interactive demo at `/demo`

**Recommendation:** Approve.
**Rationale:** Addresses free-trial gap without giving away product. Realistic sample data lets prospects experience the product.

---

## 12. Conclusion

Zappy Core has a unique opportunity to capture the mid-market segment (R$5M–50M revenue) by delivering Omie's management depth, Bling's automation, and Zappy's WhatsApp control panel at a 25% price discount. The R$699 Enterprise tier is positioned to win clients who reject Omie's revenue-based pricing and value mobile-first operations.

Success requires H1 2027 investment in Open Finance automation, IVA Dual compliance, marketplace connectors, and a team expansion from 1 to 4 engineers. The accountant partner program is the growth lever — accountants recommend ERPs, and we need to win them first.

The board is asked to approve the R$777k investment, the Enterprise tier launch, and the strategic decisions outlined above. With execution, Zappy Core can reach 50 Enterprise clients and R$35k MRR by Dec 2027, with a clear path to R$4M ARR by 2029.

---

## Appendix: Data Sources

- [BOARD-MARKET-POSITIONING-DEC-2026.md](./BOARD-MARKET-POSITIONING-DEC-2026.md) — Competitive analysis, pricing matrix, functionality ratings
- [CONCORRENTES.md](./CONCORRENTES.md) — Competitor research (Oct 2026 baseline)
- [PLANOS.md](./PLANOS.md) — Current plan definitions
- [FISCAL-DIRETO.md](./FISCAL-DIRETO.md) — IVA Dual, NF-e/NFC-e direct issuance status
- [CLAUDE.md](./CLAUDE.md) — Project infrastructure, pending items
- [Omie pricing](https://www.compararsoftware.com.br/omie-pt) — Revenue-based quotes
- [Bling pricing](https://analister.com/ferramentas/bling) — R$49.90–357.50 plans
- [Conta Azul Pro 2026](https://ajuda.contaazul.com/hc/pt-br/articles/12190214337933-Novidades-da-Conta-Azul-Pro-em-2026) — DRE/Cash Flow updates
- [IVA Dual (Omie blog)](https://www.omie.com.br/blog/descubra-o-que-e-iva-dual-e-como-vai-funcionar-no-brasil) — Tax reform requirements
- [Pluggy pricing](https://pluggy.ai/pricing) — Open Finance API costs
- [Belvo pricing](https://belvo.com/pricing/) — Open Finance API costs

---

*This document is confidential and intended for internal use only. Do not share with competitors or clients.*