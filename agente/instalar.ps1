# Zappy Agente - instalador (Windows 10/11)
#
# O que faz:
#   1. instala o Node.js LTS (pelo winget) se ainda nao houver;
#   2. copia o zappy-agente.mjs para %LOCALAPPDATA%\ZappyAgente;
#   3. liga o agente sempre que o Windows abrir (tarefa agendada, sem janela);
#   4. inicia o agente agora.
#
# Como usar: deixe este arquivo e o zappy-agente.mjs na mesma pasta,
# clique com o botao direito aqui -> "Executar com o PowerShell".
# Para remover: .\instalar.ps1 -Remover

param([switch]$Remover)
$ErrorActionPreference = 'Stop'
$destino = Join-Path $env:LOCALAPPDATA 'ZappyAgente'
$tarefa = 'Zappy Agente'

if ($Remover) {
  Unregister-ScheduledTask -TaskName $tarefa -Confirm:$false -ErrorAction SilentlyContinue
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*zappy-agente.mjs*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
  Write-Host 'Zappy Agente removido. (A pasta' $destino 'ficou: apague se quiser.)'
  exit 0
}

$origem = Join-Path $PSScriptRoot 'zappy-agente.mjs'
if (-not (Test-Path $origem)) { Write-Host 'Coloque o zappy-agente.mjs na mesma pasta deste instalador.' -ForegroundColor Red; Read-Host 'Enter para sair'; exit 1 }

# 1. Node.js
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) {
  Write-Host 'Instalando o Node.js (necessario para o agente)...'
  winget install --id OpenJS.NodeJS.LTS -e --silent --accept-package-agreements --accept-source-agreements
  $env:Path = [System.Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [System.Environment]::GetEnvironmentVariable('Path', 'User')
  $node = (Get-Command node -ErrorAction SilentlyContinue).Source
  if (-not $node) { $node = Join-Path $env:ProgramFiles 'nodejs\node.exe' }
  if (-not (Test-Path $node)) { Write-Host 'Nao consegui instalar o Node.js. Instale em https://nodejs.org (versao LTS) e rode de novo.' -ForegroundColor Red; Read-Host 'Enter para sair'; exit 1 }
}

# 2. arquivos
New-Item -ItemType Directory -Force $destino | Out-Null
Copy-Item $origem (Join-Path $destino 'zappy-agente.mjs') -Force
$vbs = Join-Path $destino 'iniciar.vbs'
$linha = 'CreateObject("WScript.Shell").Run """' + $node + '"" ""' + (Join-Path $destino 'zappy-agente.mjs') + '""", 0, False'
Set-Content -Path $vbs -Value $linha -Encoding ASCII

# 3. liga no login (sem janela)
$acao = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ('"' + $vbs + '"')
$gatilho = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$conf = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit 0 -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName $tarefa -Action $acao -Trigger $gatilho -Settings $conf -Description 'Impressora e gaveta do PDV do Zappy Core' -Force | Out-Null

# 4. inicia agora (para o que estiver rodando antes)
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*zappy-agente.mjs*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Start-Process wscript.exe -ArgumentList ('"' + $vbs + '"')
Start-Sleep -Seconds 2
try {
  $s = Invoke-RestMethod -Uri 'http://127.0.0.1:17890/status' -TimeoutSec 5
  Write-Host ('Zappy Agente ' + $s.versao + ' ligado.') -ForegroundColor Green
  Write-Host 'Abra o PDV -> Mais -> Impressora e gaveta, escolha a impressora e imprima um teste.'
} catch {
  Write-Host 'O agente foi instalado, mas ainda nao respondeu. Reinicie o computador e confira em PDV -> Impressora e gaveta.' -ForegroundColor Yellow
}
Read-Host 'Enter para fechar'
