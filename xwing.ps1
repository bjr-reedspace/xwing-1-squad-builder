<#
.SYNOPSIS
  Start, stop, inspect, or test the X-Wing Squad Builder Docker stack locally.

.EXAMPLE
  .\xwing.ps1 start              # Start dev stack (API + Vite at http://localhost:5173)
  .\xwing.ps1 start -Mode prod   # Start prod stack (API + Nginx at http://localhost:8080)
  .\xwing.ps1 start -Build       # Rebuild images before starting
  .\xwing.ps1 stop               # Stop containers (preserves SQLite database volume)
  .\xwing.ps1 status             # Show container status
  .\xwing.ps1 logs               # Follow container logs
  .\xwing.ps1 test               # Run verify (Vitest/tsc/build) and Playwright E2E suites
#>
[CmdletBinding()]
param(
  [Parameter(Position = 0)]
  [ValidateSet('start', 'stop', 'restart', 'status', 'logs', 'test')]
  [string]$Action = 'start',

  [ValidateSet('dev', 'prod')]
  [string]$Mode = 'dev',

  [switch]$Build
)

$ErrorActionPreference = 'Stop'
$ComposeFile = Join-Path $PSScriptRoot 'compose.yaml'

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Write-Error 'Docker CLI not found. Install and start Docker Desktop first.'
}

docker info --format '{{.ServerVersion}}' *> $null
if ($LASTEXITCODE -ne 0) {
  Write-Error 'Docker daemon is not running. Start Docker Desktop and try again.'
}

$services = if ($Mode -eq 'prod') { @('api', 'web') } else { @('api', 'dev') }
$url = if ($Mode -eq 'prod') { 'http://localhost:8080' } else { 'http://localhost:5173' }

switch ($Action) {
  'start' {
    $args = @('compose', '-f', $ComposeFile, 'up', '-d')
    if ($Build) { $args += '--build' }
    $args += $services
    & docker @args
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    Write-Host "X-Wing Squad Builder ($Mode) is running at $url" -ForegroundColor Green
  }

  'stop' {
    & docker compose -f $ComposeFile stop
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    Write-Host 'X-Wing Squad Builder stopped (database volume preserved).' -ForegroundColor Yellow
  }

  'restart' {
    & docker compose -f $ComposeFile stop
    $args = @('compose', '-f', $ComposeFile, 'up', '-d')
    if ($Build) { $args += '--build' }
    $args += $services
    & docker @args
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    Write-Host "X-Wing Squad Builder ($Mode) restarted at $url" -ForegroundColor Green
  }

  'status' {
    & docker compose -f $ComposeFile ps
  }

  'logs' {
    & docker compose -f $ComposeFile logs -f @services
  }

  'test' {
    & docker compose -f $ComposeFile run --rm verify
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    & docker compose -f $ComposeFile run --rm e2e
    exit $LASTEXITCODE
  }
}
