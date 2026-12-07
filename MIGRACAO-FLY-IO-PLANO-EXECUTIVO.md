# Zappy Core — Plano de Migração Cloud Run → Fly.io (São Paulo)

**Data:** 06 de dezembro de 2026
**Status:** Em execução — Fase 1 (preparação) concluída em 06/12/2026; próxima etapa depende do usuário (criar a app no Fly e o token)

## Progresso da execução

- [x] `Dockerfile` revisado para o Fly (copia também `agente/`, que o PDV serve; comentário de porta atualizado)
- [x] `fly.toml` criado — região `gru`, porta interna 8080, `force_https`, health check em `/saude`, `min_machines_running = 1` (sem cold start)
- [x] `npm run publicar:fly` adicionado ao `package.json` (`fly deploy --remote-only`)
- [x] Workflow `.github/workflows/deploy-fly.yml` criado — testes + SAST + deploy com aprovação obrigatória (environment `production`), espelhando o do Railway
- [x] Usuário: criar a app no Fly (`fly launch --no-deploy` ou pelo painel) e o token `FLY_API_TOKEN`
- [x] Usuário: cadastrar `FLY_API_TOKEN` nos secrets do GitHub e criar o environment `production` com revisão obrigatória
- [x] Importar segredos com `fly secrets` (nunca em log/comando)
- [x] `src/auditoria.js` restaurado para a versão do `main` (causa do crash no boot) e servidor validado localmente
- [x] 2 máquinas em GRU (São Paulo), `shared-cpu-1x@1GB`, `min_machines_running = 1`
- [x] Deploy `fly deploy --remote-only` concluído; DNS `zappycore.fly.dev` verificado
- [x] Validado pelo usuário em 06/12/2026: `/saude` respondendo, `/sandbox` funcionando e velocidade boa (latência GRU → Neon SP dentro do esperado)
- [ ] Corte de DNS e webhooks (Meta, Asaas, Focus NFe) — só com OK explícito
**Decisão de fundo:** permanecer com os dados processados/hospedados no Brasil (LGPD), reduzindo o custo fixo de infraestrutura na fase pré-tração (<50 clientes).

---

## Sumário Executivo

Migrar a hospedagem da aplicação do **Google Cloud Run (sa-east-1, ~US$ 19/mês)** para o **Fly.io na região `gru` (São Paulo, ~US$ 5–10/mês)**, mantendo o banco **Neon Postgres em São Paulo** onde está.

| | Cloud Run (atual) | Fly.io gru (alvo) |
|---|---|---|
| Custo mensal estimado | ~US$ 19 (R$ ~100) | **US$ 5–10 (R$ 27–54)** |
| Latência app → Neon SP | 10–30ms | **10–30ms** (mesma cidade) |
| LGPD | ✅ Processamento no Brasil | ✅ Processamento no Brasil |
| Cold start | Sim (scale to zero) | Nenhum com máquina sempre ligada |
| Deploy | `gcloud run deploy` (source/buildpack) | `flyctl deploy` (Dockerfile) |
| Rollback | Revisão anterior (segundos) | `fly releases rollback` |

**Por que Fly.io e não Railway:** o Railway só tem região nos EUA — o teste de 06/12/2026 mediu **197ms por query** (6,5–19,7× mais lento) e cria risco LGPD material (dados nos EUA, CLOUD Act, sem decisão de adequação da ANPD). O Fly.io tem região em **São Paulo**: mesma latência do cenário atual e dados processados em território nacional, com economia quase igual à do Railway.

**Custo estimado no Fly.io (preços de dez/2026):**

| Item | Configuração | Custo/mês |
|---|---|---|
| Máquina `shared-cpu-1x` | 1 vCPU compartilhado, 512MB–1GB, sempre ligada | **US$ 2,20–5,50** (RAM US$ 6/GB) |
| IPv4 dedicado + SSL | Obrigatório para máquina sempre ligada | ~US$ 2 |
| Volume (disco local, se precisar) | 1–3GB | US$ 0,15–0,45/GB |
| Egress | Intra-América do Sul → Neon SP | ~US$ 0–5 |
| **Total** | | **~US$ 5–10 (R$ 27–54)** |

Economia: **~US$ 10–15/mês (R$ 55–80/mês, ~R$ 660–960/ano)**, mantendo latência e conformidade. Banco Neon e integrações (Meta, Asaas, Focus NFe) não mudam de fornecedor; os segredos saem do Secret Manager para `fly secrets`.

---

## Pré-requisitos (antes de começar)

1. **Backup completo do banco** — `pg_dump "$DATABASE_URL" --format=custom --file=zappycore-backup-$(date +%Y%m%d).dump` (o banco não migra, mas é obrigatório antes de mexer em produção).
2. **Exportar os segredos do Secret Manager** — listar com `gcloud secrets list --project=financas-da-casa-2026` e montar a lista equivalente ao `--update-secrets` do `publicar.ps1`. **Nunca imprimir valores**; montar o arquivo de variáveis localmente e apagar após o deploy.
3. **Conta Fly.io criada** (cartão de crédito obrigatório; plano hobby dá US$ 5 de crédito/mês) e `flyctl` instalado: `brew install flyctl`.
4. **Dockerfile** — o deploy atual é por source (buildpacks do GCP). No Fly precisamos de Dockerfile próprio: base `node:22-slim`, `npm ci --omit=dev`, `CMD ["node", "src/servidor.js"]`, `EXPOSE 8080` (conferir em `src/servidor.js` de onde vem a porta).
5. **Confirmar que o servidor lê a porta do ambiente** — Fly injeta a porta interna 8080. Ajuste pequeno em `src/servidor.js` se necessário.

---

## Passo a passo (4–5 dias úteis; cada etapa só com teste verde)

### Fase 1 — Preparação (dia 1)

1. Escrever `Dockerfile` e `fly.toml` (app, região `gru`, `internal_port = 8080`, `force_https = true`, health check em `GET /saude` — rota já existe).
2. Rodar a imagem localmente (`docker build -t zappycore . && docker run -p 8080:8080 --env-file .env.local zappycore`) e testar login, PDV e webhook em `http://localhost:8080/sandbox`.
3. `npm run teste` verde.

### Fase 2 — App de teste no Fly (dia 2)

4. `fly launch --no-deploy` (app de teste, ex. `zappycore-teste`), `fly secrets import` com as variáveis (sem segredo em log/comando), `fly deploy`.
5. Testar em `https://zappycore-teste.fly.dev/sandbox` — login, bot (webhook apontado para a app de teste com número de teste), PDV e emissão em homologação.
6. Validar latência: rodar `scripts/teste-latencia.mjs` da app Fly gru para o Neon SP (esperado 10–30ms, igual ao Cloud Run).

### Fase 3 — Produção paralela (dias 3–4)

7. Criar a app de produção no Fly (`zappycore`), importar secrets de produção.
8. Apontar um **subdomínio de teste** via `fly certs add` / CNAME para validar SSL e domínio antes do corte.
9. Revisar configuração: 1 máquina mínima sempre ligada (`min_machines_running = 1` — sem cold start; custo já está na conta acima).

### Fase 4 — Corte (dia 5, só com OK explícito do usuário)

10. Último backup, apontar o domínio principal (CNAME para a app Fly) e trocar os webhooks: **Meta (WhatsApp)**, **Asaas** e **Focus NFe** para a nova URL.
11. Monitorar 24–48h: `/saude`, logs (`fly logs`), vendas do PDV, respostas do bot, cobranças do Asaas.
12. **Rollback de volta ao Cloud Run** (manter o serviço GCP ativo por 7 dias): reverter DNS/webhooks e, se preciso, `gcloud run services update-traffic financas --to-revisions <revisão-anterior>=100`.

### Fase 5 — Encerramento (após 7 dias estáveis)

13. Remover webhooks/DNS do Cloud Run, pausar ou apagar o serviço GCP, cancelar cobrança, atualizar `CLAUDE.md`/`INFRA.md`/`README.md` e o `scripts/publicar.sh` (passa a chamar `flyctl deploy`).
14. Commit/push combinado com o usuário.

---

## Checklist de aceite

- [ ] Latência app→Neon ≤ 30ms no p95 (medido da app Fly gru)
- [ ] Login + TOTP funcionando; webhook do bot respondendo < 5s
- [ ] PDV vendendo e sincronizando; cupom impresso
- [ ] Nota fiscal emitindo (callback da Focus NFe OK)
- [ ] Asaas cobrando (webhook de pagamento OK)
- [ ] `npm run teste` e bateria de banco verde
- [ ] Custos no painel do Fly dentro do estimado (US$ 5–10)
- [ ] Rollback testado (reverter DNS/webhooks ao Cloud Run)

## Riscos e mitigação

| Risco | Prob. | Impacto | Mitigação |
|---|---|---|---|
| Diferença de ambiente (buildpack → Docker) | Média | Médio | Fase 2 testa tudo em app de teste antes do corte |
| Falha de webhook pós-corte | Baixa | Alto | Cortar em janela de baixo movimento; manter Cloud Run 7 dias |
| Custo do IPv4 dedicado subir | Baixa | Baixo | Alternativa: auto stop ligado (cold start volta, custo cai) |
| Migrações aplicadas duas vezes | Baixa | Alto | Migrações só pela app de produção; nunca rodar `npm run migrar` nas duas |

## Regras que continuam valendo

Publicar e push só com OK explícito do usuário; teste nunca no dado de produção (esquemas `teste`/`sandbox`); segredos nunca em código/log; migração nova não cita `public`.

---

*Fontes de preço: [Fly.io Pricing](https://fly.io/pricing/) e [Fly.io Resource Pricing](https://docs.fly.io/about/pricing) (dez/2026) — conferir no momento da execução, pois preços mudam.*
