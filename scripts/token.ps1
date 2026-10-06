# Depois de colar um token novo no .env.local: manda para o Secret Manager,
# cria uma revisão nova (sem reconstruir a imagem) e confere.
#
# Rodar com: npm run token
#
# Por que a revisão nova: o Cloud Run injeta o segredo quando a instância sobe.
# Trocar o valor no Secret Manager não muda quem já está rodando.

$PROJETO_ESPERADO = 'financas-da-casa-2026'
$SERVICO = 'financas'
$REGIAO = 'southamerica-east1'

$env:CLOUDSDK_ACTIVE_CONFIG_NAME = 'financas'
$projeto = (gcloud config get-value project 2>$null)
if ($projeto -ne $PROJETO_ESPERADO) {
  Write-Output "  PAREI. Projeto alcançado: $projeto (esperado $PROJETO_ESPERADO)"
  exit 1
}

Write-Output '1/3 mandando o segredo...'
powershell -ExecutionPolicy Bypass -File "$PSScriptRoot\segredos.ps1" | Select-String 'WHATSAPP_TOKEN'

Write-Output ''
Write-Output '2/3 criando revisão nova (sem reconstruir)...'
$null = gcloud run services update $SERVICO --region $REGIAO --quiet `
  --update-secrets "WHATSAPP_TOKEN=WHATSAPP_TOKEN:latest" 2>$null
if ($?) { Write-Output '    ok' } else { Write-Output '    FALHOU'; exit 1 }

Write-Output ''
Write-Output '3/3 conferindo...'
node --env-file=.env.local "$PSScriptRoot\diagnostico.mjs"
