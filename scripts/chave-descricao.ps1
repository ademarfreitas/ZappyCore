# Chave que cifra a descrição dos gastos (ver src/cifra.js).
#
# NUNCA imprime a chave. Três casos:
#   1. não existe em lugar nenhum      -> gera, grava no .env.local e no Secret Manager
#   2. existe no Secret Manager, falta  -> copia do Secret Manager para o .env.local
#      no .env.local                       (o .env.local já perdeu linha antes)
#   3. existe nos dois                  -> não faz nada
#
# Nunca cria versão nova de uma chave que já existe: trocar a chave em produção
# deixaria ilegível toda descrição gravada antes. Troca de chave é outra
# operação — criar DESCRICAO_CHAVE_2 — e não é feita por aqui.
#
# Rodar com: npm run chave

$NOME = 'DESCRICAO_CHAVE_1'
$arquivo = Join-Path $PSScriptRoot '..\.env.local'
if (-not (Test-Path $arquivo)) { Write-Output 'Não achei o .env.local.'; exit 1 }

$env:CLOUDSDK_ACTIVE_CONFIG_NAME = 'financas'
$PROJETO_ESPERADO = 'financas-da-casa-2026'
$projeto = (gcloud config get-value project 2>$null)
if ($projeto -ne $PROJETO_ESPERADO) {
  Write-Output "PAREI. Projeto alcançado: $projeto — esperado: $PROJETO_ESPERADO. Nada foi escrito."
  exit 1
}

$local = [bool](Select-String -Path $arquivo -Pattern "^$NOME=.+" -Quiet)
$nuvem = [bool](gcloud secrets describe $NOME --format='value(name)' 2>$null)

if ($local -and $nuvem) {
  Write-Output "$NOME já existe no .env.local e no Secret Manager. Nada a fazer."
  exit 0
}

if ($nuvem -and -not $local) {
  # Recupera sem mostrar: vai direto da nuvem para o arquivo.
  $valor = (gcloud secrets versions access latest --secret=$NOME 2>$null)
  if (-not $valor) { Write-Output "Não consegui ler $NOME do Secret Manager."; exit 1 }
  Add-Content -Path $arquivo -Value "$NOME=$valor" -Encoding utf8
  $valor = $null
  Write-Output "$NOME recuperada do Secret Manager para o .env.local."
  exit 0
}

if ($local -and -not $nuvem) {
  # Existe só aqui: sobe a que existe (não gera outra).
  $linha = (Select-String -Path $arquivo -Pattern "^$NOME=(.+)$").Matches[0].Groups[1].Value.Trim()
  $tmp = New-TemporaryFile
  [IO.File]::WriteAllText($tmp, $linha)
  gcloud secrets create $NOME --replication-policy=automatic --data-file=$tmp 2>$null | Out-Null
  Remove-Item $tmp -Force
  $linha = $null
  Write-Output "$NOME subiu do .env.local para o Secret Manager."
  exit 0
}

# Não existe em lugar nenhum: gera 32 bytes aleatórios.
$bytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$chave = [Convert]::ToBase64String($bytes)
$bytes = $null
$tmp = New-TemporaryFile
[IO.File]::WriteAllText($tmp, $chave)
gcloud secrets create $NOME --replication-policy=automatic --data-file=$tmp 2>$null | Out-Null
$ok = $LASTEXITCODE -eq 0
Remove-Item $tmp -Force
if (-not $ok) { $chave = $null; Write-Output "Falhou ao criar $NOME no Secret Manager. Nada foi gravado no .env.local."; exit 1 }
Add-Content -Path $arquivo -Value "$NOME=$chave" -Encoding utf8
$chave = $null
Write-Output "$NOME gerada e gravada no .env.local e no Secret Manager."
