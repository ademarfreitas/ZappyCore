# Zappy Core — Cybersecurity Strategy & Attack Simulation Plan
## Board Meeting · December 2026

**Prepared for:** Board of Directors, CEO, CFO, COO, Technical SMEs, Cybersecurity Team
**Date:** December 6, 2026
**Classification:** CONFIDENTIAL — Internal Use Only

---

## Executive Summary

Zappy Core handles sensitive financial and personal data for Brazilian SMEs. While the current security posture is strong (CSP with nonce, secrets in Secret Manager, zero third-party server dependencies, scrypt password hashing, TOTP 2FA), the Enterprise tier expansion and Open Finance integration introduce new attack surfaces that require a formalized cybersecurity program.

This document defines: (1) the data protection strategy aligned with LGPD and industry best practices, (2) a structured attack simulation program (red team / penetration testing), and (3) a prioritized remediation roadmap with specific tasks, owners, and timelines.

**Key finding:** The highest-risk vectors are not external attacks but (a) credential compromise via phishing/social engineering targeting WhatsApp-based authentication, (b) Open Finance API token theft once integrated, and (c) insider access by the single developer/admin. The simulation program must prioritize these before traditional web application testing.

---

## 1. Current Security Posture Assessment

### What's Already Strong

| Control | Status | Evidence |
|---|---|---|
| **CSP with per-request nonce** | ✅ Implemented | `servidor.js:1732` — `randomBytes(16)` per response, `connect-src 'none'` (except PDV) |
| **Secrets management** | ✅ Production-ready | Google Secret Manager, never in code/git, `.gcloudignore` configured |
| **Zero server-side dependencies** | ✅ No supply chain risk | No npm packages on the server; HTML rendered server-side |
| **Password hashing** | ✅ scrypt | Not bcrypt (resistant to GPU attacks); salted per user |
| **TOTP 2FA** | ✅ Optional but available | `mfa.js` — TOTP standard, recovery codes |
| **Session security** | ✅ HttpOnly + Secure + SameSite=Strict | Cookie attributes enforced on all session cookies |
| **CSRF protection** | ✅ Origin validation | All POST routes check `Origin` header; form tokens via `tokenDoForm()` |
| **Rate limiting** | ✅ Login/code requests | 3 codes per 15 min per person, 12 per hour per IP, 5 wrong PINs = 15 min lockout |
| **Webhook signature verification** | ✅ HMAC-SHA256 | `X-Hub-Signature-256` with constant-time comparison |
| **Sensitive data handling** | ✅ Images extracted then deleted | `midia.js` + `leitura.js` — no card numbers, CPF, or barcodes stored |
| **Audit trail** | ✅ `plano_historico`, webhook logs | All plan changes, payment events logged with timestamps |
| **Project isolation** | ✅ Separate GCP project | `financas-da-casa-2026` isolated from other projects |

### Identified Gaps (from AUDITORIA-2026-10-05.md + new analysis)

| Gap | Severity | Risk | Current Mitigation | Needed Improvement |
|---|---|---|---|---|
| **Single developer/admin** | Critical | Insider threat, bus factor = 1 | Trust-based | RBAC, audit logging, separation of duties |
| **No encryption at rest (application-level)** | High | Database dump exposes all data | Neon encryption at rest | Field-level encryption for descriptions |
| **Open Finance tokens (future)** | High | Token theft = full bank access | Not yet implemented | Token vault, rotation, scoped permissions |
| **No WAF/DDoS protection** | Medium | Cloud Run exposed directly | GCP infrastructure | Cloud Armor or similar |
| **No automated vulnerability scanning** | Medium | Unknown CVEs in dependencies | Zero deps on server | SAST/DAST pipeline for client-side code |
| **No incident response plan** | Medium | Ad-hoc response to breaches | Informal | Formal IRP with playbooks |
| **WhatsApp auth dependency** | Medium | SIM swap / social engineering | Magic link + code | Device fingerprinting, anomaly detection |
| **No backup verification** | Medium | Backup exists but untested | Neon automated backups | Quarterly restore tests |
| **API rate limiting (public)** | Low-Medium | Brute force on `/api/v1/` | Key-based auth | Per-key rate limits, abuse detection |
| **No security headers audit** | Low | Missing HSTS, X-Frame-Options? | CSP covers most | Automated header scanning |

---

## 2. Data Protection Strategy

### 2.1 Data Classification Framework

All data in Zappy Core falls into one of four tiers. Each tier has specific handling requirements.

| Tier | Examples | Storage | Encryption | Access | Retention |
|---|---|---|---|---|---|
| **T1 — Public** | Plan names, pricing, feature lists | Cloud Run static | None | Anyone | Indefinite |
| **T2 — Internal** | Aggregate metrics, anonymized usage | Neon `public` schema | At rest (Neon) | Admin only | 2 years |
| **T3 — Confidential** | Client names, CNPJ, phone, email, sales history, invoices | Neon `public` schema | At rest (Neon) + field-level for descriptions | Owner + authorized staff | 5 years (fiscal) |
| **T4 — Restricted** | Password hashes, TOTP secrets, API keys, Open Finance tokens, certificate A1 | Neon + Secret Manager | Application-level encryption (AES-256-GCM) | System-only, never logged | Rotate per policy |

### 2.2 LGPD Compliance Requirements

Zappy Core processes both regular personal data (name, CNPJ, phone) and **sensitive personal data** (health-related expense categories like "dentista", "farmácia", "psicólogo"). Per LGPD Art. 5º, II:

**Mandatory controls for sensitive data:**

1. **Purpose limitation:** Health-category expenses used ONLY for financial reporting, NEVER for profiling, recommendations, or commercial segmentation.
2. **Data minimization:** Category + amount + date is sufficient; free-text descriptions with health details should be encrypted at the application level.
3. **Access control:** Sensitive-category transactions visible only to the transaction creator and explicitly authorized users (not all team members).
4. **Consent tracking:** Record when and how the user consented to processing sensitive categories.
5. **Deletion capability:** Users can request deletion of all sensitive-category data within 30 days (LGPD Art. 18).

**Implementation tasks:**

| Task | Owner | Priority | Timeline |
|---|---|---|---|
| Add `sensivel` boolean column to `lancamento` table | Backend Eng #1 | P1 | Q1 2027 |
| Auto-detect sensitive categories (saúde, médico, dentista, farmácia, terapia) and flag | Backend Eng #1 | P1 | Q1 2027 |
| Encrypt `descricao` field for sensitive transactions (AES-256-GCM) | Backend Eng #2 | P1 | Q1 2027 |
| Add consent tracking UI in `/conta/privacidade` | Frontend Eng | P2 | Q2 2027 |
| Implement data deletion API endpoint (`DELETE /api/v1/dados-pessoais`) | Backend Eng #1 | P2 | Q2 2027 |
| Privacy policy update with sensitive data disclosure | Legal consultant | P1 | Q1 2027 |

### 2.3 Encryption Strategy

**Current state:** Neon provides encryption at rest (AES-256). This protects against physical disk theft but NOT against database dumps or SQL injection.

**Target state (Q1–Q2 2027):**

| Data | Current | Target | Method |
|---|---|---|---|
| Passwords | scrypt hash | scrypt hash (no change) | Already secure |
| TOTP secrets | Plaintext in DB | AES-256-GCM encrypted | Application-level, key in Secret Manager |
| API keys | Plaintext in DB | AES-256-GCM encrypted | Application-level, key in Secret Manager |
| Transaction descriptions (sensitive) | Plaintext | AES-256-GCM encrypted | Application-level, key in Secret Manager |
| Transaction descriptions (non-sensitive) | Plaintext | Plaintext (acceptable) | Business utility outweighs risk |
| Open Finance tokens (future) | N/A | AES-256-GCM + token vault | Scoped, rotated, audited |
| Certificate A1 files | File system | Encrypted blob in DB + Secret Manager | Never on disk in plaintext |
| Database connection string | Secret Manager | Secret Manager (no change) | Already secure |

**Encryption implementation pattern:**

```javascript
// src/crypto.js (new module)
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGO = 'aes-256-gcm';
const KEY = Buffer.from(process.env.ENCRYPTION_KEY, 'hex'); // 32 bytes from Secret Manager

export function encrypt(plaintext) {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGO, KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decrypt(ciphertext) {
  const [ivHex, tagHex, encHex] = ciphertext.split(':');
  const decipher = createDecipheriv(ALGO, KEY, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return decipher.update(encHex, 'hex', 'utf8') + decipher.final('utf8');
}
```

### 2.4 Access Control Hardening

**Current state:** Role-based permissions via `perfis.js` (proprietário, gerente, vendedor, etc.). Single admin account has full access.

**Target state (Q1–Q2 2027):**

| Control | Current | Target |
|---|---|---|
| Admin access | Single developer account | Named admin accounts with MFA mandatory |
| Database direct access | Developer can connect to production | Read-only replica for queries; write via application only |
| Audit logging | `plano_historico`, webhook logs | Comprehensive audit log for ALL admin actions |
| Session timeout | 12 hours for partner portal | Configurable per role (admin: 4h, user: 12h) |
| Concurrent sessions | Unlimited | Max 3 concurrent sessions per user; alert on new device |
| Privileged actions | No approval required | Dual-control for: plan changes, data exports, user deletions |

---

## 3. Attack Simulation Program

### 3.1 Program Structure

The attack simulation program follows the **CBEST** framework (Cybersecurity Breach Exercise and Simulation Testing) adapted for SaaS:

| Phase | Activity | Frequency | Owner |
|---|---|---|---|
| **Threat Modeling** | STRIDE analysis of all attack surfaces | Quarterly | Security Lead + Tech SMEs |
| **Automated Scanning** | SAST (static analysis) + DAST (dynamic testing) | Weekly (CI/CD) | DevOps Engineer |
| **Penetration Testing** | External firm tests production-like environment | Bi-annual | External vendor |
| **Red Team Exercise** | Full-scope adversarial simulation | Annual | External red team |
| **Tabletop Exercises** | Incident response walkthrough | Quarterly | Security Lead + Board |
| **Phishing Simulation** | Social engineering test on internal team | Quarterly | Security Lead |

### 3.2 Threat Model: STRIDE Analysis

**S**poofing, **T**ampering, **R**epudiation, **I**nformation Disclosure, **D**enial of Service, **E**levation of Privilege

#### Attack Surface 1: Authentication & Session Management

| Threat | Vector | Likelihood | Impact | Current Control | Gap | Remediation |
|---|---|---|---|---|---|---|
| **S** | SIM swap → WhatsApp code interception | High | Critical | Magic link alternative, code expiry (5 min) | No device binding | Device fingerprint + anomaly detection (Q2 2027) |
| **S** | Phishing magic link via fake WhatsApp message | Medium | Critical | User education ("never share links") | No link domain verification UI | In-app warning: "Links só funcionam em financas-*.run.app" |
| **T** | Session cookie theft (XSS) | Low | High | CSP nonce, HttpOnly, SameSite=Strict | None identified | Maintain CSP discipline |
| **E** | Session fixation | Low | High | New session ID on login | None identified | Verified in code review |
| **I** | Account enumeration via login | Low | Medium | Same response for valid/invalid emails | None identified | Already mitigated |

#### Attack Surface 2: Open Finance Integration (Future — Q2 2027)

| Threat | Vector | Likelihood | Impact | Current Control | Gap | Remediation |
|---|---|---|---|---|---|---|
| **I** | Pluggy/Belvo API token theft | High | Critical | Not yet implemented | No token vault | AES-256-GCM encryption, Secret Manager, scoped tokens |
| **T** | Token replay attack | Medium | Critical | Not yet implemented | No token binding | Bind tokens to client IP + user agent |
| **E** | Privilege escalation via API | Medium | High | Not yet implemented | No permission scoping | Least-privilege tokens (read-only where possible) |
| **D** | API rate limit exhaustion | Medium | Medium | Not yet implemented | No rate limiting | Per-token rate limits + circuit breaker |
| **I** | Bank data leakage in logs | High | Critical | Not yet implemented | Logging policy undefined | Strict no-log policy for Open Finance responses |

#### Attack Surface 3: Database & Data Storage

| Threat | Vector | Likelihood | Impact | Current Control | Gap | Remediation |
|---|---|---|---|---|---|---|
| **I** | SQL injection | Low | Critical | Parameterized queries everywhere | No automated SAST | Add SAST to CI/CD (Q1 2027) |
| **I** | Database backup exposure | Low | Critical | Neon managed backups | No restore testing | Quarterly restore drills |
| **T** | Ransomware / data destruction | Low | Critical | Neon point-in-time recovery | No offline backup | Weekly encrypted export to separate cloud |
| **I** | Insider data access | Medium | Critical | Single admin (trust-based) | No separation of duties | Read-only replica, audit logging, dual-control |
| **E** | Privilege escalation via migration | Low | High | Migration scripts reviewed | No migration signing | Cryptographic signing of migration files |

#### Attack Surface 4: WhatsApp Integration

| Threat | Vector | Likelihood | Impact | Current Control | Gap | Remediation |
|---|---|---|---|---|---|---|
| **S** | Impersonation via WhatsApp Business API compromise | Medium | Critical | Webhook signature verification | No IP allowlisting | Allowlist Meta webhook IPs |
| **T** | Message tampering in transit | Low | High | HTTPS + webhook signature | None identified | Maintain TLS enforcement |
| **I** | Chat history exposure via compromised phone | High | High | Messages processed then discarded | No client-side encryption | Document risk; recommend device encryption |
| **D** | WhatsApp API rate limit abuse | Medium | Medium | Rate limiting on code requests | No message volume monitoring | Alert on anomalous message volumes |

#### Attack Surface 5: Enterprise Tier New Features

| Threat | Vector | Likelihood | Impact | Current Control | Gap | Remediation |
|---|---|---|---|---|---|---|
| **I** | Marketplace API credential theft | Medium | High | Not yet implemented | Credential storage undefined | AES-256-GCM + Secret Manager |
| **E** | Multi-tenant data leakage | Medium | Critical | `casa_id` filtering on all queries | No automated tenant isolation test | Tenant isolation test suite (Q1 2027) |
| **T** | White-label portal customization XSS | Medium | High | CSP nonce applies to all pages | Custom logo/domain injection | Sanitize all custom content inputs |
| **I** | Accountant portal privilege escalation | Medium | High | `/escritorio` route protection | Partner tier validation | Validate tier on every request |

### 3.3 Penetration Testing Scope

**Bi-annual external penetration test (first engagement: Q2 2027)**

**In scope:**
- All public-facing endpoints (`/`, `/planos`, `/comecar`, `/demo`, `/entrar`, `/senha`)
- Authenticated application (all routes in `servidor.js`)
- API endpoints (`/api/v1/*`)
- Partner/accountant portal (`/parceiro/*`, `/escritorio/*`)
- PDV endpoints (`/pdv/*`)
- Webhook delivery endpoints
- Open Finance integration (when live)
- Marketplace connectors (when live)

**Out of scope:**
- Neon database infrastructure (managed by Neon)
- Google Cloud Run infrastructure (managed by GCP)
- WhatsApp Business API (managed by Meta)
- Asaas payment processing (managed by Asaas)
- Social engineering of end-users (covered separately)

**Testing methodology:**
- OWASP Top 10 (2025 edition)
- Business logic testing (plan upgrades, payment flows, multi-tenant isolation)
- Authentication bypass attempts
- Authorization testing (horizontal + vertical privilege escalation)
- Input validation and injection testing
- Session management testing
- API security testing (rate limiting, authentication, authorization)

**Vendor selection criteria:**
- Experience with Brazilian SaaS / fintech
- LGPD compliance knowledge
- Portuguese-language reporting
- References from similar-sized companies
- Budget: R$30,000–50,000 per engagement

### 3.4 Red Team Exercise (Annual — First: Q4 2027)

**Full-scope adversarial simulation assuming a motivated attacker with:**
- Knowledge of Zappy Core's tech stack (Node.js, PostgreSQL, Cloud Run)
- Access to public documentation and marketing materials
- Budget for social engineering and infrastructure

**Attack scenarios to simulate:**

1. **Credential compromise chain:** Phish admin → steal session → escalate to database access → exfiltrate client data
2. **Open Finance token theft:** Compromise Pluggy API credentials → access bank data for multiple clients → sell on dark web
3. **Multi-tenant breach:** Exploit tenant isolation bug → access another company's financial data → ransomware threat
4. **Supply chain attack:** Compromise npm package used in build pipeline → inject malicious code → backdoor production
5. **Social engineering:** Impersonate Zappy Core support via WhatsApp → trick client into revealing credentials → account takeover
6. **Insider threat:** Rogue admin accesses client data → sells to competitor → covers tracks

**Rules of engagement:**
- No actual data exfiltration (simulate only)
- No disruption to production service
- Pre-approved attack windows (weekends, off-hours)
- Real-time monitoring by defensive team (blue team)
- Immediate halt on any unintended impact
- Full debrief and remediation plan within 2 weeks

### 3.5 Tabletop Exercise Scenarios

**Quarterly incident response walkthrough with board + technical team:**

**Scenario 1: Data Breach — Database Dump Leaked**
- Trigger: Anonymous tip that client data is for sale on a forum
- Questions: How do we confirm? Who do we notify (ANPD, clients)? What's our legal obligation under LGPD? How do we contain? How do we communicate?
- Expected outcome: IRP playbook validated, notification templates ready, ANPD contact established

**Scenario 2: Ransomware — Production Database Encrypted**
- Trigger: All queries fail; ransom note in database
- Questions: Do we pay? How fast can we restore from backup? When was the last verified backup? How do we communicate downtime to clients?
- Expected outcome: Backup restore procedure tested, communication plan ready, decision framework for ransom demands

**Scenario 3: Account Takeover — Admin Credentials Compromised**
- Trigger: Unusual admin activity detected (mass data export at 3 AM)
- Questions: How do we verify it's unauthorized? How do we revoke access without disrupting service? How do we audit what was accessed? How do we notify affected clients?
- Expected outcome: Admin access revocation procedure, forensic investigation checklist, client notification process

**Scenario 4: Open Finance Token Theft — Bank Data Accessed**
- Trigger: Pluggy alerts unusual API usage pattern
- Questions: How do we rotate tokens without disrupting clients? How do we assess which clients were affected? What's our liability? How do we prevent recurrence?
- Expected outcome: Token rotation procedure, impact assessment methodology, legal liability analysis

---

## 4. Prioritized Remediation Roadmap

### Phase 1: Foundation (Q1 2027) — Budget: R$80,000

| # | Task | Owner | Effort | Priority | Success Criteria |
|---|---|---|---|---|---|
| 1 | **Implement field-level encryption for sensitive data** | Backend Eng #1 | 3 weeks | P0 | TOTP secrets, API keys, sensitive descriptions encrypted at rest |
| 2 | **Add SAST to CI/CD pipeline** | DevOps | 1 week | P0 | Every PR scanned for SQL injection, XSS, hardcoded secrets |
| 3 | **Create comprehensive audit log** | Backend Eng #2 | 2 weeks | P0 | All admin actions logged with user, timestamp, IP, action, target |
| 4 | **Tenant isolation test suite** | QA Lead | 2 weeks | P0 | Automated test verifies no cross-tenant data leakage on every deploy |
| 5 | **LGPD privacy policy update** | Legal consultant | 1 week | P1 | Sensitive data processing disclosed, consent mechanism documented |
| 6 | **Backup restore drill** | DevOps | 1 day | P1 | Successfully restore production database to staging environment |
| 7 | **Security headers audit** | DevOps | 2 days | P1 | HSTS, X-Frame-Options, X-Content-Type-Options verified on all responses |
| 8 | **Incident Response Plan v1** | Security Lead | 2 weeks | P1 | Playbooks for top 4 scenarios, contact list, escalation matrix |
| 9 | **Admin MFA enforcement** | Backend Eng #1 | 1 week | P1 | All admin accounts require TOTP; cannot be disabled |
| 10 | **Read-only database replica** | DevOps | 1 week | P2 | Admin queries run on replica; production write-only via application |

### Phase 2: Hardening (Q2 2027) — Budget: R$120,000

| # | Task | Owner | Effort | Priority | Success Criteria |
|---|---|---|---|---|---|
| 11 | **Open Finance token vault** | Backend Eng #1 | 3 weeks | P0 | Tokens encrypted, rotated, scoped, audited; no plaintext in DB or logs |
| 12 | **Device fingerprinting for auth** | Backend Eng #2 | 2 weeks | P0 | New device triggers additional verification; anomaly alerts |
| 13 | **First external penetration test** | External vendor | 2 weeks | P0 | OWASP Top 10 + business logic tested; report delivered |
| 14 | **WAF / DDoS protection** | DevOps | 1 week | P1 | Cloud Armor configured; rate limiting on all public endpoints |
| 15 | **Marketplace credential encryption** | Backend Eng #1 | 1 week | P1 | ML/Shopee/Magalu API keys encrypted at rest |
| 16 | **API rate limiting (per-key)** | Backend Eng #2 | 1 week | P1 | Abuse detection; automatic throttling; alerting |
| 17 | **Concurrent session limits** | Backend Eng #1 | 1 week | P2 | Max 3 sessions per user; new device notification |
| 18 | **Dual-control for privileged actions** | Backend Eng #2 | 2 weeks | P2 | Plan changes, data exports require second admin approval |
| 19 | **Phishing simulation (internal)** | Security Lead | 1 week | P2 | Team tested; training delivered to those who clicked |
| 20 | **Security awareness training** | Security Lead | Ongoing | P2 | Quarterly training for all team members |

### Phase 3: Advanced (Q3–Q4 2027) — Budget: R$150,000

| # | Task | Owner | Effort | Priority | Success Criteria |
|---|---|---|---|---|---|
| 21 | **First red team exercise** | External vendor | 3 weeks | P0 | Full-scope adversarial simulation; remediation plan delivered |
| 22 | **Automated DAST in CI/CD** | DevOps | 2 weeks | P1 | Dynamic testing on every deploy to staging |
| 23 | **Offline encrypted backup** | DevOps | 1 week | P1 | Weekly backup to separate cloud provider, encrypted with customer-managed key |
| 24 | **Migration file signing** | Backend Eng #1 | 1 week | P2 | Cryptographic signature verified before applying migrations |
| 25 | **SOC 2 Type I preparation** | Security Lead + Consultant | 8 weeks | P2 | Controls documented; readiness assessment complete |
| 26 | **Bug bounty program (private)** | Security Lead | 4 weeks | P3 | Platform selected; scope defined; researchers invited |
| 27 | **Security dashboard** | Frontend Eng | 2 weeks | P3 | Real-time view of failed logins, anomalies, audit events |
| 28 | **Client data export/deletion API** | Backend Eng #1 | 2 weeks | P3 | LGPD Art. 18 compliance; self-service data rights |

### Total Investment: R$350,000 (2027)

| Phase | Budget | Key Deliverables |
|---|---|---|
| Q1 2027 | R$80,000 | Encryption, SAST, audit logging, IRP, tenant isolation tests |
| Q2 2027 | R$120,000 | Pen test, Open Finance vault, WAF, device fingerprinting |
| Q3–Q4 2027 | R$150,000 | Red team, DAST, SOC 2 prep, offline backups |

---

## 5. Governance & Reporting

### 5.1 Security Committee

**Members:** CEO, CTO/Tech Lead, Security Lead (hire Q1 2027), External Advisor (quarterly)
**Frequency:** Monthly meeting + ad-hoc for incidents
**Responsibilities:**
- Review security metrics and trends
- Approve security investments
- Review pen test / red team findings
- Approve incident response decisions
- Report to board quarterly

### 5.2 Security Metrics (Monthly Dashboard)

| Metric | Target | Current | Trend |
|---|---|---|---|
| Failed login attempts (daily avg) | <50 | TBD | Baseline needed |
| Time to patch critical vulnerabilities | <48 hours | TBD | Baseline needed |
| SAST findings per PR | <2 medium+ | TBD | Baseline needed |
| Audit log coverage | 100% of admin actions | ~30% | Improving |
| Backup restore success rate | 100% | Untested | First drill Q1 |
| Security training completion | 100% of team | 0% | Start Q1 |
| Pen test critical findings | 0 open >30 days | N/A | First test Q2 |
| Incident response time (critical) | <1 hour detection | TBD | Baseline needed |

### 5.3 Board Reporting Cadence

| Frequency | Content | Audience |
|---|---|---|
| **Monthly** | Security metrics dashboard, incident summary | Security Committee |
| **Quarterly** | Threat model update, remediation progress, tabletop exercise results | Full Board |
| **Bi-annual** | Penetration test executive summary, remediation status | Full Board + Investors |
| **Annual** | Red team exercise summary, security roadmap review, budget approval | Full Board |
| **Ad-hoc** | Critical incident notification (<24h), breach disclosure (per LGPD) | Full Board + Legal |

---

## 6. Hiring Plan: Security Team

### Q1 2027: Security Lead (Full-time)

**Role:** Own the security program, lead threat modeling, manage pen test vendors, run tabletop exercises, maintain IRP.
**Requirements:**
- 5+ years application security experience
- Experience with Brazilian LGPD compliance
- Knowledge of cloud-native architectures (GCP, Cloud Run)
- Experience managing external security vendors
- Portuguese fluency
**Salary:** R$18,000–22,000/month
**Budget:** R$240,000/year (including benefits)

### Q2 2027: Security Analyst (Part-time / Contractor)

**Role:** Run automated scans, triage findings, assist with pen test coordination, maintain security documentation.
**Requirements:**
- 3+ years security operations experience
- Experience with SAST/DAST tools
- Knowledge of OWASP Top 10
**Rate:** R$8,000/month (20h/week)
**Budget:** R$96,000/year

### Total Security Team Budget: R$336,000/year

---

## 7. Risk Register

| Risk | Likelihood | Impact | Mitigation | Owner | Status |
|---|---|---|---|---|---|
| Single developer compromise | Medium | Critical | Hire security lead, implement RBAC, audit logging | CEO | In Progress |
| Open Finance token theft | High | Critical | Token vault, encryption, rotation, monitoring | Security Lead | Planned Q2 |
| LGPD fine for sensitive data mishandling | Medium | High | Data classification, encryption, consent tracking | Legal + Security | In Progress |
| Ransomware / data destruction | Low | Critical | Offline backups, restore drills, IRP | DevOps | Planned Q1 |
| WhatsApp auth bypass (SIM swap) | Medium | High | Device fingerprinting, anomaly detection | Backend Eng | Planned Q2 |
| Multi-tenant data leakage | Low | Critical | Tenant isolation tests, code review | QA + Backend | Planned Q1 |
| Supply chain attack (npm) | Low | High | Zero server deps, SAST, dependency audit | DevOps | In Progress |
| Insider data exfiltration | Medium | Critical | Audit logging, dual-control, read-only replica | Security Lead | Planned Q1–Q2 |
| DDoS / availability attack | Medium | Medium | Cloud Armor, rate limiting, CDN | DevOps | Planned Q2 |
| Regulatory change (IVA Dual, LGPD updates) | Medium | Medium | Monitor CONFAZ/ANPD, legal counsel | Legal | Ongoing |

---

## 8. Board Decision Points

### Decision 1: Approve R$350,000 cybersecurity investment for 2027
**Recommendation:** Approve.
**Rationale:** Enterprise tier expansion and Open Finance integration significantly increase attack surface. Current security posture is strong but lacks formalized program, automated testing, and incident response capability. Investment is 5% of projected 2027 revenue and prevents potentially catastrophic breaches.

### Decision 2: Hire Security Lead in Q1 2027
**Recommendation:** Approve.
**Rationale:** Single-developer security model is unsustainable for Enterprise tier. Security Lead owns threat modeling, pen test coordination, IRP maintenance, and compliance. Cannot be effectively outsourced long-term.

### Decision 3: Engage external penetration testing firm for bi-annual tests
**Recommendation:** Approve.
**Rationale:** Internal team cannot objectively test their own work. External perspective identifies blind spots. Budget R$30–50k per engagement is standard for SaaS of this size.

### Decision 4: Implement field-level encryption for sensitive data in Q1 2027
**Recommendation:** Approve.
**Rationale:** LGPD requires appropriate technical measures for sensitive personal data. Health-category expenses are sensitive data under Art. 5º, II. Encryption at rest alone is insufficient against database dumps.

### Decision 5: Establish Security Committee with monthly meetings
**Recommendation:** Approve.
**Rationale:** Security requires ongoing governance, not just periodic audits. Monthly cadence ensures timely response to emerging threats and maintains accountability.

### Decision 6: Approve first red team exercise in Q4 2027
**Recommendation:** Approve.
**Rationale:** Penetration testing finds known vulnerability classes. Red team exercises find unknown attack chains and test incident response under realistic conditions. Essential before scaling to Enterprise clients who expect enterprise-grade security.

### Decision 7: Begin SOC 2 Type I preparation in Q3 2027
**Recommendation:** Approve (conditional on Enterprise traction).
**Rationale:** Enterprise clients (R$5M+ revenue) often require SOC 2 compliance. Starting preparation in Q3 allows certification by Q1 2028 if Enterprise tier reaches 20+ clients. Budget included in Phase 3.

---

## 9. Conclusion

Zappy Core's security foundation is solid: CSP, secrets management, zero server dependencies, and strong authentication controls place it ahead of most Brazilian SME ERPs. However, the Enterprise tier expansion introduces new attack surfaces (Open Finance, marketplaces, multi-tenant complexity) that require a formalized cybersecurity program.

The proposed R$350,000 investment in 2027 establishes:
- **Data protection:** Field-level encryption, LGPD compliance, data classification
- **Attack simulation:** Bi-annual pen tests, annual red team, quarterly tabletop exercises
- **Detection & response:** Audit logging, SAST/DAST, incident response plan, security monitoring
- **Governance:** Security committee, monthly metrics, board reporting

This investment positions Zappy Core to compete with Omie and Conta Azul not just on features and price, but on trust — a decisive factor for Enterprise clients handling millions in financial data.

---

## Appendix A: Reference Standards

- **LGPD** (Lei Geral de Proteção de Dados, Lei 13.709/2018)
- **OWASP Top 10** (2025 edition)
- **NIST Cybersecurity Framework** (v2.0)
- **CBEST** (Cybersecurity Breach Exercise and Simulation Testing)
- **SOC 2 Type I/II** (AICPA Trust Services Criteria)
- **ISO 27001:2022** (Information Security Management)
- **PCI DSS v4.0** (relevant if card data handling expands)

## Appendix B: Vendor Shortlist (Penetration Testing)

| Firm | Specialty | Estimated Cost | Notes |
|---|---|---|---|
| Tempest Security | Brazilian fintech/SaaS | R$40–60k | LGPD expertise, Portuguese reports |
| ISH Tecnologia | Cloud-native applications | R$30–45k | GCP experience |
| Blockbit | SaaS security assessment | R$35–50k | OWASP-focused |
| Cybereason Brazil | Red team + pen test | R$50–80k | Full-scope adversarial |
| KPMG Cybersecurity | SOC 2 + pen test bundle | R$80–120k | Premium, includes compliance prep |

## Appendix C: Incident Response Contact List (Template)

| Role | Name | Phone | Email | Responsibility |
|---|---|---|---|---|
| Incident Commander | TBD | TBD | TBD | Overall coordination |
| Technical Lead | TBD | TBD | TBD | Containment, forensics |
| Legal Counsel | TBD | TBD | TBD | LGPD notification, liability |
| Communications | TBD | TBD | TBD | Client notification, PR |
| ANPD Contact | TBD | TBD | TBD | Regulatory notification |
| Neon Support | TBD | TBD | TBD | Database recovery |
| GCP Support | TBD | TBD | TBD | Infrastructure recovery |
| Pluggy Support | TBD | TBD | TBD | Open Finance token rotation |
| Asaas Support | TBD | TBD | TBD | Payment system isolation |

---

*This document is confidential and intended for internal use only. Distribution restricted to Board members, Security Committee, and designated technical leads.*