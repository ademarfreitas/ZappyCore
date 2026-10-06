# Sobe os valores do .env.local para o Secret Manager do projeto ATIVO.
# Não imprime nenhum valor — só o nome e o que aconteceu com cada um.
#
# Rodar com: npm run segredos

$SEGREDOS = @(
  'WHATSAPP_TOKEN',
  'WHATSAPP_PHONE_NUMBER_ID',
  'WHATSAPP_WABA_ID',
  'WHATSAPP_VERIFY_TOKEN',
  'META_APP_SECRET',
  'DATABASE_URL',
  'ANTHROPIC_API_KEY',
  'GROQ_API_KEY',
  # notas fiscais (FISCAL.md): token principal da conta Focus NFe e o segredo do webhook
  'FOCUS_TOKEN_PRINCIPAL',
  'FOCUS_GATILHO_SEGREDO',
  # assinatura paga (ASSINATURA.md): chave da API do Asaas e o token do webhook
  'ASAAS_TOKEN',
  'ASAAS_WEBHOOK_TOKEN'
)

$arquivo = Join-Path $PSScriptRoot '..\.env.local'
if (-not (Test-Path $arquivo)) {
  Write-Output 'Não achei o .env.local. Copie o .env.example e preencha.'
  exit 1
}

$valores = @{}
foreach ($linha in Get-Content $arquivo) {
  if ($linha -match '^([A-Z_]+)=(.*)$') {
    $nome = $Matches[1]
    $valor = $Matches[2].Trim()
    if ($valor) { $valores[$nome] = $valor }
  }
}

# A PASTA MANDA. Só neste processo: não mexe na configuração ativa da máquina,
# então o terminal do Minha Lida continua como estava.
$env:CLOUDSDK_ACTIVE_CONFIG_NAME = 'financas'

# E confere que deu certo. O Minha Lida usa exatamente os mesmos nomes de
# segredo (WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_WABA_ID,
# WHATSAPP_VERIFY_TOKEN): escrever no projeto errado não daria erro, criaria
# uma versão nova de cada um com os valores deste app, e o Minha Lida passaria
# a responder pelo número errado.
$PROJETO_ESPERADO = 'financas-da-casa-2026'
$projeto = (gcloud config get-value project 2>$null)

if ($projeto -ne $PROJETO_ESPERADO) {
  Write-Output ''
  Write-Output '  PAREI. Nada foi escrito.'
  Write-Output "  Projeto alcançado:  $projeto"
  Write-Output "  Esperado:           $PROJETO_ESPERADO"
  Write-Output ''
  Write-Output '  A configuração "financas" não existe nesta máquina. Crie com:'
  Write-Output '    gcloud config configurations create financas'
  Write-Output "    gcloud config set project $PROJETO_ESPERADO"
  Write-Output ''
  exit 1
}

Write-Output "projeto: $projeto"
Write-Output ''

$existentes = @(gcloud secrets list --format='value(name.basename())' 2>$null)

foreach ($nome in $SEGREDOS) {
  if (-not $valores.ContainsKey($nome)) {
    Write-Output "  --   $nome (vazio no .env.local, pulado)"
    continue
  }
  # WriteAllText não acrescenta quebra de linha. Um \n no fim do token
  # faz a Meta devolver 401 e o erro parece ser de código.
  $tmp = Join-Path $env:TEMP "seg_$nome.txt"
  [IO.File]::WriteAllText($tmp, $valores[$nome])

  if ($existentes -contains $nome) {
    $null = gcloud secrets versions add $nome --data-file="$tmp" 2>$null
    if ($?) { Write-Output "  ok   $nome (versao nova)" } else { Write-Output "  ERRO $nome" }
  } else {
    $null = gcloud secrets create $nome --data-file="$tmp" --replication-policy=automatic 2>$null
    if ($?) { Write-Output "  ok   $nome (criado)" } else { Write-Output "  ERRO $nome" }
  }

  Remove-Item $tmp -Force
}

Write-Output ''
Write-Output 'Pronto. Confira com: gcloud secrets list'
