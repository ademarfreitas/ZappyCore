# Mostra os logs do serviço no Cloud Run, sempre do projeto certo.
#
# Rodar com: npm run logs

$PROJETO_ESPERADO = 'financas-da-casa-2026'
$SERVICO = 'financas'
$REGIAO = 'southamerica-east1'
$QUANTAS = if ($args[0]) { $args[0] } else { 40 }

# A pasta manda, só neste processo.
$env:CLOUDSDK_ACTIVE_CONFIG_NAME = 'financas'

$projeto = (gcloud config get-value project 2>$null)
if ($projeto -ne $PROJETO_ESPERADO) {
  Write-Output "  PAREI. Projeto alcançado: $projeto (esperado $PROJETO_ESPERADO)"
  exit 1
}

gcloud run services logs read $SERVICO --region $REGIAO --limit $QUANTAS
