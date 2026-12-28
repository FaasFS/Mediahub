# Creates the folders to publish. Contains no secrets or personal data. Run again after changing the code:
#   powershell -ExecutionPolicy Bypass -File scripts\release.ps1
#   release\github\mediahub        the source code, for the GitHub repository
#   release\github\release-files   files to attach to the GitHub release
#   release\docker-hub             everything needed to build and upload the Docker image
$ErrorActionPreference = 'Stop'
$project = Split-Path $PSScriptRoot
$repo = Join-Path $project 'release\github\mediahub'
$files = Join-Path $project 'release\github\release-files'
$hub = Join-Path $project 'release\docker-hub'
$zip = Join-Path $project 'release\MediaHub-windows-x64.zip'

function Copy-Mirror([string]$from, [string]$to, [string[]]$options) {
  robocopy $from $to /MIR /NFL /NDL /NJH /NJS /NP @options | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "Copying $from failed" }
}

# .git is skipped, so the history of an already published folder stays.
Copy-Mirror $project $repo @('/XD', 'node_modules', '.next', 'dist', 'generated', 'release', '.cache', '.git', '.claude', '.vscode', 'backups', '/XF', '.env', '*.tsbuildinfo', 'next-env.d.ts')

New-Item -ItemType Directory -Force $hub, $files | Out-Null
foreach ($dir in 'src', 'prisma') { Copy-Mirror "$repo\$dir" "$hub\$dir" @() }
foreach ($file in '.dockerignore', '.env.example', 'docker-compose.yml', 'Dockerfile', 'next.config.mjs', 'package.json', 'package-lock.json', 'postcss.config.mjs', 'prisma.config.ts', 'tsconfig.json') {
  Copy-Item "$repo\$file" $hub
}
Copy-Item "$repo\docker\publish.cmd" $hub
Copy-Item "$repo\docker\DOCKERHUB.md" "$hub\README.md"

if (Test-Path $zip) {
  Copy-Item $zip $files
  $hash = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower()
  [IO.File]::WriteAllText("$files\SHA256SUMS.txt", "$hash  MediaHub-windows-x64.zip`n")
} else { Write-Warning 'There is no Windows zip yet. Run windows\build.ps1 first to include it.' }

$secret = Get-ChildItem $repo, $hub -Recurse -Force -File | Where-Object { $_.Name -like '.env*' -and $_.Name -ne '.env.example' }
if ($secret) { throw "Do not publish these: $($secret.FullName -join ', ')" }
"Done: $repo, $files and $hub"
