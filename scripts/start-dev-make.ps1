# Axhub Make R&D launcher (Windows).
# State dir: %USERPROFILE%\.axhub-make-dev
# Port: 53818
# Does not touch production (~/.axhub/make , port 53817).

$ErrorActionPreference = 'Stop'

$RepoRoot = 'F:\Cursor\snowind-make'
$DevPort = 53818
$DevHost = '127.0.0.1'
$Url = "http://${DevHost}:${DevPort}"
$env:AXHUB_MAKE_HOME_DIR = Join-Path $env:USERPROFILE '.axhub-make-dev'
$Sandbox = Join-Path $env:USERPROFILE 'AI Prototype\axhub make-dev'
$AdminInfo = Join-Path $env:AXHUB_MAKE_HOME_DIR '.axhub\make\.admin-server-info.json'

function Write-Info([string]$Message) {
  Write-Host "[dev-make] $Message"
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

Write-Info "repo=$RepoRoot"
Write-Info "home=$env:AXHUB_MAKE_HOME_DIR"
Write-Info "Admin UI: $Url"
Write-Info 'production (port 53817) is untouched'

if (-not (Test-Path (Join-Path $RepoRoot 'package.json'))) {
  Write-Info "source repo not found: $RepoRoot"
  exit 1
}

New-Item -ItemType Directory -Force -Path $env:AXHUB_MAKE_HOME_DIR, $Sandbox | Out-Null

Write-Info "release port $DevPort if it is already in use"
Stop-ListenersOnPort -Port $DevPort
Start-Sleep -Seconds 1

if (Test-Path $AdminInfo) {
  Write-Info 'remove stale admin record'
  Remove-Item -Force $AdminInfo
}

Set-Location $RepoRoot

$corepack = Get-Command corepack -ErrorAction SilentlyContinue
if ($corepack) {
  & corepack prepare pnpm@10.20.0 --activate | Out-Null
}

$pnpm = Get-Command pnpm -ErrorAction SilentlyContinue
if (-not $pnpm) {
  Write-Info 'pnpm not found. Install Node.js, then run: corepack prepare pnpm@10.20.0 --activate'
  exit 1
}

if (-not (Test-Path (Join-Path $RepoRoot 'node_modules'))) {
  Write-Info 'installing dependencies...'
  & pnpm install --frozen-lockfile
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

$esbuild = Join-Path $RepoRoot 'node_modules\esbuild\bin\esbuild'
if (Test-Path (Join-Path $RepoRoot 'node_modules\esbuild\package.json')) {
  & node $esbuild --version *> $null
  if ($LASTEXITCODE -ne 0) {
    Write-Info 'rebuild native dependencies (esbuild)'
    & pnpm rebuild esbuild '@parcel/watcher' sharp
  }
}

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

Write-Info 'starting server...'
Write-Info 'browser opens when the admin page is ready. Close this window to stop the R&D server.'
& pnpm server:dev -- --host $DevHost --port $DevPort --no-open
exit $LASTEXITCODE
