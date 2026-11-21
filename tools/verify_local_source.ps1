param([string]$Destination = '')
$ErrorActionPreference = 'Stop'
$sourceRoot = Split-Path $PSScriptRoot -Parent
if (-not $Destination) { $Destination = Join-Path $sourceRoot ('app/.scratch/source-' + [guid]::NewGuid().ToString()) }
$sourceSnapshot = [IO.Path]::GetFullPath($Destination)
$allowedRoot = [IO.Path]::GetFullPath((Join-Path $sourceRoot 'app/.scratch')) + [IO.Path]::DirectorySeparatorChar
if (-not $sourceSnapshot.StartsWith($allowedRoot, [StringComparison]::OrdinalIgnoreCase)) { throw 'Snapshot must be inside app/.scratch/' }
New-Item -ItemType Directory -Path $sourceSnapshot | Out-Null
Push-Location -LiteralPath $sourceRoot
try {
  # Current eligible tree, including untracked implementation, never HEAD alone.
  $sourceFiles = git ls-files --cached --others --exclude-standard
  foreach ($sourceFile in $sourceFiles) {
    if (-not (Test-Path -LiteralPath $sourceFile -PathType Leaf)) { continue }
    git check-ignore --no-index -q -- $sourceFile
    if ($LASTEXITCODE -eq 0) { continue }
    $snapshotTarget = Join-Path $sourceSnapshot $sourceFile
    New-Item -ItemType Directory -Force -Path (Split-Path $snapshotTarget -Parent) | Out-Null
    Copy-Item -LiteralPath $sourceFile -Destination $snapshotTarget
  }
} finally { Pop-Location }
Write-Output ('SOURCE_SNAPSHOT=' + $sourceSnapshot)
foreach ($package in @('app') + (Get-ChildItem -LiteralPath (Join-Path $sourceSnapshot '.opencode/skills') -Directory | Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'cli/package.json') } | ForEach-Object { '.opencode/skills/' + $_.Name + '/cli' })) {
  Push-Location -LiteralPath (Join-Path $sourceSnapshot $package)
  try {
    bun install --frozen-lockfile --ignore-scripts
    if ($LASTEXITCODE -ne 0) { throw ('Install failed: ' + $package) }
    bun run typecheck
    if ($LASTEXITCODE -ne 0) { throw ('Typecheck failed: ' + $package) }
    if ($package -eq 'app' -or (Test-Path -LiteralPath 'tests')) {
      bun test --timeout 30000
      if ($LASTEXITCODE -ne 0) { throw ('Test failed: ' + $package) }
    }
    if ($package -eq 'app') {
      bun run build
      if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
    }
  } finally { Pop-Location }
}
