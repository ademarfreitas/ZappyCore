#!/usr/bin/env bash
# Publica no Cloud Run, mas só no projeto certo.
# Equivalente macOS do publicar.ps1 (PowerShell).
#
# Rodar com: bash scripts/publicar.sh
# Ou, se quiser usar pelo npm: ver package.json "publicar:mac"

set -euo pipefail

PROJETO_ESPERADO='financas-da-casa-2026'
SERVICO='financas'
REGIAO='southamerica-east1'

# A configuração "financas" manda, só neste processo.
export CLOUDSDK_ACTIVE_CONFIG_NAME='financas'

projeto=$(gcloud config get-value project 2>/dev/null || true)

if [ "$projeto" != "$PROJETO_ESPERADO" ]; then
  echo ''
  echo '  PAREI. Nada foi publicado.'
  echo "  Projeto alcançado:  $projeto"
  echo "  Esperado:           $PROJETO_ESPERADO"
  echo ''
  echo '  A configuração "financas" não existe nesta máquina. Crie com:'
  echo '    gcloud config configurations create financas'
  echo "    gcloud config set project $PROJETO_ESPERADO"
  echo ''
  exit 1
fi

echo 'rodando os testes antes de publicar...'
npm run teste
echo ''
echo "publicando $SERVICO em $projeto ($REGIAO)..."

# Segredos obrigatórios (sempre existem no Secret Manager da produção)
SEGREDOS=(
  'WHATSAPP_TOKEN=WHATSAPP_TOKEN:latest'
  'WHATSAPP_PHONE_NUMBER_ID=WHATSAPP_PHONE_NUMBER_ID:latest'
  'WHATSAPP_WABA_ID=WHATSAPP_WABA_ID:latest'
  'WHATSAPP_VERIFY_TOKEN=WHATSAPP_VERIFY_TOKEN:latest'
  'META_APP_SECRET=META_APP_SECRET:latest'
  'DATABASE_URL=DATABASE_URL_APP:latest'
  'DESCRICAO_CHAVE_1=DESCRICAO_CHAVE_1:latest'
  'ANTHROPIC_API_KEY=ANTHROPIC_API_KEY:latest'
  'GROQ_API_KEY=GROQ_API_KEY:latest'
)

# Segredos opcionais: só entram quando existem no Secret Manager
existentes=$(gcloud secrets list --format='value(name.basename())' 2>/dev/null || true)
for s in FOCUS_TOKEN_PRINCIPAL FOCUS_GATILHO_SEGREDO ASAAS_TOKEN ASAAS_WEBHOOK_TOKEN; do
  if echo "$existentes" | grep -qx "$s"; then
    SEGREDOS+=("${s}=${s}:latest")
  fi
done

segredos_arg=$(IFS=','; echo "${SEGREDOS[*]}")

# Variáveis públicas lidas do .env.local (nenhum segredo)
PUBLICAS=(CONTROLADOR_NOME CONTROLADOR_DOCUMENTO CONTATO_EMAIL PRODUTO_NOME RETENCAO_BACKUP_DIAS RETENCAO_LOG_DIAS MODELO_LEITURA MODELO_VOZ WHATSAPP_MODELO_CODIGO WHATSAPP_MODELO_IDIOMA LIMITE_DIARIO ADMIN_EMAILS WHATSAPP_NUMERO_PUBLICO FISCAL_DISPONIVEL ASAAS_AMBIENTE WHATSAPP_MODELO_LEMBRETE)

envs=('GRAPH_VERSAO=v25.0' 'TZ=America/Sao_Paulo' 'LEMBRETES=1')

local_env="$(dirname "$0")/../.env.local"
if [ -f "$local_env" ]; then
  while IFS= read -r linha || [ -n "$linha" ]; do
    if [[ "$linha" =~ ^([A-Z_]+)=(.+)$ ]]; then
      chave="${BASH_REMATCH[1]}"
      valor="${BASH_REMATCH[2]}"
      for p in "${PUBLICAS[@]}"; do
        if [ "$chave" = "$p" ]; then
          envs+=("${chave}=${valor}")
          break
        fi
      done
    fi
  done < "$local_env"
fi

# '^|^' é o separador alternativo do gcloud (nome e documento podem ter vírgula)
env_arg="^|^$(IFS='|'; echo "${envs[*]}")"

nomes=$(printf '%s\n' "${envs[@]}" | cut -d= -f1 | tr '\n' ',' | sed 's/,$//')
echo "configuracoes publicas: $nomes"

gcloud run deploy "$SERVICO" \
  --source . \
  --region "$REGIAO" \
  --allow-unauthenticated \
  --quiet \
  --set-env-vars "$env_arg" \
  --update-secrets "$segredos_arg"