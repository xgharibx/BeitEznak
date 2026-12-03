<#
.SYNOPSIS
    Project VEIL — Interactive Production & Local Launch Wizard (Windows PowerShell)

.DESCRIPTION
    Safely bootstraps Project VEIL without hardcoding or leaking secrets:
      1. Verifies local toolchain (Node.js 24+, npm, Git, Docker, optional Supabase/Vercel CLIs).
      2. Generates cryptographically secure 64-hex VEIL_VAULT_MASTER_KEY (32 bytes)
         and 64-hex VEIL_OPS_ADMIN_KEY (32 bytes) via .NET RandomNumberGenerator.
      3. Writes app/server/.env (NEVER overwrites an existing .env without explicit confirmation).
      4. Prints exact, copy-pasteable next commands for Local Dev, GitHub, Supabase, Vercel & Docker.

.PARAMETER Force
    Allows overwriting an existing app/server/.env without interactive confirmation.

.PARAMETER ProductionDefaults
    Sets NODE_ENV=production and DEMO_MODE=false in generated app/server/.env
    (defaults to development / DEMO_MODE=true for local quickstart).

.EXAMPLE
    .\scripts\launch-wizard.ps1

.EXAMPLE
    .\scripts\launch-wizard.ps1 -ProductionDefaults
#>

[CmdletBinding()]
param(
    [switch]$Force,
    [switch]$ProductionDefaults
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function New-CryptoHexKey {
    param(
        [int]$ByteLength = 32
    )
    $bytes = New-Object byte[] $ByteLength
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $rng.GetBytes($bytes)
    }
    finally {
        $rng.Dispose()
    }
    return ([System.BitConverter]::ToString($bytes) -replace '-', '').ToLowerInvariant()
}

function Format-MaskedSecret {
    param(
        [string]$Secret
    )
    if ([string]::IsNullOrEmpty($Secret) -or $Secret.Length -lt 12) {
        return '***'
    }
    return "$($Secret.Substring(0, 6))...$($Secret.Substring($Secret.Length - 4)) (len=$($Secret.Length))"
}

function Test-CommandInfo {
    param(
        [string]$CommandName,
        [string[]]$VersionArgs = @('--version')
    )
    $cmd = Get-Command $CommandName -ErrorAction SilentlyContinue
    if (-not $cmd) {
        return [PSCustomObject]@{
            Installed = $false
            Version   = 'not installed'
        }
    }
    try {
        $output = (& $CommandName @VersionArgs 2>&1 | Select-Object -First 1)
        return [PSCustomObject]@{
            Installed = $true
            Version   = ([string]$output).Trim()
        }
    }
    catch {
        return [PSCustomObject]@{
            Installed = $true
            Version   = 'installed (version probe failed)'
        }
    }
}

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$serverDir = Join-Path $repoRoot 'app\server'
$envFilePath = Join-Path $serverDir '.env'

Write-Host ''
Write-Host '======================================================================' -ForegroundColor Cyan
Write-Host '  Project VEIL — Production & Local Launch Wizard (Split-Brain OS)' -ForegroundColor Cyan
Write-Host '======================================================================' -ForegroundColor Cyan
Write-Host "Repository Root : $repoRoot"
Write-Host ''

# ----------------------------------------------------------------------------
# 1. Toolchain Prerequisite Audit
# ----------------------------------------------------------------------------
Write-Host '[1/3] Checking installed toolchain...' -ForegroundColor Yellow

$nodeInfo     = Test-CommandInfo -CommandName 'node' -VersionArgs @('-v')
$npmInfo      = Test-CommandInfo -CommandName 'npm.cmd' -VersionArgs @('-v')
$gitInfo      = Test-CommandInfo -CommandName 'git' -VersionArgs @('--version')
$dockerInfo   = Test-CommandInfo -CommandName 'docker' -VersionArgs @('--version')
$supabaseInfo = Test-CommandInfo -CommandName 'supabase' -VersionArgs @('--version')
$vercelInfo   = Test-CommandInfo -CommandName 'vercel' -VersionArgs @('--version')

$nodeMajor = 0
if ($nodeInfo.Installed -and $nodeInfo.Version -match '^v?(\d+)') {
    $nodeMajor = [int]$Matches[1]
}

$checks = @(
    [PSCustomObject]@{ Tool = 'Node.js (>=24)'; Required = 'Yes';      Status = if ($nodeMajor -ge 24) { 'OK' } elseif ($nodeInfo.Installed) { 'UPGRADE' } else { 'MISSING' }; Details = $nodeInfo.Version }
    [PSCustomObject]@{ Tool = 'npm.cmd';        Required = 'Yes';      Status = if ($npmInfo.Installed) { 'OK' } else { 'MISSING' };                                            Details = $npmInfo.Version }
    [PSCustomObject]@{ Tool = 'Git';            Required = 'Yes';      Status = if ($gitInfo.Installed) { 'OK' } else { 'MISSING' };                                            Details = $gitInfo.Version }
    [PSCustomObject]@{ Tool = 'Docker';         Required = 'Optional'; Status = if ($dockerInfo.Installed) { 'OK' } else { 'MISSING' };                                         Details = $dockerInfo.Version }
    [PSCustomObject]@{ Tool = 'Supabase CLI';   Required = 'Optional'; Status = if ($supabaseInfo.Installed) { 'OK' } else { 'MISSING' };                                       Details = $supabaseInfo.Version }
    [PSCustomObject]@{ Tool = 'Vercel CLI';     Required = 'Optional'; Status = if ($vercelInfo.Installed) { 'OK' } else { 'MISSING' };                                         Details = $vercelInfo.Version }
)

$checks | Format-Table -AutoSize

if (-not $nodeInfo.Installed -or $nodeMajor -lt 24) {
    Write-Warning 'Node.js 24+ is required (Project VEIL uses built-in node:sqlite). Install Node 24 LTS from https://nodejs.org/'
}

# ----------------------------------------------------------------------------
# 2. Cryptographic Key Generation & Safe app/server/.env Provisioning
# ----------------------------------------------------------------------------
Write-Host '[2/3] Provisioning app/server/.env with CSPRNG secrets...' -ForegroundColor Yellow

if (-not (Test-Path $serverDir)) {
    throw "Expected server directory not found at '$serverDir'."
}

$shouldWriteEnv = $true
if ((Test-Path $envFilePath) -and (-not $Force)) {
    Write-Host ''
    Write-Warning "Existing environment file detected: $envFilePath"
    Write-Host 'Overwriting VEIL_VAULT_MASTER_KEY will make existing local encrypted Privacy Vault rows unreadable.' -ForegroundColor Red
    $confirmation = Read-Host "Type 'OVERWRITE' to replace it, or press Enter to keep the existing file"
    if ($confirmation -ne 'OVERWRITE') {
        $shouldWriteEnv = $false
        Write-Host 'Keeping existing app/server/.env untouched.' -ForegroundColor Green
    }
}

if ($shouldWriteEnv) {
    $vaultMasterKey = New-CryptoHexKey -ByteLength 32
    $opsAdminKey    = New-CryptoHexKey -ByteLength 32

    $nodeEnvValue   = if ($ProductionDefaults) { 'production' } else { 'development' }
    $demoModeValue  = if ($ProductionDefaults) { 'false' } else { 'true' }
    $corsValue      = if ($ProductionDefaults) { 'http://localhost:4000' } else { 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173' }
    $generatedUtc   = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')

    $envLines = @(
        "# Project VEIL Server Environment — Generated by scripts/launch-wizard.ps1 ($generatedUtc)"
        '# NEVER commit this file to Git! Back up VEIL_VAULT_MASTER_KEY in your password/KMS vault.'
        'PORT=4000'
        "NODE_ENV=$nodeEnvValue"
        "DEMO_MODE=$demoModeValue"
        'SERVE_CLIENT=false'
        "CORS_ORIGIN=$corsValue"
        ''
        '# REQUIRED IN PRODUCTION: 64 hex chars (32 bytes) for AES-256-GCM Privacy Vault encryption'
        "VEIL_VAULT_MASTER_KEY=$vaultMasterKey"
        ''
        '# RECOMMENDED IN PRODUCTION: 32-byte admin secret protecting /api/ops/* endpoints'
        "VEIL_OPS_ADMIN_KEY=$opsAdminKey"
        ''
        '# OPTIONAL: OpenAI-compatible LLM endpoint (AI Concierge runs 100% deterministically when unset)'
        'LLM_API_KEY='
        'LLM_API_URL=https://api.openai.com/v1/chat/completions'
        'LLM_MODEL=gpt-4o-mini'
    )

    # Write UTF-8 without BOM so dotenv / Node loaders parse cleanly across Windows & Linux
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($envFilePath, ($envLines -join "`n") + "`n", $utf8NoBom)

    Write-Host "Created: $envFilePath" -ForegroundColor Green
    Write-Host "  VEIL_VAULT_MASTER_KEY : $(Format-MaskedSecret -Secret $vaultMasterKey)"
    Write-Host "  VEIL_OPS_ADMIN_KEY    : $(Format-MaskedSecret -Secret $opsAdminKey)"
    Write-Host '  (Raw secrets were written directly to app/server/.env and masked in terminal output.)' -ForegroundColor DarkGray
}

# ----------------------------------------------------------------------------
# 3. Exact Next-Step Launch Commands
# ----------------------------------------------------------------------------
Write-Host ''
Write-Host '[3/3] Next Commands to Launch Project VEIL' -ForegroundColor Yellow
Write-Host ''

Write-Host '--- A) Run Locally & Execute Security / Split-Brain Test Suite ---' -ForegroundColor Cyan
Write-Host @'
cd app
npm.cmd run install:all
npm.cmd test
npm.cmd run dev:server   # Terminal 1 -> http://localhost:4000
npm.cmd run dev:client   # Terminal 2 -> http://localhost:5173 (proxies /api -> :4000)
'@

Write-Host ''
Write-Host '--- B) Push to GitHub & Trigger CI (.github/workflows/ci.yml) ---' -ForegroundColor Cyan
Write-Host @'
git init -b main
git status
git add .
git commit -m "chore: initial Project VEIL production release & split-brain infra"
git remote add origin https://github.com/<YOUR_ORG>/project-veil.git
git push -u origin main
'@

Write-Host ''
Write-Host '--- C) Provision Supabase Split-Brain PostgreSQL (RLS + pg_cron) ---' -ForegroundColor Cyan
Write-Host @'
supabase login
supabase link --project-ref <YOUR_SUPABASE_PROJECT_REF>
$env:SUPABASE_DB_URL = "postgresql://postgres:<DB_PASSWORD>@db.<PROJECT_REF>.supabase.co:5432/postgres?sslmode=require"
psql $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/202612030001_split_brain_init.sql
psql $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/seed.sql
# See supabase/README.md to provision veil_core_app / veil_vault_app & schedule pg_cron TTL eviction.
'@

Write-Host ''
Write-Host '--- D) Run Production Docker Container Locally (Port 4000) ---' -ForegroundColor Cyan
Write-Host @'
# Load secrets from app/server/.env into Docker Compose (DEMO_MODE=true by default; set DEMO_MODE=false for strict prod)
docker compose --env-file app/server/.env up -d --build
docker compose ps
Invoke-RestMethod -Uri "http://127.0.0.1:4000/api/health"
'@

Write-Host ''
Write-Host '--- E) Deploy Frontend to Vercel & Backend via Render Blueprint ---' -ForegroundColor Cyan
Write-Host @'
# 1. Backend: Render Dashboard -> Blueprints -> New Blueprint Instance (auto-reads render.yaml)
# 2. Frontend (update app/client/vercel.json backend URL if needed):
cd app/client
vercel --prod
'@

Write-Host ''
Write-Host 'Full A-to-Z runbook: docs/09-deployment-operations-and-runbook.md' -ForegroundColor Green
Write-Host ''
