$ErrorActionPreference = "SilentlyContinue"
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $root

$port = 8787
$url  = "http://localhost:$port"

# 1. Start local Node relay if not already running
$alreadyRunning = $false
try {
  $h = Invoke-WebRequest -Uri "$url/api/health" -TimeoutSec 1 -UseBasicParsing
  if ($h.StatusCode -eq 200) { $alreadyRunning = $true }
} catch {}

if (-not $alreadyRunning) {
  Start-Process -FilePath "node" -ArgumentList "server.mjs" -WorkingDirectory $root -WindowStyle Hidden
  for ($i = 0; $i -lt 25; $i++) {
    Start-Sleep -Milliseconds 200
    try {
      $h = Invoke-WebRequest -Uri "$url/api/health" -TimeoutSec 1 -UseBasicParsing
      if ($h.StatusCode -eq 200) { break }
    } catch {}
  }
}

# 2. Locate Microsoft Edge
$edgeCandidates = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "${env:ProgramFiles}\Microsoft\Edge\Application\msedge.exe",
  "$env:LOCALAPPDATA\Microsoft\Edge\Application\msedge.exe"
)
$edge = $edgeCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1

if (-not $edge) {
  Start-Process $url
  exit 0
}

# 3. Launch Edge in standalone App / WebView mode with persistent profile
$profileDir = Join-Path $env:LOCALAPPDATA "PC_Components_RankerProfile"
if (-not (Test-Path $profileDir)) {
  New-Item -ItemType Directory -Path $profileDir -Force | Out-Null
}

Start-Process $edge @(
  "--user-data-dir=$profileDir",
  "--app=$url",
  "--window-size=1280,860",
  "--no-first-run"
)

# Give Edge a moment to spawn before watching
Start-Sleep -Seconds 2

# 4. Watch Edge window; shut down local relay cleanly when closed
while ($true) {
  Start-Sleep -Seconds 2
  $running = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -eq "msedge.exe" -and $_.CommandLine -like "*$profileDir*" }

  if (-not $running) {
    try {
      Invoke-WebRequest "$url/__shutdown__" -TimeoutSec 2 -UseBasicParsing | Out-Null
    } catch {}
    break
  }
}
