# Creates sinkur role/database using local postgres superuser (Windows EDB install).
# Requires: POSTGRES_PASSWORD in environment (or pass -PostgresPassword).

param(
    [string]$PostgresPassword = $env:POSTGRES_PASSWORD
)

$ErrorActionPreference = "Stop"
$psql = "C:\Program Files\PostgreSQL\16\bin\psql.exe"
$sql = Join-Path $PSScriptRoot "create-sinkur-db.sql"

if (-not $PostgresPassword) {
    Write-Error "Set POSTGRES_PASSWORD in .env or pass -PostgresPassword"
}

if (-not (Test-Path $psql)) {
    Write-Error "psql not found at $psql"
}

$env:PGPASSWORD = $PostgresPassword
& $psql -U postgres -h localhost -d postgres -v ON_ERROR_STOP=1 -f $sql
if ($LASTEXITCODE -ne 0) {
    # Idempotent: role/db may already exist
    Write-Host "Note: if role/database already exists, errors above may be safe to ignore."
}