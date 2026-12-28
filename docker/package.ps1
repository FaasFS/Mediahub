# Creates release\mediahub-docker, a folder to copy to a Docker host. Run again after changing the code:
#   powershell -ExecutionPolicy Bypass -File docker\package.ps1
# An existing .env in that folder is kept, because new secrets would lock you out of the old data.
$ErrorActionPreference = 'Stop'
$project = Split-Path $PSScriptRoot
$out = Join-Path $project 'release\mediahub-docker'
$utf8 = New-Object Text.UTF8Encoding $false

function New-Secret([int]$bytes) {
  $b = New-Object byte[] $bytes
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  -join ($b | ForEach-Object { $_.ToString('x2') })
}

New-Item -ItemType Directory -Force $out | Out-Null
foreach ($dir in 'src', 'prisma') {
  robocopy "$project\$dir" "$out\$dir" /MIR /XD generated /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "Copying $dir failed" }
}
foreach ($file in '.dockerignore', 'docker-compose.yml', 'Dockerfile', 'next.config.mjs', 'package.json', 'package-lock.json', 'postcss.config.mjs', 'prisma.config.ts', 'tsconfig.json') {
  Copy-Item "$project\$file" $out
}
Copy-Item "$PSScriptRoot\README.md" $out

if (-not (Test-Path "$out\.env")) {
  $text = [IO.File]::ReadAllText("$project\.env.example").Replace("`r`n", "`n")
  $text = $text.Replace('# Copy to .env and fill in. Never commit .env.', "# Ready to use. Set APP_URL to your server's address. Keep this file private: it holds your secrets.")
  $text = $text -replace '(?m)^APP_URL=.*$', 'APP_URL=http://localhost:3000'
  $text = $text -replace '(?m)^# openssl rand -hex 24.*$', '# These two were generated for you. Do not change them after the first start.'
  $text = $text -replace '(?m)^# openssl rand -hex 32.*$', '# Encrypts stored API keys. Back it up!'
  $text = $text -replace '(?m)^POSTGRES_PASSWORD=$', "POSTGRES_PASSWORD=$(New-Secret 24)"
  $text = $text -replace '(?m)^ENCRYPTION_KEY=$', "ENCRYPTION_KEY=$(New-Secret 32)"
  if ($text -notmatch '(?m)^POSTGRES_PASSWORD=[0-9a-f]{48}$' -or $text -notmatch '(?m)^ENCRYPTION_KEY=[0-9a-f]{64}$') { throw 'Could not fill in the secrets' }
  [IO.File]::WriteAllText("$out\.env", $text, $utf8)
}
"Done: $out"
