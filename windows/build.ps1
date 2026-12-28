# Builds release\MediaHub and release\MediaHub-windows-x64.zip. Needs only Windows and an internet connection:
#   powershell -ExecutionPolicy Bypass -File windows\build.ps1
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = 'Tls12'

$project = Split-Path $PSScriptRoot
$cache = Join-Path $PSScriptRoot '.cache'
$work = Join-Path $cache 'work'
$out = Join-Path $project 'release\MediaHub'
$zip = Join-Path $project 'release\MediaHub-windows-x64.zip'

# Pinned by checksum, so every build contains exactly these files.
$parts = @{
  node     = @{ url = 'https://nodejs.org/dist/v24.24.0/node-v24.24.0-win-x64.zip'; sha = '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc' }
  postgres = @{ url = 'https://get.enterprisedb.com/postgresql/postgresql-17.12-1-windows-x64-binaries.zip'; sha = 'a2cd8a774389347b70be7748ac4a37ef43cb6ee539c5fc3e85ae264b15e4a04c' }
  redis    = @{ url = 'https://github.com/redis-windows/redis-windows/releases/download/8.12.2/Redis-8.12.2-Windows-x64-msys2.zip'; sha = '885bbe7c561448d65b7330a74b173a215a9003ef6299eaf765d6e0f9f775c16a' }
  # Microsoft's Visual C++ runtime. PostgreSQL needs it, and not every PC has it.
  vcredist = @{ url = 'https://download.visualstudio.microsoft.com/download/pr/ced55bd0-7b56-4221-832d-ba87f2f40e8c/CC0FF0EB1DC3F5188AE6300FAEF32BF5BEEBA4BDD6E8E445A9184072096B713B/VC_redist.x64.exe'; sha = 'cc0ff0eb1dc3f5188ae6300faef32bf5beeba4bdd6e8e445a9184072096b713b' }
}

function Invoke-Checked([string]$what, [scriptblock]$run) {
  Write-Host "== $what"
  # Tools such as npm write ordinary notes to stderr; only the exit code counts.
  $ErrorActionPreference = 'Continue'
  & $run
  if ($LASTEXITCODE -ne 0) { throw "$what failed (exit code $LASTEXITCODE)" }
}
function Copy-Tree([string]$from, [string]$to, [string[]]$options = @()) {
  robocopy $from $to /E /NFL /NDL /NJH /NJS /NP /MT:16 @options | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "Copying $from failed" }
}

# The redistributable is an installer with cabinet files inside. The DLLs are taken out without installing anything.
function Expand-VcRuntime([string]$installer, [string]$to) {
  $names = 'vcruntime140.dll', 'vcruntime140_1.dll', 'msvcp140.dll'
  $temp = "$to.cabs"
  New-Item -ItemType Directory -Force $temp, $to | Out-Null
  $bytes = [IO.File]::ReadAllBytes($installer)
  $text = [Text.Encoding]::GetEncoding(28591).GetString($bytes)
  $at = 0
  while (($at = $text.IndexOf("MSCF`0`0`0`0", $at, [StringComparison]::Ordinal)) -ge 0) {
    $size = [BitConverter]::ToUInt32($bytes, $at + 8)
    if ($at + $size -gt $bytes.Length) { $at += 4; continue }
    $cab = [byte[]]::new($size)
    [Array]::Copy($bytes, $at, $cab, 0, $size)
    [IO.File]::WriteAllBytes("$temp\$at.cab", $cab)
    New-Item -ItemType Directory -Force "$temp\$at" | Out-Null
    expand.exe "$temp\$at.cab" '-F:*' "$temp\$at" | Out-Null
    $at += $size
  }
  foreach ($inner in Get-ChildItem $temp -Directory | Get-ChildItem -File) {
    foreach ($name in $names) { expand.exe $inner.FullName "-F:${name}_amd64" $to | Out-Null }
  }
  foreach ($name in $names) {
    Move-Item "$to\${name}_amd64" "$to\$name"
    if ((Get-AuthenticodeSignature "$to\$name").Status -ne 'Valid') { throw "$name has no valid Microsoft signature" }
  }
  Remove-Item -Recurse -Force $temp
}

New-Item -ItemType Directory -Force $cache | Out-Null
foreach ($name in $parts.Keys) {
  $file = Join-Path $cache "$name.zip"
  if (-not (Test-Path $file)) {
    Write-Host "== Downloading $name"
    Invoke-WebRequest $parts[$name].url -OutFile "$file.part" -UseBasicParsing
    Move-Item "$file.part" $file
  }
  if ((Get-FileHash $file -Algorithm SHA256).Hash -ne $parts[$name].sha) { throw "$file has the wrong checksum. Delete it and try again." }
  $dir = Join-Path $cache $name
  if (-not (Test-Path $dir)) {
    Write-Host "== Extracting $name"
    New-Item -ItemType Directory -Force "$dir.part" | Out-Null
    # tar ships with Windows and is far faster than Expand-Archive
    if ($name -eq 'vcredist') { Expand-VcRuntime $file "$dir.part" }
    else { Invoke-Checked "Extract $name" { tar.exe -xf $file -C "$dir.part" } }
    # Antivirus may still be reading the new files. A rename is all or nothing, so it is safe to repeat.
    for ($try = 1; ; $try++) {
      try { [IO.Directory]::Move("$dir.part", $dir); break }
      catch { if ($try -eq 30) { throw }; Start-Sleep -Seconds 1 }
    }
  }
}
$node = (Get-ChildItem "$cache\node" -Directory)[0].FullName
$redis = (Get-ChildItem "$cache\redis" -Recurse -Filter redis-server.exe)[0].DirectoryName
$env:Path = "$node;$env:Path"

# Built from a copy, so the project folder stays free of build output.
Write-Host '== Copying source'
Copy-Tree $project $work @('/PURGE', '/XD', 'node_modules', '.next', 'dist', 'generated', 'release', '.cache', '.git', 'backups', '/XF', '.env')
Push-Location $work
try {
  Invoke-Checked 'Install packages' { npm.cmd ci --no-fund --no-audit --loglevel=error }
  Invoke-Checked 'Generate database client' { npx.cmd prisma generate }
  $env:NEXT_OUTPUT = 'standalone'
  $env:NEXT_TELEMETRY_DISABLED = '1'
  if (Test-Path .next) { Remove-Item -Recurse -Force .next }
  Invoke-Checked 'Build web' { npx.cmd next build }
  $env:NEXT_OUTPUT = $null
  # Self-contained files: no node_modules needed for the worker or the launcher.
  Invoke-Checked 'Build worker and launcher' { node windows\bundle.mjs }

  if (Test-Path $out) { Remove-Item -Recurse -Force $out }
  New-Item -ItemType Directory -Force "$out\app", "$out\runtime" | Out-Null
  Write-Host '== Assembling'
  if (-not (Test-Path '.next\standalone\server.js')) { throw 'The web build has an unexpected layout: server.js is missing' }
  Copy-Tree '.next\standalone' "$out\app\web"
  Copy-Tree '.next\static' "$out\app\web\.next\static"
  Copy-Tree 'prisma\migrations' "$out\app\migrations"
  Copy-Item dist\worker.mjs, dist\launcher.mjs "$out\app"

  # Next.js writes the build folder into its settings. Nothing reads it at run time, and it can contain a user name.
  $utf8 = New-Object Text.UTF8Encoding $false
  foreach ($file in Get-ChildItem "$out\app" -Recurse -Force -File) {
    $text = [IO.File]::ReadAllText($file.FullName)
    $clean = $text
    foreach ($folder in $work, $project) {
      foreach ($slash in '\\', '\', '/') { $clean = $clean -replace [regex]::Escape($folder.Replace('\', $slash)), "C:${slash}mediahub" }
    }
    if ($clean -ne $text) { [IO.File]::WriteAllText($file.FullName, $clean, $utf8) }
    if ($clean.IndexOf($env:USERPROFILE.Replace('\', '\\'), [StringComparison]::OrdinalIgnoreCase) -ge 0 -or $clean.IndexOf($env:USERPROFILE, [StringComparison]::OrdinalIgnoreCase) -ge 0) { throw "$($file.FullName) contains your user folder" }
  }
}
finally { Pop-Location; $env:NEXT_OUTPUT = $null }

Copy-Item "$node\node.exe" "$out\runtime"
Copy-Item "$node\LICENSE" "$out\runtime\LICENSE-node.txt"
Copy-Tree "$cache\postgres\pgsql\bin" "$out\postgres\bin" @('/XF', '*wx*', 'stackbuilder*', 'psql*')
Copy-Item "$cache\vcredist\*.dll" "$out\postgres\bin"
Copy-Tree "$cache\postgres\pgsql\lib" "$out\postgres\lib" @('/XF', '*.lib', '*.a', '/XD', 'pkgconfig', 'bitcode', 'cmake')
Copy-Tree "$cache\postgres\pgsql\share" "$out\postgres\share" @('/XD', 'doc', 'man', 'locale')
Get-ChildItem "$cache\postgres\pgsql" -File -Filter '*license*' | Copy-Item -Destination "$out\postgres"
New-Item -ItemType Directory -Force "$out\redis" | Out-Null
Copy-Item "$redis\redis-server.exe", "$redis\*.dll" "$out\redis"
Get-ChildItem $redis -File | Where-Object Name -match 'license' | Copy-Item -Destination "$out\redis"
Copy-Item "$PSScriptRoot\config.example.env", "$PSScriptRoot\README.txt" $out

Write-Host '== Building MediaHub.exe'
Add-Type -AssemblyName System.Drawing
$bmp = New-Object Drawing.Bitmap 256, 256
$g = [Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = 'AntiAlias'
$g.Clear([Drawing.Color]::FromArgb(20, 23, 28))
$pen = New-Object Drawing.Pen ([Drawing.Color]::FromArgb(245, 165, 36)), 28
$pen.LineJoin = 'Round'; $pen.StartCap = 'Round'; $pen.EndCap = 'Round'
$g.DrawLines($pen, [Drawing.Point[]]@((New-Object Drawing.Point 72, 184), (New-Object Drawing.Point 72, 72), (New-Object Drawing.Point 128, 136), (New-Object Drawing.Point 184, 72), (New-Object Drawing.Point 184, 184)))
$g.Dispose()
$png = New-Object IO.MemoryStream
$bmp.Save($png, [Drawing.Imaging.ImageFormat]::Png)
$ico = New-Object IO.BinaryWriter ([IO.File]::Create("$work\icon.ico"))
# ICO header with a single 256x256 PNG image
$ico.Write([byte[]](0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0, 32, 0)); $ico.Write([int]$png.Length); $ico.Write([int]22); $ico.Write($png.ToArray()); $ico.Close()
$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
Invoke-Checked 'Compile' { & $csc /nologo /target:winexe /platform:x64 /optimize "/out:$out\MediaHub.exe" "/win32icon:$work\icon.ico" /r:System.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll "$PSScriptRoot\MediaHub.cs" }

Write-Host '== Compressing'
if (Test-Path $zip) { Remove-Item $zip }
Invoke-Checked 'Zip' { tar.exe -a -cf $zip -C (Split-Path $out) MediaHub }
$files = Get-ChildItem $out -Recurse -File
'Done: {0} ({1:N0} MB; {2:N0} MB and {3:N0} files extracted)' -f $zip, ((Get-Item $zip).Length / 1MB), (($files | Measure-Object Length -Sum).Sum / 1MB), $files.Count
