#!/bin/bash
# Script de publicação completa - Enterprise Tier + Segurança
# Execute do diretório raiz do projeto: bash scripts/publicar-tudo.sh

set -e

echo "=========================================="
echo "🚀 Publicação Completa - Zappy Core"
echo "=========================================="
echo ""

# Verifica se está no diretório correto
if [ ! -f "package.json" ]; then
    echo "❌ Erro: Execute este script do diretório raiz do projeto"
    exit 1
fi

# Verifica se há mudanças não commitadas
if [ -n "$(git status --porcelain)" ]; then
    echo "📦 Fazendo commit das mudanças..."
    git add .
    git commit -m "feat: Enterprise tier + módulos de segurança (criptografia, auditoria, SAST, tenant isolation)"
else
    echo "✅ Nenhuma mudança pendente para commitar"
fi

echo ""
echo "⬆️  Fazendo push para o GitHub..."
git push origin main

echo ""
echo "🗄️  Aplicando migrações 086-090..."
npm run migrar

echo ""
echo "☁️  Fazendo deploy no Cloud Run..."
bash scripts/publicar.sh

echo ""
echo "🔑 Gerando chave de criptografia ENCRYPTION_KEY..."
node -e "import('./src/crypto.js').then(m => console.log(m.generateKey()))" > encryption-key.txt
echo "✅ Chave salva em encryption-key.txt"
echo "⚠️  IMPORTANTE: Adicione esta chave ao Google Secret Manager como 'ENCRYPTION_KEY'"
echo "⚠️  E configure no Cloud Run via: gcloud run services update financas --update-secrets ENCRYPTION_KEY=projects/financas-da-casa-2026/secrets/ENCRYPTION_KEY/versions/latest"

echo ""
echo "=========================================="
echo "✅ Publicação concluída!"
echo "=========================================="
echo ""
echo "Próximos passos:"
echo "1. Adicione a ENCRYPTION_KEY ao Secret Manager"
echo "2. Atualize o Cloud Run para usar a nova secret"
echo "3. Teste o plano Enterprise em produção"
echo "4. Configure a Ademar Imports para o plano Enterprise (se ainda não foi feito)"
echo ""