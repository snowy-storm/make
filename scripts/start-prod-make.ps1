# Axhub Make production launcher (Windows).
# Code: GitHub release snowy-storm/make v0.1.2
#       %USERPROFILE%\.axhub\runtimes\make-v0.1.2
# State: %USERPROFILE%\.axhub\make   (AXHUB_MAKE_HOME_DIR must stay unset)
# Port: 53817
# Does not touch R&D (%USERPROFILE%\.axhub-make-dev , port 53818).

$ErrorActionPreference = 'Stop'

$ProdPort = 53817
$ProdHost = '0.0.0.0'
$Url = "http://localhost:${ProdPort}"
$Runtime = Join-Path $env:USERPROFILE '.axhub\runtimes\make-v0.1.2'
$ProdHome = Join-Path $env:USERPROFILE '.axhub\make'
$AdminInfo = Join-Path $ProdHome '.admin-server-info.json'

if (Test-Path Env:AXHUB_MAKE_HOME_DIR) {
  Remove-Item Env:AXHUB_MAKE_HOME_DIR
}

function Write-Info([string]$Message) {
  Write-Host "[prod-make] $Message"
}

function Stop-ListenersOnPort([int]$Port) {
  $processIds = New-Object System.Collections.Generic.List[int]
  foreach ($line in (& netstat.exe -ano)) {
    if ($line -match (":$Port\s+\S+\s+LISTENING\s+(\d+)\s*$")) {
      $processId = [int]$Matches[1]
      if ($processId -gt 0 -and -not $processIds.Contains($processId)) {
        $processIds.Add($processId)
      }
    }
  }
  foreach ($processId in $processIds) {
    Write-Info "stop PID $processId on port $Port"
    & taskkill.exe /PID $processId /T /F | Out-Null
  }
}

Write-Info 'release=v0.1.2 (https://github.com/snowy-storm/make/releases/tag/v0.1.2)'
Write-Info "runtime=$Runtime"
Write-Info "home=$ProdHome"
Write-Info "Admin UI: $Url"
Write-Info 'R&D (port 53818) is untouched'

if (-not (Test-Path (Join-Path $Runtime 'package.json'))) {
  Write-Info "production runtime not found: $Runtime"
  exit 1
}

$node = Get-Command node -ErrorAction SilentlyContinue
$pnpm = Get-Command pnpm -ErrorAction SilentlyContinue
if (-not $node -or -not $pnpm) {
  Write-Info 'node or pnpm not found.'
  exit 1
}

Write-Info "release port $ProdPort if it is already in use"
Stop-ListenersOnPort -Port $ProdPort
Start-Sleep -Seconds 1

if (Test-Path $AdminInfo) {
  Write-Info 'remove stale admin record'
  Remove-Item -Force $AdminInfo
}

Set-Location $Runtime

$openScript = @"
`$ProgressPreference = 'SilentlyContinue'
`$url = '$Url'
for (`$i = 0; `$i -lt 90; `$i++) {
  try {
    `$response = Invoke-WebRequest -Uri `$url -UseBasicParsing -TimeoutSec 3
    if (`$response.StatusCode -ge 200 -and `$response.StatusCode -lt 500) {
      Start-Process `$url
      exit 0
    }
  } catch {}
  Start-Sleep -Seconds 2
}
exit 1
"@
$encodedOpen = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($openScript))
Start-Process -WindowStyle Hidden -FilePath "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -ArgumentList @(
  '-NoProfile',
  '-EncodedCommand',
  $encodedOpen
)

Write-Info 'starting v0.1.2...'
Write-Info 'browser opens when the admin page is ready. Close this window to stop the production server.'
& pnpm exec tsx src/server/cli.ts --host $ProdHost --port $ProdPort --no-open
exit $LASTEXITCODE
