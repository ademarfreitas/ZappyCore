# Publica no Cloud Run, mas só no projeto certo.
#
# Rodar com: npm run publicar

$PROJETO_ESPERADO = 'financas-da-casa-2026'
$SERVICO = 'financas'
$REGIAO = 'southamerica-east1'

# A pasta manda, só neste processo. Não altera a configuração ativa da máquina.
$env:CLOUDSDK_ACTIVE_CONFIG_NAME = 'financas'

$projeto = (gcloud config get-value project 2>$null)

if ($projeto -ne $PROJETO_ESPERADO) {
  Write-Output ''
  Write-Output '  PAREI. Nada foi publicado.'
  Write-Output "  Projeto alcançado:  $projeto"
  Write-Output "  Esperado:           $PROJETO_ESPERADO"
  Write-Output ''
  Write-Output '  A configuração "financas" não existe nesta máquina. Crie com:'
  Write-Output '    gcloud config configurations create financas'
  Write-Output "    gcloud config set project $PROJETO_ESPERADO"
  Write-Output ''
  exit 1
}

Write-Output "rodando os testes antes de publicar..."
npm run teste
if ($LASTEXITCODE -ne 0) {
  Write-Output ''
  Write-Output '  PAREI. Teste falhou, nada foi publicado.'
  exit 1
}

# --update-secrets acrescenta e atualiza sem remover o que já está na revisão.
# (--set-secrets substituiria a lista inteira e derrubaria o que faltasse aqui.)
$SEGREDOS = @(
  'WHATSAPP_TOKEN=WHATSAPP_TOKEN:latest',
  'WHATSAPP_PHONE_NUMBER_ID=WHATSAPP_PHONE_NUMBER_ID:latest',
  'WHATSAPP_WABA_ID=WHATSAPP_WABA_ID:latest',
  'WHATSAPP_VERIFY_TOKEN=WHATSAPP_VERIFY_TOKEN:latest',
  'META_APP_SECRET=META_APP_SECRET:latest',
  # o app conecta com o usuário que não mexe em tabela (npm run usuario-app);
  # o dono do banco (DATABASE_URL) fica só para migração, rodada daqui
  'DATABASE_URL=DATABASE_URL_APP:latest',
  'DESCRICAO_CHAVE_1=DESCRICAO_CHAVE_1:latest',
  # leitura de foto/PDF (Claude) e transcrição de áudio (Groq)
  'ANTHROPIC_API_KEY=ANTHROPIC_API_KEY:latest',
  'GROQ_API_KEY=GROQ_API_KEY:latest'
) -join ','
# Notas fiscais (Focus NFe, FISCAL.md): os segredos só entram quando existem no
# Secret Manager (npm run segredos). Sem eles o fiscal funciona do mesmo jeito,
# com os tokens colados na configuração de cada empresa. Referenciar segredo que
# não existe derrubaria o deploy inteiro.
$existentes = @(gcloud secrets list --format='value(name.basename())' 2>$null)
# Assinatura paga (Asaas, ASSINATURA.md): mesma regra — sem os segredos, a página
# de assinatura diz que o pagamento online está sendo ligado.
foreach ($s in @('FOCUS_TOKEN_PRINCIPAL', 'FOCUS_GATILHO_SEGREDO', 'ASAAS_TOKEN', 'ASAAS_WEBHOOK_TOKEN')) {
  if ($existentes -contains $s) { $SEGREDOS += ",$s=${s}:latest" }
}

Write-Output ''
Write-Output "publicando $SERVICO em $projeto ($REGIAO)..."
# Configuracoes PUBLICAS lidas do .env.local (nenhum segredo): quem responde pelo
# servico nos termos e na politica de privacidade, e os prazos declarados nela.
$PUBLICAS = @('CONTROLADOR_NOME','CONTROLADOR_DOCUMENTO','CONTATO_EMAIL','PRODUTO_NOME','RETENCAO_BACKUP_DIAS','RETENCAO_LOG_DIAS','MODELO_LEITURA','MODELO_VOZ','WHATSAPP_MODELO_CODIGO','WHATSAPP_MODELO_IDIOMA','LIMITE_DIARIO','ADMIN_EMAILS','WHATSAPP_NUMERO_PUBLICO','FISCAL_DISPONIVEL','ASAAS_AMBIENTE','WHATSAPP_MODELO_LEMBRETE')
# LEMBRETES=1 só aqui (produção): o lembrete do fim do teste marca no banco o que
# mandou, e o banco é um só — servidor local ou de teste não pode ligar isso.
$envs = @('GRAPH_VERSAO=v25.0', 'TZ=America/Sao_Paulo', 'LEMBRETES=1')
$local = Join-Path $PSScriptRoot '..\.env.local'
if (Test-Path $local) {
  foreach ($linha in Get-Content $local -Encoding UTF8) {
    if ($linha -match '^([A-Z_]+)=(.+)$' -and $PUBLICAS -contains $Matches[1]) { $envs += "$($Matches[1])=$($Matches[2].Trim())" }
  }
}
# '^|^' troca o separador: nome e documento podem ter virgula
$envArg = '^|^' + ($envs -join '|')
Write-Output "configuracoes publicas: $(($envs | ForEach-Object { ($_ -split '=')[0] }) -join ', ')"

gcloud run deploy $SERVICO --source . --region $REGIAO --allow-unauthenticated --quiet `
  --set-env-vars $envArg `
  --update-secrets $SEGREDOS
