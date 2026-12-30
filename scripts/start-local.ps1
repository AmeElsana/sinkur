$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
Set-Location $root
$version = 'v22.24.0'
$arch = 'x64'
if (-not [Environment]::Is64BitOperatingSystem) { throw 'Sinkur requires 64-bit Windows.' }
$state = Join-Path $env:LOCALAPPDATA 'Sinkur'
$runtime = Join-Path $state 'runtime'
$nodeName = "node-$version-win-$arch"
$nodeDir = Join-Path $runtime $nodeName
$node = Join-Path $nodeDir 'node.exe'
New-Item -ItemType Directory -Path $runtime -Force | Out-Null
if (-not (Test-Path $node)) {
  Write-Host 'Preparing the private Sinkur runtime (first launch only)...'
  $url = "https://nodejs.org/dist/$version"
  $archive = "$nodeName.zip"
  $tmp = Join-Path $runtime $archive
  $manifest = (Invoke-WebRequest -Uri "$url/SHASUMS256.txt" -UseBasicParsing).Content
  $match = $manifest -split "`n" | Where-Object { $_ -match "\s$([regex]::Escape($archive))\s*$" } | Select-Object -First 1
  if (-not $match) { throw 'Could not verify the Node runtime.' }
  $expected = ($match -split '\s+')[0]
  Invoke-WebRequest -Uri "$url/$archive" -OutFile $tmp -UseBasicParsing
  if ((Get-FileHash $tmp -Algorithm SHA256).Hash.ToLower() -ne $expected.ToLower()) { throw 'Runtime download checksum did not match. No files were executed.' }
  Expand-Archive -Path $tmp -DestinationPath $runtime -Force
  Remove-Item $tmp
}
$tools = Join-Path $runtime 'tools'
$pnpm = Join-Path $tools 'node_modules/pnpm/bin/pnpm.cjs'
if (-not (Test-Path $pnpm) -or -not (Test-Path (Join-Path $tools "node_modules/embedded-postgres"))) {
  Write-Host 'Preparing the package installer...'
  New-Item -ItemType Directory -Path $tools -Force | Out-Null
  & $node (Join-Path $nodeDir 'node_modules/npm/bin/npm-cli.js') install --prefix $tools --cache (Join-Path $runtime "npm-cache") --no-save --no-audit --no-fund pnpm@9.15.0 embedded-postgres@16.16.0-beta.19
  if ($LASTEXITCODE -ne 0) { throw 'Could not prepare the package installer.' }
}
$env:PATH = "$nodeDir;$env:PATH"
$env:SINKUR_DATA_DIR = $state
$env:NEXT_TELEMETRY_DISABLED = '1'
& $node (Join-Path $root 'scripts/local-launcher.mjs') $pnpm
if ($LASTEXITCODE -ne 0) { throw 'Sinkur could not start. See the message above for details.' }
