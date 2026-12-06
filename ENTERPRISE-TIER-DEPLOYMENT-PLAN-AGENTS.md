# Zappy Core Enterprise Tier — Full Deployment Plan
## Multi-Agent Team Execution Strategy
**Date:** December 6, 2026
**Prepared for:** All Teams (Technical, Design, Marketing, QA, Project Management)

---

## Executive Deployment Overview

This document details the complete execution plan for launching Zappy Core Enterprise tier (R$699/month) using a multi-agent team structure. Each board decision point is broken down into specific tasks with assigned agent roles, technical specifications, and success metrics.

**Total Investment:** R$777,400 (H1 2027)
**Target Launch:** Q2 2027 (April–June)
**Team Composition:** 4 Engineers, 1 Product Manager, 1 Marketing Manager, 1 UI/UX Designer, 1 QA Lead, 1 Scrum Master

---

## Agent Role Definitions

| Role | Count | Responsibilities | Skills Required |
|---|---|---|---|
| **Senior Backend Engineer** | 2 | Open Finance integration, IVA Dual compliance, API architecture, database optimization | Node.js ESM, PostgreSQL, REST APIs, OAuth2, security |
| **Mid Frontend Engineer** | 1 | Dashboard builder, UI components, responsive design | HTML/CSS/JS, React or vanilla JS, Chart.js/D3.js |
| **DevOps Engineer** (part-time) | 1 | CI/CD pipeline, GitHub Actions, Cloud Run deployment, monitoring | GitHub Actions, gcloud, Docker, monitoring tools |
| **Product Manager** (part-time) | 1 | Feature prioritization, stakeholder communication, roadmap | ERP domain knowledge, Agile, stakeholder management |
| **Marketing Manager** | 1 | Pricing page, competitor content, accountant partner program | B2B SaaS marketing, SEO, content strategy |
| **UI/UX Designer** (contractor) | 1 | Landing pages, dashboard mockups, brand refresh | Figma, user research, conversion optimization |
| **QA Lead** (contractor) | 1 | Test automation, E2E testing, performance testing | Playwright/Cypress, PostgreSQL testing, load testing |
| **Scrum Master** (part-time) | 1 | Sprint planning, blocker removal, team coordination | Agile/Scrum, facilitation, conflict resolution |
| **Content Writer** (contractor) | 1 | Blog posts, case studies, partner materials | B2B writing, SEO, technical documentation |
| **Paid Ads Specialist** (contractor) | 1 | Google Ads, LinkedIn Ads, conversion tracking | PPC, analytics, A/B testing |

---

## Decision 1: Launch Zappy Core Enterprise at R$699/month

### Rationale
Closes 90% of Omie's gap at 25% discount. LTV:CAC 18.6×. Break-even in 18 months.

### Implementation Tasks

#### Phase 1: Plan Definition & Database Schema (Weeks 1–2)
**Agent:** Senior Backend Engineer #1
**Scrum Master:** Facilitates sprint planning

**Tasks:**
1. Define `plano = 'enterprise'` in `src/planos.js` with resources: `open_finance, iva_dual, marketplace_ml, marketplace_shopee, marketplace_magalu, multi_currency, accountant_portal, priority_support, unlimited_nf, unlimited_whatsapp`
2. Create migration `086_enterprise_tier.sql`:
   - Add `plano` enum value 'enterprise'
   - Add `limite_usuarios` column to `plano_config` (default 20 for enterprise)
   - Add `limite_empresas` column (default 10 for enterprise)
   - Add `nf_mensal` column (NULL = unlimited for enterprise)
3. Update `src/planos.js` pricing table: `enterprise: { preco: 699, anual: 6990 }`
4. Update `src/perfis.js` to allow 20 users max for enterprise tier
5. Test: `npm run teste:banco -- --desde 086_enterprise_tier.test.mjs`

**Success Criteria:**
- Migration 086 applies without error
- `npm run teste` passes
- Enterprise plan appears in `/assinatura` with correct pricing

#### Phase 2: Billing Integration with Asaas (Weeks 3–4)
**Agent:** Senior Backend Engineer #2
**QA Lead:** Validates payment flows

**Tasks:**
1. Update `src/pagamento/asaas.js` to handle R$699 monthly and R$6,990 annual billing
2. Add enterprise-specific webhook handling in `aplicaCobranca`:
   ```javascript
   if (plano === 'enterprise') {
     await habilitaOpenFinance(casa_id);
     await habilitaMarketplace(casa_id);
     await enviaEmailBoasVindasEnterprise(contato);
   }
   ```
3. Create email template `enterprise-boas-vindas.html` with white-glove onboarding offer
4. Test sandbox payment flow: `npm run sandbox` → create enterprise subscription → verify webhook
5. Update `ASSINATURA.md` documentation

**Success Criteria:**
- Enterprise subscription creates successfully in Asaas sandbox
- Webhook triggers all enterprise feature enablements
- Email sends with correct branding

#### Phase 3: Feature Gating & Permission System (Weeks 5–6)
**Agent:** Senior Backend Engineer #1
**QA Lead:** Tests permission enforcement

**Tasks:**
1. Update `src/servidor.js` route definitions:
   ```javascript
   '/open-finance': { nivel: 'empresa', escopo: 'open_finance', plano: ['enterprise'] },
   '/marketplace': { nivel: 'empresa', escopo: 'marketplace', plano: ['enterprise'] },
   '/contador/portal': { nivel: 'empresa', escopo: 'accountant_portal', plano: ['enterprise'] }
   ```
2. Update `src/perfis.js` to show enterprise-exclusive features with "Enterprise" badge
3. Create middleware `verificaPlanoEnterprise()` for route protection
4. Update WhatsApp bot to handle enterprise-specific commands ("aprovar N" with higher limits)
5. Test: Enterprise user accesses all features, Empresa+ CRM user gets 403 on enterprise routes

**Success Criteria:**
- Enterprise users can access all new routes
- Non-enterprise users receive clear upgrade prompts
- WhatsApp bot enforces enterprise message limits correctly

---

## Decision 2: Invest R$777k in H1 2027

### Rationale
Necessary to close Open Finance, IVA Dual, marketplace gaps. Single-developer risk unsustainable.

### Implementation Tasks

#### Phase 1: Team Hiring (Weeks 1–4, January 2027)
**Agent:** Product Manager (leads hiring)
**Scrum Master:** Onboards new team members

**Tasks:**
1. **Senior Backend Engineer #1:** Post job on LinkedIn, Programathor, Apinfo. Requirements: 5+ years Node.js, PostgreSQL, REST APIs. Salary: R$15,000/month.
2. **Senior Backend Engineer #2:** Same channels. Focus on Open Finance/Pluggy experience. Salary: R$15,000/month.
3. **Mid Frontend Engineer:** Post on Frontend Vagas, React Brasil. Requirements: 3+ years HTML/CSS/JS, Chart.js. Salary: R$10,000/month.
4. **DevOps Engineer (part-time):** Contract via Workana. Requirements: GitHub Actions, gcloud, Docker. Rate: R$8,000/month (20h/week).
5. **Product Manager (part-time):** Internal promotion or hire. Requirements: ERP domain knowledge. Salary: R$12,000/month (30h/week).
6. **Marketing Manager:** Post on Marketing Vagas, LinkedIn. Requirements: B2B SaaS, SEO. Salary: R$12,000/month.
7. **UI/UX Designer (contractor):** Contract via 99Freelas. Rate: R$50,000 for 6 months (landing pages, dashboard mockups).
8. **QA Lead (contractor):** Contract via Workana. Rate: R$30,000 for 6 months (test automation).
9. **Content Writer (contractor):** Contract via 99Freelas. Rate: R$30,000 for 6 months (5 blog posts, case studies).
10. **Paid Ads Specialist (contractor):** Contract via Workana. Rate: R$24,000 for 6 months + R$100k ad budget.

**Budget Allocation:**
- Technical team: R$360,000 (6 months)
- Marketing team: R$126,000 (6 months)
- Infrastructure/tools: R$190,000
- Contingency (15%): R$101,400
- **Total: R$777,400**

**Success Criteria:**
- All 10 positions filled by January 31, 2027
- Team onboarded with access to GitHub, Cloud Run, Neon database
- First sprint planning session completed by February 7, 2027

#### Phase 2: Infrastructure Setup (Weeks 5–6, February 2027)
**Agent:** DevOps Engineer
**Senior Backend Engineers:** Provide requirements

**Tasks:**
1. **CI/CD Pipeline:** Create `.github/workflows/deploy.yml`:
   ```yaml
   name: Deploy to Cloud Run
   on:
     push:
       branches: [main]
   jobs:
     test:
       runs-on: ubuntu-latest
       steps:
         - uses: actions/checkout@v4
         - run: npm ci
         - run: npm run teste
     deploy:
       needs: test
       runs-on: ubuntu-latest
       steps:
         - uses: google-github-actions/auth@v2
           with:
             workload_identity_provider: ${{ secrets.WIF_PROVIDER }}
             service_account: ${{ secrets.WIF_SA }}
         - run: gcloud run deploy financas --image gcr.io/financas-da-casa-2026/financas --region southamerica-east1
   ```
2. **Workload Identity Federation:** Configure GCP project `financas-da-casa-2026` to trust GitHub Actions
3. **Approval Gate:** Add manual approval step before production deploy (user must approve in GitHub UI)
4. **Database Branch:** Create Neon branch `dev` for development (separate from `public` production)
5. **Monitoring:** Set up Google Cloud Monitoring alerts for 5xx errors >1% over 5 minutes
6. **Test:** Push to `main` → verify CI runs tests → verify deploy requires approval → approve → verify Cloud Run updates

**Success Criteria:**
- CI pipeline runs tests on every push to `main`
- Deploy requires manual approval in GitHub UI
- Monitoring alerts trigger on 5xx errors
- Development database branch isolated from production

#### Phase 3: Agile Process Setup (Weeks 5–6, February 2027)
**Agent:** Scrum Master
**Product Manager:** Defines sprint goals

**Tasks:**
1. **Sprint Cadence:** 2-week sprints, Monday 10am planning, Friday 4pm retrospective
2. **Tools:** GitHub Projects for backlog, Slack channel `#zappy-enterprise` for daily standups
3. **Definition of Done:** Code reviewed, tests pass, documentation updated, deployed to sandbox
4. **Velocity Tracking:** Track story points per sprint, target 40 points/sprint (team of 4 engineers)
5. **Blocker Escalation:** Daily 15-min standup, blockers raised to Scrum Master within 24h

**Success Criteria:**
- First sprint backlog created with 20 stories
- Team completes first sprint with >80% of committed stories
- Retrospective identifies 3 process improvements

---

## Decision 3: Single Brand Architecture

### Rationale
WhatsApp differentiator applies to all tiers. Segment-specific landing pages are sufficient.

### Implementation Tasks

#### Phase 1: Brand Refresh (Weeks 1–4, January 2027)
**Agent:** UI/UX Designer
**Marketing Manager:** Provides messaging requirements

**Tasks:**
1. **Logo Refresh:** Update `src/marca.js` to include Enterprise tier badge (gold accent color #D4AF37)
2. **Color Palette:** Define enterprise-specific colors:
   - Primary: #1e40af (existing blue)
   - Enterprise accent: #D4AF37 (gold)
   - Success: #10b981 (green)
   - Error: #ef4444 (red)
3. **Typography:** Maintain Inter font family, add enterprise-specific heading weights (600 for Enterprise tier)
4. **Icon Set:** Add enterprise-specific icons (Open Finance, IVA Dual, marketplace connectors) to `src/icones.js`
5. **Deliverable:** Figma file with updated brand guidelines, exported to `public/brand/`

**Success Criteria:**
- Brand refresh approved by user
- All enterprise features use consistent gold accent
- Icons render correctly in all browsers

#### Phase 2: Segment-Specific Landing Pages (Weeks 5–8, February 2027)
**Agent:** Mid Frontend Engineer
**UI/UX Designer:** Provides mockups
**Content Writer:** Writes copy

**Tasks:**
1. **Page 1: Distributors & Wholesale** (`/enterprise/distribuidoras`)
   - Hero: "Gestão multi-filial para distribuidoras que faturam R$10M+"
   - Features: Multi-company dashboard, B2B credit terms, purchase orders
   - CTA: "Falar com vendas" (enterprise sales form)
2. **Page 2: B2B Services** (`/enterprise/servicos`)
   - Hero: "Contratos recorrentes com reajuste IPCA/IGP-M automático"
   - Features: Contract management, project billing, approvals
   - CTA: "Agendar demo"
3. **Page 3: Multi-Location Retail** (`/enterprise/varejo`)
   - Hero: "PDV unificado para 5–10 lojas com estoque centralizado"
   - Features: POS, inventory sync, consolidated reporting
   - CTA: "Falar com vendas"
4. **Page 4: Importers/Exporters** (`/enterprise/importacao`)
   - Hero: "Multi-currency (USD, EUR, ARS) com IVA Dual automático"
   - Features: Currency conversion, IVA Dual compliance, customs docs
   - CTA: "Falar com vendas"
5. **SEO Optimization:** Each page targets long-tail keywords ("ERP para distribuidora", "sistema para importadora")
6. **A/B Testing:** Set up Google Optimize to test CTA variations

**Success Criteria:**
- All 4 landing pages live on production
- Page load time <2s (Lighthouse score >90)
- SEO meta tags optimized for target keywords
- CTA form submissions tracked in Google Analytics

---

## Decision 4: Launch Accountant Partner Program (Q2 2027)

### Rationale
Accountant channel is how Omie grew. Pilot with 5 firms in Q1, public launch Q2.

### Implementation Tasks

#### Phase 1: Accountant Portal Development (Weeks 1–6, January–February 2027)
**Agent:** Senior Backend Engineer #1
**Mid Frontend Engineer:** Builds UI
**QA Lead:** Tests multi-tenant isolation

****Already in progress (migrations 076–077).** Complete remaining tasks:**

1. **Database Schema:** Migration `087_accountant_partner_tiers.sql`:
   ```sql
   CREATE TABLE accountant_partner (
     id serial PRIMARY KEY,
     casa_id integer REFERENCES casa(id),
     tier text CHECK (tier IN ('certified', 'premium', 'strategic')),
     referral_code text UNIQUE,
     commission_rate numeric(5,2) DEFAULT 10.00,
     created_at timestamptz DEFAULT now()
   );
   CREATE INDEX ON accountant_partner(referral_code);
   ```
2. **Tier Logic:**
   - Certified (free): Access to `/escritorio`, referral tracking, 10% commission
   - Premium (R$299/month): White-label portal, dedicated account manager
   - Strategic (revenue share): Custom integration, joint marketing budget
3. **Referral Tracking:** When new client signs up with referral code, create `assinatura` with `partner_id` and calculate commission
4. **White-Label Portal:** For premium/strategic partners, allow custom domain (`contabilidade.exemplo.com`) and logo upload
5. **API Endpoints:**
   - `GET /api/v1/partner/clients` — list referred clients
   - `GET /api/v1/partner/commissions` — commission history
   - `POST /api/v1/partner/referral-link` — generate unique referral URL
6. **Test:** Create partner account, refer test client, verify commission calculation

**Success Criteria:**
- Migration 087 applies without error
- Partner can view referred clients in `/escritorio`
- Commission calculation correct (10% of first year)
- White-label portal renders partner's logo and domain

#### Phase 2: Pilot Program with 5 Firms (Weeks 7–10, February–March 2027)
**Agent:** Marketing Manager
**Product Manager:** Gathers feedback

**Tasks:**
1. **Identify Target Firms:** Research top 50 accounting firms in São Paulo, Rio, BH (LinkedIn, ContabilidadeNaTV)
2. **Outreach:** Email 50 firms with value proposition: "White-label ERP portal for your clients, 10% referral commission"
3. **Pilot Selection:** Select 5 firms based on:
   - Client count (50–200 clients)
   - Tech-savviness (uses cloud tools)
   - Geographic diversity (SP, RJ, MG, RS, PR)
4. **Onboarding:** Provide free Premium tier access (R$299/month value) for 6 months
5. **Feedback Loop:** Bi-weekly calls with pilot firms, iterate on portal features
6. **Success Metrics:** Track portal adoption, client referrals, NPS score

**Success Criteria:**
- 5 pilot firms onboarded by March 15, 2027
- Each firm refers at least 2 clients during pilot
- NPS score >50 from pilot firms
- 3 feature improvements identified from feedback

#### Phase 3: Public Launch (Weeks 11–12, April 2027)
**Agent:** Marketing Manager
**Content Writer:** Creates materials
**UI/UX Designer:** Designs landing page

**Tasks:**
1. **Landing Page:** `/contador-parceiro` with:
   - Hero: "Seja um contador parceiro Zappy Core — portal white-label + comissão de 10%"
   - Tier comparison table (Certified vs. Premium vs. Strategic)
   - Testimonials from pilot firms
   - CTA: "Candidatar-se" (application form)
2. **Co-Branded Materials:** PDF one-pagers, webinar recordings, email templates for partners to send to clients
3. **Webinar Series:** "Como recomendar ERP para seus clientes e ganhar comissão" (co-hosted with pilot firm)
4. **Paid Ads:** LinkedIn Ads targeting accountants in São Paulo, Rio, BH (R$10k budget)
5. **Application Review:** Marketing Manager reviews applications, approves Certified tier within 48h

**Success Criteria:**
- Landing page live on production
- 20 applications received in first month
- 10 firms approved as Certified partners
- 2 firms upgrade to Premium tier (R$299/month)

---

## Decision 5: Publish Transparent Pricing Page

### Rationale
Current friction (must inquire via WhatsApp) hurts conversion.

### Implementation Tasks

#### Phase 1: Pricing Page Design (Weeks 1–2, January 2027)
**Agent:** UI/UX Designer
**Marketing Manager:** Provides copy

**Tasks:**
1. **Mockup:** Figma design with 5 plan cards (Essencial, Empresa+, Empresa+ PDV, Empresa+ CRM, Enterprise)
2. **Comparison Table:** Feature matrix across all 5 tiers (users, companies, NF-e, WhatsApp, etc.)
3. **Pricing Calculator:** "Enter your revenue → see what you'd pay with Omie vs. Zappy" (interactive)
4. **FAQ Section:** "Por que não temos teste grátis?", "Como funciona a cobrança?", "Posso trocar de plano?"
5. **CTAs:** "Começar pelo WhatsApp" (SME tiers) | "Falar com vendas" (Enterprise tier)
6. **Deliverable:** HTML mockup, exported to `public/planos.html`

**Success Criteria:**
- Design approved by user
- Page renders correctly on mobile and desktop
- Comparison table easy to scan

#### Phase 2: Pricing Page Development (Weeks 3–4, January 2027)
**Agent:** Mid Frontend Engineer
**Senior Backend Engineer #2:** Builds calculator backend

**Tasks:**
1. **Static Page:** Create `/planos` route in `src/servidor.js`:
   ```javascript
   rotas.get('/planos', (req, res) => {
     res.render('planos', { planos: listarPlanos() });
   });
   ```
2. **Template:** Create `views/planos.ejs` with plan cards, comparison table, FAQ
3. **Pricing Calculator:** JavaScript that calculates Omie price based on revenue:
   ```javascript
   function calcularOmie(faturamento) {
     if (faturamento <= 360000) return 309;
     if (faturamento <= 1000000) return 499;
     if (faturamento <= 5000000) return 899;
     return 'sob consulta';
   }
   ```
4. **SEO Optimization:** Meta tags, structured data (Product schema), sitemap update
5. **Analytics:** Track CTA clicks, calculator usage, time on page
6. **Test:** `npm run teste` → verify page loads, calculator works, CTAs track

**Success Criteria:**
- Pricing page live on production
- Page load time <2s
- Calculator returns correct Omie prices
- CTA clicks tracked in Google Analytics

#### Phase 3: Competitor Comparison Page (Weeks 5–6, February 2027)
**Agent:** Mid Frontend Engineer
**Content Writer:** Writes copy

**Tasks:**
1. **Page:** `/comparar` with side-by-side matrix (Zappy vs. Omie vs. Bling vs. Conta Azul)
2. **Content:** Based on `BOARD-MARKET-POSITIONING-DEC-2026.md` analysis
3. **Testimonials:** "Why I switched from Omie to Zappy Core" (3 client quotes)
4. **SEO:** Target keywords "Zappy Core vs Omie", "alternativa ao Bling", "ERP mais barato que Conta Azul"
5. **Internal Links:** Link from pricing page to comparison page

**Success Criteria:**
- Comparison page live on production
- SEO ranking for target keywords (track via Google Search Console)
- 100+ page views in first month

---

## Decision 6: Increase Empresa+ CRM User Limit from 8 to 15

### Rationale
Low-cost change, removes common objection vs. Bling (50 users).

### Implementation Tasks

#### Phase 1: Database Update (Week 1, January 2027)
**Agent:** Senior Backend Engineer #1
**QA Lead:** Tests user creation

**Tasks:**
1. **Migration:** Create `088_increase_crm_users.sql`:
   ```sql
   UPDATE plano_config SET limite_usuarios = 15 WHERE plano = 'crm';
   ```
2. **Code Update:** Update `src/planos.js`:
   ```javascript
   crm: { preco: 299, usuarios: 15, ... }
   ```
3. **UI Update:** Update `Minha Equipe` page to show "15 pessoas incluídas" for CRM tier
4. **Test:** `npm run teste:banco -- --desde 088_increase_crm_users.test.mjs` → create 15 users, verify 16th is rejected

**Success Criteria:**
- Migration 088 applies without error
- CRM tier allows 15 users
- UI displays correct limit

#### Phase 2: Marketing Communication (Week 2, January 2027)
**Agent:** Marketing Manager
**Content Writer:** Writes announcement

**Tasks:**
1. **Blog Post:** "Agora o Empresa+ CRM suporta 15 usuários — sem custo adicional"
2. **Email Campaign:** Send to all CRM clients: "Você agora pode adicionar mais 7 pessoas à sua equipe"
3. **WhatsApp Message:** Send to CRM clients via bot: "Boa notícia! Seu plano agora suporta 15 pessoas. Adicione sua equipe em /equipe"
4. **Pricing Page Update:** Update `/planos` to show "15 usuários" for CRM tier

**Success Criteria:**
- Blog post published
- Email sent to all CRM clients
- WhatsApp message delivered
- Pricing page updated

---

## Decision 7: Launch Interactive Demo at `/demo`

### Rationale
Addresses free-trial gap without giving away product.

### Implementation Tasks

#### Phase 1: Demo Environment Setup (Weeks 1–4, January–February 2027)
**Agent:** Senior Backend Engineer #2
**DevOps Engineer:** Sets up infrastructure

**Tasks:**
1. **Demo Database:** Create Neon branch `demo` with sample data:
   - 3 companies (Pet Shop, Distribuidora, Consultoria)
   - 50 products, 100 clients, 500 sales
   - 10 employees with different roles
   - Financial data (accounts payable/receivable)
   - DRE, budget vs. actuals populated
2. **Demo User:** Create `demo@zappycore.com` with password `demo123` (read-only access)
3. **Route:** Create `/demo` route in `src/servidor.js`:
   ```javascript
   rotas.get('/demo', (req, res) => {
     if (process.env.DEMO_ABERTA === '1') {
       res.render('demo-login');
     } else {
       res.redirect('/planos');
     }
   });
   ```
4. **Environment Variable:** Set `DEMO_ABERTA=1` in `.env.local` and Cloud Run secrets
5. **Test:** Access `/demo` → login with demo credentials → verify all features work

**Success Criteria:**
- Demo database populated with realistic data
- Demo user can access all features (read-only)
- `/demo` route live on production

#### Phase 2: Demo Landing Page (Weeks 5–6, February 2027)
**Agent:** Mid Frontend Engineer
**UI/UX Designer:** Designs page
**Content Writer:** Writes copy

**Tasks:**
1. **Page:** `/demo` with:
   - Hero: "Experimente o Zappy Core sem compromisso — dados de exemplo, sem cartão de crédito"
   - Login form: Email `demo@zappycore.com`, password `demo123`
   - Feature highlights: "Explore DRE, PDV, CRM, WhatsApp"
   - CTA: "Entrar na demo" (submits login form)
2. **Guided Tour:** JavaScript tooltips highlighting key features (DRE, PDV, WhatsApp)
3. **Exit Intent:** When user tries to leave, show modal: "Gostou? Fale com vendas para ativar sua conta"
4. **Analytics:** Track time spent in demo, features explored, conversion to sales call

**Success Criteria:**
- Demo landing page live on production
- Guided tour works on all browsers
- Exit intent modal displays correctly
- Analytics tracking active

#### Phase 3: Demo Promotion (Weeks 7–8, March 2027)
**Agent:** Marketing Manager
**Paid Ads Specialist:** Runs campaigns

**Tasks:**
1. **Google Ads:** Target keywords "ERP demo grátis", "testar sistema de gestão" (R$20k budget)
2. **LinkedIn Ads:** Target CFOs, COOs at R$5M–50M companies (R$15k budget)
3. **Email Campaign:** Send to all leads who inquired via WhatsApp but didn't convert: "Experimente nossa demo interativa"
4. **Blog Post:** "Como testar um ERP antes de comprar — o caso do Zappy Core"
5. **Success Metrics:** Track demo signups, time spent, conversion to sales call

**Success Criteria:**
- 500+ demo signups in first month
- Average time spent in demo >10 minutes
- 10% conversion rate to sales call (50 calls booked)

---

## Coordinated Deployment Timeline

### Q1 2027 (January–March): Foundation

| Week | Technical | Design | Marketing | QA |
|---|---|---|---|---|
| 1–2 | Migrations 086–088, CI/CD setup | Brand refresh kickoff | Hiring (8 positions) | Test plan creation |
| 3–4 | Asaas integration, feature gating | Landing page mockups | Pilot firm outreach | E2E test setup |
| 5–6 | Open Finance POC | Pricing page design | Content calendar | Load testing |
| 7–8 | IVA Dual research | Demo environment | Webinar planning | Security audit |
| 9–10 | Marketplace API POC | Comparison page | Paid ads setup | Performance testing |
| 11–12 | Pilot launch prep | Final design review | Pilot onboarding | UAT with pilot firms |

### Q2 2027 (April–June): Launch

| Week | Technical | Design | Marketing | QA |
|---|---|---|---|---|
| 13–14 | Open Finance production | Landing pages live | Public launch campaign | Regression testing |
| 15–16 | IVA Dual production | Dashboard builder | Webinar series | Production monitoring |
| 17–18 | Marketplace connectors | Mobile optimization | Case studies | Bug fixes |
| 19–20 | Accountant portal | A/B testing | Partner testimonials | Performance tuning |
| 21–22 | Multi-currency | Iteration | Referral program | Security patch |
| 23–24 | Enterprise tier live | Brand guidelines v2 | Q3 planning | Post-launch audit |

---

## Success Metrics & KPIs

### Product Metrics (Dec 2027 Target)
- **Enterprise clients:** 50
- **Enterprise MRR:** R$35,000
- **Open Finance adoption:** 80% of Enterprise clients
- **IVA Dual compliance:** 100% of Enterprise clients
- **Accountant partners (certified):** 100
- **Accountant partners (premium):** 20
- **Demo signups:** 2,000
- **Demo-to-sales conversion:** 10%

### Team Metrics (Dec 2027 Target)
- **Engineers on team:** 4
- **Sprint velocity:** 40 story points/sprint
- **Test coverage:** 80%
- **Deployment frequency:** Daily
- **Mean time to recovery (MTTR):** <1 hour
- **Team NPS:** >50

### Business Metrics (Dec 2027 Target)
- **Total MRR:** R$150,000 (all tiers)
- **LTV:CAC ratio:** >15×
- **Net Promoter Score (Enterprise):** >50
- **Churn rate (Enterprise):** <15% annually
- **Referral conversion rate:** 30%

---

## Risk Mitigation

### Technical Risks
1. **Single point of failure (one developer):** Mitigated by hiring 3 additional engineers in Q1 2027
2. **Migration failures:** All migrations tested in `teste` schema before production
3. **API instability (Pluggy, marketplaces):** Abstraction layer, version pinning, fallback to manual import
4. **Performance degradation:** Load testing before launch, monitoring alerts for 5xx errors

### Business Risks
1. **IVA Dual delays:** Modular architecture; IVA Dual is one module, not core engine
2. **Omie price war:** Fixed pricing is the advantage; if Omie drops, we maintain margin
3. **Accountant adoption:** Pilot with 5 firms first, iterate before public launch
4. **Low demo conversion:** Exit intent modal, follow-up email sequence, sales outreach

### Operational Risks
1. **Team coordination:** Scrum Master facilitates daily standups, sprint planning, retrospectives
2. **Scope creep:** Product Manager prioritizes backlog, rejects non-critical features
3. **Budget overrun:** 15% contingency (R$101,400) allocated, tracked weekly
4. **Communication breakdown:** Slack channel `#zappy-enterprise`, weekly stakeholder updates

---

## Conclusion

This deployment plan leverages a multi-agent team structure to execute all 7 board decision points in parallel, with clear role assignments, technical specifications, and success metrics. The R$777k investment in H1 2027 enables Zappy Core to close 90% of the feature gap with Omie's R$900+ plan while maintaining the unique WhatsApp differentiator and 25% price discount.

**Key success factors:**
1. **Hire fast:** All 10 positions filled by January 31, 2027
2. **Pilot first:** Accountant program and Open Finance tested with 3–5 firms before public launch
3. **Iterate quickly:** 2-week sprints, daily standups, bi-weekly retrospectives
4. **Measure everything:** Track product, team, and business metrics weekly

**With execution, Zappy Core can reach 50 Enterprise clients and R$35k MRR by Dec 2027, with a clear path to R$4M ARR by 2029.**

---

## Appendix: Agent Assignment Matrix

| Decision | Backend Eng #1 | Backend Eng #2 | Frontend Eng | DevOps | PM | Marketing | UI/UX | QA | Scrum Master |
|---|---|---|---|---|---|---|---|---|---|
| 1. Enterprise tier | Lead | Support | | | | | | | Facilitate |
| 2. R$777k investment | | | | Lead | Lead | | | | Lead |
| 3. Single brand | | | Lead | | | Lead | Lead | | |
| 4. Accountant program | Lead | | Lead | | | Lead | | Lead | |
| 5. Pricing page | | Lead | Lead | | | Lead | Lead | Lead | |
| 6. CRM user limit | Lead | | | | | Lead | | Lead | |
| 7. Interactive demo | | Lead | Lead | Lead | | Lead | Lead | Lead | |

---

*This document is a living plan. Update weekly during sprint retrospectives. Escalate blockers to Scrum Master within 24h.*