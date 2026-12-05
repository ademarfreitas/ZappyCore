#!/usr/bin/env bash
# Cria commits estruturados por tema para as mudanças acumuladas.
# Rodar no Mac: bash scripts/commit-estruturado.sh
set -euo pipefail

echo "=== Commit 1/3: Certificado Digital A1 + correções de revisão ==="
git add .gitignore CLAUDE.md src/empresa-config.js src/html-empresa.js \
  testes/empresa-config.test.mjs migracoes/085_certificado_a1.sql
git commit -m "feat: aba Certificado Digital (A1) em Minha Empresa

- Nova aba 'Certificado digital (A1)' com upload do .pfx + senha
- Migração 085: colunas certificado_pfx e certificado_senha cifradas (AES-256-GCM)
- Rota /empresa/certificado valida o .pfx antes de salvar (abreCertificado)
- Senha nunca é devolvida à tela; .pfx decifrado só para metadados públicos
- Teste atualizado para 5 abas na navegação de Minha Empresa
- .gitignore protege .env.local.save e *.save
- CLAUDE.md reflete migrações até 084"

echo ""
echo "=== Commit 2/3: Documentação estratégica ==="
git add PLANO-MITIGACAO-RENTABILIDADE.md
git commit -m "docs: plano de mitigação de rentabilidade

Fases 1-4 para sair da margem negativa com 50 clientes + Focus:
reajuste de preços (cenário B), redução de suporte, piloto NFC-e
direta em MG, expansão para 5 UFs e monitoramento de unit economics."

echo ""
echo "=== Commit 3/3: WIP (módulos novos sem testes) ==="
git add src/ativo-fixo.js src/benchmark.js src/crm/predicao.js \
  src/conciliacao-ocr.js src/conciliacao-pix.js src/compras/inteligencia.js \
  src/contabil/otimizacao.js src/analista/acoes.js src/estoque-inteligencia.js \
  src/html-portal-cliente.js src/portal-cliente.js src/previsao-caixa.js \
  migracoes/080_ativo_fixo_depreciacao.sql migracoes/081_benchmark_setorial.sql \
  migracoes/082_portal_cliente.sql migracoes/083_otimizacao_fiscal.sql \
  migracoes/084_reposicao.sql \
  src/html-parceiro-contador.js src/html-pdv.js src/reposicao.js src/servidor.js \
  scripts/publicar.sh
git commit -m "wip: módulos novos e migrações 080-084 (sem testes ainda)

Módulos: ativo-fixo, benchmark, crm/predicao, conciliacao-ocr,
conciliacao-pix, compras/inteligencia, contabil/otimizacao,
analista/acoes, estoque-inteligencia, portal-cliente, previsao-caixa.
Migrações 080-084 correspondentes.
Alterações em html-parceiro-contador, html-pdv, reposicao, servidor.
Script publicar.sh para Mac.

ATENÇÃO: estes módulos não têm testes e não são referenciados pelo
código principal ainda. Publicar apenas após escrever testes e
integrar ao fluxo."

echo ""
echo "=== Pronto! 3 commits criados. ==="
echo "Para publicar: bash scripts/publicar.sh"
echo "Para aplicar migração 085: npm run migrar"